import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import {
  listItemSchema,
  shoppingListSchema,
  tripTodoSchema,
  type LinkSyncRequest,
  type ListNotifyRequest,
} from "@toolbox/shared";
import { pushToUser } from "./push.js";
import { requireApproved } from "./travel.js";

/**
 * Callable: tell a list's other members that items were added (sent in a batch by the app,
 * not one per item) or that shopping is done. Only members who turned that notification on
 * get it, and never the person who did it.
 */
export const listNotify = onCall<ListNotifyRequest, Promise<{ sent: number }>>(async (req) => {
  await requireApproved(req.auth);
  return notifyList(req.auth!.uid, req.data ?? ({} as ListNotifyRequest));
});

/** Send a list's "added" / "done" notification as `uid` (`via`: "Claude" when an assistant did it). */
export async function notifyList(uid: string, data: ListNotifyRequest, via?: string): Promise<{ sent: number }> {
  const { listId, kind } = data;
  if (typeof listId !== "string" || !/^[\w-]{1,64}$/.test(listId) || (kind !== "added" && kind !== "done")) {
    throw new HttpsError("invalid-argument", "Bad request.");
  }
  const snap = await getFirestore().doc(`lists/${listId}`).get();
  const parsed = shoppingListSchema.safeParse(snap.data());
  if (!parsed.success || !parsed.data.memberUids.includes(uid)) throw new HttpsError("not-found", "No such list.");
  const list = parsed.data;
  const person = (list.members[uid]?.name || "Someone").split(" ")[0];
  const who = via ? `${via} for ${person}` : person;
  const names = (Array.isArray(data.names) ? data.names : []).map((n) => String(n).slice(0, 40)).slice(0, 50);
  let body: string;
  if (kind === "added") {
    if (!names.length) return { sent: 0 };
    body =
      names.length <= 3
        ? `${who} added ${names.slice(0, -1).join(", ")}${names.length > 1 ? " and " : ""}${names[names.length - 1]}`
        : `${who} added ${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
  } else {
    const n = Math.max(0, Math.min(999, Number(data.count) || 0));
    body = `${who} finished shopping${n ? `: ${n} item${n === 1 ? "" : "s"} bought` : ""}`;
  }
  const to = (kind === "added" ? list.notifyAdds : list.notifyDone).filter(
    (u) => u !== uid && list.memberUids.includes(u),
  );
  let sent = 0;
  for (const u of to)
    sent += (await pushToUser(u, { title: list.name, body, url: `/tools/shopping/l/${listId}` })).sent;
  logger.info("listNotify", { listId, kind, recipients: to.length, sent });
  return { sent };
}

const idOk = (s: unknown): s is string => typeof s === "string" && /^[\w-]{1,64}$/.test(s);

/**
 * Callable: a linked trip to-do and shopping item changed on one side; update the other.
 * The caller must be a member of the side they changed, and the to-do and item must point at
 * each other, so nobody can tick off a to-do that isn't really linked to their list.
 */
export const linkSync = onCall<LinkSyncRequest, Promise<{ ok: boolean }>>(async (req) => {
  await requireApproved(req.auth);
  return syncLinked(req.auth!.uid, req.data ?? ({} as LinkSyncRequest));
});

/** Apply a linked to-do/item change to the other side, as `uid`. */
export async function syncLinked(uid: string, data: LinkSyncRequest): Promise<{ ok: boolean }> {
  const { side, tripId, todoId, listId, itemId, action } = data;
  if (
    (side !== "todo" && side !== "item") ||
    !["done", "undone", "unlink"].includes(action) ||
    ![tripId, todoId, listId, itemId].every(idOk)
  ) {
    throw new HttpsError("invalid-argument", "Bad request.");
  }
  const db = getFirestore();
  const tripRef = db.doc(`trips/${tripId}`);
  const listRef = db.doc(`lists/${listId}`);
  const todoRef = db.doc(`trips/${tripId}/todos/${todoId}`);
  const itemRef = db.doc(`lists/${listId}/items/${itemId}`);
  const [trip, list, todoSnap, itemSnap] = await Promise.all([
    tripRef.get(),
    listRef.get(),
    todoRef.get(),
    itemRef.get(),
  ]);
  const memberOf = (snap: FirebaseFirestore.DocumentSnapshot) =>
    ((snap.get("memberUids") as string[] | undefined) ?? []).includes(uid);
  if (!(side === "todo" ? memberOf(trip) : memberOf(list))) throw new HttpsError("permission-denied", "Not allowed.");

  const todo = tripTodoSchema.safeParse(todoSnap.data());
  const item = listItemSchema.safeParse(itemSnap.data());
  const todoPoints = todo.success && todo.data.shop?.listId === listId && todo.data.shop.itemId === itemId;
  const itemPoints = item.success && item.data.todo?.tripId === tripId && item.data.todo.todoId === todoId;
  const now = Date.now();

  if (side === "item") {
    // Changed on the shopping list: the to-do follows. The to-do must name this item.
    if (!todoPoints || !todo.success) return { ok: false };
    if (action === "unlink") await todoRef.update({ shop: null, updatedAt: now });
    else if (action === "done" && todo.data.status !== "done") {
      const name = (list.get(`members.${uid}.name`) as string | undefined) || "Someone";
      await todoRef.update({ status: "done", doneAt: now, updatedAt: now, "shop.boughtBy": name });
    } else if (action === "undone" && todo.data.status === "done") {
      await todoRef.update({ status: "todo", doneAt: null, updatedAt: now, "shop.boughtBy": null });
    }
  } else {
    // Changed on the trip: the item follows. The item must name this to-do (it may be gone after checkout).
    if (!itemSnap.exists) return { ok: true };
    if (!itemPoints || !item.success) return { ok: false };
    if (action === "unlink") await itemRef.delete();
    else if (action === "done" && item.data.status !== "cart") {
      await itemRef.update({ status: "cart", checkedBy: uid, checkedAt: now });
    } else if (action === "undone" && item.data.status === "cart") {
      await itemRef.update({ status: "need", checkedBy: null, checkedAt: null });
    }
  }
  logger.info("linkSync", { side, action, tripId, listId });
  return { ok: true };
}
