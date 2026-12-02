/**
 * To-dos: shared lists of things to do, plus the trip to-dos that are yours.
 *
 *   todoLists/{listId}               TodoList (members, like shopping lists)
 *   todoLists/{listId}/todos/{id}    Todo
 *
 * Dates are local "YYYY-MM-DD" (and optional "HH:mm"); `remindAt` is the instant the phone
 * worked out for the reminder, so the server never has to guess anyone's time zone.
 */
import { z } from "zod";
import { epochMs } from "./models.js";

const member = z.object({ name: z.string().default(""), email: z.string().default("") });

export const todoListSchema = z.object({
  name: z.string().min(1).max(60),
  createdBy: z.string(),
  createdAt: epochMs,
  members: z.record(z.string(), member),
  memberUids: z.array(z.string()).min(1),
  updatedAt: epochMs,
});
export type TodoList = z.infer<typeof todoListSchema>;

export const repeats = ["none", "daily", "weekly", "monthly"] as const;
export type Repeat = (typeof repeats)[number];
export const repeatLabels: Record<Repeat, string> = {
  none: "Never",
  daily: "Every day",
  weekly: "Every week",
  monthly: "Every month",
};

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hhmm = z.string().regex(/^\d{2}:\d{2}$/);

export const todoSchema = z.object({
  title: z.string().min(1).max(200),
  note: z.string().max(1000).default(""),
  due: isoDay.nullable().default(null),
  time: hhmm.nullable().default(null),
  repeat: z.enum(repeats).default("none"),
  /** Who it's for; null = anyone on the list. */
  forUid: z.string().nullable().default(null),
  remind: z.boolean().default(false),
  /** When to send the reminder (worked out on the phone from due + time); null = no reminder. */
  remindAt: epochMs.nullable().default(null),
  done: z.boolean().default(false),
  doneAt: epochMs.nullable().default(null),
  doneBy: z.string().nullable().default(null),
  createdBy: z.string(),
  createdAt: epochMs,
  updatedAt: epochMs,
  /** Who made the last change (for notifications). */
  updatedBy: z.string().default(""),
  /** "Claude" when an assistant added it. */
  via: z.string().nullable().default(null),
});
export type Todo = z.infer<typeof todoSchema>;

/** Per person: whether the starter lists were made (users/{uid}/tools/todos/prefs/main). */
export const todoPrefsSchema = z.object({ seeded: z.boolean().default(false) });

// ---- Dates ------------------------------------------------------------------------------------

export const dayOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parseDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
};
export const addDaysTo = (s: string, n: number) => {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return dayOf(d);
};

/** The next date a repeating to-do is due, after it's ticked off on `today`. */
export function nextDue(due: string | null, repeat: Repeat, today: string): string | null {
  if (repeat === "none") return null;
  let d = due ?? today;
  const step = (x: string) => {
    if (repeat === "daily") return addDaysTo(x, 1);
    if (repeat === "weekly") return addDaysTo(x, 7);
    const p = parseDay(x);
    const day = p.getDate();
    const n = new Date(p.getFullYear(), p.getMonth() + 1, 1);
    n.setDate(Math.min(day, new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate()));
    return dayOf(n);
  };
  // Always move forward past today, even if it was overdue for a while.
  do d = step(d);
  while (d <= today);
  return d;
}

/** The reminder instant for a to-do, in the phone's time zone; null if it has no date and time. */
export function remindInstant(t: Pick<Todo, "due" | "time" | "remind">): number | null {
  if (!t.remind || !t.due || !t.time) return null;
  const [h, m] = t.time.split(":").map(Number);
  const d = parseDay(t.due);
  d.setHours(h!, m!, 0, 0);
  return d.getTime();
}

/** "Today", "Tomorrow", "Yesterday", "Fri 4 Dec". */
export function dueLabel(due: string, today: string): string {
  if (due === today) return "Today";
  if (due === addDaysTo(today, 1)) return "Tomorrow";
  if (due === addDaysTo(today, -1)) return "Yesterday";
  return parseDay(due).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

// ---- Quick add ----------------------------------------------------------------------------------

export interface QuickTodo {
  title: string;
  due: string | null;
  time: string | null;
  repeat: Repeat;
  /** What followed # and @, to match against list names and people. */
  list: string | null;
  person: string | null;
}

const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const dayRe = (w: string) => `${w.slice(0, 3)}(?:${w.slice(3)})?`;
const weekdayRe = weekdays.map((w) => (w === "tuesday" ? "tue(?:s|sday)?" : w === "thursday" ? "thu(?:rs?|rsday)?" : w === "wednesday" ? "wed(?:nesday)?" : dayRe(w))).join("|");

/**
 * "Call plumber fri 9am #home @alex" → title "Call plumber", Friday 09:00, list "home", person
 * "alex". Understands today, tonight, tomorrow, weekdays (next one; "next fri" a week later),
 * "12 dec", "dec 12", "next week", "in 3 days", times like 9am / 9:30pm / 18:00 / at 9, and
 * repeats (every day, daily, every week, weekly, every monday, every month, monthly).
 */
export function parseQuickTodo(input: string, now: Date): QuickTodo {
  let s = ` ${input.trim()} `;
  const today = dayOf(now);
  let due: string | null = null;
  let time: string | null = null;
  let repeat: Repeat = "none";
  let list: string | null = null;
  let person: string | null = null;
  const take = (re: RegExp, f: (m: RegExpExecArray) => void) => {
    const m = re.exec(s);
    if (m) {
      f(m);
      s = s.slice(0, m.index) + " " + s.slice(m.index + m[0].length);
    }
  };
  const nextWeekday = (name: string, skip = false) => {
    const target = weekdays.findIndex((w) => w.startsWith(name.slice(0, 3).toLowerCase()));
    let n = (target - now.getDay() + 7) % 7 || 7;
    if (skip) n += 7;
    return addDaysTo(today, n);
  };

  take(/\s#([\p{L}\p{N}_-]+)/iu, (m) => (list = m[1]!));
  take(/\s@([\p{L}\p{N}_.-]+)/iu, (m) => (person = m[1]!));
  take(/\s(every\s*day|daily)(?=\s)/i, () => (repeat = "daily"));
  take(/\s(every\s*month|monthly)(?=\s)/i, () => (repeat = "monthly"));
  take(new RegExp(String.raw`\severy\s+(${weekdayRe})(?=\s)`, "i"), (m) => {
    repeat = "weekly";
    due = nextWeekday(m[1]!);
    if (due === addDaysTo(today, 7)) due = today; // "every monday" said on a Monday starts today
  });
  take(/\s(every\s*week|weekly)(?=\s)/i, () => (repeat = "weekly"));
  // Times: 9am, 9:30 pm, 18:00, at 9
  take(/\s(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?=\s)/i, (m) => {
    let h = Number(m[1]) % 12;
    if (m[3]!.toLowerCase() === "pm") h += 12;
    time = `${String(h).padStart(2, "0")}:${m[2] ?? "00"}`;
  });
  if (!time)
    take(/\s(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/, (m) => (time = `${m[1]!.padStart(2, "0")}:${m[2]}`));
  if (!time) take(/\sat\s+(\d{1,2})(?=\s)/i, (m) => (time = `${m[1]!.padStart(2, "0")}:00`));
  // Dates
  take(/\s(today|tod)(?=\s)/i, () => (due = today));
  take(/\s(tonight)(?=\s)/i, () => {
    due = today;
    time ??= "20:00";
  });
  take(/\s(tomorrow|tmrw|tmr)(?=\s)/i, () => (due = addDaysTo(today, 1)));
  take(/\snext\s+week(?=\s)/i, () => (due = nextWeekday("monday")));
  take(/\sin\s+(\d{1,3})\s+days?(?=\s)/i, (m) => (due = addDaysTo(today, Number(m[1]))));
  take(new RegExp(String.raw`\s(next\s+)?(${weekdayRe})(?=\s)`, "i"), (m) => (due = nextWeekday(m[2]!, !!m[1])));
  const monthRe = months.map((x) => `${x}[a-z]*`).join("|");
  const dated = (d: number, mon: string) => {
    const mi = months.indexOf(mon.slice(0, 3).toLowerCase());
    let year = now.getFullYear();
    if (dayOf(new Date(year, mi, d)) < today) year += 1;
    return dayOf(new Date(year, mi, d));
  };
  take(new RegExp(String.raw`\s(\d{1,2})(?:st|nd|rd|th)?\s+(${monthRe})(?=\s)`, "i"), (m) => (due = dated(Number(m[1]), m[2]!)));
  take(new RegExp(String.raw`\s(${monthRe})\s+(\d{1,2})(?:st|nd|rd|th)?(?=\s)`, "i"), (m) => (due = dated(Number(m[2]), m[1]!)));
  // A time with no day means today (or tomorrow if that time has passed).
  if (time && !due) {
    const [h, mi] = (time as string).split(":").map(Number);
    due = h! * 60 + mi! > now.getHours() * 60 + now.getMinutes() ? today : addDaysTo(today, 1);
  }
  if (repeat !== "none" && !due) due = today;
  const title = s.replace(/\s+/g, " ").trim();
  return { title: title.charAt(0).toUpperCase() + title.slice(1), due, time, repeat, list, person };
}

/** The list a #word means: exact name, then a name starting with it. */
export function matchList<T extends { name: string }>(word: string | null, lists: T[]): T | null {
  if (!word) return null;
  const w = word.toLowerCase();
  return lists.find((l) => l.name.toLowerCase() === w) ?? lists.find((l) => l.name.toLowerCase().startsWith(w)) ?? null;
}

/** After a to-do changes: what it was before (for "gave you" / "finished" notifications). */
export interface TodoSyncRequest {
  listId: string;
  todoId: string;
  prev: { forUid: string | null; done: boolean } | null;
}
