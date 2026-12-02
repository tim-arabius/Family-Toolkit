import { useState } from "react";
import { Link } from "react-router";
import { ChevronRight } from "lucide-react";
import { Card, Checkbox, SectionLabel } from "@/ui";
import { useLifting } from "../data";
import { formulas, type Formula } from "../lib/oneRepMax";
import { standardBars, standardPlates } from "../lib/plates";
import { BASE } from "../model";
import { formatClock } from "../lib/interval";
import { formatNumber, fromKg, toKg, type Unit } from "../lib/units";
import { Segmented } from "../components/Segmented";
import { PillButton } from "../components/PillButton";
import { SwitchRow } from "@/components/Switch";

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 px-4 py-3.5">
      <div className="flex flex-col gap-0.5">
        <span className="text-[15px] font-semibold">{label}</span>
        {hint && <span className="text-[13px] text-muted">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

export function SettingsScreen() {
  const { settings, updateSettings, records, unitFor, movement } = useLifting();
  const unit = settings.unit;

  const togglePlate = (u: Unit, p: number) => {
    const key = u === "lb" ? "platesLb" : "platesKg";
    const cur = settings[key];
    const next = cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p].sort((a, b) => b - a);
    void updateSettings({ [key]: next });
  };

  const favorites = settings.favorites.flatMap((id) => {
    const m = movement(id);
    return m ? [m] : [];
  });

  return (
    <div className="flex flex-col gap-6 pb-6">
      <Link to={`${BASE}/lifts`} className="glass flex min-h-14 items-center justify-between rounded-card px-4">
        <span className="flex flex-col">
          <span className="text-[15px] font-semibold">Lifts &amp; favorites</span>
          <span className="text-[13px] text-muted">Star favorites, add your own lifts</span>
        </span>
        <ChevronRight className="size-5 text-muted" />
      </Link>

      <section className="flex flex-col gap-2.5">
        <SectionLabel>Units &amp; estimates</SectionLabel>
        <Card className="[&>*+*]:border-t [&>*+*]:border-hairline">
          <Row label="Show weights in">
            <Segmented
              label="Display unit"
              value={unit}
              options={[
                { value: "lb", label: "Pounds" },
                { value: "kg", label: "Kilograms" },
              ]}
              onChange={(u: Unit) => void updateSettings({ unit: u })}
            />
          </Row>
          <Row label="Estimated 1RM formula" hint={formulas[settings.formula].describe}>
            <Segmented
              label="Formula"
              value={settings.formula}
              options={(Object.keys(formulas) as Formula[]).map((f) => ({
                value: f,
                label: formulas[f].label,
              }))}
              onChange={(f: Formula) => void updateSettings({ formula: f })}
            />
          </Row>
          <Row
            label="Sets you don't rate: assume this many reps left"
            hint="Most working sets stop 2–3 reps short of failure. 0 treats every set as a max set (the old way). Applies to all your past logs too."
          >
            <Segmented
              label="Assumed reps left"
              value={settings.assumedRir}
              options={[0, 1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
              onChange={(n: number) => void updateSettings({ assumedRir: n })}
            />
          </Row>
          <div className="px-3">
            <SwitchRow
              label="Ask how hard the last set was"
              sub="On the workout-done and log screens. One tap, or skip it"
              checked={settings.askEffort}
              onChange={(v) => void updateSettings({ askEffort: v })}
            />
          </div>
          <div className="px-3">
            <SwitchRow
              label="% sets only count when rated"
              sub="Skip unrated sets that have a % of 1RM. The app fills in a % for most logs, so with this on, most unrated sets stop counting"
              checked={settings.percentNeedsRating}
              onChange={(v) => void updateSettings({ percentNeedsRating: v })}
            />
          </div>
        </Card>
      </section>

      <section className="flex flex-col gap-2.5">
        <SectionLabel>Timer</SectionLabel>
        <Card className="[&>*+*]:border-t [&>*+*]:border-hairline">
          <Row label="Default interval" hint="Starting value for planned workouts and the timer">
            <Segmented
              label="Default interval"
              value={settings.restSeconds}
              options={[60, 90, 120, 150, 180].map((p) => ({
                value: p,
                label: formatClock(p),
              }))}
              onChange={(s: number) => void updateSettings({ restSeconds: s })}
            />
          </Row>
          {(
            [
              ["restSound", "Beep at each new set or round"],
              ["restVibrate", "Vibrate at each new set or round"],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="flex items-center justify-between gap-3 py-1 pr-2 pl-4">
              <span className="text-[15px] font-semibold">{label}</span>
              <Checkbox
                label={label}
                checked={settings[key]}
                onChange={() => void updateSettings({ [key]: !settings[key] })}
              />
            </div>
          ))}
        </Card>
      </section>

      <section className="flex flex-col gap-2.5">
        <SectionLabel>Bar &amp; plates</SectionLabel>
        <Card className="[&>*+*]:border-t [&>*+*]:border-hairline">
          <Row label="Plates in your gym">
            <Segmented
              label="Plate set"
              value={settings.plateUnit}
              options={[
                { value: "lb", label: "lb plates" },
                { value: "kg", label: "kg plates" },
              ]}
              onChange={(u: Unit) => void updateSettings({ plateUnit: u })}
            />
          </Row>
          <Row label="Bar">
            <div className="flex flex-wrap gap-2">
              <Segmented
                label="lb bar"
                value={settings.barLb}
                options={standardBars.lb.map((b) => ({
                  value: b,
                  label: `${b} lb`,
                }))}
                onChange={(b: number) => void updateSettings({ barLb: b })}
              />
              <Segmented
                label="kg bar"
                value={settings.barKg}
                options={standardBars.kg.map((b) => ({
                  value: b,
                  label: `${b} kg`,
                }))}
                onChange={(b: number) => void updateSettings({ barKg: b })}
              />
            </div>
          </Row>
          <Row label="Collars" hint="Competition kg collars weigh 2.5 kg each">
            <Segmented
              label="Collars"
              value={settings.collarKg}
              options={[
                { value: 0, label: "None / spring" },
                { value: 2.5, label: "2.5 kg each" },
              ]}
              onChange={(c: number) => void updateSettings({ collarKg: c })}
            />
          </Row>
          {(["lb", "kg"] as const).map((u) => (
            <Row key={u} label={`Available ${u} plates`} hint="Tap to turn a plate on or off">
              <div className="flex flex-wrap gap-1.5">
                {[...new Set([...(u === "lb" ? [55] : []), ...standardPlates[u], ...(u === "kg" ? [1.25] : [1.25])])]
                  .sort((a, b) => b - a)
                  .map((p) => (
                    <PillButton
                      key={p}
                      selected={(u === "lb" ? settings.platesLb : settings.platesKg).includes(p)}
                      onClick={() => togglePlate(u, p)}
                    >
                      {formatNumber(p, 2)}
                    </PillButton>
                  ))}
              </div>
            </Row>
          ))}
        </Card>
      </section>

      <section className="flex flex-col gap-2.5">
        <SectionLabel>Known 1RMs</SectionLabel>
        <p className="px-1 text-[13px] text-muted">
          For your favorite lifts you haven’t logged a max for yet. Percentages use the heavier of this and your log.
        </p>
        <Card className="[&>*+*]:border-t [&>*+*]:border-hairline">
          {favorites.map((m) => (
            <ManualOneRm
              key={m.id}
              id={m.id}
              name={m.name}
              unit={unitFor(m.id)}
              loggedKg={records.get(m.id)?.heaviest.weightKg}
            />
          ))}
        </Card>
      </section>
    </div>
  );
}

function ManualOneRm({ id, name, unit, loggedKg }: { id: string; name: string; unit: Unit; loggedKg?: number }) {
  const { settings, updateSettings } = useLifting();
  const stored = settings.manualOneRmKg[id];
  const [text, setText] = useState(stored ? formatNumber(fromKg(stored, unit)) : "");

  const commit = () => {
    const v = parseFloat(text);
    const next = { ...settings.manualOneRmKg };
    if (Number.isFinite(v) && v > 0) next[id] = toKg(v, unit);
    else delete next[id];
    void updateSettings({ manualOneRmKg: next });
  };

  return (
    <div className="flex items-center gap-3 px-4 py-2">
      <label htmlFor={`1rm-${id}`} className="flex flex-1 flex-col">
        <span className="text-[15px]">{name}</span>
        {loggedKg && (
          <span className="text-xs text-muted">
            Logged max {formatNumber(fromKg(loggedKg, unit))} {unit}
          </span>
        )}
      </label>
      <input
        id={`1rm-${id}`}
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        placeholder="—"
        className="glass-thin h-10 w-24 rounded-full px-3 text-right text-[15px] outline-none focus:border-accent"
      />
      <span className="w-5 text-[13px] text-muted">{unit}</span>
    </div>
  );
}
