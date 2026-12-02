export type Unit = "kg" | "lb";

/** Exact by definition (international pound). */
export const KG_PER_LB = 0.45359237;

export function toKg(weight: number, unit: Unit): number {
  return unit === "kg" ? weight : weight * KG_PER_LB;
}

export function fromKg(kg: number, unit: Unit): number {
  return unit === "kg" ? kg : kg / KG_PER_LB;
}

export function otherUnit(unit: Unit): Unit {
  return unit === "kg" ? "lb" : "kg";
}

/** Round to the nearest multiple of `step` (e.g. 2.5), avoiding float noise. */
export function roundTo(value: number, step: number): number {
  if (step <= 0) return value;
  return Math.round(Math.round(value / step) * step * 1000) / 1000;
}

/** "175", "79.4", "102.5" — at most one decimal, no trailing ".0". */
export function formatNumber(value: number, decimals = 1): string {
  const f = 10 ** decimals;
  return String(Math.round(value * f) / f);
}

/** Format a weight stored in kg for display in `unit`, e.g. "175 lb". */
export function formatWeight(kg: number, unit: Unit, decimals = 1): string {
  return `${formatNumber(fromKg(kg, unit), decimals)} ${unit}`;
}
