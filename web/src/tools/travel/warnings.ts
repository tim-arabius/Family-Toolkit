import { daysUntil, formatFlightNumber, type Trip, type TripDoc, type TripItem } from "@toolbox/shared";
import { firstName, itemTime, todayLocal } from "./model";

export interface TripWarning {
  tone: "warn" | "bad";
  text: string;
}
type WithId<T> = T & { id: string };

const label = (i: TripItem) => formatFlightNumber(i.carrierCode, i.number) || i.title || i.kind;
const dateOf = (i: TripItem) => i.start.slice(0, 10);

/**
 * Things to sort out before a trip:
 *  - a traveller with no ticket for a flight/train in the next 7 days
 *  - a document that expires before a flight/train it's attached to
 *  - a passport with under 6 months left after the trip ends
 */
export function tripWarnings(
  trip: Trip,
  items: WithId<TripItem>[],
  docs: WithId<TripDoc>[],
  now = Date.now(),
  today = todayLocal(new Date(now)),
): TripWarning[] {
  const out: TripWarning[] = [];
  const name = (uid: string) => firstName(trip.members[uid]?.name ?? "Someone");
  const moving = items
    .filter((i) => i.kind === "flight" || i.kind === "train")
    .sort((a, b) => itemTime(a) - itemTime(b));

  for (const i of moving) {
    const t = itemTime(i);
    if (t < now || t - now > 7 * 86_400_000) continue;
    for (const uid of i.travellerUids) {
      const has = docs.some((d) => d.kind === "ticket" && d.itemIds.includes(i.id) && d.holderUids.includes(uid));
      if (!has)
        out.push({
          tone: "warn",
          text: `${name(uid)} has no ${i.kind === "flight" ? "boarding pass" : "ticket"} for ${label(i)} yet`,
        });
    }
  }

  for (const d of docs) {
    if (!d.expiresOn) continue;
    const who = d.holderUids.map(name).join(" & ");
    const before = moving.find(
      (i) => d.itemIds.includes(i.id) && d.expiresOn! < dateOf(i) && itemTime(i) >= now - 86_400_000,
    );
    if (before) {
      out.push({
        tone: "bad",
        text: `${who}'s ${d.name} expires ${d.expiresOn} — before ${label(before)} on ${dateOf(before)}`,
      });
      continue;
    }
    if (d.type === "passport") {
      const last = moving.at(-1);
      const end = last ? (last.end || last.start).slice(0, 10) : null;
      if (end && end >= today && daysUntil(d.expiresOn, end) < 183) {
        out.push({
          tone: "warn",
          text: `${who}'s passport has under 6 months left after this trip (expires ${d.expiresOn})`,
        });
      }
    }
  }
  return out;
}
