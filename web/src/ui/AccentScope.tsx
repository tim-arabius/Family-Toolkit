import type { CSSProperties, ReactNode } from "react";
import { accents, type Accent } from "./accents";

/** Everything inside uses `accent` for bg-accent / text-accent / border-accent. */
export function AccentScope({ accent, children, className }: { accent: Accent; children: ReactNode; className?: string }) {
  return (
    <div className={className} style={{ "--color-accent": accents[accent] } as CSSProperties}>
      {children}
    </div>
  );
}
