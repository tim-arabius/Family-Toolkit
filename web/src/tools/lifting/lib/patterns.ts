/**
 * Standard set patterns, the same for every lift. Each pattern turns a few
 * editable numbers into a list of sets as % of 1RM; weights are worked out
 * from your 1RM and rounded to what you can load elsewhere.
 *
 * Sources for the defaults: Wendler 5/3/1 (65/75/85, 70/80/90, 75/85/95,
 * deload 40/50/60, of a 90% training max); wave loading (3-2-1 at rising %,
 * repeated heavier); EMOM-style strength work for the interval timer; and
 * powerlifting attempt selection for "Go for a PR" (warm-ups, opener ~88–93%,
 * second ~93–98%, PR attempt ~101–103%, longer rest between heavy singles).
 */
export type PatternId = "straight" | "ramp" | "pyramid" | "reverse" | "backoff" | "wave" | "w531" | "pr";

export interface SetPlan {
  reps: number;
  /** % of 1RM. */
  percent: number;
}

type FieldKind = "int" | "percent" | "list" | "percentList";

export interface PatternField {
  key: string;
  label: string;
  kind: FieldKind;
  min?: number;
  max?: number;
}

export type PatternParams = Record<string, number | number[]>;

export interface PatternDef {
  id: PatternId;
  name: string;
  blurb: string;
  fields: PatternField[];
  defaults: PatternParams;
  generate: (p: PatternParams) => SetPlan[];
  /** Interval (seconds) to suggest when this pattern is picked, if it differs from your default. */
  suggestedInterval?: number;
}

const num = (p: PatternParams, k: string, fallback = 0): number => {
  const v = p[k];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
};
const list = (p: PatternParams, k: string): number[] => {
  const v = p[k];
  return Array.isArray(v) ? v.filter((x) => Number.isFinite(x) && x > 0) : [];
};
const clampInt = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Wendler 5/3/1 weeks: [reps, % of training max]. */
export const FIVE_THREE_ONE: Record<number, [number, number][]> = {
  1: [
    [5, 65],
    [5, 75],
    [5, 85],
  ],
  2: [
    [3, 70],
    [3, 80],
    [3, 90],
  ],
  3: [
    [5, 75],
    [3, 85],
    [1, 95],
  ],
  4: [
    [5, 40],
    [5, 50],
    [5, 60],
  ],
};

export const patterns: readonly PatternDef[] = [
  {
    id: "straight",
    name: "Sets across",
    blurb: "Same weight every set",
    fields: [
      { key: "sets", label: "Sets", kind: "int", min: 1, max: 20 },
      { key: "reps", label: "Reps", kind: "int", min: 1, max: 30 },
      { key: "percent", label: "%", kind: "percent" },
    ],
    defaults: { sets: 5, reps: 5, percent: 75 },
    generate: (p) =>
      Array.from({ length: clampInt(num(p, "sets", 5), 1, 20) }, () => ({
        reps: clampInt(num(p, "reps", 5), 1, 30),
        percent: num(p, "percent", 75),
      })),
  },
  {
    id: "ramp",
    name: "Build to heavy",
    blurb: "Climb to a target max",
    fields: [
      { key: "sets", label: "Sets", kind: "int", min: 2, max: 20 },
      { key: "reps", label: "Reps", kind: "int", min: 1, max: 30 },
      { key: "start", label: "Start %", kind: "percent" },
      { key: "target", label: "Target %", kind: "percent" },
    ],
    defaults: { sets: 6, reps: 1, start: 70, target: 95 },
    generate: (p) => {
      const n = clampInt(num(p, "sets", 6), 2, 20);
      const a = num(p, "start", 70);
      const b = num(p, "target", 95);
      return Array.from({ length: n }, (_, i) => ({
        reps: clampInt(num(p, "reps", 1), 1, 30),
        percent: r1(a + ((b - a) * i) / (n - 1)),
      }));
    },
  },
  {
    id: "pyramid",
    name: "Pyramid",
    blurb: "Weight up, reps down",
    fields: [
      { key: "reps", label: "Reps per set", kind: "list" },
      { key: "start", label: "Start %", kind: "percent" },
      { key: "end", label: "End %", kind: "percent" },
    ],
    defaults: { reps: [10, 8, 6, 4], start: 60, end: 85 },
    generate: (p) => {
      const reps = list(p, "reps");
      const a = num(p, "start", 60);
      const b = num(p, "end", 85);
      return reps.map((r, i) => ({
        reps: Math.round(r),
        percent: r1(reps.length === 1 ? b : a + ((b - a) * i) / (reps.length - 1)),
      }));
    },
  },
  {
    id: "reverse",
    name: "Reverse pyramid",
    blurb: "Heaviest first, then drop",
    fields: [
      { key: "sets", label: "Sets", kind: "int", min: 1, max: 10 },
      { key: "reps", label: "First reps", kind: "int", min: 1, max: 30 },
      { key: "percent", label: "Top %", kind: "percent" },
      { key: "drop", label: "Drop % / set", kind: "percent" },
      { key: "addReps", label: "+ reps / set", kind: "int", min: 0, max: 10 },
    ],
    defaults: { sets: 3, reps: 4, percent: 85, drop: 10, addReps: 2 },
    generate: (p) =>
      Array.from({ length: clampInt(num(p, "sets", 3), 1, 10) }, (_, i) => ({
        reps: clampInt(num(p, "reps", 4) + i * num(p, "addReps", 2), 1, 50),
        percent: r1(Math.max(5, num(p, "percent", 85) - i * num(p, "drop", 10))),
      })),
  },
  {
    id: "backoff",
    name: "Top set + back-offs",
    blurb: "One heavy, then volume",
    fields: [
      { key: "topReps", label: "Top reps", kind: "int", min: 1, max: 30 },
      { key: "topPercent", label: "Top %", kind: "percent" },
      { key: "sets", label: "Back-off sets", kind: "int", min: 0, max: 10 },
      { key: "reps", label: "Back-off reps", kind: "int", min: 1, max: 30 },
      { key: "percent", label: "Back-off %", kind: "percent" },
    ],
    defaults: { topReps: 3, topPercent: 90, sets: 3, reps: 5, percent: 75 },
    generate: (p) => [
      { reps: clampInt(num(p, "topReps", 3), 1, 30), percent: num(p, "topPercent", 90) },
      ...Array.from({ length: clampInt(num(p, "sets", 3), 0, 10) }, () => ({
        reps: clampInt(num(p, "reps", 5), 1, 30),
        percent: num(p, "percent", 75),
      })),
    ],
  },
  {
    id: "wave",
    name: "Wave 3-2-1",
    blurb: "Waves of rising %, repeated heavier",
    fields: [
      { key: "reps", label: "Reps in a wave", kind: "list" },
      { key: "percents", label: "% in a wave", kind: "percentList" },
      { key: "waves", label: "Waves", kind: "int", min: 1, max: 5 },
      { key: "step", label: "+ % per wave", kind: "percent" },
    ],
    defaults: { reps: [3, 2, 1], percents: [80, 85, 90], waves: 2, step: 2.5 },
    generate: (p) => {
      const reps = list(p, "reps");
      const pcts = list(p, "percents");
      const n = Math.min(reps.length, pcts.length);
      const out: SetPlan[] = [];
      for (let w = 0; w < clampInt(num(p, "waves", 2), 1, 5); w++) {
        for (let i = 0; i < n; i++) {
          out.push({ reps: Math.round(reps[i] ?? 1), percent: r1((pcts[i] ?? 0) + w * num(p, "step", 2.5)) });
        }
      }
      return out;
    },
  },
  {
    id: "w531",
    name: "5/3/1",
    blurb: "Wendler, of a 90% training max",
    fields: [
      { key: "week", label: "Week (1–4)", kind: "int", min: 1, max: 4 },
      { key: "tm", label: "Training max %", kind: "percent" },
    ],
    defaults: { week: 1, tm: 90 },
    generate: (p) => {
      const week = clampInt(num(p, "week", 1), 1, 4);
      const tm = num(p, "tm", 90) / 100;
      return (FIVE_THREE_ONE[week] ?? []).map(([reps, pct]) => ({ reps, percent: r1(pct * tm) }));
    },
  },
  {
    id: "pr",
    name: "Go for a PR",
    blurb: "Warm-ups, opener, second, new max",
    fields: [
      { key: "opener", label: "Opener %", kind: "percent" },
      { key: "second", label: "Second %", kind: "percent" },
      { key: "target", label: "PR attempt %", kind: "percent" },
    ],
    defaults: { opener: 91, second: 96, target: 102 },
    suggestedInterval: 180,
    generate: (p) => [
      // Warm-ups: fewer reps as the weight climbs, so you arrive fresh
      { reps: 5, percent: 40 },
      { reps: 3, percent: 60 },
      { reps: 2, percent: 75 },
      { reps: 1, percent: 85 },
      // Attempts (meet style): a sure opener, a confirming second, then the new max
      { reps: 1, percent: num(p, "opener", 91) },
      { reps: 1, percent: num(p, "second", 96) },
      { reps: 1, percent: num(p, "target", 102) },
    ],
  },
];

export function findPattern(id: string | null | undefined): PatternDef | undefined {
  return patterns.find((p) => p.id === id);
}

/** "3/2/1" -> [3, 2, 1]; ignores junk. */
export function parseList(text: string): number[] {
  return text
    .split(/[\s,/]+/)
    .map(Number)
    .filter((x) => Number.isFinite(x) && x > 0);
}
