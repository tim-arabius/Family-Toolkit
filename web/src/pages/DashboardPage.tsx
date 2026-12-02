import { Link } from "react-router";
import { useUser } from "@/auth/AuthProvider";
import { AppHeader } from "@/components/Layout";
import { useUpcomingAlerts } from "@/lib/reminders";
import { tools } from "@/tools/registry";
import { toolAccent, toolCategories, type ToolCategory, type ToolDefinition } from "@/tools/types";
import { AccentScope, SectionLabel, ToolTile } from "@/ui";
import { ReminderList } from "./RemindersPage";

function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function DashboardPage() {
  const user = useUser();
  const now = new Date();
  // Makes it obvious whose Toolbox this is when a device is shared.
  const firstName = user.displayName?.split(" ")[0] ?? "";
  const { data: upcoming } = useUpcomingAlerts(user.uid, 3);

  const grouped = (Object.keys(toolCategories) as ToolCategory[])
    .map((category) => [category, tools.filter((t) => t.category === category)] as const)
    .filter(([, items]) => items.length > 0);

  return (
    <>
      <AppHeader />
      <main className="flex flex-col gap-6 px-5 pt-2">
        <div className="flex flex-col gap-1 px-1">
          <h1 className="text-[34px] font-bold tracking-[-0.03em]">
            {greeting(now.getHours())}
            {firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="text-[15px] text-muted">
            {now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
          </p>
        </div>

        {upcoming.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <SectionLabel>Up next</SectionLabel>
            <ReminderList reminders={upcoming} now={now} />
          </section>
        )}

        {/* One glass widget per category; big categories span the full width. */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {grouped.map(([category, items]) => (
            <section
              key={category}
              className={`glass flex flex-col gap-3 rounded-card p-3.5 ${items.length > 2 ? "col-span-2" : ""}`}
            >
              <SectionLabel className="px-0">{toolCategories[category].label}</SectionLabel>
              <div className="flex flex-wrap gap-x-1.5 gap-y-3">
                {items.map((tool) => (
                  <DashboardTile key={tool.id} tool={tool} />
                ))}
              </div>
            </section>
          ))}
        </div>
      </main>
    </>
  );
}

function DashboardTile({ tool }: { tool: ToolDefinition }) {
  return (
    <AccentScope accent={toolAccent(tool)} className="contents">
      <Link
        to={`/tools/${tool.id}`}
        title={tool.description}
        className="flex w-16 flex-col items-center gap-2 text-center transition active:scale-95"
      >
        <ToolTile icon={tool.icon} />
        <span className="w-full truncate text-xs font-medium">{tool.name}</span>
      </Link>
    </AccentScope>
  );
}
