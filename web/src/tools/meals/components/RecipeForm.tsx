import { useState, type FormEvent } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import {
  amountLabel,
  mealTypes,
  parseIngredientLine,
  type Ingredient,
  type MealType,
  type RecipeDraft,
} from "@toolbox/shared";
import { Button, SectionLabel } from "@/ui";
import { Field, inputCls } from "@/components/Chips";
import { Stepper } from "./Stepper";
import { mealLabels } from "../model";

export const ingredientText = (i: Ingredient) =>
  [amountLabel(i.qty, i.unit), i.name].filter(Boolean).join(" ") +
  (i.note ? `, ${i.note}` : "");

const areaCls = `${inputCls} min-h-40 resize-y leading-relaxed font-medium`;

/** Review or type a recipe: everything editable, ingredients and steps one per line. */
export function RecipeForm({
  draft,
  submitLabel,
  onSubmit,
}: {
  draft: RecipeDraft;
  submitLabel: string;
  onSubmit: (d: RecipeDraft) => Promise<void>;
}) {
  const [title, setTitle] = useState(draft.title);
  const [servings, setServings] = useState(draft.servings);
  const [minutes, setMinutes] = useState(
    draft.totalMinutes ? String(draft.totalMinutes) : "",
  );
  const [types, setTypes] = useState<MealType[]>(draft.mealTypes);
  const [ingredients, setIngredients] = useState(
    draft.ingredients.map(ingredientText).join("\n"),
  );
  const [steps, setSteps] = useState(draft.steps.join("\n"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const lines = (s: string) =>
        s
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
      await onSubmit({
        ...draft,
        title: title.trim().slice(0, 140),
        servings,
        totalMinutes: Number(minutes) > 0 ? Math.round(Number(minutes)) : null,
        mealTypes: types,
        ingredients: lines(ingredients).slice(0, 80).map(parseIngredientLine),
        steps: lines(steps)
          .slice(0, 60)
          .map((l) => l.replace(/^\d+[.)]\s*/, "").slice(0, 2000)),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Field label="Recipe">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={140}
          required
          className={`${inputCls} text-lg font-bold`}
        />
      </Field>
      {draft.sourceUrl && (
        <a
          href={draft.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-11 items-center gap-1.5 px-1 text-sm font-semibold text-accent"
        >
          <ExternalLink className="size-4" /> Original on{" "}
          {draft.sourceSite || "the web"}
        </a>
      )}
      <div className="flex gap-2.5">
        <div className="flex-1">
          <Stepper
            label="Serves"
            value={servings}
            onChange={setServings}
            max={100}
          />
        </div>
        <Field label="Minutes" className="w-28">
          <input
            inputMode="numeric"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))}
            placeholder="—"
            className={inputCls}
          />
        </Field>
      </div>
      <div role="group" aria-label="Good for" className="flex gap-2">
        {mealTypes.map((m) => {
          const on = types.includes(m);
          return (
            <button
              key={m}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setTypes(on ? types.filter((x) => x !== m) : [...types, m])
              }
              className={`h-11 flex-1 rounded-full border text-sm font-semibold ${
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
      <SectionLabel>Ingredients, one per line</SectionLabel>
      <label className="glass rounded-[20px] px-4 py-3">
        <span className="sr-only">Ingredients</span>
        <textarea
          value={ingredients}
          onChange={(e) => setIngredients(e.target.value)}
          placeholder={
            "2 tbsp olive oil\n1 onion, diced\n400 g chopped tomatoes"
          }
          className={areaCls}
        />
      </label>
      <SectionLabel>Steps, one per line</SectionLabel>
      <label className="glass rounded-[20px] px-4 py-3">
        <span className="sr-only">Steps</span>
        <textarea
          value={steps}
          onChange={(e) => setSteps(e.target.value)}
          placeholder={
            "Soften the onion in the oil.\nAdd the tomatoes and simmer 20 minutes."
          }
          className={areaCls}
        />
      </label>
      {error && (
        <p role="alert" className="px-1 text-sm text-danger-ink">
          {error}
        </p>
      )}
      <Button
        type="submit"
        className="h-14 text-[17px] font-bold"
        disabled={busy || !title.trim()}
      >
        {busy && <Loader2 className="size-5 animate-spin" />} {submitLabel}
      </Button>
    </form>
  );
}
