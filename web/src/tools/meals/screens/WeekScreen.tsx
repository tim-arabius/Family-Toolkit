import { useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  Flame,
  Plus,
  Share2,
  ShoppingCart,
  Trash2,
  Utensils,
  UtensilsCrossed,
  Repeat2,
} from "lucide-react";
import {
  slotKey,
  weekDates,
  type MealType,
  type MealWeek,
  type Slot,
} from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { Button } from "@/ui";
import { AvatarStack } from "@/components/Avatar";
import { firstName } from "@/lib/people";
import { deleteWeek, updateWeek } from "../data";
import { useMeals, WeekGate } from "../context";
import {
  BASE,
  dayShort,
  isoOf,
  mealLabels,
  minutesText,
  shownMeals,
  weekRange,
} from "../model";

/** M2 · One week: a card per day with its meals. Every slot is optional. */
export function WeekScreen() {
  return <WeekGate>{(w) => <Week week={w} />}</WeekGate>;
}

function Week({ week }: { week: WithId<MealWeek> }) {
  const { me, recipe } = useMeals();
  const navigate = useNavigate();
  const [today] = useState(() => isoOf(new Date()));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const meals = shownMeals(week);
  const people = [
    week.createdBy,
    ...week.memberUids.filter((u) => u !== week.createdBy),
  ].map((uid) => ({
    uid,
    name: week.members[uid]?.name || "Someone",
  }));
  const others = week.memberUids.filter((u) => u !== me.uid);
  const planned = Object.values(week.slots).filter(
    (s) => s.kind === "recipe",
  ).length;
  const base = `${BASE}/w/${week.id}`;

  const slotView = (date: string, meal: MealType, s: Slot | undefined) => {
    const to = `${base}/pick/${slotKey(date, meal)}`;
    if (!s)
      return (
        <Link
          to={to}
          className="flex min-h-12 items-center gap-2 rounded-[16px] border border-dashed border-white/20 px-3 text-sm text-muted"
        >
          <span className="w-[72px] shrink-0 text-xs font-semibold">
            {mealLabels[meal]}
          </span>
          <Plus className="size-4" aria-hidden="true" /> Add
        </Link>
      );
    const r = s.kind === "recipe" ? recipe(s.recipeId) : undefined;
    const [icon, title, sub] =
      s.kind === "recipe"
        ? [
            <Utensils key="i" className="size-4 text-accent" />,
            r?.title ?? s.title,
            [`Serves ${s.servings}`, minutesText(r?.totalMinutes ?? null)]
              .filter(Boolean)
              .join(" · "),
          ]
        : s.kind === "out"
          ? [
              <UtensilsCrossed key="i" className="size-4 text-muted" />,
              "Eating out",
              s.note,
            ]
          : [
              <Repeat2 key="i" className="size-4 text-muted" />,
              "Leftovers",
              s.note,
            ];
    return (
      <div className="flex min-h-12 items-center gap-1 rounded-[16px] bg-white/6 pr-1.5">
        <Link to={to} className="flex min-h-12 min-w-0 flex-1 items-center gap-2 py-2 pl-3">
          <span className="w-[72px] shrink-0 text-xs font-semibold text-muted">{mealLabels[meal]}</span>
          <span aria-hidden="true">{icon}</span>
          <span className="flex min-w-0 flex-col">
            <span className={`truncate text-[15px] font-semibold ${s.kind === "recipe" ? "" : "text-ink/80"}`}>
              {title}
            </span>
            {sub && <span className="truncate text-xs text-muted">{sub}</span>}
          </span>
        </Link>
        {s.kind === "recipe" && r && (
          <Link
            to={`${BASE}/cook/${r.id}?servings=${s.servings}&week=${week.id}`}
            aria-label={`Cook ${r.title}`}
            className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-accent px-4 text-sm font-bold text-on-accent"
          >
            <Flame className="size-4" aria-hidden="true" /> Cook
          </Link>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-3.5">
      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-[26px] leading-tight font-bold">
            {weekRange(week.start)}
          </h1>
          <span className="flex items-center gap-2 text-xs text-muted">
            <AvatarStack
              people={people}
              order={people.map((p) => p.uid)}
              size={22}
            />
            {others.length
              ? `You & ${others.map((u) => firstName(week.members[u]?.name || "someone")).join(", ")}`
              : "Just you"}{" "}
            · {planned} meal{planned === 1 ? "" : "s"}
          </span>
        </div>
        <Link
          to={`${base}/share`}
          aria-label="Share this week"
          className="glass-thin flex size-11 shrink-0 items-center justify-center rounded-full"
        >
          <Share2 className="size-5" />
        </Link>
      </header>

      <Link
        to={`${base}/shop`}
        className="glow-accent flex h-14 items-center justify-center gap-2 rounded-full bg-accent text-[17px] font-bold text-on-accent"
      >
        <ShoppingCart className="size-5" /> Shop for this week
      </Link>
      {week.shopped && (
        <p className="-mt-1.5 px-1 text-center text-xs text-muted">
          {week.shopped.count} items went to {week.shopped.listName}
        </p>
      )}

      <div role="group" aria-label="Meals shown" className="flex gap-2">
        {(["breakfast", "lunch", "dinner"] as const).map((m) => {
          const on = meals.includes(m);
          return (
            <button
              key={m}
              type="button"
              aria-pressed={on}
              disabled={m !== "breakfast"}
              onClick={() =>
                void updateWeek(week.id, { showBreakfast: !week.showBreakfast })
              }
              className={`h-11 flex-1 rounded-full border text-sm font-semibold transition disabled:opacity-100 ${
                on
                  ? "border-white/30 bg-accent/30"
                  : "border-white/12 bg-white/5 text-muted"
              }`}
            >
              {mealLabels[m]}
            </button>
          );
        })}
      </div>

      {weekDates(week.start).map((date) => (
        <section
          key={date}
          aria-label={dayShort(date)}
          className={`${date === today ? "glass-thick border-accent/50" : "glass"} flex flex-col gap-2 rounded-[22px] p-3`}
        >
          <h2 className="flex items-center gap-2 px-1 text-[15px] font-bold">
            {dayShort(date)}
            {date === today && (
              <span className="rounded-full bg-accent px-2 py-px text-[11px] font-bold text-on-accent">
                Today
              </span>
            )}
          </h2>
          {meals.map((m) => (
            <div key={m}>{slotView(date, m, week.slots[slotKey(date, m)])}</div>
          ))}
        </section>
      ))}

      <p className="px-1 text-xs text-muted">
        Every slot is optional: leave it empty, or mark it Eating out or
        Leftovers so it isn't shopped for.
      </p>
      {week.createdBy === me.uid &&
        (confirmDelete ? (
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => setConfirmDelete(false)}
            >
              Keep it
            </Button>
            <Button
              variant="danger"
              className="flex-1"
              onClick={async () => {
                await deleteWeek(week.id);
                navigate(BASE, { replace: true });
              }}
            >
              Delete week
            </Button>
          </div>
        ) : (
          <Button variant="plain" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="size-4" /> Delete this week
          </Button>
        ))}
    </div>
  );
}
