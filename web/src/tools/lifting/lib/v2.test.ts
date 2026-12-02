import { describe, expect, it } from "vitest";
import { findPattern, parseList, patterns } from "./patterns";
import {
  elapsed,
  formatClock,
  jumpTo,
  newRun,
  pause,
  resume,
  roundIndex,
  runStatus,
  secondsLeftInRound,
  start,
  upcomingBoundaries,
} from "./interval";
import { plateChange, platesNeeded } from "./plates";
import { computeRecords, expandEntries } from "./records";

const gen = (id: string, over: Record<string, number | number[]> = {}) => {
  const p = findPattern(id)!;
  return p.generate({ ...p.defaults, ...over });
};

describe("patterns", () => {
  it("sets across", () => {
    expect(gen("straight")).toEqual(Array(5).fill({ reps: 5, percent: 75 }));
  });
  it("build to heavy climbs evenly from start to target", () => {
    expect(gen("ramp").map((s) => s.percent)).toEqual([70, 75, 80, 85, 90, 95]);
    expect(gen("ramp", { sets: 3, start: 60, target: 90, reps: 2 })).toEqual([
      { reps: 2, percent: 60 },
      { reps: 2, percent: 75 },
      { reps: 2, percent: 90 },
    ]);
  });
  it("pyramid: weight up, reps down", () => {
    const s = gen("pyramid");
    expect(s.map((x) => x.reps)).toEqual([10, 8, 6, 4]);
    expect(s[0]!.percent).toBe(60);
    expect(s[3]!.percent).toBe(85);
  });
  it("reverse pyramid drops weight and adds reps", () => {
    expect(gen("reverse")).toEqual([
      { reps: 4, percent: 85 },
      { reps: 6, percent: 75 },
      { reps: 8, percent: 65 },
    ]);
  });
  it("top set + back-offs", () => {
    expect(gen("backoff")).toEqual([
      { reps: 3, percent: 90 },
      { reps: 5, percent: 75 },
      { reps: 5, percent: 75 },
      { reps: 5, percent: 75 },
    ]);
  });
  it("wave 3-2-1 repeats heavier", () => {
    expect(gen("wave").map((s) => `${s.reps}@${s.percent}`)).toEqual([
      "3@80",
      "2@85",
      "1@90",
      "3@82.5",
      "2@87.5",
      "1@92.5",
    ]);
  });
  it("5/3/1 uses a 90% training max", () => {
    expect(gen("w531", { week: 3 })).toEqual([
      { reps: 5, percent: 67.5 },
      { reps: 3, percent: 76.5 },
      { reps: 1, percent: 85.5 },
    ]);
    expect(gen("w531", { week: 4 }).map((s) => s.percent)).toEqual([36, 45, 54]);
  });
  it("go for a PR: warm-ups, opener, second, then a new max", () => {
    const s = gen("pr");
    expect(s.map((x) => `${x.reps}@${x.percent}`)).toEqual(["5@40", "3@60", "2@75", "1@85", "1@91", "1@96", "1@102"]);
    expect(gen("pr", { target: 105 }).at(-1)).toEqual({ reps: 1, percent: 105 });
    expect(findPattern("pr")!.suggestedInterval).toBe(180);
    expect(patterns.at(-1)!.id).toBe("pr");
  });
  it("every pattern produces sets from its defaults", () => {
    for (const p of patterns) expect(p.generate(p.defaults).length, p.id).toBeGreaterThan(0);
  });
  it("parses rep lists", () => {
    expect(parseList("3/2/1")).toEqual([3, 2, 1]);
    expect(parseList("10, 8 6 / x")).toEqual([10, 8, 6]);
  });
});

describe("interval timer", () => {
  const T = 1_000_000;
  const run = start(newRun(120, 6), T);

  it("counts down each round and restarts by itself", () => {
    expect(runStatus(newRun(120, 6), T)).toBe("ready");
    expect(roundIndex(run, T + 30_000)).toBe(0);
    expect(secondsLeftInRound(run, T + 30_000)).toBe(90);
    expect(roundIndex(run, T + 121_000)).toBe(1);
    expect(secondsLeftInRound(run, T + 121_000)).toBe(119);
    expect(runStatus(run, T + 720_000)).toBe("done");
    expect(roundIndex(run, T + 999_000)).toBe(5);
  });

  it("pauses, resumes and jumps between rounds", () => {
    const p = pause(run, T + 130_000);
    expect(elapsed(p, T + 999_999)).toBe(130);
    const r = resume(p, T + 500_000);
    expect(roundIndex(r, T + 500_000)).toBe(1);
    expect(roundIndex(jumpTo(run, 4, T + 10_000), T + 10_000)).toBe(4);
    expect(secondsLeftInRound(jumpTo(run, 4, T + 10_000), T + 10_000)).toBe(120);
    expect(roundIndex(jumpTo(p, 0, T), T)).toBe(0);
  });

  it("lists upcoming round starts for alerts", () => {
    expect(upcomingBoundaries(run, T + 250_000).map((b) => b.round)).toEqual([3, 4, 5, 6]);
    expect(upcomingBoundaries(pause(run, T + 1000), T + 1000)).toEqual([]);
  });

  it("formats the clock", () => {
    expect(formatClock(119.2)).toBe("2:00");
    expect(formatClock(0)).toBe("0:00");
  });
});

describe("plateChange", () => {
  it("adds outer plates when going up", () => {
    expect(plateChange([45, 10], [45, 10, 2.5])).toEqual({ remove: [], add: [2.5] });
  });
  it("strips back to the shared inner plates", () => {
    expect(plateChange([45, 25], [45, 35])).toEqual({ remove: [25], add: [35] });
    expect(plateChange([45, 10, 5], [45, 25])).toEqual({ remove: [5, 10], add: [25] });
  });
});

describe("platesNeeded", () => {
  it("takes the most of each plate on a side at any point, for both sides", () => {
    // 200 (45+25+5+2.5), 215 (45+35+5), 225 (45+45), 230 (45+45+2.5)
    expect(
      platesNeeded([
        [45, 25, 5, 2.5],
        [45, 35, 5],
        [45, 45],
        [45, 45, 2.5],
      ]),
    ).toEqual([
      { plate: 45, count: 4 },
      { plate: 35, count: 2 },
      { plate: 25, count: 2 },
      { plate: 5, count: 2 },
      { plate: 2.5, count: 2 },
    ]);
  });
  it("handles an empty bar", () => {
    expect(platesNeeded([[], []])).toEqual([]);
  });
});

describe("expandEntries", () => {
  it("counts every logged set towards records", () => {
    const sets = expandEntries([
      {
        id: "w",
        movementId: "snatch",
        performedAt: 1,
        sets: 3,
        reps: 1,
        weightKg: 80,
        setDetails: [
          { reps: 1, weightKg: 70 },
          { reps: 1, weightKg: 75 },
          { reps: 2, weightKg: 72 },
        ],
      },
      { id: "s", movementId: "snatch", performedAt: 0, sets: 5, reps: 1, weightKg: 60 },
    ]);
    expect(sets).toHaveLength(4);
    const rec = computeRecords(sets).get("snatch")!;
    expect(rec.heaviest.weightKg).toBe(75);
    expect(rec.repMaxes.get(2)?.weightKg).toBe(72);
  });
});
