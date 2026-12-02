import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { CalendarPlus, Loader2 } from "lucide-react";
import { mealTypes, slotKey, weekDates, type MealType } from "@toolbox/shared";
import { Button, EmptyState, SectionLabel } from "@/ui";
import { createWeek, setSlot } from "../data";
import { useMeals } from "../context";
import {
  BASE,
  dayShort,
  isoOf,
  mealLabels,
  thisWeekStart,
  weekRange,
} from "../model";

/** "Add to a week" from a recipe: pick an empty slot in this week or a later one. */
export function PlanRecipeScreen() {
  const { recipe, weeks, me } = useMeals();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const r = recipe(useParams().recipeId ?? "");
  const [busy, setBusy] = useState(false);
  const [today] = useState(() => isoOf(new Date()));
  const [sunday] = useState(thisWeekStart);
  const [weekId, setWeekId] = useState<string | null>(null);
  if (!r) return <EmptyState icon={CalendarPlus} title="Recipe not found" />;
  const servings = Number(params.get("servings")) || r.servings;
  const upcoming = weeks
    .filter((w) => weekDates(w.start)[6]! >= today)
    .sort((a, b) => a.start.localeCompare(b.start));
  const week = upcoming.find((w) => w.id === weekId) ?? upcoming[0];
  const meals: MealType[] = r.mealTypes.length
    ? mealTypes.filter((m) => r.mealTypes.includes(m))
    : ["lunch", "dinner"];

  if (!week)
    return (
      <div className="flex flex-col gap-3.5">
        <EmptyState icon={CalendarPlus} title="No week being planned">
          Start this week's plan, then pick a day for {r.title}.
        </EmptyState>
        <Button
          className="h-14"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const id = await createWeek(me, sunday);
            setWeekId(id);
            setBusy(false);
          }}
        >
          {busy ? (
            <Loader2 className="size-5 animate-spin" />
          ) : (
            <CalendarPlus className="size-5" />
          )}{" "}
          Plan this week
        </Button>
      </div>
    );

  return (
    <div className="flex flex-col gap-3.5">
      <h1 className="text-[22px] leading-tight font-bold">Add {r.title}</h1>
      {upcoming.length > 1 && (
        <div
          role="radiogroup"
          aria-label="Week"
          className="flex flex-wrap gap-2"
        >
          {upcoming.map((w) => (
            <button
              key={w.id}
              type="button"
              role="radio"
              aria-checked={w.id === week.id}
              onClick={() => setWeekId(w.id)}
              className={`h-10 rounded-full border px-3.5 text-sm font-semibold ${
                w.id === week.id
                  ? "border-white/30 bg-accent/30"
                  : "border-white/12 bg-white/5 text-ink/80"
              }`}
            >
              {weekRange(w.start)}
            </button>
          ))}
        </div>
      )}
      <SectionLabel>
        Pick a free{" "}
        {meals.length === 1 ? mealLabels[meals[0]!].toLowerCase() : "meal"},
        serves {servings}
      </SectionLabel>
      <ul className="glass rounded-[22px] px-3 py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
        {weekDates(week.start)
          .filter((d) => d >= today)
          .map((d) => (
            <li key={d} className="flex items-center gap-2 py-2">
              <span className="w-16 shrink-0 text-sm font-bold">
                {dayShort(d)}
              </span>
              <span className="flex flex-1 flex-wrap gap-2">
                {meals.map((m) => {
                  const s = week.slots[slotKey(d, m)];
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={!!s || busy}
                      onClick={async () => {
                        setBusy(true);
                        await setSlot(week, slotKey(d, m), {
                          kind: "recipe",
                          recipeId: r.id,
                          title: r.title,
                          servings,
                        });
                        navigate(`${BASE}/w/${week.id}`, { replace: true });
                      }}
                      className="h-11 min-w-24 flex-1 rounded-full border border-white/16 bg-white/8 px-3 text-sm font-semibold disabled:border-transparent disabled:bg-transparent disabled:text-muted"
                    >
                      {s
                        ? `${mealLabels[m]}: ${s.kind === "recipe" ? "planned" : s.kind === "out" ? "out" : "leftovers"}`
                        : mealLabels[m]}
                    </button>
                  );
                })}
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}
