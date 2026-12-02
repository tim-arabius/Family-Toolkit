import type { ReactNode } from "react";

/** Single-choice chip row (types, kinds…). */
export function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition ${
            o.value === value ? "border-white/30 bg-accent/30 text-ink" : "border-white/12 bg-white/5 text-ink/80"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Small status pill. */
export function Badge({
  tone = "accent",
  children,
}: {
  tone?: "accent" | "ok" | "warn" | "bad" | "muted";
  children: ReactNode;
}) {
  const cls = {
    accent: "border-accent/45 bg-accent/20 text-ink",
    ok: "border-emerald/40 bg-emerald/16 text-ink",
    warn: "border-amber/40 bg-amber/16 text-ink",
    bad: "border-danger/45 bg-danger/16 text-danger-ink",
    muted: "border-white/12 bg-white/8 text-muted",
  }[tone];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${cls}`}
    >
      {children}
    </span>
  );
}

/** Labelled glass input. */
export function Field({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label
      className={`glass flex min-w-0 flex-col gap-0.5 rounded-[20px] px-4 py-2.5 focus-within:border-accent ${className}`}
    >
      <span className="text-xs font-semibold text-muted">{label}</span>
      {children}
    </label>
  );
}
export const inputCls =
  "w-full min-w-0 bg-transparent text-base font-semibold outline-none focus-visible:outline-none placeholder:text-placeholder";
