import type { Unit } from "./units";

/**
 * Bar loading. Everything here works in the plate set's own unit, so a kg gym
 * computes in kg plates and an lb gym in lb plates; convert the target first.
 */
export interface PlateSet {
  unit: Unit;
  /** Plate weights available (unlimited pairs), any order. */
  plates: number[];
  bar: number;
  /** Weight of ONE collar (competition kg collars are 2.5). */
  collar: number;
}

export const standardPlates: Record<Unit, number[]> = {
  lb: [45, 35, 25, 10, 5, 2.5],
  kg: [25, 20, 15, 10, 5, 2.5, 2, 1.5, 1, 0.5],
};

/** Common bars: men's/standard and women's. */
export const standardBars: Record<Unit, number[]> = {
  lb: [45, 35],
  kg: [20, 15],
};

export interface BarLoad {
  /** Plates on ONE side, heaviest (innermost) first. */
  perSide: number[];
  /** Total on the bar including bar and collars, in the plate set's unit. */
  loaded: number;
  /** loaded − target (negative = under). */
  diff: number;
  exact: boolean;
}

const PRECISION = 1000; // work in thousandths to avoid float error

/**
 * The loadable weight closest to `target` (ties go to the lighter option),
 * using the fewest plates. Uses a small dynamic program, so it stays exact even
 * when plates are missing from the set.
 */
export function loadBar(target: number, set: PlateSet): BarLoad {
  const fixed = set.bar + 2 * set.collar;
  const plates = [...new Set(set.plates.filter((p) => p > 0))].sort((a, b) => b - a);
  const units = plates.map((p) => Math.round(p * PRECISION));

  if (plates.length === 0 || target <= fixed) {
    return { perSide: [], loaded: fixed, diff: fixed - target, exact: Math.abs(fixed - target) < 1e-6 };
  }

  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const step = units.reduce(gcd);
  const sideTarget = ((target - fixed) / 2) * PRECISION;
  // Search a little past the target so we can round up when that's closer.
  const maxSteps = Math.ceil(sideTarget / step) + Math.ceil((units[0] ?? 0) / step);

  // best[i] = fewest plates to make i*step per side; via[i] = last plate index used.
  const best = new Array<number>(maxSteps + 1).fill(Infinity);
  const via = new Array<number>(maxSteps + 1).fill(-1);
  best[0] = 0;
  for (let i = 1; i <= maxSteps; i++) {
    for (let j = 0; j < units.length; j++) {
      const k = i - (units[j] ?? 0) / step;
      if (k >= 0 && (best[k] ?? Infinity) + 1 < (best[i] ?? Infinity)) {
        best[i] = (best[k] ?? Infinity) + 1;
        via[i] = j;
      }
    }
  }

  let chosen = 0;
  let chosenErr = Infinity;
  for (let i = 0; i <= maxSteps; i++) {
    if (best[i] === Infinity) continue;
    const err = Math.abs(i * step - sideTarget);
    if (err < chosenErr - 1e-9) {
      chosen = i;
      chosenErr = err;
    }
  }

  const perSide: number[] = [];
  for (let i = chosen; i > 0; ) {
    const j = via[i] ?? -1;
    if (j < 0) break;
    perSide.push(plates[j] ?? 0);
    i -= (units[j] ?? 0) / step;
  }
  perSide.sort((a, b) => b - a);

  const loaded = Math.round((fixed + 2 * perSide.reduce((a, b) => a + b, 0)) * PRECISION) / PRECISION;
  const diff = Math.round((loaded - target) * PRECISION) / PRECISION;
  return { perSide, loaded, diff, exact: Math.abs(diff) < 1e-6 };
}

/** Group plates for a legend: [{ plate: 45, count: 1 }, { plate: 10, count: 2 }]. */
export function countPlates(perSide: number[]): { plate: number; count: number }[] {
  const counts = new Map<number, number>();
  for (const p of perSide) counts.set(p, (counts.get(p) ?? 0) + 1);
  return [...counts].map(([plate, count]) => ({ plate, count })).sort((a, b) => b.plate - a.plate);
}

/** Plate colours: IWF colours for kg bumpers, common colour-coding for lb bumpers. */
export const plateColors: Record<Unit, Record<string, string>> = {
  kg: {
    "25": "#e5484d",
    "20": "#3b82f6",
    "15": "#eab308",
    "10": "#22c55e",
    "5": "#e5e7eb",
    "2.5": "#e5484d",
    "2": "#3b82f6",
    "1.5": "#eab308",
    "1": "#22c55e",
    "0.5": "#e5e7eb",
  },
  lb: {
    "55": "#e5484d",
    "45": "#3b82f6",
    "35": "#eab308",
    "25": "#22c55e",
    "10": "#e5e7eb",
    "5": "#9ca3af",
    "2.5": "#6b7280",
  },
};

/**
 * What to change between two loads, both listed heaviest (innermost) first.
 * Outer plates come off before inner ones, so everything past the shared
 * inner plates is removed and the new outer plates added.
 */
export function plateChange(from: number[], to: number[]): { remove: number[]; add: number[] } {
  let i = 0;
  while (i < from.length && i < to.length && from[i] === to[i]) i++;
  return { remove: from.slice(i).reverse(), add: to.slice(i) };
}

/**
 * Plates to get out before a workout: for each plate size, the most that is on
 * ONE side of the bar at any point (loads listed per side), doubled for both
 * sides. Heaviest first, e.g. [{ plate: 45, count: 4 }, { plate: 10, count: 2 }].
 */
export function platesNeeded(perSideLoads: number[][]): { plate: number; count: number }[] {
  const max = new Map<number, number>();
  for (const load of perSideLoads) {
    const counts = new Map<number, number>();
    for (const p of load) counts.set(p, (counts.get(p) ?? 0) + 1);
    for (const [p, c] of counts) max.set(p, Math.max(max.get(p) ?? 0, c));
  }
  return [...max].map(([plate, c]) => ({ plate, count: c * 2 })).sort((a, b) => b.plate - a.plate);
}

// ---- Planning a whole workout ------------------------------------------------------------

/** Every way to make `amount` per side (in thousandths) with at most `max` plates, heaviest first. */
function combos(amount: number, units: number[], max: number): number[][] {
  const out: number[][] = [];
  const walk = (left: number, from: number, acc: number[]) => {
    if (out.length > 400) return;
    if (left === 0) {
      out.push([...acc]);
      return;
    }
    if (acc.length >= max) return;
    for (let j = from; j < units.length; j++) {
      const u = units[j]!;
      if (u <= left) {
        acc.push(u);
        walk(left - u, j, acc);
        acc.pop();
      }
    }
  };
  walk(amount, 0, []);
  return out;
}

/** Handling cost weights: see planLoads. */
const COST = {
  /** Each plate taken off or put on between sets (and loading the first set). */
  move: 1,
  /** Each plate sitting on the bar, per set: slightly prefer lighter-looking loads. */
  onBar: 0.15,
  /** Each plate size you have to get out of the rack for the workout. */
  size: 1,
  /** Each biggest plate (45 lb / 25 kg) missing from a load that could hold it: people load the big plates first. */
  bigFirst: 1.5,
};

/**
 * Loads for a sequence of sets, chosen together so the workout is easy to load: the same weights
 * as loadBar (exact where possible), but among the ways to make each one, the plan with the least
 * handling. Going 45+25 → 45+35 becomes "add a 10", and a size you'd only need once (a pair of
 * 35s) isn't brought out when 25s and 10s already do the job.
 */
export function planLoads(targets: number[], set: PlateSet): BarLoad[] {
  const base = targets.map((t) => loadBar(t, set));
  if (base.length === 0) return [];
  const sizes = [...new Set(set.plates.filter((p) => p > 0))].sort((a, b) => b - a);
  const units = sizes.map((p) => Math.round(p * PRECISION));
  const big = units[0] ?? 0;
  const toUnits = (side: number[]) => side.map((p) => Math.round(p * PRECISION));

  // Candidate loads per set: same per-side weight as loadBar, up to two more plates than its fewest.
  const cands = base.map((b) => {
    const side = toUnits(b.perSide);
    const amount = side.reduce((a, x) => a + x, 0);
    if (amount === 0) return [[] as number[]];
    const list = combos(amount, units, Math.min(side.length + 2, 12));
    return list.length ? list : [side];
  });
  const bigMissing = (c: number[]) => {
    const amount = c.reduce((a, x) => a + x, 0);
    const could = big ? Math.floor(amount / big) : 0;
    return Math.max(0, could - c.filter((x) => x === big).length);
  };
  const setCost = (c: number[]) => COST.onBar * c.length + COST.bigFirst * bigMissing(c);
  const moveCost = (from: number[], to: number[]) => {
    const ch = plateChange(from, to);
    return COST.move * (ch.remove.length + ch.add.length);
  };

  // Try each set of plate sizes you might get out; within it, the cheapest sequence (Viterbi).
  const usedSizes = [...new Set(cands.flat(2))].sort((a, b) => b - a);
  let best: { cost: number; path: number[][] } | null = null;
  for (let mask = 0; mask < 1 << usedSizes.length; mask++) {
    const allowed = new Set(usedSizes.filter((_, i) => mask & (1 << i)));
    const options = cands.map((cs) => cs.filter((c) => c.every((x) => allowed.has(x))));
    if (options.some((o) => o.length === 0)) continue;
    let layer = options[0]!.map((c) => ({ cost: moveCost([], c) + setCost(c), path: [c] }));
    for (let i = 1; i < options.length; i++) {
      layer = options[i]!.map((c) => {
        let pick = layer[0]!;
        let pickCost = Infinity;
        for (const prev of layer) {
          const v = prev.cost + moveCost(prev.path[prev.path.length - 1]!, c);
          if (v < pickCost - 1e-9) {
            pickCost = v;
            pick = prev;
          }
        }
        return { cost: pickCost + setCost(c), path: [...pick.path, c] };
      });
    }
    const end = layer.reduce((a, b) => (b.cost < a.cost - 1e-9 ? b : a));
    const total = end.cost + COST.size * allowed.size;
    if (!best || total < best.cost - 1e-9) best = { cost: total, path: end.path };
  }
  if (!best) return base;
  return base.map((b, i) => ({ ...b, perSide: best.path[i]!.map((u) => u / PRECISION) }));
}
