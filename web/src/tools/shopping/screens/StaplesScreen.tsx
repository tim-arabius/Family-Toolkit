import { useState } from "react";
import { Link } from "react-router";
import { Check, Plus, Repeat, Sparkles, X } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { EmptyState, SectionLabel } from "@/ui";
import { aisleLabels, amountText, suggestStaples, weekNumber } from "@toolbox/shared";
import { primaryLink } from "@/components/links";
import { SwitchRow } from "@/components/Switch";
import { addItem, addStaples, deleteStaple, removeItem, saveStaple, setStaplesSchedule } from "../data";
import { BASE, dayNames } from "../model";
import { useListCtx } from "../listContext";

const hours = [6, 8, 10, 12, 15, 18, 20];

/** S5 · Weekly staples: what comes back every week, when, and which are on this week's list. */
export function StaplesScreen() {
  const user = useUser();
  const { list, items, staples, history } = useListCtx();
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  const base = `${BASE}/l/${list.id}`;
  // In the cart counts as on this week's list.
  const need = new Map(items.map((i) => [i.key, i]));
  const missing = staples.filter((s) => !need.has(s.id));
  const suggestions = suggestStaples(
    history,
    new Set(staples.map((s) => s.id)),
    weekNumber(now, -new Date(now).getTimezoneOffset()),
  );
  const auto = list.staplesDay !== null;

  return (
    <div className="flex flex-col gap-3.5">
      <p className="px-1 text-sm text-muted">
        The things you buy most weeks. They come back on the list each week, so you only add the extras.
      </p>

      <section className="glass-thick flex flex-col gap-2.5 rounded-[22px] px-3.5 pt-1.5 pb-3.5">
        <SwitchRow
          label="Add them automatically"
          sub={
            auto
              ? `Every ${dayNames[list.staplesDay!]} at ${String(list.staplesHour).padStart(2, "0")}:00, the first time someone opens the list after that`
              : "Only when you tap Add"
          }
          checked={auto}
          onChange={(on) => void setStaplesSchedule(list, list.id, on ? 4 : null)}
        />
        {auto && (
          <>
            <div role="radiogroup" aria-label="Day" className="flex flex-wrap gap-1.5">
              {dayNames.map((d, i) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={list.staplesDay === i}
                  onClick={() => void setStaplesSchedule(list, list.id, i)}
                  className={`min-h-11 min-w-11 rounded-full border px-3 text-sm font-semibold ${list.staplesDay === i ? "border-white/30 bg-accent/30" : "border-white/12 bg-white/5 text-ink/80"}`}
                >
                  {d}
                </button>
              ))}
            </div>
            <div role="radiogroup" aria-label="Time" className="flex flex-wrap gap-1.5">
              {hours.map((h) => (
                <button
                  key={h}
                  type="button"
                  role="radio"
                  aria-checked={list.staplesHour === h}
                  onClick={() => void setStaplesSchedule(list, list.id, list.staplesDay, h)}
                  className={`min-h-11 rounded-full border px-3 text-sm font-semibold ${list.staplesHour === h ? "border-white/30 bg-accent/30" : "border-white/12 bg-white/5 text-ink/80"}`}
                >
                  {String(h).padStart(2, "0")}:00
                </button>
              ))}
            </div>
          </>
        )}
      </section>

      {staples.length === 0 ? (
        <EmptyState icon={Repeat} title="No staples yet">
          Add milk, bread, eggs: whatever you buy every week. Or mark any item as a staple from the list.
        </EmptyState>
      ) : (
        <section className="flex flex-col gap-1.5">
          <SectionLabel>
            On this week's list · {staples.length - missing.length} of {staples.length}
          </SectionLabel>
          <ul className="glass rounded-[22px] py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
            {staples.map((s) => {
              const on = need.get(s.id);
              return (
                <li key={s.id} className="mx-1 flex items-center gap-0.5 pr-1">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={!!on}
                    aria-label={`On this week's list: ${s.name}`}
                    onClick={() =>
                      void (on
                        ? removeItem(list.id, on)
                        : addItem(
                            list.id,
                            user.uid,
                            items,
                            { name: s.name, qty: s.qty, unit: s.unit, note: s.note, aisle: s.aisle },
                            true,
                          ))
                    }
                    className="flex h-[52px] w-12 shrink-0 items-center justify-center"
                  >
                    {on ? (
                      <span className="flex size-[26px] items-center justify-center rounded-full bg-accent text-on-accent">
                        <Check className="size-[15px]" strokeWidth={3.2} />
                      </span>
                    ) : (
                      <span className="size-[26px] rounded-full border-2 border-white/45" />
                    )}
                  </button>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 py-2">
                    <span className="truncate text-base font-semibold">{s.name}</span>
                    <span className="text-xs text-muted">{aisleLabels[s.aisle]}</span>
                  </span>
                  <span className="text-sm font-bold text-accent">{amountText(s.qty, s.unit)}</span>
                  <button
                    type="button"
                    aria-label={`Stop ${s.name} being a staple`}
                    onClick={() => void deleteStaple(list.id, s.id)}
                    className="flex size-11 items-center justify-center text-muted"
                  >
                    <X className="size-[18px]" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {missing.length > 0 && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await addStaples(list.id, user.uid, missing, items);
            setBusy(false);
          }}
          className={primaryLink}
        >
          <Plus className="size-5" /> Add {missing.length} more to this week
        </button>
      )}
      <Link
        to={`${base}/add?staple=1`}
        className="glass-thin flex min-h-12 items-center justify-center rounded-full font-semibold"
      >
        New staple
      </Link>

      {suggestions.length > 0 && (
        <section className="flex flex-col gap-2">
          <SectionLabel>
            <Sparkles className="mr-1 inline size-3.5 text-accent" aria-hidden="true" /> You buy these most weeks. Make
            them staples?
          </SectionLabel>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() =>
                  void saveStaple(list.id, { name: h.name, qty: h.qty, unit: h.unit, note: "", aisle: h.aisle })
                }
                className="flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-accent/60 bg-accent/8 px-3 text-sm font-semibold"
              >
                <Plus className="size-3.5 text-accent" aria-hidden="true" /> {h.name}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
