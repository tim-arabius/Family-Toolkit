import { formatNumber, fromKg, type Unit } from "./lib/units";
import type { Entry } from "./model";

export const fmtW = (kg: number, unit: Unit) => `${formatNumber(fromKg(kg, unit))} ${unit}`;
export const fmtNum = (kg: number, unit: Unit) => formatNumber(fromKg(kg, unit));

/** "5 × 5 · 175 lb" */
export const scheme = (e: Pick<Entry, "sets" | "reps" | "weightKg">, unit: Unit) =>
  `${e.sets} × ${e.reps} · ${fmtW(e.weightKg, unit)}`;

export function dayLabel(ms: number, now = new Date()): string {
  const d = new Date(ms);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    weekday: diff < 7 ? "short" : undefined,
    day: "numeric",
    month: "short",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

export const shortDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });
