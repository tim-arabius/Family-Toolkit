/**
 * Estimated one-rep max (e1RM) from a set of `reps` at `weight`.
 *
 * Epley and Brzycki are the most widely used formulas and agree closely for
 * 1–10 reps (identical at 10). Above ~10 reps every formula gets unreliable,
 * so callers should flag those estimates. Units are whatever you pass in.
 */
export type Formula = "epley" | "brzycki" | "lombardi" | "average";

export const formulas: Record<Formula, { label: string; describe: string }> = {
  epley: { label: "Epley", describe: "weight × (1 + reps ÷ 30)" },
  brzycki: { label: "Brzycki", describe: "weight × 36 ÷ (37 − reps)" },
  lombardi: { label: "Lombardi", describe: "weight × reps^0.10" },
  average: { label: "Average", describe: "mean of Epley and Brzycki" },
};

/** Estimates above this rep count are shown with a warning. */
export const RELIABLE_REP_LIMIT = 10;

export function estimate1RM(weight: number, reps: number, formula: Formula = "epley"): number {
  if (!(weight > 0) || !(reps >= 1)) return 0;
  if (reps === 1) return weight;
  switch (formula) {
    case "epley":
      return weight * (1 + reps / 30);
    case "brzycki":
      // Undefined at 37+ reps; clamp so it never divides by zero or goes negative.
      return weight * (36 / (37 - Math.min(reps, 36)));
    case "lombardi":
      return weight * reps ** 0.1;
    case "average":
      return (estimate1RM(weight, reps, "epley") + estimate1RM(weight, reps, "brzycki")) / 2;
  }
}

/** Inverse of Epley: how much you could lift for `reps` given a 1RM. */
export function weightForReps(oneRm: number, reps: number): number {
  if (reps <= 1) return oneRm;
  return oneRm / (1 + reps / 30);
}
