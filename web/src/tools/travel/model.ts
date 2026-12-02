export { firstName, personColor } from "@/lib/people";
import type { DocType, ItemKind, Trip, TripItem } from "@toolbox/shared";
import { formatFlightNumber } from "@toolbox/shared";

export const TOOL_ID = "travel";
export const BASE = `/tools/${TOOL_ID}`;

export const docTypeLabels: Record<DocType, string> = {
  passport: "Passport",
  visa: "Visa",
  residency: "Residency",
  ticket: "Ticket / boarding pass",
  insurance: "Insurance",
  vaccination: "Vaccination",
  hotel: "Lodging booking",
  licence: "Licence",
  other: "Other",
};

export const kindLabels: Record<ItemKind, string> = {
  flight: "Flight",
  train: "Train",
  hotel: "Lodging",
  other: "Other",
};

/** Stable colour per person, for avatars. */

/** Sort key for an item: exact instant when known, else its local time read as device time. */
export function itemTime(i: Pick<TripItem, "start" | "startUtc">): number {
  return i.startUtc ?? (Date.parse(i.start) || 0);
}
export function itemEndTime(i: Pick<TripItem, "end" | "endUtc" | "start" | "startUtc">): number {
  return i.endUtc ?? (Date.parse(i.end) || itemTime(i));
}

/** "TK 141 · Turkish Airlines", "Kempinski Hotel", … */
export function itemTitle(i: TripItem): string {
  if (i.kind === "flight" || i.kind === "train") {
    const num = formatFlightNumber(i.carrierCode, i.number);
    return [num, i.carrier].filter(Boolean).join(" · ") || (i.kind === "train" ? "Train" : "Flight");
  }
  return i.title || (i.kind === "hotel" ? "Lodging" : "Plan");
}

const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });
const dateFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });

/** Local wall-clock string "2026-12-18T09:40" → parts without timezone conversion. */
export function localParts(s: string): { date: string; time: string; day: string } {
  const date = s.slice(0, 10);
  const time = s.length >= 16 ? s.slice(11, 16) : "";
  const d = new Date(`${date}T12:00:00`);
  return { date, time, day: Number.isNaN(d.getTime()) ? date : dayFmt.format(d) };
}
export const shortDate = (yyyyMmDd: string) => {
  const d = new Date(`${yyyyMmDd}T12:00:00`);
  return Number.isNaN(d.getTime()) ? yyyyMmDd : dateFmt.format(d);
};

/** "5h 15m" between two exact instants. */
export function duration(a: number | null, b: number | null): string {
  if (!a || !b || b <= a) return "";
  const m = Math.round((b - a) / 60000);
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** Nights between two local dates. */
export function nights(a: string, b: string): number {
  const d = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.max(0, Math.round((d(b.slice(0, 10)) - d(a.slice(0, 10))) / 86_400_000));
}

/** Today as "YYYY-MM-DD" on this device. */
export function todayLocal(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function travellers(trip: Trip): string[] {
  return Object.entries(trip.members)
    .filter(([, m]) => m.travelling)
    .map(([uid]) => uid);
}

/** Random URL-safe token for follow links. */
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
