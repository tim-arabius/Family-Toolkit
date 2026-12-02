import { describe, expect, it } from "vitest";
import {
  buildIcs,
  buildTripPlan,
  clock,
  displayOffset,
  findJourneys,
  legsFromItems,
  offsetOf,
  planAlerts,
  type JetlagLeg,
  type JetlagPlan,
} from "@toolbox/shared";

const Z = (s: string) => Date.parse(s);
const leg = (
  label: string,
  dep: string,
  depOff: number,
  arr: string,
  arrOff: number,
  from = "",
  to = "",
): JetlagLeg => ({
  label,
  fromCity: from,
  toCity: to,
  depUtc: Z(dep),
  arrUtc: Z(arr),
  depOffset: depOff,
  arrOffset: arrOff,
});
const settings = { bed: "22:30", wake: "06:30", preDays: 2, caffeine: true, melatonin: false };
const all = { sleep: true, wake: true, light: true, dark: true, caffeine: true, plane: true };
const plan = (legs: JetlagLeg[], s = settings) => buildTripPlan(findJourneys(legs, 0), s);
const at = (p: JetlagPlan, t: number) => clock(t, displayOffset(p, t));
const sleepsIn = (p: JetlagPlan, stay: number) => p.events.filter((e) => e.kind === "sleep" && e.stay === stay);

// Riyadh (UTC+3) → Istanbul → Accra (UTC+0), a domestic hop, then home on the 30th.
const ghana = [
  leg("TK 141", "2026-12-18T06:40Z", 180, "2026-12-18T10:55Z", 180, "Riyadh", "Istanbul"),
  leg("TK 591", "2026-12-18T14:00Z", 180, "2026-12-18T21:20Z", 0, "Istanbul", "Accra"),
  leg("AW 121", "2026-12-23T10:15Z", 0, "2026-12-23T11:05Z", 0, "Accra", "Kumasi"),
  leg("TK 592", "2026-12-30T23:05Z", 0, "2026-12-31T04:10Z", 180, "Kumasi", "Istanbul"),
  leg("TK 140", "2026-12-31T07:00Z", 180, "2026-12-31T11:05Z", 180, "Istanbul", "Riyadh"),
];

// The multi-stop example: Riyadh → Denver (a week) → New York (4 days) → Paris (a week) → Riyadh. Winter offsets.
const usa = (nyDays = 4) => {
  const nyLeave = Z("2027-01-17T19:00Z") + nyDays * 86_400_000;
  const iso = (t: number) => new Date(t).toISOString();
  return [
    leg("LH 627", "2027-01-10T05:00Z", 180, "2027-01-10T10:30Z", 60, "Riyadh", "Frankfurt"),
    leg("LH 480", "2027-01-10T12:30Z", 60, "2027-01-10T23:30Z", -420, "Frankfurt", "Denver"),
    leg("UA 1", "2027-01-17T15:00Z", -420, "2027-01-17T19:00Z", -300, "Denver", "New York"),
    leg("AF 7", iso(nyLeave), -300, iso(nyLeave + 7.5 * 3_600_000), 60, "New York", "Paris"),
    leg("SV 1", "2027-01-29T10:00Z", 60, "2027-01-29T15:30Z", 180, "Paris", "Riyadh"),
  ];
};

describe("journeys", () => {
  it("reads the UTC offset from a flight's local and UTC times", () => {
    expect(offsetOf("2026-12-18T09:40", Z("2026-12-18T06:40Z"))).toBe(180);
    expect(offsetOf("2026-12-18T09:40", null)).toBeNull();
  });

  it("groups connecting flights into moves between stops", () => {
    expect(findJourneys(ghana, 0).map((j) => [j.fromCity, j.toCity, j.diffMin])).toEqual([
      ["Riyadh", "Accra", -180],
      ["Accra", "Kumasi", 0],
      ["Kumasi", "Riyadh", 180],
    ]);
  });

  it("skips items without UTC times", () => {
    const items = [
      {
        kind: "flight",
        carrierCode: "TK",
        number: "1",
        title: "",
        from: null,
        to: null,
        start: "2026-01-01T09:00",
        end: "2026-01-01T12:00",
        startUtc: null,
        endUtc: null,
      },
    ];
    expect(legsFromItems(items)).toEqual([]);
  });

  it("makes no plan when nothing changes the clock by 3 h", () => {
    expect(plan([leg("X 1", "2026-01-01T08:00Z", 60, "2026-01-01T10:00Z", 180, "A", "B")])).toBeNull();
  });
});

describe("Ghana: 3 h west, then home", () => {
  const p = plan(ghana)!;

  it("lists the stops and what each needs", () => {
    expect(p.stays.map((s) => [s.city, s.mode, s.direction, s.shiftHours])).toEqual([
      ["Riyadh", "home", null, 0],
      ["Accra", "adjust", "later", 3],
      ["Kumasi", "adjust", null, 0],
      ["Riyadh", "adjust", "earlier", 3],
    ]);
  });

  it("shifts sleep 1 h a night before flying and cuts the last night short for the flight", () => {
    const toAccra = p.events.filter((e) => e.kind === "sleep" && e.stay <= 1);
    expect(toAccra.map((s) => `${at(p, s.start)}-${at(p, s.end)}`)).toEqual([
      "23:30-07:30", // Riyadh
      "00:30-07:10", // up 2.5 h before the 09:40 flight
      "22:30-06:30", // first night in Accra: the last shift
      "22:30-06:30", // adjusted
    ]);
    expect(toAccra[1]?.short).toBe(true);
    expect(toAccra[3]?.adjusted).toBe(true);
    expect(new Date(p.stays[1]!.adjustedAt!).toISOString().slice(0, 16)).toBe("2026-12-19T06:30");
  });

  it("puts light in the evening and on the plane when flying west", () => {
    const light = p.events.filter((e) => e.kind === "light" && e.stay <= 1);
    expect(light.map((e) => at(p, e.start))).toEqual(["20:30", "21:30", "22:30"]); // the last is in the air (Riyadh time)
    expect(light[2]?.onPlane).toBe("TK 591");
  });

  it("starts the trip home from Kumasi and sleeps on the red-eye", () => {
    expect(sleepsIn(p, 2).map((s) => at(p, s.start))).toEqual(["21:30"]);
    const plane = p.events.find((e) => e.kind === "sleep" && e.onPlane === "TK 592");
    expect(plane).toBeDefined();
    expect(p.stays[3]!.adjustedAt).not.toBeNull();
  });
});

describe("multi-stop: Riyadh → Denver → New York → Paris → Riyadh", () => {
  it("adjusts to every stop of 3 days or more, carrying the body clock from one to the next", () => {
    const p = plan(usa(4))!;
    expect(p.stays.map((s) => [s.city, s.mode, s.direction, s.shiftHours])).toEqual([
      ["Riyadh", "home", null, 0],
      ["Denver", "adjust", "later", 10],
      ["New York", "adjust", "earlier", 2],
      ["Paris", "adjust", "earlier", 6],
      ["Riyadh", "adjust", "earlier", 2],
    ]);
    // Settled in each stop before leaving it.
    for (const s of p.stays.slice(1, -1)) expect(s.adjustedAt! < s.leave!).toBe(true);
  });

  it("doesn't adjust to a stay under 3 days: it keeps heading for the next long stop", () => {
    const p = plan(usa(2))!;
    const ny = p.stays[2]!;
    expect([ny.mode, ny.keepCity]).toEqual(["hold", "Denver"]);
    expect(sleepsIn(p, 2).some((e) => e.adjusted)).toBe(false);
    // Denver → Paris is 8 h east: 8 days earlier beats ~11 days the long way round. It starts in Denver.
    expect([p.stays[3]!.direction, p.stays[3]!.shiftHours]).toEqual(["earlier", 8]);
  });

  it("with no shifting beforehand, a short stay stays on the clock you came with", () => {
    const p = plan(usa(2), { ...settings, preDays: 0 })!;
    expect([p.stays[2]!.mode, p.stays[2]!.keepCity, p.stays[2]!.keepOffBy]).toEqual(["hold", "Denver", -120]);
    expect(sleepsIn(p, 2).some((e) => e.hold)).toBe(true);
  });

  it("never overlaps sleeps or puts light windows inside sleep", () => {
    for (const p of [plan(usa(4))!, plan(usa(2))!, plan(ghana)!]) {
      const sleeps = p.events.filter((e) => e.kind === "sleep");
      sleeps.slice(1).forEach((s, i) => expect(s.start).toBeGreaterThanOrEqual(sleeps[i]!.end));
      for (const e of p.events.filter((x) => x.kind === "light" || x.kind === "dark")) {
        for (const s of sleeps) expect(e.end <= s.start || e.start >= s.end).toBe(true);
      }
    }
  });
});

describe("single journeys", () => {
  it("advances for up to 7 h east, with morning light", () => {
    const p = plan([leg("BA 1", "2026-03-01T18:00Z", -300, "2026-03-02T06:00Z", 60, "New York", "Paris")])!;
    expect([p.stays[1]!.direction, p.stays[1]!.shiftHours]).toEqual(["earlier", 6]);
    const firstLight = p.events.find((e) => e.kind === "light")!;
    const firstSleep = p.events.find((e) => e.kind === "sleep")!;
    expect(firstLight.start).toBe(firstSleep.end);
  });

  it("goes the long way round when that's faster (10 h east)", () => {
    const p = plan([leg("QF 1", "2026-03-01T10:00Z", 0, "2026-03-02T08:00Z", 600, "London", "Sydney")])!;
    expect([p.stays[1]!.direction, p.stays[1]!.shiftHours]).toEqual(["later", 14]);
  });
});

describe("alerts and calendar", () => {
  const p = plan(ghana)!;

  it("respects the traveller's choices", () => {
    const allAlerts = planAlerts(p, all);
    expect(allAlerts.some((a) => a.body.includes("TK 591"))).toBe(true);
    expect(planAlerts(p, { ...all, plane: false }).some((a) => a.body.includes("TK 591"))).toBe(false);
    expect(planAlerts(p, { ...all, caffeine: false }).some((a) => a.kind === "caffeine")).toBe(false);
    expect(allAlerts.some((a) => a.body.includes("on Accra time now"))).toBe(true);
    expect(allAlerts.map((a) => a.at)).toEqual([...allAlerts.map((a) => a.at)].sort((a, b) => a - b));
  });

  it("says which clock to keep on a short stay", () => {
    const alerts = planAlerts(plan(usa(2), { ...settings, preDays: 0 })!, all);
    expect(alerts.some((a) => a.body.startsWith("Staying on Denver time"))).toBe(true);
  });

  it("writes a calendar file with an alarm per alert", () => {
    const alerts = planAlerts(p, all);
    const ics = buildIcs(alerts, "Jet lag: Ghana", 0);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.match(/BEGIN:VALARM/g)?.length).toBe(alerts.length);
    expect(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
});
