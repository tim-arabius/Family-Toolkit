import { Minus, Plus } from "lucide-react";

/** "Servings" box with − / + (44px buttons). */
export function Stepper({
  label,
  sub,
  value,
  onChange,
  min = 1,
  max = 30,
}: {
  label: string;
  sub?: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
}) {
  const btn =
    "flex size-11 items-center justify-center rounded-full border border-white/16 bg-white/8 disabled:opacity-40";
  return (
    <div className="glass flex items-center justify-between rounded-[20px] py-2 pr-2 pl-4">
      <span className="flex flex-col">
        <span className="text-[15px] font-semibold">{label}</span>
        {sub && <span className="text-xs text-muted">{sub}</span>}
      </span>
      <span className="flex items-center gap-2">
        <button
          type="button"
          aria-label={`Fewer ${label.toLowerCase()}`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
          className={btn}
        >
          <Minus className="size-5" />
        </button>
        <span aria-live="polite" className="w-8 text-center text-xl font-bold">
          {value}
        </span>
        <button
          type="button"
          aria-label={`More ${label.toLowerCase()}`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
          className={btn}
        >
          <Plus className="size-5" />
        </button>
      </span>
    </div>
  );
}
