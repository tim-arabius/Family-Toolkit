/**
 * Built-in barbell movement catalog: the powerlifts, the Olympic lifts and
 * their variations, and the common CrossFit barbell movements.
 *
 * IDs are stored with every logged lift, so never change an existing ID
 * (rename the display name instead; add old names to `aliases`).
 */
export const movementGroups = {
  squat: "Squats",
  press: "Presses & jerks",
  clean: "Cleans",
  snatch: "Snatches",
  pull: "Deadlifts & pulls",
  custom: "My lifts",
} as const;
export type MovementGroup = keyof typeof movementGroups;
export const movementGroupKeys = Object.keys(movementGroups) as MovementGroup[];

export interface Movement {
  id: string;
  name: string;
  group: MovementGroup;
  /** Other names people search for (e.g. "Shoulder press" for strict press). */
  aliases?: readonly string[];
}

const m = (
  id: string,
  name: string,
  group: MovementGroup,
  aliases?: string[],
): Movement => ({ id, name, group, aliases });

export const builtInMovements: readonly Movement[] = [
  // Squats
  m("back-squat", "Back squat", "squat"),
  m("front-squat", "Front squat", "squat"),
  m("overhead-squat", "Overhead squat", "squat", ["OHS"]),
  m("pause-squat", "Pause squat", "squat"),
  m("box-squat", "Box squat", "squat"),
  m("zercher-squat", "Zercher squat", "squat"),
  m("thruster", "Thruster", "squat"),
  m("front-rack-lunge", "Front rack lunge", "squat", ["Barbell lunge"]),
  m("overhead-lunge", "Overhead lunge", "squat"),

  // Presses & jerks
  m("overhead-press", "Strict press", "press", [
    "Overhead press",
    "Shoulder press",
    "Military press",
    "OHP",
  ]),
  m("push-press", "Push press", "press"),
  m("push-jerk", "Push jerk", "press"),
  m("split-jerk", "Split jerk", "press", ["Jerk"]),
  m("power-jerk", "Power jerk", "press"),
  m("behind-the-neck-jerk", "Behind-the-neck jerk", "press", ["BTN jerk"]),
  m("shoulder-to-overhead", "Shoulder to overhead", "press", ["S2OH", "STOH"]),
  m("ground-to-overhead", "Ground to overhead", "press", ["G2OH", "GTOH"]),
  m("bench-press", "Bench press", "press"),
  m("incline-bench", "Incline bench press", "press"),
  m("close-grip-bench", "Close-grip bench press", "press"),
  m("floor-press", "Floor press", "press"),

  // Cleans
  m("clean", "Clean", "clean", ["Squat clean", "Full clean"]),
  m("power-clean", "Power clean", "clean"),
  m("hang-power-clean", "Hang power clean", "clean", ["HPC"]),
  m("hang-clean", "Hang clean", "clean", ["Hang squat clean"]),
  m("muscle-clean", "Muscle clean", "clean"),
  m("clean-pull", "Clean pull", "clean"),
  m("cluster", "Cluster", "clean", ["Squat clean thruster"]),
  m("clean-and-jerk", "Clean & jerk", "clean", ["C&J", "Clean and jerk"]),

  // Snatches
  m("snatch", "Snatch", "snatch", ["Squat snatch", "Full snatch"]),
  m("power-snatch", "Power snatch", "snatch"),
  m("hang-power-snatch", "Hang power snatch", "snatch", ["HPS"]),
  m("hang-snatch", "Hang snatch", "snatch", ["Hang squat snatch"]),
  m("muscle-snatch", "Muscle snatch", "snatch"),
  m("snatch-balance", "Snatch balance", "snatch"),
  m("snatch-pull", "Snatch pull", "snatch"),
  m("snatch-grip-deadlift", "Snatch-grip deadlift", "snatch"),

  // Deadlifts & pulls
  m("deadlift", "Deadlift", "pull"),
  m("sumo-deadlift", "Sumo deadlift", "pull"),
  m("romanian-deadlift", "Romanian deadlift", "pull", ["RDL"]),
  m("stiff-leg-deadlift", "Stiff-leg deadlift", "pull"),
  m("deficit-deadlift", "Deficit deadlift", "pull"),
  m("sumo-deadlift-high-pull", "Sumo deadlift high pull", "pull", ["SDHP"]),
  m("good-morning", "Good morning", "pull"),
  m("barbell-row", "Bent-over row", "pull", ["Barbell row"]),
  m("pendlay-row", "Pendlay row", "pull"),
  m("hip-thrust", "Hip thrust", "pull"),
];

/** Starred out of the box; you can change them on the Lifts screen. */
export const defaultFavorites: readonly string[] = [
  "back-squat",
  "front-squat",
  "deadlift",
  "overhead-press",
  "push-press",
  "push-jerk",
  "hang-power-clean",
  "clean-and-jerk",
  "snatch",
  "overhead-squat",
];

export function allMovements(custom: readonly Movement[] = []): Movement[] {
  return [...builtInMovements, ...custom];
}

export function findMovement(
  id: string,
  custom: readonly Movement[] = [],
): Movement | undefined {
  return allMovements(custom).find((mv) => mv.id === id);
}

/** Case-insensitive match on name or any alias. */
export function matchesSearch(mv: Movement, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [mv.name, ...(mv.aliases ?? [])].some((n) =>
    n.toLowerCase().includes(q),
  );
}

/** Group movements in display order, skipping empty groups. */
export function groupMovements(
  list: readonly Movement[],
): [MovementGroup, Movement[]][] {
  return movementGroupKeys
    .map(
      (g) =>
        [g, list.filter((mv) => mv.group === g)] as [MovementGroup, Movement[]],
    )
    .filter(([, items]) => items.length > 0);
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
