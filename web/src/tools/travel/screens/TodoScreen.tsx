import { useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { Link2, ListTodo, Loader2, Plus, ShoppingCart, X } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { Button, EmptyState, SectionLabel } from "@/ui";
import { todoStatuses, type TripTodo } from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { addTodo, deleteTodo, linkTodo, unlinkTodo, updateTodo } from "../data";
import { updateItem, useLists } from "@/tools/shopping/data";
import { SwitchRow } from "@/components/Switch";
import { firstName } from "@/lib/people";
import { BASE } from "../model";
import { todoStatusLabels } from "../todos";
import { useTripCtx } from "../tripContext";
import { ChoiceChips, Field, inputCls } from "../components/Chips";
import { PeoplePicker } from "../components/PeoplePicker";

/** Add or edit a trip to-do. */
export function TodoScreen() {
  const { todos } = useTripCtx();
  const id = useParams().todoId;
  const existing = id ? todos.find((t) => t.id === id) : undefined;
  if (id && !existing)
    return (
      <EmptyState icon={ListTodo} title="To-do not found">
        It may have been deleted.
      </EmptyState>
    );
  return <TodoForm key={existing?.id ?? "new"} existing={existing} />;
}

function TodoForm({ existing }: { existing: WithId<TripTodo> | undefined }) {
  const user = useUser();
  const navigate = useNavigate();
  const { trip, people, order } = useTripCtx();
  const back = `${BASE}/trip/${trip.id}/todos`;
  const [text, setText] = useState(existing?.text ?? "");
  const [forUids, setForUids] = useState<string[]>(existing?.forUids ?? []);
  const [status, setStatus] = useState(existing?.status ?? "todo");
  const [due, setDue] = useState(existing?.due ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Also on a shopping list.
  const lists = useLists(user.uid).data;
  const shop = existing?.shop ?? null;
  const [onList, setOnList] = useState(!!shop);
  const [listId, setListId] = useState<string | null>(shop?.listId ?? null);
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const chosen = listId ?? lists[0]?.id ?? "new";
  const listOptions = [
    ...lists.map((l) => ({ id: l.id, name: l.name })),
    ...(shop && !lists.some((l) => l.id === shop.listId) ? [{ id: shop.listId, name: shop.listName }] : []),
  ];
  // Nobody picked, or everybody picked, both mean "everyone" (so it also covers people added later).
  const everyone = forUids.length === 0 || people.every((p) => forUids.includes(p.uid));

  const forNames = (everyone ? people : people.filter((p) => forUids.includes(p.uid))).map((p) => firstName(p.name));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setSaving(true);
    setError(null);
    const data = { text: text.trim(), forUids: everyone ? [] : forUids, status, due: due || null };
    try {
      let id = existing?.id;
      if (existing) await updateTodo(trip.id, existing.id, data, existing.status, shop);
      else id = await addTodo(trip.id, user.uid, data);
      const todo = { id: id!, text: data.text, status: data.status, due: data.due };
      const amount = qty.trim() ? Number(qty.replace(",", ".")) || null : null;
      if (shop && (!onList || chosen !== shop.listId)) await unlinkTodo(trip.id, todo.id, shop);
      if (onList && (!shop || chosen !== shop.listId)) {
        if (chosen === "new") {
          // A new list made from the trip: pick its other to-dos and who it's shared with there.
          navigate(`${BASE}/trip/${trip.id}/shoplist/new?todo=${todo.id}`, { replace: true });
          return;
        }
        const list = listOptions.find((l) => l.id === chosen)!;
        await linkTodo(trip, todo, forNames, list, user.uid, { qty: amount, note: note.trim() });
      } else if (onList && shop && (amount !== null || note.trim())) {
        // Same list: pass on the amount or note (only possible if you're on that list too).
        await updateItem(shop.listId, shop.itemId, {
          ...(amount !== null ? { qty: amount } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        }).catch(() => {});
      }
      navigate(back, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <Field label="To-do">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. Get exit re-entry visa"
          maxLength={200}
          autoFocus={!existing}
          className={inputCls}
        />
      </Field>

      <section className="flex flex-col gap-2">
        <SectionLabel>For</SectionLabel>
        <PeoplePicker label="For" people={people} value={forUids} onChange={setForUids} order={order} />
        <p className="px-1 text-xs text-muted">{everyone ? "For everyone on the trip." : "Only the people picked."}</p>
      </section>

      <section className="flex flex-col gap-2">
        <SectionLabel>Status</SectionLabel>
        <ChoiceChips
          label="Status"
          value={status}
          onChange={setStatus}
          options={todoStatuses.map((s) => ({ value: s, label: todoStatusLabels[s] }))}
        />
      </section>

      <Field label="Deadline (optional)">
        <span className="flex items-center gap-2">
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={inputCls} />
          {due && (
            <button
              type="button"
              aria-label="Clear deadline"
              onClick={() => setDue("")}
              className="flex size-11 shrink-0 items-center justify-center"
            >
              <X className="size-4" />
            </button>
          )}
        </span>
      </Field>

      <section
        className={`flex flex-col gap-3 rounded-[24px] px-3.5 pt-1 pb-3.5 ${onList ? "glass-thick border-amber/50" : "glass"}`}
      >
        <SwitchRow
          label="Also on a shopping list"
          sub="Buy it with the shop. Ticked off there means done here, and the other way round"
          checked={onList}
          onChange={setOnList}
        />
        {onList && (
          <>
            <div role="radiogroup" aria-label="Shopping list" className="flex flex-wrap gap-2">
              {listOptions.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="radio"
                  aria-checked={chosen === l.id}
                  onClick={() => setListId(l.id)}
                  className={`flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold ${chosen === l.id ? "border-amber/70 bg-amber/22" : "border-white/12 bg-white/5 text-ink/85"}`}
                >
                  <ShoppingCart className="size-4" aria-hidden="true" /> {l.name}
                </button>
              ))}
              <button
                type="button"
                role="radio"
                aria-checked={chosen === "new"}
                onClick={() => setListId("new")}
                className={`flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold ${chosen === "new" ? "border-amber/70 bg-amber/22" : "border-white/12 bg-white/5 text-ink/85"}`}
              >
                <Plus className="size-4" aria-hidden="true" /> New list…
              </button>
            </div>
            {chosen !== "new" && (
              <div className="flex gap-2.5">
                <Field label="Amount (optional)" className="w-32">
                  <input
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    inputMode="decimal"
                    className={inputCls}
                  />
                </Field>
                <Field label="Note for the shopper" className="flex-1">
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Brand, size…"
                    maxLength={120}
                    className={inputCls}
                  />
                </Field>
              </div>
            )}
            <p className="flex items-start gap-2 px-1 text-[13px] text-muted">
              <Link2 className="mt-0.5 size-4 shrink-0 text-amber" aria-hidden="true" />
              <span>
                {chosen === "new"
                  ? "Next you'll name the list, pick other to-dos for it and choose who to share it with (anyone on Toolbox, not just the trip)."
                  : shop && chosen === shop.listId
                    ? `On ${shop.listName}${shop.boughtBy ? `: bought by ${firstName(shop.boughtBy)}` : ""}. Shoppers see “${trip.title}” on it.`
                    : `Goes on ${listOptions.find((l) => l.id === chosen)?.name ?? "the list"} with “${trip.title}” on it.`}
              </span>
            </p>
          </>
        )}
      </section>

      {error && (
        <p role="alert" className="text-sm text-danger-ink">
          {error}
        </p>
      )}
      <Button type="submit" className="h-14 text-[17px] font-bold" disabled={!text.trim() || saving}>
        {saving ? (
          <Loader2 className="size-5 animate-spin" />
        ) : onList && chosen === "new" ? (
          "Next: make the list"
        ) : existing ? (
          "Save"
        ) : (
          "Add to-do"
        )}
      </Button>
      {existing && (
        <Button
          variant="danger"
          onClick={async () => {
            if (!confirm(`Delete “${existing.text}”?`)) return;
            if (shop && confirm(`Also take it off ${shop.listName}?`)) await unlinkTodo(trip.id, existing.id, shop);
            await deleteTodo(trip.id, existing.id);
            navigate(back, { replace: true });
          }}
        >
          Delete
        </Button>
      )}
    </form>
  );
}
