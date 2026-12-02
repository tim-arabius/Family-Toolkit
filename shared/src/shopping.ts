/**
 * Shared shopping lists.
 *
 *   lists/{listId}                  ShoppingList (members, staples schedule, notification choices)
 *   lists/{listId}/items/{itemId}   ListItem (need | cart)
 *   lists/{listId}/staples/{key}    Staple (weekly regulars)
 *   lists/{listId}/history/{key}    HistoryEntry (what's been bought, for quick add and staple suggestions)
 *
 * `key` is the normalised item name, so "Milk" and " milk " are the same thing.
 */
import { z } from "zod";
import { epochMs } from "./models.js";

export const aisles = [
  "produce",
  "dairy",
  "bakery",
  "meat",
  "pantry",
  "frozen",
  "drinks",
  "household",
  "other",
] as const;
export type Aisle = (typeof aisles)[number];

export const aisleLabels: Record<Aisle, string> = {
  produce: "Produce",
  dairy: "Dairy & eggs",
  bakery: "Bakery",
  meat: "Meat & fish",
  pantry: "Pantry",
  frozen: "Frozen",
  drinks: "Drinks",
  household: "Household",
  other: "Other",
};

const member = z.object({ name: z.string().default(""), email: z.string().default("") });

export const shoppingListSchema = z.object({
  name: z.string().min(1).max(60),
  createdBy: z.string(),
  createdAt: epochMs,
  members: z.record(z.string(), member),
  memberUids: z.array(z.string()).min(1),
  /** Day (0 = Sunday) and hour staples go on the list each week; null = only when you tap Add. */
  staplesDay: z.number().int().min(0).max(6).nullable().default(4),
  staplesHour: z.number().int().min(0).max(23).default(18),
  /** "YYYY-MM-DD" of the last scheduled staples run, so it happens once per week across phones. */
  staplesAddedFor: z.string().nullable().default(null),
  /** Who wants a notification when someone else adds items / finishes shopping. */
  notifyAdds: z.array(z.string()).default([]),
  notifyDone: z.array(z.string()).default([]),
  updatedAt: epochMs,
});
export type ShoppingList = z.infer<typeof shoppingListSchema>;

export const listItemSchema = z.object({
  name: z.string().min(1).max(80),
  key: z.string().min(1),
  qty: z.number().positive().nullable().default(null),
  unit: z.string().max(12).default(""),
  note: z.string().max(120).default(""),
  aisle: z.enum(aisles).default("other"),
  status: z.enum(["need", "cart"]).default("need"),
  addedBy: z.string(),
  addedAt: epochMs,
  /** True when the weekly staples run put it there. */
  fromStaples: z.boolean().default(false),
  checkedBy: z.string().nullable().default(null),
  checkedAt: epochMs.nullable().default(null),
  /** Came from a trip to-do: shown to shoppers (who may not be on the trip) and kept in sync with it. */
  todo: z
    .object({
      tripId: z.string(),
      todoId: z.string(),
      tripTitle: z.string().default(""),
      forNames: z.array(z.string()).default([]),
      due: z.string().nullable().default(null),
    })
    .nullable()
    .default(null),
  /** Came from a Meals week ("Meals · 7–13 Dec"). Shoppers see the badge, not the recipes. */
  meals: z.object({ weekId: z.string(), label: z.string() }).nullable().default(null),
  /** "Claude" when an assistant added it for `addedBy`. */
  via: z.string().nullable().default(null),
});
export type ListItem = z.infer<typeof listItemSchema>;

export const stapleSchema = z.object({
  name: z.string().min(1).max(80),
  qty: z.number().positive().nullable().default(null),
  unit: z.string().max(12).default(""),
  note: z.string().max(120).default(""),
  aisle: z.enum(aisles).default("other"),
  createdAt: epochMs,
});
export type Staple = z.infer<typeof stapleSchema>;

export const historyEntrySchema = z.object({
  name: z.string().min(1),
  count: z.number().int().nonnegative().default(0),
  lastAt: epochMs.nullable().default(null),
  qty: z.number().positive().nullable().default(null),
  unit: z.string().default(""),
  aisle: z.enum(aisles).default("other"),
  /** Week numbers (see weekNumber) it was bought in, newest last, at most 8. */
  weeks: z.array(z.number().int()).default([]),
});
export type HistoryEntry = z.infer<typeof historyEntrySchema>;

/** Callable listNotify: tell the list's other members about added items or a finished shop. */
export interface ListNotifyRequest {
  listId: string;
  kind: "added" | "done";
  /** Item names (added) or how many were bought (done). */
  names?: string[];
  count?: number;
}

/**
 * Callable linkSync: keep a trip to-do and its shopping item in step. `side` is where the change
 * happened; the server checks the caller belongs there and that the two really are linked, then
 * updates the other one (the caller may not be a member of it).
 */
export interface LinkSyncRequest {
  side: "todo" | "item";
  tripId: string;
  todoId: string;
  listId: string;
  itemId: string;
  /** done = item in the cart / to-do done; unlink = the link was removed on `side`. */
  action: "done" | "undone" | "unlink";
}

// ---- Names, amounts, aisles -------------------------------------------------------------

/** Normalised name used as an id: lower case, single spaces, no punctuation at the ends. */
export function itemKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
    .replace(/\//g, "-")
    .slice(0, 80);
}

/** Tidy a typed name: first letter capitalised, rest as typed. */
export const displayName = (name: string) => {
  const t = name.trim().replace(/\s+/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/**
 * Read an amount typed with the name: "2 milk", "milk x2", "milk 2", "1.5 kg rice",
 * "rice 5kg", "eggs ×30". Returns the name without the amount.
 */
export function parseQuickAdd(input: string): { name: string; qty: number | null; unit: string } {
  const s = input.trim().replace(/\s+/g, " ");
  const units =
    "kg|g|l|ml|lb|lbs|oz|pack|packs|pcs|dozen|bunch|bunches|bag|bags|box|boxes|bottle|bottles|can|cans|tin|tins|loaf|loaves";
  const num = "(\\d+(?:[.,]\\d+)?)";
  const lead = new RegExp(`^${num}\\s*(${units})?\\s*(?:x|×)?\\s+(.+)$`, "i").exec(s);
  if (lead) return { name: lead[3]!, qty: Number(lead[1]!.replace(",", ".")), unit: normUnit(lead[2]) };
  const trail = new RegExp(`^(.+?)\\s+(?:x|×)?\\s*${num}\\s*(${units})?$`, "i").exec(s);
  if (trail) return { name: trail[1]!, qty: Number(trail[2]!.replace(",", ".")), unit: normUnit(trail[3]) };
  return { name: s, qty: null, unit: "" };
}
const normUnit = (u: string | undefined) => {
  if (!u) return "";
  const l = u.toLowerCase();
  return l === "l" ? "L" : l === "ml" ? "ml" : l === "lbs" ? "lb" : l;
};

/** "2 L", "6", "" */
export const amountText = (qty: number | null, unit: string) =>
  qty === null
    ? unit
      ? unit
      : ""
    : `${Number.isInteger(qty) ? qty : qty.toFixed(1).replace(/\.0$/, "")}${unit ? ` ${unit}` : ""}`;

const aisleWords: [Aisle, string[]][] = [
  ["frozen", ["frozen", "ice cream", "ice-cream", "ice lolly", "popsicle", "fish fingers"]],
  [
    "household",
    [
      "dish",
      "dishwasher",
      "detergent",
      "soap",
      "tissue",
      "toilet",
      "bin bag",
      "rubbish bag",
      "trash bag",
      "foil",
      "cling",
      "sponge",
      "bleach",
      "shampoo",
      "conditioner",
      "toothpaste",
      "toothbrush",
      "batteries",
      "bulb",
      "napkin",
      "paper towel",
      "kitchen roll",
      "wipes",
      "nappies",
      "diapers",
      "laundry",
      "fabric",
      "cleaner",
      "deodorant",
      "razor",
      "baking paper",
    ],
  ],
  [
    "drinks",
    [
      "water",
      "juice",
      "soda",
      "cola",
      "pepsi",
      "sparkling",
      "lemonade",
      "iced tea",
      "energy drink",
      "kombucha",
      "sprite",
      "7up",
    ],
  ],
  [
    "dairy",
    [
      "milk",
      "yoghurt",
      "yogurt",
      "laban",
      "labneh",
      "cheese",
      "halloumi",
      "feta",
      "mozzarella",
      "cheddar",
      "parmesan",
      "butter",
      "cream",
      "egg",
      "ghee",
      "kefir",
    ],
  ],
  [
    "meat",
    [
      "chicken",
      "beef",
      "lamb",
      "mince",
      "steak",
      "fish",
      "salmon",
      "tuna steak",
      "shrimp",
      "prawn",
      "turkey",
      "sausage",
      "bacon",
      "ham",
      "meatball",
      "kofta",
      "burger",
      "veal",
      "liver",
    ],
  ],
  [
    "bakery",
    [
      "bread",
      "sourdough",
      "pita",
      "pitta",
      "bagel",
      "croissant",
      "bun",
      "tortilla",
      "wrap",
      "baguette",
      "rolls",
      "muffin",
      "cake",
      "samoon",
      "naan",
      "khubz",
    ],
  ],
  [
    "produce",
    [
      "tomato",
      "banana",
      "apple",
      "lemon",
      "lime",
      "orange",
      "onion",
      "garlic",
      "potato",
      "spinach",
      "lettuce",
      "cucumber",
      "avocado",
      "carrot",
      "pepper",
      "capsicum",
      "coriander",
      "cilantro",
      "mint",
      "parsley",
      "basil",
      "dill",
      "ginger",
      "mushroom",
      "broccoli",
      "cauliflower",
      "zucchini",
      "courgette",
      "eggplant",
      "aubergine",
      "grape",
      "berries",
      "strawberry",
      "strawberries",
      "blueberry",
      "blueberries",
      "raspberry",
      "raspberries",
      "melon",
      "watermelon",
      "mango",
      "pear",
      "peach",
      "plum",
      "kiwi",
      "pineapple",
      "dates",
      "salad",
      "rocket",
      "arugula",
      "kale",
      "celery",
      "cabbage",
      "beetroot",
      "corn",
      "chilli",
      "chili",
      "fruit",
      "veg",
      "herbs",
      "pomegranate",
      "fig",
    ],
  ],
  [
    "pantry",
    [
      "rice",
      "pasta",
      "spaghetti",
      "noodle",
      "oil",
      "flour",
      "sugar",
      "salt",
      "tahini",
      "beans",
      "lentil",
      "chickpea",
      "spice",
      "cumin",
      "paprika",
      "coffee",
      "tea",
      "honey",
      "sauce",
      "ketchup",
      "mayo",
      "mustard",
      "vinegar",
      "cereal",
      "oats",
      "granola",
      "nuts",
      "almond",
      "peanut",
      "jam",
      "tin",
      "canned",
      "tuna",
      "stock",
      "cube",
      "biscuit",
      "cookie",
      "crisps",
      "chips",
      "chocolate",
      "snack",
      "bulgur",
      "couscous",
      "quinoa",
      "yeast",
      "baking",
      "cocoa",
      "olives",
      "pickles",
      "hummus",
      "syrup",
    ],
  ],
];

/** Phrases that would otherwise land in the wrong aisle by one of their words. */
const aislePhrases: [string, Aisle][] = [
  ["peanut butter", "pantry"],
  ["coconut milk", "pantry"],
  ["coconut cream", "pantry"],
  ["condensed milk", "pantry"],
  ["evaporated milk", "pantry"],
  ["cream cheese", "dairy"],
  ["sour cream", "dairy"],
  ["ice cream", "frozen"],
  ["frozen", "frozen"],
  ["baking soda", "pantry"],
  ["bi-carb", "pantry"],
  ["bicarbonate of soda", "pantry"],
  ["baking powder", "pantry"],
  ["cornflour", "pantry"],
  ["corn starch", "pantry"],
  ["cornstarch", "pantry"],
  ["corn flour", "pantry"],
  ["soy sauce", "pantry"],
  ["fish sauce", "pantry"],
  ["oyster sauce", "pantry"],
  ["tomato paste", "pantry"],
  ["tomato puree", "pantry"],
  ["chopped tomatoes", "pantry"],
  ["canned tomatoes", "pantry"],
  ["stock cube", "pantry"],
  ["coconut oil", "pantry"],
  ["sesame oil", "pantry"],
  ["olive oil", "pantry"],
  ["vegetable oil", "pantry"],
  ["cooking wine", "pantry"],
  ["vinegar", "pantry"],
  ["garlic powder", "pantry"],
  ["onion powder", "pantry"],
  ["chilli flakes", "pantry"],
  ["chili flakes", "pantry"],
  ["peanut", "pantry"],
  ["butter beans", "pantry"],
  ["frozen peas", "frozen"],
  ["white pepper", "pantry"],
  ["black pepper", "pantry"],
  ["peppercorn", "pantry"],
  ["ground pepper", "pantry"],
];

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Best-guess aisle for a new item; history (where it was last put) wins. Whole words only, plurals allowed. */
export function guessAisle(name: string, remembered?: Aisle | null): Aisle {
  if (remembered) return remembered;
  const k = itemKey(name);
  const has = (w: string) => new RegExp(`(^|[\\s-])${escape(w)}(s|es)?($|[\\s-])`).test(k);
  for (const [phrase, aisle] of aislePhrases) if (has(phrase)) return aisle;
  for (const [aisle, words] of aisleWords) if (words.some(has)) return aisle;
  return "other";
}

// ---- Weeks, staples, suggestions --------------------------------------------------------

/** Whole weeks since 1970 (weeks starting Monday), in the given UTC offset (minutes). */
export const weekNumber = (t: number, offsetMin = 0) => Math.floor(((t + offsetMin * 60_000) / 86_400_000 + 3) / 7);

/**
 * The most recent scheduled staples time at or before `now` ("YYYY-MM-DD" in local time), or null
 * if staples aren't scheduled. `offsetMin` is the phone's UTC offset.
 */
export function lastStaplesRun(
  list: Pick<ShoppingList, "staplesDay" | "staplesHour">,
  now: number,
  offsetMin: number,
): string | null {
  if (list.staplesDay === null) return null;
  const local = new Date(now + offsetMin * 60_000);
  for (let back = 0; back < 8; back++) {
    const d = new Date(
      Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - back, list.staplesHour),
    );
    if (d.getUTCDay() === list.staplesDay && d.getTime() <= local.getTime()) return d.toISOString().slice(0, 10);
  }
  return null;
}

/** Should this phone add the staples now? Once per scheduled run, and never for a run before the list existed. */
export function staplesDue(
  list: Pick<ShoppingList, "staplesDay" | "staplesHour" | "staplesAddedFor" | "createdAt">,
  now: number,
  offsetMin: number,
): string | null {
  const run = lastStaplesRun(list, now, offsetMin);
  if (!run || run === list.staplesAddedFor) return null;
  const created = new Date(list.createdAt + offsetMin * 60_000).toISOString().slice(0, 10);
  return run >= created ? run : null;
}

/** Bought in at least 3 of the last 4 weeks and not already a staple: worth suggesting. */
export function suggestStaples(
  history: (HistoryEntry & { id: string })[],
  stapleKeys: Set<string>,
  thisWeek: number,
): (HistoryEntry & { id: string })[] {
  return history.filter((h) => {
    if (stapleKeys.has(h.id)) return false;
    const recent = new Set(h.weeks.filter((w) => w > thisWeek - 4 && w <= thisWeek));
    return recent.size >= 3;
  });
}

/** History updated for a purchase this week (count, last bought, usual amount, aisle, recent weeks). */
export function recordPurchase(
  prev: HistoryEntry | undefined,
  item: Pick<ListItem, "name" | "qty" | "unit" | "aisle">,
  now: number,
  week: number,
): HistoryEntry {
  const weeks = [...(prev?.weeks ?? []).filter((w) => w !== week), week].slice(-8);
  return {
    name: item.name,
    count: (prev?.count ?? 0) + 1,
    lastAt: now,
    qty: item.qty ?? prev?.qty ?? null,
    unit: item.qty !== null ? item.unit : (prev?.unit ?? item.unit),
    aisle: item.aisle,
    weeks,
  };
}

/** Quick-add suggestions for typed text: history matches first (most bought), then staples. */
export function matchSuggestions<T extends { id: string; name: string; count?: number }>(
  text: string,
  pool: T[],
  max = 5,
): T[] {
  const q = itemKey(text);
  if (!q) return [];
  const scored = pool
    .map((p) => {
      const k = p.id;
      const score = k === q ? 3 : k.startsWith(q) ? 2 : k.split(" ").some((w) => w.startsWith(q)) ? 1 : 0;
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || (b.p.count ?? 0) - (a.p.count ?? 0) || a.p.name.localeCompare(b.p.name));
  const seen = new Set<string>();
  return scored.flatMap(({ p }) => (seen.has(p.id) ? [] : (seen.add(p.id), [p]))).slice(0, max);
}
