import {
  Bytes,
  collection,
  doc,
  getDocs,
  getDocsFromCache,
  query,
  where,
  writeBatch,
  type DocumentReference,
} from "firebase/firestore";
import type { FileRef } from "@toolbox/shared";
import { db } from "@/firebase";

/**
 * Files (visas, passports, boarding passes) are stored in Firestore as ≤700 KB
 * chunks under the document they belong to: {doc}/chunks/{fileId}_{n}. Firestore's
 * offline cache then keeps them on the phone, behind the same security rules.
 */
const CHUNK = 700 * 1024;
const MAX_FILE = 12 * 1024 * 1024;
const MAX_IMAGE_SIDE = 2400;

const id = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);

const imageTypes: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  avif: "image/avif",
};

/** The image type of a file, from its type or (some Android pickers leave that empty) its extension. */
function imageType(file: File): string | null {
  if (file.type.startsWith("image/")) return file.type;
  const ext = /\.(\w+)$/.exec(file.name)?.[1]?.toLowerCase();
  return (ext && imageTypes[ext]) || null;
}

/** Shrink big photos and convert formats a phone might not display (keeps QR codes sharp: small PNGs are left alone). */
async function prepareImage(
  file: Blob,
  name: string,
  type: string,
): Promise<{ blob: Blob; name: string; type: string }> {
  const displayable = type === "image/jpeg" || type === "image/png" || type === "image/webp" || type === "image/gif";
  if (file.size < 1.5 * 1024 * 1024 && displayable) return { blob: file, name, type };
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error(
      type === "image/heic" || type === "image/heif"
        ? `${name} is a HEIC photo, which this browser can't open. Take a screenshot of it, or set the camera to save JPEG, and add that.`
        : `Couldn't open ${name}. Try a screenshot of it instead.`,
    );
  }
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = new OffscreenCanvas(Math.round(bmp.width * scale), Math.round(bmp.height * scale));
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
  return { blob, name: name.replace(/\.\w+$/, "") + ".jpg", type: "image/jpeg" };
}

/** Render each PDF page to a PNG, so it opens on any phone (Android can't show PDFs inline). */
async function pdfToImages(file: Blob, name: string): Promise<{ blob: Blob; name: string; type: string }[]> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const out: { blob: Blob; name: string; type: string }[] = [];
  const base = name.replace(/\.pdf$/i, "");
  for (let p = 1; p <= Math.min(pdf.numPages, 10); p++) {
    const page = await pdf.getPage(p);
    const vp1 = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2.5, MAX_IMAGE_SIDE / Math.max(vp1.width, vp1.height)) });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    const blob = await new Promise<Blob>((res, rej) =>
      canvas.toBlob((b) => (b ? res(b) : rej(new Error("render failed"))), "image/png"),
    );
    out.push({ blob, name: pdf.numPages > 1 ? `${base} (page ${p}).png` : `${base}.png`, type: "image/png" });
  }
  return out;
}

/** Turn a picked file into one or more image files ready to store. */
export async function prepareUpload(file: File): Promise<{ blob: Blob; name: string; type: string }[]> {
  if (file.size > MAX_FILE * 3) throw new Error("That file is too big (over 36 MB).");
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return pdfToImages(file, file.name);
  const type = imageType(file);
  if (type) return [await prepareImage(file, file.name, type)];
  throw new Error(`${file.name} isn't a photo or PDF. Use a photo, screenshot or PDF.`);
}

/** Store a prepared file as chunks under `parent`. Returns its FileRef. */
export async function storeFile(
  parent: DocumentReference,
  f: { blob: Blob; name: string; type: string },
): Promise<FileRef> {
  if (f.blob.size > MAX_FILE) throw new Error(`${f.name} is too big after converting (over 12 MB).`);
  const bytes = new Uint8Array(await f.blob.arrayBuffer());
  const fileId = id();
  const n = Math.max(1, Math.ceil(bytes.length / CHUNK));
  const batch = writeBatch(db);
  for (let i = 0; i < n; i++) {
    batch.set(doc(collection(parent, "chunks"), `${fileId}_${i}`), {
      fileId,
      i,
      data: Bytes.fromUint8Array(bytes.subarray(i * CHUNK, (i + 1) * CHUNK)),
    });
  }
  await batch.commit();
  return { id: fileId, name: f.name, contentType: f.type, size: bytes.length, chunks: n, pages: 0 };
}

/** Rebuild a stored file (from the device cache when offline). */
export async function readFile(parent: DocumentReference, ref: FileRef): Promise<Blob> {
  const q = query(collection(parent, "chunks"), where("fileId", "==", ref.id));
  let snap = await getDocsFromCache(q).catch(() => null);
  if (!snap || snap.size < ref.chunks) snap = await getDocs(q);
  const parts = snap.docs
    .map((d) => d.data() as { i: number; data: Bytes })
    .sort((a, b) => a.i - b.i)
    .map((c) => c.data.toUint8Array() as Uint8Array<ArrayBuffer>);
  return new Blob(parts, { type: ref.contentType });
}

/** Is every chunk of these files already on this device? */
export async function isOffline(parent: DocumentReference, files: FileRef[]): Promise<boolean> {
  if (!files.length) return true;
  try {
    const snap = await getDocsFromCache(collection(parent, "chunks"));
    const have = new Set(snap.docs.map((d) => d.id));
    return files.every((f) => Array.from({ length: f.chunks }, (_, i) => `${f.id}_${i}`).every((k) => have.has(k)));
  } catch {
    return false;
  }
}

/** Download every chunk under `parent` into the offline cache. */
export async function makeOffline(parent: DocumentReference): Promise<void> {
  await getDocs(collection(parent, "chunks"));
}

/** Delete all chunks of the given files. */
export async function deleteFiles(parent: DocumentReference, files: FileRef[]): Promise<void> {
  const batch = writeBatch(db);
  for (const f of files)
    for (let i = 0; i < f.chunks; i++) batch.delete(doc(collection(parent, "chunks"), `${f.id}_${i}`));
  await batch.commit();
}

/** Copy stored files from one document to another (e.g. wallet → trip, so every traveller can open them). */
export async function copyFiles(from: DocumentReference, to: DocumentReference, files: FileRef[]): Promise<void> {
  for (const f of files) {
    const snap = await getDocs(query(collection(from, "chunks"), where("fileId", "==", f.id)));
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.set(doc(collection(to, "chunks"), d.id), d.data()));
    await batch.commit();
  }
}
