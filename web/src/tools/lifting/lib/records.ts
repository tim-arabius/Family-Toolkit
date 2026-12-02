import { estimate1RM, type Formula } from "./oneRepMax";

/** The minimal shape of a logged lift that record-keeping needs. Weights in kg. */
export interface LiftSet {
  id: string;
  movementId: string;
  performedAt: number;
  sets: number;
  reps: number;
  weightKg: number;
  /** How hard the (last) set was, 1–10; 10 = nothing left. Null = not rated. */
  rpe?: number | null;
  /** Percent of 1RM the set was prescribed at, if any. */
  percent?: number | null;
}

/**
 * How to turn a set into an estimated 1RM. Formulas assume the set went to failure, but working
 * sets usually stop short, so reps left in the tank ("reps in reserve", RIR = 10 − RPE) are added
 * to the reps done: 5 reps with 2 left counts like a 7-rep max.
 */
export interface EstimateOptions {
  formula: Formula;
  /** Reps left to assume for sets that weren't rated (0 = treat every set as a max set). */
  assumedRir: number;
  /** Sets prescribed as a % of 1RM say little about the max unless rated; skip them when unrated. */
  percentNeedsRating: boolean;
}

/** Old behaviour: every set counts as a max set. */
export const maxSetOptions = (formula: Formula = "epley"): EstimateOptions => ({
  formula,
  assumedRir: 0,
  percentNeedsRating: false,
});
const opts = (o: Formula | EstimateOptions): EstimateOptions => (typeof o === "string" ? maxSetOptions(o) : o);

/** rated: the lifter said how hard it was; assumed: not rated, default reps left; easy: rated 4+ left. */
export type EstimateKind = "rated" | "assumed" | "easy";

/** Reps left for an effort rating (RPE): 10 → 0, 8 → 2, 6 → 4; at most 5. */
export const repsLeft = (rpe: number) => Math.max(0, Math.min(5, 10 - rpe));

/** Estimated 1RM for a set, or null when it shouldn't count (an unrated % set, if so set). */
export function setEstimate(
  s: Pick<LiftSet, "weightKg" | "reps" | "rpe" | "percent">,
  o: Formula | EstimateOptions,
): { kg: number; kind: EstimateKind; repsLeft: number } | null {
  const { formula, assumedRir, percentNeedsRating } = opts(o);
  if (!(s.weightKg > 0) || !(s.reps >= 1)) return null;
  const rated = s.rpe !== null && s.rpe !== undefined;
  if (!rated && percentNeedsRating && s.percent !== null && s.percent !== undefined) return null;
  const left = rated ? repsLeft(s.rpe!) : assumedRir;
  return {
    kg: estimate1RM(s.weightKg, s.reps + left, formula),
    kind: rated ? (left >= 4 ? "easy" : "rated") : "assumed",
    repsLeft: left,
  };
}

export interface RecordRef {
  weightKg: number;
  reps: number;
  entryId: string;
  performedAt: number;
}

export interface MovementRecords {
  movementId: string;
  /** Heaviest weight ever lifted, at any rep count. */
  heaviest: RecordRef;
  /** Best estimated 1RM, and the set it came from. */
  bestE1rm: RecordRef & { e1rmKg: number };
  /** Heaviest weight for each rep count that has been logged (1RM, 3RM, 5RM…). */
  repMaxes: Map<number, RecordRef>;
}

const EPS = 1e-6;

/** Records per movement. Earlier sets win ties, so a PR is dated when first hit. */
export function computeRecords(
  entries: readonly LiftSet[],
  formula: Formula | EstimateOptions = "epley",
): Map<string, MovementRecords> {
  const sorted = [...entries].sort((a, b) => a.performedAt - b.performedAt);
  const out = new Map<string, MovementRecords>();
  for (const e of sorted) {
    if (!(e.weightKg > 0) || !(e.reps >= 1)) continue;
    const ref: RecordRef = { weightKg: e.weightKg, reps: e.reps, entryId: e.id, performedAt: e.performedAt };
    // An unrated % set doesn't count towards the estimate, but it's still a real lift for the other records.
    const e1rmKg = setEstimate(e, formula)?.kg ?? 0;
    const rec = out.get(e.movementId);
    if (!rec) {
      out.set(e.movementId, {
        movementId: e.movementId,
        heaviest: ref,
        bestE1rm: { ...ref, e1rmKg },
        repMaxes: new Map([[e.reps, ref]]),
      });
      continue;
    }
    if (e.weightKg > rec.heaviest.weightKg + EPS) rec.heaviest = ref;
    if (e1rmKg > rec.bestE1rm.e1rmKg + EPS) rec.bestE1rm = { ...ref, e1rmKg };
    const rm = rec.repMaxes.get(e.reps);
    if (!rm || e.weightKg > rm.weightKg + EPS) rec.repMaxes.set(e.reps, ref);
  }
  return out;
}

export type PrKind = "heaviest" | "e1rm" | "repMax";

/**
 * Which records a new set would break, compared with everything logged before
 * it for the same movement. A first-ever log of a movement isn't called a PR.
 */
export function detectPrs(
  candidate: Omit<LiftSet, "id">,
  previous: readonly LiftSet[],
  formula: Formula | EstimateOptions = "epley",
): PrKind[] {
  const before = previous.filter(
    (e) => e.movementId === candidate.movementId && e.performedAt <= candidate.performedAt,
  );
  if (before.length === 0 || !(candidate.weightKg > 0)) return [];
  const rec = computeRecords(before, formula).get(candidate.movementId);
  if (!rec) return [];
  const kinds: PrKind[] = [];
  if (candidate.weightKg > rec.heaviest.weightKg + EPS) kinds.push("heaviest");
  const est = setEstimate(candidate, formula);
  if (est && est.kg > rec.bestE1rm.e1rmKg + EPS) kinds.push("e1rm");
  const rm = rec.repMaxes.get(candidate.reps);
  if (rm && candidate.weightKg > rm.weightKg + EPS) kinds.push("repMax");
  return kinds;
}

/** IDs of entries that set a heaviest-weight PR at the time they were logged. */
export function prEntryIds(entries: readonly LiftSet[]): Set<string> {
  const ids = new Set<string>();
  const best = new Map<string, number>();
  for (const e of [...entries].sort((a, b) => a.performedAt - b.performedAt)) {
    const prev = best.get(e.movementId);
    if (prev === undefined || e.weightKg > prev + EPS) {
      if (prev !== undefined) ids.add(e.id);
      best.set(e.movementId, e.weightKg);
    }
  }
  return ids;
}

export interface SeriesPoint {
  day: number;
  /** Best estimate that day, and how it was arrived at. */
  e1rmKg: number;
  kind: EstimateKind;
  repsLeft: number;
  /** Trend: the best estimate in the TREND_DAYS up to this day, so a light day can't drag it down. */
  trendKg: number;
  entry: LiftSet;
}

export const TREND_DAYS = 28;

/** Best e1RM per calendar day for one movement, oldest first, with the 4-week-best trend (for the chart). */
export function e1rmSeries(
  entries: readonly LiftSet[],
  movementId: string,
  formula: Formula | EstimateOptions = "epley",
): SeriesPoint[] {
  const byDay = new Map<number, Omit<SeriesPoint, "trendKg">>();
  for (const e of entries) {
    if (e.movementId !== movementId) continue;
    const est = setEstimate(e, formula);
    if (!est) continue;
    const d = new Date(e.performedAt);
    const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const cur = byDay.get(day);
    if (!cur || est.kg > cur.e1rmKg)
      byDay.set(day, { day, e1rmKg: est.kg, kind: est.kind, repsLeft: est.repsLeft, entry: e });
  }
  const days = [...byDay.values()].sort((a, b) => a.day - b.day);
  return days.map((p) => ({
    ...p,
    trendKg: days
      .filter((q) => q.day <= p.day && q.day > p.day - TREND_DAYS * 86_400_000)
      .reduce((m, q) => Math.max(m, q.e1rmKg), 0),
  }));
}

/** A logged entry: either one sets × reps × weight, or a list of individual sets. */
export interface LoggedEntry extends LiftSet {
  setDetails?: readonly { reps: number; weightKg: number; percent?: number | null }[];
}

/** Flatten entries into one LiftSet per distinct set, so per-set logs count towards records. */
export function expandEntries(entries: readonly LoggedEntry[]): LiftSet[] {
  return entries.flatMap((e): LiftSet[] =>
    e.setDetails && e.setDetails.length > 0
      ? e.setDetails.map((d) => ({
          id: e.id,
          movementId: e.movementId,
          performedAt: e.performedAt,
          sets: 1,
          reps: d.reps,
          weightKg: d.weightKg,
          // The effort rating is for the last (hardest) set; earlier sets had at least as much left.
          rpe: e.rpe ?? null,
          percent: d.percent ?? null,
        }))
      : [e],
  );
}
