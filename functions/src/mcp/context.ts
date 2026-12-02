/**
 * What every Toolbox MCP tool runs with: the signed-in person, and access checks.
 *
 * Tools write with the Admin SDK, which skips firestore.rules, so the checks here repeat the
 * rules: you only reach trips, weeks and lists you're a member of, recipes are shared with
 * everyone approved, and only a recipe's creator deletes it. Anything not found or not yours
 * reads as "not found", like the app.
 */
import { getFirestore, type DocumentSnapshot, type Firestore } from "firebase-admin/firestore";
import {
  assistantLabel,
  directoryEntrySchema,
  mealWeekSchema,
  shoppingListSchema,
  tripSchema,
  type McpArea,
  type MealWeek,
  type ShoppingList,
  type Trip,
} from "@toolbox/shared";
import type { McpUser } from "./oauth.js";

export class ToolError extends Error {}

export interface Ctx {
  user: McpUser;
  /** "Claude" */
  via: string;
  /** The app's address, e.g. https://my-toolbox.web.app */
  base: string;
  db: Firestore;
  /** Full link into the app. */
  link: (path: string) => string;
  /** Record a change for Settings → Recent changes. */
  log: (area: McpArea, text: string, where?: string, path?: string | null) => Promise<void>;
  trip: (id: string) => Promise<Trip & { id: string }>;
  list: (id: string) => Promise<ShoppingList & { id: string }>;
  week: (id: string) => Promise<MealWeek & { id: string }>;
  /** Someone on Toolbox by email (they must have signed in once). */
  person: (email: string) => Promise<{ uid: string; name: string; email: string }>;
}

function member<T extends { memberUids: string[] }>(
  snap: DocumentSnapshot,
  parse: (v: unknown) => { success: true; data: T } | { success: false },
  uid: string,
  what: string,
): T & { id: string } {
  const r = parse(snap.data());
  if (!snap.exists || !r.success || !r.data.memberUids.includes(uid))
    throw new ToolError(`${what} not found (or not shared with you). Use the list tool to find its id.`);
  return { ...r.data, id: snap.id };
}

export function makeCtx(user: McpUser, base: string): Ctx {
  const db = getFirestore();
  const via = assistantLabel(user.clientName);
  const link = (path: string) => `${base}${path}`;
  return {
    user,
    via,
    base,
    db,
    link,
    log: async (area, text, where = "", path = null) => {
      await db
        .collection(`users/${user.uid}/mcpLog`)
        .add({ at: Date.now(), area, text, where, link: path, clientName: via })
        .catch(() => undefined);
    },
    trip: async (id) =>
      member(await db.doc(`trips/${safeId(id)}`).get(), (v) => tripSchema.safeParse(v), user.uid, "Trip"),
    list: async (id) =>
      member(await db.doc(`lists/${safeId(id)}`).get(), (v) => shoppingListSchema.safeParse(v), user.uid, "List"),
    week: async (id) =>
      member(await db.doc(`weeks/${safeId(id)}`).get(), (v) => mealWeekSchema.safeParse(v), user.uid, "Week"),
    person: async (email) => {
      const e = email.trim().toLowerCase();
      const r = directoryEntrySchema.safeParse((await db.doc(`directory/${e}`).get()).data());
      if (!r.success) throw new ToolError(`Nobody with the email ${e} has signed in to Toolbox yet.`);
      return { uid: r.data.uid, name: r.data.name, email: e };
    },
  };
}

/** Document ids from the assistant: plain ids only, never paths. */
export function safeId(id: string): string {
  if (!/^[\w-]{1,128}$/.test(id)) throw new ToolError(`"${id}" isn't a valid id.`);
  return id;
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
