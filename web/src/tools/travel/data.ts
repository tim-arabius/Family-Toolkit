import { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
  type FirestoreDataConverter,
} from "firebase/firestore";
import type { z } from "zod";
import {
  tripDocSchema,
  tripTodoSchema,
  jetlagSettingsSchema,
  paths,
  type JetlagAlert,
  type JetlagSettings,
  tripItemSchema,
  tripSchema,
  walletDocSchema,
  type FlightLookupStatus,
  type Trip,
  type TripDoc,
  type TripItem,
  type TripTodo,
  type TodoStatus,
  type WalletDoc,
} from "@toolbox/shared";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "@/firebase";
import { syncLink } from "@/lib/link";
export { lookupPerson, useDirectory } from "@/lib/directory";
import type { WithId } from "@/lib/firestore";

/** Lenient converter: documents that don't parse are skipped by the hooks (logged), not thrown. */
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

export const tripsCol = () => collection(db, "trips").withConverter(conv(tripSchema));
export const tripRef = (id: string) => doc(tripsCol(), id);
export const itemsCol = (tripId: string) =>
  collection(db, "trips", tripId, "items").withConverter(conv(tripItemSchema));
export const docsCol = (tripId: string) => collection(db, "trips", tripId, "docs").withConverter(conv(tripDocSchema));
export const todosCol = (tripId: string) =>
  collection(db, "trips", tripId, "todos").withConverter(conv(tripTodoSchema));
export const jetlagCol = (tripId: string) =>
  collection(db, "trips", tripId, "jetlag").withConverter(conv(jetlagSettingsSchema));
export const walletCol = () => collection(db, "wallet").withConverter(conv(walletDocSchema));
export const rawTripDoc = (tripId: string, docId: string) => doc(db, "trips", tripId, "docs", docId);
export const rawWalletDoc = (id: string) => doc(db, "wallet", id);

interface Live<T> {
  data: T;
  loading: boolean;
  error: Error | null;
}

function useLiveList<T>(q: ReturnType<typeof query> | null, deps: unknown[]): Live<WithId<T>[]> {
  const [state, setState] = useState<Live<WithId<T>[]>>({ data: [], loading: true, error: null });
  useEffect(() => {
    if (!q) return;
    return onSnapshot(
      q,
      (snap) =>
        setState({
          data: snap.docs.flatMap((d) => {
            const v = d.data() as T | null;
            return v ? [{ ...v, id: d.id }] : [];
          }),
          loading: false,
          error: null,
        }),
      (error) => setState((s) => ({ ...s, loading: false, error })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

/** Trips I'm a member of (traveller, planner or organizer). */
export function useTrips(uid: string) {
  const q = useMemo(() => query(tripsCol(), where("memberUids", "array-contains", uid)), [uid]);
  return useLiveList<Trip>(q, [q]);
}

export function useTrip(tripId: string) {
  const [state, setState] = useState<Live<WithId<Trip> | null>>({ data: null, loading: true, error: null });
  useEffect(
    () =>
      onSnapshot(
        tripRef(tripId),
        (snap) => {
          const v = snap.data();
          setState({ data: v ? { ...v, id: snap.id } : null, loading: false, error: null });
        },
        (error) => setState({ data: null, loading: false, error }),
      ),
    [tripId],
  );
  return state;
}

export function useItems(tripId: string) {
  const q = useMemo(() => query(itemsCol(tripId)), [tripId]);
  return useLiveList<TripItem>(q, [q]);
}

export function useTodos(tripId: string) {
  const q = useMemo(() => query(todosCol(tripId)), [tripId]);
  return useLiveList<TripTodo>(q, [q]);
}

export type TodoInput = Pick<TripTodo, "text" | "forUids" | "status" | "due">;

/** Add a to-do to a trip; returns its id. */
export async function addTodo(tripId: string, uid: string, t: TodoInput): Promise<string> {
  const now = Date.now();
  const ref = await addDoc(todosCol(tripId), {
    ...t,
    createdBy: uid,
    createdAt: now,
    updatedAt: now,
    doneAt: t.status === "done" ? now : null,
    shop: null,
    via: null,
  });
  return ref.id;
}

/** Edit a to-do; keeps doneAt in step with the status, and a linked shopping item ticked to match. */
export async function updateTodo(
  tripId: string,
  id: string,
  t: Partial<TodoInput>,
  prev: TodoStatus,
  shop: TripTodo["shop"] = null,
): Promise<void> {
  const now = Date.now();
  const doneAt = t.status === undefined || t.status === prev ? {} : { doneAt: t.status === "done" ? now : null };
  const unbought = shop && t.status !== undefined && t.status !== "done" ? { "shop.boughtBy": null } : {};
  await updateDoc(doc(db, "trips", tripId, "todos", id), { ...t, ...doneAt, ...unbought, updatedAt: now });
  if (shop && t.status !== undefined && (t.status === "done") !== (prev === "done")) {
    syncLink({
      side: "todo",
      tripId,
      todoId: id,
      listId: shop.listId,
      itemId: shop.itemId,
      action: t.status === "done" ? "done" : "undone",
    });
  }
}

/** Put a to-do on a shopping list (you must be on the list). */
export async function linkTodo(
  trip: { id: string; title: string },
  todo: { id: string; text: string; status: TodoStatus; due: string | null },
  forNames: string[],
  list: { id: string; name: string },
  uid: string,
  extra: { qty: number | null; note: string },
): Promise<void> {
  const { addLinkedItem } = await import("@/tools/shopping/data");
  const itemId = await addLinkedItem(
    list.id,
    uid,
    { name: todo.text, qty: extra.qty, note: extra.note },
    { tripId: trip.id, todoId: todo.id, tripTitle: trip.title, forNames, due: todo.due },
    todo.status === "done",
  );
  await updateDoc(doc(db, "trips", trip.id, "todos", todo.id), {
    shop: { listId: list.id, itemId, listName: list.name, boughtBy: null },
    updatedAt: Date.now(),
  });
}

/** Take a to-do off its shopping list (the server removes the item, even from a list you're not on). */
export async function unlinkTodo(tripId: string, todoId: string, shop: NonNullable<TripTodo["shop"]>): Promise<void> {
  syncLink({ side: "todo", tripId, todoId, listId: shop.listId, itemId: shop.itemId, action: "unlink" });
  await updateDoc(doc(db, "trips", tripId, "todos", todoId), { shop: null, updatedAt: Date.now() });
}
export async function deleteTodo(tripId: string, id: string): Promise<void> {
  await deleteDoc(doc(db, "trips", tripId, "todos", id));
}

/** Everyone's jet lag settings on this trip, by uid. */
export function useJetlag(tripId: string) {
  const q = useMemo(() => query(jetlagCol(tripId)), [tripId]);
  return useLiveList<JetlagSettings>(q, [q]);
}

export async function saveJetlag(tripId: string, uid: string, s: Partial<JetlagSettings>): Promise<void> {
  await setDoc(doc(db, "trips", tripId, "jetlag", uid), { ...s, updatedAt: Date.now() }, { merge: true });
}

/** Note that the plan's alerts were just exported to a calendar. */
export const markCalendarAdded = (tripId: string, uid: string) =>
  saveJetlag(tripId, uid, { calendarAddedAt: Date.now() });

/** Turn a plan off: its settings and any queued pushes. */
export async function deleteJetlag(tripId: string, uid: string, isMe: boolean): Promise<void> {
  if (isMe) await syncJetlagPushes(uid, tripId, []);
  await deleteDoc(doc(db, "trips", tripId, "jetlag", uid));
}

/**
 * Queue my jet lag alerts as pushes (users/{uid}/pushQueue), replacing the
 * trip's earlier ones that haven't gone out. The server sends them when due.
 * Only your own queue can be written, so each person's phone syncs their own.
 */
export async function syncJetlagPushes(
  uid: string,
  tripId: string,
  alerts: JetlagAlert[],
  sig?: string,
): Promise<void> {
  const group = `jetlag:${tripId}`;
  const col = collection(db, paths.pushQueue(uid));
  const now = Date.now();
  const existing = await getDocs(query(col, where("group", "==", group)));
  const want = new Map(alerts.filter((a) => a.at > now).map((a) => [`jl_${tripId}_${a.key}`, a]));
  await Promise.all(
    existing.docs.filter((d) => d.get("sentAt") === null && !want.has(d.id)).map((d) => deleteDoc(d.ref)),
  );
  const have = new Set(existing.docs.map((d) => d.id));
  await Promise.all(
    [...want].map(([id, a]) =>
      have.has(id) && existing.docs.find((d) => d.id === id)?.get("body") === a.body
        ? undefined
        : setDoc(doc(col, id), {
            toolId: "travel",
            title: a.title,
            body: a.body,
            url: `/tools/travel/trip/${tripId}/jetlag`,
            dueAt: a.at,
            sentAt: null,
            createdAt: now,
            group,
          }),
    ),
  );
  if (sig !== undefined) await saveJetlag(tripId, uid, { syncedSig: sig });
}

export function useDocs(tripId: string) {
  const q = useMemo(() => query(docsCol(tripId)), [tripId]);
  return useLiveList<TripDoc>(q, [q]);
}

/** Wallet documents I can see (mine and my household's). */
export function useWallet(uid: string) {
  const q = useMemo(() => query(walletCol(), where("viewerUids", "array-contains", uid)), [uid]);
  return useLiveList<WalletDoc>(q, [q]);
}

/** Everyone who has signed in to Toolbox (approved people only), by email. */

/** Travel preferences: who shares my wallet. users/{uid}/tools/travel/settings/prefs */
export interface TravelPrefs {
  householdUids: string[];
}
const prefsRef = (uid: string) => doc(db, "users", uid, "tools", "travel", "settings", "prefs");
export function useTravelPrefs(uid: string): [TravelPrefs, (p: Partial<TravelPrefs>) => Promise<void>] {
  const [prefs, setPrefs] = useState<TravelPrefs>({ householdUids: [] });
  useEffect(
    () =>
      onSnapshot(prefsRef(uid), (snap) => {
        const d = snap.data() as Partial<TravelPrefs> | undefined;
        setPrefs({ householdUids: d?.householdUids ?? [] });
      }),
    [uid],
  );
  const update = async (p: Partial<TravelPrefs>) => {
    await setDoc(prefsRef(uid), p, { merge: true });
  };
  return [prefs, update];
}

/** Save the flight lookup key where only the server can read it. */
/** Save the flight lookup key for everyone. It's write-only: the app can never read it back. */
export async function saveLookupKey(key: string, savedBy: string): Promise<void> {
  await setDoc(
    doc(db, "config", "integrations"),
    { aerodataboxKey: key.trim(), updatedAt: Date.now(), updatedBy: savedBy },
    { merge: true },
  );
}

/** Ask the server whether the shared flight lookup key is set. */
export async function fetchLookupStatus(): Promise<FlightLookupStatus> {
  return (await httpsCallable<void, FlightLookupStatus>(functions, "flightLookupStatus")()).data;
}

/** Delete a trip with everything in it (items, to-dos, documents and their file chunks). */
export async function deleteTripDeep(tripId: string): Promise<void> {
  const del = deleteDoc;
  const [items, docs, todos, jetlag] = await Promise.all([
    getDocs(collection(db, "trips", tripId, "items")),
    getDocs(collection(db, "trips", tripId, "docs")),
    getDocs(collection(db, "trips", tripId, "todos")),
    getDocs(collection(db, "trips", tripId, "jetlag")),
  ]);
  for (const d of docs.docs) {
    const chunks = await getDocs(collection(d.ref, "chunks"));
    await Promise.all(chunks.docs.map((c) => del(c.ref)));
    await del(d.ref);
  }
  await Promise.all([...items.docs, ...todos.docs, ...jetlag.docs].map((i) => del(i.ref)));
  await del(doc(db, "trips", tripId));
}

/** Create or update a wallet document, stamping createdAt/updatedAt. */
export async function saveWalletDoc(
  id: string,
  data: Omit<WalletDoc, "createdAt" | "updatedAt">,
  createdAt: number | null,
): Promise<void> {
  const now = Date.now();
  const full: WalletDoc = { ...data, createdAt: createdAt ?? now, updatedAt: now };
  await setDoc(rawWalletDoc(id), full);
}
