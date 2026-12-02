import { describe, expect, it } from "vitest";
import {
  builtInMovements,
  defaultFavorites,
  groupMovements,
  matchesSearch,
  movementGroupKeys,
} from "./movements";

describe("movement catalog", () => {
  it("has unique IDs and names", () => {
    const ids = builtInMovements.map((m) => m.id);
    const names = builtInMovements.map((m) => m.name.toLowerCase());
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);
  });

  it("keeps every ID that logged lifts may already use", () => {
    const ids = new Set(builtInMovements.map((m) => m.id));
    for (const id of [
      "back-squat",
      "bench-press",
      "deadlift",
      "sumo-deadlift",
      "snatch",
      "clean-and-jerk",
      "clean",
      "split-jerk",
      "push-jerk",
      "power-snatch",
      "power-clean",
      "hang-snatch",
      "hang-clean",
      "snatch-balance",
      "front-squat",
      "overhead-squat",
      "pause-squat",
      "snatch-pull",
      "clean-pull",
      "romanian-deadlift",
      "barbell-row",
      "overhead-press",
      "push-press",
      "incline-bench",
      "close-grip-bench",
    ]) {
      expect(ids.has(id), id).toBe(true);
    }
  });

  it("includes the common CrossFit barbell movements", () => {
    const names = builtInMovements.map((m) => m.name);
    for (const n of [
      "Strict press",
      "Push press",
      "Push jerk",
      "Split jerk",
      "Hang power clean",
      "Overhead squat",
      "Thruster",
      "Cluster",
      "Shoulder to overhead",
      "Ground to overhead",
      "Sumo deadlift high pull",
      "Hang power snatch",
    ]) {
      expect(names, n).toContain(n);
    }
  });

  it("only stars movements that exist", () => {
    const ids = new Set(builtInMovements.map((m) => m.id));
    for (const f of defaultFavorites) expect(ids.has(f), f).toBe(true);
  });

  it("searches names and aliases", () => {
    const strict = builtInMovements.find((m) => m.id === "overhead-press")!;
    expect(matchesSearch(strict, "shoulder")).toBe(true);
    expect(matchesSearch(strict, "OHP")).toBe(true);
    expect(matchesSearch(strict, "snatch")).toBe(false);
    expect(
      builtInMovements.filter((m) => matchesSearch(m, "hpc")).map((m) => m.id),
    ).toEqual(["hang-power-clean"]);
  });

  it("groups in display order", () => {
    expect(groupMovements(builtInMovements).map(([g]) => g)).toEqual(
      movementGroupKeys.filter((g) => g !== "custom"),
    );
  });
});
