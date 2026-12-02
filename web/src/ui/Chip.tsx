import type { ReactNode } from "react";

/** One segment of a <ChipGroup>. */
export function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={`h-9 rounded-full px-4 text-sm font-semibold transition ${
        selected ? "glass-selected text-ink" : "text-muted hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

/** Segmented control: a thin-glass capsule holding <Chip>s. */
export function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="tablist" aria-label={label} className="glass-thin flex gap-1 self-start rounded-full p-1">
      {children}
    </div>
  );
}
