/**
 * Who can use this Toolbox: access/{email} = { role: "admin" | "member" }.
 *
 * The first admin comes from the install settings (functions/.env.<project>, written by the
 * installer and never published): OWNER_EMAIL, and optionally INITIAL_MEMBERS (comma-separated).
 * The first time anyone signs in, `ensureAccess` creates those entries; after that, admins manage
 * people in Settings → People. If every admin has been removed, the owner becomes admin again.
 */
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import type { AccessRole } from "@toolbox/shared";

const db = () => getFirestore();
const owner = () => (process.env.OWNER_EMAIL ?? "").trim().toLowerCase();
const initialMembers = () =>
  (process.env.INITIAL_MEMBERS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

type Auth = { uid?: string; token: { email?: string; email_verified?: boolean } } | undefined;

/**
 * New install (or after an update that moved the list into the database): create the owner as
 * admin and any initial members, once. If every admin has since been removed, the owner is made
 * admin again. Runs at most once per server instance unless something's missing.
 */
let bootstrapped = false;
export async function ensureBootstrapped(): Promise<void> {
  if (bootstrapped) return;
  const own = owner();
  const setup = db().doc("config/setup");
  const done = (await setup.get()).get("bootstrapped") === true;
  const admins = await db().collection("access").where("role", "==", "admin").limit(1).get();
  if (own && (!done || admins.empty)) {
    const now = Date.now();
    const batch = db().batch();
    batch.set(db().doc(`access/${own}`), { role: "admin", addedBy: "installer", addedAt: now }, { merge: true });
    if (!done)
      for (const m of initialMembers())
        if (m !== own) batch.set(db().doc(`access/${m}`), { role: "member", addedBy: "installer", addedAt: now }, { merge: true });
    batch.set(setup, { bootstrapped: true, at: now }, { merge: true });
    await batch.commit();
    cache.clear();
    logger.info("Access bootstrapped", { members: initialMembers().length });
  }
  bootstrapped = !!own || done;
}

// A short cache: functions are called in bursts, and access rarely changes.
const cache = new Map<string, { role: AccessRole | null; at: number }>();
export async function roleOf(email: string | null | undefined): Promise<AccessRole | null> {
  const e = (email ?? "").toLowerCase();
  if (!e) return null;
  const hit = cache.get(e);
  if (hit && Date.now() - hit.at < 30_000) return hit.role;
  await ensureBootstrapped();
  const snap = await db().doc(`access/${e}`).get();
  const role = snap.exists ? ((snap.get("role") as AccessRole) ?? "member") : null;
  cache.set(e, { role, at: Date.now() });
  return role;
}

export const isApprovedEmail = async (email: string | null | undefined) => (await roleOf(email)) !== null;

export async function requireApproved(auth: Auth): Promise<void> {
  if (!auth) throw new HttpsError("unauthenticated", "Sign in first.");
  if (!auth.token.email_verified || !(await isApprovedEmail(auth.token.email)))
    throw new HttpsError("permission-denied", "Not allowed.");
}

export async function requireAdmin(auth: Auth): Promise<void> {
  await requireApproved(auth);
  if ((await roleOf(auth!.token.email)) !== "admin") throw new HttpsError("permission-denied", "Admins only.");
}

/**
 * Called by the app at every sign-in, before anything else. Sets up the first admin (and any
 * initial members) on a new install, and returns the caller's role, or null if they're not on
 * the list.
 */
export const ensureAccess = onCall<{ timeZone?: string }, Promise<{ role: AccessRole | null }>>(async (req) => {
  const email = req.auth?.token.email?.toLowerCase();
  if (!req.auth || !email || !req.auth.token.email_verified) throw new HttpsError("unauthenticated", "Sign in first.");
  cache.delete(email);
  const role = await roleOf(email);
  // The owner's phone knows the household's time zone (used for date-based alerts).
  const tz = String(req.data?.timeZone ?? "");
  if (email === owner() && tz) {
    const app = db().doc("config/app");
    if (!(await app.get()).get("timeZone")) await app.set({ timeZone: tz }, { merge: true });
  }
  return { role };
});

/** The household time zone (config/app.timeZone, else TIMEZONE in the install settings, else UTC). */
export async function householdTimeZone(): Promise<string> {
  const tz = (await db().doc("config/app").get()).get("timeZone") as string | undefined;
  return tz || process.env.TIMEZONE || "UTC";
}
