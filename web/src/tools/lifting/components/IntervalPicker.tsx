import { Minus, Plus } from "lucide-react";
import { IconButton } from "@/ui";
import { formatClock } from "../lib/interval";
import { PillButton } from "./PillButton";

const PRESETS = [30, 60, 90, 120, 150, 180];

/** Interval length: presets plus ±15 s. */
export function IntervalPicker({ value, onChange }: { value: number; onChange: (sec: number) => void }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <IconButton label="15 seconds shorter" onClick={() => onChange(Math.max(10, value - 15))}>
          <Minus className="size-5" />
        </IconButton>
        <span className="text-[30px] font-bold tabular-nums" aria-live="polite">
          {formatClock(value)}
        </span>
        <IconButton label="15 seconds longer" onClick={() => onChange(Math.min(1800, value + 15))}>
          <Plus className="size-5" />
        </IconButton>
      </div>
      <div className="grid grid-cols-6 gap-1.5">
        {PRESETS.map((p) => (
          <PillButton key={p} selected={value === p} fill onClick={() => onChange(p)}>
            {formatClock(p)}
          </PillButton>
        ))}
      </div>
    </div>
  );
}
