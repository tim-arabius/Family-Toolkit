import { patterns, type PatternId } from "../lib/patterns";

/** Grid of pattern cards, each with a tiny bar chart of its shape. */
export function PatternPicker({
  value,
  onChange,
  includeSimple = false,
}: {
  value: PatternId | null;
  onChange: (id: PatternId | null) => void;
  /** Offer "Simple (sets × reps)" as the first choice (logging after). */
  includeSimple?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Pattern" className="grid grid-cols-2 gap-2">
      {includeSimple && (
        <Card
          selected={value === null}
          onClick={() => onChange(null)}
          name="Simple"
          blurb="Sets × reps at one weight"
          bars={[60, 60, 60]}
        />
      )}
      {patterns.map((p) => (
        <Card
          key={p.id}
          selected={value === p.id}
          onClick={() => onChange(p.id)}
          name={p.name}
          blurb={p.blurb}
          bars={p.generate(p.defaults).map((s) => s.percent)}
        />
      ))}
    </div>
  );
}

function Card({
  selected,
  onClick,
  name,
  blurb,
  bars,
}: {
  selected: boolean;
  onClick: () => void;
  name: string;
  blurb: string;
  bars: number[];
}) {
  const max = Math.max(...bars);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={`flex flex-col gap-1.5 rounded-[20px] border p-3 text-left transition ${
        selected
          ? "border-accent/70 bg-accent/22 shadow-[0_0_18px_color-mix(in_srgb,var(--color-accent)_30%,transparent)]"
          : "border-white/12 bg-white/5"
      }`}
    >
      <span aria-hidden="true" className="flex h-[26px] items-end gap-[3px]">
        {bars.map((b, i) => (
          <span
            key={i}
            className={`w-[7px] rounded-[2px] ${selected ? "bg-accent" : "bg-white/45"}`}
            style={{ height: Math.round(6 + (20 * (b - 30)) / Math.max(1, max - 30)) }}
          />
        ))}
      </span>
      <span className="text-sm font-bold">{name}</span>
      <span className="text-xs text-muted">{blurb}</span>
    </button>
  );
}
