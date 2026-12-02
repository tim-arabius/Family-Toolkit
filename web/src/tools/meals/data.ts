import { useEffect, useMemo, useState } from "react";
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  increment,
  onSnapshot,
  query,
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
  listItemSchema,
  mealsConfigSchema,
  mealsPrefsSchema,
  mealWeekSchema,
  paths,
  planListMerge,
  recipeSchema,
  type AiProvider,
  type FindRecipesRequest,
  type FindRecipesResponse,
  type MealWeek,
  type MealsAiStatus,
  type MealsConfig,
  type MealsPrefs,
  type NeededIngredient,
  type Recipe,
  type RecipeDraft,
  type RecipeFromUrlRequest,
  type RecipeFromUrlResponse,
  type Slot,
} from "@toolbox/shared";
import { db, functions } from "@/firebase";
import type { WithId } from "@/lib/firestore";
import { queueAddedNotify, type Person } from "@/tools/shopping/data";
import { TOOL_ID } from "./model";

function conv<T extends DocumentData>(
  schema: z.ZodType<T>,
): FirestoreDataConverter<T | null> {
  return {
    toFirestore: (v) => v as DocumentData,
    fromFirestore: (snap, opts) => {
      const r = schema.safeParse(snap.data(opts));
      if (!r.success)
        console.warn("Skipping malformed", snap.ref.path, r.error.issues[0]);
      return r.success ? r.data : null;
    },
  };
}

const weeksCol = () =>
  collection(db, "weeks").withConverter(conv(mealWeekSchema));
const recipesCol = () =>
  collection(db, "recipes").withConverter(conv(recipeSchema));

interface Live<T> {
  data: T;
  loading: boolean;
}

function useLiveQuery<T>(q: Query<T | null>): Live<WithId<T>[]> {
  const [state, setState] = useState<Live<WithId<T>[]>>({
    data: [],
    loading: true,
  });
  useEffect(
    () =>
      onSnapshot(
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
      ),
    [q],
  );
  return state;
}

export function useWeeks(uid: string) {
  return useLiveQuery(
    useMemo(
      () => query(weeksCol(), where("memberUids", "array-contains", uid)),
      [uid],
    ),
  );
}

export function useRecipes() {
  return useLiveQuery(useMemo(() => query(recipesCol()), []));
}

/** Live single document at `path` (validated), or null until it loads / if it doesn't exist. */
function useDocLive<T extends DocumentData>(
  path: string,
  schema: z.ZodType<T>,
): T | null {
  const [state, setState] = useState<{ path: string; data: T | null }>({
    path: "",
    data: null,
  });
  useEffect(
    () =>
      onSnapshot(
        doc(db, path).withConverter(conv(schema)),
        (snap) => setState({ path, data: snap.data() ?? null }),
        () => setState({ path, data: null }),
      ),
    [path, schema],
  );
  return state.path === path ? state.data : null;
}

export function usePrefs(uid: string): MealsPrefs {
  return (
    useDocLive(
      `${paths.toolCollection(uid, TOOL_ID, "prefs")}/main`,
      mealsPrefsSchema,
    ) ?? mealsPrefsSchema.parse({})
  );
}

export function useConfig(): MealsConfig {
  return (
    useDocLive("config/meals", mealsConfigSchema) ?? mealsConfigSchema.parse({})
  );
}

export const savePrefs = (uid: string, p: Partial<MealsPrefs>) =>
  setDoc(doc(db, paths.toolCollection(uid, TOOL_ID, "prefs"), "main"), p, {
    merge: true,
  });

export const saveConfig = (p: Partial<MealsConfig>) =>
  setDoc(
    doc(db, "config", "meals"),
    { ...p, updatedAt: Date.now() },
    { merge: true },
  );

/** Keys go to the write-only config/integrations doc; nobody can read them back. */
export const saveAiKey = (provider: AiProvider, key: string, by: string) =>
  setDoc(
    doc(db, "config", "integrations"),
    {
      [`${provider}Key`]: key.trim(),
      [`${provider}SetBy`]: by,
      [`${provider}SetAt`]: Date.now(),
    },
    { merge: true },
  );

// ---- Weeks ------------------------------------------------------------------------------------

export async function createWeek(
  me: Person,
  start: string,
  slots: MealWeek["slots"] = {},
  others: Person[] = [],
) {
  const now = Date.now();
  const people = [me, ...others.filter((p) => p.uid !== me.uid)];
  const week: MealWeek = {
    start,
    createdBy: me.uid,
    createdAt: now,
    members: Object.fromEntries(
      people.map((p) => [p.uid, { name: p.name, email: p.email }]),
    ),
    memberUids: people.map((p) => p.uid),
    slots,
    showBreakfast: Object.keys(slots).some((k) => k.endsWith(":breakfast")),
    shopped: null,
    updatedAt: now,
  };
  const ref = doc(collection(db, "weeks"));
  await setDoc(ref, week);
  return ref.id;
}

export const updateWeek = (id: string, patch: Partial<MealWeek>) =>
  updateDoc(doc(db, "weeks", id), { ...patch, updatedAt: Date.now() });

/** Set or clear one slot. Planning a recipe counts towards its "cooked" total. */
export async function setSlot(
  week: WithId<MealWeek>,
  key: string,
  slot: Slot | null,
) {
  const prev = week.slots[key];
  await updateDoc(doc(db, "weeks", week.id), {
    [`slots.${key}`]: slot ?? deleteField(),
    updatedAt: Date.now(),
  });
  const prevId = prev?.kind === "recipe" ? prev.recipeId : null;
  const nextId = slot?.kind === "recipe" ? slot.recipeId : null;
  if (prevId === nextId) return;
  const date = new Date(`${key.slice(0, 10)}T12:00:00`).getTime();
  if (prevId)
    await updateDoc(doc(db, "recipes", prevId), {
      cookedCount: increment(-1),
    }).catch(() => {});
  if (nextId)
    await updateDoc(doc(db, "recipes", nextId), {
      cookedCount: increment(1),
      lastCookedAt: date,
    }).catch(() => {});
}

export const addWeekMember = (id: string, p: Person) =>
  updateDoc(doc(db, "weeks", id), {
    [`members.${p.uid}`]: { name: p.name, email: p.email },
    memberUids: arrayUnion(p.uid),
    updatedAt: Date.now(),
  });

export const removeWeekMember = (id: string, uid: string) =>
  updateDoc(doc(db, "weeks", id), {
    [`members.${uid}`]: deleteField(),
    memberUids: arrayRemove(uid),
    updatedAt: Date.now(),
  });

export const deleteWeek = (id: string) => deleteDoc(doc(db, "weeks", id));

// ---- Recipes ----------------------------------------------------------------------------------

export async function saveNewRecipe(
  draft: RecipeDraft,
  me: Person,
): Promise<string> {
  const now = Date.now();
  const recipe: Recipe = {
    ...draft,
    createdBy: me.uid,
    createdByName: me.name,
    createdAt: now,
    updatedAt: now,
    cookedCount: 0,
    lastCookedAt: null,
    favoriteUids: [],
    via: null,
  };
  const ref = doc(collection(db, "recipes"));
  await setDoc(ref, recipe);
  return ref.id;
}

export const updateRecipe = (id: string, patch: Partial<Recipe>) =>
  updateDoc(doc(db, "recipes", id), { ...patch, updatedAt: Date.now() });

export const setFavorite = (id: string, uid: string, on: boolean) =>
  updateDoc(doc(db, "recipes", id), {
    favoriteUids: on ? arrayUnion(uid) : arrayRemove(uid),
  });

export const deleteRecipe = (id: string) => deleteDoc(doc(db, "recipes", id));

// ---- AI ---------------------------------------------------------------------------------------

/** Readable message for a failed AI call ("no-key" means nobody has set a key yet). */
export function aiError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/no-key/.test(msg))
    return "No AI key is set yet. Add one in Meals settings.";
  if (/internal/i.test(msg) && !/AI/.test(msg))
    return "Something went wrong. Try again.";
  return msg.replace(/^FirebaseError:\s*/, "");
}

export const recipeFromUrl = async (url: string) =>
  (
    await httpsCallable<RecipeFromUrlRequest, RecipeFromUrlResponse>(
      functions,
      "recipeFromUrl",
      { timeout: 180_000 },
    )({ url })
  ).data;

export const findRecipes = async (description: string) =>
  (
    await httpsCallable<FindRecipesRequest, FindRecipesResponse>(
      functions,
      "findRecipes",
      { timeout: 180_000 },
    )({
      description,
    })
  ).data;

export const aiStatus = async (test = false) =>
  (
    await httpsCallable<{ test?: boolean }, MealsAiStatus>(
      functions,
      "mealsAiStatus",
      { timeout: 120_000 },
    )({ test })
  ).data;

// ---- Shopping hand-off --------------------------------------------------------------------------

/**
 * Put a week's ingredients on a shopping list (see planListMerge in shared/src/meals.ts: items
 * already waiting get the amount added, new ones carry a "Meals · dates" badge).
 */
export async function sendToList(
  listId: string,
  uid: string,
  listName: string,
  weekId: string,
  label: string,
  needed: NeededIngredient[],
): Promise<number> {
  const snap = await getDocs(collection(db, "lists", listId, "items"));
  const existing = snap.docs.flatMap((d) => {
    const r = listItemSchema.safeParse(d.data());
    return r.success ? [{ id: d.id, item: r.data }] : [];
  });
  const now = Date.now();
  const plan = planListMerge(existing, needed, { uid, weekId, label, now });
  const batch = writeBatch(db);
  for (const u of plan.updates) batch.update(doc(db, "lists", listId, "items", u.id), u.patch);
  for (const item of plan.creates) {
    batch.set(doc(collection(db, "lists", listId, "items")), item);
    queueAddedNotify(listId, item.name);
  }
  batch.update(doc(db, "lists", listId), { updatedAt: now });
  batch.update(doc(db, "weeks", weekId), {
    shopped: { at: now, listId, listName, count: needed.length },
    updatedAt: now,
  });
  await batch.commit();
  return needed.length;
}
