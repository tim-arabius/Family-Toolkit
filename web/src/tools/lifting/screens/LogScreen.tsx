import { useMemo, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { Trophy } from "lucide-react";
import { Button, TextField } from "@/ui";
import { oneRmBasisKg, percentToWeight, useLifting, weightToPercent } from "../data";
import { formulas, RELIABLE_REP_LIMIT } from "../lib/oneRepMax";
import { detectPrs, expandEntries, repsLeft, setEstimate, type PrKind } from "../lib/records";
import { EffortPicker } from "../components/EffortPicker";
import { findPattern, type PatternId, type PatternParams as Params } from "../lib/patterns";
import { PatternPicker } from "../components/PatternPicker";
import { PatternParams } from "../components/PatternParams";
import { SetRows, type SetRow } from "../components/SetRows";
import { rowsFromPattern, rowsFromSets, rowsToSets } from "../plan";
import { Card } from "@/ui";
import { formatNumber, fromKg, otherUnit, toKg, type Unit } from "../lib/units";
import { BASE, entryFromSets, estimateOptions, type Entry } from "../model";
import { MovementPicker } from "../components/MovementPicker";
import { Segmented } from "../components/Segmented";
import { Stepper } from "../components/Stepper";
import { BarLoadout } from "../components/BarLoadout";
import { fmtW } from "../format";
import type { SavedState } from "./HistoryScreen";

const todayInput = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const prLabel: Record<PrKind, string> = {
  heaviest: "Heaviest ever",
  e1rm: "Best estimated 1RM",
  repMax: "Rep max",
};

export function LogScreen() {
  const data = useLifting();
  const { settings } = data;
  const navigate = useNavigate();
  const repeat = (useLocation().state as { repeat?: Entry } | null)?.repeat;

  const [movementId, setMovementId] = useState(repeat?.movementId ?? data.entries[0]?.movementId ?? "back-squat");
  const [sets, setSets] = useState(repeat?.sets ?? 5);
  const [reps, setReps] = useState(repeat?.reps ?? 5);
  const [unit, setUnit] = useState<Unit>(repeat?.unit ?? data.unitFor(movementId));
  const [weightText, setWeightText] = useState(repeat ? formatNumber(fromKg(repeat.weightKg, repeat.unit)) : "");
  const [pctText, setPctText] = useState(repeat?.percent ? formatNumber(repeat.percent) : "");
  const [rpe, setRpe] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(todayInput());
  const [saving, setSaving] = useState(false);

  const basisKg = oneRmBasisKg(data, movementId, "max");
  const weight = parseFloat(weightText);
  const weightKg = Number.isFinite(weight) && weight > 0 ? toKg(weight, unit) : 0;
  const opts = estimateOptions(settings);
  const e1rmKg = setEstimate({ weightKg, reps, rpe, percent: null }, opts)?.kg ?? 0;
  const left = rpe !== null ? repsLeft(rpe) : settings.assumedRir;
  const performedAt = useMemo(() => {
    const [y, m, d] = date.split("-").map(Number);
    const now = new Date();
    const picked = new Date(y ?? now.getFullYear(), (m ?? 1) - 1, d ?? 1, now.getHours(), now.getMinutes());
    return picked.getTime();
  }, [date]);
  const previous = useMemo(() => expandEntries(data.entries), [data.entries]);
  const prs = weightKg ? detectPrs({ movementId, performedAt, sets, reps, weightKg, rpe }, previous, opts) : [];

  // Pattern mode: one editable row per set, pre-filled from the pattern and your 1RM.
  const [patternId, setPatternId] = useState<PatternId | null>(
    repeat?.setDetails.length ? ((findPattern(repeat.pattern)?.id ?? "straight") as PatternId) : null,
  );
  const [params, setParams] = useState<Partial<Record<PatternId, Params>>>({});
  const def = findPattern(patternId);
  const p = patternId ? (params[patternId] ?? def?.defaults ?? {}) : {};
  const planKey = JSON.stringify([movementId, patternId, p, basisKg, unit]);
  const [edited, setEdited] = useState<{ key: string; rows: SetRow[] } | null>(() =>
    repeat?.setDetails.length ? { key: "repeat", rows: rowsFromSets(repeat.setDetails, repeat.unit) } : null,
  );
  const generated = def ? rowsFromPattern(def, p, basisKg, unit, settings) : [];
  const rows = edited && (edited.key === planKey || edited.key === "repeat") ? edited.rows : generated;
  const patternSets = def ? rowsToSets(rows, unit, basisKg) : [];
  const patternPrs = new Set(
    patternSets.flatMap((st) =>
      detectPrs(
        { movementId, performedAt, sets: 1, reps: st.reps, weightKg: st.weightKg, rpe, percent: st.percent },
        previous,
        opts,
      ),
    ),
  );
  const top = patternSets.length ? patternSets.reduce((a, b) => (b.weightKg > a.weightKg ? b : a)) : null;
  const volumeKg = patternSets.reduce((v, st) => v + st.reps * st.weightKg, 0);
  const bestE1rm = patternSets.reduce((m, st) => Math.max(m, setEstimate({ ...st, rpe }, opts)?.kg ?? 0), 0);
  const movementName = data.movement(movementId)?.name ?? movementId;

  const onWeight = (text: string) => {
    setWeightText(text);
    const w = parseFloat(text);
    setPctText(basisKg && Number.isFinite(w) && w > 0 ? formatNumber(weightToPercent(w, unit, basisKg)) : "");
  };
  const onPct = (text: string) => {
    setPctText(text);
    const p = parseFloat(text);
    if (basisKg && Number.isFinite(p) && p > 0)
      setWeightText(formatNumber(percentToWeight(basisKg, p, unit, settings)));
  };
  const onMovement = (id: string) => {
    setMovementId(id);
    // Switch to the unit this lift is usually logged in (kg for Olympic lifts, say).
    const u = data.entries.some((e) => e.movementId === id) ? data.unitFor(id) : unit;
    setUnit(u);
    const b = oneRmBasisKg(data, id, "max");
    const p = parseFloat(pctText);
    if (b && Number.isFinite(p) && p > 0) setWeightText(formatNumber(percentToWeight(b, p, u, settings)));
    else if (weightKg) {
      setWeightText(formatNumber(fromKg(weightKg, u)));
      setPctText(b ? formatNumber((weightKg / b) * 100) : "");
    } else setPctText("");
  };
  const onUnit = (u: Unit) => {
    if (u === unit) return;
    if (weightKg) setWeightText(formatNumber(fromKg(weightKg, u)));
    setUnit(u);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (def) {
      if (!patternSets.length) return;
      setSaving(true);
      void data.addEntry(
        entryFromSets({ movementId, performedAt, unit, rpe, notes: notes.trim(), pattern: def.id }, patternSets),
      );
      const st: SavedState =
        patternPrs.size && top
          ? { savedPr: { movement: movementName, label: `${top.reps} × ${fmtW(top.weightKg, unit)}` } }
          : {};
      navigate(BASE, { state: st, replace: true });
      return;
    }
    if (!weightKg) return;
    setSaving(true);
    const pct = parseFloat(pctText);
    const entry: Omit<Entry, "createdAt"> = {
      movementId,
      performedAt,
      sets,
      reps,
      weightKg,
      unit,
      percent: Number.isFinite(pct) && pct > 0 ? pct : null,
      rpe,
      notes: notes.trim(),
      pattern: null,
      setDetails: [],
    };
    // Don't wait for the server: Firestore applies the write locally at once (works offline).
    void data.addEntry(entry);
    const state: SavedState = prs.length
      ? {
          savedPr: {
            movement: movementName,
            label: `${prLabel[prs[0] ?? "heaviest"]} · ${reps} × ${fmtW(weightKg, settings.unit)}`,
          },
        }
      : {};
    navigate(BASE, { state, replace: true });
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-2">
        <span className="px-1 text-[13px] font-semibold text-muted">Movement</span>
        <MovementPicker value={movementId} onChange={onMovement} />
        <span className="px-1 text-[13px] text-muted">
          {basisKg
            ? `1RM ${fmtW(basisKg, unit)}`
            : "No 1RM yet: log a heavy single or set one in lifting settings to use %."}
        </span>
      </div>

      <section className="flex flex-col gap-2.5">
        <span className="px-1 text-[13px] font-semibold text-muted">Pattern</span>
        <PatternPicker value={patternId} onChange={setPatternId} includeSimple />
      </section>

      {def ? (
        <>
          <Card className="flex flex-col gap-3 p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold">{def.name}</h2>
              <Segmented
                label="Unit"
                value={unit}
                options={[
                  { value: "lb", label: "lb" },
                  { value: "kg", label: "kg" },
                ]}
                onChange={onUnit}
              />
            </div>
            <PatternParams
              key={patternId}
              def={def}
              value={p}
              onChange={(v) => setParams({ ...params, [def.id]: v })}
            />
            <p className="text-xs text-muted">
              {basisKg
                ? `Pre-filled from your 1RM (${fmtW(basisKg, unit)}). Type the weight you actually used for each set.`
                : "No 1RM logged for this lift yet: type the weight you used for each set."}
            </p>
          </Card>
          <SetRows rows={rows} unit={unit} basisKg={basisKg} onChange={(r) => setEdited({ key: planKey, rows: r })} />
          <section aria-live="polite" className="glass-thick flex flex-col gap-2 rounded-[26px] p-4.5">
            <div className="flex items-end justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-[13px] font-semibold text-muted">Top set</span>
                <span className="text-[34px] leading-none font-bold tracking-[-0.03em]">
                  {top ? `${top.reps} × ${fmtW(top.weightKg, unit)}` : "—"}
                </span>
              </div>
              {patternPrs.size > 0 && (
                <span className="flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-on-accent">
                  <Trophy className="size-3.5" /> PR
                </span>
              )}
            </div>
            <span className="text-[13px] text-muted">
              {patternSets.length} sets · {formatNumber(fromKg(volumeKg, unit), 0)} {unit} total volume
              {bestE1rm ? ` · best est. 1RM ${fmtW(bestE1rm, unit)}` : ""}
            </span>
          </section>
        </>
      ) : (
        <>
          <div className="flex gap-3">
            <Stepper label="Sets" value={sets} onChange={setSets} />
            <Stepper label="Reps" value={reps} onChange={setReps} />
          </div>

          <div className="flex gap-3">
            <div className="glass flex min-w-0 flex-3 flex-col gap-2 rounded-card p-3.5 focus-within:border-accent">
              <label htmlFor="weight" className="text-[13px] font-semibold text-muted">
                Weight
              </label>
              <div className="flex items-baseline gap-1.5">
                <input
                  id="weight"
                  inputMode="decimal"
                  required
                  value={weightText}
                  onChange={(e) => onWeight(e.target.value)}
                  placeholder="0"
                  className="w-full min-w-0 bg-transparent text-[30px] font-bold tracking-tight outline-none focus-visible:outline-none"
                />
                <span className="text-[15px] font-semibold text-muted">{unit}</span>
              </div>
              <Segmented
                label="Unit"
                value={unit}
                options={[
                  { value: "lb", label: "lb" },
                  { value: "kg", label: "kg" },
                ]}
                onChange={onUnit}
              />
            </div>
            <div className="glass flex min-w-0 flex-2 flex-col gap-2 rounded-card p-3.5 focus-within:border-accent">
              <label htmlFor="pct" className="text-[13px] font-semibold text-muted">
                % of 1RM
              </label>
              <div className="flex items-baseline gap-1">
                <input
                  id="pct"
                  inputMode="decimal"
                  value={pctText}
                  disabled={!basisKg}
                  onChange={(e) => onPct(e.target.value)}
                  placeholder="—"
                  className="w-full min-w-0 bg-transparent text-[30px] font-bold tracking-tight outline-none focus-visible:outline-none disabled:opacity-50"
                />
                <span className="text-[15px] font-semibold text-muted">%</span>
              </div>
              <span className="text-xs leading-snug text-muted">
                {basisKg ? `of ${fmtW(basisKg, unit)}` : "needs a 1RM"}
              </span>
            </div>
          </div>

          <section aria-live="polite" className="glass-thick flex flex-col gap-2.5 rounded-[26px] p-4.5">
            <div className="flex items-end justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-[13px] font-semibold text-muted">Estimated 1RM</span>
                <span className="text-[40px] leading-none font-bold tracking-[-0.03em]">
                  {weightKg ? fmtW(e1rmKg, unit) : "—"}
                </span>
              </div>
              {weightKg > 0 && <span className="pb-1.5 text-sm text-muted">≈ {fmtW(e1rmKg, otherUnit(unit))}</span>}
            </div>
            <span className="text-[13px] text-muted">
              {reps === 1 && left === 0
                ? "A max single is your actual 1RM for the day."
                : `${left > 0 ? `${reps} reps + about ${left} left = a ${reps + left}-rep max. ` : ""}${formulas[settings.formula].label}: ${formulas[settings.formula].describe}${
                    reps + left > RELIABLE_REP_LIMIT ? ". Estimates get unreliable above 10 reps." : ""
                  }`}
            </span>
            {prs.length > 0 && (
              <div className="flex items-center gap-2.5 rounded-[18px] border border-accent/45 bg-accent/18 px-3.5 py-2.5">
                <Trophy className="size-4 shrink-0 text-accent" aria-hidden="true" />
                <span className="text-sm font-semibold">{prs.map((k) => prLabel[k]).join(" · ")}</span>
              </div>
            )}
          </section>

          {weightKg > 0 && (
            <section className="glass flex flex-col gap-2 rounded-[26px] p-4" aria-label="Bar loading">
              <h2 className="text-[13px] font-semibold text-muted">Load the bar</h2>
              <BarLoadout targetKg={weightKg} />
            </section>
          )}
        </>
      )}

      {settings.askEffort && (
        <EffortPicker
          value={rpe}
          onChange={setRpe}
          assumedRir={settings.assumedRir}
          title={patternId ? "How hard was the last set?" : "How hard was it?"}
        />
      )}

      <div className="flex gap-3">
        <TextField
          label="Date"
          type="date"
          value={date}
          max={todayInput()}
          onChange={(e) => setDate(e.target.value)}
          className="w-[170px]"
        />
        <TextField
          label="Notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Belt, felt fast…"
          className="flex-1"
        />
      </div>

      <Button
        type="submit"
        disabled={(def ? !patternSets.length : !weightKg) || saving}
        className="mt-1 h-14 text-[17px] font-bold"
      >
        Save lift
      </Button>
    </form>
  );
}
