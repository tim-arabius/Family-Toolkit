import { Link, useMatch, useNavigate } from "react-router";
import { X } from "lucide-react";
import { IconButton } from "@/ui";
import { formatClock } from "../lib/interval";
import { formatNumber, fromKg } from "../lib/units";
import { useLifting } from "../data";
import { useSession } from "../session";
import { BASE } from "../model";
import { Ring } from "./Ring";

/**
 * Floating bar for the running workout/timer, on every lifting screen except
 * the session's own. Tap to go back to it; ✕ to stop it.
 */
export function SessionPill() {
  const { session, status, round, left, end } = useSession();
  const { movement } = useLifting();
  const navigate = useNavigate();
  const onWorkout = useMatch(`${BASE}/workout/*`) !== null;
  const onTimer = useMatch(`${BASE}/timer`) !== null;
  if (!session || onWorkout || onTimer) return null;

  const isWorkout = session.kind === "workout";
  const to = isWorkout ? `${BASE}/workout` : `${BASE}/timer`;
  const done = status === "done";
  const ready = status === "ready";
  const name = isWorkout ? (movement(session.movementId)?.name ?? "Lift") : "";
  let title: string;
  let detail: string;
  if (isWorkout) {
    const first = session.sets[0];
    const next = session.sets[round + 1];
    title = ready ? "Workout ready" : done ? "Workout finished" : "Workout in progress";
    detail = ready
      ? `${name} · tap to get ready${first ? ` · first ${formatNumber(fromKg(first.weightKg, session.unit))} ${session.unit}` : ""}`
      : done
        ? "Tap to review and save"
        : `${name} · set ${round + 1} of ${session.sets.length}${
            next ? ` · next ${formatNumber(fromKg(next.weightKg, session.unit))} ${session.unit}` : ""
          }`;
  } else {
    title = done ? "Timer finished" : "Timer running";
    detail = done ? `${session.run.rounds} rounds` : `Round ${round + 1} of ${session.run.rounds}`;
  }

  const stop = () => {
    if (!isWorkout || ready) return end();
    // A started workout has sets worth keeping: go to review, where you can save or discard.
    navigate(`${BASE}/workout/done`);
  };

  return (
    <div className="glass-thick fixed right-5 bottom-[calc(20px+env(safe-area-inset-bottom))] left-5 z-30 mx-auto flex h-[60px] max-w-md items-center gap-2 rounded-full pr-1.5 pl-2.5">
      <Link
        to={to}
        aria-label={`${title}. ${detail}.${done || ready ? "" : ` ${formatClock(left)} left in this round.`}`}
        className="flex min-w-0 flex-1 items-center gap-3"
      >
        <Ring size={40} stroke={6} value={done || ready ? 1 : left / session.run.intervalSec} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[15px] font-bold">
            {title}
            {status === "paused" ? " (paused)" : ""}
          </span>
          <span className="truncate text-xs text-muted">{detail}</span>
        </span>
        {!done && !ready && <span className="text-xl font-bold tabular-nums">{formatClock(left)}</span>}
      </Link>
      <IconButton
        label={isWorkout && !ready ? "End workout" : isWorkout ? "Cancel workout" : "Stop timer"}
        variant="bare"
        onClick={stop}
      >
        <X className="size-5" />
      </IconButton>
    </div>
  );
}
