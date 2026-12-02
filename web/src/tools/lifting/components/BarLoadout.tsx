import { useLifting } from "../data";
import type { LiftingSettings } from "../model";
import { countPlates, loadBar, planLoads } from "../lib/plates";
import { formatNumber, fromKg, otherUnit, toKg } from "../lib/units";
import { fmtW } from "../format";
import { BarDiagram, PlateLegend } from "./BarDiagram";

/**
 * "How do I load this?": the bar graphic with labelled plates, the per-side
 * list and how close it gets, using the plates, bar and collars from settings.
 */
export function loadFor(settings: LiftingSettings, targetKg: number) {
  const unit = settings.plateUnit;
  const bar = unit === "lb" ? settings.barLb : settings.barKg;
  const collar = fromKg(settings.collarKg, unit);
  const load = loadBar(fromKg(targetKg, unit), {
    unit,
    plates: unit === "lb" ? settings.platesLb : settings.platesKg,
    bar,
    collar,
  });
  return { unit, bar, collar, load };
}

/**
 * Loads for every set of a workout, planned together so going from one set to the next is the
 * fewest plate moves (add a 10 rather than swap a 25 for a 35) without extra plate sizes.
 */
export function loadsFor(settings: LiftingSettings, weightsKg: number[]) {
  const unit = settings.plateUnit;
  const bar = unit === "lb" ? settings.barLb : settings.barKg;
  const collar = fromKg(settings.collarKg, unit);
  const loads = planLoads(
    weightsKg.map((kg) => fromKg(kg, unit)),
    { unit, plates: unit === "lb" ? settings.platesLb : settings.platesKg, bar, collar },
  );
  return loads.map((load) => ({ unit, bar, collar, load }));
}

export function BarLoadout({
  targetKg,
  planned,
}: {
  targetKg: number;
  /** A load already planned with the rest of the workout (loadsFor); otherwise the fewest plates. */
  planned?: ReturnType<typeof loadFor>;
}) {
  const { settings } = useLifting();
  const { unit, bar, collar, load } = planned ?? loadFor(settings, targetKg);
  const perSideText = load.perSide.length
    ? `${load.perSide.map((p) => formatNumber(p, 2)).join(" + ")} ${unit}`
    : "nothing, just the bar";

  return (
    <div className="flex flex-col gap-2.5">
      <BarDiagram
        perSide={load.perSide}
        unit={unit}
        bar={bar}
        collar={collar}
        label={`Barbell loaded to ${formatNumber(load.loaded, 2)} ${unit}: ${perSideText} on each side`}
      />
      <span className="text-[15px] font-semibold">Each side: {perSideText}</span>
      {load.perSide.length > 0 && <PlateLegend counts={countPlates(load.perSide)} unit={unit} />}
      <span className="text-[13px] text-muted">
        {load.exact
          ? `Loads exactly ${formatNumber(load.loaded, 2)} ${unit}.`
          : `Closest you can load: ${formatNumber(load.loaded, 2)} ${unit} (${fmtW(toKg(load.loaded, unit), otherUnit(unit))}), ${formatNumber(
              Math.abs(load.diff),
              2,
            )} ${unit} ${load.diff > 0 ? "over" : "under"} target.`}
      </span>
    </div>
  );
}
