import { useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  CalendarPlus,
  Copy,
  Loader2,
  ShoppingCart,
  UtensilsCrossed,
} from "lucide-react";
import { slotKey, weekDates, weekHas, type MealWeek } from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { EmptyState, SectionLabel } from "@/ui";
import { AvatarStack } from "@/components/Avatar";
import { primaryLink } from "@/components/links";
import { firstName } from "@/lib/people";
import { createWeek } from "../data";
import { useMeals } from "../context";
import { MealsTabs } from "../components/Tabs";
import {
  addDays,
  BASE,
  daysBetween,
  isoOf,
  parseDate,
  thisWeekStart,
  weekRange,
} from "../model";

const counts = (w: MealWeek) => {
  const slots = Object.values(w.slots);
  return {
    meals: slots.filter((s) => s.kind !== "out").length,
    out: slots.filter((s) => s.kind === "out").length,
  };
};

/** M1 · Weeks: this week, weeks being planned, and past weeks to copy. */
export function WeeksScreen() {
  const { weeks, me, loading, recipe } = useMeals();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [today] = useState(() => isoOf(new Date()));
  const sunday = thisWeekStart();
  const current = weeks.filter((w) => weekHas(w.start, today));
  const planning = weeks
    .filter((w) => w.start > today)
    .sort((a, b) => a.start.localeCompare(b.start));
  const past = weeks.filter((w) => weekDates(w.start)[6]! < today).slice(0, 8);
  // The first week from now that I haven't started a plan for (a week made before the switch to
  // Sunday starts, Monday to Sunday, counts for the Sunday week it overlaps).
  const mine = weeks.filter((w) => w.createdBy === me.uid).map((w) => w.start);
  const taken = (start: string) =>
    mine.some((m) => Math.abs(daysBetween(m, start)) < 7);
  let next = sunday;
  while (taken(next)) next = addDays(next, 7);

  const plan = async (slots: MealWeek["slots"] = {}) => {
    setBusy(true);
    try {
      const id = await createWeek(me, next, slots);
      navigate(`${BASE}/w/${id}`);
    } finally {
      setBusy(false);
    }
  };
  /** A past week's plan moved onto the next free week, on the same weekdays. */
  const copy = (w: WithId<MealWeek>) => {
    const slots = Object.fromEntries(
      Object.entries(w.slots)
        .filter(([, s]) => s.kind === "recipe" && recipe(s.recipeId))
        .map(([k, s]) => [
          `${addDays(next, parseDate(k.slice(0, 10)).getDay())}${k.slice(10)}`,
          s,
        ]),
    );
    void plan(slots);
  };

  const card = (w: WithId<MealWeek>, big: boolean, label: string) => {
    const c = counts(w);
    const people = [
      w.createdBy,
      ...w.memberUids.filter((u) => u !== w.createdBy),
    ].map((uid) => ({
      uid,
      name: w.members[uid]?.name || "Someone",
    }));
    const others = w.memberUids.filter((u) => u !== me.uid);
    const tonight = w.slots[slotKey(today, "dinner")];
    return (
      <Link
        key={w.id}
        to={`${BASE}/w/${w.id}`}
        className={`${big ? "glass-thick" : "glass"} flex flex-col gap-2 rounded-[24px] p-4`}
      >
        <span className="text-xs font-bold tracking-wide text-accent uppercase">
          {label}
        </span>
        <span className="text-lg font-bold">{weekRange(w.start)}</span>
        {big && tonight && (
          <span className="text-sm">
            Tonight:{" "}
            <strong>
              {tonight.kind === "recipe"
                ? tonight.title
                : tonight.kind === "out"
                  ? "Eating out"
                  : "Leftovers"}
            </strong>
          </span>
        )}
        <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <AvatarStack
            people={people}
            order={people.map((p) => p.uid)}
            size={22}
          />
          {others.length
            ? `You & ${others.map((u) => firstName(w.members[u]?.name || "someone")).join(", ")}`
            : "Just you"}
          <span>
            · {c.meals} meal{c.meals === 1 ? "" : "s"}
          </span>
          {c.out > 0 && <span>· {c.out} eating out</span>}
          {w.shopped && (
            <span className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/15 px-2 py-px font-bold text-ink">
              <ShoppingCart className="size-3" aria-hidden="true" /> On{" "}
              {w.shopped.listName}
            </span>
          )}
        </span>
      </Link>
    );
  };

  return (
    <div className="flex flex-col gap-3.5">
      <MealsTabs />
      {!loading && weeks.length === 0 && (
        <EmptyState icon={UtensilsCrossed} title="No weeks planned yet">
          Plan this week's meals from recipes everyone shares, then send the
          shopping to a list.
        </EmptyState>
      )}
      {current.map((w) => card(w, true, "This week"))}
      {planning.map((w) => card(w, false, "Planning"))}
      <button
        type="button"
        onClick={() => void plan()}
        disabled={busy}
        className={primaryLink}
      >
        {busy ? (
          <Loader2 className="size-5 animate-spin" />
        ) : (
          <CalendarPlus className="size-5" />
        )}
        Plan {next === sunday ? "this week" : `${weekRange(next)}`}
      </button>
      {past.length > 0 && (
        <section className="flex flex-col gap-2">
          <SectionLabel>Past weeks</SectionLabel>
          <ul className="glass rounded-[22px] px-1 py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
            {past.map((w) => (
              <li key={w.id} className="flex items-center gap-1">
                <Link
                  to={`${BASE}/w/${w.id}`}
                  className="flex min-h-14 flex-1 flex-col justify-center px-3 py-2"
                >
                  <span className="text-[15px] font-semibold">
                    {weekRange(w.start)}
                  </span>
                  <span className="text-xs text-muted">
                    {counts(w).meals} meals
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => copy(w)}
                  disabled={busy}
                  className="mr-1 flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-accent"
                >
                  <Copy className="size-4" /> Copy to{" "}
                  {weekRange(next).split(" – ")[0]}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="px-1 text-xs text-muted">
        Each week is its own plan. Whoever makes it chooses who to share it
        with; the recipe library is shared with everyone.
      </p>
    </div>
  );
}
