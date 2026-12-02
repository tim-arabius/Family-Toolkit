import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { Dumbbell, Repeat, Trash2, Trophy } from "lucide-react";
import { Button, EmptyState, SectionLabel } from "@/ui";
import { useLifting } from "../data";
import { RELIABLE_REP_LIMIT } from "../lib/oneRepMax";
import { expandEntries, prEntryIds, setEstimate } from "../lib/records";
import { BASE, effortLabel, estimateOptions } from "../model";
import { SectionNav } from "../components/SectionNav";
import { HomeActions } from "./HomeActions";
import { findPattern } from "../lib/patterns";
import { dayLabel, fmtNum, fmtW, scheme } from "../format";

export interface SavedState {
  savedPr?: { movement: string; label: string };
}

export function HistoryScreen() {
  const data = useLifting();
  const { entries, settings, records, loading } = data;
  const navigate = useNavigate();
  const saved = (useLocation().state as SavedState | null)?.savedPr;
  const [openId, setOpenId] = useState<string | null>(null);

  const prIds = useMemo(() => prEntryIds(entries), [entries]);
  const days = useMemo(() => {
    const map = new Map<string, typeof entries>();
    for (const e of entries) {
      const key = dayLabel(e.performedAt);
      map.set(key, [...(map.get(key) ?? []), e]);
    }
    return [...map];
  }, [entries]);

  // Best-estimate cards: lifts with records, most recently trained first.
  const cards = useMemo(() => {
    const order: string[] = [];
    for (const e of entries) if (!order.includes(e.movementId)) order.push(e.movementId);
    return order.slice(0, 8).flatMap((id) => {
      const r = records.get(id);
      const m = data.movement(id);
      return r && m ? [{ id, name: m.name, r, u: data.unitFor(id) }] : [];
    });
  }, [entries, records, data]);

  return (
    <div className="flex flex-col gap-5 pb-28">
      <SectionNav />
      <HomeActions />

      {saved && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-[20px] border border-accent/45 bg-accent/18 px-4 py-3"
        >
          <Trophy className="size-5 shrink-0 text-accent" aria-hidden="true" />
          <span className="text-[15px] font-semibold">
            New PR: {saved.movement}, {saved.label}
          </span>
        </div>
      )}

      {cards.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <SectionLabel>Best estimated 1RM</SectionLabel>
          <div className="-mx-5 flex gap-2.5 overflow-x-auto px-5 pb-2">
            {cards.map(({ id, name, r, u }) => (
              <Link
                key={id}
                to={`${BASE}/prs/${id}`}
                className="glass flex w-[136px] shrink-0 flex-col gap-1 rounded-[22px] p-3.5"
              >
                <span className="truncate text-[13px] font-semibold text-muted">{name}</span>
                <span className="text-[26px] font-bold tracking-tight">
                  {fmtNum(r.bestE1rm.e1rmKg, u)} <span className="text-sm font-semibold text-muted">{u}</span>
                </span>
                <span className="text-xs text-muted">Heaviest {fmtW(r.heaviest.weightKg, u)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {!loading && entries.length === 0 && (
        <EmptyState icon={Dumbbell} title="No lifts logged yet">
          Log your first set, like 5 × 5 back squat at 175 lb. PRs and estimates fill in automatically.
        </EmptyState>
      )}

      {days.map(([label, list]) => (
        <section key={label} className="flex flex-col gap-2.5">
          <SectionLabel>{label}</SectionLabel>
          <ul className="glass rounded-[26px] px-1 py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
            {list.map((e) => {
              const m = data.movement(e.movementId);
              const est = expandEntries([e]).reduce<ReturnType<typeof setEstimate>>((best, st) => {
                const v = setEstimate(st, estimateOptions(settings));
                return v && (!best || v.kg > best.kg) ? v : best;
              }, null);
              const effort = effortLabel(e.rpe);
              const meta = [
                e.percent ? `${Math.round(e.percent)}%` : null,
                est && (e.reps > 1 || est.repsLeft > 0)
                  ? `est. 1RM ${fmtW(est.kg, e.unit)}${e.reps + est.repsLeft > RELIABLE_REP_LIMIT ? " (rough)" : ""}`
                  : e.reps === 1
                    ? "single"
                    : null,
                effort,
              ]
                .filter(Boolean)
                .join(" · ");
              const open = openId === e.id;
              return (
                <li key={e.id} className="mx-1">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenId(open ? null : e.id)}
                    className="flex w-full items-center gap-3 px-3 py-3 text-left"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-base font-semibold">
                        {m?.name ?? e.movementId}
                        {findPattern(e.pattern) ? ` · ${findPattern(e.pattern)!.name}` : ""}
                      </span>
                      <span className="text-sm">
                        {e.setDetails.length
                          ? `${e.setDetails.length} sets · top ${e.reps} × ${fmtW(e.weightKg, e.unit)}`
                          : scheme(e, e.unit)}
                      </span>
                      {e.setDetails.length > 0 && (
                        <span className="text-[13px] text-muted">
                          {e.setDetails.map((d) => `${d.reps}×${fmtNum(d.weightKg, e.unit)}`).join(" · ")} {e.unit}
                        </span>
                      )}
                      <span className="text-[13px] text-muted">{meta}</span>
                      {e.notes && <span className="truncate text-[13px] text-muted italic">{e.notes}</span>}
                    </span>
                    {prIds.has(e.id) && (
                      <span className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-on-accent shadow-[0_0_14px_color-mix(in_srgb,var(--color-accent)_55%,transparent)]">
                        PR
                      </span>
                    )}
                  </button>
                  {open && (
                    <div className="flex gap-2 px-3 pb-3">
                      <Button
                        variant="secondary"
                        className="h-10 text-sm"
                        onClick={() => navigate(`${BASE}/log`, { state: { repeat: e } })}
                      >
                        <Repeat className="size-4" /> Log again
                      </Button>
                      <Button
                        variant="danger"
                        className="h-10 text-sm"
                        onClick={() => {
                          if (confirm(`Delete ${m?.name ?? "this lift"} ${scheme(e, e.unit)}?`))
                            void data.deleteEntry(e.id);
                        }}
                      >
                        <Trash2 className="size-4" /> Delete
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
