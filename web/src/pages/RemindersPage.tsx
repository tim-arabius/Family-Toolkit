import { Link } from "react-router";
import { Bell } from "lucide-react";
import type { Reminder } from "@toolbox/shared";
import { useUser } from "@/auth/AuthProvider";
import { ScreenHeader } from "@/components/ScreenHeader";
import type { WithId } from "@/lib/firestore";
import { formatDue, useUpcomingAlerts } from "@/lib/reminders";
import { findTool } from "@/tools/registry";
import { toolAccent } from "@/tools/types";
import { EmptyState, accents } from "@/ui";

/** Glass list of reminders, each with a glowing dot in its tool's accent. */
export function ReminderList({ reminders, now = new Date() }: { reminders: WithId<Reminder>[]; now?: Date }) {
  return (
    <ul className="glass rounded-card [&>li+li]:border-t [&>li+li]:border-hairline">
      {reminders.map((r) => {
        const tool = findTool(r.toolId);
        const color = accents[tool ? toolAccent(tool) : "brand"];
        return (
          <li key={r.id}>
            <Link to={r.url} className="flex items-center gap-3 px-4 py-3.5">
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: color, boxShadow: `0 0 10px ${color}` }}
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[15px] font-medium">{r.title}</span>
                {(tool || r.toolId === "todos") && (
                  <span className="text-[13px] text-muted">{tool?.name ?? "To-dos"}</span>
                )}
              </span>
              <span className="text-[13px] text-muted">{formatDue(r.dueAt, now)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function RemindersPage() {
  const user = useUser();
  const { data, loading } = useUpcomingAlerts(user.uid, 50);

  return (
    <>
      <ScreenHeader title="Alerts" back={false} />
      <main className="flex flex-col gap-4 px-5 pt-3">
        {!loading && data.length === 0 ? (
          <EmptyState icon={Bell} title="No alerts coming up">
            Every notification Toolbox will send you shows here: to-do reminders, passport expiry, jet lag and more.
          </EmptyState>
        ) : (
          <ReminderList reminders={data} />
        )}
      </main>
    </>
  );
}
