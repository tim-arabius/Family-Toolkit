/**
 * Jet lag plans: when to sleep, and when to seek or avoid bright light, so the
 * body clock moves to the destination's time zone as fast as it safely can.
 *
 * The model follows Eastman & Burgess, "How to travel the world without jet
 * lag" (Sleep Med Clin 2009) and the light phase response curve:
 *  - The body clock's low point (core temperature minimum, Tmin) is ~3 h
 *    before habitual wake time.
 *  - Light in the hours after Tmin moves the clock earlier (advance); light in
 *    the hours before Tmin moves it later (delay). Light at the wrong time
 *    pushes the clock the wrong way, so the plan also says when to avoid it.
 *  - The clock can advance ~1 h/day and delay ~1.5 h/day after landing; before
 *    the trip sleep moves at most 1 h a night.
 *  - Far enough east, delaying the long way round (24 - h) gets there sooner
 *    than advancing; the plan picks whichever direction is faster.
 * Pure functions only: used by the app and testable without Firestore.
 */
import { z } from "zod";
import { epochMs } from "./models.js";

const H = 3_600_000;
const DAY = 24 * H;

// ---- Settings ------------------------------------------------------------------------

export const jetlagAlertKinds = ["sleep", "wake", "light", "dark", "caffeine", "plane"] as const;
export type JetlagAlertKind = (typeof jetlagAlertKinds)[number];

const hhmm = z.string().regex(/^\d{2}:\d{2}$/);

/** trips/{tripId}/jetlag/{uid}: one traveller's sleep habits and alert choices for a trip. */
export const jetlagSettingsSchema = z.object({
  name: z.string().default(""),
  /** Usual bedtime and wake time at home, "HH:mm". */
  bed: hhmm.default("22:30"),
  wake: hhmm.default("06:30"),
  /** Days before the first flight to start shifting (0–3). */
  preDays: z.number().int().min(0).max(3).default(2),
  caffeine: z.boolean().default(true),
  melatonin: z.boolean().default(false),
  alerts: z
    .object({
      sleep: z.boolean().default(true),
      wake: z.boolean().default(true),
      light: z.boolean().default(true),
      dark: z.boolean().default(true),
      caffeine: z.boolean().default(false),
      plane: z.boolean().default(true),
    })
    .default({ sleep: true, wake: true, light: true, dark: true, caffeine: false, plane: true }),
  /** Signature of the alerts last queued for push, so they're only rewritten when the plan changes. */
  syncedSig: z.string().default(""),
  calendarAddedAt: epochMs.nullable().default(null),
  updatedAt: epochMs,
});
export type JetlagSettings = z.infer<typeof jetlagSettingsSchema>;

// ---- Journeys ------------------------------------------------------------------------

export interface JetlagLeg {
  /** e.g. "TK 141" */
  label: string;
  fromCity: string;
  toCity: string;
  depUtc: number;
  arrUtc: number;
  /** Minutes east of UTC at departure and arrival. */
  depOffset: number;
  arrOffset: number;
}

/** Consecutive legs with no stop of 24 h or more: one trip from A to B. */
export interface Journey {
  /** Stable id: the first leg's departure time. */
  key: string;
  legs: JetlagLeg[];
  fromCity: string;
  toCity: string;
  originOffset: number;
  destOffset: number;
  /** Destination minus origin, minutes, in (-720, 720]. */
  diffMin: number;
}

/** Minutes east of UTC implied by a local "YYYY-MM-DDTHH:mm" time and its UTC instant. */
export function offsetOf(local: string, utc: number | null): number | null {
  if (utc === null) return null;
  const asUtc = Date.parse(`${local.slice(0, 16)}:00Z`);
  if (Number.isNaN(asUtc)) return null;
  return Math.round((asUtc - utc) / 60_000 / 15) * 15;
}

/** Legs from trip items. Only flights/trains with known UTC times can be placed in time zones. */
export function legsFromItems(
  items: {
    kind: string;
    carrierCode: string;
    number: string;
    title: string;
    from: { code: string; city: string; name: string } | null;
    to: { code: string; city: string; name: string } | null;
    start: string;
    end: string;
    startUtc: number | null;
    endUtc: number | null;
  }[],
): JetlagLeg[] {
  return items.flatMap((i) => {
    if (i.kind !== "flight" && i.kind !== "train") return [];
    const depOffset = offsetOf(i.start, i.startUtc);
    const arrOffset = offsetOf(i.end, i.endUtc);
    if (depOffset === null || arrOffset === null || i.startUtc === null || i.endUtc === null) return [];
    return [
      {
        label: [i.carrierCode, i.number].filter(Boolean).join(" ") || i.title || "Flight",
        fromCity: i.from?.city || i.from?.name || i.from?.code || "",
        toCity: i.to?.city || i.to?.name || i.to?.code || "",
        depUtc: i.startUtc,
        arrUtc: i.endUtc,
        depOffset,
        arrOffset,
      },
    ];
  });
}

const normDiff = (m: number) => {
  let d = m % 1440;
  if (d > 720) d -= 1440;
  if (d <= -720) d += 1440;
  return d;
};

/** Group legs into journeys and keep those that change the clock by `minHours` or more. */
export function findJourneys(legs: JetlagLeg[], minHours = 3): Journey[] {
  const sorted = [...legs].sort((a, b) => a.depUtc - b.depUtc);
  const groups: JetlagLeg[][] = [];
  for (const leg of sorted) {
    const g = groups[groups.length - 1];
    const prev = g?.[g.length - 1];
    if (g && prev && leg.depUtc - prev.arrUtc < DAY) g.push(leg);
    else groups.push([leg]);
  }
  return groups.flatMap((legs) => {
    const first = legs[0]!;
    const last = legs[legs.length - 1]!;
    const diffMin = normDiff(last.arrOffset - first.depOffset);
    if (Math.abs(diffMin) < minHours * 60) return [];
    return [
      {
        key: String(first.depUtc),
        legs,
        fromCity: first.fromCity,
        toCity: last.toCity,
        originOffset: first.depOffset,
        destOffset: last.arrOffset,
        diffMin,
      },
    ];
  });
}

// ---- Plan ----------------------------------------------------------------------------
//
// One plan for the whole trip. The body clock is tracked night by night from
// home to the last stop, so a stop you haven't finished adjusting to carries
// over into the next one, small hops add up, and advice never overlaps.
// Stays shorter than SHORT_STAY_H keep the time you're already on (Waterhouse
// et al., Lancet 2007; CDC Yellow Book): adjusting and re-adjusting is worse.

/** Stays shorter than this keep the body clock where it is. */
export const SHORT_STAY_H = 72;
/** Only trips with a time change of at least this many hours get a plan. */
export const MIN_PLAN_HOURS = 3;

export type JetlagEventKind = "sleep" | "light" | "dark" | "caffeine" | "melatonin";

export interface JetlagEvent {
  kind: JetlagEventKind;
  start: number;
  /** Same as start for point events (caffeine, melatonin). */
  end: number;
  /** Label of the flight this happens on, if any. */
  onPlane: string | null;
  /** Index into plan.stays: where you are (or are heading, when in the air). */
  stay: number;
  /** Sleep cut short to make a flight. */
  short?: boolean;
  /** First night fully on local time at this stay. */
  adjusted?: boolean;
  /** Sleep kept on the clock you're already on (short stay). */
  hold?: boolean;
}

export interface Stay {
  city: string;
  /** Local UTC offset, minutes. */
  offset: number;
  /** Arrival (null for home at the start) and departure (null for the last stop). */
  arrive: number | null;
  leave: number | null;
  /** home: where you start; adjust: move to local time; hold: too short, stay on your current time. */
  mode: "home" | "adjust" | "hold";
  /** Flights that brought you here. */
  move: Journey | null;
  /** Local clock change from the previous stop, minutes. */
  diffMin: number;
  /** Hours your body clock has to move on arrival (0 for hold), and which way. */
  shiftHours: number;
  direction: "earlier" | "later" | null;
  /** Wake time after the last night that still shifted here; null if never fully adjusted. */
  adjustedAt: number | null;
  /** For hold stays: the city whose time you're keeping, and how far it is from local (minutes). */
  keepCity: string | null;
  keepOffBy: number;
}

export interface JetlagPlan {
  stays: Stay[];
  moves: Journey[];
  events: JetlagEvent[];
  startsAt: number;
  endsAt: number;
}

const hours = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h ?? 0) + (m ?? 0) / 60;
};

/** The stops of a trip, from home through each place the flights take you. */
export function tripStays(
  moves: Journey[],
): Omit<Stay, "shiftHours" | "direction" | "adjustedAt" | "keepCity" | "keepOffBy">[] {
  const first = moves[0];
  if (!first) return [];
  const stays: Omit<Stay, "shiftHours" | "direction" | "adjustedAt" | "keepCity" | "keepOffBy">[] = [
    {
      city: first.fromCity,
      offset: first.originOffset,
      arrive: null,
      leave: first.legs[0]!.depUtc,
      mode: "home",
      move: null,
      diffMin: 0,
    },
  ];
  moves.forEach((m, i) => {
    const arrive = m.legs[m.legs.length - 1]!.arrUtc;
    const next = moves[i + 1];
    const leave = next ? next.legs[0]!.depUtc : null;
    stays.push({
      city: m.toCity,
      offset: m.destOffset,
      arrive,
      leave,
      mode: leave === null || leave - arrive >= SHORT_STAY_H * H ? "adjust" : "hold",
      move: m,
      diffMin: m.diffMin,
    });
  });
  return stays;
}

/** Offset (minutes) of where you physically are: until you land you're on the departure clock. */
export function displayOffset(plan: Pick<JetlagPlan, "stays">, t: number): number {
  for (let i = plan.stays.length - 1; i >= 1; i--) {
    const s = plan.stays[i]!;
    if (s.arrive !== null && t >= s.arrive) return s.offset;
  }
  return plan.stays[0]?.offset ?? 0;
}

/** Which stay a moment belongs to: where you are, or where you're flying to. */
export function stayAt(plan: Pick<JetlagPlan, "stays">, t: number): number {
  for (let i = 0; i < plan.stays.length; i++) {
    const s = plan.stays[i]!;
    if (s.leave === null || t < s.leave) return i;
  }
  return plan.stays.length - 1;
}

/** Hours from -12 (exclusive) to 12. */
const norm = (h: number) => {
  let d = h % 24;
  if (d > 12) d -= 24;
  if (d <= -12) d += 24;
  return d;
};

/**
 * Signed change to reach `target` from `x` (hours, + later). Advancing runs ~1 h/day and delaying
 * ~1.5 h/day, so this picks whichever direction gets there sooner: earlier for up to ~9.5 h east,
 * the long way round beyond that. (Eastman & Burgess suggest delaying from 8 h east, mainly because
 * badly timed light can push the clock the wrong way; the plan's light/dark windows guard against that.)
 */
const chooseChange = (target: number, x: number) => {
  const d = norm(target - x);
  if (d >= 0) return d;
  const advanceDays = -d / 1;
  const delayDays = (24 + d) / 1.5;
  return advanceDays <= delayDays ? d : 24 + d;
};

/** Build a traveller's plan for a whole trip. Returns null when no stop changes the clock enough to need one. */
export function buildTripPlan(
  moves: Journey[],
  s: Pick<JetlagSettings, "bed" | "wake" | "preDays" | "caffeine" | "melatonin">,
): JetlagPlan | null {
  const base = tripStays(moves);
  if (base.length < 2) return null;
  const home = base[0]!;
  const firstDep = home.leave!;
  const lastArrive = base[base.length - 1]!.arrive!;

  const bedH = hours(s.bed);
  const wakeH = hours(s.wake);
  const sleepLen = ((wakeH - bedH + 24) % 24 || 8) * H;
  const bedFromMidnight = bedH < 12 ? bedH + 24 : bedH; // a 00:30 bedtime belongs to the evening before
  const off = home.offset * 60_000;
  const day0Midnight = Math.floor((firstDep + off) / DAY) * DAY - off; // home midnight on the first departure day

  // Body clock: hours later than home (+) or earlier (-). Local time at offset O is reached at (home - O) / 60.
  const localX = (offset: number) => (home.offset - offset) / 60;
  const stays: Stay[] = base.map((b) => ({
    ...b,
    shiftHours: 0,
    direction: null,
    adjustedAt: null,
    keepCity: null,
    keepOffBy: 0,
  }));
  const plan: JetlagPlan = { stays, moves, events: [], startsAt: firstDep, endsAt: lastArrive };
  const legs = moves.flatMap((m) => m.legs);
  const planeAt = (a: number, b: number) =>
    legs.find((l) => l.depUtc < b && l.arrUtc > a && Math.min(b, l.arrUtc) - Math.max(a, l.depUtc) >= 30 * 60_000)
      ?.label ?? null;

  // The stay the body clock is heading for next (skipping short stays).
  const nextAdjusting = (i: number) => {
    for (let j = i + 1; j < stays.length; j++) if (stays[j]!.mode !== "hold") return j;
    return stays.length - 1;
  };
  // Per target stay: the signed change chosen when we set off toward it, and where we started.
  // Committing keeps a long-way-round delay from flipping to an advance half way.
  const commits = new Map<number, { total: number; from: number }>();
  const sleeps: { start: number; end: number }[] = [];
  const announced = new Set<number>();
  let x = 0;
  let lastAdjustedCity = home.city;
  const last = stays.length - 1;
  const endBy = lastArrive + 30 * DAY;

  for (let k = -s.preDays; ; k++) {
    const nominal = day0Midnight + (k * 24 + bedFromMidnight + x) * H;
    if (nominal > endBy) break;
    const i = stayAt(plan, nominal);
    const stay = stays[i]!;
    const leaveIn = stay.leave === null ? Infinity : stay.leave - nominal;
    const atOwn = stay.mode === "hold" || Math.abs(norm(localX(stay.offset) - x)) < 0.01;

    // Tonight's goal: settle into this stay, or (last nights before flying on) start toward the next one.
    let goal: number | null = null;
    let pre = false;
    const next = i < last ? nextAdjusting(i) : null;
    // Last nights before flying on: shift toward the next stop you'll adjust to, once settled here
    // (or straight away from a short stay). Once started, keep going; never drift back.
    if (next !== null && leaveIn < s.preDays * DAY && (atOwn || commits.has(next))) {
      goal = next;
      pre = true;
    } else if (!atOwn && i > 0) goal = i;

    const before = x;
    let change = 0;
    if (goal !== null) {
      let c = commits.get(goal);
      if (!c) {
        c = { total: chooseChange(localX(stays[goal]!.offset), x), from: x };
        commits.set(goal, c);
      }
      const remaining = c.total - (x - c.from);
      // Before flying sleep moves at most 1 h a night; after landing ~1 h/day earlier or ~1.5 h/day later.
      const pace = pre || remaining < 0 ? 1 : 1.5;
      change = Math.abs(remaining) < 0.01 ? 0 : Math.sign(remaining) * Math.min(Math.abs(remaining), pace);
      x += change;
    }

    if (stay.mode === "hold" && stay.keepCity === null) {
      // A short stay keeps the clock you arrived on.
      const bodyOffset = home.offset - before * 60;
      stay.keepCity =
        stays.find((st) => Math.abs(norm((st.offset - bodyOffset) / 60)) < 0.01)?.city ?? lastAdjustedCity;
      stay.keepOffBy = Math.round(norm((bodyOffset - stay.offset) / 60) * 60);
    }

    let start = day0Midnight + (k * 24 + bedFromMidnight + x) * H;
    let end = start + sleepLen;
    let short = false;
    for (const m of moves) {
      const dep = m.legs[0]!.depUtc;
      const arr = m.legs[m.legs.length - 1]!.arrUtc;
      const ready = dep - 2.5 * H; // leave for the airport
      const settled = arr + H; // through arrivals and to bed
      if (start < ready && end > ready) {
        if (ready - start >= 2 * H) {
          end = ready;
          short = true;
        } else {
          // Too little night before leaving: sleep on the plane instead (a red-eye).
          start = Math.min(dep + 0.5 * H, end - H);
        }
      }
      // Landing in the night: sleep once settled if enough night is left; otherwise it's sleep on the plane.
      if (start >= ready && start < settled && end - settled >= 4 * H) start = settled;
    }

    // Nights around flights that change the clock (a same-zone hop needs no special night).
    const travelling =
      short ||
      moves.some(
        (m) =>
          Math.abs(m.diffMin) >= 60 &&
          m.legs[0]!.depUtc < end + 6 * H &&
          m.legs[m.legs.length - 1]!.arrUtc > start - 6 * H,
      );
    const holding = stay.mode === "hold" && Math.abs(stay.keepOffBy) >= 60;
    const settledHere = stay.mode !== "hold" && i > 0 && atOwn && !announced.has(i);
    const hadShift = Math.abs(commits.get(i)?.total ?? 0) >= 0.01;
    if (settledHere) {
      announced.add(i);
      lastAdjustedCity = stay.city;
      const prev = sleeps[sleeps.length - 1];
      stay.adjustedAt = hadShift && prev ? prev.end : (stay.arrive ?? start);
    }
    const adjustedNight = settledHere && hadShift;
    if (change !== 0 || travelling || holding || adjustedNight) {
      sleeps.push({ start, end });
      plan.events.push({
        kind: "sleep",
        start,
        end,
        onPlane: planeAt(start, end),
        stay: stayAt(plan, start),
        ...(short ? { short } : {}),
        ...(adjustedNight ? { adjusted: true } : {}),
        ...(holding && change === 0 ? { hold: true } : {}),
      });
    }
    if (change !== 0) {
      // Light: before the body clock's low point (~3 h before waking) delays it, after advances it.
      const tmin = start + sleepLen - 3 * H;
      if (change > 0) {
        plan.events.push({ kind: "light", start: start - 3 * H, end: start, onPlane: null, stay: i });
        plan.events.push({
          kind: "dark",
          start: end,
          end: Math.max(end + 2 * H, tmin + 4 * H),
          onPlane: null,
          stay: i,
        });
      } else {
        plan.events.push({ kind: "dark", start: start - 2.5 * H, end: start, onPlane: null, stay: i });
        plan.events.push({ kind: "light", start: end, end: end + 3 * H, onPlane: null, stay: i });
      }
      if (s.caffeine)
        plan.events.push({ kind: "caffeine", start: start - 6 * H, end: start - 6 * H, onPlane: null, stay: i });
      if (s.melatonin && change < 0)
        plan.events.push({ kind: "melatonin", start: start - 4.5 * H, end: start - 4.5 * H, onPlane: null, stay: i });
    }
    if (i === last && atOwn && change === 0 && nominal > lastArrive) break;
  }

  // Each stop's job: how far the clock had to move to get there (including nights shifted beforehand).
  stays.forEach((st, i) => {
    const c = commits.get(i);
    if (i === 0 || st.mode === "hold" || !c || Math.abs(c.total) < 0.01) return;
    st.shiftHours = Math.abs(c.total);
    st.direction = c.total < 0 ? "earlier" : "later";
  });

  // Light windows never overlap sleep; trim them, drop slivers, and file each under where it happens.
  const trimmed = plan.events.flatMap((e) => {
    if (e.kind !== "light" && e.kind !== "dark")
      return [{ ...e, stay: e.kind === "sleep" ? e.stay : stayAt(plan, e.start) }];
    let { start, end } = e;
    for (const sl of sleeps) {
      if (sl.start <= start && sl.end > start) start = sl.end;
      if (sl.start < end && sl.end >= end) end = sl.start;
    }
    if (end - start < 30 * 60_000) return [];
    return [{ ...e, start, end, onPlane: planeAt(start, end), stay: stayAt(plan, start) }];
  });
  trimmed.sort((a, b) => a.start - b.start || (a.kind === "sleep" ? 1 : -1));
  plan.events = trimmed;
  plan.startsAt = trimmed[0]?.start ?? firstDep;
  plan.endsAt = trimmed[trimmed.length - 1]?.end ?? lastArrive;

  const needed = stays.some(
    (st) => st.shiftHours >= MIN_PLAN_HOURS || (st.mode === "hold" && Math.abs(st.keepOffBy) >= MIN_PLAN_HOURS * 60),
  );
  return needed ? plan : null;
}

// ---- Text and alerts -------------------------------------------------------------------

/** "07:30" in the given offset. */
export function clock(t: number, offsetMin: number): string {
  const d = new Date(t + offsetMin * 60_000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** "Tue 16 Dec" in the given offset. */
export function dayLabel(t: number, offsetMin: number): string {
  const d = new Date(t + offsetMin * 60_000);
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

/** "YYYY-MM-DD" in the given offset. */
export function dayKey(t: number, offsetMin: number): string {
  return new Date(t + offsetMin * 60_000).toISOString().slice(0, 10);
}

export interface JetlagAlert {
  key: string;
  kind: JetlagAlertKind;
  at: number;
  title: string;
  body: string;
}

/** The plan's alerts, filtered by the traveller's choices. */
export function planAlerts(plan: JetlagPlan, enabled: Record<JetlagAlertKind, boolean>): JetlagAlert[] {
  const t = (ms: number) => clock(ms, displayOffset(plan, ms));
  // An end time after landing reads in destination time; say so when the alert fires before landing.
  const until = (start: number, end: number) => {
    const landed = plan.stays.find((st) => st.arrive !== null && start < st.arrive && end > st.arrive);
    return landed ? `${t(end)} ${landed.city} time` : t(end);
  };
  const out: JetlagAlert[] = [];
  const add = (kind: JetlagAlertKind, at: number, title: string, body: string, onPlane: string | null) => {
    if (!enabled[kind] || (onPlane && !enabled.plane)) return;
    out.push({ key: `${kind}-${at}`, kind, at, title, body });
  };
  const sleeps = plan.events.filter((e) => e.kind === "sleep");
  for (const e of plan.events) {
    if (e.kind === "sleep") {
      const here = plan.stays[e.stay];
      if (!e.onPlane)
        add(
          "sleep",
          e.start - 30 * 60_000,
          "Bed in 30 minutes",
          `Sleep ${t(e.start)}–${t(e.end)}. Dim the lights now.`,
          null,
        );
      add(
        "sleep",
        e.start,
        "Time to sleep",
        e.onPlane
          ? `On ${e.onPlane}: eye mask on, sleep until ${until(e.start, e.end)}.`
          : e.hold && here?.keepCity
            ? `Staying on ${here.keepCity} time: lights out until ${until(e.start, e.end)}.`
            : `Lights out until ${until(e.start, e.end)}. Keep the room dark.`,
        e.onPlane,
      );
      const next = plan.events.find(
        (n) => n.start >= e.end && (n.kind === "light" || n.kind === "dark") && n.start - e.end < 15 * 60_000,
      );
      add(
        "wake",
        e.end,
        "Time to wake up",
        e.adjusted
          ? `You should be on ${here?.city ?? "local"} time now. Daylight whenever you like.`
          : next?.kind === "dark"
            ? `Keep lights dim until ${t(next.end)}; sunglasses outside.`
            : next?.kind === "light"
              ? `Get bright light until ${t(next.end)}.`
              : "Up you get.",
        e.onPlane,
      );
    } else if (e.kind === "light") {
      add(
        "light",
        e.start,
        "Get bright light",
        e.onPlane
          ? `On ${e.onPlane}: shade up, reading light on until ${until(e.start, e.end)}.`
          : `Until ${until(e.start, e.end)}. Outdoors is best.`,
        e.onPlane,
      );
    } else if (e.kind === "dark") {
      add(
        "dark",
        e.start,
        "Avoid bright light",
        e.onPlane
          ? `On ${e.onPlane}: shade down, eye mask until ${until(e.start, e.end)}.`
          : `Until ${until(e.start, e.end)}. Dim lights; sunglasses outside.`,
        e.onPlane,
      );
    } else if (e.kind === "caffeine") {
      const sleep = sleeps.find((sl) => sl.start > e.start);
      add(
        "caffeine",
        e.start,
        "Last coffee",
        `No caffeine after now, so you can sleep at ${sleep ? t(sleep.start) : "bedtime"}.`,
        e.onPlane,
      );
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Short, stable signature of a list of alerts. */
export function alertsSignature(alerts: JetlagAlert[]): string {
  let h = 5381;
  for (const ch of alerts.map((a) => `${a.key}|${a.title}|${a.body}`).join("\n"))
    h = ((h << 5) + h + ch.charCodeAt(0)) | 0;
  return `${alerts.length}:${(h >>> 0).toString(36)}`;
}

// ---- Calendar file -----------------------------------------------------------------------

const icsDate = (t: number) =>
  new Date(t)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** UTF-8 byte length of one character. */
const utf8Len = (ch: string) => {
  const c = ch.codePointAt(0) ?? 0;
  return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
};

/** Fold to 75-octet lines as RFC 5545 requires. */
function fold(line: string): string {
  if ([...line].reduce((n, ch) => n + utf8Len(ch), 0) <= 75) return line;
  const parts: string[] = [];
  let cur = "";
  let len = 0;
  for (const ch of line) {
    const n = utf8Len(ch);
    if (len + n > (parts.length ? 74 : 75)) {
      parts.push(cur);
      cur = "";
      len = 0;
    }
    cur += ch;
    len += n;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

/**
 * An iCalendar file with one short event per alert, each with an alarm at its
 * start. Once imported, the phone's calendar rings them with no signal.
 */
export function buildIcs(alerts: JetlagAlert[], calendarName: string, now = Date.now()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Toolbox//Jet lag plan//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsText(calendarName)}`,
  ];
  for (const a of alerts) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${a.key}@toolbox-jetlag`,
      `DTSTAMP:${icsDate(now)}`,
      `DTSTART:${icsDate(a.at)}`,
      `DTEND:${icsDate(a.at + 10 * 60_000)}`,
      `SUMMARY:${icsText(a.title)}`,
      `DESCRIPTION:${icsText(a.body)}`,
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${icsText(a.title)}`,
      "TRIGGER:PT0M",
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
