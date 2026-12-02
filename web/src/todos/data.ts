import { useEffect, useMemo, useState } from "react";
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type FirestoreDataConverter,
} from "firebase/firestore";
import type { z } from "zod";
import {
  dayOf,
  nextDue,
  paths,
  remindInstant,
  todoListSchema,
  todoSchema,
  tripSchema,
  tripTodoSchema,
  type Todo,
  type TodoList,
  type Trip,
  type TripTodo,
  type TodoSyncRequest,
} from "@toolbox/shared";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "@/firebase";
import type { WithId } from "@/lib/firestore";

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
const listsCol = () => collection(db, "todoLists").withConverter(conv(todoListSchema));
const todosCol = (listId: string) => collection(db, "todoLists", listId, "todos").withConverter(conv(todoSchema));

export interface Person {
  uid: string;
  name: string;
  email: string;
}

/** A to-do from one of my lists, or a trip to-do that's mine (or everyone's). */
export type AnyTodo =
  | { source: "list"; key: string; listId: string; id: string; list: WithId<TodoList>; t: Todo }
  | { source: "trip"; key: string; tripId: string; id: string; trip: WithId<Trip>; t: TripTodo };

const rows = <T,>(s: { docs: { id: string; data: () => T | null }[] }) =>
  s.docs.flatMap((d) => {
    const v = d.data();
    return v ? [{ ...v, id: d.id }] : [];
  });

/** Everything To-dos shows: my lists and their to-dos, and my trip to-dos, all live. */
export function useAllTodos(uid: string) {
  const [lists, setLists] = useState<WithId<TodoList>[] | null>(null);
  const [todos, setTodos] = useState<Record<string, WithId<Todo>[]>>({});
  const [trips, setTrips] = useState<WithId<Trip>[]>([]);
  const [tripTodos, setTripTodos] = useState<Record<string, WithId<TripTodo>[]>>({});

  useEffect(
    () =>
      onSnapshot(
        query(listsCol(), where("memberUids", "array-contains", uid)),
        (s) => setLists(rows(s)),
        () => setLists([]),
      ),
    [uid],
  );
  const listIds = (lists ?? []).map((l) => l.id).join(",");
  useEffect(() => {
    const u = listIds
      .split(",")
      .filter(Boolean)
      .map((id) => onSnapshot(todosCol(id), (s) => setTodos((m) => ({ ...m, [id]: rows(s) })), () => undefined));
    return () => u.forEach((f) => f());
  }, [listIds]);
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, "trips").withConverter(conv(tripSchema)), where("memberUids", "array-contains", uid)),
        (s) => setTrips(rows(s)),
        () => setTrips([]),
      ),
    [uid],
  );
  const tripIds = trips.map((t) => t.id).join(",");
  useEffect(() => {
    const u = tripIds
      .split(",")
      .filter(Boolean)
      .map((id) =>
        onSnapshot(
          collection(db, "trips", id, "todos").withConverter(conv(tripTodoSchema)),
          (s) => setTripTodos((m) => ({ ...m, [id]: rows(s) })),
          () => undefined,
        ),
      );
    return () => u.forEach((f) => f());
  }, [tripIds]);

  const all = useMemo<AnyTodo[]>(() => {
    const out: AnyTodo[] = [];
    for (const l of lists ?? [])
      for (const t of todos[l.id] ?? []) out.push({ source: "list", key: `l:${l.id}:${t.id}`, listId: l.id, id: t.id, list: l, t });
    for (const tr of trips)
      for (const t of tripTodos[tr.id] ?? [])
        if (!t.forUids.length || t.forUids.includes(uid))
          out.push({ source: "trip", key: `t:${tr.id}:${t.id}`, tripId: tr.id, id: t.id, trip: tr, t });
    return out;
  }, [lists, todos, trips, tripTodos, uid]);

  return { lists: (lists ?? []).sort((a, b) => a.createdAt - b.createdAt), trips, all, loading: lists === null };
}

// ---- Normalised view of either kind --------------------------------------------------------------

export const titleOf = (x: AnyTodo) => (x.source === "list" ? x.t.title : x.t.text);
export const dueOf = (x: AnyTodo) => x.t.due;
export const timeOf = (x: AnyTodo) => (x.source === "list" ? x.t.time : null);
export const isDone = (x: AnyTodo) => (x.source === "list" ? x.t.done : x.t.status === "done");
export const doneAtOf = (x: AnyTodo) => x.t.doneAt;
export const forOf = (x: AnyTodo): string[] => (x.source === "list" ? (x.t.forUid ? [x.t.forUid] : []) : x.t.forUids);
export const sortKey = (x: AnyTodo) => `${dueOf(x) ?? "9999"}T${timeOf(x) ?? "99:99"}${titleOf(x)}`;
export const itemPath = (x: AnyTodo) =>
  x.source === "list" ? `/todos/item/${x.listId}/${x.id}` : `/tools/travel/trip/${x.tripId}/todo/${x.id}`;

// ---- Lists --------------------------------------------------------------------------------------

export async function createList(me: Person, name: string, others: Person[] = []): Promise<string> {
  const people = [me, ...others.filter((p) => p.uid !== me.uid)];
  const now = Date.now();
  const list: TodoList = {
    name: name.trim(),
    createdBy: me.uid,
    createdAt: now,
    members: Object.fromEntries(people.map((p) => [p.uid, { name: p.name, email: p.email }])),
    memberUids: people.map((p) => p.uid),
    updatedAt: now,
  };
  const ref = doc(collection(db, "todoLists"));
  await setDoc(ref, list);
  return ref.id;
}

/**
 * First visit: a private Personal list, and a Home list shared with everyone else on Toolbox
 * (unless one of them already made it and shared it with me).
 */
export async function seedLists(me: Person, others: Person[], lists: WithId<TodoList>[]) {
  const prefs = doc(db, paths.toolCollection(me.uid, "todos", "prefs"), "main");
  if ((await getDoc(prefs)).get("seeded")) return;
  await setDoc(prefs, { seeded: true });
  if (!lists.some((l) => l.name === "Personal" && l.createdBy === me.uid)) await createList(me, "Personal");
  if (!lists.some((l) => l.name.toLowerCase() === "home")) await createList(me, "Home", others);
}

export const renameList = (id: string, name: string) =>
  updateDoc(doc(db, "todoLists", id), { name: name.trim(), updatedAt: Date.now() });

export const addListMember = (id: string, p: Person) =>
  updateDoc(doc(db, "todoLists", id), {
    [`members.${p.uid}`]: { name: p.name, email: p.email },
    memberUids: arrayUnion(p.uid),
    updatedAt: Date.now(),
  });

export const removeListMember = (id: string, uid: string) =>
  updateDoc(doc(db, "todoLists", id), {
    [`members.${uid}`]: deleteField(),
    memberUids: arrayRemove(uid),
    updatedAt: Date.now(),
  });

export async function deleteListDeep(id: string) {
  const snap = await getDocs(collection(db, "todoLists", id, "todos"));
  for (let i = 0; i < snap.docs.length; i += 400) {
    const b = writeBatch(db);
    snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
    await b.commit();
  }
  await deleteDoc(doc(db, "todoLists", id));
}

// ---- To-dos -------------------------------------------------------------------------------------

/** Tell the server a to-do changed (reminders and notifications). Fire and forget; retried next change. */
const sync = (listId: string, todoId: string, prev: Pick<Todo, "forUid" | "done"> | null) =>
  void httpsCallable<TodoSyncRequest, { ok: true }>(functions, "todoSync")({
    listId,
    todoId,
    prev: prev ? { forUid: prev.forUid, done: prev.done } : null,
  }).catch((e: unknown) => console.warn("To-do sync failed", e));

export type TodoInput = Pick<Todo, "title" | "note" | "due" | "time" | "repeat" | "forUid" | "remind">;

export async function addTodo(listId: string, uid: string, t: TodoInput): Promise<string> {
  const now = Date.now();
  const ref = doc(collection(db, "todoLists", listId, "todos"));
  const todo: Todo = {
    ...t,
    title: t.title.trim(),
    remindAt: remindInstant(t),
    done: false,
    doneAt: null,
    doneBy: null,
    createdBy: uid,
    createdAt: now,
    updatedAt: now,
    updatedBy: uid,
    via: null,
  };
  await setDoc(ref, todo);
  sync(listId, ref.id, null);
  return ref.id;
}

/** Save edits; moving to another list moves the to-do. */
export async function saveTodo(fromListId: string, id: string, toListId: string, prev: Todo, t: TodoInput, uid: string) {
  const next: Todo = { ...prev, ...t, title: t.title.trim(), remindAt: remindInstant(t), updatedAt: Date.now(), updatedBy: uid };
  if (fromListId === toListId) {
    await setDoc(doc(db, "todoLists", toListId, "todos", id), next);
    sync(toListId, id, prev);
    return;
  }
  const b = writeBatch(db);
  const moved = doc(collection(db, "todoLists", toListId, "todos"));
  b.set(moved, next);
  b.delete(doc(db, "todoLists", fromListId, "todos", id));
  await b.commit();
  sync(fromListId, id, prev);
  sync(toListId, moved.id, null);
}

/**
 * Tick off (or un-tick) a list to-do. A repeating one comes straight back with its next date;
 * a done copy is kept so it shows under "Done today" and its creator hears about it.
 */
export async function toggleTodo(listId: string, id: string, t: Todo, uid: string) {
  const ref = doc(db, "todoLists", listId, "todos", id);
  const now = Date.now();
  if (t.done) {
    await updateDoc(ref, { done: false, doneAt: null, doneBy: null, updatedAt: now, updatedBy: uid });
    sync(listId, id, t);
    return;
  }
  const next = nextDue(t.due, t.repeat, dayOf(new Date()));
  if (!next) {
    await updateDoc(ref, { done: true, doneAt: now, doneBy: uid, updatedAt: now, updatedBy: uid });
    sync(listId, id, t);
    return;
  }
  const b = writeBatch(db);
  const copy = doc(collection(db, "todoLists", listId, "todos"));
  b.set(copy, {
    ...t,
    repeat: "none",
    remind: false,
    remindAt: null,
    done: true,
    doneAt: now,
    doneBy: uid,
    updatedAt: now,
    updatedBy: uid,
  } satisfies Todo);
  b.update(ref, { due: next, remindAt: remindInstant({ ...t, due: next }), updatedAt: now, updatedBy: uid });
  await b.commit();
  sync(listId, id, t);
  sync(listId, copy.id, { forUid: t.forUid, done: false });
}

export async function deleteTodo(listId: string, id: string) {
  await deleteDoc(doc(db, "todoLists", listId, "todos", id));
  sync(listId, id, null);
}
