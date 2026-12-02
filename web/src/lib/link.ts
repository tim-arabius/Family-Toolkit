import { httpsCallable } from "firebase/functions";
import type { LinkSyncRequest } from "@toolbox/shared";
import { functions } from "@/firebase";

/**
 * Keep a trip to-do and its shopping item in step (see linkSync in functions/src/shopping.ts).
 * The other side may belong to people you can't write for (a shopper who isn't on the trip), so
 * the server does the update. With no signal (in the shop) the change waits in a small queue on
 * the phone and is sent when it's back online; your own side is already saved offline by Firestore.
 */
const KEY = "toolbox.linkQueue";
const call = httpsCallable<LinkSyncRequest, { ok: boolean }>(functions, "linkSync");

const read = (): LinkSyncRequest[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as LinkSyncRequest[];
  } catch {
    return [];
  }
};
const write = (q: LinkSyncRequest[]) => localStorage.setItem(KEY, JSON.stringify(q.slice(-100)));

/** Only the latest change per link matters. */
const sameLink = (a: LinkSyncRequest, b: LinkSyncRequest) =>
  a.todoId === b.todoId && a.itemId === b.itemId && a.tripId === b.tripId && a.listId === b.listId;

let flushing = false;
export async function flushLinkQueue(): Promise<void> {
  if (flushing || !navigator.onLine) return;
  flushing = true;
  try {
    for (const r of read()) {
      try {
        await call(r);
      } catch (e) {
        // Offline or a transient failure: keep it for next time. A refusal (not linked/allowed) is dropped.
        const code = (e as { code?: string }).code ?? "";
        if (
          code === "functions/unavailable" ||
          code === "functions/internal" ||
          code === "functions/deadline-exceeded" ||
          !navigator.onLine
        )
          return;
      }
      write(read().filter((x) => !(sameLink(x, r) && x.action === r.action)));
    }
  } finally {
    flushing = false;
  }
}

export function syncLink(r: LinkSyncRequest): void {
  write([...read().filter((x) => !sameLink(x, r)), r]);
  void flushLinkQueue();
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void flushLinkQueue());
  void flushLinkQueue();
}
