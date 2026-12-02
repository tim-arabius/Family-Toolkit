import type { SetRow } from "./components/SetRows";
import { percentToWeight } from "./data";
import type { PatternDef, PatternParams } from "./lib/patterns";
import { formatNumber, fromKg, type Unit } from "./lib/units";
import type { LiftingSettings, SetDetail } from "./model";
import { rowWeightKg } from "./components/SetRows";

/** Rows for a pattern: % from the pattern, weight from your 1RM rounded to what you can load. */
export function rowsFromPattern(
  def: PatternDef,
  params: PatternParams,
  basisKg: number | null,
  unit: Unit,
  settings: LiftingSettings,
): SetRow[] {
  return def.generate({ ...def.defaults, ...params }).map((s) => ({
    reps: s.reps,
    percent: s.percent,
    weightText: basisKg ? formatNumber(percentToWeight(basisKg, s.percent, unit, settings)) : "",
    done: true,
  }));
}

/** Rows that have reps and a weight, as stored set details. Keeps the planned %, else works it out from the 1RM. */
export function rowsToSets(rows: SetRow[], unit: Unit, basisKg: number | null): SetDetail[] {
  return rows
    .filter((r) => r.done !== false)
    .map((r) => {
      const weightKg = rowWeightKg(r, unit);
      const percent = r.percent ?? (basisKg && weightKg ? Math.round((weightKg / basisKg) * 1000) / 10 : null);
      return { reps: r.reps, weightKg, percent };
    })
    .filter((s) => s.reps > 0 && s.weightKg > 0);
}

export const rowsFromSets = (sets: SetDetail[], unit: Unit): SetRow[] =>
  sets.map((s) => ({
    reps: s.reps,
    percent: s.percent,
    weightText: formatNumber(fromKg(s.weightKg, unit)),
    done: true,
  }));
