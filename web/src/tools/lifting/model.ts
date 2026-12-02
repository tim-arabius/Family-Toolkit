import { z } from "zod";
import { epochMs } from "@toolbox/shared";
import { defaultFavorites, movementGroupKeys, type MovementGroup } from "./lib/movements";

export const TOOL_ID = "lifting";
export const BASE = `/tools/${TOOL_ID}`;

const unit = z.enum(["kg", "lb"]);

export const setDetailSchema = z.object({
  reps: z.number().int().min(1).max(100),
  weightKg: z.number().positive(),
  percent: z.number().positive().max(200).nullable().default(null),
});
export type SetDetail = z.infer<typeof setDetailSchema>;

/**
 * One logged lift. Either a simple scheme (5 × 5 at 175 lb), or a pattern with
 * every set recorded in `setDetails`; then sets/reps/weightKg/percent describe
 * the top (heaviest) set. Stored at tools/lifting/entries.
 */
export const entrySchema = z.object({
  movementId: z.string().min(1),
  performedAt: epochMs,
  sets: z.number().int().min(1).max(100),
  reps: z.number().int().min(1).max(100),
  /** Canonical weight. Converted from what was typed, exactly. */
  weightKg: z.number().positive(),
  /** The unit it was typed in. */
  unit,
  /** Percent of 1RM, if the set was prescribed that way. */
  percent: z.number().positive().max(200).nullable().default(null),
  rpe: z.number().min(1).max(10).nullable().default(null),
  notes: z.string().max(1000).default(""),
  /** Pattern ID (see lib/patterns.ts), or null for a simple sets × reps log. */
  pattern: z.string().nullable().default(null),
  setDetails: z.array(setDetailSchema).max(100).default([]),
  createdAt: epochMs,
});
export type Entry = z.infer<typeof entrySchema>;

export const customMovementSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  group: z.enum(movementGroupKeys as [MovementGroup, ...MovementGroup[]]).default("custom"),
});

/** Lifting preferences. Stored at tools/lifting/settings/prefs. */
export const settingsSchema = z.object({
  unit: unit.default("lb"),
  formula: z.enum(["epley", "brzycki", "lombardi", "average"]).default("epley"),
  /** Which plates the calculator loads with by default. */
  plateUnit: unit.default("lb"),
  barLb: z.number().positive().default(45),
  barKg: z.number().positive().default(20),
  /** Weight of one collar in kg (competition collars are 2.5). */
  collarKg: z.number().min(0).default(0),
  platesLb: z.array(z.number().positive()).default([45, 35, 25, 10, 5, 2.5]),
  platesKg: z.array(z.number().positive()).default([25, 20, 15, 10, 5, 2.5, 2, 1.5, 1, 0.5]),
  /** Manually entered 1RMs (kg) for lifts you haven't logged a heavy single for. */
  manualOneRmKg: z.record(z.string(), z.number().positive()).default({}),
  customMovements: z.array(customMovementSchema).default([]),
  /** Starred movement IDs, in the order shown on the Log screen. */
  favorites: z.array(z.string()).default([...defaultFavorites]),
  /** Interval timer: default interval (seconds) and alert style. */
  restSeconds: z.number().int().min(10).max(1800).default(120),
  restSound: z.boolean().default(true),
  restVibrate: z.boolean().default(true),
  /** Estimates: reps left to assume for unrated sets, whether to ask, and whether unrated % sets count. */
  assumedRir: z.number().int().min(0).max(3).default(2),
  askEffort: z.boolean().default(true),
  // Off by default: the app fills in a % from the weight on most logs, so this would skip nearly every unrated set.
  percentNeedsRating: z.boolean().default(false),
});
export type LiftingSettings = z.infer<typeof settingsSchema>;
export const defaultSettings: LiftingSettings = settingsSchema.parse({});

/** The estimate options for these settings (see lib/records.ts). */
export const estimateOptions = (s: Pick<LiftingSettings, "formula" | "assumedRir" | "percentNeedsRating">) => ({
  formula: s.formula,
  assumedRir: s.assumedRir,
  percentNeedsRating: s.percentNeedsRating,
});

/** Effort choices: label, what it means, and the RPE stored (10 − reps left). */
export const effortLevels = [
  { label: "Easy", sub: "4+ left", rpe: 6 },
  { label: "Solid", sub: "2–3 left", rpe: 8 },
  { label: "Hard", sub: "1 left", rpe: 9 },
  { label: "Max", sub: "0 left", rpe: 10 },
] as const;
export const effortLabel = (rpe: number | null | undefined) =>
  rpe === null || rpe === undefined
    ? null
    : (effortLevels.find((l) => rpe >= l.rpe - 0.5 && rpe < l.rpe + 0.5)?.label ??
      (rpe < 6 ? "Easy" : rpe >= 9.5 ? "Max" : "Solid"));

/** Build an entry from individual sets: the summary fields describe the top set. */
export function entryFromSets(
  base: Pick<Entry, "movementId" | "performedAt" | "unit" | "rpe" | "notes"> & { pattern: string | null },
  sets: SetDetail[],
): Omit<Entry, "createdAt"> {
  const top = sets.reduce((a, b) =>
    b.weightKg > a.weightKg || (b.weightKg === a.weightKg && b.reps > a.reps) ? b : a,
  );
  return {
    ...base,
    sets: sets.length,
    reps: top.reps,
    weightKg: top.weightKg,
    percent: top.percent,
    setDetails: sets,
  };
}
