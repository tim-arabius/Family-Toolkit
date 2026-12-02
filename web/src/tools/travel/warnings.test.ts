import { describe, expect, it } from "vitest";
import type { Trip, TripDoc, TripItem } from "@toolbox/shared";
import { tripWarnings } from "./warnings";
import { normaliseFlightNumber, mapAdbFlight } from "@toolbox/shared";

const trip: Trip = {
  title: "Ghana",
  createdBy: "sam",
  createdAt: 0,
  memberUids: ["sam", "alex"],
  members: {
    sam: { name: "Sam W", email: "t@x", role: "organizer", travelling: true },
    alex: { name: "Alex W", email: "e@x", role: "traveller", travelling: true },
  },
  followToken: null,
  followOpens: 0,
};
const NOW = Date.parse("2026-12-15T09:00:00Z");
const flight = (id: string, start: string, extra: Partial<TripItem> = {}): TripItem & { id: string } => ({
  id,
  kind: "flight",
  title: "",
  carrier: "Turkish Airlines",
  carrierCode: "TK",
  number: "141",
  from: null,
  to: null,
  start,
  end: "",
  startUtc: Date.parse(`${start}:00Z`),
  endUtc: null,
  aircraft: "",
  booking: "",
  cabin: "",
  travellerUids: ["sam", "alex"],
  notes: "",
  createdAt: 0,
  via: null,
  done: { start: null, end: null },
  live: null,
  ...extra,
});
const tdoc = (id: string, extra: Partial<TripDoc>): TripDoc & { id: string } => ({
  id,
  kind: "document",
  type: "visa",
  name: "Visa",
  holderUids: ["sam"],
  itemIds: [],
  files: [],
  expiresOn: null,
  detail: "",
  walletId: null,
  createdBy: "sam",
  createdAt: 0,
  via: null,
  ...extra,
});

describe("tripWarnings", () => {
  it("flags travellers without a boarding pass for a flight in the next week", () => {
    const items = [flight("f1", "2026-12-18T09:40")];
    const docs = [tdoc("t1", { kind: "ticket", type: "ticket", holderUids: ["sam"], itemIds: ["f1"] })];
    expect(tripWarnings(trip, items, docs, NOW).map((w) => w.text)).toEqual([
      "Alex has no boarding pass for TK 141 yet",
    ]);
  });

  it("ignores flights more than a week away", () => {
    expect(tripWarnings(trip, [flight("f1", "2027-01-30T09:40")], [], NOW)).toEqual([]);
  });

  it("flags a document that expires before a flight it's needed for", () => {
    const items = [flight("f1", "2027-01-30T09:40", { number: "140" })];
    const docs = [tdoc("v", { name: "re-entry visa", expiresOn: "2027-01-20", itemIds: ["f1"] })];
    const w = tripWarnings(trip, items, docs, NOW);
    expect(w).toHaveLength(1);
    expect(w[0]!.tone).toBe("bad");
    expect(w[0]!.text).toContain("Sam's re-entry visa expires 2027-01-20");
  });

  it("flags a passport with under 6 months left after the trip", () => {
    const items = [flight("f1", "2026-12-31T10:00")];
    const docs = [tdoc("p", { type: "passport", name: "passport", holderUids: ["alex"], expiresOn: "2027-05-01" })];
    expect(tripWarnings(trip, items, docs, Date.parse("2026-11-01T00:00:00Z"))[0]!.text).toContain(
      "Alex's passport has under 6 months",
    );
  });
});

describe("flight numbers", () => {
  it("understands what people type", () => {
    expect(normaliseFlightNumber("Turkish Airlines flight 141")).toBe("TK141");
    expect(normaliseFlightNumber("turkish 141")).toBe("TK141");
    expect(normaliseFlightNumber("TK 141")).toBe("TK141");
    expect(normaliseFlightNumber("tk141")).toBe("TK141");
    expect(normaliseFlightNumber("Saudia 1020")).toBe("SV1020");
    expect(normaliseFlightNumber("hello")).toBeNull();
  });

  it("maps an AeroDataBox flight", () => {
    const f = mapAdbFlight({
      number: "TK 141",
      status: "Expected",
      airline: { name: "Turkish Airlines", iata: "TK" },
      aircraft: { model: "Airbus A330-300" },
      departure: {
        airport: { iata: "RUH", name: "Riyadh King Khalid", municipalityName: "Riyadh" },
        scheduledTime: { utc: "2026-12-18 06:40Z", local: "2026-12-18 09:40+03:00" },
        terminal: "1",
      },
      arrival: {
        airport: { iata: "IST", name: "Istanbul", municipalityName: "Istanbul" },
        scheduledTime: { utc: "2026-12-18 10:55Z", local: "2026-12-18 13:55+03:00" },
      },
    });
    expect(f).toMatchObject({
      carrier: "Turkish Airlines",
      carrierCode: "TK",
      number: "141",
      start: "2026-12-18T09:40",
      end: "2026-12-18T13:55",
      startUtc: Date.parse("2026-12-18T06:40Z"),
      aircraft: "Airbus A330-300",
    });
    expect(f.from).toEqual({ code: "RUH", name: "Riyadh King Khalid", city: "Riyadh", terminal: "1" });
  });
});
