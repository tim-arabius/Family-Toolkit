/**
 * To-do notifications, after a to-do changes (called by the app and by Claude's tools; not a
 * database trigger, which would need extra Google Cloud permissions to deploy):
 *   - a reminder at `remindAt` for whoever it's for (or everyone on the list), via pushQueue;
 *   - "Sam gave you a to-do" when it's given to someone else;
 *   - "Alex finished a to-do" to whoever added it, when someone else ticks it off.
 */
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { todoListSchema, todoSchema, type TodoList, type TodoSyncRequest } from "@toolbox/shared";
import { pushToUser } from "./push.js";
import { requireApproved } from "./travel.js";

const first = (l: TodoList, uid: string) => (l.members[uid]?.name || "Someone").split(" ")[0];

/** Bring a to-do's reminders up to date and send any notifications its change calls for. */
export async function syncTodo(actorUid: string, req: TodoSyncRequest): Promise<void> {
  const { listId, todoId } = req;
  const db = getFirestore();
  const list = todoListSchema.safeParse((await db.doc(`todoLists/${listId}`).get()).data());
  if (!list.success || !list.data.memberUids.includes(actorUid)) throw new HttpsError("not-found", "No such list.");
  const l = list.data;
  const parsed = todoSchema.safeParse((await db.doc(`todoLists/${listId}/todos/${todoId}`).get()).data());
  const t = parsed.success ? parsed.data : null;
  const url = `/todos/item/${listId}/${todoId}`;

  // Reminders: one pushQueue entry per person it's for; everyone else's (if any) removed.
  const id = `todo_${listId}_${todoId}`;
  const want = t && !t.done && t.remindAt && t.remindAt > Date.now() ? new Set(t.forUid ? [t.forUid] : l.memberUids) : new Set<string>();
  for (const uid of new Set([...l.memberUids, ...(req.prev?.forUid ? [req.prev.forUid] : [])])) {
    const ref = db.doc(`users/${uid}/pushQueue/${id}`);
    if (want.has(uid) && t) {
      await ref.set({
        toolId: "todos",
        title: t.title,
        body: `To-do · ${l.name}`,
        url,
        dueAt: t.remindAt,
        sentAt: null,
        createdAt: Date.now(),
        group: `todo:${listId}`,
      });
    } else {
      const s = await ref.get();
      if (s.exists && s.get("sentAt") === null) await ref.delete();
    }
  }

  if (!t) return;
  const prev = req.prev ?? null;
  // Given to someone (other than whoever did it).
  if (t.forUid && t.forUid !== prev?.forUid && t.forUid !== actorUid && l.memberUids.includes(t.forUid)) {
    const who = t.via ? `${t.via} for ${first(l, actorUid)}` : first(l, actorUid);
    await pushToUser(t.forUid, { title: `${who} gave you a to-do`, body: t.title, url }).catch(() => undefined);
  }
  // Finished by someone other than whoever added it.
  if (t.done && !prev?.done && t.doneBy && t.doneBy !== t.createdBy && l.memberUids.includes(t.createdBy)) {
    await pushToUser(t.createdBy, { title: `${first(l, t.doneBy)} finished a to-do`, body: t.title, url }).catch(() => undefined);
  }
}

export const todoSync = onCall<TodoSyncRequest, Promise<{ ok: true }>>(async (req) => {
  await requireApproved(req.auth);
  const d = req.data ?? ({} as TodoSyncRequest);
  if (![d.listId, d.todoId].every((x) => typeof x === "string" && /^[\w-]{1,64}$/.test(x)))
    throw new HttpsError("invalid-argument", "Bad request.");
  await syncTodo(req.auth!.uid, d);
  return { ok: true };
});
