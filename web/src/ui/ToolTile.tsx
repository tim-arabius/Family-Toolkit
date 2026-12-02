import type { LucideIcon } from "lucide-react";

const sizes = {
  sm: { box: "size-9 rounded-xl", icon: "size-[18px]" },
  md: { box: "size-14 rounded-[18px]", icon: "size-[26px]" },
  lg: { box: "size-16 rounded-tile", icon: "size-[26px]" },
} as const;

/** Glossy accent tile with a white icon. Inherits the accent from <AccentScope>. */
export function ToolTile({ icon: Icon, size = "lg" }: { icon: LucideIcon; size?: keyof typeof sizes }) {
  const s = sizes[size];
  return (
    <span aria-hidden="true" className={`glass-tile flex shrink-0 items-center justify-center ${s.box}`}>
      <Icon className={`text-white ${s.icon}`} strokeWidth={2} />
    </span>
  );
}
