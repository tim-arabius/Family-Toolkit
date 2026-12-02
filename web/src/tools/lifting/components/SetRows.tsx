import { Plus, X } from "lucide-react";
import { IconButton } from "@/ui";
import { formatNumber, toKg, type Unit } from "../lib/units";

export interface SetRow {
  reps: number;
  /** Weight as typed, in `unit`. */
  weightText: string;
  /** Planned % of 1RM, shown as a hint. */
  percent: number | null;
  /** Ticked = actually done (workout review only). */
  done?: boolean;
}

export const rowWeightKg = (row: SetRow, unit: Unit): number => {
  const w = parseFloat(row.weightText);
  return Number.isFinite(w) && w > 0 ? toKg(w, unit) : 0;
};

/** One editable row per set: reps × weight, with % hint, remove, and (optionally) done tick. */
export function SetRows({
  rows,
  unit,
  onChange,
  showDone = false,
  basisKg,
}: {
  rows: SetRow[];
  unit: Unit;
  onChange: (rows: SetRow[]) => void;
  showDone?: boolean;
  basisKg?: number | null;
}) {
  const set = (i: number, patch: Partial<SetRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <ul className="glass rounded-[26px] px-1 py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
      {rows.map((r, i) => {
        const kg = rowWeightKg(r, unit);
        const pct = basisKg && kg ? (kg / basisKg) * 100 : r.percent;
        return (
          <li
            key={i}
            className={`mx-1 flex items-center gap-1.5 py-1.5 pl-3 ${showDone && !r.done ? "opacity-50" : ""}`}
          >
            <span className="w-11 shrink-0 text-[13px] text-muted">Set {i + 1}</span>
            <label className="sr-only" htmlFor={`reps-${i}`}>
              Set {i + 1} reps
            </label>
            <input
              id={`reps-${i}`}
              inputMode="numeric"
              value={r.reps || ""}
              onChange={(e) => set(i, { reps: Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0)) })}
              className="glass-thin h-10 w-12 shrink-0 rounded-xl text-center text-[15px] font-bold outline-none focus:border-accent"
            />
            <span className="text-[13px] text-muted">×</span>
            <label className="sr-only" htmlFor={`w-${i}`}>
              Set {i + 1} weight in {unit}
            </label>
            <span className="glass-thin flex h-10 min-w-0 flex-1 items-center rounded-xl pr-2.5 focus-within:border-accent">
              <input
                id={`w-${i}`}
                inputMode="decimal"
                value={r.weightText}
                placeholder="0"
                onChange={(e) => set(i, { weightText: e.target.value })}
                className="w-full min-w-0 bg-transparent pl-3 text-[15px] font-semibold outline-none focus-visible:outline-none"
              />
              <span className="text-xs text-muted">{unit}</span>
            </span>
            <span className="w-12 shrink-0 text-right text-xs text-muted">{pct ? `${formatNumber(pct)}%` : ""}</span>
            {showDone ? (
              <button
                type="button"
                role="checkbox"
                aria-checked={!!r.done}
                aria-label={`Set ${i + 1} done`}
                onClick={() => set(i, { done: !r.done })}
                className="flex size-11 shrink-0 items-center justify-center"
              >
                <span
                  className={`size-6 rounded-full ${r.done ? "bg-accent shadow-[0_0_10px_color-mix(in_srgb,var(--color-accent)_60%,transparent)]" : "border-2 border-white/45"}`}
                />
              </button>
            ) : (
              <IconButton
                label={`Remove set ${i + 1}`}
                variant="bare"
                onClick={() => onChange(rows.filter((_, j) => j !== i))}
              >
                <X className="size-4" />
              </IconButton>
            )}
          </li>
        );
      })}
      <li className="mx-1">
        <button
          type="button"
          onClick={() => {
            const last = rows[rows.length - 1];
            onChange([
              ...rows,
              { reps: last?.reps ?? 5, weightText: last?.weightText ?? "", percent: last?.percent ?? null, done: true },
            ]);
          }}
          className="flex min-h-12 w-full items-center justify-center gap-1.5 text-[15px] font-semibold"
        >
          <Plus className="size-4" /> Add a set
        </button>
      </li>
    </ul>
  );
}
