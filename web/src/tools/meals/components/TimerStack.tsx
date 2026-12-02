import { BellRing, Timer, X } from "lucide-react";
import { addTime, clockText, left, stopTimer, useCookTimers, type CookTimer } from "../cookTimers";

/** Running cooking timers, soonest first. A finished one turns amber and rings until stopped. */
export function TimerStack({ recipeTitle }: { recipeTitle?: string }) {
  const { timers, now } = useCookTimers();
  if (!timers.length) return null;
  return (
    <div className="flex flex-col gap-2" aria-live="polite">
      {timers.map((t) => (
        <TimerRow key={t.id} t={t} now={now} showRecipe={t.recipeTitle !== recipeTitle} />
      ))}
    </div>
  );
}

function TimerRow({ t, now, showRecipe }: { t: CookTimer; now: number; showRecipe: boolean }) {
  const secs = left(t, now);
  const done = secs === 0;
  const extra = t.maxEndsAt ? Math.round((t.maxEndsAt - t.endsAt) / 60_000) : 0;
  const btn = "glass-thin flex h-11 items-center rounded-full px-3.5 text-sm font-semibold";
  return (
    <div
      role="timer"
      className={`flex items-center gap-2.5 rounded-[20px] border py-2 pr-2 pl-3.5 ${
        done ? "border-amber/70 bg-amber/20" : "border-accent/55 bg-accent/18"
      }`}
    >
      {done ? (
        <BellRing className="size-5 shrink-0 animate-pulse text-amber" aria-hidden="true" />
      ) : (
        <Timer className="size-5 shrink-0 text-accent" aria-hidden="true" />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[22px] leading-tight font-bold tabular-nums">{done ? "Done!" : clockText(secs)}</span>
        <span className="truncate text-xs text-muted">
          {t.label}
          {showRecipe ? ` · ${t.recipeTitle}` : ""}
        </span>
      </span>
      {done ? (
        <>
          {extra > 0 && (
            <button type="button" className={btn} onClick={() => addTime(t.id, extra * 60)}>
              +{extra} min
            </button>
          )}
          <button
            type="button"
            onClick={() => stopTimer(t.id)}
            className="flex h-11 items-center rounded-full bg-amber px-4 text-sm font-bold text-on-accent"
          >
            Stop
          </button>
        </>
      ) : (
        <>
          <button type="button" className={btn} onClick={() => addTime(t.id, 60)}>
            +1 min
          </button>
          <button
            type="button"
            aria-label={`Stop ${t.label} timer`}
            onClick={() => stopTimer(t.id)}
            className="glass-thin flex size-11 items-center justify-center rounded-full"
          >
            <X className="size-[18px]" />
          </button>
        </>
      )}
    </div>
  );
}
