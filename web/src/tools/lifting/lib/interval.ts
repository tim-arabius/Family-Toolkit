/**
 * Repeating interval timer: `rounds` rounds of `intervalSec` each, back to
 * back. Time is an absolute start time (not a ticking counter), so it stays
 * right when the app is backgrounded or the screen sleeps.
 */
export interface IntervalRun {
  intervalSec: number;
  rounds: number;
  /** Epoch ms the (virtual) first round started; null until started. */
  startedAt: number | null;
  /** Elapsed seconds frozen while paused. */
  pausedAt: number | null;
}

export type RunStatus = "ready" | "running" | "paused" | "done";

export function newRun(intervalSec: number, rounds: number): IntervalRun {
  return { intervalSec, rounds, startedAt: null, pausedAt: null };
}

export function elapsed(r: IntervalRun, now: number): number {
  if (r.pausedAt !== null) return r.pausedAt;
  if (r.startedAt === null) return 0;
  return Math.max(0, (now - r.startedAt) / 1000);
}

export function total(r: IntervalRun): number {
  return r.intervalSec * r.rounds;
}

export function runStatus(r: IntervalRun, now: number): RunStatus {
  if (r.startedAt === null && r.pausedAt === null) return "ready";
  if (elapsed(r, now) >= total(r)) return "done";
  return r.pausedAt !== null ? "paused" : "running";
}

/** 0-based round in progress (clamped to the last round). */
export function roundIndex(r: IntervalRun, now: number): number {
  return Math.min(r.rounds - 1, Math.floor(elapsed(r, now) / r.intervalSec));
}

export function secondsLeftInRound(r: IntervalRun, now: number): number {
  if (runStatus(r, now) === "done") return 0;
  const e = elapsed(r, now);
  return r.intervalSec - (e - roundIndex(r, now) * r.intervalSec);
}

export function start(r: IntervalRun, now: number): IntervalRun {
  return { ...r, startedAt: now, pausedAt: null };
}

export function pause(r: IntervalRun, now: number): IntervalRun {
  return runStatus(r, now) === "running" ? { ...r, pausedAt: elapsed(r, now) } : r;
}

export function resume(r: IntervalRun, now: number): IntervalRun {
  return r.pausedAt !== null ? { ...r, startedAt: now - r.pausedAt * 1000, pausedAt: null } : r;
}

/** Jump to the start of round `index` (0-based), keeping paused/running state. */
export function jumpTo(r: IntervalRun, index: number, now: number): IntervalRun {
  const i = Math.max(0, Math.min(r.rounds - 1, index));
  const e = i * r.intervalSec;
  return r.pausedAt !== null || r.startedAt === null
    ? { ...r, startedAt: r.startedAt ?? now, pausedAt: e }
    : { ...r, startedAt: now - e * 1000 };
}

/** Epoch ms of every future round start (and the finish), for scheduling alerts. */
export function upcomingBoundaries(r: IntervalRun, now: number): { at: number; round: number }[] {
  if (runStatus(r, now) !== "running" || r.startedAt === null) return [];
  const out: { at: number; round: number }[] = [];
  for (let i = roundIndex(r, now) + 1; i <= r.rounds; i++)
    out.push({ at: r.startedAt + i * r.intervalSec * 1000, round: i });
  return out;
}

/** "1:30", rounding up so 0:00 only shows when the round is over. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds - 1e-9));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
