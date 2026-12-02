import { Link } from "react-router";
import { Check, CookingPot, Plane, Repeat } from "lucide-react";
import { amountText, type ListItem } from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { Avatar } from "@/components/Avatar";

/** One item: a big round tick (44px+), name with amount, note/staple line, and who added it if not you. */
export function ItemRow({
  item,
  to,
  staple,
  addedBy,
  order,
  onToggle,
}: {
  item: WithId<ListItem>;
  to: string;
  staple: boolean;
  addedBy: { uid: string; name: string } | null;
  order: string[];
  onToggle: () => void;
}) {
  const done = item.status === "cart";
  const amount = amountText(item.qty, item.unit);
  return (
    <li className="mx-1 flex items-center gap-0.5 pr-3">
      <button
        type="button"
        aria-label={`${done ? "Put back" : "Got it"}: ${item.name}`}
        aria-pressed={done}
        onClick={onToggle}
        className="flex h-[52px] w-12 shrink-0 items-center justify-center"
      >
        {done ? (
          <span className="flex size-[26px] items-center justify-center rounded-full bg-accent text-on-accent shadow-[0_0_12px_color-mix(in_srgb,var(--color-accent)_60%,transparent)]">
            <Check className="size-[15px]" strokeWidth={3.2} />
          </span>
        ) : (
          <span className="size-[26px] rounded-full border-2 border-white/45" />
        )}
      </button>
      <Link to={to} className="flex min-w-0 flex-1 flex-col gap-0.5 py-2.5">
        <span className="flex items-baseline gap-1.5">
          <span className={`truncate text-base font-semibold ${done ? "text-muted line-through" : ""}`}>
            {item.name}
          </span>
          {amount && <span className={`text-sm font-bold ${done ? "text-muted" : "text-accent"}`}>{amount}</span>}
        </span>
        {(staple || item.note || item.todo || item.meals || item.via) && (
          <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            {item.todo && (
              <span className="inline-flex items-center gap-1 rounded-full border border-sky/45 bg-sky/18 px-1.5 py-px text-[11px] font-bold text-ink">
                <Plane className="size-3 text-sky" aria-hidden="true" /> {item.todo.tripTitle || "Trip"}
              </span>
            )}
            {item.meals && (
              <span className="inline-flex items-center gap-1 rounded-full border border-violet/45 bg-violet/18 px-1.5 py-px text-[11px] font-bold text-ink">
                <CookingPot className="size-3 text-violet" aria-hidden="true" /> {item.meals.label}
              </span>
            )}
            {staple && <Repeat className="size-3 text-accent" aria-label="Weekly staple" />}
            {item.via && <span className="shrink-0 font-semibold">by {item.via}</span>}
            <span className="truncate">{item.note}</span>
          </span>
        )}
      </Link>
      {addedBy && <Avatar uid={addedBy.uid} name={addedBy.name} order={order} size={22} />}
    </li>
  );
}
