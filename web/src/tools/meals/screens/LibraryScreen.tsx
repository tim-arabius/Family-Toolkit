import { useState } from "react";
import { Link } from "react-router";
import { BookOpen, ChevronRight, Heart, Plus, Search } from "lucide-react";
import type { MealType } from "@toolbox/shared";
import { EmptyState } from "@/ui";
import { inputCls } from "@/components/Chips";
import { primaryLink } from "@/components/links";
import { firstName } from "@/lib/people";
import { useMeals } from "../context";
import { MealsTabs } from "../components/Tabs";
import { BASE, mealLabels, minutesText, timesText } from "../model";

type Filter = "all" | MealType | "quick" | "fav";

/** M6 · The recipe library everyone on Toolbox shares. */
export function LibraryScreen() {
  const { recipes, me, loading } = useMeals();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const search = q.trim().toLowerCase();
  const shown = recipes.filter((r) =>
    search
      ? r.title.toLowerCase().includes(search) ||
        r.ingredients.some((i) => i.name.toLowerCase().includes(search))
      : filter === "all"
        ? true
        : filter === "quick"
          ? (r.totalMinutes ?? 999) <= 30
          : filter === "fav"
            ? r.favoriteUids.includes(me.uid)
            : r.mealTypes.includes(filter),
  );
  const chips: [Filter, string][] = [
    ["all", "All"],
    ["dinner", mealLabels.dinner],
    ["lunch", mealLabels.lunch],
    ["breakfast", mealLabels.breakfast],
    ["quick", "Quick"],
    ["fav", "Favourites"],
  ];
  return (
    <div className="flex flex-col gap-3.5">
      <MealsTabs />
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
      {!loading && recipes.length === 0 ? (
        <EmptyState icon={BookOpen} title="No recipes yet">
          Add one from a recipe link, by describing it, or type your own.
        </EmptyState>
      ) : shown.length === 0 ? (
        <p className="px-1 text-sm text-muted">Nothing matches.</p>
      ) : (
        <ul className="glass rounded-[22px] px-1 py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
          {shown.map((r) => (
            <li key={r.id}>
              <Link
                to={`${BASE}/r/${r.id}`}
                className="flex min-h-[60px] items-center gap-3 px-3 py-2"
              >
                {r.imageUrl ? (
                  <img
                    src={r.imageUrl}
                    alt=""
                    loading="lazy"
                    className="size-12 shrink-0 rounded-[14px] object-cover"
                  />
                ) : (
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-[14px] bg-accent/20">
                    <BookOpen
                      className="size-5 text-accent"
                      aria-hidden="true"
                    />
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-center gap-1.5 truncate text-[15px] font-semibold">
                    {r.title}
                    {r.favoriteUids.includes(me.uid) && (
                      <Heart
                        className="size-3.5 shrink-0 fill-accent text-accent"
                        aria-label="Favourite"
                      />
                    )}
                  </span>
                  <span className="truncate text-xs text-muted">
                    {[
                      minutesText(r.totalMinutes),
                      r.cookedCount
                        ? `planned ${timesText(r.cookedCount)}`
                        : "",
                      r.createdBy !== me.uid
                        ? firstName(r.createdByName || "")
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <ChevronRight
                  className="size-5 text-muted"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link to={`${BASE}/add`} className={primaryLink}>
        <Plus className="size-5" /> Add a recipe
      </Link>
      <p className="px-1 text-xs text-muted">
        The library is shared with everyone on Toolbox.
      </p>
    </div>
  );
}
