import { useState } from "react";
import { useNavigate } from "react-router";
import { Check, Loader2, ShoppingCart } from "lucide-react";
import {
  aisleLabels,
  amountLabel,
  combineIngredients,
  type MealWeek,
  type NeededIngredient,
} from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { Button, EmptyState, SectionLabel } from "@/ui";
import { useLists } from "@/tools/shopping/data";
import { savePrefs, sendToList, usePrefs } from "../data";
import { useMeals, WeekGate } from "../context";
import { BASE, weekRange } from "../model";

/** M7 · The week's ingredients combined and scaled, all ticked to add; untick what you have, send the rest to a list. */
export function ShopScreen() {
  return <WeekGate>{(w) => <Shop week={w} />}</WeekGate>;
}

function Shop({ week }: { week: WithId<MealWeek> }) {
  const { me, recipe } = useMeals();
  const navigate = useNavigate();
  const prefs = usePrefs(me.uid);
  const lists = useLists(me.uid);
  const [have, setHave] = useState<Set<string>>(new Set());
  const [listId, setListId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const uses = Object.values(week.slots).flatMap((s) => {
    if (s.kind !== "recipe") return [];
    const r = recipe(s.recipeId);
    return r
      ? [
          {
            recipeTitle: r.title,
            ingredients: r.ingredients,
            factor: s.servings / r.servings,
          },
        ]
      : [];
  });
  const needed = combineIngredients(uses);
  const toBuy = needed.filter((n) => !have.has(n.key));
  const sortedLists = [...lists.data].sort((a, b) => b.updatedAt - a.updatedAt);
  const target =
    sortedLists.find((l) => l.id === listId) ??
    sortedLists.find((l) => l.id === prefs.defaultListId) ??
    sortedLists.find((l) => /weekly/i.test(l.name)) ??
    sortedLists[0];
  const label = `Meals · ${weekRange(week.start)}`;

  if (!uses.length)
    return (
      <EmptyState icon={ShoppingCart} title="Nothing to shop for yet">
        Plan some recipes into {weekRange(week.start)} first. Eating out and
        leftovers aren't shopped for.
      </EmptyState>
    );

  const groups = new Map<string, NeededIngredient[]>();
  for (const n of needed)
    groups.set(n.aisle, [...(groups.get(n.aisle) ?? []), n]);

  const send = async () => {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      await sendToList(target.id, me.uid, target.name, week.id, label, toBuy);
      if (target.id !== prefs.defaultListId)
        await savePrefs(me.uid, { defaultListId: target.id });
      navigate(`/tools/shopping/l/${target.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      <header className="flex flex-col gap-1">
        <h1 className="text-[26px] leading-tight font-bold">
          Shop for {weekRange(week.start)}
        </h1>
        <p className="text-sm font-semibold text-accent">
          {toBuy.length} to add · {have.size} you have
        </p>
        <p className="text-sm text-muted">
          {uses.length === 1 ? "1 meal's" : `${uses.length} meals'`}{" "}
          ingredients, combined and scaled to their servings. Untick what you
          already have.
        </p>
      </header>
      {[...groups].map(([aisle, items]) => (
        <section key={aisle} className="flex flex-col gap-2">
          <SectionLabel>
            {aisleLabels[aisle as keyof typeof aisleLabels]}
          </SectionLabel>
          <ul className="glass rounded-[22px] py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
            {items.map((n) => {
              // Ticked = goes on the list (the default); unticked = already have it.
              const add = !have.has(n.key);
              return (
                <li key={`${n.key}|${n.unit}`} className="mx-1">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={add}
                    aria-label={`Add ${n.name} to the list`}
                    onClick={() => {
                      const next = new Set(have);
                      if (add) next.add(n.key);
                      else next.delete(n.key);
                      setHave(next);
                    }}
                    className="flex min-h-[56px] w-full items-center gap-1 pr-3 text-left"
                  >
                    <span className="flex h-[52px] w-12 shrink-0 items-center justify-center">
                      {add ? (
                        <span className="flex size-[26px] items-center justify-center rounded-full bg-accent text-on-accent">
                          <Check className="size-[15px]" strokeWidth={3.2} />
                        </span>
                      ) : (
                        <span className="size-[26px] rounded-full border-2 border-white/45" />
                      )}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col py-1.5">
                      <span
                        className={`truncate text-[15px] font-semibold first-letter:uppercase ${add ? "" : "text-muted line-through"}`}
                      >
                        {n.name}
                      </span>
                      <span className="truncate text-xs text-muted">
                        {n.from.length > 2
                          ? `${n.from.length} recipes`
                          : n.from.join(", ")}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 text-sm font-bold ${add ? "text-accent" : "text-muted"}`}
                    >
                      {amountLabel(n.qty, n.unit)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <section className="flex flex-col gap-2">
        <SectionLabel>Add to</SectionLabel>
        {sortedLists.length === 0 ? (
          <p className="px-1 text-sm text-muted">
            You're not on any shopping lists yet. Make one in Shopping first.
          </p>
        ) : (
          <div
            role="radiogroup"
            aria-label="Shopping list"
            className="flex flex-wrap gap-2"
          >
            {sortedLists.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={l.id === target?.id}
                onClick={() => setListId(l.id)}
                className={`h-11 rounded-full border px-4 text-sm font-semibold ${
                  l.id === target?.id
                    ? "border-white/30 bg-accent/30"
                    : "border-white/12 bg-white/5 text-ink/80"
                }`}
              >
                {l.name}
              </button>
            ))}
          </div>
        )}
      </section>
      {error && (
        <p role="alert" className="px-1 text-sm text-danger-ink">
          {error}
        </p>
      )}
      <Button
        className="h-14 text-[17px] font-bold"
        disabled={busy || !target || !toBuy.length}
        onClick={() => void send()}
      >
        {busy ? (
          <Loader2 className="size-5 animate-spin" />
        ) : (
          <ShoppingCart className="size-5" />
        )}{" "}
        Add {toBuy.length} to {target?.name ?? "a list"}
      </Button>
      <p className="px-1 text-xs text-muted">
        They go into the right aisles with a “{label}” badge. Anyone on the
        shopping list sees what to buy, not the recipes. Items already on the
        list get their amount added, not a duplicate.
      </p>
      <Button variant="plain" onClick={() => navigate(`${BASE}/w/${week.id}`)}>
        Back to the week
      </Button>
    </div>
  );
}
