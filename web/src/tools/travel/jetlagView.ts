import {
  buildTripPlan,
  clock,
  dayKey,
  dayLabel,
  displayOffset,
  findJourneys,
  legsFromItems,
  planAlerts,
  type JetlagAlert,
  type JetlagEvent,
  type JetlagPlan,
  type JetlagSettings,
  type Journey,
  type Stay,
  type TripItem,
} from "@toolbox/shared";

/** Every move between stops on a trip (flights looked up by number carry time zones). */
export const tripMoves = (items: TripItem[]): Journey[] => findJourneys(legsFromItems(items), 0);

const defaults = { bed: "22:30", wake: "06:30", preDays: 2, caffeine: false, melatonin: false };

/** The whole-trip plan for someone's settings, or (no settings) a default plan just to see if one is needed. */
export const tripPlan = (moves: Journey[], s: JetlagSettings | null | undefined): JetlagPlan | null =>
  buildTripPlan(moves, s ?? defaults);

/** Every future alert in a traveller's plan. */
export function futureAlerts(plan: JetlagPlan | null, s: JetlagSettings, now: number): JetlagAlert[] {
  return plan ? planAlerts(plan, s.alerts).filter((a) => a.at > now) : [];
}

/** "3 h behind" / "8 h ahead". */
export function diffText(diffMin: number): string {
  const h = Math.abs(diffMin) / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} h ${diffMin < 0 ? "behind" : "ahead"}`;
}

/** "7 days" / "2 days" / "18 h" for a stay. */
export function stayLength(s: Stay): string {
  if (s.arrive === null || s.leave === null) return "";
  const h = (s.leave - s.arrive) / 3_600_000;
  return h < 36 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`;
}

/** One-line summary of what the plan does at a stop. */
export function staySummary(plan: JetlagPlan, i: number): string {
  const s = plan.stays[i]!;
  const next = plan.stays.slice(i + 1).find((x) => x.mode !== "hold");
  if (s.mode === "home") return next ? `Getting ready for ${next.city}` : "";
  if (s.mode === "hold")
    return `Short stay: not worth adjusting to ${s.city} time${s.keepCity ? `; your body stays near ${s.keepCity} time` : ""}${next ? ` and keeps heading for ${next.city}` : ""}.`;
  if (!s.direction) return `Same body clock as before: nothing to adjust.`;
  const by = s.adjustedAt
    ? `On ${s.city} time by ${dayLabel(s.adjustedAt, s.offset)}.`
    : `Not fully adjusted before you leave; the plan carries on from where your body clock is.`;
  return `Your clock moves ${s.shiftHours} h ${s.direction}${s.shiftHours !== Math.abs(s.diffMin) / 60 && s.diffMin ? " (the long way round, which is easier)" : ""}. ${by}`;
}

export interface PlanDay {
  key: string;
  label: string;
  /** "Riyadh time" / "Travel day" */
  place: string;
  stay: number;
  offset: number;
  dayStart: number;
  events: JetlagEvent[];
  adjusted: boolean;
}

/** Split a plan into days, each in the time zone you're in that day and filed under its stop. */
export function planDays(plan: JetlagPlan): PlanDay[] {
  const days = new Map<string, PlanDay>();
  for (const e of plan.events) {
    const off = displayOffset(plan, e.start);
    // A sleep that starts after midnight belongs to the evening before.
    const key = `${e.stay}:${dayKey(e.kind === "sleep" ? e.start - 6 * 3_600_000 : e.start, off)}`;
    let d = days.get(key);
    if (!d) {
      const date = key.split(":")[1]!;
      const stay = plan.stays[e.stay]!;
      const flying = plan.moves.some(
        (m) =>
          dayKey(m.legs[0]!.depUtc, m.originOffset) === date ||
          dayKey(m.legs[m.legs.length - 1]!.arrUtc, m.destOffset) === date,
      );
      const where = plan.stays.find((s) => s.offset === off)?.city ?? stay.city;
      d = {
        key,
        label: dayLabel(e.start - (e.kind === "sleep" ? 6 * 3_600_000 : 0), off),
        place: flying ? `Travel day · ${where} time until you land` : `${where} time`,
        stay: e.stay,
        offset: off,
        dayStart: Date.parse(`${date}T00:00:00Z`) - off * 60_000,
        events: [],
        adjusted: false,
      };
      days.set(key, d);
    }
    d.events.push(e);
    if (e.adjusted) d.adjusted = true;
  }
  return [...days.values()];
}

/** Time in the zone you're in at that moment. */
export const at = (plan: JetlagPlan, t: number) => clock(t, displayOffset(plan, t));

/** What to do now (or next) in a plan. */
export function nowStatus(
  plan: JetlagPlan | null,
  now: number,
): { plan: JetlagPlan; event: JetlagEvent; current: boolean } | null {
  if (!plan || now < plan.startsAt - 86_400_000 || now > plan.endsAt) return null;
  const ranged = plan.events.filter((e) => e.kind === "sleep" || e.kind === "light" || e.kind === "dark");
  const current = ranged.find((e) => e.start <= now && now < e.end);
  if (current) return { plan, event: current, current: true };
  const next = ranged.find((e) => e.start > now);
  return next ? { plan, event: next, current: false } : null;
}

/** Headline for the itinerary card: the one big change, or how many stops need adjusting. */
export function planHeadline(plan: JetlagPlan): string {
  const big = plan.stays.filter((s) => s.mode !== "home" && Math.abs(s.diffMin) >= 180);
  if (big.length === 1) return diffText(big[0]!.diffMin);
  return `${plan.stays.length - 1} stops`;
}

export const eventTitle: Record<JetlagEvent["kind"], string> = {
  sleep: "Sleep",
  light: "Get bright light",
  dark: "Avoid bright light",
  caffeine: "Last coffee",
  melatonin: "Melatonin (if you take it)",
};
