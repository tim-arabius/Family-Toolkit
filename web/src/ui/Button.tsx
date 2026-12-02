import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "plain" | "danger";

const variants: Record<Variant, string> = {
  // Accent fills always carry dark on-accent text (contrast >= 4.5:1 for every hue).
  primary: "bg-accent text-on-accent glow-accent hover:brightness-110",
  secondary: "glass text-ink hover:bg-white/12",
  plain: "text-muted hover:text-ink",
  danger: "border border-red-300/35 bg-danger/16 text-danger-ink hover:bg-danger/24",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

/** Capsule button. */
export function Button({ variant = "primary", className = "", type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex h-12 items-center justify-center gap-2 rounded-full px-5.5 text-[15px] font-semibold transition active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

/** Round 44px button for a single icon. `label` is required for screen readers. */
export function IconButton({
  label,
  variant,
  className = "",
  type = "button",
  ...props
}: Omit<ButtonProps, "variant"> & { label: string; variant?: "glass" | "primary" | "bare" }) {
  const look =
    variant === "primary"
      ? "bg-accent text-on-accent glow-accent hover:brightness-110"
      : variant === "bare"
        ? "text-muted hover:text-ink"
        : "glass-thin text-ink hover:bg-white/12";
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-45 ${look} ${className}`}
      {...props}
    />
  );
}
