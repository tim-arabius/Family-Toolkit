import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { dayOf, nextDue, repeats, todoListSchema, todoSchema, type Todo, type TodoList } from "@toolbox/shared";
import { safeId, ToolError, type Ctx } from "./context.js";
import { addTool } from "./tool.js";
import { syncTodo } from "../todos.js";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hhmm = z.string().regex(/^\d{2}:\d{2}$/);

/**
 * To-dos for Claude. Reminders need a time zone: the server works in UTC, so a reminder is set
 * for the given local time using `utc_offset_minutes` (e.g. 60 for Paris in winter).
 */
export function todoTools(server: McpServer, ctx: Ctx) {
  const { db, user } = ctx;
  const list = async (id: string) => {
    const snap = await db.doc(`todoLists/${safeId(id)}`).get();
    const r = todoListSchema.safeParse(snap.data());
    if (!r.success || !r.data.memberUids.includes(user.uid))
      throw new ToolError("To-do list not found (or not shared with you). Use list_todo_lists to find its id.");
    return { ...r.data, id: snap.id };
  };
  const todosOf = async (id: string) =>
    (await db.collection(`todoLists/${id}/todos`).get()).docs.flatMap((d) => {
      const r = todoSchema.safeParse(d.data());
      return r.success ? [{ ...r.data, id: d.id }] : [];
    });
  const remindAt = (t: Pick<Todo, "due" | "time" | "remind">, offset: number) => {
    if (!t.remind || !t.due || !t.time) return null;
    return Date.parse(`${t.due}T${t.time}:00Z`) - offset * 60_000;
  };
  const personIn = async (l: TodoList, email: string | undefined | null) => {
    if (!email) return null;
    const p = await ctx.person(email);
    if (!l.memberUids.includes(p.uid)) throw new ToolError(`${email} isn't on this list. Share the list with them in the app first.`);
    return p.uid;
  };
  const view = (l: TodoList & { id: string }, t: Todo & { id: string }) => ({
    todo_id: t.id,
    list_id: l.id,
    list: l.name,
    title: t.title,
    note: t.note || undefined,
    due: t.due,
    time: t.time,
    repeat: t.repeat,
    for: t.forUid ? l.members[t.forUid]?.name || "someone" : "anyone",
    done: t.done,
  });

  addTool(server, ctx, "list_todo_lists", {
    title: "List to-do lists",
    description: "The person's to-do lists (Personal, Home…) with who each is shared with and how many are open. Trip to-dos are on trips (get_trip).",
    input: {},
    readOnly: true,
  }, async () => {
    const snap = await db.collection("todoLists").where("memberUids", "array-contains", user.uid).get();
    const out = [];
    for (const d of snap.docs) {
      const r = todoListSchema.safeParse(d.data());
      if (!r.success) continue;
      const ts = await todosOf(d.id);
      out.push({ list_id: d.id, name: r.data.name, shared_with: Object.values(r.data.members).map((m) => m.name || m.email), open: ts.filter((t) => !t.done).length, link: ctx.link(`/todos/list/${d.id}`) });
    }
    return { summary: `${out.length} list${out.length === 1 ? "" : "s"}.`, data: out };
  });

  addTool(server, ctx, "list_todos", {
    title: "List to-dos",
    description: "Open to-dos across all the person's lists (or one list), soonest first, with overdue ones flagged. Dates are the person's local dates.",
    input: { list_id: z.string().optional(), include_done: z.boolean().optional() },
    readOnly: true,
  }, async ({ list_id, include_done }) => {
    const ids = list_id ? [list_id] : (await db.collection("todoLists").where("memberUids", "array-contains", user.uid).get()).docs.map((d) => d.id);
    const out = [];
    for (const id of ids) {
      const l = await list(id);
      for (const t of await todosOf(l.id)) if (include_done || !t.done) out.push(view(l, t));
    }
    out.sort((a, b) => `${a.due ?? "9999"}${a.time ?? ""}`.localeCompare(`${b.due ?? "9999"}${b.time ?? ""}`));
    const today = dayOf(new Date());
    return { summary: `${out.filter((t) => !t.done).length} open to-dos.`, data: out.map((t) => ({ ...t, overdue: !t.done && !!t.due && t.due < today })) };
  });

  const fields = {
    title: z.string().min(1).max(200).optional(),
    note: z.string().max(1000).optional(),
    due: isoDate.nullable().optional().describe("Local date"),
    time: hhmm.nullable().optional().describe("Local time"),
    repeat: z.enum(repeats).optional(),
    for_email: z.string().nullable().optional().describe("Who it's for (must be on the list); null = anyone"),
    remind: z.boolean().optional().describe("Notify at the date and time"),
    utc_offset_minutes: z.number().int().min(-720).max(840).optional().describe("The person's UTC offset, for reminders; default 0"),
  };

  addTool(server, ctx, "add_todo", {
    title: "Add a to-do",
    description: "Add a to-do to a list (list_todo_lists for ids). Optional date, time, repeat (daily/weekly/monthly), who it's for, and a reminder at that time.",
    input: { list_id: z.string(), ...fields, title: z.string().min(1).max(200) },
  }, async (a) => {
    const l = await list(a.list_id);
    const now = Date.now();
    const base = { due: a.due ?? null, time: a.due ? (a.time ?? null) : null, remind: !!a.remind };
    const t: Todo = {
      title: a.title.trim(),
      note: a.note ?? "",
      ...base,
      repeat: a.repeat ?? "none",
      forUid: await personIn(l, a.for_email),
      remindAt: remindAt(base, a.utc_offset_minutes ?? 0),
      done: false,
      doneAt: null,
      doneBy: null,
      createdBy: user.uid,
      createdAt: now,
      updatedAt: now,
      updatedBy: user.uid,
      via: ctx.via,
    };
    const ref = await db.collection(`todoLists/${l.id}/todos`).add(t);
    await syncTodo(user.uid, { listId: l.id, todoId: ref.id, prev: null }).catch(() => undefined);
    await ctx.log("todos", `Added to-do “${t.title}”`, `To-dos · ${l.name}`, `/todos/item/${l.id}/${ref.id}`);
    return { summary: `Added “${t.title}” to ${l.name}.`, data: { todo_id: ref.id, link: ctx.link(`/todos/item/${l.id}/${ref.id}`) } };
  });

  addTool(server, ctx, "update_todo", {
    title: "Change a to-do",
    description: "Change a to-do's details. Only the fields you give change.",
    input: { list_id: z.string(), todo_id: z.string(), ...fields },
  }, async (a) => {
    const l = await list(a.list_id);
    const ref = db.doc(`todoLists/${l.id}/todos/${safeId(a.todo_id)}`);
    const cur = todoSchema.safeParse((await ref.get()).data());
    if (!cur.success) throw new ToolError("That to-do isn't on this list.");
    const next: Todo = { ...cur.data, updatedAt: Date.now(), updatedBy: user.uid };
    if (a.title !== undefined) next.title = a.title.trim();
    if (a.note !== undefined) next.note = a.note;
    if (a.due !== undefined) next.due = a.due;
    if (a.time !== undefined) next.time = a.time;
    if (!next.due) next.time = null;
    if (a.repeat !== undefined) next.repeat = a.repeat;
    if (a.for_email !== undefined) next.forUid = await personIn(l, a.for_email);
    if (a.remind !== undefined) next.remind = a.remind;
    next.remindAt = remindAt(next, a.utc_offset_minutes ?? 0);
    await ref.set(next);
    await syncTodo(user.uid, { listId: l.id, todoId: ref.id, prev: { forUid: cur.data.forUid, done: cur.data.done } }).catch(() => undefined);
    await ctx.log("todos", `Changed to-do “${next.title}”`, `To-dos · ${l.name}`, `/todos/item/${l.id}/${ref.id}`);
    return { summary: `Updated “${next.title}”.` };
  });

  addTool(server, ctx, "complete_todo", {
    title: "Tick off a to-do",
    description: "Mark a to-do done (or not done). A repeating one comes straight back with its next date.",
    input: { list_id: z.string(), todo_id: z.string(), done: z.boolean().optional().describe("Default true") },
  }, async ({ list_id, todo_id, done }) => {
    const l = await list(list_id);
    const ref = db.doc(`todoLists/${l.id}/todos/${safeId(todo_id)}`);
    const cur = todoSchema.safeParse((await ref.get()).data());
    if (!cur.success) throw new ToolError("That to-do isn't on this list.");
    const t = cur.data;
    const now = Date.now();
    if (done === false) {
      await ref.update({ done: false, doneAt: null, doneBy: null, updatedAt: now, updatedBy: user.uid });
      await syncTodo(user.uid, { listId: l.id, todoId: ref.id, prev: { forUid: t.forUid, done: t.done } }).catch(() => undefined);
      return { summary: `“${t.title}” is open again.` };
    }
    const next = nextDue(t.due, t.repeat, dayOf(new Date()));
    let copyId: string | null = null;
    if (!next) await ref.update({ done: true, doneAt: now, doneBy: user.uid, updatedAt: now, updatedBy: user.uid });
    else {
      const b = db.batch();
      const copy = db.collection(`todoLists/${l.id}/todos`).doc();
      copyId = copy.id;
      b.set(copy, { ...t, repeat: "none", remind: false, remindAt: null, done: true, doneAt: now, doneBy: user.uid, updatedAt: now, updatedBy: user.uid } satisfies Todo);
      const shift = t.remindAt && t.due ? Date.parse(`${next}T00:00:00Z`) - Date.parse(`${t.due}T00:00:00Z`) : 0;
      b.update(ref, { due: next, remindAt: t.remindAt ? t.remindAt + shift : null, updatedAt: now, updatedBy: user.uid });
      await b.commit();
    }
    await syncTodo(user.uid, { listId: l.id, todoId: ref.id, prev: { forUid: t.forUid, done: t.done } }).catch(() => undefined);
    if (copyId) await syncTodo(user.uid, { listId: l.id, todoId: copyId, prev: { forUid: t.forUid, done: false } }).catch(() => undefined);
    await ctx.log("todos", `Ticked off “${t.title}”`, `To-dos · ${l.name}`, `/todos/list/${l.id}`);
    return { summary: next ? `Ticked off “${t.title}”; next due ${next}.` : `Ticked off “${t.title}”.` };
  });

  addTool(server, ctx, "delete_todo", {
    title: "Delete a to-do",
    description: "Remove one to-do. (Whole lists can only be deleted in the app.)",
    input: { list_id: z.string(), todo_id: z.string() },
    destructive: true,
  }, async ({ list_id, todo_id }) => {
    const l = await list(list_id);
    const ref = db.doc(`todoLists/${l.id}/todos/${safeId(todo_id)}`);
    const cur = todoSchema.safeParse((await ref.get()).data());
    if (!cur.success) throw new ToolError("That to-do isn't on this list.");
    await ref.delete();
    await syncTodo(user.uid, { listId: l.id, todoId: ref.id, prev: null }).catch(() => undefined);
    await ctx.log("todos", `Deleted to-do “${cur.data.title}”`, `To-dos · ${l.name}`, `/todos/list/${l.id}`);
    return { summary: `Deleted “${cur.data.title}”.` };
  });
}
