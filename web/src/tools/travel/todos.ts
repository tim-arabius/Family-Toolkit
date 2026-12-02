import type { TodoStatus, TripTodo } from "@toolbox/shared";
import { daysUntil } from "@toolbox/shared";
import { shortDate, todayLocal } from "./model";

export const todoStatusLabels: Record<TodoStatus, string> = { todo: "To do", doing: "In progress", done: "Done" };

/** How a deadline reads: red when overdue or due today, amber within a week. */
export function dueTone(
  due: string | null,
  status: TodoStatus,
  today = todayLocal(),
): { tone: "bad" | "warn" | "muted"; text: string; days: number | null } | null {
  if (!due) return null;
  const d = daysUntil(due, today);
  const date = shortDate(due);
  if (status === "done") return { tone: "muted", text: `Due ${date}`, days: d };
  if (d < 0) return { tone: "bad", text: `Overdue · ${date}`, days: d };
  if (d === 0) return { tone: "bad", text: "Due today", days: d };
  if (d === 1) return { tone: "warn", text: "Due tomorrow", days: d };
  if (d <= 7) return { tone: "warn", text: `Due in ${d} days`, days: d };
  return { tone: "muted", text: `Due ${date}`, days: d };
}

/** Open to-dos first, soonest deadline first (no deadline last), then oldest first; done at the end, latest first. */
export function sortTodos<T extends Pick<TripTodo, "status" | "due" | "createdAt" | "doneAt">>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const ad = a.status === "done",
      bd = b.status === "done";
    if (ad !== bd) return ad ? 1 : -1;
    if (ad) return (b.doneAt ?? 0) - (a.doneAt ?? 0);
    if (a.due !== b.due) return a.due === null ? 1 : b.due === null ? -1 : a.due < b.due ? -1 : 1;
    return a.createdAt - b.createdAt;
  });
}

/** Open to-dos that apply to `uid` (theirs or everyone's). */
export const isFor = (t: Pick<TripTodo, "forUids">, uid: string) => t.forUids.length === 0 || t.forUids.includes(uid);
