import { useEffect, useMemo, useState } from "react";
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type FirestoreDataConverter,
  type Query,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import type { z } from "zod";
import {
  guessAisle,
  historyEntrySchema,
  itemKey,
  lastStaplesRun,
  listItemSchema,
  recordPurchase,
  shoppingListSchema,
  stapleSchema,
  staplesDue,
  weekNumber,
  type Aisle,
  type HistoryEntry,
  type ListItem,
  type ListNotifyRequest,
  type ShoppingList,
  type Staple,
} from "@toolbox/shared";
import { db, functions } from "@/firebase";
import { syncLink } from "@/lib/link";
import type { WithId } from "@/lib/firestore";

/** Validates on read and skips (rather than crashes on) a malformed document. */
function conv<T extends DocumentData>(schema: z.ZodType<T>): FirestoreDataConverter<T | null> {
  return {
    toFirestore: (v) => v as DocumentData,
    fromFirestore: (snap, opts) => {
      const r = schema.safeParse(snap.data(opts));
      if (!r.success) console.warn("Skipping malformed", snap.ref.path, r.error.issues[0]);
      return r.success ? r.data : null;
    },
  };
}

export const listsCol = () => collection(db, "lists").withConverter(conv(shoppingListSchema));
export const listRef = (id: string) => doc(listsCol(), id);
export const itemsCol = (listId: string) =>
  collection(db, "lists", listId, "items").withConverter(conv(listItemSchema));
export const staplesCol = (listId: string) =>
  collection(db, "lists", listId, "staples").withConverter(conv(stapleSchema));
export const historyCol = (listId: string) =>
  collection(db, "lists", listId, "history").withConverter(conv(historyEntrySchema));

interface Live<T> {
  data: T;
  loading: boolean;
}

function useLive<T>(q: Query<T | null> | null): Live<WithId<T>[]> {
  const [state, setState] = useState<Live<WithId<T>[]>>({ data: [], loading: true });
  useEffect(() => {
    if (!q) return;
    return onSnapshot(
      q,
      (snap) =>
        setState({
          data: snap.docs.flatMap((d) => {
            const v = d.data();
            return v ? [{ ...v, id: d.id }] : [];
          }),
          loading: false,
        }),
      () => setState((s) => ({ ...s, loading: false })),
    );
  }, [q]);
  return state;
}

export function useLists(uid: string) {
  const q = useMemo(() => query(listsCol(), where("memberUids", "array-contains", uid)), [uid]);
  return useLive(q);
}
export function useList(id: string): Live<WithId<ShoppingList> | null> {
  const [state, setState] = useState<Live<WithId<ShoppingList> | null>>({ data: null, loading: true });
  useEffect(
    () =>
      onSnapshot(
        listRef(id),
        (snap) => {
          const v = snap.data();
          setState({ data: v ? { ...v, id: snap.id } : null, loading: false });
        },
        () => setState({ data: null, loading: false }),
      ),
    [id],
  );
  return state;
}
export const useItems = (listId: string) => useLive(useMemo(() => query(itemsCol(listId)), [listId]));
export const useStaples = (listId: string) => useLive(useMemo(() => query(staplesCol(listId)), [listId]));
export const useHistory = (listId: string) => useLive(useMemo(() => query(historyCol(listId)), [listId]));

const tzOffset = () => -new Date().getTimezoneOffset();

// ---- Lists ---------------------------------------------------------------------------------

export interface Person {
  uid: string;
  name: string;
  email: string;
}

export async function createList(me: Person, name: string, others: Person[]): Promise<string> {
  const people = [me, ...others.filter((p) => p.uid !== me.uid)];
  const now = Date.now();
  const list: ShoppingList = {
    name: name.trim(),
    createdBy: me.uid,
    createdAt: now,
    members: Object.fromEntries(people.map((p) => [p.uid, { name: p.name, email: p.email }])),
    memberUids: people.map((p) => p.uid),
    staplesDay: 4,
    staplesHour: 18,
    staplesAddedFor: null,
    // "Someone added items" is on for everyone by default; "shopping's done" is opt-in.
    notifyAdds: people.map((p) => p.uid),
    notifyDone: [],
    updatedAt: now,
  };
  const ref = doc(collection(db, "lists"));
  await setDoc(ref, list);
  return ref.id;
}

export async function updateList(id: string, patch: Partial<ShoppingList>): Promise<void> {
  await updateDoc(doc(db, "lists", id), { ...patch, updatedAt: Date.now() });
}

/** Change when staples go on the list; the next run is the next scheduled time, not one already past. */
export async function setStaplesSchedule(
  list: Pick<ShoppingList, "staplesHour">,
  id: string,
  day: number | null,
  hour = list.staplesHour,
) {
  const past = day === null ? null : lastStaplesRun({ staplesDay: day, staplesHour: hour }, Date.now(), tzOffset());
  await updateList(id, { staplesDay: day, staplesHour: hour, staplesAddedFor: past });
}

export async function addMember(id: string, p: Person): Promise<void> {
  await updateDoc(doc(db, "lists", id), {
    [`members.${p.uid}`]: { name: p.name, email: p.email },
    memberUids: arrayUnion(p.uid),
    notifyAdds: arrayUnion(p.uid),
    updatedAt: Date.now(),
  });
}

export async function removeMember(id: string, uid: string): Promise<void> {
  const { deleteField } = await import("firebase/firestore");
  await updateDoc(doc(db, "lists", id), {
    [`members.${uid}`]: deleteField(),
    memberUids: arrayRemove(uid),
    notifyAdds: arrayRemove(uid),
    notifyDone: arrayRemove(uid),
    updatedAt: Date.now(),
  });
}

export async function setNotify(id: string, uid: string, kind: "notifyAdds" | "notifyDone", on: boolean) {
  await updateDoc(doc(db, "lists", id), { [kind]: on ? arrayUnion(uid) : arrayRemove(uid) });
}

/** Delete a list with its items, staples and history. */
export async function deleteListDeep(id: string): Promise<void> {
  for (const sub of ["items", "staples", "history"]) {
    const snap = await getDocs(collection(db, "lists", id, sub));
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = writeBatch(db);
      snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }
  await deleteDoc(doc(db, "lists", id));
}

// ---- Items ---------------------------------------------------------------------------------

export interface NewItem {
  name: string;
  qty?: number | null;
  unit?: string;
  note?: string;
  aisle?: Aisle;
}

/** Usual amount and aisle for a name, from history or staples. */
export function remembered(
  name: string,
  history: WithId<HistoryEntry>[],
  staples: WithId<Staple>[],
): { qty: number | null; unit: string; aisle: Aisle | null } {
  const key = itemKey(name);
  const s = staples.find((x) => x.id === key);
  const h = history.find((x) => x.id === key);
  return { qty: s?.qty ?? h?.qty ?? null, unit: s?.unit || h?.unit || "", aisle: s?.aisle ?? h?.aisle ?? null };
}

/** Add an item unless it's already on the list (then it's moved back from the cart if needed). */
export async function addItem(
  listId: string,
  uid: string,
  items: WithId<ListItem>[],
  n: NewItem,
  fromStaples = false,
): Promise<"added" | "exists"> {
  const key = itemKey(n.name);
  const existing = items.find((i) => i.key === key);
  if (existing?.status === "need") return "exists";
  if (existing) {
    await updateDoc(doc(db, "lists", listId, "items", existing.id), {
      status: "need",
      checkedBy: null,
      checkedAt: null,
    });
    return "added";
  }
  const item: ListItem = {
    name: n.name.trim(),
    key,
    qty: n.qty ?? null,
    unit: n.unit ?? "",
    note: n.note ?? "",
    aisle: n.aisle ?? guessAisle(n.name),
    status: "need",
    addedBy: uid,
    addedAt: Date.now(),
    fromStaples,
    checkedBy: null,
    checkedAt: null,
    todo: null,
    meals: null,
    via: null,
  };
  await setDoc(doc(collection(db, "lists", listId, "items")), item);
  return "added";
}

export async function setItemStatus(
  listId: string,
  item: Pick<WithId<ListItem>, "id" | "todo">,
  status: "need" | "cart",
  uid: string,
) {
  await updateDoc(doc(db, "lists", listId, "items", item.id), {
    status,
    checkedBy: status === "cart" ? uid : null,
    checkedAt: status === "cart" ? Date.now() : null,
  });
  // Bought = the trip to-do it came from is done (and un-ticking undoes that).
  if (item.todo)
    syncLink({ side: "item", ...linkIds(listId, item.id, item.todo), action: status === "cart" ? "done" : "undone" });
}

const linkIds = (listId: string, itemId: string, t: NonNullable<ListItem["todo"]>) => ({
  tripId: t.tripId,
  todoId: t.todoId,
  listId,
  itemId,
});

/** Add an item that belongs to a trip to-do; returns its id so the to-do can point back at it. */
export async function addLinkedItem(
  listId: string,
  uid: string,
  n: NewItem,
  todo: NonNullable<ListItem["todo"]>,
  done = false,
): Promise<string> {
  const ref = doc(collection(db, "lists", listId, "items"));
  const now = Date.now();
  const item: ListItem = {
    name: n.name.trim(),
    key: itemKey(n.name),
    qty: n.qty ?? null,
    unit: n.unit ?? "",
    note: n.note ?? "",
    aisle: n.aisle ?? guessAisle(n.name),
    status: done ? "cart" : "need",
    addedBy: uid,
    addedAt: now,
    fromStaples: false,
    checkedBy: done ? uid : null,
    checkedAt: done ? now : null,
    todo,
    meals: null,
    via: null,
  };
  await setDoc(ref, item);
  return ref.id;
}

export async function updateItem(listId: string, itemId: string, patch: Partial<ListItem>) {
  await updateDoc(doc(db, "lists", listId, "items", itemId), {
    ...patch,
    ...(patch.name ? { key: itemKey(patch.name) } : {}),
  });
}

export async function removeItem(listId: string, item: Pick<WithId<ListItem>, "id" | "todo">) {
  await deleteDoc(doc(db, "lists", listId, "items", item.id));
  // The trip to-do stays, just no longer on a list.
  if (item.todo) syncLink({ side: "item", ...linkIds(listId, item.id, item.todo), action: "unlink" });
}
/**
 * Done shopping: everything in the cart comes off the list and into history (so quick add and
 * staple suggestions learn); items not bought stay, unless `keepRest` is false.
 */
export async function finishShopping(
  listId: string,
  items: WithId<ListItem>[],
  history: WithId<HistoryEntry>[],
  keepRest: boolean,
): Promise<number> {
  const now = Date.now();
  const week = weekNumber(now, tzOffset());
  const cart = items.filter((i) => i.status === "cart");
  const batch = writeBatch(db);
  for (const i of cart) {
    batch.delete(doc(db, "lists", listId, "items", i.id));
    const prev = history.find((h) => h.id === i.key);
    batch.set(doc(db, "lists", listId, "history", i.key), recordPurchase(prev, i, now, week));
  }
  const dropped = keepRest ? [] : items.filter((x) => x.status === "need");
  for (const i of dropped) batch.delete(doc(db, "lists", listId, "items", i.id));
  await batch.commit();
  // Linked to-dos stay done when their item is checked out; ones taken off the list are unlinked.
  for (const i of dropped) if (i.todo) syncLink({ side: "item", ...linkIds(listId, i.id, i.todo), action: "unlink" });
  return cart.length;
}

// ---- Staples -------------------------------------------------------------------------------

export async function saveStaple(listId: string, s: Omit<Staple, "createdAt"> & { createdAt?: number }) {
  await setDoc(doc(db, "lists", listId, "staples", itemKey(s.name)), { ...s, createdAt: s.createdAt ?? Date.now() });
}

export async function deleteStaple(listId: string, key: string) {
  await deleteDoc(doc(db, "lists", listId, "staples", key));
}

/** Put staples on the list that aren't there yet. */
export async function addStaples(
  listId: string,
  uid: string,
  staples: WithId<Staple>[],
  items: WithId<ListItem>[],
): Promise<number> {
  // Already there, or in the cart and not yet checked out: leave it alone.
  const onList = new Set(items.map((i) => i.key));
  let n = 0;
  for (const s of staples) {
    if (onList.has(s.id)) continue;
    await addItem(listId, uid, items, { name: s.name, qty: s.qty, unit: s.unit, note: s.note, aisle: s.aisle }, true);
    n++;
  }
  return n;
}

/**
 * The weekly staples run. Whichever phone opens the list first after the scheduled time does it,
 * inside a transaction so two phones can't both add them. Offline, it waits until next time.
 */
export async function runScheduledStaples(
  list: WithId<ShoppingList>,
  uid: string,
  staples: WithId<Staple>[],
  items: WithId<ListItem>[],
): Promise<number> {
  const run = staplesDue(list, Date.now(), tzOffset());
  if (!run || !staples.length) return 0;
  const ref = doc(db, "lists", list.id);
  const claimed = await runTransaction(db, async (tx) => {
    const fresh = shoppingListSchema.safeParse((await tx.get(ref)).data());
    if (!fresh.success || fresh.data.staplesAddedFor === run) return false;
    tx.update(ref, { staplesAddedFor: run });
    return true;
  });
  return claimed ? addStaples(list.id, uid, staples, items) : 0;
}

// ---- Notifications ---------------------------------------------------------------------------

const notify = (req: ListNotifyRequest) =>
  httpsCallable<ListNotifyRequest, { sent: number }>(functions, "listNotify")(req).catch(() => undefined);

/** Items added recently, per list, sent as one notification a minute after the last add. */
const pending = new Map<string, { names: string[]; timer: ReturnType<typeof setTimeout> }>();
const flush = (listId: string) => {
  const p = pending.get(listId);
  if (!p) return;
  clearTimeout(p.timer);
  pending.delete(listId);
  if (p.names.length) void notify({ listId, kind: "added", names: p.names });
};
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") for (const id of [...pending.keys()]) flush(id);
  });
}

export function queueAddedNotify(listId: string, name: string) {
  const p = pending.get(listId) ?? { names: [], timer: setTimeout(() => {}, 0) };
  clearTimeout(p.timer);
  if (!p.names.includes(name)) p.names.push(name);
  p.timer = setTimeout(() => flush(listId), 60_000);
  pending.set(listId, p);
}

export const notifyDone = (listId: string, count: number) => notify({ listId, kind: "done", count });
