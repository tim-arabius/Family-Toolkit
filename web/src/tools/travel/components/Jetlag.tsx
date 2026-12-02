import type { ReactNode } from "react";
import { Link } from "react-router";
import { ChevronRight, Coffee, Glasses, Moon, Pill, Plane, Sun, SunMoon } from "lucide-react";
import { clock, type JetlagEvent, type JetlagPlan } from "@toolbox/shared";
import { at, eventTitle, type PlanDay } from "../jetlagView";

/** Colours for the plan (light/dark/sleep are meanings, not tool accents). */
export const jlColors = { sleep: "#818CF8", light: "#FBBF24" } as const;
const darkFill = "repeating-linear-gradient(135deg, rgba(100,116,139,0.9) 0 4px, rgba(51,65,85,0.9) 4px 8px)";

/** 24-hour bar for one day: sleep, light, avoid light, flights, and now. */
export function DayBar({ plan, day, now }: { plan: JetlagPlan; day: PlanDay; now: number }) {
  const span = 86_400_000;
  const pos = (t: number) => `${(((t - day.dayStart) / span) * 100).toFixed(2)}%`;
  const width = (a: number, b: number) => `${(((b - a) / span) * 100).toFixed(2)}%`;
  const inDay = (a: number, b: number) => [Math.max(a, day.dayStart), Math.min(b, day.dayStart + span)] as const;
  const segs = plan.events
    .filter(
      (e) =>
        (e.kind === "sleep" || e.kind === "light" || e.kind === "dark") &&
        e.end > day.dayStart &&
        e.start < day.dayStart + span,
    )
    .map((e) => ({ e, r: inDay(e.start, e.end) }));
  const legs = plan.moves
    .flatMap((m) => m.legs)
    .filter((l) => l.arrUtc > day.dayStart && l.depUtc < day.dayStart + span)
    .map((l) => inDay(l.depUtc, l.arrUtc));
  const showNow = now >= day.dayStart && now < day.dayStart + span;
  return (
    <div className="relative mt-2.5">
      {legs.map(([a, b], i) => (
        <span
          key={i}
          className="absolute -top-[7px] h-[3px] rounded-full bg-accent"
          style={{ left: pos(a), width: width(a, b) }}
        />
      ))}
      <div role="img" aria-label="Plan for the day" className="relative h-[18px] overflow-hidden rounded-md bg-white/6">
        {segs.map(({ e, r: [a, b] }, i) => (
          <span
            key={i}
            className="absolute inset-y-0"
            style={{
              left: pos(a),
              width: width(a, b),
              background: e.kind === "sleep" ? jlColors.sleep : e.kind === "light" ? jlColors.light : darkFill,
            }}
          />
        ))}
      </div>
      {showNow && (
        <span
          className="absolute -top-1 -bottom-1 w-0.5 bg-ink shadow-[0_0_6px_rgba(255,255,255,0.8)]"
          style={{ left: pos(now), top: -4, height: 26 }}
          aria-hidden="true"
        />
      )}
      <div aria-hidden="true" className="relative mt-1 h-3.5 text-[10px] text-muted">
        {[0, 6, 12, 18, 24].map((h) => (
          <span
            key={h}
            className="absolute"
            style={{
              left: `${(h / 24) * 100}%`,
              transform: h === 0 ? undefined : h === 24 ? "translateX(-100%)" : "translateX(-50%)",
            }}
          >
            {String(h).padStart(2, "0")}
          </span>
        ))}
      </div>
    </div>
  );
}

const icons = { sleep: Moon, light: Sun, dark: Glasses, caffeine: Coffee, melatonin: Pill };
const iconColor = {
  sleep: jlColors.sleep,
  light: jlColors.light,
  dark: "#CBD5E1",
  caffeine: "#FDBA74",
  melatonin: "#C4B5FD",
};

/** One line of a day's plan. */
export function EventLine({ plan, e }: { plan: JetlagPlan; e: JetlagEvent }) {
  const Icon = icons[e.kind];
  const point = e.kind === "caffeine" || e.kind === "melatonin";
  // Spanning the landing: show both ends in destination time, labelled, rather than mixing zones.
  const landed = point
    ? undefined
    : plan.stays.find((s) => s.arrive !== null && e.start < s.arrive && e.end > s.arrive);
  const t = (ms: number) => (landed ? clock(ms, landed.offset) : at(plan, ms));
  const zone = landed ? ` ${landed.city} time` : "";
  const here = plan.stays[e.stay];
  const title: ReactNode = point
    ? `${eventTitle[e.kind]} ${t(e.start)}`
    : `${eventTitle[e.kind]} ${t(e.start)} – ${t(e.end)}${zone}`;
  let sub = "";
  if (e.kind === "sleep" && e.adjusted) sub = `You're on ${here?.city ?? "local"} time`;
  else if (e.kind === "sleep" && e.hold) sub = `Staying on ${here?.keepCity ?? "your current"} time: short stay`;
  else if (e.kind === "sleep" && e.short) sub = "Short night: up in time for your flight";
  else if (e.kind === "sleep" && e.onPlane) sub = `On ${e.onPlane}: eye mask, earplugs`;
  else if (e.kind === "light" && e.onPlane) sub = `On ${e.onPlane}: shade up, reading light on`;
  else if (e.kind === "light") sub = "Outdoors is best; a bright room or light box otherwise";
  else if (e.kind === "dark" && e.onPlane) sub = `On ${e.onPlane}: shade down, eye mask`;
  else if (e.kind === "dark") sub = "Dim lights; sunglasses if you go out";
  else if (e.kind === "melatonin") sub = "0.5 mg. Only if you already use it; ask your doctor";
  return (
    <li className="flex items-start gap-2.5">
      <span
        className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-white/8"
        style={{ color: iconColor[e.kind] }}
      >
        {e.onPlane && e.kind !== "sleep" ? (
          <Plane className="size-[15px] text-accent" aria-hidden="true" />
        ) : (
          <Icon className="size-[15px]" aria-hidden="true" />
        )}
      </span>
      <span className="pt-[3px] text-sm leading-snug">
        {title}
        {sub && <span className="block text-xs text-muted">{sub}</span>}
      </span>
    </li>
  );
}

export function Legend() {
  return (
    <div aria-hidden="true" className="flex flex-wrap gap-3 px-1 text-xs text-muted">
      <span className="inline-flex items-center gap-1.5">
        <span className="size-3 rounded-[3px]" style={{ background: jlColors.sleep }} /> Sleep
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-3 rounded-[3px]" style={{ background: jlColors.light }} /> Get bright light
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-3 rounded-[3px]" style={{ background: darkFill }} /> Avoid bright light
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-[3px] w-3 rounded-full bg-accent" /> Flying
      </span>
    </div>
  );
}

/** Itinerary entry point. */
export function JetlagEntry({ to, headline, line }: { to: string; headline: string; line: string }) {
  return (
    <Link to={to} className="glass flex items-center gap-3 rounded-[20px] px-3.5 py-3">
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-[13px] border border-white/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]"
        style={{ background: "linear-gradient(160deg, rgba(251,191,36,0.55), rgba(129,140,248,0.35))" }}
      >
        <SunMoon className="size-5 text-white" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] font-semibold">Jet lag plan · {headline}</span>
        <span className="truncate text-xs text-muted">{line}</span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
    </Link>
  );
}
