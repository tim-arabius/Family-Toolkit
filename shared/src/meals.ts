/**
 * Meals: a shared recipe library, weekly plans, and turning a week into a shopping list.
 *
 *   recipes/{id}     Recipe       shared with everyone on Toolbox
 *   weeks/{id}       MealWeek     one week's plan, shared with its members
 *   config/meals     MealsConfig  which AI to use (keys live in write-only config/integrations)
 *
 * Reading recipe pages (schema.org JSON-LD), parsing ingredient lines and combining a week's
 * ingredients are plain code here: free, testable, and the same whichever AI is chosen.
 */
import { z } from "zod";
import { epochMs } from "./models.js";
import { aisles, guessAisle, itemKey, type Aisle, type ListItem } from "./shopping.js";

export const mealTypes = ["breakfast", "lunch", "dinner"] as const;
export type MealType = (typeof mealTypes)[number];
export const mealLabels: Record<MealType, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
};

export const ingredientSchema = z.object({
  qty: z.number().positive().nullable().default(null),
  unit: z.string().max(20).default(""),
  name: z.string().min(1).max(120),
  /** "diced", "to taste"… */
  note: z.string().max(120).default(""),
  aisle: z.enum(aisles).default("other"),
});
export type Ingredient = z.infer<typeof ingredientSchema>;

export const recipeSchema = z.object({
  title: z.string().min(1).max(140),
  sourceUrl: z.string().max(2000).nullable().default(null),
  sourceSite: z.string().max(120).default(""),
  imageUrl: z.string().max(2000).nullable().default(null),
  servings: z.number().int().min(1).max(100).default(2),
  totalMinutes: z.number().int().positive().nullable().default(null),
  mealTypes: z.array(z.enum(mealTypes)).default([]),
  tags: z.array(z.string().max(30)).max(12).default([]),
  ingredients: z.array(ingredientSchema).max(80).default([]),
  steps: z.array(z.string().max(2000)).max(60).default([]),
  createdBy: z.string(),
  createdByName: z.string().default(""),
  createdAt: epochMs,
  updatedAt: epochMs,
  /** Times it's been planned into a week. */
  cookedCount: z.number().int().nonnegative().default(0),
  favoriteUids: z.array(z.string()).default([]),
  /** "Claude" when an assistant added it. */
  via: z.string().nullable().default(null),
  lastCookedAt: epochMs.nullable().default(null),
});
export type Recipe = z.infer<typeof recipeSchema>;
/** What import/AI returns before it's saved to the library. */
export type RecipeDraft = Omit<
  Recipe,
  | "createdBy"
  | "createdByName"
  | "createdAt"
  | "updatedAt"
  | "cookedCount"
  | "lastCookedAt"
  | "favoriteUids"
  | "via"
>;

export const slotSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("recipe"),
    recipeId: z.string(),
    title: z.string(),
    servings: z.number().int().min(1).max(100),
  }),
  z.object({ kind: z.literal("out"), note: z.string().max(120).default("") }),
  z.object({
    kind: z.literal("leftovers"),
    note: z.string().max(120).default(""),
  }),
]);
export type Slot = z.infer<typeof slotSchema>;

const member = z.object({
  name: z.string().default(""),
  email: z.string().default(""),
});

export const mealWeekSchema = z.object({
  /** First day, "YYYY-MM-DD": a Sunday (weeks made before December 2026 start on Monday). */
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  createdBy: z.string(),
  createdAt: epochMs,
  members: z.record(z.string(), member),
  memberUids: z.array(z.string()).min(1),
  /** Keyed "YYYY-MM-DD:lunch". Missing = nothing planned (every slot is optional). */
  slots: z.record(z.string(), slotSchema).default({}),
  showBreakfast: z.boolean().default(false),
  /** Last time this week's ingredients went to a shopping list. */
  shopped: z
    .object({
      at: epochMs,
      listId: z.string(),
      listName: z.string(),
      count: z.number(),
    })
    .nullable()
    .default(null),
  updatedAt: epochMs,
});
export type MealWeek = z.infer<typeof mealWeekSchema>;

export const aiProviders = ["gemini", "claude"] as const;
export type AiProvider = (typeof aiProviders)[number];

/** Per person (users/{uid}/tools/meals/prefs/main). */
export const mealsPrefsSchema = z.object({
  /** Shopping list "Shop for this week" adds to by default. */
  defaultListId: z.string().nullable().default(null),
});
export type MealsPrefs = z.infer<typeof mealsPrefsSchema>;

/** config/meals: readable by everyone approved. Keys are separate and write-only. */
export const mealsConfigSchema = z.object({
  provider: z.enum(aiProviders).default("gemini"),
  geminiModel: z.string().default("gemini-3.6-flash"),
  claudeModel: z.string().default("claude-opus-5-5"),
  updatedAt: epochMs.default(0),
});
export type MealsConfig = z.infer<typeof mealsConfigSchema>;

// Callables
export interface RecipeFromUrlRequest {
  url: string;
}
export interface RecipeFromUrlResponse {
  recipe: RecipeDraft;
  /** "page" = read from the page's recipe data (no AI); otherwise the provider that read it. */
  via: "page" | AiProvider;
}
export interface FindRecipesRequest {
  description: string;
}
export interface FoundRecipe {
  title: string;
  url: string;
  site: string;
  summary: string;
  totalMinutes: number | null;
  servings: number | null;
}
export interface FindRecipesResponse {
  results: FoundRecipe[];
  via: AiProvider;
}
export interface AiKeyStatus {
  set: boolean;
  setBy: string | null;
  setAt: number | null;
}
export interface MealsAiStatus {
  provider: AiProvider;
  gemini: AiKeyStatus;
  claude: AiKeyStatus;
  /** Set when a test call was requested. */
  test?: { ok: boolean; message: string };
}

// ---- Weeks and dates ---------------------------------------------------------------------

/** "YYYY-MM-DD" for a local date. */
export const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Sunday that starts the week containing `d` (local time). Meal weeks run Sunday to Saturday. */
export function weekStartOf(d: Date): string {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - x.getDay());
  return isoDate(x);
}

/** Whether `date` falls in the 7 days starting `start` (weeks made before the switch start on Mondays). */
export const weekHas = (start: string, date: string) => {
  const d = weekDates(start);
  return date >= d[0]! && date <= d[6]!;
};

/** The 7 dates of a week starting `start`. */
export function weekDates(start: string): string[] {
  const [y, m, d] = start.split("-").map(Number);
  return Array.from({ length: 7 }, (_, i) =>
    isoDate(new Date(y!, m! - 1, d! + i)),
  );
}

export const slotKey = (date: string, meal: MealType) => `${date}:${meal}`;

// ---- Ingredient lines ----------------------------------------------------------------------

const fractions: Record<string, number> = {
  "½": 0.5,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 0.25,
  "¾": 0.75,
  "⅛": 0.125,
  "⅕": 0.2,
};

const unitAliases: Record<string, string> = {
  teaspoon: "tsp",
  teaspoons: "tsp",
  tsp: "tsp",
  tsps: "tsp",
  t: "tsp",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  tbsp: "tbsp",
  tbsps: "tbsp",
  tbs: "tbsp",
  tbl: "tbsp",
  T: "tbsp",
  cup: "cup",
  cups: "cup",
  c: "cup",
  gram: "g",
  grams: "g",
  g: "g",
  gr: "g",
  kilogram: "kg",
  kilograms: "kg",
  kg: "kg",
  kgs: "kg",
  milliliter: "ml",
  milliliters: "ml",
  millilitre: "ml",
  millilitres: "ml",
  ml: "ml",
  liter: "L",
  liters: "L",
  litre: "L",
  litres: "L",
  l: "L",
  ounce: "oz",
  ounces: "oz",
  oz: "oz",
  pound: "lb",
  pounds: "lb",
  lb: "lb",
  lbs: "lb",
  clove: "clove",
  cloves: "clove",
  can: "can",
  cans: "can",
  tin: "can",
  tins: "can",
  pinch: "pinch",
  pinches: "pinch",
  bunch: "bunch",
  bunches: "bunch",
  slice: "slice",
  slices: "slice",
  stick: "stick",
  sticks: "stick",
  head: "head",
  heads: "head",
  sprig: "sprig",
  sprigs: "sprig",
  stem: "stem",
  stems: "stem",
  stalk: "stalk",
  stalks: "stalk",
  dash: "dash",
  dashes: "dash",
  handful: "handful",
  handfuls: "handful",
  packet: "pack",
  packets: "pack",
  pack: "pack",
  packs: "pack",
  package: "pack",
  packages: "pack",
};

/** A number at the start: "1", "1.5", "1 1/2", "1½", "½", "3/4", "2-3" (takes the upper). */
function leadingNumber(s: string): { value: number; rest: string } | null {
  let m =
    /^(\d+(?:[.,]\d+)?)\s*[-–to]+\s*(\d+(?:[.,]\d+)?)(?=\s|[a-zA-Z]|$)/.exec(s);
  if (m)
    return {
      value: Number(m[2]!.replace(",", ".")),
      rest: s.slice(m[0].length),
    };
  m = /^(\d+)\s+(\d+)\/(\d+)/.exec(s);
  if (m)
    return {
      value: Number(m[1]) + Number(m[2]) / Number(m[3]),
      rest: s.slice(m[0].length),
    };
  m = /^(\d+)?\s*([½⅓⅔¼¾⅛⅕])/.exec(s);
  if (m)
    return {
      value: (m[1] ? Number(m[1]) : 0) + fractions[m[2]!]!,
      rest: s.slice(m[0].length),
    };
  m = /^(\d+)\/(\d+)/.exec(s);
  if (m)
    return { value: Number(m[1]) / Number(m[2]), rest: s.slice(m[0].length) };
  m = /^(\d+(?:[.,]\d+)?)/.exec(s);
  if (m)
    return {
      value: Number(m[1]!.replace(",", ".")),
      rest: s.slice(m[0].length),
    };
  return null;
}

/** "2 tbsp olive oil", "3 cloves garlic, minced", "200g chicken (thighs)", "Salt to taste". */
export function parseIngredientLine(line: string): Ingredient {
  let s = line
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-•*▢□]\s*/, "");
  let qty: number | null = null;
  let unit = "";
  // "Pinch of salt", "a dash of pepper": an amount with no number.
  const pinch = /^(an?\s+)?(pinch|dash|splash|drizzle|handful)\s+(of\s+)?/i.exec(s);
  if (pinch) {
    qty = 1;
    unit = unitAliases[pinch[2]!.toLowerCase()] ?? pinch[2]!.toLowerCase();
    s = s.slice(pinch[0].length);
  }
  const num = pinch ? null : leadingNumber(s);
  if (num && num.value > 0) {
    qty = Math.round(num.value * 1000) / 1000;
    s = num.rest.trim();
    // "(14 oz)" style size after the number is kept in the note.
    const u = /^([a-zA-Z]+)\.?(?=\s|$|\))/.exec(s);
    if (u) {
      const alias = unitAliases[u[1]!] ?? unitAliases[u[1]!.toLowerCase()];
      if (alias && !(u[1] === "c" && !/^c\.?\s/.test(s))) {
        unit = alias;
        s = s.slice(u[0].length).trim();
      }
    }
    s = s.replace(/^of\s+/i, "");
  }
  // Bracketed asides, nested or not ("(, sliced (white or brown))"), become the note.
  const notes: string[] = [];
  let outside = "";
  let depth = 0;
  let inner = "";
  for (const ch of s) {
    if (ch === "(") {
      if (depth++ > 0) inner += ch;
    } else if (ch === ")" && depth > 0) {
      if (--depth > 0) inner += ch;
      else {
        notes.push(inner);
        inner = "";
        outside += " ";
      }
    } else if (depth > 0) inner += ch;
    else outside += ch;
  }
  if (inner) notes.push(inner);
  s = outside.replace(/\s+/g, " ").trim();
  const comma = s.indexOf(",");
  if (comma > 0) {
    notes.unshift(s.slice(comma + 1));
    s = s.slice(0, comma).trim();
  }
  const note = notes
    .map((n) =>
      n
        .replace(/^\((.*)\)$/, "$1")
        .replace(/^[\s,;]+|[\s,;]+$/g, "")
        .replace(/\s+/g, " "),
    )
    .filter(Boolean)
    .join("; ");
  const name = s || line.trim();
  return {
    qty,
    unit,
    name: name.slice(0, 120),
    note: note.slice(0, 120),
    aisle: guessAisle(name),
  };
}

// ---- Combining and scaling ------------------------------------------------------------------

type Dim = "mass" | "volume" | "count" | string;
const toBase: Record<string, { dim: Dim; f: number }> = {
  g: { dim: "mass", f: 1 },
  kg: { dim: "mass", f: 1000 },
  oz: { dim: "mass", f: 28.3495 },
  lb: { dim: "mass", f: 453.592 },
  ml: { dim: "volume", f: 1 },
  L: { dim: "volume", f: 1000 },
  tsp: { dim: "volume", f: 4.92892 },
  tbsp: { dim: "volume", f: 14.7868 },
  cup: { dim: "volume", f: 240 },
  "": { dim: "count", f: 1 },
};
const dimOf = (unit: string) => toBase[unit] ?? { dim: `unit:${unit}`, f: 1 };

/** Words that don't change what you buy: "fresh basil" = "basil". */
const fillerWords =
  /\b(fresh|freshly|large|medium|small|ripe|organic|boneless|skinless|chopped|diced|sliced|minced|finely|roughly|grated|peeled|whole|raw|extra[- ]virgin)\b/gi;

/** Singular, lower-case, no filler: the identity used to combine ingredients across recipes. */
export function ingredientKey(name: string): string {
  const base = itemKey(name.replace(fillerWords, " ").replace(/\s+/g, " "))
    .split(" ")
    .map((w) =>
      w.length > 3 && w.endsWith("ies")
        ? w.slice(0, -3) + "y"
        : w.length > 4 && /(oes|ches|shes|sses)$/.test(w)
          ? w.slice(0, -2)
          : w.length > 3 && w.endsWith("s") && !w.endsWith("ss")
            ? w.slice(0, -1)
            : w,
    )
    .join(" ");
  return base || itemKey(name);
}

/** Things recipes list that nobody buys. */
const notBought = /^((cold|warm|hot|boiling|tap|ice) )?water$|^ice( cube)?$/;

/** "Medium carrot" → "carrot": sizes don't belong on a shopping list. */
const shoppingName = (name: string) => name.replace(/^(large|medium|small|big)\s+/i, "");

export interface NeededIngredient {
  key: string;
  name: string;
  qty: number | null;
  unit: string;
  aisle: Aisle;
  /** Recipe titles that need it. */
  from: string[];
}

/** Show a combined amount in a friendly unit: 1500 g → 1.5 kg, 45 ml → 3 tbsp. */
function present(
  dim: Dim,
  baseQty: number,
  preferred: string,
): { qty: number; unit: string } {
  const round = (n: number) =>
    n >= 10
      ? Math.round(n)
      : Math.round(n * 4) / 4 || Math.round(n * 100) / 100;
  if (dim === "mass") {
    if (preferred === "oz" || preferred === "lb") {
      const lb = baseQty / 453.592;
      return lb >= 1
        ? { qty: round(lb), unit: "lb" }
        : { qty: round(baseQty / 28.3495), unit: "oz" };
    }
    return baseQty >= 1000
      ? { qty: round(baseQty / 1000), unit: "kg" }
      : { qty: Math.round(baseQty), unit: "g" };
  }
  if (dim === "volume") {
    if (preferred === "ml" || preferred === "L") {
      return baseQty >= 1000
        ? { qty: round(baseQty / 1000), unit: "L" }
        : { qty: Math.round(baseQty), unit: "ml" };
    }
    if (baseQty >= 60) {
      const cups = round(baseQty / 240);
      return { qty: cups, unit: cups > 1 ? "cups" : "cup" };
    }
    if (baseQty >= 14) return { qty: round(baseQty / 14.7868), unit: "tbsp" };
    return { qty: round(baseQty / 4.92892), unit: "tsp" };
  }
  return { qty: round(baseQty), unit: preferred };
}

/**
 * A week's ingredients, combined: each recipe scaled to the servings planned, then the same
 * ingredient added up across recipes where the units are compatible (mass with mass, volume with
 * volume, counts with counts). Amount-less lines ("salt to taste") are listed once.
 */
export function combineIngredients(
  uses: { recipeTitle: string; ingredients: Ingredient[]; factor: number }[],
): NeededIngredient[] {
  const groups = new Map<
    string,
    {
      name: string;
      aisle: Aisle;
      from: Set<string>;
      dim: Dim;
      base: number | null;
      unit: string;
    }
  >();
  for (const u of uses) {
    for (const ing of u.ingredients) {
      const key = ingredientKey(ing.name);
      if (notBought.test(key)) continue;
      const { dim, f } = dimOf(ing.unit);
      const gk = `${key}|${ing.qty === null ? "none" : dim}`;
      const g = groups.get(gk) ?? {
        name: shoppingName(ing.name),
        aisle: ing.aisle,
        from: new Set<string>(),
        dim,
        base: null,
        unit: ing.unit,
      };
      g.from.add(u.recipeTitle);
      if (ing.qty !== null) g.base = (g.base ?? 0) + ing.qty * u.factor * f;
      groups.set(gk, g);
    }
  }
  const out: NeededIngredient[] = [];
  for (const [gk, g] of groups) {
    const key = gk.split("|")[0]!;
    const amount = g.base === null ? null : present(g.dim, g.base, g.unit);
    out.push({
      key,
      name: g.name,
      qty: amount?.qty ?? null,
      unit: amount?.unit ?? "",
      aisle: g.aisle,
      from: [...g.from],
    });
  }
  // An amount-less line is redundant next to the same ingredient with an amount.
  const withQty = new Set(out.filter((o) => o.qty !== null).map((o) => o.key));
  return out
    .filter((o) => o.qty !== null || !withQty.has(o.key))
    .sort(
      (a, b) =>
        aisles.indexOf(a.aisle) - aisles.indexOf(b.aisle) ||
        a.name.localeCompare(b.name),
    );
}

const vulgar: [number, string][] = [
  [0.125, "⅛"],
  [0.25, "¼"],
  [1 / 3, "⅓"],
  [0.5, "½"],
  [2 / 3, "⅔"],
  [0.75, "¾"],
];

/** "1½ tbsp", "¾ cup", "180 g": amounts as cooks write them. */
export function amountLabel(qty: number | null, unit: string): string {
  if (qty === null) return unit;
  // Scaled-up metric amounts read better in the bigger unit: 1500 ml → 1.5 L.
  if ((unit === "g" || unit === "ml") && qty >= 1000)
    return amountLabel(Math.round(qty / 10) / 100, unit === "g" ? "kg" : "L");
  const whole = Math.floor(qty);
  const frac = qty - whole;
  const metric = ["g", "kg", "ml", "L"].includes(unit);
  const f = metric ? undefined : vulgar.find(([v]) => Math.abs(v - frac) < 0.04);
  const n = f ? `${whole || ""}${f[1]}` : frac < 0.01 ? String(whole) : String(Math.round(qty * 100) / 100);
  const shown = unit === "cup" && qty > 1 ? "cups" : unit;
  return shown ? `${n} ${shown}` : n;
}

/** Scale an ingredient for display ("2 tbsp" × 1.5 = "3 tbsp"). */
export const scaleIngredient = (i: Ingredient, factor: number): Ingredient => ({
  ...i,
  qty: i.qty === null ? null : Math.round(i.qty * factor * 100) / 100,
});

// ---- Reading recipe pages ---------------------------------------------------------------------

/** "PT1H30M" → 90. */
export function isoMinutes(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i.exec(v.trim());
  if (!m) return null;
  const total =
    Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  return total > 0 ? total : null;
}

const text = (v: unknown): string =>
  (typeof v === "string" ? v : "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

function instructions(v: unknown): string[] {
  if (typeof v === "string")
    return v
      .split(/\n+|(?<=\.)\s+(?=\d+\.\s)/)
      .map(text)
      .filter(Boolean);
  if (!Array.isArray(v)) return [];
  return v
    .flatMap((s): string[] => {
      if (typeof s === "string") return [text(s)];
      if (s && typeof s === "object") {
        const o = s as Record<string, unknown>;
        if (o["@type"] === "HowToSection" || Array.isArray(o.itemListElement))
          return instructions(o.itemListElement);
        return [text(o.text ?? o.name)];
      }
      return [];
    })
    .filter(Boolean);
}

function findRecipeNode(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findRecipeNode(n);
      if (r) return r;
    }
    return null;
  }
  const o = node as Record<string, unknown>;
  const type = o["@type"];
  if (type === "Recipe" || (Array.isArray(type) && type.includes("Recipe")))
    return o;
  return findRecipeNode(o["@graph"]) ?? findRecipeNode(o.mainEntity);
}

const mealTypeOf = (cats: string): MealType[] =>
  mealTypes.filter(
    (m) =>
      new RegExp(`\\b${m}\\b`, "i").test(cats) ||
      (m === "dinner" && /\b(main|supper|entr[ée]e)\b/i.test(cats)),
  );

/** A recipe from a page's schema.org JSON-LD, or null if it has none. */
export function recipeFromHtml(html: string, url: string): RecipeDraft | null {
  const blocks = [
    ...html.matchAll(
      /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
    ),
  ];
  for (const b of blocks) {
    let data: unknown;
    try {
      data = JSON.parse(b[1]!.trim());
    } catch {
      continue;
    }
    const r = findRecipeNode(data);
    if (!r) continue;
    const ingredients = (
      Array.isArray(r.recipeIngredient) ? r.recipeIngredient : []
    )
      .map((l) => text(l))
      .filter(Boolean)
      .slice(0, 80)
      .map(parseIngredientLine);
    const steps = instructions(r.recipeInstructions).slice(0, 60);
    if (!ingredients.length && !steps.length) continue;
    const yieldText = Array.isArray(r.recipeYield)
      ? String(r.recipeYield[0])
      : String(r.recipeYield ?? "");
    const servings = Number(/\d+/.exec(yieldText)?.[0] ?? "") || 2;
    const image = Array.isArray(r.image) ? r.image[0] : r.image;
    const imageUrl =
      typeof image === "string"
        ? image
        : image && typeof image === "object"
          ? String((image as { url?: unknown }).url ?? "") || null
          : null;
    const cats = [r.recipeCategory, r.keywords]
      .flat()
      .filter((x) => typeof x === "string")
      .join(" ");
    return {
      title: text(r.name) || "Recipe",
      sourceUrl: url,
      sourceSite: siteOf(url),
      imageUrl,
      servings: Math.min(Math.max(servings, 1), 100),
      totalMinutes:
        isoMinutes(r.totalTime) ??
        ((isoMinutes(r.prepTime) ?? 0) + (isoMinutes(r.cookTime) ?? 0) || null),
      mealTypes: mealTypeOf(cats),
      tags: [],
      ingredients,
      steps,
    };
  }
  return null;
}

export const siteOf = (url: string) =>
  (/^https?:\/\/([^/?#:]+)/i.exec(url)?.[1] ?? "")
    .toLowerCase()
    .replace(/^www\./, "");

/** Visible text of a page, for an AI to read when there's no recipe data. */
export function pageText(html: string, max = 40_000): string {
  return text(
    html
      .replace(
        /<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi,
        " ",
      )
      .replace(/<br\s*\/?>|<\/(p|li|h\d|div)>/gi, "\n"),
  ).slice(0, max);
}

/** Validate and tidy whatever an AI returned into a recipe draft. */
export function draftFromAi(
  raw: unknown,
  url: string | null,
): RecipeDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const lines = Array.isArray(o.ingredients) ? o.ingredients : [];
  const ingredients = lines
    .map((l) =>
      typeof l === "string"
        ? parseIngredientLine(l)
        : l && typeof l === "object"
          ? normalizeAiIngredient(l as Record<string, unknown>)
          : null,
    )
    .filter((x): x is Ingredient => !!x)
    .slice(0, 80);
  const steps = (Array.isArray(o.steps) ? o.steps : [])
    .map((s) => text(String(s)))
    .filter(Boolean)
    .slice(0, 60);
  const title = text(String(o.title ?? ""));
  if (!title || (!ingredients.length && !steps.length)) return null;
  const types = Array.isArray(o.mealTypes)
    ? o.mealTypes.filter((m): m is MealType =>
        mealTypes.includes(m as MealType),
      )
    : [];
  return {
    title: title.slice(0, 140),
    sourceUrl: url,
    sourceSite: url ? siteOf(url) : "",
    imageUrl:
      typeof o.imageUrl === "string" && /^https?:/.test(o.imageUrl)
        ? o.imageUrl
        : null,
    servings: Math.min(Math.max(Math.round(Number(o.servings) || 2), 1), 100),
    totalMinutes:
      Number(o.totalMinutes) > 0 ? Math.round(Number(o.totalMinutes)) : null,
    mealTypes: types,
    tags: [],
    ingredients,
    steps,
  };
}

function normalizeAiIngredient(o: Record<string, unknown>): Ingredient | null {
  const name = text(String(o.name ?? ""));
  if (!name) return null;
  const qty = Number(o.qty);
  const u = String(o.unit ?? "").trim();
  return {
    qty: qty > 0 ? Math.round(qty * 1000) / 1000 : null,
    unit: unitAliases[u] ?? unitAliases[u.toLowerCase()] ?? u.slice(0, 20),
    name: name.slice(0, 120),
    note: text(String(o.note ?? "")).slice(0, 120),
    aisle: guessAisle(name),
  };
}

/** The first JSON object or array in a model's reply (they sometimes wrap it in ``` fences or prose). */
export function parseAiJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1];
  for (const candidate of [fenced, text]) {
    if (!candidate) continue;
    const start = candidate.search(/[[{]/);
    if (start < 0) continue;
    const open = candidate[start]!;
    const end = candidate.lastIndexOf(open === "{" ? "}" : "]");
    if (end <= start) continue;
    try {
      return JSON.parse(candidate.slice(start, end + 1));
    } catch {
      /* try the next */
    }
  }
  return null;
}

// ---- Sending a week's ingredients to a shopping list ---------------------------------------

export interface ListMergePlan {
  /** Patches for items already waiting on the list (by item id). */
  updates: { id: string; patch: Partial<ListItem> }[];
  /** New items to add. */
  creates: ListItem[];
}

/**
 * How a week's ingredients go onto a list (used by the app and by Claude): items already waiting
 * get the amount added when the units match, take the amount if they had none, or get a note;
 * everything else is a new item with the "Meals · dates" badge.
 */
export function planListMerge(
  existing: { id: string; item: ListItem }[],
  needed: NeededIngredient[],
  o: { uid: string; weekId: string; label: string; now: number; via?: string | null },
): ListMergePlan {
  // Match on the ingredient (singular, no filler words), so "Onion" tops up "Onions".
  const waiting = new Map(existing.filter((e) => e.item.status === "need").map((e) => [ingredientKey(e.item.name), e]));
  const fits = (unit: string) => unit.length <= 12;
  const plan: ListMergePlan = { updates: [], creates: [] };
  for (let n of needed) {
    const name = n.name.charAt(0).toUpperCase() + n.name.slice(1);
    const key = itemKey(name);
    const have = waiting.get(ingredientKey(name));
    // Nobody buys half a lemon: whole things round up.
    if (n.qty !== null && !n.unit) n = { ...n, qty: Math.ceil(n.qty - 0.01) };
    const amount = n.qty === null ? "" : `${n.qty}${n.unit ? ` ${n.unit}` : ""}`;
    if (have) {
      if (n.qty !== null && have.item.qty === null && !have.item.unit && fits(n.unit))
        plan.updates.push({ id: have.id, patch: { qty: n.qty, unit: n.unit } });
      else if (n.qty !== null && have.item.qty !== null && have.item.unit === n.unit)
        plan.updates.push({ id: have.id, patch: { qty: Math.round((have.item.qty + n.qty) * 100) / 100 } });
      else if (amount)
        plan.updates.push({
          id: have.id,
          patch: { note: [have.item.note, `+ ${amount} for meals`].filter(Boolean).join("; ").slice(0, 120) },
        });
      continue;
    }
    const unitFits = fits(n.unit);
    plan.creates.push({
      name: name.slice(0, 80),
      key,
      qty: unitFits ? n.qty : null,
      unit: unitFits ? n.unit : "",
      note: unitFits ? "" : amount.slice(0, 120),
      aisle: n.aisle === "other" ? guessAisle(name) : n.aisle,
      status: "need",
      addedBy: o.uid,
      addedAt: o.now,
      fromStaples: false,
      checkedBy: null,
      checkedAt: null,
      todo: null,
      meals: { weekId: o.weekId, label: o.label },
      via: o.via ?? null,
    });
  }
  return plan;
}

/** The ingredients a week's planned recipes need, from the recipes it uses. */
export function weekIngredients(
  week: Pick<MealWeek, "slots">,
  recipe: (id: string) => Pick<Recipe, "title" | "ingredients" | "servings"> | undefined,
): { meals: number; needed: NeededIngredient[] } {
  const uses = Object.values(week.slots).flatMap((s) => {
    if (s.kind !== "recipe") return [];
    const r = recipe(s.recipeId);
    return r ? [{ recipeTitle: r.title, ingredients: r.ingredients, factor: s.servings / r.servings }] : [];
  });
  return { meals: uses.length, needed: combineIngredients(uses) };
}

// ---- Cooking mode: timers and ingredients per step --------------------------------------------

export interface StepTimer {
  /** "Radish · cook", "Simmer", or "Step 3". */
  label: string;
  /** Length to set (the lower end of a range like "1–2 minutes"). */
  seconds: number;
  /** Upper end of a range, if any, so the timer can offer to add the difference. */
  maxSeconds: number | null;
  /** "12 min", "1–2 min", "1 h 30". */
  text: string;
}

const wordNumbers: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, "forty-five": 45, sixty: 60, ninety: 90,
};
const cookVerbs = [
  "stir-fry", "stir fry", "simmer", "boil", "bake", "roast", "fry", "cook", "blanch", "steam", "rest", "marinate",
  "chill", "soak", "grill", "toast", "sauté", "saute", "brown", "reduce", "poach", "braise", "microwave", "knead",
  "rise", "prove", "proof", "leave", "cool", "sear", "broil", "heat", "whisk", "beat", "mix", "blend", "stir",
  "infuse", "steep", "caramelize", "caramelise", "sweat", "soften", "char", "smoke", "freeze", "set", "stand",
];

const num = String.raw`(\d+(?:[.,]\d+)?|\d*\s*[½¼¾⅓⅔]|${Object.keys(wordNumbers).sort((a, b) => b.length - a.length).join("|")})`;
const unitRe = String.raw`(hours?|hrs?|minutes?|mins?|seconds?|secs?)`;
/** "12 minutes", "1–2 minutes", "10 to 15 mins", "1 hr 20 mins", "1½ hours", "an hour and a half", "half an hour". */
const timeRe = new RegExp(
  String.raw`\b(?:half an hour|${num}\s*(?:(?:-|–|to)\s*${num}\s*)?${unitRe}(?:\s*(?:and\s*)?(\d+)\s*(minutes?|mins?))?(\s+and\s+a\s+half)?)`,
  "gi",
);

const toNumber = (s: string): number => {
  const t = s.trim().toLowerCase();
  if (t in wordNumbers) return wordNumbers[t]!;
  const frac = /([½¼¾⅓⅔])/.exec(t);
  const whole = Number(t.replace(/[½¼¾⅓⅔]/, "").replace(",", ".").trim() || 0);
  return whole + (frac ? { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 }[frac[1]!]! : 0);
};
const unitSeconds = (u: string) => (/^h/i.test(u) ? 3600 : /^m/i.test(u) ? 60 : 1);

/** "12 min", "1 h 30", "45 s". */
export function durationText(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h ? `${h} h${m ? ` ${m}` : ""}` : `${m} min`;
}

/** "Radish: Heat the oil…" → "Radish". */
export const stepLabel = (step: string) => /^\s*([A-Z][^:.!?]{1,30}):\s/.exec(step)?.[1]?.trim() ?? null;

/**
 * Timers for a step, from the times written in it. Times under a minute are left out (quicker to
 * just do it), and so are times that aren't waits ("2 hours ahead", "up to 3 hours before").
 */
export function stepTimers(step: string, stepNumber: number): StepTimer[] {
  const prefix = stepLabel(step);
  const out: StepTimer[] = [];
  for (const m of step.matchAll(timeRe)) {
    const after = step.slice(m.index! + m[0].length, m.index! + m[0].length + 20).toLowerCase();
    if (/^\s*(ahead|before|in advance|earlier|beforehand)\b/.test(after)) continue;
    let lo: number;
    let hi: number | null = null;
    if (/^half an hour/i.test(m[0])) lo = 1800;
    else {
      const u = unitSeconds(m[3]!);
      lo = toNumber(m[1]!) * u;
      if (m[2]) hi = toNumber(m[2]) * u;
      if (m[4]) lo += Number(m[4]) * 60;
      if (m[6]) {
        lo += u / 2;
        if (hi !== null) hi += u / 2;
      }
    }
    lo = Math.round(lo);
    if (hi !== null) hi = Math.round(hi);
    if ((hi ?? lo) < 60) continue;
    if (lo < 60) lo = 60;
    // The cooking word nearest before the time in the same sentence: "simmer for 12 minutes" → "Simmer".
    const before = step.slice(0, m.index).split(/[.!?]/).pop()!.toLowerCase();
    let verb: string | null = null;
    let at = -1;
    for (const v of cookVerbs) {
      // Whole words only: "boiling water" isn't "boil".
      for (const w of before.matchAll(new RegExp(String.raw`(?:^|[^a-z])(${v})s?(?![a-z])`, "g"))) {
        const k = w.index! + w[0].length;
        if (k > at) {
          at = k;
          verb = v;
        }
      }
    }
    const v = verb ? verb.replace(/ /g, "-") : null;
    const label = prefix
      ? `${prefix}${v ? ` · ${v}` : ""}`
      : v
        ? v.charAt(0).toUpperCase() + v.slice(1)
        : `Step ${stepNumber}`;
    const text = hi !== null && hi !== lo ? `${durationText(lo).replace(/ (min|s)$/, "")}–${durationText(hi)}` : durationText(lo);
    out.push({ label, seconds: lo, maxSeconds: hi !== null && hi > lo ? hi : null, text });
  }
  return out;
}

/**
 * The ingredients a step mentions: the full name ("chicken stock") or, failing that, its main word
 * ("stock"). Matching is by words, so "oil" doesn't match "boil".
 */
export function stepIngredients<T extends Pick<Ingredient, "name">>(step: string, ingredients: T[]): T[] {
  const words = ` ${step.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ")} `;
  const has = (w: string) => w.length > 2 && new RegExp(String.raw`\s${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(s|es)?\s`).test(words);
  return ingredients.filter((i) => {
    const key = ingredientKey(i.name);
    if (has(key)) return true;
    const main = key.split(" ").pop() ?? "";
    return main.length > 3 && has(main);
  });
}

/** A step split into plain text and the times in it, so cooking mode can highlight them. */
export function splitTimes(step: string): { text: string; time: boolean }[] {
  const out: { text: string; time: boolean }[] = [];
  let last = 0;
  for (const m of step.matchAll(timeRe)) {
    if (m.index! > last) out.push({ text: step.slice(last, m.index), time: false });
    out.push({ text: m[0], time: true });
    last = m.index! + m[0].length;
  }
  if (last < step.length) out.push({ text: step.slice(last), time: false });
  return out;
}
