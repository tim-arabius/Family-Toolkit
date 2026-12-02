import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  BookOpen,
  CalendarPlus,
  Flame,
  ExternalLink,
  Heart,
  Pencil,
  Trash2,
} from "lucide-react";
import { amountLabel, scaleIngredient, type Recipe } from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { Button, EmptyState, SectionLabel } from "@/ui";
import { firstName } from "@/lib/people";
import { deleteRecipe, setFavorite } from "../data";
import { useMeals } from "../context";
import { Stepper } from "../components/Stepper";
import { BASE, mealLabels, minutesText, timesText } from "../model";

/** M5 · A recipe, scaled to the servings you pick, with a link to the original. */
export function RecipeScreen() {
  const { recipe, loading } = useMeals();
  const id = useParams().recipeId ?? "";
  const r = recipe(id);
  if (!r)
    return loading ? null : (
      <EmptyState icon={BookOpen} title="Recipe not found">
        It may have been deleted.
      </EmptyState>
    );
  return <RecipeView key={r.id} r={r} />;
}

function RecipeView({ r }: { r: WithId<Recipe> }) {
  const { me } = useMeals();
  const navigate = useNavigate();
  const [servings, setServings] = useState(r.servings);
  const [confirm, setConfirm] = useState(false);
  const factor = servings / r.servings;
  const fav = r.favoriteUids.includes(me.uid);
  const chip =
    "inline-flex h-8 items-center gap-1 rounded-full border border-white/12 bg-white/6 px-3 text-xs font-semibold";

  return (
    <div className="flex flex-col gap-3.5">
      <header className="flex items-start gap-2">
        <h1 className="flex-1 text-[26px] leading-tight font-bold">
          {r.title}
        </h1>
        <button
          type="button"
          aria-label={fav ? "Remove from favourites" : "Add to favourites"}
          aria-pressed={fav}
          onClick={() => void setFavorite(r.id, me.uid, !fav)}
          className="glass-thin flex size-11 shrink-0 items-center justify-center rounded-full"
        >
          <Heart className={`size-5 ${fav ? "fill-accent text-accent" : ""}`} />
        </button>
        <Link
          to={`${BASE}/r/${r.id}/edit`}
          aria-label="Edit recipe"
          className="glass-thin flex size-11 shrink-0 items-center justify-center rounded-full"
        >
          <Pencil className="size-5" />
        </Link>
      </header>
      <div className="flex flex-wrap gap-2">
        {r.totalMinutes && (
          <span className={chip}>{minutesText(r.totalMinutes)}</span>
        )}
        {r.mealTypes.map((m) => (
          <span key={m} className={chip}>
            {mealLabels[m]}
          </span>
        ))}
        {r.tags.map((t) => (
          <span key={t} className={chip}>
            {t}
          </span>
        ))}
        {r.sourceUrl && (
          <a
            href={r.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className={`${chip} text-accent`}
          >
            <ExternalLink className="size-3.5" /> {r.sourceSite || "Original"}
          </a>
        )}
      </div>
      {r.imageUrl && (
        <img
          src={r.imageUrl}
          alt=""
          loading="lazy"
          className="aspect-[16/9] w-full rounded-[22px] object-cover"
        />
      )}
      <Stepper
        label="Servings"
        sub={factor !== 1 ? `Scaled from ${r.servings}` : undefined}
        value={servings}
        onChange={setServings}
        max={100}
      />

      <section className="flex flex-col gap-2">
        <SectionLabel>Ingredients</SectionLabel>
        {r.ingredients.length === 0 ? (
          <p className="px-1 text-sm text-muted">None listed.</p>
        ) : (
          <ul className="glass rounded-[22px] px-4 py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
            {r.ingredients.map((raw, i) => {
              const ing = scaleIngredient(raw, factor);
              return (
                <li key={i} className="flex gap-3 py-2.5">
                  <span className="w-[72px] shrink-0 text-[15px] font-bold text-accent">
                    {amountLabel(ing.qty, ing.unit)}
                  </span>
                  <span className="text-[15px]">
                    {ing.name}
                    {ing.note && (
                      <span className="text-muted">, {ing.note}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <SectionLabel>Steps</SectionLabel>
        <ol className="flex flex-col gap-2">
          {r.steps.map((s, i) => (
            <li key={i} className="glass flex gap-3 rounded-[20px] p-3.5">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-on-accent">
                {i + 1}
              </span>
              <span className="text-[15px] leading-relaxed">{s}</span>
            </li>
          ))}
        </ol>
        {r.steps.length === 0 && r.sourceUrl && (
          <p className="px-1 text-sm text-muted">
            No steps saved; see the original.
          </p>
        )}
      </section>

      <Link
        to={`${BASE}/cook/${r.id}?servings=${servings}`}
        className="glow-accent flex h-14 items-center justify-center gap-2 rounded-full bg-accent text-[17px] font-bold text-on-accent"
      >
        <Flame className="size-5" /> Start cooking
      </Link>
      <Link
        to={`${BASE}/r/${r.id}/plan?servings=${servings}`}
        className="glass flex h-12 items-center justify-center gap-2 rounded-full text-[15px] font-semibold"
      >
        <CalendarPlus className="size-5" /> Add to a week
      </Link>
      <p className="px-1 text-center text-xs text-muted">
        In the shared library · added by {r.via ? `${r.via} for ` : ""}
        {r.createdBy === me.uid
          ? "you"
          : firstName(r.createdByName || "someone")}
        {r.cookedCount > 0 ? ` · planned ${timesText(r.cookedCount)}` : ""}
      </p>
      {r.createdBy === me.uid &&
        (confirm ? (
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => setConfirm(false)}
            >
              Keep it
            </Button>
            <Button
              variant="danger"
              className="flex-1"
              onClick={async () => {
                await deleteRecipe(r.id);
                navigate(`${BASE}/recipes`, { replace: true });
              }}
            >
              Delete for everyone
            </Button>
          </div>
        ) : (
          <Button variant="plain" onClick={() => setConfirm(true)}>
            <Trash2 className="size-4" /> Delete recipe
          </Button>
        ))}
    </div>
  );
}
