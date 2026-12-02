import type { ReactNode } from "react";
import { Link } from "react-router";
import { ListChecks, PencilLine, Timer } from "lucide-react";
import { ToolTile } from "@/ui";
import { BASE } from "../model";

function PathCard({
  to,
  icon,
  title,
  sub,
  timer,
}: {
  to: string;
  icon: typeof Timer;
  title: string;
  sub: string;
  timer: boolean;
}): ReactNode {
  return (
    <Link to={to} className="glass flex items-center gap-3.5 rounded-[22px] px-4 py-3.5">
      <ToolTile icon={icon} size="md" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-base font-bold">{title}</span>
        <span className="text-[13px] text-muted">{sub}</span>
      </span>
      <span
        className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${timer ? "bg-accent/22 text-ink" : "bg-white/8 text-muted"}`}
      >
        {timer ? "Timer" : "No timer"}
      </span>
    </Link>
  );
}

/** The three ways in: plan (with timer), log afterwards (no timer), timer only. */
export function HomeActions() {
  return (
    <section className="flex flex-col gap-2.5" aria-label="Start">
      <PathCard
        to={`${BASE}/plan`}
        icon={ListChecks}
        title="Plan a workout"
        sub="Pick a pattern, lift on an interval timer"
        timer
      />
      <PathCard
        to={`${BASE}/log`}
        icon={PencilLine}
        title="Log a lift"
        sub="Already done? Record it, set by set"
        timer={false}
      />
      <PathCard to={`${BASE}/timer`} icon={Timer} title="Timer" sub="Rounds × interval, repeats on its own" timer />
    </section>
  );
}
