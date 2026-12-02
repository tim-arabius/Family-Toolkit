import { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  amountLabel,
  listItemSchema,
  mealTypes,
  mealWeekSchema,
  weekStartOf,
  weekHas,
  parseIngredientLine,
  planListMerge,
  recipeSchema,
  scaleIngredient,
  siteOf,
  slotKey,
  weekDates,
  weekIngredients,
  type MealWeek,
  type Recipe,
  type RecipeDraft,
  type Slot,
} from "@toolbox/shared";
import { readRecipeFromUrl } from "../meals.js";
import { notifyList } from "../shopping.js";
import { firstName, safeId, ToolError, type Ctx } from "./context.js";
import { addTool } from "./tool.js";

const BASE = "/tools/meals";
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const range = (start: string) => {
  const d = weekDates(start);
  const [a, b] = [d[0]!, d[6]!];
  const m = (s: string) => months[Number(s.slice(5, 7)) - 1];
  return m(a) === m(b) ? `${Number(a.slice(8))} – ${Number(b.slice(8))} ${m(b)}` : `${Number(a.slice(8))} ${m(a)} – ${Number(b.slice(8))} ${m(b)}`;
};
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const parseDay = (s: string) => new Date(`${s}T12:00:00Z`);
const weekStartIso = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return weekStartOf(new Date(y!, m! - 1, d!));
};

export function mealsTools(server: McpServer, ctx: Ctx) {
  const { db, user } = ctx;
  const recipes = async () =>
    (await db.collection("recipes").get()).docs.flatMap((d) => {
      const r = recipeSchema.safeParse(d.data());
      return r.success ? [{ ...r.data, id: d.id }] : [];
    });
  const recipe = async (id: string) => {
    const r = recipeSchema.safeParse((await db.doc(`recipes/${safeId(id)}`).get()).data());
    if (!r.success) throw new ToolError("Recipe not found. Use list_recipes to find its id.");
    return { ...r.data, id };
  };
  const myWeeks = async () =>
    (await db.collection("weeks").where("memberUids", "array-contains", user.uid).get()).docs.flatMap((d) => {
      const r = mealWeekSchema.safeParse(d.data());
      return r.success ? [{ ...r.data, id: d.id }] : [];
    });
  const weekView = async (w: MealWeek & { id: string }) => ({
    week_id: w.id,
    dates: range(w.start),
    start: w.start,
    shared_with: Object.values(w.members).map((m) => m.name || m.email),
    meals: weekDates(w.start).flatMap((d) =>
      mealTypes.flatMap((m) => {
        const s = w.slots[slotKey(d, m)];
        if (!s) return [];
        return [{ date: d, meal: m, ...(s.kind === "recipe" ? { recipe: s.title, recipe_id: s.recipeId, servings: s.servings } : { [s.kind === "out" ? "eating_out" : "leftovers"]: s.note || true }) }];
      }),
    ),
    shopped: w.shopped ? `${w.shopped.count} items sent to ${w.shopped.listName}` : null,
    link: ctx.link(`${BASE}/w/${w.id}`),
  });

  addTool(server, ctx, "list_recipes", {
    title: "Search the recipe library",
    description: "Recipes in the shared Toolbox library (everyone's). Filter by words in the title or ingredients, meal type, or quick (30 min or less). Shows when each was last planned, to avoid repeats.",
    input: {
      query: z.string().optional(),
      meal_type: z.enum(mealTypes).optional(),
      quick: z.boolean().optional(),
      favourites_only: z.boolean().optional(),
    },
    readOnly: true,
  }, async ({ query, meal_type, quick, favourites_only }) => {
    const q = (query ?? "").trim().toLowerCase();
    const list = (await recipes())
      .filter((r) => !q || r.title.toLowerCase().includes(q) || r.ingredients.some((i) => i.name.toLowerCase().includes(q)))
      .filter((r) => !meal_type || r.mealTypes.includes(meal_type))
      .filter((r) => !quick || (r.totalMinutes ?? 999) <= 30)
      .filter((r) => !favourites_only || r.favoriteUids.includes(user.uid))
      .sort((a, b) => a.title.localeCompare(b.title))
      .slice(0, 100);
    return {
      summary: `${list.length} recipe${list.length === 1 ? "" : "s"}.`,
      data: list.map((r) => ({
        recipe_id: r.id,
        title: r.title,
        minutes: r.totalMinutes,
        serves: r.servings,
        meal_types: r.mealTypes,
        times_planned: r.cookedCount,
        last_planned: r.lastCookedAt ? new Date(r.lastCookedAt).toISOString().slice(0, 10) : null,
        favourite: r.favoriteUids.includes(user.uid),
        source: r.sourceSite || null,
      })),
    };
  });

  addTool(server, ctx, "get_recipe", {
    title: "Get a recipe",
    description: "A recipe's ingredients (scaled to servings if given) and steps.",
    input: { recipe_id: z.string(), servings: z.number().int().min(1).max(100).optional() },
    readOnly: true,
  }, async ({ recipe_id, servings }) => {
    const r = await recipe(recipe_id);
    const f = (servings ?? r.servings) / r.servings;
    return {
      summary: r.title,
      data: {
        title: r.title,
        serves: servings ?? r.servings,
        minutes: r.totalMinutes,
        ingredients: r.ingredients.map((i) => {
          const s = scaleIngredient(i, f);
          return [amountLabel(s.qty, s.unit), s.name].filter(Boolean).join(" ") + (s.note ? `, ${s.note}` : "");
        }),
        steps: r.steps,
        original: r.sourceUrl,
        link: ctx.link(`${BASE}/r/${r.id}`),
      },
    };
  });

  addTool(server, ctx, "add_recipe", {
    title: "Add a recipe to the library",
    description:
      "Save a recipe to the shared library. Either give source_url alone (Toolbox reads the recipe from the page) or give the recipe yourself (title, ingredients one per line with amounts, steps); include source_url whenever it came from a web page. Returns the existing recipe if that page is already in the library.",
    input: {
      source_url: z.string().url().optional(),
      title: z.string().max(140).optional(),
      servings: z.number().int().min(1).max(100).optional(),
      total_minutes: z.number().int().positive().optional(),
      meal_types: z.array(z.enum(mealTypes)).optional(),
      ingredients: z.array(z.string().max(300)).max(80).optional().describe('e.g. ["2 tbsp olive oil", "1 onion, diced"]'),
      steps: z.array(z.string().max(2000)).max(60).optional(),
    },
  }, async (a) => {
    const all = await recipes();
    const norm = (u: string) => u.trim().replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/$/, "");
    if (a.source_url) {
      const dup = all.find((r) => r.sourceUrl && norm(r.sourceUrl) === norm(a.source_url!));
      if (dup) return { summary: `“${dup.title}” is already in the library.`, data: { recipe_id: dup.id, link: ctx.link(`${BASE}/r/${dup.id}`) } };
    }
    let draft: RecipeDraft;
    if (a.title && (a.ingredients?.length || a.steps?.length)) {
      draft = {
        title: a.title.trim(),
        sourceUrl: a.source_url ?? null,
        sourceSite: a.source_url ? siteOf(a.source_url) : "",
        imageUrl: null,
        servings: a.servings ?? 2,
        totalMinutes: a.total_minutes ?? null,
        mealTypes: a.meal_types ?? [],
        tags: [],
        ingredients: (a.ingredients ?? []).map((l) => l.trim()).filter(Boolean).map(parseIngredientLine),
        steps: (a.steps ?? []).map((s) => s.trim()).filter(Boolean),
      };
    } else if (a.source_url) {
      draft = (await readRecipeFromUrl(a.source_url)).recipe;
      if (a.meal_types?.length) draft.mealTypes = a.meal_types;
    } else throw new ToolError("Give a source_url, or a title with ingredients and steps.");
    const now = Date.now();
    const full: Recipe = { ...draft, createdBy: user.uid, createdByName: user.name, createdAt: now, updatedAt: now, cookedCount: 0, lastCookedAt: null, favoriteUids: [], via: ctx.via };
    const ref = await db.collection("recipes").add(full);
    await ctx.log("meals", `Added recipe: ${full.title}`, "Recipes", `${BASE}/r/${ref.id}`);
    return { summary: `Added “${full.title}” (${full.ingredients.length} ingredients, ${full.steps.length} steps).`, data: { recipe_id: ref.id, link: ctx.link(`${BASE}/r/${ref.id}`) } };
  });

  addTool(server, ctx, "delete_recipe", {
    title: "Delete a recipe",
    description: "Remove a recipe from the shared library. Only recipes you added.",
    input: { recipe_id: z.string() },
    destructive: true,
  }, async ({ recipe_id }) => {
    const r = await recipe(recipe_id);
    if (r.createdBy !== user.uid) throw new ToolError("Only whoever added a recipe can delete it.");
    await db.doc(`recipes/${r.id}`).delete();
    await ctx.log("meals", `Deleted recipe: ${r.title}`, "Recipes");
    return { summary: `Deleted “${r.title}”.` };
  });

  addTool(server, ctx, "list_weeks", {
    title: "List meal plan weeks",
    description: "Meal plan weeks you're on (yours and ones shared with you), newest first.",
    input: {},
    readOnly: true,
  }, async () => {
    const ws = (await myWeeks()).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 12);
    return { summary: `${ws.length} week${ws.length === 1 ? "" : "s"}.`, data: ws.map((w) => ({ week_id: w.id, dates: range(w.start), start: w.start, meals_planned: Object.keys(w.slots).length, shared_with: Object.values(w.members).map((m) => m.name || m.email) })) };
  });

  addTool(server, ctx, "get_week", {
    title: "Get a week's meal plan",
    description: "The plan for the week containing a date (weeks run Sunday to Saturday): which meals are planned, eating out or leftovers. Creates nothing; use create_week if there's none.",
    input: { week_id: z.string().optional(), date: isoDate.optional().describe("Any date in the week; default today") },
    readOnly: true,
  }, async ({ week_id, date }) => {
    if (week_id) return { summary: "The week's plan.", data: await weekView(await ctx.week(week_id)) };
    const day = date ?? new Date().toISOString().slice(0, 10);
    const start = weekStartIso(day);
    const ws = (await myWeeks()).filter((w) => weekHas(w.start, day)).sort((a, b) => (a.createdBy === user.uid ? -1 : b.createdBy === user.uid ? 1 : 0));
    if (!ws.length) return { summary: `No plan yet for ${range(start)}. Use create_week to start one.`, data: { start } };
    return { summary: `The plan for ${range(start)}.`, data: await weekView(ws[0]!) };
  });

  addTool(server, ctx, "create_week", {
    title: "Start a week's meal plan",
    description: "Start the plan for the week containing a date (Sunday to Saturday), optionally shared with others on Toolbox. Returns your existing plan for that week if you already have one.",
    input: { date: isoDate.describe("Any date in the week"), share_with_emails: z.array(z.string()).optional() },
  }, async ({ date, share_with_emails }) => {
    const start = weekStartIso(date);
    const mine = (await myWeeks()).find((w) => weekHas(w.start, date) && w.createdBy === user.uid);
    if (mine) return { summary: `You already have a plan for ${range(start)}.`, data: await weekView(mine) };
    const people = [{ uid: user.uid, name: user.name, email: user.email }];
    for (const e of share_with_emails ?? []) {
      const p = await ctx.person(e);
      if (!people.some((x) => x.uid === p.uid)) people.push(p);
    }
    const now = Date.now();
    const week: MealWeek = {
      start,
      createdBy: user.uid,
      createdAt: now,
      members: Object.fromEntries(people.map((p) => [p.uid, { name: p.name, email: p.email }])),
      memberUids: people.map((p) => p.uid),
      slots: {},
      showBreakfast: false,
      shopped: null,
      updatedAt: now,
    };
    const ref = await db.collection("weeks").add(week);
    await ctx.log("meals", `Started the plan for ${range(start)}`, "Meals", `${BASE}/w/${ref.id}`);
    return { summary: `Started the plan for ${range(start)}.`, data: await weekView({ ...week, id: ref.id }) };
  });

  addTool(server, ctx, "set_meals", {
    title: "Plan meals in a week",
    description:
      "Set one or more meals in a week. Each is a recipe from the library (recipe_id, with servings), eating out (with an optional note) or leftovers (note like \"Monday's curry\"), or clear to empty it. Breakfast, lunch and dinner are all optional.",
    input: {
      week_id: z.string(),
      meals: z
        .array(
          z.object({
            date: isoDate,
            meal: z.enum(mealTypes),
            recipe_id: z.string().optional(),
            servings: z.number().int().min(1).max(100).optional().describe("Default: the recipe's servings"),
            eating_out: z.string().max(120).optional().describe("Note, e.g. 'With the Al-Rashids'; empty string for none"),
            leftovers: z.string().max(120).optional(),
            clear: z.boolean().optional(),
          }),
        )
        .min(1)
        .max(30),
    },
  }, async ({ week_id, meals }) => {
    const w = await ctx.week(week_id);
    const dates = new Set(weekDates(w.start));
    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    const counts = new Map<string, { delta: number; last: number }>();
    const done: string[] = [];
    for (const m of meals) {
      if (!dates.has(m.date)) throw new ToolError(`${m.date} isn't in this week (${range(w.start)}).`);
      const key = slotKey(m.date, m.meal);
      let slot: Slot | null;
      if (m.clear) slot = null;
      else if (m.recipe_id) {
        const r = await recipe(m.recipe_id);
        slot = { kind: "recipe", recipeId: r.id, title: r.title, servings: m.servings ?? r.servings };
      } else if (m.eating_out !== undefined) slot = { kind: "out", note: m.eating_out };
      else if (m.leftovers !== undefined) slot = { kind: "leftovers", note: m.leftovers };
      else throw new ToolError(`Say what ${m.date} ${m.meal} is: recipe_id, eating_out, leftovers or clear.`);
      patch[`slots.${key}`] = slot ?? FieldValue.delete();
      const prev = w.slots[key];
      const bump = (id: string, d: number) => {
        const c = counts.get(id) ?? { delta: 0, last: 0 };
        c.delta += d;
        if (d > 0) c.last = Math.max(c.last, parseDay(m.date).getTime());
        counts.set(id, c);
      };
      if (prev?.kind === "recipe") bump(prev.recipeId, -1);
      if (slot?.kind === "recipe") bump(slot.recipeId, 1);
      // Later entries for the same slot in this call see this one.
      if (slot) w.slots[key] = slot;
      else delete w.slots[key];
      done.push(slot ? `${m.date} ${m.meal}: ${slot.kind === "recipe" ? slot.title : slot.kind === "out" ? "eating out" : "leftovers"}` : `${m.date} ${m.meal}: cleared`);
    }
    await db.doc(`weeks/${w.id}`).update(patch);
    for (const [id, c] of counts)
      if (c.delta) await db.doc(`recipes/${id}`).update({ cookedCount: FieldValue.increment(c.delta), ...(c.last ? { lastCookedAt: c.last } : {}) }).catch(() => undefined);
    const planned = meals.filter((m) => m.recipe_id).length;
    await ctx.log("meals", planned ? `Planned ${planned} meal${planned === 1 ? "" : "s"}` : `Changed ${meals.length} meal${meals.length === 1 ? "" : "s"}`, `Meals · ${range(w.start)}`, `${BASE}/w/${w.id}`);
    return { summary: `Updated ${meals.length} meal${meals.length === 1 ? "" : "s"} in ${range(w.start)}.`, data: { changes: done, link: ctx.link(`${BASE}/w/${w.id}`) } };
  });

  const ingredientsOf = async (w: MealWeek) => {
    const ids = [...new Set(Object.values(w.slots).flatMap((s) => (s.kind === "recipe" ? [s.recipeId] : [])))];
    const rs = new Map<string, Recipe>();
    for (const id of ids) {
      const r = recipeSchema.safeParse((await db.doc(`recipes/${id}`).get()).data());
      if (r.success) rs.set(id, r.data);
    }
    return weekIngredients(w, (id) => rs.get(id));
  };

  addTool(server, ctx, "week_shopping", {
    title: "A week's shopping",
    description: "Everything the week's planned recipes need, scaled to their servings and combined (e.g. onions across three recipes). Ask the person what they already have before send_week_to_list.",
    input: { week_id: z.string() },
    readOnly: true,
  }, async ({ week_id }) => {
    const w = await ctx.week(week_id);
    const { meals, needed } = await ingredientsOf(w);
    return {
      summary: `${needed.length} ingredients for ${meals} meal${meals === 1 ? "" : "s"} in ${range(w.start)}.`,
      data: needed.map((n) => ({ name: n.name, amount: amountLabel(n.qty, n.unit) || null, aisle: n.aisle, for: n.from })),
    };
  });

  addTool(server, ctx, "send_week_to_list", {
    title: "Send a week's shopping to a list",
    description:
      "Put the week's ingredients on a shopping list (see list_shopping_lists), leaving out anything named in `have`. They go in by aisle with a 'Meals · dates' badge; items already on the list get the amount added instead of a duplicate. Shoppers see the items, not the recipes.",
    input: {
      week_id: z.string(),
      list_id: z.string(),
      have: z.array(z.string()).optional().describe("Ingredient names the person already has"),
    },
  }, async ({ week_id, list_id, have }) => {
    const w = await ctx.week(week_id);
    const list = await ctx.list(list_id);
    const { needed } = await ingredientsOf(w);
    const skip = new Set((have ?? []).map((h) => h.trim().toLowerCase()));
    const toBuy = needed.filter((n) => !skip.has(n.name.toLowerCase()) && !skip.has(n.key));
    if (!toBuy.length) return { summary: "Nothing to add." };
    const snap = await db.collection(`lists/${list.id}/items`).get();
    const existing = snap.docs.flatMap((d) => {
      const r = listItemSchema.safeParse(d.data());
      return r.success ? [{ id: d.id, item: r.data }] : [];
    });
    const now = Date.now();
    const label = `Meals · ${range(w.start)}`;
    const plan = planListMerge(existing, toBuy, { uid: user.uid, weekId: w.id, label, now, via: ctx.via });
    const batch = db.batch();
    for (const u of plan.updates) batch.update(db.doc(`lists/${list.id}/items/${u.id}`), u.patch);
    for (const item of plan.creates) batch.set(db.collection(`lists/${list.id}/items`).doc(), item);
    batch.update(db.doc(`lists/${list.id}`), { updatedAt: now });
    batch.update(db.doc(`weeks/${w.id}`), { shopped: { at: now, listId: list.id, listName: list.name, count: toBuy.length }, updatedAt: now });
    await batch.commit();
    if (plan.creates.length) await notifyList(user.uid, { listId: list.id, kind: "added", names: plan.creates.map((c) => c.name) }, ctx.via).catch(() => undefined);
    await ctx.log("meals", `Sent ${toBuy.length} items to ${list.name}`, `Meals · ${range(w.start)}`, `/tools/shopping/l/${list.id}`);
    return {
      summary: `Added ${plan.creates.length} new item${plan.creates.length === 1 ? "" : "s"} to ${list.name} and topped up ${plan.updates.length} already there.`,
      data: { link: ctx.link(`/tools/shopping/l/${list.id}`) },
    };
  });

  addTool(server, ctx, "share_week", {
    title: "Share a week's plan",
    description: "Let someone on Toolbox see and change a week's meal plan.",
    input: { week_id: z.string(), email: z.string() },
  }, async ({ week_id, email }) => {
    const w = await ctx.week(week_id);
    const p = await ctx.person(email);
    if (w.memberUids.includes(p.uid)) return { summary: `${p.name || p.email} already has this week.` };
    await db.doc(`weeks/${w.id}`).update({ [`members.${p.uid}`]: { name: p.name, email: p.email }, memberUids: FieldValue.arrayUnion(p.uid), updatedAt: Date.now() });
    await ctx.log("meals", `Shared ${range(w.start)} with ${firstName(p.name || p.email)}`, "Meals", `${BASE}/w/${w.id}`);
    return { summary: `Shared ${range(w.start)} with ${p.name || p.email}.` };
  });
}
