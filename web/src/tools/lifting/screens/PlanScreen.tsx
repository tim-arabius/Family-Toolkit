import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Play } from "lucide-react";
import { Button, Card, SectionLabel } from "@/ui";
import { oneRmBasisKg, useLifting } from "../data";
import { formatClock } from "../lib/interval";
import { findPattern, type PatternId, type PatternParams as Params } from "../lib/patterns";
import { formatNumber, fromKg, toKg } from "../lib/units";
import { BASE } from "../model";
import { rowsFromPattern, rowsToSets } from "../plan";
import { useSession } from "../session";
import { MovementPicker } from "../components/MovementPicker";
import { PatternPicker } from "../components/PatternPicker";
import { PatternParams } from "../components/PatternParams";
import { SetRows, type SetRow } from "../components/SetRows";
import { IntervalPicker } from "../components/IntervalPicker";

/** Path 1: plan a workout from a pattern, then run it on an interval timer. */
export function PlanScreen() {
  const data = useLifting();
  const { settings } = data;
  const session = useSession();
  const navigate = useNavigate();

  const [movementId, setMovementId] = useState(data.entries[0]?.movementId ?? "back-squat");
  const unit = data.unitFor(movementId);
  const [patternId, setPatternId] = useState<PatternId>("wave");
  const [params, setParams] = useState<Partial<Record<PatternId, Params>>>({});
  const [basisEdit, setBasisEdit] = useState<{ key: string; text: string } | null>(null);
  const [edited, setEdited] = useState<{ key: string; rows: SetRow[] } | null>(null);
  const [interval, setIntervalSec] = useState(settings.restSeconds);

  const def = findPattern(patternId)!;
  const p = params[patternId] ?? def.defaults;
  const recordedKg = oneRmBasisKg(data, movementId, "max");
  const basisKey = `${movementId}|${unit}`;
  const basisText =
    basisEdit?.key === basisKey ? basisEdit.text : recordedKg ? formatNumber(fromKg(recordedKg, unit)) : "";
  const basisNum = parseFloat(basisText);
  const basisKg = Number.isFinite(basisNum) && basisNum > 0 ? toKg(basisNum, unit) : null;

  // Rows follow the pattern until you edit one; changing lift, pattern, numbers or 1RM regenerates them.
  const planKey = JSON.stringify([movementId, patternId, p, basisKg, unit]);
  const generated = useMemo(() => rowsFromPattern(def, p, basisKg, unit, settings), [def, p, basisKg, unit, settings]);
  const rows = edited?.key === planKey ? edited.rows : generated;
  const sets = rowsToSets(rows, unit, basisKg);
  const ready = sets.length > 0 && sets.length === rows.length;

  const start = () => {
    if (session.session && session.status !== "done" && !confirm("Replace the workout or timer that's running?"))
      return;
    session.startWorkout(
      {
        movementId,
        pattern: patternId,
        params: p,
        basisKg,
        unit,
        sets: sets.map((s) => ({ reps: s.reps, percent: s.percent, weightKg: s.weightKg })),
      },
      interval,
    );
    navigate(`${BASE}/workout`);
  };

  return (
    <div className="flex flex-col gap-4">
      <MovementPicker value={movementId} onChange={setMovementId} />

      <label
        htmlFor="plan-basis"
        className="glass flex items-center justify-between gap-3 rounded-card px-4 py-3 focus-within:border-accent"
      >
        <span className="flex flex-col">
          <span className="text-[13px] font-semibold text-muted">Your 1RM</span>
          <span className="text-xs text-muted">
            {recordedKg ? "From your log; edit for today" : "Not logged yet; enter it"}
          </span>
        </span>
        <span className="flex items-baseline gap-1">
          <input
            id="plan-basis"
            inputMode="decimal"
            value={basisText}
            placeholder="0"
            onChange={(e) => setBasisEdit({ key: basisKey, text: e.target.value })}
            className="w-24 bg-transparent text-right text-2xl font-bold outline-none focus-visible:outline-none"
          />
          <span className="text-[15px] font-semibold text-muted">{unit}</span>
        </span>
      </label>

      <section className="flex flex-col gap-2.5">
        <SectionLabel>Pattern</SectionLabel>
        <PatternPicker
          value={patternId}
          onChange={(id) => {
            if (!id) return;
            setPatternId(id);
            setIntervalSec(findPattern(id)?.suggestedInterval ?? settings.restSeconds);
          }}
        />
      </section>

      <Card className="flex flex-col gap-3 p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[15px] font-bold">{def.name}</h2>
          <span className="text-[13px] text-muted">{rows.length} sets</span>
        </div>
        <PatternParams key={patternId} def={def} value={p} onChange={(v) => setParams({ ...params, [patternId]: v })} />
      </Card>

      <section className="flex flex-col gap-2.5">
        <SectionLabel>Sets (edit any row)</SectionLabel>
        <SetRows rows={rows} unit={unit} basisKg={basisKg} onChange={(r) => setEdited({ key: planKey, rows: r })} />
        {!basisKg && (
          <p className="px-1 text-[13px] text-muted">
            Enter your 1RM above to fill in the weights, or type them per set.
          </p>
        )}
      </section>

      <Card className="flex flex-col gap-2 p-4">
        <h2 className="text-[15px] font-bold">Interval</h2>
        <IntervalPicker value={interval} onChange={setIntervalSec} />
        <p className="text-[13px] text-muted">
          One set starts every {formatClock(interval)}; the timer restarts itself and moves to the next set.{" "}
          {rows.length} sets ≈ {Math.round((rows.length * interval) / 60)} min.
        </p>
      </Card>

      <Button className="h-14 text-[17px] font-bold" disabled={!ready} onClick={start}>
        <Play className="size-5" fill="currentColor" /> Start workout
      </Button>
    </div>
  );
}
