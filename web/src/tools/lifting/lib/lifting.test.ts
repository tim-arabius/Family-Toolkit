import { describe, expect, it } from "vitest";
import { KG_PER_LB, formatWeight, fromKg, roundTo, toKg } from "./units";
import { estimate1RM, weightForReps } from "./oneRepMax";
import { countPlates, loadBar, standardPlates } from "./plates";
import { computeRecords, detectPrs, e1rmSeries, prEntryIds, type LiftSet } from "./records";
import { slugify } from "./movements";

describe("units", () => {
  it("converts lb <-> kg exactly and round-trips", () => {
    expect(toKg(1, "lb")).toBe(KG_PER_LB);
    expect(fromKg(toKg(175, "lb"), "lb")).toBeCloseTo(175, 10);
    expect(formatWeight(toKg(175, "lb"), "kg")).toBe("79.4 kg");
    expect(formatWeight(100, "lb")).toBe("220.5 lb");
  });
  it("rounds to plate increments without float noise", () => {
    expect(roundTo(176.4, 5)).toBe(175);
    expect(roundTo(79.38, 2.5)).toBe(80);
    expect(roundTo(0.1 + 0.2, 0.1)).toBe(0.3);
  });
});

describe("estimate1RM", () => {
  it("matches the published formulas", () => {
    expect(estimate1RM(100, 6, "epley")).toBeCloseTo(120, 6);
    expect(estimate1RM(100, 6, "brzycki")).toBeCloseTo(116.129, 3);
    expect(estimate1RM(100, 10, "epley")).toBeCloseTo(estimate1RM(100, 10, "brzycki"), 6); // agree at 10
    expect(estimate1RM(100, 6, "average")).toBeCloseTo(118.065, 3);
  });
  it("returns the weight itself for a single and 0 for bad input", () => {
    expect(estimate1RM(140, 1)).toBe(140);
    expect(estimate1RM(0, 5)).toBe(0);
    expect(estimate1RM(100, 0)).toBe(0);
    expect(Number.isFinite(estimate1RM(100, 50, "brzycki"))).toBe(true);
  });
  it("the user's example: 175 lb x 5 is about 204 lb", () => {
    expect(estimate1RM(175, 5)).toBeCloseTo(204.17, 2);
  });
  it("weightForReps inverts Epley", () => {
    expect(weightForReps(estimate1RM(100, 5), 5)).toBeCloseTo(100, 6);
  });
});

describe("loadBar", () => {
  const lb = { unit: "lb" as const, plates: standardPlates.lb, bar: 45, collar: 0 };
  const kg = { unit: "kg" as const, plates: standardPlates.kg, bar: 20, collar: 0 };

  it("loads 175 lb as 45 + 10 + 10 a side", () => {
    expect(loadBar(175, lb)).toEqual({ perSide: [45, 10, 10], loaded: 175, diff: 0, exact: true });
  });
  it("loads 315 lb as three 45s a side", () => {
    expect(loadBar(315, lb).perSide).toEqual([45, 45, 45]);
  });
  it("uses the fewest plates (40 a side = 35 + 5, not 25 + 10 + 5)", () => {
    expect(loadBar(125, lb).perSide).toEqual([35, 5]);
  });
  it("rounds to the closest loadable weight, preferring lighter on a tie", () => {
    const r = loadBar(176, lb); // 175 (diff -1) vs 180 (diff +4)
    expect(r.loaded).toBe(175);
    expect(r.exact).toBe(false);
    expect(loadBar(177.5, lb).loaded).toBe(175); // tie between 175 and 180 -> lighter
  });
  it("handles kg plates, including small change plates", () => {
    expect(loadBar(100, kg).perSide).toEqual([25, 15]);
    expect(loadBar(78, kg).perSide).toEqual([25, 2.5, 1.5]);
    expect(loadBar(toKg(175, "lb"), kg).loaded).toBe(79); // 79.38 kg -> 79 is closer than 80
  });
  it("accounts for collars", () => {
    const comp = { ...kg, collar: 2.5 };
    expect(loadBar(100, comp).perSide).toEqual([25, 10, 2.5]);
  });
  it("returns the empty bar for targets at or below the bar", () => {
    expect(loadBar(30, lb)).toEqual({ perSide: [], loaded: 45, diff: 15, exact: false });
  });
  it("stays exact when a plate is missing from the set", () => {
    const no10 = { ...lb, plates: [45, 25, 5, 2.5] };
    expect(loadBar(175, no10).perSide).toEqual([45, 5, 5, 5, 5]);
  });
  it("counts plates for the legend", () => {
    expect(countPlates([45, 10, 10])).toEqual([
      { plate: 45, count: 1 },
      { plate: 10, count: 2 },
    ]);
  });
});

describe("records", () => {
  const day = (d: number) => new Date(2026, 10, d).getTime();
  const log: LiftSet[] = [
    { id: "a", movementId: "back-squat", performedAt: day(1), sets: 5, reps: 5, weightKg: 90 },
    { id: "b", movementId: "back-squat", performedAt: day(8), sets: 1, reps: 1, weightKg: 113 },
    { id: "c", movementId: "back-squat", performedAt: day(15), sets: 3, reps: 5, weightKg: 102 },
    { id: "d", movementId: "bench-press", performedAt: day(15), sets: 3, reps: 5, weightKg: 70 },
    { id: "e", movementId: "back-squat", performedAt: day(22), sets: 5, reps: 5, weightKg: 80 },
  ];

  it("tracks heaviest, best e1RM and rep maxes per movement", () => {
    const r = computeRecords(log).get("back-squat")!;
    expect(r.heaviest.entryId).toBe("b");
    expect(r.bestE1rm.entryId).toBe("c"); // 102 x 5 = 119 > 113
    expect(r.bestE1rm.e1rmKg).toBeCloseTo(119, 6);
    expect(r.repMaxes.get(5)?.weightKg).toBe(102);
    expect(r.repMaxes.get(1)?.weightKg).toBe(113);
    expect(computeRecords(log).get("bench-press")?.heaviest.weightKg).toBe(70);
  });

  it("detects which PRs a new set breaks", () => {
    const at = day(29);
    expect(detectPrs({ movementId: "back-squat", performedAt: at, sets: 1, reps: 1, weightKg: 115 }, log)).toEqual([
      "heaviest",
      "repMax",
    ]);
    expect(detectPrs({ movementId: "back-squat", performedAt: at, sets: 3, reps: 5, weightKg: 105 }, log)).toEqual([
      "e1rm",
      "repMax",
    ]);
    expect(detectPrs({ movementId: "back-squat", performedAt: at, sets: 5, reps: 5, weightKg: 80 }, log)).toEqual([]);
    expect(detectPrs({ movementId: "deadlift", performedAt: at, sets: 1, reps: 1, weightKg: 200 }, log)).toEqual([]);
  });

  it("marks the entries that were weight PRs when logged", () => {
    expect([...prEntryIds(log)]).toEqual(["b"]);
  });

  it("builds a per-day e1RM series", () => {
    const s = e1rmSeries(log, "back-squat");
    expect(s.map((p) => p.entry.id)).toEqual(["a", "b", "c", "e"]);
  });
});

describe("slugify", () => {
  it("makes ids for custom movements", () => {
    expect(slugify("Zercher Squat & Hold!")).toBe("zercher-squat-and-hold");
  });
});
