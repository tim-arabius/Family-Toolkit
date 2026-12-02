import { useId, type InputHTMLAttributes } from "react";

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  /** Visually hide the label (it's still read by screen readers). */
  hideLabel?: boolean;
}

/** Capsule glass text input. */
export function TextField({ label, hideLabel = false, className = "", id, ...props }: TextFieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={inputId} className={hideLabel ? "sr-only" : "px-4 text-[13px] font-semibold text-muted"}>
        {label}
      </label>
      <input
        id={inputId}
        className="glass h-[50px] w-full rounded-full px-5 text-base text-ink outline-none transition focus:border-accent"
        {...props}
      />
    </div>
  );
}
