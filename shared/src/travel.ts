import { z } from "zod";
import { epochMs } from "./models.js";

/**
 * Travel data. Trips are shared between people, so they live at the top level
 * (not under one user) and firestore.rules checks membership on every read:
 *
 *   directory/{emailLower}                 who's who, so you can add someone by email
 *   trips/{tripId}                         Trip (members, follow link)
 *   trips/{tripId}/items/{itemId}          TripItem: flight, train, hotel, other
 *   trips/{tripId}/docs/{docId}            TripDoc: documents & tickets for this trip
 *   trips/{tripId}/docs/{docId}/chunks/*   file bytes, split into ≤700 KB pieces
 *   wallet/{docId}                         WalletDoc: reusable documents (passport, visas…)
 *   wallet/{docId}/chunks/*                file bytes
 *   config/integrations                    server-only API keys (write-only for clients)
 */

export const directoryEntrySchema = z.object({
  uid: z.string().min(1),
  name: z.string().default(""),
  photoURL: z.string().nullable().default(null),
});
export type DirectoryEntry = z.infer<typeof directoryEntrySchema>;

export const memberRoles = ["organizer", "traveller", "planner"] as const;
export type MemberRole = (typeof memberRoles)[number];

export const tripMemberSchema = z.object({
  name: z.string().default(""),
  email: z.string().default(""),
  /** organizer: created it · traveller: on the trip · planner: helps, not travelling */
  role: z.enum(memberRoles),
  /** Whether this person is actually travelling (an organizer can plan only). */
  travelling: z.boolean().default(true),
});
export type TripMember = z.infer<typeof tripMemberSchema>;

export const tripSchema = z.object({
  title: z.string().min(1).max(80),
  createdBy: z.string(),
  createdAt: epochMs,
  members: z.record(z.string(), tripMemberSchema),
  /** Same uids as `members`, so trips can be queried with array-contains. */
  memberUids: z.array(z.string()).min(1),
  /** Secret for the read-only follow link; null = link off. */
  followToken: z.string().nullable().default(null),
  followOpens: z.number().int().default(0),
});
export type Trip = z.infer<typeof tripSchema>;

export const placeSchema = z.object({
  /** IATA airport code or station/short code. */
  code: z.string().default(""),
  name: z.string().default(""),
  city: z.string().default(""),
  terminal: z.string().default(""),
});
export type Place = z.infer<typeof placeSchema>;

export const doneMarkSchema = z.object({ at: epochMs, by: z.string() });
export type DoneMark = z.infer<typeof doneMarkSchema>;

/** A flight's live status, kept on its trip item. Gate/terminal/desk/belt only when the airport publishes them. */
export const flightLiveSchema = z.object({
  /** Unknown, Expected, CheckIn, Boarding, GateClosed, Departed, EnRoute, Delayed, Approaching, Arrived, Canceled, Diverted… */
  status: z.string().default("Unknown"),
  /** Revised (estimated/actual) local times, "YYYY-MM-DDTHH:mm", and instants. */
  depRevised: z.string().default(""),
  arrRevised: z.string().default(""),
  depRevisedUtc: epochMs.nullable().default(null),
  /** Scheduled departure as AeroDataBox has it (exact, unlike a time typed in by hand). */
  depScheduledUtc: epochMs.nullable().default(null),
  arrRevisedUtc: epochMs.nullable().default(null),
  depGate: z.string().default(""),
  depTerminal: z.string().default(""),
  checkInDesk: z.string().default(""),
  arrGate: z.string().default(""),
  arrTerminal: z.string().default(""),
  baggageBelt: z.string().default(""),
  updatedAt: epochMs,
  /** AeroDataBox flight-alert subscription feeding this item, if any. */
  subscriptionId: z.string().nullable().default(null),
});
export type FlightLive = z.infer<typeof flightLiveSchema>;

export const itemKinds = ["flight", "train", "hotel", "other"] as const;
export type ItemKind = (typeof itemKinds)[number];

export const tripItemSchema = z.object({
  kind: z.enum(itemKinds),
  /** Hotel name, "Other" title, or a label; flights/trains can leave it empty. */
  title: z.string().max(120).default(""),
  /** Airline / rail operator name and code, e.g. "Turkish Airlines", "TK". */
  carrier: z.string().max(80).default(""),
  carrierCode: z.string().max(4).default(""),
  number: z.string().max(10).default(""),
  /** Departure / hotel location. */
  from: placeSchema.nullable().default(null),
  /** Arrival. */
  to: placeSchema.nullable().default(null),
  /** Local wall-clock time at the place, "YYYY-MM-DDTHH:mm" (hotels: check-in date + time). */
  start: z.string().min(10),
  end: z.string().default(""),
  /** Exact instants when known (from flight lookup), for sorting and countdowns. */
  startUtc: epochMs.nullable().default(null),
  endUtc: epochMs.nullable().default(null),
  aircraft: z.string().max(60).default(""),
  /** PNR / hotel confirmation. */
  booking: z.string().max(40).default(""),
  cabin: z.string().max(30).default(""),
  travellerUids: z.array(z.string()).default([]),
  notes: z.string().max(1000).default(""),
  createdAt: epochMs,
  /** "Claude" when an assistant added it. */
  via: z.string().nullable().default(null),
  /**
   * Flight mode: marked done, for everyone on the trip. `start` is the flight/train/plan itself
   * (or a hotel check-in), `end` a hotel check-out.
   */
  done: z
    .object({ start: doneMarkSchema.nullable().default(null), end: doneMarkSchema.nullable().default(null) })
    .default({ start: null, end: null }),
  /** Live flight status from AeroDataBox (server-written). */
  live: flightLiveSchema.nullable().default(null),
});
export type TripItem = z.infer<typeof tripItemSchema>;

export const docTypes = [
  "passport",
  "visa",
  "residency",
  "ticket",
  "insurance",
  "vaccination",
  "hotel",
  "licence",
  "other",
] as const;
export type DocType = (typeof docTypes)[number];

export const fileRefSchema = z.object({
  id: z.string(),
  name: z.string(),
  contentType: z.string(),
  size: z.number().int().nonnegative(),
  chunks: z.number().int().min(1).max(40),
  /** For PDFs: page images rendered at upload so they open anywhere offline. */
  pages: z.number().int().min(0).default(0),
});
export type FileRef = z.infer<typeof fileRefSchema>;

export const tripDocSchema = z.object({
  /** ticket = one person on one item; document = any people, any items. */
  kind: z.enum(["document", "ticket"]),
  type: z.enum(docTypes),
  name: z.string().min(1).max(80),
  holderUids: z.array(z.string()).min(1),
  itemIds: z.array(z.string()).default([]),
  files: z.array(fileRefSchema).default([]),
  /** "YYYY-MM-DD" */
  expiresOn: z.string().nullable().default(null),
  /** Seat / boarding group etc. for tickets. */
  detail: z.string().max(60).default(""),
  /** Set when this is a wallet document attached to the trip (files live in the wallet). */
  walletId: z.string().nullable().default(null),
  createdBy: z.string(),
  createdAt: epochMs,
  /** "Claude" when an assistant added it. */
  via: z.string().nullable().default(null),
});
export type TripDoc = z.infer<typeof tripDocSchema>;

export const walletDocSchema = z.object({
  ownerUid: z.string(),
  /** Who can see it: the owner plus their household. */
  viewerUids: z.array(z.string()).min(1),
  /** Whose document it is. */
  holderUid: z.string(),
  holderName: z.string().default(""),
  type: z.enum(docTypes),
  name: z.string().min(1).max(80),
  country: z.string().max(60).default(""),
  number: z.string().max(40).default(""),
  issuedOn: z.string().nullable().default(null),
  expiresOn: z.string().nullable().default(null),
  /** Days before expiry to notify, e.g. [180, 30, 7]. */
  remindDays: z.array(z.number().int().min(0).max(730)).default([]),
  /** Reminder days already sent for the current expiry date (server bookkeeping). */
  notified: z.array(z.string()).default([]),
  files: z.array(fileRefSchema).default([]),
  createdAt: epochMs,
  updatedAt: epochMs,
  /** "Claude" when an assistant last saved it. */
  via: z.string().nullable().default(null),
});
export type WalletDoc = z.infer<typeof walletDocSchema>;

/** Default reminders by type: passports 6 months (many countries need 6 months' validity). */
export function defaultRemindDays(type: DocType): number[] {
  if (type === "passport") return [180, 90, 30];
  if (type === "visa" || type === "residency") return [60, 30, 7];
  return [30, 7];
}

/** Whole days from `today` (YYYY-MM-DD) to `date` (YYYY-MM-DD); negative = past. */
export function daysUntil(date: string, today: string): number {
  const a = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  const b = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}

// ---- Flight lookup (callable `lookupFlight`) --------------------------------
export interface LookupFlightRequest {
  /** "TK141", "TK 141" */
  flight: string;
  /** "YYYY-MM-DD", local departure date */
  date: string;
}
export interface LookupFlightResult {
  carrier: string;
  carrierCode: string;
  number: string;
  from: Place;
  to: Place;
  start: string;
  end: string;
  startUtc: number | null;
  endUtc: number | null;
  aircraft: string;
  status: string;
}
export interface LookupFlightResponse {
  flights: LookupFlightResult[];
}

// ---- Follow link (callable `followTrip`, no sign-in) ----------------------------
// ---- Trip to-dos -----------------------------------------------------------------

export const todoStatuses = ["todo", "doing", "done"] as const;
export type TodoStatus = (typeof todoStatuses)[number];

/** trips/{tripId}/todos/{id}: something to get done before or during a trip, shared by all members. */
export const tripTodoSchema = z.object({
  text: z.string().min(1).max(200),
  /** Who it's for. Empty = everyone on the trip. */
  forUids: z.array(z.string()).default([]),
  status: z.enum(todoStatuses).default("todo"),
  /** Optional deadline, "YYYY-MM-DD". */
  due: z.string().nullable().default(null),
  createdBy: z.string(),
  createdAt: epochMs,
  updatedAt: epochMs,
  doneAt: epochMs.nullable().default(null),
  /** "Claude" when an assistant added it. */
  via: z.string().nullable().default(null),
  /** Also on a shopping list: ticking the item off there marks this done, and the other way round. */
  shop: z
    .object({
      listId: z.string(),
      itemId: z.string(),
      listName: z.string().default(""),
      /** Name of whoever ticked it off on the list. */
      boughtBy: z.string().nullable().default(null),
    })
    .nullable()
    .default(null),
});
export type TripTodo = z.infer<typeof tripTodoSchema>;

/** Whether the household's shared flight lookup key is set. */
export interface FlightLookupStatus {
  set: boolean;
  updatedAt: number | null;
  /** Name of whoever saved it. */
  updatedBy: string | null;
}

export interface FollowItem {
  kind: ItemKind;
  /** Flights/trains: "TK 141"; hotels: "" (names are private); other: title. */
  label: string;
  carrier: string;
  from: { code: string; city: string } | null;
  to: { code: string; city: string } | null;
  start: string;
  end: string;
  /** Flight mode progress: done for everyone on the trip. Hotels have a separate check-out. */
  done: boolean;
  checkedOut: boolean;
  /** Live flight status (no gates or bookings: followers just see progress). */
  status: string | null;
  depRevised: string;
  arrRevised: string;
}
export interface FollowView {
  title: string;
  travellers: string[];
  items: FollowItem[];
}
