import { useState } from "react";
import { useNavigate } from "react-router";
import { Check, Loader2, ShoppingBag } from "lucide-react";
import { Button, SectionLabel } from "@/ui";
import { ChoiceChips } from "@/components/Chips";
import { dayNames, BASE } from "../model";
import { finishShopping, notifyDone } from "../data";
import { useListCtx } from "../listContext";
import { ItemRow } from "../components/ItemRow";

/** S7 · Finish shopping: the cart comes off the list (into history); anything not found stays or goes. */
export function DoneScreen() {
  const navigate = useNavigate();
  const { list, items, history, staples, order } = useListCtx();
  const [keep, setKeep] = useState<"keep" | "remove">("keep");
  const [busy, setBusy] = useState(false);
  const back = `${BASE}/l/${list.id}`;
  const cart = items.filter((i) => i.status === "cart");
  const need = items.filter((i) => i.status === "need");
  const stapleKeys = new Set(staples.map((s) => s.id));

  return (
    <div className="flex flex-col gap-3.5">
      <section className="glass-thick flex flex-col gap-1.5 rounded-[26px] border-emerald/40 p-[18px]">
        <p className="flex items-center gap-2.5 text-[22px] font-bold">
          <Check className="size-6 text-emerald" strokeWidth={3} aria-hidden="true" /> {cart.length} in the cart
        </p>
        <p className="text-sm text-muted">
          They come off the list.
          {list.staplesDay !== null && staples.length > 0
            ? ` Staples come back next ${dayNames[list.staplesDay]}.`
            : ""}
        </p>
      </section>

      {need.length > 0 && (
        <>
          <SectionLabel>Still on the list · {need.length}</SectionLabel>
          <ul className="glass rounded-[22px] py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
            {need.map((i) => (
              <ItemRow
                key={i.id}
                item={i}
                to={`${back}/item/${i.id}`}
                staple={stapleKeys.has(i.key)}
                addedBy={null}
                order={order}
                onToggle={() => {}}
              />
            ))}
          </ul>
          <ChoiceChips
            label="Items not bought"
            value={keep}
            onChange={setKeep}
            options={[
              { value: "keep", label: "Keep them for next time" },
              { value: "remove", label: "Remove them" },
            ]}
          />
        </>
      )}

      <Button
        className="h-14 text-[17px] font-bold"
        disabled={busy || cart.length === 0}
        onClick={async () => {
          setBusy(true);
          const n = await finishShopping(list.id, items, history, keep === "keep");
          void notifyDone(list.id, n);
          navigate(back, { replace: true });
        }}
      >
        {busy ? <Loader2 className="size-5 animate-spin" /> : <ShoppingBag className="size-5" />} Done shopping
      </Button>
      <p className="px-1 text-xs text-muted">
        {list.memberUids.length > 1
          ? "Anyone on the list who turned on “shopping is done” gets a notification."
          : "Bought items are remembered, so they come up first next time you add."}
      </p>
    </div>
  );
}
