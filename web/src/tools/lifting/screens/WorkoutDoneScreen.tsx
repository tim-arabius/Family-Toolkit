import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ListChecks, Trophy } from "lucide-react";
import { Button, EmptyState, SectionLabel, TextField } from "@/ui";
import { useLifting } from "../data";
import { findPattern } from "../lib/patterns";
import { detectPrs, expandEntries, setEstimate } from "../lib/records";
import { formatNumber, fromKg } from "../lib/units";
import { BASE, entryFromSets, estimateOptions } from "../model";
import { EffortPicker } from "../components/EffortPicker";
import { rowsToSets } from "../plan";
import { useSession } from "../session";
import { SetRows, type SetRow } from "../components/SetRows";
import { fmtW } from "../format";
import type { SavedState } from "./HistoryScreen";

/** Path 1, finished: confirm what was actually lifted, then save. */
export function WorkoutDoneScreen() {
  const s = useSession();
  const data = useLifting();
  const navigate = useNavigate();
  const w = s.session?.kind === "workout" ? s.session : null;
  const reached = s.status === "done" ? Infinity : s.round;

  const initial = useMemo<SetRow[]>(
    () =>
      w?.sets.map((set, i) => ({
        reps: set.reps,
        percent: set.percent,
        weightText: formatNumber(fromKg(set.weightKg, w.unit)),
        done: i <= reached,
      })) ?? [],
    [w, reached],
  );
  const [rows, setRows] = useState<SetRow[] | null>(null);
  const [notes, setNotes] = useState("");
  const [rpe, setRpe] = useState<number | null>(null);

  if (!w) {
    return (
      <EmptyState icon={ListChecks} title="Nothing to save">
        <Link to={BASE} className="text-ink underline">
          Back to Lifting
        </Link>
      </EmptyState>
    );
  }

  const current = rows ?? initial;
  const sets = rowsToSets(current, w.unit, w.basisKg);
  const performedAt = w.run.startedAt ?? s.now;
  const previous = expandEntries(data.entries);
  const prs = new Set(
    sets.flatMap((set) =>
      detectPrs(
        {
          movementId: w.movementId,
          performedAt,
          sets: 1,
          reps: set.reps,
          weightKg: set.weightKg,
          rpe,
          percent: set.percent,
        },
        previous,
        estimateOptions(data.settings),
      ),
    ),
  );
  const top = sets.length ? sets.reduce((a, b) => (b.weightKg > a.weightKg ? b : a)) : null;
  const topEstimate = top ? setEstimate({ ...top, rpe }, estimateOptions(data.settings)) : null;
  const minutes = Math.round((w.run.intervalSec * Math.min(w.sets.length, reached + 1)) / 60);

  const save = () => {
    if (!sets.length) return;
    void data.addEntry(
      entryFromSets(
        { movementId: w.movementId, performedAt, unit: w.unit, rpe, notes: notes.trim(), pattern: w.pattern },
        sets,
      ),
    );
    const state: SavedState =
      prs.size && top
        ? {
            savedPr: {
              movement: data.movement(w.movementId)?.name ?? "Lift",
              label: `${top.reps} × ${fmtW(top.weightKg, w.unit)}`,
            },
          }
        : {};
    s.end();
    navigate(BASE, { state, replace: true });
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="glass-thick flex gap-3 rounded-[26px] p-4.5">
        <div className="flex flex-1 flex-col gap-0.5">
          <span className="text-[13px] font-semibold text-muted">{data.movement(w.movementId)?.name}</span>
          <span className="text-[28px] font-bold tracking-tight">{findPattern(w.pattern)?.name ?? "Workout"}</span>
          <span className="text-[13px] text-muted">
            {sets.length} sets · {minutes} min{top ? ` · top ${top.reps} × ${fmtW(top.weightKg, w.unit)}` : ""}
          </span>
        </div>
        {prs.size > 0 && (
          <span className="flex h-fit items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-on-accent">
            <Trophy className="size-3.5" /> PR
          </span>
        )}
      </section>

      <section className="flex flex-col gap-2.5">
        <SectionLabel>What you actually did</SectionLabel>
        <SetRows rows={current} unit={w.unit} basisKg={w.basisKg} onChange={setRows} showDone />
        <p className="px-1 text-xs text-muted">
          Change reps or weight if a set went differently; untick a set you missed.
        </p>
      </section>

      {data.settings.askEffort && <EffortPicker value={rpe} onChange={setRpe} assumedRir={data.settings.assumedRir} />}
      {topEstimate && top && (
        <section className="glass flex flex-col gap-1.5 rounded-[24px] p-4">
          <p className="flex items-baseline justify-between">
            <span className="text-sm text-muted">Estimated 1RM from today</span>
            <span className="text-2xl font-bold">{fmtW(topEstimate.kg, w.unit)}</span>
          </p>
          <p className="text-[13px] text-muted">
            {topEstimate.repsLeft > 0
              ? `${top.reps} reps with about ${topEstimate.repsLeft} left counts like a ${top.reps + topEstimate.repsLeft}-rep max set.`
              : `Counted as a ${top.reps}-rep max set.`}
            {topEstimate.kind === "easy" ? " Easy days show as faint dots and don't pull your trend down." : ""}
          </p>
        </section>
      )}

      <TextField
        label="Notes"
        hideLabel
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Notes: felt fast, belt on the last wave…"
      />

      <Button className="h-14 text-[17px] font-bold" onClick={save} disabled={!sets.length}>
        Save workout
      </Button>
      <Button
        variant="plain"
        onClick={() => {
          if (confirm("Discard this workout without saving?")) {
            s.end();
            navigate(BASE, { replace: true });
          }
        }}
      >
        Discard
      </Button>
    </div>
  );
}
