import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { DocumentReference } from "firebase-admin/firestore";
import {
  daysUntil,
  defaultRemindDays,
  docTypes,
  tripDocSchema,
  tripItemSchema,
  walletDocSchema,
  type DocType,
  type TripDoc,
  type WalletDoc,
} from "@toolbox/shared";
import { safeId, ToolError, type Ctx } from "./context.js";
import { addTool } from "./tool.js";

const BASE = "/tools/travel";
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const typeLabels: Record<DocType, string> = {
  passport: "Passport",
  visa: "Visa",
  residency: "Residency",
  ticket: "Ticket / boarding pass",
  insurance: "Insurance",
  vaccination: "Vaccination",
  hotel: "Lodging booking",
  licence: "Licence",
  other: "Other",
};
const docType = z.enum(docTypes).describe(docTypes.join(", "));

export function documentTools(server: McpServer, ctx: Ctx) {
  const { db, user } = ctx;
  const today = () => new Date().toISOString().slice(0, 10);

  /** A wallet document you can see (you're one of its viewers), as the rules require. */
  const walletDoc = async (id: string) => {
    const ref = db.doc(`wallet/${safeId(id)}`);
    const r = walletDocSchema.safeParse((await ref.get()).data());
    if (!r.success || !r.data.viewerUids.includes(user.uid))
      throw new ToolError("Wallet document not found (or not shared with you). Use list_wallet to find its id.");
    return { ...r.data, id: ref.id, ref };
  };
  const household = async () =>
    ((await db.doc(`users/${user.uid}/tools/travel/settings/prefs`).get()).get("householdUids") as string[] | undefined) ?? [];
  /** Delete a document's stored file pieces. */
  const dropChunks = async (ref: DocumentReference) => {
    const chunks = await ref.collection("chunks").get();
    for (let i = 0; i < chunks.docs.length; i += 400) {
      const b = db.batch();
      chunks.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
      await b.commit();
    }
  };
  const walletView = (w: WalletDoc & { id: string }) => ({
    wallet_id: w.id,
    type: w.type,
    name: w.name,
    holder: w.holderName,
    country: w.country || null,
    number: w.number || null,
    issued_on: w.issuedOn,
    expires_on: w.expiresOn,
    days_left: w.expiresOn ? daysUntil(w.expiresOn, today()) : null,
    reminders_days_before: w.remindDays,
    files: w.files.length,
    shared_with: w.viewerUids.length - 1,
    link: ctx.link(`${BASE}/wallet/${w.id}`),
  });

  // ---- Wallet ---------------------------------------------------------------------------------

  addTool(server, ctx, "list_wallet", {
    title: "List wallet documents",
    description: "Passports, visas, licences and other reusable documents you can see, with numbers and expiry dates (days_left).",
    input: {},
    readOnly: true,
  }, async () => {
    const snap = await db.collection("wallet").where("viewerUids", "array-contains", user.uid).get();
    const list = snap.docs.flatMap((d) => {
      const r = walletDocSchema.safeParse(d.data());
      return r.success ? [walletView({ ...r.data, id: d.id })] : [];
    });
    list.sort((a, b) => (a.expires_on ?? "9999").localeCompare(b.expires_on ?? "9999"));
    return { summary: `${list.length} document${list.length === 1 ? "" : "s"} in the wallet.`, data: list };
  });

  const walletFields = {
    name: z.string().max(80).optional().describe("e.g. 'UK passport'; default the type"),
    holder_email: z.string().optional().describe("Whose document it is (someone on Toolbox); default you"),
    country: z.string().max(60).optional(),
    number: z.string().max(40).optional().describe("Document number"),
    issued_on: isoDate.nullable().optional(),
    expires_on: isoDate.nullable().optional(),
    remind_days: z.array(z.number().int().min(0).max(730)).max(6).optional().describe("Days before expiry to notify; default by type (passports 180, 90, 30)"),
  };

  addTool(server, ctx, "add_wallet_document", {
    title: "Add a wallet document",
    description: "Add a passport, visa, residency card, licence, insurance or other document to the wallet, with its number and dates. Expiry reminders are set automatically. Photos or PDFs are added in the app.",
    input: { type: docType, ...walletFields },
  }, async (a) => {
    const holder = a.holder_email ? await ctx.person(a.holder_email) : { uid: user.uid, name: user.name, email: user.email };
    const now = Date.now();
    const w: WalletDoc = {
      ownerUid: user.uid,
      viewerUids: [...new Set([user.uid, ...(await household()), holder.uid])],
      holderUid: holder.uid,
      holderName: holder.name,
      type: a.type,
      name: (a.name ?? "").trim() || typeLabels[a.type],
      country: a.country ?? "",
      number: a.number ?? "",
      issuedOn: a.issued_on ?? null,
      expiresOn: a.expires_on ?? null,
      remindDays: a.remind_days ?? defaultRemindDays(a.type),
      notified: [],
      files: [],
      createdAt: now,
      updatedAt: now,
      via: ctx.via,
    };
    const ref = await db.collection("wallet").add(w);
    await ctx.log("travel", `Added ${w.name} for ${holder.name || "you"} to the wallet`, "Wallet", `${BASE}/wallet/${ref.id}`);
    return { summary: `Added ${w.name}${w.expiresOn ? `, expiring ${w.expiresOn}` : ""}.`, data: walletView({ ...w, id: ref.id }) };
  });

  addTool(server, ctx, "update_wallet_document", {
    title: "Change a wallet document",
    description: "Change some details of a wallet document (number, dates, holder, reminders…). Only the fields you give change; a new expiry date resets its reminders.",
    input: { wallet_id: z.string(), type: docType.optional(), ...walletFields },
  }, async (a) => {
    const w = await walletDoc(a.wallet_id);
    const patch: Partial<WalletDoc> = { updatedAt: Date.now(), via: ctx.via };
    if (a.type) patch.type = a.type;
    if (a.name !== undefined) patch.name = a.name.trim() || typeLabels[a.type ?? w.type];
    if (a.country !== undefined) patch.country = a.country;
    if (a.number !== undefined) patch.number = a.number;
    if (a.issued_on !== undefined) patch.issuedOn = a.issued_on;
    if (a.expires_on !== undefined && a.expires_on !== w.expiresOn) Object.assign(patch, { expiresOn: a.expires_on, notified: [] });
    if (a.remind_days) patch.remindDays = a.remind_days;
    if (a.holder_email) {
      const h = await ctx.person(a.holder_email);
      // The holder can always see it (and gets its reminders), like in the app.
      Object.assign(patch, { holderUid: h.uid, holderName: h.name, viewerUids: [...new Set([...w.viewerUids, h.uid])] });
    }
    await w.ref.update(patch);
    await ctx.log("travel", `Updated ${patch.name ?? w.name}`, "Wallet", `${BASE}/wallet/${w.id}`);
    return { summary: `Updated ${patch.name ?? w.name}.` };
  });

  addTool(server, ctx, "delete_wallet_document", {
    title: "Delete a wallet document",
    description: "Delete a wallet document and its files. Only whoever added it can. Copies already attached to trips stay on those trips.",
    input: { wallet_id: z.string() },
    destructive: true,
  }, async ({ wallet_id }) => {
    const w = await walletDoc(wallet_id);
    if (w.ownerUid !== user.uid) throw new ToolError("Only whoever added this document can delete it.");
    await dropChunks(w.ref);
    await w.ref.delete();
    await ctx.log("travel", `Deleted ${w.name} from the wallet`, "Wallet", `${BASE}/wallet`);
    return { summary: `Deleted ${w.name}.` };
  });

  // ---- Trip documents and tickets ------------------------------------------------------------------

  addTool(server, ctx, "list_trip_documents", {
    title: "List a trip's documents and tickets",
    description: "Documents and tickets on a trip: who they're for, which flights/trains/lodging they belong to, and whether a photo/PDF is attached.",
    input: { trip_id: z.string() },
    readOnly: true,
  }, async ({ trip_id }) => {
    const t = await ctx.trip(trip_id);
    const [docs, items] = await Promise.all([db.collection(`trips/${t.id}/docs`).get(), db.collection(`trips/${t.id}/items`).get()]);
    const itemName = new Map(
      items.docs.map((d) => {
        const r = tripItemSchema.safeParse(d.data());
        return [d.id, r.success ? `${r.data.kind} ${`${r.data.carrierCode} ${r.data.number}`.trim() || r.data.title} ${r.data.start.slice(0, 10)}` : d.id];
      }),
    );
    const who = (uid: string) => t.members[uid]?.name || t.members[uid]?.email || "someone";
    const list = docs.docs.flatMap((d) => {
      const r = tripDocSchema.safeParse(d.data());
      if (!r.success) return [];
      const x = r.data;
      return [{
        doc_id: d.id,
        kind: x.kind,
        type: x.type,
        name: x.name,
        for: x.holderUids.map(who),
        items: x.itemIds.map((i) => itemName.get(i) ?? i),
        detail: x.detail || null,
        expires_on: x.expiresOn,
        files: x.files.length,
        from_wallet: !!x.walletId,
      }];
    });
    return { summary: `${list.length} document${list.length === 1 ? "" : "s"} on ${t.title}.`, data: { documents: list, link: ctx.link(`${BASE}/trip/${t.id}/docs`) } };
  });

  addTool(server, ctx, "add_trip_document", {
    title: "Add a document or ticket to a trip",
    description:
      "Add a document (insurance, lodging booking, visa…) or a ticket (one person's boarding pass or train ticket for one flight/train) to a trip. Put the useful details, like seat or policy number, in `detail`. The photo/PDF itself is added in the app. To reuse a wallet document, use attach_wallet_document instead.",
    input: {
      trip_id: z.string(),
      kind: z.enum(["document", "ticket"]),
      type: docType,
      name: z.string().max(80).optional(),
      holder_emails: z.array(z.string()).optional().describe("Who it's for (people on the trip); default you. A ticket is for exactly one person."),
      item_ids: z.array(z.string()).optional().describe("Flights/trains/lodging it belongs to (from get_trip). A ticket needs exactly one."),
      detail: z.string().max(60).optional().describe("Seat, boarding group, policy or confirmation number…"),
      expires_on: isoDate.optional(),
    },
  }, async (a) => {
    const t = await ctx.trip(a.trip_id);
    const holders: string[] = [];
    for (const e of a.holder_emails ?? []) {
      const p = await ctx.person(e);
      if (!t.memberUids.includes(p.uid)) throw new ToolError(`${e} isn't on this trip.`);
      holders.push(p.uid);
    }
    if (!holders.length) holders.push(user.uid);
    const itemIds = [...new Set(a.item_ids ?? [])].map(safeId);
    for (const id of itemIds)
      if (!(await db.doc(`trips/${t.id}/items/${id}`).get()).exists) throw new ToolError(`No plan ${id} on this trip.`);
    if (a.kind === "ticket" && (holders.length !== 1 || itemIds.length !== 1))
      throw new ToolError("A ticket is for one person on one flight or train: give one holder and one item_id.");
    const d: TripDoc = {
      kind: a.kind,
      type: a.type,
      name: (a.name ?? "").trim() || typeLabels[a.type],
      holderUids: holders,
      itemIds,
      files: [],
      expiresOn: a.expires_on ?? null,
      detail: a.detail ?? "",
      walletId: null,
      createdBy: user.uid,
      createdAt: Date.now(),
      via: ctx.via,
    };
    const ref = await db.collection(`trips/${t.id}/docs`).add(d);
    await ctx.log("travel", `Added ${a.kind === "ticket" ? "ticket" : "document"}: ${d.name}`, `Travel · ${t.title}`, `${BASE}/trip/${t.id}/doc/${ref.id}`);
    return { summary: `Added ${d.name} to ${t.title}. Add its photo or PDF in the app if you have one.`, data: { doc_id: ref.id, link: ctx.link(`${BASE}/trip/${t.id}/doc/${ref.id}`) } };
  });

  addTool(server, ctx, "attach_wallet_document", {
    title: "Attach a wallet document to a trip",
    description: "Put a copy of a wallet document (with its photos) on a trip, e.g. a passport or visa, optionally linked to flights. Everyone on the trip can then see it there.",
    input: { trip_id: z.string(), wallet_id: z.string(), item_ids: z.array(z.string()).optional() },
  }, async ({ trip_id, wallet_id, item_ids }) => {
    const t = await ctx.trip(trip_id);
    const w = await walletDoc(wallet_id);
    const existing = await db.collection(`trips/${t.id}/docs`).where("walletId", "==", w.id).limit(1).get();
    if (!existing.empty) return { summary: `${w.name} is already on ${t.title}.` };
    const itemIds = [...new Set(item_ids ?? [])].map(safeId);
    const d: TripDoc = {
      kind: "document",
      type: w.type,
      name: w.name,
      holderUids: [w.holderUid],
      itemIds,
      files: [],
      expiresOn: w.expiresOn,
      detail: "",
      walletId: w.id,
      createdBy: user.uid,
      createdAt: Date.now(),
      via: ctx.via,
    };
    const ref = await db.collection(`trips/${t.id}/docs`).add(d);
    // Copy the file pieces, then point the trip's copy at them (as the app does).
    const chunks = await w.ref.collection("chunks").get();
    for (let i = 0; i < chunks.docs.length; i += 400) {
      const b = db.batch();
      chunks.docs.slice(i, i + 400).forEach((c) => b.set(ref.collection("chunks").doc(c.id), c.data()));
      await b.commit();
    }
    if (w.files.length) await ref.update({ files: w.files });
    await ctx.log("travel", `Attached ${w.name} (${w.holderName})`, `Travel · ${t.title}`, `${BASE}/trip/${t.id}/docs`);
    return { summary: `Attached ${w.name} for ${w.holderName} to ${t.title}${w.files.length ? " with its photos" : ""}.`, data: { doc_id: ref.id } };
  });

  addTool(server, ctx, "delete_trip_document", {
    title: "Remove a document or ticket from a trip",
    description: "Delete one document or ticket (and its files) from a trip. The wallet original, if any, stays.",
    input: { trip_id: z.string(), doc_id: z.string() },
    destructive: true,
  }, async ({ trip_id, doc_id }) => {
    const t = await ctx.trip(trip_id);
    const ref = db.doc(`trips/${t.id}/docs/${safeId(doc_id)}`);
    const r = tripDocSchema.safeParse((await ref.get()).data());
    if (!r.success) throw new ToolError("That document isn't on this trip.");
    await dropChunks(ref);
    await ref.delete();
    await ctx.log("travel", `Removed ${r.data.name}`, `Travel · ${t.title}`, `${BASE}/trip/${t.id}/docs`);
    return { summary: `Removed ${r.data.name} from ${t.title}.` };
  });
}
