import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  aisleLabels,
  aisles,
  amountText,
  guessAisle,
  historyEntrySchema,
  itemKey,
  listItemSchema,
  parseQuickAdd,
  type ListItem,
} from "@toolbox/shared";
import { notifyList, syncLinked } from "../shopping.js";
import { safeId, ToolError, type Ctx } from "./context.js";
import { addTool } from "./tool.js";

const BASE = "/tools/shopping";

export function shoppingTools(server: McpServer, ctx: Ctx) {
  const { db, user } = ctx;
  const itemsOf = async (listId: string) =>
    (await db.collection(`lists/${listId}/items`).get()).docs.flatMap((d) => {
      const r = listItemSchema.safeParse(d.data());
      return r.success ? [{ ...r.data, id: d.id }] : [];
    });
  /** Items by id or by name (case-insensitive). */
  const pick = (items: (ListItem & { id: string })[], refs: string[]) =>
    refs.map((ref) => {
      const k = itemKey(ref);
      const hit = items.find((i) => i.id === ref) ?? items.find((i) => i.key === k);
      if (!hit) throw new ToolError(`“${ref}” isn't on the list.`);
      return hit;
    });

  addTool(server, ctx, "list_shopping_lists", {
    title: "List shopping lists",
    description: "Shopping lists you're on, who they're shared with, and how many items are waiting.",
    input: {},
    readOnly: true,
  }, async () => {
    const snap = await db.collection("lists").where("memberUids", "array-contains", user.uid).get();
    const out = [];
    for (const d of snap.docs) {
      const l = await ctx.list(d.id).catch(() => null);
      if (!l) continue;
      const items = await itemsOf(l.id);
      out.push({
        list_id: l.id,
        name: l.name,
        shared_with: Object.values(l.members).map((m) => m.name || m.email),
        to_buy: items.filter((i) => i.status === "need").length,
        in_cart: items.filter((i) => i.status === "cart").length,
        link: ctx.link(`${BASE}/l/${l.id}`),
      });
    }
    return { summary: `${out.length} list${out.length === 1 ? "" : "s"}.`, data: out };
  });

  addTool(server, ctx, "get_shopping_list", {
    title: "Get a shopping list",
    description: "What's on a list, by aisle: items to buy, and items already in the cart.",
    input: { list_id: z.string() },
    readOnly: true,
  }, async ({ list_id }) => {
    const l = await ctx.list(list_id);
    const items = await itemsOf(l.id);
    const view = (i: ListItem & { id: string }) => ({
      item_id: i.id,
      name: i.name,
      amount: amountText(i.qty, i.unit) || null,
      note: i.note || null,
      aisle: aisleLabels[i.aisle],
      ...(i.meals ? { from: i.meals.label } : {}),
      ...(i.todo ? { trip_todo: i.todo.tripTitle } : {}),
    });
    const byAisle = (s: "need" | "cart") =>
      items.filter((i) => i.status === s).sort((a, b) => aisles.indexOf(a.aisle) - aisles.indexOf(b.aisle) || a.name.localeCompare(b.name)).map(view);
    return { summary: `${l.name}: ${items.filter((i) => i.status === "need").length} to buy.`, data: { name: l.name, to_buy: byAisle("need"), in_cart: byAisle("cart"), link: ctx.link(`${BASE}/l/${l.id}`) } };
  });

  addTool(server, ctx, "add_to_shopping_list", {
    title: "Add items to a shopping list",
    description:
      "Add items to a list. Each item is a name with an optional amount, e.g. {name: 'Milk', qty: 2} or {name: 'Rice', qty: 5, unit: 'kg'}; aisles are worked out. Items already waiting on the list are left alone; ones in the cart go back on the list.",
    input: {
      list_id: z.string(),
      items: z
        .array(
          z.object({
            name: z.string().min(1).max(80).describe("Item name; may include an amount like '2 milk'"),
            qty: z.number().positive().optional(),
            unit: z.string().max(12).optional(),
            note: z.string().max(120).optional(),
          }),
        )
        .min(1)
        .max(60),
    },
  }, async ({ list_id, items: wanted }) => {
    const l = await ctx.list(list_id);
    const items = await itemsOf(l.id);
    const now = Date.now();
    const batch = db.batch();
    const added: string[] = [];
    const back: string[] = [];
    const already: string[] = [];
    const seen = new Set<string>();
    for (const w of wanted) {
      const parsed = w.qty === undefined && !w.unit ? parseQuickAdd(w.name) : { name: w.name.trim(), qty: w.qty ?? null, unit: w.unit ?? "" };
      const key = itemKey(parsed.name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const have = items.find((i) => i.key === key);
      if (have?.status === "need") {
        already.push(have.name);
        continue;
      }
      if (have) {
        batch.update(db.doc(`lists/${l.id}/items/${have.id}`), { status: "need", checkedBy: null, checkedAt: null });
        back.push(have.name);
        continue;
      }
      const hist = historyEntrySchema.safeParse((await db.doc(`lists/${l.id}/history/${key}`).get()).data());
      const item: ListItem = {
        name: parsed.name.slice(0, 80),
        key,
        qty: parsed.qty ?? (hist.success ? hist.data.qty : null),
        unit: parsed.unit || (hist.success ? hist.data.unit : ""),
        note: w.note ?? "",
        aisle: guessAisle(parsed.name, hist.success ? hist.data.aisle : null),
        status: "need",
        addedBy: user.uid,
        addedAt: now,
        fromStaples: false,
        checkedBy: null,
        checkedAt: null,
        todo: null,
        meals: null,
        via: ctx.via,
      };
      batch.set(db.collection(`lists/${l.id}/items`).doc(), item);
      added.push(item.name);
    }
    batch.update(db.doc(`lists/${l.id}`), { updatedAt: now });
    await batch.commit();
    if (added.length || back.length) {
      await notifyList(user.uid, { listId: l.id, kind: "added", names: [...added, ...back] }, ctx.via).catch(() => undefined);
      await ctx.log("shopping", `Added ${[...added, ...back].length} item${added.length + back.length === 1 ? "" : "s"} to ${l.name}`, `Shopping · ${[...added, ...back].slice(0, 3).join(", ")}`, `${BASE}/l/${l.id}`);
    }
    return {
      summary: [
        added.length ? `Added ${added.join(", ")}.` : "",
        back.length ? `Put back on the list: ${back.join(", ")}.` : "",
        already.length ? `Already on it: ${already.join(", ")}.` : "",
      ].filter(Boolean).join(" ") || "Nothing to add.",
      data: { link: ctx.link(`${BASE}/l/${l.id}`) },
    };
  });

  addTool(server, ctx, "tick_shopping_items", {
    title: "Tick items off (or put back)",
    description: "Mark items as got (in the cart) or back to buy. Refer to items by item_id or name.",
    input: { list_id: z.string(), items: z.array(z.string()).min(1).max(60), got: z.boolean().describe("true = in the cart, false = still to buy") },
  }, async ({ list_id, items: refs, got }) => {
    const l = await ctx.list(list_id);
    const hits = pick(await itemsOf(l.id), refs);
    const now = Date.now();
    for (const i of hits) {
      await db.doc(`lists/${l.id}/items/${i.id}`).update({ status: got ? "cart" : "need", checkedBy: got ? user.uid : null, checkedAt: got ? now : null });
      if (i.todo) await syncLinked(user.uid, { side: "item", tripId: i.todo.tripId, todoId: i.todo.todoId, listId: l.id, itemId: i.id, action: got ? "done" : "undone" });
    }
    await ctx.log("shopping", `${got ? "Ticked off" : "Put back"} ${hits.map((h) => h.name).join(", ")}`, `Shopping · ${l.name}`, `${BASE}/l/${l.id}`);
    return { summary: `${got ? "Ticked off" : "Put back"}: ${hits.map((h) => h.name).join(", ")}.` };
  });

  addTool(server, ctx, "remove_shopping_items", {
    title: "Remove items from a list",
    description: "Take items off a list completely. Refer to items by item_id or name. (Whole lists can only be deleted in the app.)",
    input: { list_id: z.string(), items: z.array(z.string()).min(1).max(60) },
    destructive: true,
  }, async ({ list_id, items: refs }) => {
    const l = await ctx.list(list_id);
    const hits = pick(await itemsOf(l.id), refs);
    for (const i of hits) {
      await db.doc(`lists/${l.id}/items/${safeId(i.id)}`).delete();
      if (i.todo) await syncLinked(user.uid, { side: "item", tripId: i.todo.tripId, todoId: i.todo.todoId, listId: l.id, itemId: i.id, action: "unlink" });
    }
    await ctx.log("shopping", `Removed ${hits.map((h) => h.name).join(", ")}`, `Shopping · ${l.name}`, `${BASE}/l/${l.id}`);
    return { summary: `Removed ${hits.map((h) => h.name).join(", ")} from ${l.name}.` };
  });
}
