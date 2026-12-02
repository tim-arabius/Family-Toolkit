/**
 * Flight mode: from 4 hours before a flight you're on, the trip's parts around it (less than a
 * day apart) become a journey you tick off in order. Done marks are shared by everyone on the trip.
 */
import type { TripItem } from "./travel.js";

export const FLIGHT_MODE_LEAD_MS = 4 * 3_600_000;
export const JOURNEY_GAP_MS = 24 * 3_600_000;
/** If nobody ticks the last part, flight mode still ends this long after it. */
const STALE_AFTER_MS = 12 * 3_600_000;

export type PartKind = "flight" | "train" | "other" | "checkin" | "checkout";
export interface JourneyPart {
  /** "itemId:start" | "itemId:end" */
  key: string;
  itemId: string;
  edge: "start" | "end";
  kind: PartKind;
  /** When it happens (instant). */
  at: number;
  /** When it's over (arrival for flights/trains). */
  until: number;
  done: boolean;
}
export interface FlightJourney {
  tripId: string;
  parts: JourneyPart[];
  /** Index of the part to do next (all before it are done); parts.length when finished. */
  current: number;
  /** When flight mode starts: 4 hours before the journey's first flight. */
  startsAt: number;
}

type Item = TripItem & { id: string };

/**
 * The instant of a local wall-clock time. Exact when the flight lookup gave UTC; otherwise read in
 * the phone's time zone (good enough to order parts and to count hours). Dates alone get the usual
 * hotel times: check-in 15:00, check-out 11:00.
 */
export function instantOf(local: string, utc: number | null, dateOnlyTime = "12:00"): number {
  if (utc !== null) return utc;
  if (!local) return NaN;
  const s = /^\d{4}-\d{2}-\d{2}$/.test(local) ? `${local}T${dateOnlyTime}` : local;
  return new Date(s).getTime();
}

/** Is `uid` on this item? Items with no travellers listed are for everyone travelling. */
export const isMine = (i: Pick<TripItem, "travellerUids">, uid: string) =>
  !i.travellerUids.length || i.travellerUids.includes(uid);

/** The parts an item adds to a journey: hotels give a check-in and a check-out. */
export function partsOf(i: Item): JourneyPart[] {
  if (i.kind === "hotel") {
    const inAt = instantOf(i.start, i.startUtc, "15:00");
    const outAt = i.end ? instantOf(i.end, i.endUtc, "11:00") : NaN;
    const parts: JourneyPart[] = [];
    if (Number.isFinite(inAt))
      parts.push({ key: `${i.id}:start`, itemId: i.id, edge: "start", kind: "checkin", at: inAt, until: inAt, done: !!i.done.start });
    if (Number.isFinite(outAt))
      parts.push({ key: `${i.id}:end`, itemId: i.id, edge: "end", kind: "checkout", at: outAt, until: outAt, done: !!i.done.end });
    return parts;
  }
  const at = i.live?.depRevisedUtc ?? instantOf(i.start, i.startUtc);
  if (!Number.isFinite(at)) return [];
  const arr = i.live?.arrRevisedUtc ?? (i.end ? instantOf(i.end, i.endUtc) : NaN);
  return [
    {
      key: `${i.id}:start`,
      itemId: i.id,
      edge: "start",
      kind: i.kind,
      at,
      until: Number.isFinite(arr) && arr > at ? arr : at,
      done: !!i.done.start,
    },
  ];
}

/** Every journey on a trip for `uid`: runs of parts less than a day apart that include a flight. */
export function tripJourneys(tripId: string, items: Item[], uid: string): FlightJourney[] {
  const parts = items
    .filter((i) => isMine(i, uid))
    .flatMap(partsOf)
    .sort((a, b) => a.at - b.at);
  const out: FlightJourney[] = [];
  let run: JourneyPart[] = [];
  const flush = () => {
    const flights = run.filter((p) => p.kind === "flight");
    if (flights.length) {
      const current = run.findIndex((p) => !p.done);
      out.push({
        tripId,
        parts: run,
        current: current < 0 ? run.length : current,
        startsAt: flights[0]!.at - FLIGHT_MODE_LEAD_MS,
      });
    }
    run = [];
  };
  for (const p of parts) {
    const prev = run[run.length - 1];
    if (prev && p.at - Math.max(prev.until, prev.at) >= JOURNEY_GAP_MS) flush();
    run.push(p);
  }
  flush();
  return out;
}

/** The journey flight mode shows now, if any: started, not finished, not long over. */
export function activeJourney(journeys: FlightJourney[], now: number): FlightJourney | null {
  return (
    journeys
      .filter((j) => {
        if (now < j.startsAt || j.current >= j.parts.length) return false;
        const last = j.parts[j.parts.length - 1]!;
        return now < Math.max(last.until, last.at) + STALE_AFTER_MS;
      })
      .sort((a, b) => a.startsAt - b.startsAt)[0] ?? null
  );
}

/** Statuses worth a notification when they change. */
export const notableStatuses = new Set(["CheckIn", "Boarding", "GateClosed", "Departed", "Delayed", "Arrived", "Canceled", "Diverted"]);

export const statusLabels: Record<string, string> = {
  Unknown: "Scheduled",
  Expected: "On time",
  CheckIn: "Check-in open",
  Boarding: "Boarding",
  GateClosed: "Gate closed",
  Departed: "Departed",
  EnRoute: "In the air",
  Delayed: "Delayed",
  Approaching: "Landing soon",
  Arrived: "Landed",
  Canceled: "Cancelled",
  CanceledUncertain: "May be cancelled",
  Diverted: "Diverted",
};

/** Minutes late (revised vs scheduled), or 0. */
export const minutesLate = (scheduledUtc: number | null, revisedUtc: number | null) =>
  scheduledUtc !== null && revisedUtc !== null ? Math.max(0, Math.round((revisedUtc - scheduledUtc) / 60_000)) : 0;
