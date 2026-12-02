import { describe, expect, it } from "vitest";
import { activeJourney, tripItemSchema, tripJourneys, type TripItem } from "@toolbox/shared";

const item = (id: string, x: Partial<TripItem>): TripItem & { id: string } => ({
  ...tripItemSchema.parse({ kind: "other", start: "2027-01-10T09:00", createdAt: 0, ...x }),
  id,
});
const at = (s: string) => new Date(s).getTime();

// London → Accra on 10 Jan, home again on 14 Jan.
const items = [
  item("hilton", { kind: "hotel", title: "Hilton", start: "2027-01-08", end: "2027-01-10T08:40" }),
  item("hex", { kind: "train", number: "HEX", start: "2027-01-10T09:25", end: "2027-01-10T09:47" }),
  item("ba81", { kind: "flight", carrierCode: "BA", number: "81", start: "2027-01-10T13:05", end: "2027-01-10T20:35" }),
  item("kemp", { kind: "hotel", title: "Kempinski", start: "2027-01-10T21:30", end: "2027-01-14T11:00" }),
  item("ba78", { kind: "flight", carrierCode: "BA", number: "78", start: "2027-01-14T15:00", end: "2027-01-14T23:00" }),
  item("alex-only", { kind: "flight", start: "2027-01-12T10:00", travellerUids: ["alex"] }),
];

describe("flight mode journeys", () => {
  it("groups parts less than a day apart around each flight, skipping other people's", () => {
    const js = tripJourneys("t", items, "sam");
    expect(js.map((j) => j.parts.map((p) => p.key))).toEqual([
      ["hilton:end", "hex:start", "ba81:start", "kemp:start"],
      ["kemp:end", "ba78:start"],
    ]);
    expect(js[0]!.parts.map((p) => p.kind)).toEqual(["checkout", "train", "flight", "checkin"]);
    expect(new Date(js[0]!.startsAt).toISOString()).toBe(new Date(at("2027-01-10T09:05")).toISOString());
    // Alex's own flight makes a journey for her, not for Sam.
    expect(tripJourneys("t", items, "alex").some((j) => j.parts.some((p) => p.itemId === "alex-only"))).toBe(true);
  });

  it("starts 4 hours before the first flight and moves on only when parts are marked done", () => {
    const js = tripJourneys("t", items, "sam");
    expect(activeJourney(js, at("2027-01-10T09:00"))).toBeNull();
    expect(activeJourney(js, at("2027-01-10T09:10"))?.current).toBe(0);
    // Hours past departure (a delay) but nothing marked: still on the first part.
    expect(activeJourney(js, at("2027-01-10T16:00"))?.current).toBe(0);
    const done = items.map((i) =>
      ["hilton", "hex"].includes(i.id) ? { ...i, done: { start: { at: 1, by: "sam" }, end: { at: 1, by: "sam" } } } : i,
    );
    const j = activeJourney(tripJourneys("t", done, "sam"), at("2027-01-10T12:00"))!;
    expect(j.parts[j.current]!.key).toBe("ba81:start");
    // Everything done: flight mode is off until 4 hours before the flight home.
    const all = items.map((i) => (["hilton", "hex", "ba81", "kemp"].includes(i.id) ? { ...i, done: { start: { at: 1, by: "sam" }, end: i.id === "hilton" ? { at: 1, by: "sam" } : null } } : i));
    expect(activeJourney(tripJourneys("t", all, "sam"), at("2027-01-10T22:00"))).toBeNull();
    expect(activeJourney(tripJourneys("t", all, "sam"), at("2027-01-14T11:30"))?.parts[0]!.key).toBe("kemp:end");
  });

  it("uses a delayed flight's revised times", () => {
    const delayed = items.map((i) =>
      i.id === "ba81"
        ? { ...i, live: { status: "Delayed", depRevised: "", arrRevised: "", depRevisedUtc: at("2027-01-10T13:50"), depScheduledUtc: null, arrRevisedUtc: at("2027-01-10T21:20"), depGate: "C64", depTerminal: "", checkInDesk: "", arrGate: "", arrTerminal: "", baggageBelt: "", updatedAt: 1, subscriptionId: null } }
        : i,
    );
    const p = tripJourneys("t", delayed, "sam")[0]!.parts.find((x) => x.itemId === "ba81")!;
    expect(p.at).toBe(at("2027-01-10T13:50"));
  });
});

import { liveChange, liveOf } from "@toolbox/shared";
describe("flight notifications", () => {
  const f = (gate: string, revised: string, status = "Delayed") =>
    liveOf(
      {
        number: "BA 81",
        status,
        departure: { gate, scheduledTime: { utc: "2027-01-10 13:05Z", local: "2027-01-10 13:05+00:00" }, revisedTime: { utc: `2027-01-10 ${revised}Z`, local: `2027-01-10 ${revised}+00:00` } },
        arrival: { baggageBelt: "4" },
      },
      1,
    );
  it("says what changed", () => {
    expect(liveChange(null, f("B32", "13:05", "Expected"), null)).toBe("Gate B32");
    const prev = { ...f("B32", "13:05", "Expected"), subscriptionId: null };
    expect(liveChange(prev, f("C64", "13:50"), null)).toBe("Gate changed to C64 (was B32). Now departing 13:50 (45 min late)");
    expect(liveChange(prev, f("B32", "13:10", "Expected"), null)).toBeNull();
    expect(liveChange(prev, f("B32", "13:05", "Boarding"), null)).toBe("Boarding now");
    expect(liveChange(prev, f("B32", "13:05", "Canceled"), null)).toBe("Cancelled");
    expect(liveChange(prev, f("B32", "13:05", "Arrived"), null)).toBe("Landed, bags on belt 4");
  });
});
