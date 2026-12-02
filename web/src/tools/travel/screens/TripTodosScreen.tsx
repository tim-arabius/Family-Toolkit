import { useState } from "react";
import { Link } from "react-router";
import { ListTodo, Plus, ShoppingCart } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { Checkbox, EmptyState, SectionLabel } from "@/ui";
import type { TripTodo } from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { updateTodo } from "../data";
import { BASE, firstName } from "../model";
import { dueTone, isFor, todoStatusLabels } from "../todos";
import { useTripCtx } from "../tripContext";
import { TripTabs } from "../components/TravelNav";
import { Avatar, AvatarStack } from "../components/Avatar";
import { Badge } from "../components/Chips";
import { primaryLink } from "../components/links";

/** The trip's shared to-do list: visas to get, passports to renew… with who it's for and deadlines. */
export function TripTodosScreen() {
  const user = useUser();
  const { trip, todos, people, order } = useTripCtx();
  const [who, setWho] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const base = `${BASE}/trip/${trip.id}`;
  const shown = todos.filter((t) => !who || isFor(t, who));
  const open = shown.filter((t) => t.status !== "done");
  const done = shown.filter((t) => t.status === "done");

  const row = (t: WithId<TripTodo>) => {
    const due = dueTone(t.due, t.status);
    const forPeople = people.filter((p) => t.forUids.includes(p.uid));
    const isDone = t.status === "done";
    return (
      <li key={t.id} className="mx-1 flex items-center gap-1 py-1 pr-3">
        <Checkbox
          label={isDone ? `Mark “${t.text}” not done` : `Mark “${t.text}” done`}
          checked={isDone}
          onChange={() => void updateTodo(trip.id, t.id, { status: isDone ? "todo" : "done" }, t.status, t.shop)}
        />
        <Link to={`${base}/todo/${t.id}`} className="flex min-w-0 flex-1 flex-col gap-1 py-1.5">
          <span className={`text-[15px] font-semibold ${isDone ? "text-muted line-through" : ""}`}>{t.text}</span>
          <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            {forPeople.length ? (
              <>
                <AvatarStack people={forPeople} order={order} size={18} />
                {forPeople.map((p) => (p.uid === user.uid ? "You" : firstName(p.name))).join(", ")}
              </>
            ) : (
              "Everyone"
            )}
            {t.via && <span className="font-semibold">· by {t.via}</span>}
            {t.status === "doing" && <Badge tone="accent">{todoStatusLabels.doing}</Badge>}
            {due && <Badge tone={due.tone}>{due.text}</Badge>}
            {t.shop && (
              <Badge tone={isDone && t.shop.boughtBy ? "ok" : "warn"}>
                <ShoppingCart className="mr-0.5 inline size-3" aria-hidden="true" />
                {isDone && t.shop.boughtBy
                  ? `Bought on ${t.shop.listName} by ${firstName(t.shop.boughtBy)}`
                  : t.shop.listName}
              </Badge>
            )}
          </span>
        </Link>
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-3.5">
      <TripTabs tripId={trip.id} />
      {people.length > 1 && (
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Show to-dos for">
          {[{ uid: null as string | null, name: "Everyone" }, ...people].map((p) => (
            <button
              key={p.uid ?? "all"}
              type="button"
              role="radio"
              aria-checked={who === p.uid}
              onClick={() => setWho(p.uid)}
              className={`flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold ${who === p.uid ? "border-white/30 bg-accent/30" : "border-white/12 bg-white/5 text-ink/80"}`}
            >
              {p.uid && <Avatar uid={p.uid} name={p.name} order={order} size={20} />}
              {p.uid ? (p.uid === user.uid ? "Mine" : firstName(p.name)) : p.name}
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 && (
        <EmptyState icon={ListTodo} title="Nothing to do yet">
          Add things to sort out before you go, like visas, passport renewals or vaccinations.
        </EmptyState>
      )}
      {shown.length > 0 && open.length === 0 && <p className="px-1 text-sm text-muted">All done. 🎉</p>}

      {open.length > 0 && (
        <ul className="glass rounded-[24px] py-1 [&>li+li]:border-t [&>li+li]:border-hairline">{open.map(row)}</ul>
      )}

      <Link to={`${base}/todo/new`} className={primaryLink}>
        <Plus className="size-5" /> Add to-do
      </Link>

      {done.length > 0 && (
        <section className="flex flex-col gap-2">
          <button
            type="button"
            aria-expanded={showDone}
            onClick={() => setShowDone(!showDone)}
            className="flex min-h-11 items-center px-1 text-left"
          >
            <SectionLabel className="px-0">
              Done ({done.length}) {showDone ? "▴" : "▾"}
            </SectionLabel>
          </button>
          {showDone && (
            <ul className="glass rounded-[24px] py-1 [&>li+li]:border-t [&>li+li]:border-hairline">{done.map(row)}</ul>
          )}
        </section>
      )}
    </div>
  );
}
