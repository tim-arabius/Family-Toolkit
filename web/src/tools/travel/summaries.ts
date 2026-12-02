import { useEffect, useState } from "react";
import { getDocs } from "firebase/firestore";
import { formatFlightNumber, type Trip, type TripItem } from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { itemsCol } from "./data";
import { itemEndTime, itemTime, itemTitle, localParts, shortDate } from "./model";

export interface TripSummary {
  start: number;
  end: number;
  dates: string;
  route: string;
  counts: string;
  next: { title: string; when: string } | null;
}

export function summarise(items: TripItem[], now = Date.now()): TripSummary | null {
  if (!items.length) return null;
  const sorted = [...items].sort((a, b) => itemTime(a) - itemTime(b));
  const first = sorted[0]!;
  const last = sorted.reduce((a, b) => (itemEndTime(b) > itemEndTime(a) ? b : a));
  const lastDate = (last.end || last.start).slice(0, 10);
  const firstDate = first.start.slice(0, 10);
  const moving = sorted.filter((i) => i.kind === "flight" || i.kind === "train");
  const codes: string[] = [];
  for (const m of moving) {
    for (const c of [m.from?.code, m.to?.code]) if (c && codes[codes.length - 1] !== c) codes.push(c);
  }
  const count = (k: TripItem["kind"], one: string, many: string) => {
    const n = items.filter((i) => i.kind === k).length;
    return n ? `${n} ${n === 1 ? one : many}` : "";
  };
  const next = sorted.find((i) => itemTime(i) >= now);
  return {
    start: itemTime(first),
    end: itemEndTime(last),
    dates: firstDate === lastDate ? shortDate(firstDate) : `${shortDate(firstDate)} – ${shortDate(lastDate)}`,
    route: codes.join(" → "),
    counts: [count("flight", "flight", "flights"), count("hotel", "hotel", "hotels"), count("train", "train", "trains")]
      .filter(Boolean)
      .join(", "),
    next: next
      ? {
          title:
            next.kind === "flight" || next.kind === "train"
              ? `${formatFlightNumber(next.carrierCode, next.number) || itemTitle(next)} · ${next.from?.city || next.from?.code || ""} → ${next.to?.city || next.to?.code || ""}`
              : itemTitle(next),
          when: `${localParts(next.start).day} · ${localParts(next.start).time}`,
        }
      : null,
  };
}

/** Load every trip's items once (from cache when offline) to show dates and routes on the list. */
export function useTripSummaries(trips: WithId<Trip>[]): Record<string, TripSummary | null> {
  const [map, setMap] = useState<Record<string, TripSummary | null>>({});
  const key = trips.map((t) => t.id).join(",");
  useEffect(() => {
    let alive = true;
    void Promise.all(
      trips.map(async (t) => {
        const snap = await getDocs(itemsCol(t.id));
        return [t.id, summarise(snap.docs.flatMap((d) => (d.data() ? [d.data()!] : [])))] as const;
      }),
    ).then((pairs) => alive && setMap(Object.fromEntries(pairs)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return map;
}
