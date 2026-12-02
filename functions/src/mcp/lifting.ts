import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
// Lifting's model lives with the app (plain TypeScript, bundled in here too).
import { entrySchema, estimateOptions, settingsSchema, type Entry } from "../../../web/src/tools/lifting/model";
import { allMovements, matchesSearch, type Movement } from "../../../web/src/tools/lifting/lib/movements";
import { computeRecords, expandEntries } from "../../../web/src/tools/lifting/lib/records";
import { fromKg, toKg } from "../../../web/src/tools/lifting/lib/units";
import { safeId, ToolError, type Ctx } from "./context.js";
import { addTool } from "./tool.js";

const BASE = "/tools/lifting";

export function liftingTools(server: McpServer, ctx: Ctx) {
  const { db, user } = ctx;
  const root = `users/${user.uid}/tools/lifting`;
  const settings = async () => settingsSchema.parse((await db.doc(`${root}/settings/prefs`).get()).data() ?? {});
  const movementsFor = (custom: Movement[]) => allMovements(custom);
  const entries = async () =>
    (await db.collection(`${root}/entries`).get()).docs.flatMap((d) => {
      const r = entrySchema.safeParse(d.data());
      return r.success ? [{ ...r.data, id: d.id }] : [];
    });
  const w = (kg: number, unit: "kg" | "lb") => `${Math.round(fromKg(kg, unit) * 10) / 10} ${unit}`;

  addTool(server, ctx, "lifting_summary", {
    title: "Lifting: recent workouts and records",
    description: "Recent lifts (newest first) and, per lift, the heaviest weight and best estimated 1-rep max. Weights in the person's unit.",
    input: { days: z.number().int().min(1).max(365).optional().describe("How far back for recent lifts; default 28") },
    readOnly: true,
  }, async ({ days }) => {
    const s = await settings();
    const mv = movementsFor(s.customMovements as Movement[]);
    const name = (id: string) => mv.find((m) => m.id === id)?.name ?? id;
    const all = await entries();
    const since = Date.now() - (days ?? 28) * 86_400_000;
    const recent = all.filter((e) => e.performedAt >= since).sort((a, b) => b.performedAt - a.performedAt);
    const records = computeRecords(expandEntries(all), estimateOptions(s));
    return {
      summary: `${recent.length} lift${recent.length === 1 ? "" : "s"} in the last ${days ?? 28} days.`,
      data: {
        unit: s.unit,
        recent: recent.slice(0, 50).map((e) => ({
          entry_id: e.id,
          date: new Date(e.performedAt).toISOString().slice(0, 10),
          lift: name(e.movementId),
          sets: `${e.sets} × ${e.reps} @ ${w(e.weightKg, s.unit)}`,
          rpe: e.rpe,
          notes: e.notes || undefined,
        })),
        records: [...records.values()].map((r) => ({
          lift: name(r.movementId),
          heaviest: `${w(r.heaviest.weightKg, s.unit)} × ${r.heaviest.reps}`,
          estimated_1rm: w(r.bestE1rm.e1rmKg, s.unit),
        })),
        link: ctx.link(BASE),
      },
    };
  });

  addTool(server, ctx, "log_lift", {
    title: "Log a lift",
    description: "Record a lift: which lift (name, e.g. 'back squat'), sets × reps at a weight, and optionally how hard it was (RPE 1–10, 10 = nothing left) and the date.",
    input: {
      lift: z.string().min(1).describe("Lift name, e.g. 'Back squat', 'Deadlift', 'Strict press'"),
      sets: z.number().int().min(1).max(100),
      reps: z.number().int().min(1).max(100),
      weight: z.number().positive(),
      unit: z.enum(["kg", "lb"]).optional().describe("Default: the person's unit"),
      rpe: z.number().min(1).max(10).optional(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Default today"),
      notes: z.string().max(1000).optional(),
    },
  }, async (a) => {
    const s = await settings();
    const mv = movementsFor(s.customMovements as Movement[]);
    const q = a.lift.trim().toLowerCase();
    const hit = mv.find((m) => m.name.toLowerCase() === q || m.id === q) ?? mv.filter((m) => matchesSearch(m, q))[0];
    if (!hit) throw new ToolError(`No lift called “${a.lift}”. Try the name as it appears in Toolbox, e.g. “Back squat”.`);
    const unit = a.unit ?? s.unit;
    const performedAt = a.date ? new Date(`${a.date}T12:00:00`).getTime() : Date.now();
    const entry: Entry = {
      movementId: hit.id,
      performedAt,
      sets: a.sets,
      reps: a.reps,
      weightKg: toKg(a.weight, unit),
      unit,
      percent: null,
      rpe: a.rpe ?? null,
      notes: a.notes ?? "",
      pattern: null,
      setDetails: [],
      createdAt: Date.now(),
    };
    const ref = await db.collection(`${root}/entries`).add(entry);
    const text = `${hit.name} ${a.sets} × ${a.reps} @ ${a.weight} ${unit}`;
    await ctx.log("lifting", `Logged ${text}`, "Lifting", BASE);
    return { summary: `Logged ${text}.`, data: { entry_id: ref.id } };
  });

  addTool(server, ctx, "delete_lift", {
    title: "Delete a logged lift",
    description: "Remove one logged lift (entry_id from lifting_summary).",
    input: { entry_id: z.string() },
    destructive: true,
  }, async ({ entry_id }) => {
    const ref = db.doc(`${root}/entries/${safeId(entry_id)}`);
    const snap = await ref.get();
    if (!snap.exists) throw new ToolError("That lift isn't in your log.");
    await ref.delete();
    await ctx.log("lifting", "Deleted a logged lift", "Lifting", BASE);
    return { summary: "Deleted it." };
  });
}
