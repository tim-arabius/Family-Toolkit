import { describe, expect, it } from "vitest";
import { computeRecords, detectPrs, e1rmSeries, expandEntries, setEstimate, type EstimateOptions } from "./records";

const opts: EstimateOptions = { formula: "epley", assumedRir: 2, percentNeedsRating: true };
const LB = 0.45359237;
const set = (over: Partial<Parameters<typeof setEstimate>[0]> = {}) => ({
  weightKg: 175 * LB,
  reps: 5,
  rpe: null,
  percent: null,
  ...over,
});
const lb = (kg: number) => Math.round(kg / LB);

describe("effort-aware estimates", () => {
  it("adds reps left to reps done", () => {
    expect(lb(setEstimate(set({ rpe: 10 }), opts)!.kg)).toBe(204); // a true 5-rep max
    expect(lb(setEstimate(set({ rpe: 8 }), opts)!.kg)).toBe(216); // solid: 2 left = 7-rep max
    expect(lb(setEstimate(set({ rpe: 6 }), opts)!.kg)).toBe(228); // easy: 4 left = 9-rep max
  });

  it("assumes reps left for unrated sets (old logs), and says so", () => {
    const e = setEstimate(set(), opts)!;
    expect([lb(e.kg), e.kind, e.repsLeft]).toEqual([216, "assumed", 2]);
    expect(setEstimate(set({ rpe: 6 }), opts)!.kind).toBe("easy");
  });

  it("keeps the old behaviour when given just a formula", () => {
    expect(lb(setEstimate(set(), "epley")!.kg)).toBe(204);
  });

  it("only counts % sets when rated, if set to", () => {
    expect(setEstimate(set({ percent: 70 }), opts)).toBeNull();
    expect(setEstimate(set({ percent: 70, rpe: 9 }), opts)).not.toBeNull();
    expect(setEstimate(set({ percent: 70 }), { ...opts, percentNeedsRating: false })).not.toBeNull();
  });
});

describe("records and trend", () => {
  const day = 86_400_000;
  const t0 = new Date(2026, 10, 1, 9).getTime();
  const entries = [
    { id: "a", movementId: "sq", performedAt: t0, sets: 3, reps: 3, weightKg: 235 * LB, rpe: 9 },
    { id: "b", movementId: "sq", performedAt: t0 + 10 * day, sets: 5, reps: 5, weightKg: 175 * LB, rpe: 6 },
    { id: "c", movementId: "sq", performedAt: t0 + 40 * day, sets: 5, reps: 5, weightKg: 175 * LB, rpe: 6 },
  ];

  it("keeps the trend at the 4-week best so a light day can't drag it down", () => {
    const s = e1rmSeries(entries, "sq", opts);
    expect(s.map((p) => lb(p.e1rmKg))).toEqual([266, 228, 228]);
    expect(s.map((p) => lb(p.trendKg))).toEqual([266, 266, 228]); // 40 days later the old best has aged out
    expect(s.map((p) => p.kind)).toEqual(["rated", "easy", "easy"]);
  });

  it("uses the effort for best estimate and PRs; heaviest is unchanged", () => {
    const rec = computeRecords(entries, opts).get("sq")!;
    expect(lb(rec.bestE1rm.e1rmKg)).toBe(266);
    expect(lb(rec.heaviest.weightKg)).toBe(235);
    const prs = detectPrs(
      { movementId: "sq", performedAt: t0 + 50 * day, sets: 1, reps: 3, weightKg: 240 * LB, rpe: 9 },
      entries,
      opts,
    );
    expect(prs).toContain("e1rm");
  });

  it("applies an entry's effort to each of its sets", () => {
    const x = expandEntries([
      {
        id: "p",
        movementId: "sq",
        performedAt: t0,
        sets: 2,
        reps: 3,
        weightKg: 100,
        rpe: 9,
        setDetails: [
          { reps: 5, weightKg: 90, percent: 70 },
          { reps: 3, weightKg: 100, percent: 80 },
        ],
      },
    ]);
    expect(x.map((s) => [s.rpe, s.percent])).toEqual([
      [9, 70],
      [9, 80],
    ]);
  });
});
