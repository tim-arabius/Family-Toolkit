import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import {
  daysUntil,
  normaliseFlightNumber,
  tripItemSchema,
  tripSchema,
  walletDocSchema,
  type FlightLookupStatus,
  type FollowView,
  type LookupFlightRequest,
  type LookupFlightResponse,
  type Place,
  mapAdbFlight,
  type AdbFlight,
} from "@toolbox/shared";
import { pushToUser } from "./push.js";
import { householdTimeZone, requireApproved } from "./access.js";
export { isApprovedEmail, requireApproved } from "./access.js";

// ---- Flight lookup (AeroDataBox via RapidAPI) ---------------------------------

/** Callable: look up a flight by number and date. The API key is read server-side only. */
export const lookupFlight = onCall<LookupFlightRequest, Promise<LookupFlightResponse>>(async (req) => {
  await requireApproved(req.auth);
  return findFlights(String(req.data?.flight ?? ""), String(req.data?.date ?? ""));
});

/** Flights by number and local departure date, from AeroDataBox with the shared key. */
export async function findFlights(rawFlight: string, date: string): Promise<LookupFlightResponse> {
  const flight = normaliseFlightNumber(rawFlight);
  if (!flight || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new HttpsError("invalid-argument", "Use a flight like “TK 141” and a date.");
  }
  const cfg = await getFirestore().doc("config/integrations").get();
  const key = cfg.get("aerodataboxKey") as string | undefined;
  if (!key) throw new HttpsError("failed-precondition", "no-key");

  const url = `https://aerodatabox.p.rapidapi.com/flights/number/${encodeURIComponent(flight)}/${date}?withAircraftImage=false&withLocation=false`;
  const res = await fetch(url, {
    headers: { "X-RapidAPI-Key": key, "X-RapidAPI-Host": "aerodatabox.p.rapidapi.com" },
  });
  if (res.status === 204 || res.status === 404) return { flights: [] };
  if (res.status === 401 || res.status === 403) throw new HttpsError("permission-denied", "bad-key");
  if (res.status === 429) throw new HttpsError("resource-exhausted", "Monthly lookup limit reached.");
  if (!res.ok) {
    logger.warn("AeroDataBox error", { status: res.status });
    throw new HttpsError("unavailable", "Flight lookup is unavailable right now.");
  }
  const body = (await res.json()) as AdbFlight[] | AdbFlight;
  const list = Array.isArray(body) ? body : [body];
  return { flights: list.map(mapAdbFlight) };
}

/**
 * Callable: whether the shared flight lookup key is set (never the key itself).
 * The key lives in config/integrations, which clients can write but not read.
 */
export const flightLookupStatus = onCall<void, Promise<FlightLookupStatus>>(async (req) => {
  await requireApproved(req.auth);
  const cfg = await getFirestore().doc("config/integrations").get();
  const key = cfg.get("aerodataboxKey") as string | undefined;
  return {
    set: !!key,
    updatedAt: (cfg.get("updatedAt") as number | undefined) ?? null,
    updatedBy: (cfg.get("updatedBy") as string | undefined) ?? null,
  };
});

// ---- Follow link -------------------------------------------------------------------

/**
 * Callable with no sign-in: returns a trip's itinerary for a follow-link
 * token, without documents, tickets, booking refs or hotel names.
 */
export const followTrip = onCall<{ token?: string }, Promise<FollowView>>(async (req) => {
  const token = String(req.data?.token ?? "");
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw new HttpsError("not-found", "This link isn't valid.");
  const db = getFirestore();
  const found = await db.collection("trips").where("followToken", "==", token).limit(1).get();
  const snap = found.docs[0];
  if (!snap) throw new HttpsError("not-found", "This link has been turned off.");
  const trip = tripSchema.parse(snap.data());
  const itemsSnap = await snap.ref.collection("items").get();
  const items = itemsSnap.docs
    .map((d) => tripItemSchema.safeParse(d.data()))
    .flatMap((r) => (r.success ? [r.data] : []))
    .sort((a, b) => (a.startUtc ?? Date.parse(a.start)) - (b.startUtc ?? Date.parse(b.start)));
  await snap.ref.update({ followOpens: FieldValue.increment(1) });
  const short = (p: Place | null) => (p ? { code: p.code, city: p.city || p.name } : null);
  return {
    title: trip.title,
    travellers: Object.values(trip.members)
      .filter((m) => m.travelling)
      .map((m) => m.name.split(" ")[0] ?? m.name),
    items: items.map((i) => ({
      kind: i.kind,
      label:
        i.kind === "flight" || i.kind === "train"
          ? [i.carrierCode, i.number].filter(Boolean).join(" ")
          : i.kind === "other"
            ? i.title
            : "",
      carrier: i.kind === "hotel" ? "" : i.carrier,
      from: i.kind === "hotel" ? (i.from ? { code: "", city: i.from.city } : null) : short(i.from),
      to: i.kind === "hotel" ? null : short(i.to),
      start: i.start,
      end: i.end,
      done: !!i.done.start,
      checkedOut: !!i.done.end,
      status: i.kind === "flight" && i.live && i.live.status !== "Unknown" ? i.live.status : null,
      depRevised: i.live?.depRevised ?? "",
      arrRevised: i.live?.arrRevised ?? "",
    })),
  };
});

// ---- Wallet expiry alerts ------------------------------------------------------------

/** Today's date in a time zone, "YYYY-MM-DD". */
function today(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

/**
 * Every morning: notify the holder and owner of wallet documents that have
 * reached one of their reminder days (e.g. 180, 30, 7 days before expiry).
 * Runs at 09:00 in the install's time zone (TIMEZONE in the install settings).
 */
export const walletExpiryAlerts = onSchedule({ schedule: "every day 09:00", timeZone: process.env.TIMEZONE || "UTC" }, async () => {
  const db = getFirestore();
  const day = today(await householdTimeZone());
  const snap = await db.collection("wallet").where("expiresOn", "!=", null).get();
  for (const d of snap.docs) {
    const parsed = walletDocSchema.safeParse(d.data());
    if (!parsed.success || !parsed.data.expiresOn) continue;
    const w = parsed.data;
    const left = daysUntil(w.expiresOn!, day);
    // The nearest reminder we've reached and not yet sent for this expiry date.
    const due = [...w.remindDays]
      .sort((a, b) => a - b)
      .find((r) => left <= r && !w.notified.includes(`${w.expiresOn}:${r}`));
    if (due === undefined || left < -1) continue;
    const when = left > 1 ? `in ${left} days` : left === 1 ? "tomorrow" : left === 0 ? "today" : "has expired";
    for (const uid of new Set([w.holderUid, w.ownerUid])) {
      const whose = uid === w.holderUid ? "Your" : `${w.holderName.split(" ")[0] || "A"}'s`;
      await pushToUser(uid, {
        title: left < 0 ? `${whose} ${w.name} has expired` : `${whose} ${w.name} expires ${when}`,
        body: `Expiry date ${w.expiresOn}. Tap to open the wallet.`,
        url: "/tools/travel/wallet",
      });
    }
    await d.ref.update({ notified: FieldValue.arrayUnion(`${w.expiresOn}:${due}`) });
    logger.info("Wallet reminder sent", { id: d.id, left, due });
  }
});
