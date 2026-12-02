import { Link, useNavigate } from "react-router";
import { ChevronLeft, ChevronRight, ListChecks, Pause, Play } from "lucide-react";
import { Card, SectionLabel } from "@/ui";
import { platesNeeded, plateColors } from "../lib/plates";
import { Button, EmptyState, IconButton } from "@/ui";
import { useLifting } from "../data";
import * as iv from "../lib/interval";
import { findPattern } from "../lib/patterns";
import { plateChange } from "../lib/plates";
import { formatNumber, fromKg } from "../lib/units";
import { BASE } from "../model";
import { useSession } from "../session";
import { BarLoadout, loadFor, loadsFor } from "../components/BarLoadout";
import { Ring } from "../components/Ring";

/** Path 1, running: interval ring that restarts each set, now/next, and the bar to load for the next set. */
export function WorkoutScreen() {
  const s = useSession();
  const { movement, settings } = useLifting();
  const navigate = useNavigate();
  const w = s.session?.kind === "workout" ? s.session : null;

  if (!w) {
    return (
      <EmptyState icon={ListChecks} title="No workout running">
        <Link to={`${BASE}/plan`} className="text-ink underline">
          Plan a workout
        </Link>
      </EmptyState>
    );
  }

  if (s.status === "ready") return <GetReady />;

  const n = w.sets.length;
  const done = s.status === "done";
  const k = s.round;
  const cur = w.sets[k]!;
  const next = w.sets[k + 1];
  const show = next ?? cur;
  const fmt = (kg: number) => `${formatNumber(fromKg(kg, w.unit))} ${w.unit}`;
  const pct = (p: number | null) => (p ? `${formatNumber(p)}%` : "");

  // Planned for the whole workout so each change between sets is small.
  const planned = loadsFor(settings, w.sets.map((x) => x.weightKg));
  const curLoad = planned[k] ?? loadFor(settings, cur.weightKg);
  const nextLoad = (next ? planned[k + 1] : planned[k]) ?? loadFor(settings, show.weightKg);
  const change = plateChange(curLoad.load.perSide, nextLoad.load.perSide);
  const pu = curLoad.unit;
  const changeText = !next
    ? "Last set: no change"
    : !change.add.length && !change.remove.length
      ? "Same weight: leave the bar as it is"
      : [
          change.remove.length ? `Take off ${change.remove.map((x) => formatNumber(x, 2)).join(" + ")}` : "",
          change.add.length ? `add ${change.add.map((x) => formatNumber(x, 2)).join(" + ")}` : "",
        ]
          .filter(Boolean)
          .join(", then ")
          .replace(/^add/, "Add") + ` ${pu} a side`;

  const finish = () => {
    s.setRun(iv.pause(w.run, Date.now()));
    navigate(`${BASE}/workout/done`);
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex w-full items-center justify-between">
        <span className="text-lg font-bold">{movement(w.movementId)?.name}</span>
        <span className="glass-thin rounded-full px-3 py-1.5 text-[13px] font-semibold">
          {findPattern(w.pattern)?.name ?? "Workout"}
        </span>
      </div>

      <div className="flex w-full gap-[5px]" aria-hidden="true">
        {w.sets.map((_, i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-full ${
              i < k || done
                ? "bg-accent/55"
                : i === k
                  ? "bg-accent shadow-[0_0_10px_var(--color-accent)]"
                  : "bg-white/14"
            }`}
          />
        ))}
      </div>

      <div className="relative size-[210px] rounded-full shadow-[0_0_40px_color-mix(in_srgb,var(--color-accent)_22%,transparent)]">
        <Ring size={210} stroke={11} value={done ? 0 : s.left / w.run.intervalSec} />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
          <span className="text-[13px] font-semibold text-muted">
            {done ? "All sets done" : `Set ${k + 1} of ${n}`}
          </span>
          <span role="timer" className="text-[54px] font-bold tracking-[-0.04em] tabular-nums">
            {done ? "Done" : iv.formatClock(s.left)}
          </span>
          <span className="text-xs text-muted">
            {s.status === "paused" ? "Paused" : `every ${iv.formatClock(w.run.intervalSec)} · restarts itself`}
          </span>
        </div>
      </div>

      {done ? (
        <Button className="h-14 w-full text-[17px] font-bold" onClick={() => navigate(`${BASE}/workout/done`)}>
          Review &amp; save
        </Button>
      ) : (
        <>
          <section aria-live="polite" className="glass flex w-full items-center gap-3 rounded-[22px] px-4 py-3.5">
            <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-on-accent">NOW</span>
            <span className="flex-1 text-[17px] font-bold">
              {cur.reps} × {fmt(cur.weightKg)}
            </span>
            <span className="text-[13px] text-muted">{pct(cur.percent)}</span>
          </section>

          <section className="glass-thick flex w-full flex-col gap-2.5 rounded-[26px] p-4">
            <div className="flex items-baseline justify-between">
              <span className="text-[13px] font-semibold text-muted">
                {next ? `UP NEXT · set ${k + 2}: load the bar` : "ON THE BAR · last set"}
              </span>
              <span className="text-[13px] text-muted">{pct(show.percent)}</span>
            </div>
            <span className="text-[30px] font-bold tracking-tight">
              {show.reps} × {fmt(show.weightKg)}
            </span>
            <BarLoadout targetKg={show.weightKg} planned={nextLoad} />
            <span className="rounded-[14px] border border-accent/40 bg-accent/16 px-3 py-2 text-sm font-semibold">
              {changeText}
            </span>
          </section>
        </>
      )}

      <div className="flex items-center gap-[18px]">
        <IconButton
          label="Previous set"
          className="size-14"
          onClick={() => s.setRun(iv.jumpTo(w.run, k - 1, Date.now()))}
          disabled={k === 0}
        >
          <ChevronLeft className="size-6" />
        </IconButton>
        {!done && (
          <IconButton
            label={s.status === "paused" ? "Resume" : "Pause"}
            variant="primary"
            className="size-[72px]"
            onClick={() => s.setRun(s.status === "paused" ? iv.resume(w.run, Date.now()) : iv.pause(w.run, Date.now()))}
          >
            {s.status === "paused" ? (
              <Play className="size-7" fill="currentColor" />
            ) : (
              <Pause className="size-7" fill="currentColor" />
            )}
          </IconButton>
        )}
        <IconButton
          label="Next set now"
          className="size-14"
          onClick={() => s.setRun(iv.jumpTo(w.run, k + 1, Date.now()))}
          disabled={done || k >= n - 1}
        >
          <ChevronRight className="size-6" />
        </IconButton>
      </div>
      {!done && (
        <button type="button" onClick={finish} className="min-h-11 text-[15px] font-semibold text-muted">
          End workout
        </button>
      )}
    </div>
  );
}

/**
 * Before the timer starts: the first set's bar, and every plate you'll need
 * (the most of each size that's ever on the bar, both sides), so you can get
 * them out first. The timer starts when you tap Start timer.
 */
function GetReady() {
  const s = useSession();
  const { movement, settings } = useLifting();
  const navigate = useNavigate();
  const w = s.session?.kind === "workout" ? s.session : null;
  if (!w) return null;

  const first = w.sets[0]!;
  const loads = loadsFor(settings, w.sets.map((set) => set.weightKg));
  const pu = loads[0]?.unit ?? settings.plateUnit;
  const needed = platesNeeded(loads.map((l) => l.load.perSide));
  const bar = loads[0]?.bar ?? 0;
  const collar = loads[0]?.collar ?? 0;
  const fmt = (kg: number) => `${formatNumber(fromKg(kg, w.unit))} ${w.unit}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 px-1">
        <h2 className="text-[30px] font-bold tracking-tight">Get ready</h2>
        <p className="text-[15px] text-muted">
          {movement(w.movementId)?.name} · {findPattern(w.pattern)?.name ?? "Workout"} · {w.sets.length} sets every{" "}
          {iv.formatClock(w.run.intervalSec)}
        </p>
      </div>

      <Card className="flex flex-col gap-3 p-4">
        <SectionLabel className="px-0">Plates to get out</SectionLabel>
        {needed.length ? (
          <ul className="grid grid-cols-2 gap-2" aria-label="Plates needed for the whole workout">
            {needed.map(({ plate, count }) => (
              <li key={plate} className="glass-thin flex items-center gap-2.5 rounded-2xl px-3 py-2.5">
                <span
                  aria-hidden="true"
                  className="size-5 shrink-0 rounded-full"
                  style={{ background: plateColors[pu][String(plate)] ?? "#9ca3af" }}
                />
                <span className="text-lg font-bold tabular-nums">{count} ×</span>
                <span className="text-[15px] font-semibold">
                  {formatNumber(plate, 2)} {pu}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px]">No plates: every set is the empty bar.</p>
        )}
        <p className="text-[13px] text-muted">
          Plus the {formatNumber(bar, 2)} {pu} bar
          {collar > 0 ? ` and 2 collars (${formatNumber(collar, 2)} ${pu} each)` : ""}. The most of each plate that's
          ever on the bar, counting both sides.
        </p>
      </Card>

      <section className="glass-thick flex flex-col gap-2.5 rounded-[26px] p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-[13px] font-semibold text-muted">FIRST SET · load the bar</span>
          <span className="text-[13px] text-muted">{first.percent ? `${formatNumber(first.percent)}%` : ""}</span>
        </div>
        <span className="text-[30px] font-bold tracking-tight">
          {first.reps} × {fmt(first.weightKg)}
        </span>
        <BarLoadout targetKg={first.weightKg} planned={loads[0]} />
      </section>

      <Card className="flex flex-col gap-2 p-4">
        <SectionLabel className="px-0">The sets</SectionLabel>
        <ol className="flex flex-wrap gap-1.5">
          {w.sets.map((set, i) => (
            <li key={i} className="glass-thin rounded-full px-3 py-1.5 text-[13px]">
              <span className="text-muted">{i + 1}.</span> {set.reps} × {formatNumber(fromKg(set.weightKg, w.unit))}
            </li>
          ))}
        </ol>
      </Card>

      <Button className="h-14 text-[17px] font-bold" onClick={() => s.setRun(iv.start(w.run, Date.now()))}>
        <Play className="size-5" fill="currentColor" /> Start timer
      </Button>
      <Button
        variant="plain"
        onClick={() => {
          s.end();
          navigate(`${BASE}/plan`, { replace: true });
        }}
      >
        Back to plan
      </Button>
    </div>
  );
}
