import type { ReactNode } from "react";

/** A labelled on/off row with a 44px+ tap target. */
export function SwitchRow({
  label,
  sub,
  checked,
  onChange,
  icon,
}: {
  label: string;
  sub?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-14 w-full items-center gap-3 px-1 py-1.5 text-left"
    >
      {icon && <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/8">{icon}</span>}
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-semibold">{label}</span>
        {sub && <span className="text-xs text-muted">{sub}</span>}
      </span>
      <span
        className={`relative h-8 w-[52px] shrink-0 rounded-full transition ${checked ? "bg-accent" : "bg-white/18"}`}
        aria-hidden="true"
      >
        <span
          className={`absolute top-[3px] size-[26px] rounded-full transition-all ${checked ? "right-[3px] bg-on-accent" : "left-[3px] bg-ink"}`}
        />
      </span>
    </button>
  );
}
