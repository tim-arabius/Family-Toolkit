import { Minus, Plus } from "lucide-react";
import { IconButton } from "@/ui";

export function Stepper({
  label,
  value,
  onChange,
  min = 1,
  max = 100,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <div className="glass flex flex-1 flex-col gap-2.5 rounded-card p-3.5">
      <span className="text-[13px] font-semibold text-muted">{label}</span>
      <div className="flex items-center justify-between">
        <IconButton label={`Fewer ${label.toLowerCase()}`} onClick={() => onChange(Math.max(min, value - 1))}>
          <Minus className="size-5" />
        </IconButton>
        <span className="text-[30px] font-bold tracking-tight tabular-nums" aria-live="polite">
          {value}
        </span>
        <IconButton label={`More ${label.toLowerCase()}`} onClick={() => onChange(Math.min(max, value + 1))}>
          <Plus className="size-5" />
        </IconButton>
      </div>
    </div>
  );
}
