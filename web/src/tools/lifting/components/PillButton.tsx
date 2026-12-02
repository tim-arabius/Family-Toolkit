import type { ButtonHTMLAttributes } from "react";

/**
 * Selectable accent-tinted pill (movement chips, % presets, RPE).
 * `fill`: stretch to an equal-width grid cell with the label centred (no side padding).
 * `small`: 34px tall, tighter padding.
 */
export function PillButton({
  selected,
  fill = false,
  small = false,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { selected: boolean; fill?: boolean; small?: boolean }) {
  const size = fill
    ? "h-9 w-full min-w-0 justify-center px-0 tabular-nums"
    : small
      ? "h-[34px] shrink-0 px-3 text-[13px]"
      : "h-9 shrink-0 px-3.5";
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`inline-flex items-center justify-center rounded-full border text-sm font-semibold whitespace-nowrap transition ${size} ${
        selected
          ? "border-white/30 bg-accent/30 text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.3),0_0_16px_color-mix(in_srgb,var(--color-accent)_35%,transparent)]"
          : "border-white/12 bg-white/5 text-ink/80 hover:text-ink"
      } ${className}`}
      {...props}
    />
  );
}
