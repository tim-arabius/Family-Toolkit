import { Camera, FileText, Images } from "lucide-react";

/**
 * Three pickers rather than one:
 *  - Camera: `capture` opens the camera straight away. Recent Android shows its own photo picker for
 *    image inputs, which has no camera option, so taking a photo needs its own button.
 *  - Photos: saved photos and screenshots.
 *  - PDF: when one input accepts both images and PDFs, Android (Samsung especially) opens its
 *    documents view, where photos are hidden or greyed out, so PDFs get their own button too.
 */
export function FilePick({ onPick }: { onPick: (files: File[]) => void }) {
  const btn =
    "glass-thin flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[15px] font-semibold focus-within:outline-2 focus-within:outline-accent";
  const take = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Copy first: the FileList is live and clearing the input (so the same file can be picked again) empties it.
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    onPick(files);
  };
  return (
    <div className="flex gap-2">
      <label className={btn}>
        <Camera className="size-5" aria-hidden="true" /> Camera
        <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={take} />
      </label>
      <label className={btn}>
        <Images className="size-5" aria-hidden="true" /> Photos
        <input type="file" accept="image/*" multiple className="sr-only" onChange={take} />
      </label>
      <label className={btn}>
        <FileText className="size-5" aria-hidden="true" /> PDF
        <input type="file" accept="application/pdf,.pdf" multiple className="sr-only" onChange={take} />
      </label>
    </div>
  );
}
