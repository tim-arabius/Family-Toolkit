import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  Check,
  ChevronRight,
  Plus,
  Repeat2,
  Search,
  UtensilsCrossed,
  X,
} from "lucide-react";
import {
  mealTypes,
  slotKey,
  weekDates,
  type MealType,
  type MealWeek,
  type Slot,
} from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { Button } from "@/ui";
import { inputCls } from "@/components/Chips";
import { setSlot } from "../data";
import { useMeals, WeekGate } from "../context";
import { Stepper } from "../components/Stepper";
import {
  agoText,
  BASE,
  dayName,
  dayShort,
  mealLabels,
  minutesText,
} from "../model";

type Filter = "recent" | "quick" | "meal" | "old" | "fav";

/** M3 · Fill one slot: eating out, leftovers, or a recipe from the library at a chosen size. */
export function PickScreen() {
  const slot = useParams().slot;
  return <WeekGate>{(w) => <Pick key={slot} week={w} />}</WeekGate>;
}

function Pick({ week }: { week: WithId<MealWeek> }) {
  const key = useParams().slot ?? "";
  const navigate = useNavigate();
  const { recipes, me } = useMeals();
  const date = key.slice(0, 10);
  const meal = key.slice(11) as MealType;
  const current = week.slots[key];
  const back = `${BASE}/w/${week.id}`;
  const usual = Object.values(week.slots).find((s) => s.kind === "recipe");
  const [servings, setServings] = useState(
    current?.kind === "recipe"
      ? current.servings
      : usual?.kind === "recipe"
        ? usual.servings
        : 2,
  );
  const [note, setNote] = useState(
    current && current.kind !== "recipe" ? current.note : "",
  );
  const [mode, setMode] = useState<"out" | "leftovers" | null>(
    current && current.kind !== "recipe" ? current.kind : null,
  );
  const [filter, setFilter] = useState<Filter>("recent");
  const [q, setQ] = useState("");
  const [now] = useState(() => Date.now());

  if (!weekDates(week.start).includes(date) || !mealTypes.includes(meal))
    return <p className="text-muted">That meal isn't in this week.</p>;

  const save = async (slot: Slot | null) => {
    await setSlot(week, key, slot);
    navigate(back, { replace: true });
  };

  // Earlier meals this week, for "Leftovers from…".
  const earlier = weekDates(week.start)
    .flatMap((d) =>
      mealTypes.map((m) => [slotKey(d, m), week.slots[slotKey(d, m)]] as const),
    )
    .filter(([k, s]) => k < key && s?.kind === "recipe")
    .map(
      ([k, s]) =>
        `${dayName(k.slice(0, 10))}'s ${(s as Extract<Slot, { kind: "recipe" }>).title}`,
    )
    .slice(-3);

  const search = q.trim().toLowerCase();
  const list = recipes
    .filter((r) =>
      search
        ? r.title.toLowerCase().includes(search) ||
          r.ingredients.some((i) => i.name.toLowerCase().includes(search))
        : filter === "quick"
          ? (r.totalMinutes ?? 999) <= 30
          : filter === "meal"
            ? r.mealTypes.includes(meal)
            : filter === "fav"
              ? r.favoriteUids.includes(me.uid)
              : true,
    )
    .sort((a, b) =>
      search || filter === "quick" || filter === "meal" || filter === "fav"
        ? a.title.localeCompare(b.title)
        : filter === "old"
          ? (a.lastCookedAt ?? 0) - (b.lastCookedAt ?? 0)
          : (b.lastCookedAt ?? b.createdAt) - (a.lastCookedAt ?? a.createdAt),
    )
    .slice(0, 30);

  const chips: [Filter, string][] = [
    ["recent", "Recent"],
    ["quick", "Quick"],
    ["meal", mealLabels[meal]],
    ["fav", "Favourites"],
    ["old", "Not had in a while"],
  ];

  const option = (
    kind: "out" | "leftovers",
    label: string,
    sub: string,
    Icon: typeof Repeat2,
  ) => (
    <button
      type="button"
      aria-pressed={mode === kind}
      onClick={() => setMode(mode === kind ? null : kind)}
      className={`flex min-h-[60px] flex-1 flex-col items-start justify-center gap-0.5 rounded-[20px] border px-3.5 py-2 text-left ${
        mode === kind ? "border-accent/60 bg-accent/20" : "glass"
      }`}
    >
      <span className="flex items-center gap-1.5 text-[15px] font-bold">
        <Icon className="size-4" aria-hidden="true" /> {label}
      </span>
      <span className="text-xs text-muted">{sub}</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-3.5">
      <h1 className="text-[26px] leading-tight font-bold">
        {dayShort(date)} · {mealLabels[meal]}
      </h1>
      <div className="flex gap-2.5">
        {option(
          "out",
          "Eating out",
          "Add a note, like who with",
          UtensilsCrossed,
        )}
        {option("leftovers", "Leftovers", "From an earlier meal", Repeat2)}
      </div>
      {mode && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save({ kind: mode, note: note.trim() });
          }}
          className="flex flex-col gap-2"
        >
          <label className="glass flex flex-col gap-0.5 rounded-[20px] px-4 py-2.5">
            <span className="text-xs font-semibold text-muted">
              Note (optional)
            </span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={120}
              autoFocus
              placeholder={
                mode === "out" ? "With the Al-Rashids, 7:30" : "Monday's curry"
              }
              className={inputCls}
            />
          </label>
          {mode === "leftovers" && earlier.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {earlier.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setNote(e)}
                  className="h-10 rounded-full border border-white/12 bg-white/5 px-3.5 text-sm font-semibold"
                >
                  {e}
                </button>
              ))}
            </div>
          )}
          <Button type="submit" className="h-12">
            <Check className="size-5" /> Save as{" "}
            {mode === "out" ? "eating out" : "leftovers"}
          </Button>
        </form>
      )}

      {!mode && (
        <>
          <Stepper
            label="Servings"
            sub="Ingredients scale to this"
            value={servings}
            onChange={setServings}
          />
          <label className="glass flex h-12 items-center gap-2 rounded-full px-4">
            <Search className="size-4 text-muted" aria-hidden="true" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search recipes or ingredients"
              aria-label="Search recipes"
              className={inputCls}
            />
          </label>
          {!search && (
            <div
              role="radiogroup"
              aria-label="Show"
              className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1"
            >
              {chips.map(([f, label]) => (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={filter === f}
                  onClick={() => setFilter(f)}
                  className={`h-10 shrink-0 rounded-full border px-3.5 text-sm font-semibold ${
                    filter === f
                      ? "border-white/30 bg-accent/30"
                      : "border-white/12 bg-white/5 text-ink/80"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {list.length === 0 ? (
            <p className="px-1 text-sm text-muted">
              {recipes.length
                ? "Nothing matches."
                : "The recipe library is empty. Add the first recipe below."}
            </p>
          ) : (
            <ul className="glass rounded-[22px] px-1 py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
              {list.map((r) => {
                const on =
                  current?.kind === "recipe" && current.recipeId === r.id;
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() =>
                        void save({
                          kind: "recipe",
                          recipeId: r.id,
                          title: r.title,
                          servings,
                        })
                      }
                      className="flex min-h-[60px] w-full items-center gap-2 px-3 py-2 text-left"
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-[15px] font-semibold">
                          {r.title}
                        </span>
                        <span className="truncate text-xs text-muted">
                          {[
                            minutesText(r.totalMinutes),
                            r.lastCookedAt ? `last had ${agoText(r.lastCookedAt, now)}` : "not planned yet",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      {on ? (
                        <Check className="size-5 text-accent" />
                      ) : (
                        <ChevronRight className="size-5 text-muted" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <Link
            to={`${BASE}/add?week=${week.id}&slot=${key}&servings=${servings}`}
            className="glass flex h-12 items-center justify-center gap-2 rounded-full text-[15px] font-semibold"
          >
            <Plus className="size-5" /> New recipe: link, describe or type
          </Link>
        </>
      )}
      {current && (
        <Button variant="plain" onClick={() => void save(null)}>
          <X className="size-4" /> Clear this meal
        </Button>
      )}
    </div>
  );
}
