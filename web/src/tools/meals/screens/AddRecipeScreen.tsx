import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ExternalLink, Link2, Loader2, Pencil, Sparkles } from "lucide-react";
import type { FoundRecipe, RecipeDraft } from "@toolbox/shared";
import { Button } from "@/ui";
import { ChoiceChips, Field, inputCls } from "@/components/Chips";
import {
  aiError,
  findRecipes,
  recipeFromUrl,
  saveNewRecipe,
  setSlot,
} from "../data";
import { useMeals } from "../context";
import { RecipeForm } from "../components/RecipeForm";
import { BASE, minutesText } from "../model";

type Tab = "link" | "describe" | "type";
const providerName = { gemini: "Gemini", claude: "Claude" } as const;

const blank: RecipeDraft = {
  title: "",
  sourceUrl: null,
  sourceSite: "",
  imageUrl: null,
  servings: 2,
  totalMinutes: null,
  mealTypes: [],
  tags: [],
  ingredients: [],
  steps: [],
};

/**
 * M4 · New recipe. From a link (read exactly from the page's recipe data when it has it, else by
 * the AI), by describing it (the AI searches the web for real recipes), or typed in. Every route
 * ends on the same review form, then the shared library. Opened from a week slot, it fills it.
 */
export function AddRecipeScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { me, recipes, weeks } = useMeals();
  const [tab, setTab] = useState<Tab>("link");
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<{
    results: FoundRecipe[];
    via: "gemini" | "claude";
  } | null>(null);
  const [draft, setDraft] = useState<{ d: RecipeDraft; note: string } | null>(
    null,
  );
  const week = weeks.find((w) => w.id === params.get("week"));
  const slot = params.get("slot");
  const servings = Number(params.get("servings")) || null;

  const read = async (link: string) => {
    const existing = recipes.find(
      (r) => r.sourceUrl && sameUrl(r.sourceUrl, link),
    );
    if (existing) {
      setError(null);
      setDraft(null);
      setBusy(null);
      navigate(`${BASE}/r/${existing.id}`);
      return;
    }
    setBusy("Reading the recipe…");
    setError(null);
    try {
      const res = await recipeFromUrl(link);
      // The library may have finished loading (or the link redirected) while it was read.
      const dup = recipes.find((r) => r.sourceUrl && res.recipe.sourceUrl && sameUrl(r.sourceUrl, res.recipe.sourceUrl));
      if (dup) {
        navigate(`${BASE}/r/${dup.id}`);
        return;
      }
      setDraft({
        d: res.recipe,
        note:
          res.via === "page"
            ? "Read from the page's recipe data. Check it over, then save."
            : `${providerName[res.via]} read the page. Check it over, then save.`,
      });
    } catch (e) {
      setError(aiError(e));
    } finally {
      setBusy(null);
    }
  };

  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (description.trim().length < 3) return;
    setBusy("Searching the web for recipes…");
    setError(null);
    setFound(null);
    try {
      setFound(await findRecipes(description.trim()));
    } catch (err) {
      setError(aiError(err));
    } finally {
      setBusy(null);
    }
  };

  const save = async (d: RecipeDraft) => {
    const id = await saveNewRecipe(d, me);
    if (week && slot) {
      await setSlot(week, slot, {
        kind: "recipe",
        recipeId: id,
        title: d.title,
        servings: servings ?? d.servings,
      });
      navigate(`${BASE}/w/${week.id}`, { replace: true });
    } else navigate(`${BASE}/r/${id}`, { replace: true });
  };

  if (draft)
    return (
      <div className="flex flex-col gap-3">
        <h1 className="text-[26px] leading-tight font-bold">
          Check the recipe
        </h1>
        <p className="px-1 text-sm text-muted">{draft.note}</p>
        <RecipeForm
          draft={draft.d}
          submitLabel={
            week && slot ? "Save and add to the week" : "Save to the library"
          }
          onSubmit={save}
        />
        <Button variant="plain" onClick={() => setDraft(null)}>
          Back
        </Button>
      </div>
    );

  return (
    <div className="flex flex-col gap-3.5">
      <h1 className="text-[26px] leading-tight font-bold">New recipe</h1>
      <ChoiceChips
        label="How"
        value={tab}
        onChange={(t) => {
          setTab(t);
          setError(null);
        }}
        options={[
          {
            value: "link",
            label: (
              <>
                <Link2 className="size-4" /> Link
              </>
            ),
          },
          {
            value: "describe",
            label: (
              <>
                <Sparkles className="size-4" /> Describe
              </>
            ),
          },
          {
            value: "type",
            label: (
              <>
                <Pencil className="size-4" /> Type it
              </>
            ),
          },
        ]}
      />

      {tab === "link" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (url.trim()) void read(url.trim());
          }}
          className="flex flex-col gap-3"
        >
          <Field label="Recipe page link">
            <input
              type="url"
              inputMode="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://…"
              autoFocus
              className={inputCls}
            />
          </Field>
          <Button
            type="submit"
            className="h-14 text-[17px] font-bold"
            disabled={!!busy || !url.trim()}
          >
            {busy ? (
              <Loader2 className="size-5 animate-spin" />
            ) : (
              <Link2 className="size-5" />
            )}{" "}
            {busy ?? "Get the recipe"}
          </Button>
          <p className="px-1 text-xs text-muted">
            Paste a recipe page. Most recipe sites include the recipe in a
            standard format, so it's read exactly and for free; the AI only
            steps in for pages that don't. Either way you get clean ingredients
            and steps, with a link to the original.
          </p>
        </form>
      )}

      {tab === "describe" && (
        <>
          <form onSubmit={search} className="flex flex-col gap-3">
            <Field label="Describe the meal">
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={500}
                rows={2}
                autoFocus
                placeholder="Quick chicken shawarma bowls, no dairy, serves 4"
                className={`${inputCls} resize-none`}
              />
            </Field>
            <Button
              type="submit"
              className="h-14 text-[17px] font-bold"
              disabled={!!busy || description.trim().length < 3}
            >
              {busy ? (
                <Loader2 className="size-5 animate-spin" />
              ) : (
                <Sparkles className="size-5" />
              )}{" "}
              {busy ?? "Find recipes"}
            </Button>
          </form>
          {found && (
            <section className="flex flex-col gap-2">
              <p className="px-1 text-sm text-muted">
                {found.results.length
                  ? `${providerName[found.via]} searched the web and found ${found.results.length} real recipe${found.results.length === 1 ? "" : "s"}:`
                  : "Nothing found. Try describing it differently."}
              </p>
              {found.results.map((r) => (
                <article
                  key={r.url}
                  className="glass flex flex-col gap-2 rounded-[22px] p-3.5"
                >
                  <h2 className="text-base font-bold">{r.title}</h2>
                  <p className="text-xs text-muted">
                    {[
                      r.site,
                      minutesText(r.totalMinutes),
                      r.servings ? `serves ${r.servings}` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {r.summary && <p className="text-sm">{r.summary}</p>}
                  <div className="flex gap-2">
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noreferrer"
                      className="glass-thin flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full text-sm font-semibold"
                    >
                      <ExternalLink className="size-4" /> Look
                    </a>
                    <Button
                      className="h-11 flex-1"
                      disabled={!!busy}
                      onClick={() => void read(r.url)}
                    >
                      Pick
                    </Button>
                  </div>
                </article>
              ))}
            </section>
          )}
          <p className="px-1 text-xs text-muted">
            The AI searches the web and only suggests recipes it found
            published, each linked to its original page.
          </p>
        </>
      )}

      {tab === "type" && (
        <RecipeForm
          draft={blank}
          submitLabel={
            week && slot ? "Save and add to the week" : "Save to the library"
          }
          onSubmit={save}
        />
      )}

      {error && (
        <p
          role="alert"
          className="glass rounded-[18px] px-4 py-3 text-sm text-danger-ink"
        >
          {error}
          {/AI key/.test(error) && (
            <>
              {" "}
              <Link
                to={`${BASE}/settings`}
                className="font-semibold text-accent underline"
              >
                Open settings
              </Link>
            </>
          )}
        </p>
      )}
    </div>
  );
}

const sameUrl = (a: string, b: string) => {
  const n = (u: string) =>
    u
      .trim()
      .replace(/^https?:\/\/(www\.)?/, "")
      .replace(/[?#].*$/, "")
      .replace(/\/$/, "");
  return n(a) === n(b);
};
