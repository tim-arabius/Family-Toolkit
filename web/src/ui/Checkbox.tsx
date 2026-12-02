import { Check } from "lucide-react";

/** Round accent checkbox with a soft glow when checked and a 44px tap target. */
export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className="flex size-11 shrink-0 items-center justify-center"
    >
      <span
        className={`flex size-6 items-center justify-center rounded-full transition ${
          checked
            ? "bg-accent text-on-accent shadow-[0_0_12px_color-mix(in_srgb,var(--color-accent)_60%,transparent)]"
            : "border-2 border-white/45"
        }`}
      >
        {checked && <Check className="size-3.5" strokeWidth={3.2} />}
      </span>
    </button>
  );
}
