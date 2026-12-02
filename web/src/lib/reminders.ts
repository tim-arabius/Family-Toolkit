import { useMemo } from "react";
import { collection, limit, orderBy, query, where } from "firebase/firestore";
import { paths, reminderSchema } from "@toolbox/shared";
import { db } from "@/firebase";
import { useLiveQuery, zodConverter } from "./firestore";

/** The next unsent reminders across all tools, soonest first. */
export function useUpcomingReminders(uid: string, max = 3) {
  const q = useMemo(
    () =>
      query(
        collection(db, paths.reminders(uid)).withConverter(zodConverter(reminderSchema)),
        where("sentAt", "==", null),
        orderBy("dueAt"),
        limit(max),
      ),
    [uid, max],
  );
  return useLiveQuery(q);
}

/** "6:00 PM" today, "Tomorrow", "Fri" this week, else "12 Jan". */
export function formatDue(ms: number, now = new Date()): string {
  const due = new Date(ms);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(due) - startOfDay(now)) / 86_400_000);
  if (days <= 0) return due.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (days === 1) return "Tomorrow";
  if (days < 7) return due.toLocaleDateString(undefined, { weekday: "short" });
  return due.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** Every upcoming notification: reminders plus pushes that aren't listed elsewhere (to-dos, jet lag…), soonest first. */
export function useUpcomingAlerts(uid: string, max = 50) {
  const reminders = useUpcomingReminders(uid, max);
  const q = useMemo(
    () =>
      query(
        collection(db, paths.pushQueue(uid)).withConverter(zodConverter(reminderSchema)),
        where("sentAt", "==", null),
        orderBy("dueAt"),
        limit(max),
      ),
    [uid, max],
  );
  const queued = useLiveQuery(q);
  const now = Date.now();
  return {
    loading: reminders.loading || queued.loading,
    data: [...reminders.data, ...queued.data.filter((r) => r.dueAt > now - 60_000)]
      .sort((a, b) => a.dueAt - b.dueAt)
      .slice(0, max),
  };
}
