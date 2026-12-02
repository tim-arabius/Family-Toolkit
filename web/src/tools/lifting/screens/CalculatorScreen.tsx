import { useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { IconButton, SectionLabel } from "@/ui";
import { oneRmBasisKg, quickMovements, useLifting, type OneRmSource } from "../data";
import { standardBars } from "../lib/plates";
import { formatNumber, fromKg, otherUnit, toKg, type Unit } from "../lib/units";
import { SectionNav } from "../components/SectionNav";
import { PillButton } from "../components/PillButton";
import { Segmented } from "../components/Segmented";
import { BarLoadout } from "../components/BarLoadout";
import { fmtW } from "../format";

const PRESETS = [50, 60, 65, 70, 75, 80, 85, 90, 95, 100];
const TABLE = [40, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 105];

export function CalculatorScreen() {
  const data = useLifting();
  const { settings, updateSettings } = data;

  // Lifts you have a 1RM for come first.
  const lifts = useMemo(() => {
    const quick = quickMovements(data, 10);
    const has = (id: string) => oneRmBasisKg(data, id, "max") !== null;
    return [...quick.filter((m) => has(m.id)), ...quick.filter((m) => !has(m.id))];
  }, [data]);

  const [movementId, setMovementId] = useState(lifts[0]?.id ?? "back-squat");
  const unit = data.unitFor(movementId);
  const [source, setSource] = useState<OneRmSource>("max");
  const [pct, setPct] = useState(70);
  // The 1RM field shows your recorded 1RM; typing overrides it until the lift, source or unit changes.
  const recordedKg = oneRmBasisKg(data, movementId, source);
  const basisKey = `${movementId}|${source}|${unit}`;
  const [override, setOverride] = useState<{ key: string; text: string } | null>(null);
  const basisText =
    override?.key === basisKey ? override.text : recordedKg ? formatNumber(fromKg(recordedKg, unit)) : "";
  const setBasisText = (text: string) => setOverride({ key: basisKey, text });

  const basis = parseFloat(basisText);
  const basisKg = Number.isFinite(basis) && basis > 0 ? toKg(basis, unit) : 0;
  const targetKg = (basisKg * pct) / 100;

  const plateUnit = settings.plateUnit;
  const bar = plateUnit === "lb" ? settings.barLb : settings.barKg;

  return (
    <div className="flex flex-col gap-4">
      <SectionNav />

      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
        {lifts.map((m) => (
          <PillButton key={m.id} selected={m.id === movementId} onClick={() => setMovementId(m.id)}>
            {m.name}
          </PillButton>
        ))}
      </div>

      <section className="glass flex flex-col gap-3.5 rounded-card p-4">
        <div className="flex items-end justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor="basis" className="text-[13px] font-semibold text-muted">
              1RM {recordedKg ? "(from your log, editable)" : "(enter yours)"}
            </label>
            <div className="flex items-baseline gap-1.5">
              <input
                id="basis"
                inputMode="decimal"
                value={basisText}
                onChange={(e) => setBasisText(e.target.value)}
                placeholder="0"
                className="w-24 min-w-0 bg-transparent text-2xl font-bold tracking-tight outline-none focus-visible:underline focus-visible:outline-none"
              />
              <span className="text-[15px] font-semibold text-muted">{unit}</span>
            </div>
          </div>
          <Segmented
            label="1RM source"
            value={source}
            options={[
              { value: "max", label: "Max" },
              { value: "estimate", label: "Est." },
            ]}
            onChange={setSource}
          />
        </div>

        <div className="flex items-center justify-between">
          <IconButton label="Decrease percentage" onClick={() => setPct((p) => Math.max(5, p - 2.5))}>
            <Minus className="size-5" />
          </IconButton>
          <span className="text-[52px] font-bold tracking-[-0.04em] tabular-nums" aria-live="polite">
            {formatNumber(pct)}%
          </span>
          <IconButton label="Increase percentage" onClick={() => setPct((p) => Math.min(150, p + 2.5))}>
            <Plus className="size-5" />
          </IconButton>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {PRESETS.map((p) => (
            <PillButton key={p} selected={pct === p} fill onClick={() => setPct(p)}>
              {p}%
            </PillButton>
          ))}
        </div>
      </section>

      <section className="glass-thick flex flex-col gap-3.5 rounded-[26px] p-4.5" aria-live="polite">
        <div className="flex items-end justify-between">
          <div className="flex flex-col gap-0.5">
            <span className="text-[13px] font-semibold text-muted">Target</span>
            <span className="text-[44px] leading-none font-bold tracking-[-0.03em]">
              {basisKg ? fmtW(targetKg, unit) : "—"}
            </span>
          </div>
          {basisKg > 0 && <span className="pb-1.5 text-[15px] text-muted">≈ {fmtW(targetKg, otherUnit(unit))}</span>}
        </div>

        {basisKg > 0 && <BarLoadout targetKg={targetKg} />}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-hairline pt-3">
          <span className="text-[13px] text-muted">Plates</span>
          <Segmented
            label="Plate set"
            value={plateUnit}
            options={[
              { value: "lb", label: "lb" },
              { value: "kg", label: "kg" },
            ]}
            onChange={(u: Unit) => void updateSettings({ plateUnit: u })}
          />
          <span className="text-[13px] text-muted">Bar</span>
          <Segmented
            label="Bar weight"
            value={bar}
            options={standardBars[plateUnit].map((b) => ({ value: b, label: String(b) }))}
            onChange={(b: number) => void updateSettings(plateUnit === "lb" ? { barLb: b } : { barKg: b })}
          />
        </div>
      </section>

      {basisKg > 0 && (
        <section className="flex flex-col gap-2.5">
          <SectionLabel>Percentage table</SectionLabel>
          <ul className="glass rounded-[26px] px-1 py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
            {TABLE.map((p) => (
              <li key={p} className={`mx-1 ${p === pct ? "rounded-[14px] bg-accent/14" : ""}`}>
                <button
                  type="button"
                  onClick={() => setPct(p)}
                  className="flex min-h-11 w-full items-center gap-3 px-3 text-left"
                >
                  <span className="w-13 text-[15px] font-bold">{p}%</span>
                  <span className="flex-1 text-[15px]">{fmtW((basisKg * p) / 100, unit)}</span>
                  <span className="text-[13px] text-muted">{fmtW((basisKg * p) / 100, otherUnit(unit))}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
