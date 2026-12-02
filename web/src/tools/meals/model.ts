import {
  mealLabels,
  mealTypes,
  weekStartOf,
  type MealType,
  type MealWeek,
} from "@toolbox/shared";

export const TOOL_ID = "meals";
export const BASE = `/tools/${TOOL_ID}`;

const months = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const fullDays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export const parseDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
};

/** "7 – 13 Dec", "30 Nov – 6 Dec". */
export function weekRange(start: string): string {
  const a = parseDate(start);
  const b = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6);
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()} – ${b.getDate()} ${months[b.getMonth()]}`
    : `${a.getDate()} ${months[a.getMonth()]} – ${b.getDate()} ${months[b.getMonth()]}`;
}

/** "Mon 7". */
export const dayShort = (iso: string) => {
  const d = parseDate(iso);
  return `${days[d.getDay()]} ${d.getDate()}`;
};
/** "Monday". */
export const dayName = (iso: string) => fullDays[parseDate(iso).getDay()]!;

/** Sunday starting this week. */
export const thisWeekStart = () => weekStartOf(new Date());

export const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Whole days from `a` to `b` ("YYYY-MM-DD"). */
export const daysBetween = (a: string, b: string) =>
  Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86_400_000);

export const addDays = (iso: string, n: number) => {
  const d = parseDate(iso);
  return isoOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};

/** Meals shown in a week: lunch and dinner always, breakfast when switched on. */
export const shownMeals = (w: Pick<MealWeek, "showBreakfast">): MealType[] =>
  mealTypes.filter((m) => m !== "breakfast" || w.showBreakfast);

export { mealLabels };

export const minutesText = (m: number | null) =>
  m === null
    ? ""
    : m < 60
      ? `${m} min`
      : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ""}`;

export const timesText = (n: number) =>
  n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;

/** "3 weeks ago", "this week". */
export function agoText(t: number | null, now: number): string {
  if (t === null) return "never";
  const days = Math.round((now - t) / 86_400_000);
  if (days < 0) return "planned";
  if (days < 7) return "this week";
  const w = Math.round(days / 7);
  return w < 9
    ? `${w} week${w === 1 ? "" : "s"} ago`
    : `${Math.round(days / 30)} months ago`;
}
