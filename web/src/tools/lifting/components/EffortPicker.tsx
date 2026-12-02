import { effortLevels } from "../model";

/** "How hard was the last set?" Four big choices; tap again to clear. Stored as RPE (10 − reps left). */
export function EffortPicker({
  value,
  onChange,
  assumedRir,
  title = "How hard was the last set?",
}: {
  value: number | null;
  onChange: (rpe: number | null) => void;
  assumedRir: number;
  title?: string;
}) {
  return (
    <section className="glass-thick flex flex-col gap-2.5 rounded-[24px] border-accent/45 p-3.5">
      <p className="text-[15px] font-bold">{title}</p>
      <div role="radiogroup" aria-label="Effort" className="grid grid-cols-4 gap-1.5">
        {effortLevels.map((l) => {
          const on = value !== null && Math.abs(value - l.rpe) < 0.5;
          return (
            <button
              key={l.label}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(on ? null : l.rpe)}
              className={`flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-[18px] border px-1 py-1.5 ${on ? "border-accent/80 bg-accent/26" : "border-white/12 bg-white/5"}`}
            >
              <span className="text-[15px] font-bold">{l.label}</span>
              <span className="text-[11px] text-muted">{l.sub}</span>
            </button>
          );
        })}
      </div>
      <p className="text-[13px] text-muted">
        Reps you could still have done.{" "}
        {assumedRir > 0
          ? `Skip it and the app assumes about ${assumedRir} left.`
          : "Skip it and the set counts as a max set."}
      </p>
    </section>
  );
}
