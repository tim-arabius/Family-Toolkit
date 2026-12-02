import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Plus, Repeat, ShoppingBag, SlidersHorizontal, Undo2 } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { EmptyState, SectionLabel } from "@/ui";
import { aisleLabels } from "@toolbox/shared";
import { AvatarStack } from "@/components/Avatar";
import { primaryLink } from "@/components/links";
import { addItem, addStaples, setItemStatus } from "../data";
import { BASE, aisleOrder } from "../model";
import { useListCtx } from "../listContext";
import { ItemRow } from "../components/ItemRow";

/** S2 · The list: add bar, this week's staples, items by aisle, instant tick-off with Undo, the cart. */
export function ListScreen() {
  const user = useUser();
  const { list, items, staples, people, order } = useListCtx();
  const base = `${BASE}/l/${list.id}`;
  const [undo, setUndo] = useState<{ item: (typeof items)[number]; was: "need" | "cart" } | null>(null);
  const [busy, setBusy] = useState(false);

  // The Undo banner hides itself after a few seconds.
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(t);
  }, [undo]);

  const need = items.filter((i) => i.status === "need");
  const cart = items.filter((i) => i.status === "cart").sort((a, b) => (b.checkedAt ?? 0) - (a.checkedAt ?? 0));
  const stapleKeys = new Set(staples.map((s) => s.id));
  // In the cart counts as on this week's list (it's being bought).
  const onListKeys = new Set(items.map((i) => i.key));
  const missing = staples.filter((s) => !onListKeys.has(s.id));
  const byUid = new Map(people.map((p) => [p.uid, p]));

  const toggle = (item: (typeof items)[number]) => {
    const was = item.status;
    void setItemStatus(list.id, item, was === "need" ? "cart" : "need", user.uid);
    setUndo({ item, was });
  };

  const row = (i: (typeof items)[number]) => (
    <ItemRow
      key={i.id}
      item={i}
      to={`${base}/item/${i.id}`}
      staple={stapleKeys.has(i.key)}
      addedBy={i.addedBy !== user.uid && !i.fromStaples ? (byUid.get(i.addedBy) ?? null) : null}
      order={order}
      onToggle={() => toggle(i)}
    />
  );

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <AvatarStack people={people} order={order} size={26} />
          <span className="truncate text-[13px] text-muted">
            <strong className="font-semibold text-ink">{list.name}</strong> · {need.length} to buy
          </span>
        </span>
        <span className="flex shrink-0 gap-2">
          <Link
            to={`${base}/staples`}
            aria-label="Weekly staples"
            className="glass-thin flex size-11 items-center justify-center rounded-full"
          >
            <Repeat className="size-5" />
          </Link>
          <Link
            to={`${base}/settings`}
            aria-label="List settings"
            className="glass-thin flex size-11 items-center justify-center rounded-full"
          >
            <SlidersHorizontal className="size-5" />
          </Link>
        </span>
      </div>

      <Link
        to={`${base}/add`}
        className="glass-thick flex min-h-[54px] items-center gap-2.5 rounded-full px-[18px] text-base text-muted"
      >
        <Plus className="size-[22px] text-accent" aria-hidden="true" /> Add an item…
      </Link>

      {staples.length > 0 && (
        <section className="glass flex flex-col gap-2.5 rounded-[22px] border-accent/35 p-3.5">
          <p className="flex items-center gap-2 text-[15px] font-bold">
            <Repeat className="size-[18px] text-accent" aria-hidden="true" />
            <span className="flex-1">
              Staples: {staples.length - missing.length} of {staples.length} on the list
            </span>
            <Link to={`${base}/staples`} className="flex min-h-11 items-center text-[13px] font-semibold underline">
              Manage
            </Link>
          </p>
          {missing.length > 0 && (
            <>
              <div className="flex flex-wrap gap-2">
                {missing.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() =>
                      void addItem(
                        list.id,
                        user.uid,
                        items,
                        { name: s.name, qty: s.qty, unit: s.unit, note: s.note, aisle: s.aisle },
                        true,
                      )
                    }
                    className="flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-accent/60 bg-accent/8 px-3 text-sm font-semibold text-ink"
                  >
                    <Plus className="size-3.5 text-accent" aria-hidden="true" /> {s.name}
                  </button>
                ))}
              </div>
              {missing.length > 1 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    await addStaples(list.id, user.uid, missing, items);
                    setBusy(false);
                  }}
                  className="min-h-11 rounded-full border border-white/18 bg-white/8 text-sm font-semibold"
                >
                  Add all {missing.length}
                </button>
              )}
            </>
          )}
        </section>
      )}

      {need.length === 0 && cart.length === 0 && (
        <EmptyState icon={ShoppingBag} title="Nothing to buy">
          Add what you need, or set up weekly staples so the usual things come back by themselves.
        </EmptyState>
      )}

      {aisleOrder.map((aisle) => {
        const inAisle = need.filter((i) => i.aisle === aisle).sort((a, b) => a.name.localeCompare(b.name));
        if (!inAisle.length) return null;
        return (
          <section key={aisle} className="flex flex-col gap-1.5">
            <SectionLabel>
              {aisleLabels[aisle]} <span className="font-medium">· {inAisle.length}</span>
            </SectionLabel>
            <ul className="glass rounded-[22px] py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
              {inAisle.map(row)}
            </ul>
          </section>
        );
      })}

      {cart.length > 0 && (
        <>
          <section className="flex flex-col gap-1.5">
            <SectionLabel>
              In the cart <span className="font-medium">· {cart.length}</span>
            </SectionLabel>
            <ul className="glass rounded-[22px] py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
              {cart.map(row)}
            </ul>
          </section>
          <Link to={`${base}/done`} className={primaryLink}>
            <ShoppingBag className="size-5" /> Finish shopping
          </Link>
        </>
      )}

      {undo && (
        <div
          role="status"
          className="fixed inset-x-5 bottom-[calc(20px+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-md items-center gap-2.5 rounded-[18px] border border-white/14 bg-ground/95 py-2 pr-2 pl-4 shadow-[0_12px_30px_rgba(0,0,0,0.45)]"
        >
          <span className="flex-1 text-sm">
            {undo.was === "need" ? "Got it" : "Put back"}: <strong>{undo.item.name}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              void setItemStatus(list.id, undo.item, undo.was, user.uid);
              setUndo(null);
            }}
            className="flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-accent"
          >
            <Undo2 className="size-4" /> Undo
          </button>
        </div>
      )}
    </div>
  );
}
