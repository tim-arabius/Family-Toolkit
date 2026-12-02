import { useMemo } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Trophy } from "lucide-react";
import { Card, EmptyState, SectionLabel } from "@/ui";
import { useLifting } from "../data";
import { e1rmSeries, expandEntries, setEstimate } from "../lib/records";
import { BASE, effortLabel, estimateOptions } from "../model";
import { SectionNav } from "../components/SectionNav";
import { PillButton } from "../components/PillButton";
import { E1rmChart } from "../components/E1rmChart";
import { fmtNum, fmtW, scheme, shortDate } from "../format";

export function PrsScreen() {
  const data = useLifting();
  const { records, settings, entries } = data;
  const navigate = useNavigate();

  // Lifts with records, most recently trained first.
  const lifts = useMemo(() => {
    const order: string[] = [];
    for (const e of entries) if (!order.includes(e.movementId)) order.push(e.movementId);
    return order.flatMap((id) => {
      const m = data.movement(id);
      return m ? [m] : [];
    });
  }, [entries, data]);

  const movementId = useParams().movementId ?? lifts[0]?.id;
  const rec = movementId ? records.get(movementId) : undefined;
  const movement = movementId ? data.movement(movementId) : undefined;
  const series = useMemo(
    () => (movementId ? e1rmSeries(expandEntries(entries), movementId, estimateOptions(settings)) : []),
    [entries, movementId, settings],
  );
  const history = entries.filter((e) => e.movementId === movementId);
  const unit = movementId ? data.unitFor(movementId) : settings.unit;

  return (
    <div className="flex flex-col gap-4">
      <SectionNav />

      {lifts.length === 0 ? (
        <EmptyState icon={Trophy} title="No PRs yet">
          Records appear here as soon as you log a lift.{" "}
          <Link to={`${BASE}/log`} className="text-ink underline">
            Log one now
          </Link>
          .
        </EmptyState>
      ) : (
        <>
          <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
            {lifts.map((m) => (
              <PillButton
                key={m.id}
                selected={m.id === movementId}
                onClick={() => navigate(`${BASE}/prs/${m.id}`, { replace: true })}
              >
                {m.name}
              </PillButton>
            ))}
          </div>

          {rec && movement && (
            <>
              <section className="glass-thick flex gap-3 rounded-[26px] p-4.5" aria-label={`${movement.name} records`}>
                <div className="flex flex-1 flex-col gap-0.5">
                  <span className="text-[13px] font-semibold text-muted">Heaviest</span>
                  <span className="text-4xl leading-tight font-bold tracking-[-0.03em]">
                    {fmtNum(rec.heaviest.weightKg, unit)} <span className="text-[17px] text-muted">{unit}</span>
                  </span>
                  <span className="text-xs text-muted">
                    {rec.heaviest.reps === 1 ? "single" : `× ${rec.heaviest.reps}`} ·{" "}
                    {shortDate(rec.heaviest.performedAt)}
                  </span>
                </div>
                <div className="w-px bg-white/12" />
                <div className="flex flex-1 flex-col gap-0.5">
                  <span className="text-[13px] font-semibold text-muted">Best est. 1RM</span>
                  <span className="text-4xl leading-tight font-bold tracking-[-0.03em]">
                    {fmtNum(rec.bestE1rm.e1rmKg, unit)} <span className="text-[17px] text-muted">{unit}</span>
                  </span>
                  <span className="text-xs text-muted">
                    {fmtW(rec.bestE1rm.weightKg, unit)} × {rec.bestE1rm.reps} · {shortDate(rec.bestE1rm.performedAt)}
                  </span>
                </div>
              </section>

              <section className="flex flex-col gap-2.5">
                <SectionLabel>Rep maxes</SectionLabel>
                <div className="grid grid-cols-3 gap-2">
                  {[...rec.repMaxes]
                    .sort(([a], [b]) => a - b)
                    .map(([reps, r]) => (
                      <div key={reps} className="glass-thin flex flex-col gap-0.5 rounded-[20px] p-3">
                        <span className="text-xs font-semibold text-muted">{reps}RM</span>
                        <span className="text-[22px] font-bold tracking-tight">{fmtNum(r.weightKg, unit)}</span>
                        <span className="text-[11px] text-muted">{shortDate(r.performedAt)}</span>
                      </div>
                    ))}
                </div>
              </section>

              {series.length > 1 && (
                <Card className="flex flex-col gap-2.5 p-4">
                  <div className="flex items-baseline justify-between">
                    <h2 className="text-[15px] font-semibold">Estimated 1RM</h2>
                    <span className="text-xs text-muted">{unit}</span>
                  </div>
                  <E1rmChart
                    title={`${movement.name} estimated 1RM`}
                    unit={unit}
                    points={series.map((p) => ({
                      day: p.day,
                      valueKg: p.e1rmKg,
                      trendKg: p.trendKg,
                      kind: p.kind,
                      detail: `${scheme(p.entry, unit)} · ${p.kind === "assumed" ? `assumed ${p.repsLeft} left` : `${effortLabel(p.entry.rpe)} · ${p.repsLeft} left`}`,
                    }))}
                  />
                  <div aria-hidden="true" className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full bg-accent" /> Rated
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full border-2 border-accent" /> Assumed {settings.assumedRir}{" "}
                      left
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full border-2 border-dashed border-accent/50" /> Easy day
                    </span>
                  </div>
                  <span className="text-xs text-muted">
                    The line is your best estimate from the last 4 weeks, so a light day doesn’t drag it down. Tap the
                    chart to see each day’s set.
                  </span>
                </Card>
              )}

              <section className="flex flex-col gap-2.5">
                <SectionLabel>History</SectionLabel>
                <ul className="glass rounded-[26px] px-1 py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
                  {history.map((e) => (
                    <li key={e.id} className="mx-1 flex items-center gap-3 px-3 py-3">
                      <span className="w-16 shrink-0 text-[13px] text-muted">{shortDate(e.performedAt)}</span>
                      <span className="flex-1 text-[15px] font-medium">{scheme(e, unit)}</span>
                      <span className="flex flex-col items-end">
                        <span className="text-[13px] font-semibold">
                          e1RM{" "}
                          {fmtNum(
                            expandEntries([e]).reduce(
                              (m, st) => Math.max(m, setEstimate(st, estimateOptions(settings))?.kg ?? 0),
                              0,
                            ),
                            unit,
                          )}
                        </span>
                        <span className="text-[11px] text-muted">
                          {effortLabel(e.rpe) ?? `assumed ${settings.assumedRir} left`}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
