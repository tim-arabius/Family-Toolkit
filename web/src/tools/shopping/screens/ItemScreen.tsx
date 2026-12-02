import { useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { CookingPot, Minus, Plane, Plus, ShoppingCart } from "lucide-react";
import { Button, EmptyState, SectionLabel } from "@/ui";
import { aisleLabels, aisles, itemKey, type Aisle, type ListItem } from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { ChoiceChips, Field, inputCls } from "@/components/Chips";
import { SwitchRow } from "@/components/Switch";
import { firstName } from "@/lib/people";
import { deleteStaple, removeItem, saveStaple, updateItem } from "../data";
import { BASE } from "../model";
import { useListCtx } from "../listContext";

/** S4 · Edit an item: amount, note, aisle (remembered for next time) and whether it's a weekly staple. */
export function ItemScreen() {
  const { items } = useListCtx();
  const id = useParams().itemId;
  const item = items.find((i) => i.id === id);
  if (!item)
    return (
      <EmptyState icon={ShoppingCart} title="Not on the list">
        It may have been bought or removed.
      </EmptyState>
    );
  return <ItemForm key={item.id} item={item} />;
}

function ItemForm({ item }: { item: WithId<ListItem> }) {
  const navigate = useNavigate();
  const { list, staples, history, people } = useListCtx();
  const back = `${BASE}/l/${list.id}`;
  const staple = staples.find((s) => s.id === item.key);
  const bought = history.find((h) => h.id === item.key)?.count ?? 0;
  const [name, setName] = useState(item.name);
  const [qty, setQty] = useState<number | null>(item.qty);
  const [unit, setUnit] = useState(item.unit);
  const [note, setNote] = useState(item.note);
  const [aisle, setAisle] = useState<Aisle>(item.aisle);
  const [isStaple, setIsStaple] = useState(!!staple);
  const [saving, setSaving] = useState(false);
  const who = people.find((p) => p.uid === item.addedBy)?.name;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    const n = name.trim();
    await updateItem(list.id, item.id, { name: n, qty, unit: unit.trim(), note: note.trim(), aisle });
    if (isStaple) {
      if (staple && staple.id !== itemKey(n)) await deleteStaple(list.id, staple.id);
      await saveStaple(list.id, {
        name: n,
        qty,
        unit: unit.trim(),
        note: note.trim(),
        aisle,
        createdAt: staple?.createdAt,
      });
    } else if (staple) await deleteStaple(list.id, staple.id);
    navigate(back, { replace: true });
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-3.5">
      <Field label="Item">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={inputCls} />
      </Field>
      <div className="flex gap-2.5">
        <div className="glass flex flex-1 items-center justify-between rounded-[20px] py-2 pr-2 pl-4">
          <span className="flex flex-col">
            <span className="text-xs font-semibold text-muted">How many</span>
            <span className="text-xl font-bold">{qty ?? "—"}</span>
          </span>
          <span className="flex gap-1.5">
            <button
              type="button"
              aria-label="Fewer"
              onClick={() => setQty(qty === null || qty <= 1 ? null : qty - 1)}
              className="flex size-11 items-center justify-center rounded-full border border-white/16 bg-white/8"
            >
              <Minus className="size-5" />
            </button>
            <button
              type="button"
              aria-label="More"
              onClick={() => setQty((qty ?? 0) + 1)}
              className="flex size-11 items-center justify-center rounded-full border border-white/16 bg-white/8"
            >
              <Plus className="size-5" />
            </button>
          </span>
        </div>
        <Field label="Size" className="w-28">
          <input
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="kg, L…"
            maxLength={12}
            className={inputCls}
          />
        </Field>
      </div>
      <Field label="Note">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Brand, size, ripe for Saturday…"
          maxLength={120}
          className={inputCls}
        />
      </Field>
      <section className="flex flex-col gap-2">
        <SectionLabel>Aisle</SectionLabel>
        <ChoiceChips
          label="Aisle"
          value={aisle}
          onChange={setAisle}
          options={aisles.map((a) => ({ value: a, label: aisleLabels[a] }))}
        />
      </section>
      {item.todo && (
        <section className="glass flex items-start gap-3 rounded-[22px] border-sky/40 p-3.5">
          <Plane className="mt-0.5 size-5 shrink-0 text-sky" aria-hidden="true" />
          <p className="text-sm">
            From the <strong>{item.todo.tripTitle || "trip"}</strong> to-do list
            {item.todo.forNames.length ? `, for ${item.todo.forNames.join(" & ")}` : ""}
            {item.todo.due ? `, due ${item.todo.due.slice(5)}` : ""}.{" "}
            <span className="text-muted">Ticking it off marks the to-do done.</span>
          </p>
        </section>
      )}
      {item.meals && (
        <section className="glass flex items-start gap-3 rounded-[22px] border-violet/40 p-3.5">
          <CookingPot className="mt-0.5 size-5 shrink-0 text-violet" aria-hidden="true" />
          <p className="text-sm">
            For the meals planned for <strong>{item.meals.label.replace(/^Meals · /, "")}</strong>.
          </p>
        </section>
      )}
      <section className="glass rounded-[22px] px-3.5 py-1">
        <SwitchRow
          label="Weekly staple"
          sub="Comes back on the list every week until you take it off"
          checked={isStaple}
          onChange={setIsStaple}
        />
      </section>
      <p className="px-1 text-[13px] text-muted">
        {[
          item.fromStaples ? "Added from weekly staples" : who ? `Added by ${firstName(who)}` : "",
          bought ? `bought ${bought} time${bought === 1 ? "" : "s"}` : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <Button type="submit" className="h-14 text-[17px] font-bold" disabled={saving || !name.trim()}>
        Save
      </Button>
      <Button
        variant="danger"
        onClick={async () => {
          await removeItem(list.id, item);
          navigate(back, { replace: true });
        }}
      >
        Remove from list
      </Button>
    </form>
  );
}
