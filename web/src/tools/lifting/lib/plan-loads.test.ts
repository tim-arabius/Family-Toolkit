import { describe, expect, it } from "vitest";
import { loadBar, planLoads, plateChange, platesNeeded, type PlateSet } from "./plates";

const lb: PlateSet = { unit: "lb", plates: [45, 35, 25, 10, 5, 2.5], bar: 45, collar: 0 };
const sides = (targets: number[], set = lb) => planLoads(targets, set).map((l) => l.perSide);

describe("planning a workout's plates", () => {
  it("adds a 10 instead of swapping a 25 for a 35", () => {
    expect(sides([185, 205])).toEqual([
      [45, 25],
      [45, 25, 10],
    ]);
  });

  it("doesn't bring out 35s when 25s and 10s already do the job", () => {
    const loads = planLoads([95, 115, 135, 155, 185, 205], lb);
    const needed = platesNeeded(loads.map((l) => l.perSide)).map((p) => p.plate);
    expect(needed).not.toContain(35);
    // Weights are unchanged.
    expect(loads.map((l) => l.loaded)).toEqual([95, 115, 135, 155, 185, 205]);
  });

  it("keeps loading 45s first", () => {
    expect(sides([225, 245])).toEqual([
      [45, 45],
      [45, 45, 10],
    ]);
  });

  it("each step is a small change", () => {
    const s = sides([135, 155, 175, 185, 205, 225]);
    const moves = s.slice(1).map((to, i) => {
      const ch = plateChange(s[i]!, to);
      return ch.add.length + ch.remove.length;
    });
    expect(Math.max(...moves)).toBeLessThanOrEqual(3);
  });

  it("a single weight still uses the fewest plates", () => {
    expect(sides([205])).toEqual([loadBar(205, lb).perSide]);
  });

  it("works in kg and with weights it can't make exactly", () => {
    const kg: PlateSet = { unit: "kg", plates: [25, 20, 15, 10, 5, 2.5, 1.25], bar: 20, collar: 0 };
    const loads = planLoads([60, 70, 80, 81], kg);
    expect(loads.map((l) => l.loaded)).toEqual(loadBar(60, kg) && [60, 70, 80, 80]);
  });
});
