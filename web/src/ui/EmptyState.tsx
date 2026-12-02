import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ToolTile } from "./ToolTile";

export function EmptyState({ icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="glass-thin flex flex-col items-center gap-3 rounded-[26px] px-6 py-11 text-center">
      <ToolTile icon={icon} size="md" />
      <p className="text-[17px] font-semibold">{title}</p>
      {children && <div className="text-[15px] text-muted">{children}</div>}
    </div>
  );
}
