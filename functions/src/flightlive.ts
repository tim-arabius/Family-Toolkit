/**
 * Flight mode's live status, from AeroDataBox (the same key as flight lookup).
 *
 * When someone's flight mode starts, `flightLive` subscribes to the flight's alerts: AeroDataBox
 * then POSTs each change (status, gate, revised times) to `flightAlert`, which updates the trip
 * item and notifies the people on it. Subscribing is free; each update costs 1 unit (the free
 * plan has 400 a month). `flightLive` with refresh:true also asks for the status now (2 units),
 * at most every 5 minutes per flight.
 *
 *   flightSubs/{flightNumber}   server-only: subscription id and the trip items it feeds
 */
import { randomBytes } from "node:crypto";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import {
  liveChange,
  liveOf,
  pickLeg,
  tripItemSchema,
  tripSchema,
  type AdbFlight,
  type FlightLive,
  type TripItem,
} from "@toolbox/shared";
import { pushToUser } from "./push.js";
import { requireApproved } from "./travel.js";

const HOST = "aerodatabox.p.rapidapi.com";
const REFRESH_MIN_MS = 5 * 60_000;
const db = () => getFirestore();

async function settings() {
  const ref = db().doc("config/integrations");
  const snap = await ref.get();
  const key = snap.get("aerodataboxKey") as string | undefined;
  let secret = snap.get("flightHookSecret") as string | undefined;
  if (key && !secret) {
    secret = randomBytes(24).toString("base64url");
    await ref.set({ flightHookSecret: secret }, { merge: true });
  }
  return { key, secret };
}

const adb = (key: string, path: string, init: RequestInit = {}) =>
  fetch(`https://${HOST}${path}`, {
    ...init,
    headers: { "X-RapidAPI-Key": key, "X-RapidAPI-Host": HOST, "content-type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(20_000),
  });

const flightNo = (i: TripItem) => `${i.carrierCode}${i.number}`.replace(/\s+/g, "").toUpperCase();

/** Everyone on an item: its travellers, or everyone travelling on the trip. */
async function peopleOn(tripId: string, item: TripItem): Promise<string[]> {
  if (item.travellerUids.length) return item.travellerUids;
  const t = tripSchema.safeParse((await db().doc(`trips/${tripId}`).get()).data());
  return t.success ? Object.entries(t.data.members).filter(([, m]) => m.travelling).map(([u]) => u) : [];
}

/** Save a new live status on an item and tell its people what changed. */
async function applyLive(tripId: string, itemId: string, f: AdbFlight) {
  const ref = db().doc(`trips/${tripId}/items/${itemId}`);
  const parsed = tripItemSchema.safeParse((await ref.get()).data());
  if (!parsed.success) return;
  const item = parsed.data;
  const next = liveOf(f, Date.now());
  const change = liveChange(item.live, next, item.startUtc);
  await ref.update({ live: { ...next, subscriptionId: item.live?.subscriptionId ?? null } satisfies FlightLive });
  if (!change || item.done.start) return;
  const label = `${item.carrierCode} ${item.number}`.trim();
  for (const uid of await peopleOn(tripId, item))
    await pushToUser(uid, { title: `${label}: ${change.split(". ")[0]}`, body: change, url: "/?flight=1" }).catch(() => undefined);
}

async function fetchNow(key: string, item: TripItem): Promise<AdbFlight | null> {
  const res = await adb(key, `/flights/number/${encodeURIComponent(flightNo(item))}/${item.start.slice(0, 10)}?withAircraftImage=false&withLocation=false`);
  if (res.status === 204 || res.status === 404) return null;
  if (res.status === 429) throw new HttpsError("resource-exhausted", "This month's flight updates are used up.");
  if (!res.ok) throw new HttpsError("unavailable", "Flight status is unavailable right now.");
  const body = (await res.json()) as AdbFlight[] | AdbFlight;
  return pickLeg(Array.isArray(body) ? body : [body], item.from?.code ?? "");
}

/** Subscribe to a flight's alerts once (shared by every trip item on that flight). */
async function subscribe(key: string, secret: string, tripId: string, itemId: string, item: TripItem) {
  const num = flightNo(item);
  const subRef = db().doc(`flightSubs/${num}`);
  const existing = await subRef.get();
  const target = `${tripId}/${itemId}`;
  if (existing.exists) {
    await subRef.update({ targets: FieldValue.arrayUnion(target) });
    return existing.get("subscriptionId") as string;
  }
  // Keep a few credits on the alert balance (refills cost API units, so only a little at a time).
  try {
    const bal = (await (await adb(key, "/subscriptions/balance")).json()) as { creditsRemaining?: number; credits?: number };
    if ((bal.creditsRemaining ?? bal.credits ?? 0) < 10)
      await adb(key, "/subscriptions/balance/refill", { method: "POST", body: JSON.stringify({ credits: 20 }) });
  } catch (e) {
    logger.warn("Alert balance check failed", { error: String(e) });
  }
  const project = process.env.GCLOUD_PROJECT ?? "";
  const url = `https://${project}.web.app/hooks/flight/${secret}`;
  const res = await adb(key, `/subscriptions/webhook/FlightByNumber/${encodeURIComponent(num)}`, {
    method: "POST",
    body: JSON.stringify({ url, maxDeliveryRetries: 2 }),
  });
  if (!res.ok) {
    logger.warn("Flight alert subscribe failed", { status: res.status, body: (await res.text()).slice(0, 300) });
    return null;
  }
  const sub = (await res.json()) as { id?: string };
  if (!sub.id) return null;
  await subRef.set({ subscriptionId: sub.id, number: num, targets: [target], createdAt: Date.now() });
  return sub.id;
}

/**
 * Callable from flight mode: make sure the flight is watched (and has a status), and with
 * refresh:true ask for the latest now. Only people on the trip.
 */
export const flightLive = onCall<{ tripId?: string; itemId?: string; refresh?: boolean }, Promise<{ ok: boolean; message?: string }>>(
  async (req) => {
    await requireApproved(req.auth);
    const uid = req.auth!.uid;
    const tripId = String(req.data?.tripId ?? "");
    const itemId = String(req.data?.itemId ?? "");
    if (!/^[\w-]{1,64}$/.test(tripId) || !/^[\w-]{1,64}$/.test(itemId)) throw new HttpsError("invalid-argument", "Bad request.");
    const trip = tripSchema.safeParse((await db().doc(`trips/${tripId}`).get()).data());
    if (!trip.success || !trip.data.memberUids.includes(uid)) throw new HttpsError("not-found", "No such trip.");
    const ref = db().doc(`trips/${tripId}/items/${itemId}`);
    const parsed = tripItemSchema.safeParse((await ref.get()).data());
    if (!parsed.success || parsed.data.kind !== "flight" || !flightNo(parsed.data).match(/^[A-Z0-9]{2}\d/))
      return { ok: false, message: "Live status needs the airline code and flight number." };
    const item = parsed.data;
    const { key, secret } = await settings();
    if (!key || !secret) return { ok: false, message: "Flight lookup isn't set up (no AeroDataBox key in Travel settings)." };
    if (!item.live?.subscriptionId) {
      const subId = await subscribe(key, secret, tripId, itemId, item).catch(() => null);
      if (subId) await ref.update({ live: { ...(item.live ?? { status: "Unknown", updatedAt: 0 }), subscriptionId: subId } });
    }
    const stale = !item.live || Date.now() - item.live.updatedAt > REFRESH_MIN_MS;
    if ((req.data?.refresh || !item.live?.updatedAt) && stale) {
      const f = await fetchNow(key, item);
      if (f) await applyLive(tripId, itemId, f);
      else return { ok: false, message: "No live information for this flight yet." };
    }
    return { ok: true };
  },
);

interface AlertBody {
  subscription?: { id?: string };
  flights?: AdbFlight[];
}

/** Webhook: AeroDataBox posts flight changes here (/hooks/flight/{secret}). */
export const flightAlert = onRequest({ cors: false }, async (req, res) => {
  const { secret } = await settings();
  const given = req.path.split("/").pop() ?? "";
  if (req.method !== "POST" || !secret || given !== secret) {
    res.status(404).end();
    return;
  }
  const body = (req.body ?? {}) as AlertBody;
  for (const f of body.flights ?? []) {
    const num = (f.number ?? "").replace(/\s+/g, "").toUpperCase();
    const sub = await db().doc(`flightSubs/${num}`).get();
    if (!sub.exists) continue;
    const targets = (sub.get("targets") as string[]) ?? [];
    for (const t of targets) {
      const [tripId, itemId] = t.split("/");
      const item = tripItemSchema.safeParse((await db().doc(`trips/${tripId}/items/${itemId}`).get()).data());
      // Only the leg and day this item is for.
      if (!item.success || (f.departure?.scheduledTime?.local ?? "").slice(0, 10) !== item.data.start.slice(0, 10)) continue;
      if (item.data.from?.code && f.departure?.airport?.iata && f.departure.airport.iata !== item.data.from.code) continue;
      await applyLive(tripId!, itemId!, f);
    }
    // Landed or cancelled: stop paying for updates.
    if (["Arrived", "Canceled"].includes(f.status ?? "")) {
      const { key } = await settings();
      const id = sub.get("subscriptionId") as string;
      if (key && id) await adb(key, `/subscriptions/webhook/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => undefined);
      await sub.ref.delete();
    }
  }
  res.status(200).json({ ok: true });
});
