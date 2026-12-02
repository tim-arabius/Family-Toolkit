import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { itemKinds, todoStatuses, tripItemSchema, tripTodoSchema, type Trip, type TripItem, type TripTodo } from "@toolbox/shared";
import { findFlights } from "../travel.js";
import { syncLinked } from "../shopping.js";
import { firstName, safeId, ToolError, type Ctx } from "./context.js";
import { addTool } from "./tool.js";

const BASE = "/tools/travel";
const place = z
  .object({
    code: z.string().max(8).optional().describe("IATA airport code or station code, e.g. LHR"),
    name: z.string().max(80).optional().describe("Airport/station/lodging address or name"),
    city: z.string().max(60).optional(),
    terminal: z.string().max(10).optional(),
  })
  .describe("A place");
const localTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/)
  .describe('Local wall-clock time at that place, "YYYY-MM-DDTHH:mm" (or a date for lodging)');
const toPlace = (p: z.infer<typeof place> | undefined | null) =>
  p ? { code: (p.code ?? "").toUpperCase(), name: p.name ?? "", city: p.city ?? "", terminal: p.terminal ?? "" } : null;

const itemFields = {
  title: z.string().max(120).optional().describe("Lodging name (hotel, Airbnb, guesthouse…), or a title for 'other'; flights/trains can leave it empty"),
  carrier: z.string().max(80).optional().describe("Airline or rail operator, e.g. TAP Air Portugal"),
  carrier_code: z.string().max(4).optional().describe("e.g. TP"),
  number: z.string().max(10).optional().describe("Flight/train number without the code, e.g. 1351"),
  from: place.optional().describe("Departure (or the lodging's address)"),
  to: place.optional().describe("Arrival (flights and trains)"),
  start: localTime.optional(),
  end: localTime.optional().describe("Arrival / check-out, local time"),
  booking: z.string().max(40).optional().describe("Booking reference / confirmation number"),
  cabin: z.string().max(30).optional(),
  notes: z.string().max(1000).optional(),
  traveller_emails: z.array(z.string()).optional().describe("Who's on it; default everyone travelling"),
};

const tripSummary = (t: Trip & { id: string }, items: TripItem[], ctx: Ctx) => {
  const starts = items.map((i) => i.start).sort();
  return {
    trip_id: t.id,
    title: t.title,
    dates: starts.length ? `${starts[0]!.slice(0, 10)} to ${(items.map((i) => i.end || i.start).sort().pop() ?? "").slice(0, 10)}` : "no plans yet",
    people: Object.values(t.members).map((m) => `${m.name || m.email} (${m.role}${m.travelling ? "" : ", not travelling"})`),
    link: ctx.link(`${BASE}/trip/${t.id}`),
  };
};

export function travelTools(server: McpServer, ctx: Ctx) {
  const { db, user } = ctx;
  const items = async (tripId: string) =>
    (await db.collection(`trips/${tripId}/items`).get()).docs.flatMap((d) => {
      const r = tripItemSchema.safeParse(d.data());
      return r.success ? [{ ...r.data, id: d.id }] : [];
    });
  const todos = async (tripId: string) =>
    (await db.collection(`trips/${tripId}/todos`).get()).docs.flatMap((d) => {
      const r = tripTodoSchema.safeParse(d.data());
      return r.success ? [{ ...r.data, id: d.id }] : [];
    });
  const nameOf = (t: Trip, uid: string) => t.members[uid]?.name || t.members[uid]?.email || "someone";
  const uidsFor = async (t: Trip, emails: string[] | undefined) => {
    if (!emails?.length) return Object.entries(t.members).filter(([, m]) => m.travelling).map(([u]) => u);
    const out: string[] = [];
    for (const e of emails) {
      const p = await ctx.person(e);
      if (!t.memberUids.includes(p.uid)) throw new ToolError(`${e} isn't on this trip. Add them with add_trip_member first.`);
      out.push(p.uid);
    }
    return out;
  };

  addTool(server, ctx, "list_trips", { title: "List trips", description: "Trips you're on, with dates and people. Use the trip_id with the other travel tools.", input: {}, readOnly: true }, async () => {
    const snap = await db.collection("trips").where("memberUids", "array-contains", user.uid).get();
    const out = [];
    for (const d of snap.docs) {
      const t = await ctx.trip(d.id).catch(() => null);
      if (t) out.push(tripSummary(t, await items(t.id), ctx));
    }
    out.sort((a, b) => b.dates.localeCompare(a.dates));
    return { summary: `${out.length} trip${out.length === 1 ? "" : "s"}.`, data: out };
  });

  addTool(server, ctx, "get_trip", { title: "Get a trip", description: "A trip's itinerary (flights, trains, lodging, other plans, in order) and its to-do list.", input: { trip_id: z.string() }, readOnly: true }, async ({ trip_id }) => {
    const t = await ctx.trip(trip_id);
    const [its, tds] = await Promise.all([items(t.id), todos(t.id)]);
    return {
      summary: `${t.title}: ${its.length} plans, ${tds.filter((x) => x.status !== "done").length} open to-dos.`,
      data: {
        ...tripSummary(t, its, ctx),
        itinerary: its
          .sort((a, b) => a.start.localeCompare(b.start))
          .map((i) => ({
            item_id: i.id,
            kind: i.kind,
            title: i.title,
            carrier: i.carrier,
            flight: i.carrierCode || i.number ? `${i.carrierCode} ${i.number}`.trim() : "",
            from: i.from,
            to: i.to,
            start: i.start,
            end: i.end,
            booking: i.booking,
            cabin: i.cabin,
            travellers: i.travellerUids.map((u) => nameOf(t, u)),
            notes: i.notes,
          })),
        todos: tds.map((x) => ({
          todo_id: x.id,
          text: x.text,
          status: x.status,
          due: x.due,
          for: x.forUids.length ? x.forUids.map((u) => nameOf(t, u)) : ["everyone"],
          on_shopping_list: x.shop?.listName ?? null,
        })),
      },
    };
  });

  addTool(server, ctx, "create_trip", {
    title: "Create a trip",
    description: "Start a new trip. You're the organizer; add travelling companions by their Toolbox email.",
    input: {
      title: z.string().min(1).max(80).describe("e.g. Lisbon, March"),
      travelling_myself: z.boolean().optional().describe("Default true"),
      companion_emails: z.array(z.string()).optional().describe("Others travelling (they must have signed in to Toolbox once)"),
    },
  }, async ({ title, travelling_myself, companion_emails }) => {
    const members: Trip["members"] = {
      [user.uid]: { name: user.name, email: user.email, role: "organizer", travelling: travelling_myself ?? true },
    };
    for (const e of companion_emails ?? []) {
      const p = await ctx.person(e);
      members[p.uid] = { name: p.name, email: p.email, role: "traveller", travelling: true };
    }
    const trip: Trip = { title: title.trim(), createdBy: user.uid, createdAt: Date.now(), members, memberUids: Object.keys(members), followToken: null, followOpens: 0 };
    const ref = await db.collection("trips").add(trip);
    await ctx.log("travel", `Created trip ${trip.title}`, "Travel", `${BASE}/trip/${ref.id}`);
    return { summary: `Created “${trip.title}”.`, data: { trip_id: ref.id, link: ctx.link(`${BASE}/trip/${ref.id}`) } };
  });

  addTool(server, ctx, "add_trip_member", {
    title: "Add someone to a trip",
    description: "Share a trip with someone on Toolbox, as a traveller or a planner (helps plan, not travelling).",
    input: { trip_id: z.string(), email: z.string(), role: z.enum(["traveller", "planner"]).optional() },
  }, async ({ trip_id, email, role }) => {
    const t = await ctx.trip(trip_id);
    const p = await ctx.person(email);
    if (t.memberUids.includes(p.uid)) return { summary: `${p.name || p.email} is already on ${t.title}.` };
    const r = role ?? "traveller";
    await db.doc(`trips/${t.id}`).update({
      [`members.${p.uid}`]: { name: p.name, email: p.email, role: r, travelling: r === "traveller" },
      memberUids: [...t.memberUids, p.uid],
    });
    await ctx.log("travel", `Added ${firstName(p.name || p.email)} to ${t.title}`, "Travel", `${BASE}/trip/${t.id}`);
    return { summary: `Added ${p.name || p.email} to ${t.title} as a ${r}.` };
  });

  addTool(server, ctx, "lookup_flight", {
    title: "Look up a flight",
    description: "Scheduled times, airports and terminals for a flight number on a date (local departure date). Use the result to fill add_trip_item.",
    input: { flight: z.string().describe("e.g. TP1351 or TP 1351"), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) },
    readOnly: true,
  }, async ({ flight, date }) => {
    const r = await findFlights(flight, date).catch((e: Error) => {
      throw new ToolError(e.message === "no-key" ? "Flight lookup isn't set up in Toolbox (no key). Enter the times yourself." : e.message);
    });
    return { summary: r.flights.length ? `Found ${r.flights.length} flight${r.flights.length === 1 ? "" : "s"}.` : "No flight found for that number and date.", data: r.flights };
  });

  addTool(server, ctx, "add_trip_item", {
    title: "Add a flight, train, lodging or other plan",
    description: "Add one plan to a trip's itinerary. Times are local at each place. For flights, call lookup_flight first when you can.",
    input: { trip_id: z.string(), kind: z.enum(itemKinds).describe("\"hotel\" means any lodging: hotel, Airbnb, guesthouse, friend's place"), ...itemFields },
  }, async (a) => {
    const t = await ctx.trip(a.trip_id);
    if (!a.start) throw new ToolError("A start time (or check-in date) is needed.");
    const item: TripItem = {
      kind: a.kind,
      title: a.title ?? "",
      carrier: a.carrier ?? "",
      carrierCode: (a.carrier_code ?? "").toUpperCase(),
      number: a.number ?? "",
      from: toPlace(a.from) ?? { code: "", name: "", city: "", terminal: "" },
      to: a.kind === "flight" || a.kind === "train" ? toPlace(a.to) : null,
      start: a.start,
      end: a.end ?? "",
      startUtc: null,
      endUtc: null,
      aircraft: "",
      booking: a.booking ?? "",
      cabin: a.cabin ?? "",
      travellerUids: await uidsFor(t, a.traveller_emails),
      notes: a.notes ?? "",
      createdAt: Date.now(),
      via: ctx.via,
      done: { start: null, end: null },
      live: null,
    };
    const ref = await db.collection(`trips/${t.id}/items`).add(item);
    const label = describeItem(item);
    await ctx.log("travel", `Added ${label}`, `Travel · ${t.title}`, `${BASE}/trip/${t.id}`);
    return { summary: `Added ${label} to ${t.title}.`, data: { item_id: ref.id, link: ctx.link(`${BASE}/trip/${t.id}`) } };
  });

  addTool(server, ctx, "update_trip_item", {
    title: "Change a plan on a trip",
    description: "Change some fields of a flight, train, hotel or other plan. Only the fields you give change.",
    input: { trip_id: z.string(), item_id: z.string(), ...itemFields },
  }, async (a) => {
    const t = await ctx.trip(a.trip_id);
    const ref = db.doc(`trips/${t.id}/items/${safeId(a.item_id)}`);
    const cur = tripItemSchema.safeParse((await ref.get()).data());
    if (!cur.success) throw new ToolError("That plan isn't on this trip.");
    const patch: Partial<TripItem> = {};
    if (a.title !== undefined) patch.title = a.title;
    if (a.carrier !== undefined) patch.carrier = a.carrier;
    if (a.carrier_code !== undefined) patch.carrierCode = a.carrier_code.toUpperCase();
    if (a.number !== undefined) patch.number = a.number;
    if (a.from !== undefined) patch.from = toPlace(a.from);
    if (a.to !== undefined) patch.to = toPlace(a.to);
    if (a.start !== undefined) Object.assign(patch, { start: a.start, startUtc: null });
    if (a.end !== undefined) Object.assign(patch, { end: a.end, endUtc: null });
    if (a.booking !== undefined) patch.booking = a.booking;
    if (a.cabin !== undefined) patch.cabin = a.cabin;
    if (a.notes !== undefined) patch.notes = a.notes;
    if (a.traveller_emails !== undefined) patch.travellerUids = await uidsFor(t, a.traveller_emails);
    // A different flight or day: its old live status no longer applies.
    if (a.carrier_code !== undefined || a.number !== undefined || a.start !== undefined) Object.assign(patch, { live: null });
    await ref.update(patch);
    const label = describeItem({ ...cur.data, ...patch });
    await ctx.log("travel", `Changed ${label}`, `Travel · ${t.title}`, `${BASE}/trip/${t.id}`);
    return { summary: `Updated ${label}.` };
  });

  addTool(server, ctx, "delete_trip_item", {
    title: "Remove a plan from a trip",
    description: "Delete one flight, train, hotel or other plan. (Whole trips can only be deleted in the app.)",
    input: { trip_id: z.string(), item_id: z.string() },
    destructive: true,
  }, async ({ trip_id, item_id }) => {
    const t = await ctx.trip(trip_id);
    const ref = db.doc(`trips/${t.id}/items/${safeId(item_id)}`);
    const cur = tripItemSchema.safeParse((await ref.get()).data());
    if (!cur.success) throw new ToolError("That plan isn't on this trip.");
    await ref.delete();
    await ctx.log("travel", `Removed ${describeItem(cur.data)}`, `Travel · ${t.title}`, `${BASE}/trip/${t.id}`);
    return { summary: `Removed ${describeItem(cur.data)} from ${t.title}.` };
  });

  addTool(server, ctx, "add_trip_todo", {
    title: "Add a trip to-do",
    description: "Add something to get done for a trip (e.g. 'Apply for visa'), optionally for certain people and with a due date.",
    input: {
      trip_id: z.string(),
      text: z.string().min(1).max(200),
      for_emails: z.array(z.string()).optional().describe("Who it's for; default everyone on the trip"),
      due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    },
  }, async ({ trip_id, text, for_emails, due }) => {
    const t = await ctx.trip(trip_id);
    const forUids = for_emails?.length ? await uidsFor(t, for_emails) : [];
    const now = Date.now();
    const todo: TripTodo = { text: text.trim(), forUids, status: "todo", due: due ?? null, createdBy: user.uid, createdAt: now, updatedAt: now, doneAt: null, via: ctx.via, shop: null };
    const ref = await db.collection(`trips/${t.id}/todos`).add(todo);
    await ctx.log("travel", `Added to-do “${todo.text}”`, `Travel · ${t.title}`, `${BASE}/trip/${t.id}/todos`);
    return { summary: `Added “${todo.text}” to ${t.title}'s to-dos.`, data: { todo_id: ref.id } };
  });

  addTool(server, ctx, "update_trip_todo", {
    title: "Change a trip to-do",
    description: "Mark a to-do done/doing/todo, or change its text or due date. A to-do that's also on a shopping list stays in step with it.",
    input: {
      trip_id: z.string(),
      todo_id: z.string(),
      status: z.enum(todoStatuses).optional(),
      text: z.string().min(1).max(200).optional(),
      due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    },
  }, async ({ trip_id, todo_id, status, text, due }) => {
    const t = await ctx.trip(trip_id);
    const ref = db.doc(`trips/${t.id}/todos/${safeId(todo_id)}`);
    const cur = tripTodoSchema.safeParse((await ref.get()).data());
    if (!cur.success) throw new ToolError("That to-do isn't on this trip.");
    const now = Date.now();
    const patch: Record<string, unknown> = { updatedAt: now };
    if (text !== undefined) patch.text = text.trim();
    if (due !== undefined) patch.due = due;
    if (status !== undefined && status !== cur.data.status) {
      patch.status = status;
      patch.doneAt = status === "done" ? now : null;
      if (cur.data.shop && status !== "done") patch["shop.boughtBy"] = null;
    }
    await ref.update(patch);
    const shop = cur.data.shop;
    if (shop && status !== undefined && (status === "done") !== (cur.data.status === "done"))
      await syncLinked(user.uid, { side: "todo", tripId: t.id, todoId: ref.id, listId: shop.listId, itemId: shop.itemId, action: status === "done" ? "done" : "undone" });
    await ctx.log("travel", `${status === "done" ? "Ticked off" : "Changed"} “${text ?? cur.data.text}”`, `Travel · ${t.title}`, `${BASE}/trip/${t.id}/todos`);
    return { summary: "Updated the to-do." };
  });

  addTool(server, ctx, "delete_trip_todo", {
    title: "Delete a trip to-do",
    description: "Remove one to-do from a trip (and from a shopping list, if it's on one).",
    input: { trip_id: z.string(), todo_id: z.string() },
    destructive: true,
  }, async ({ trip_id, todo_id }) => {
    const t = await ctx.trip(trip_id);
    const ref = db.doc(`trips/${t.id}/todos/${safeId(todo_id)}`);
    const cur = tripTodoSchema.safeParse((await ref.get()).data());
    if (!cur.success) throw new ToolError("That to-do isn't on this trip.");
    if (cur.data.shop)
      await syncLinked(user.uid, { side: "todo", tripId: t.id, todoId: ref.id, listId: cur.data.shop.listId, itemId: cur.data.shop.itemId, action: "unlink" });
    await ref.delete();
    await ctx.log("travel", `Deleted to-do “${cur.data.text}”`, `Travel · ${t.title}`, `${BASE}/trip/${t.id}/todos`);
    return { summary: `Deleted “${cur.data.text}”.` };
  });
}

function describeItem(i: Pick<TripItem, "kind" | "title" | "carrierCode" | "number" | "start" | "to">): string {
  const date = i.start ? ` on ${i.start.slice(0, 10)}` : "";
  if (i.kind === "flight") return `flight ${`${i.carrierCode} ${i.number}`.trim() || i.title}${i.to?.code ? ` to ${i.to.code}` : ""}${date}`;
  if (i.kind === "train") return `train ${`${i.carrierCode} ${i.number}`.trim() || i.title}${date}`;
  if (i.kind === "hotel") return `${i.title || "hotel"}${i.start ? ` from ${i.start.slice(0, 10)}` : ""}`;
  return `${i.title || "plan"}${date}`;
}
