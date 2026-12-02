import { Link } from "react-router";
import { BedDouble, CalendarClock, Plane, TrainFront } from "lucide-react";
import type { TripItem } from "@toolbox/shared";
import { AccentScope, ToolTile } from "@/ui";
import { duration, itemTitle, localParts, nights, shortDate } from "../model";

export const kindIcon = { flight: Plane, train: TrainFront, hotel: BedDouble, other: CalendarClock } as const;

/** One itinerary entry: movement (from → to) or a stay/plan. */
export function ItemCard({ item, to, badges }: { item: TripItem; to: string; badges?: React.ReactNode }) {
  const Icon = kindIcon[item.kind];
  const s = localParts(item.start);
  const e = item.end ? localParts(item.end) : null;
  const moving = item.kind === "flight" || item.kind === "train";
  return (
    <Link to={to} className="glass flex flex-col gap-3 rounded-card p-4">
      <div className="flex items-center gap-2.5">
        <AccentScope accent="sky" className="contents">
          <ToolTile icon={Icon} size="sm" />
        </AccentScope>
        <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{itemTitle(item)}</span>
        {item.done.start && (
          <span className="shrink-0 rounded-full border border-emerald/45 bg-emerald/16 px-2 py-px text-[11px] font-bold text-emerald">
            {item.kind === "flight" ? "Landed" : item.kind === "hotel" ? "Checked in" : "Done"}
          </span>
        )}
        <span className="shrink-0 text-[13px] text-muted">
          {moving
            ? [s.time, e?.time].filter(Boolean).join(" – ")
            : item.kind === "hotel" && e
              ? `${nights(item.start, item.end)} nights`
              : s.time}
        </span>
      </div>
      {moving ? (
        <div className="flex items-center gap-2.5">
          <span className="flex min-w-0 flex-col">
            <span className="text-[26px] leading-tight font-bold tracking-tight">{item.from?.code || "—"}</span>
            <span className="truncate text-[13px] text-muted">{item.from?.city || item.from?.name}</span>
          </span>
          <span className="flex flex-1 flex-col items-center gap-0.5">
            <span className="h-px w-full bg-white/25" />
            <span className="text-[11px] text-muted">{duration(item.startUtc, item.endUtc)}</span>
          </span>
          <span className="flex min-w-0 flex-col items-end">
            <span className="text-[26px] leading-tight font-bold tracking-tight">{item.to?.code || "—"}</span>
            <span className="truncate text-[13px] text-muted">{item.to?.city || item.to?.name}</span>
          </span>
        </div>
      ) : (
        <span className="text-sm">
          {item.kind === "hotel"
            ? `${item.from?.city ? `${item.from.city} · ` : ""}Check in ${s.day}${e ? ` · out ${shortDate(e.date)}` : ""}`
            : [item.from?.city || item.from?.name, s.day].filter(Boolean).join(" · ")}
        </span>
      )}
      {badges && <div className="flex flex-wrap gap-1.5">{badges}</div>}
    </Link>
  );
}
