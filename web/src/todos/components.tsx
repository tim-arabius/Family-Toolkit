import { useState, type FormEvent } from "react";
import { Link, NavLink } from "react-router";
import { CalendarDays, Check, List, Plane, Plus, Repeat, Send, Sun } from "lucide-react";
import { dayOf, dueLabel, matchList, parseQuickTodo, repeatLabels, type TodoList } from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { Avatar } from "@/components/Avatar";
import { updateTodo as updateTripTodo } from "@/tools/travel/data";
import { addTodo, dueOf, forOf, isDone, itemPath, timeOf, titleOf, toggleTodo, type AnyTodo } from "./data";

export const today = () => dayOf(new Date());

/** Today | Upcoming | Lists. */
export function ViewTabs() {
  const tab = ({ isActive }: { isActive: boolean }) =>
    `flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full text-[15px] font-bold transition ${
      isActive ? "bg-accent text-on-accent" : "text-muted"
    }`;
  return (
    <nav aria-label="To-do views" className="glass-thin flex gap-1 rounded-full p-1">
      <NavLink to="/todos" end className={tab}>
        <Sun className="size-4" aria-hidden="true" /> Today
      </NavLink>
      <NavLink to="/todos/upcoming" className={tab}>
        <CalendarDays className="size-4" aria-hidden="true" /> Upcoming
      </NavLink>
      <NavLink to="/todos/lists" className={tab}>
        <List className="size-4" aria-hidden="true" /> Lists
      </NavLink>
    </nav>
  );
}

function Tag({ tone = "muted", children }: { tone?: "muted" | "list" | "trip" | "late"; children: React.ReactNode }) {
  const cls = {
    muted: "border-white/12 bg-white/7 text-muted",
    list: "border-accent/40 bg-accent/16 text-ink",
    trip: "border-sky/45 bg-sky/16 text-ink",
    late: "border-danger/45 bg-danger/15 text-danger-ink",
  }[tone];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-px text-[11px] font-bold ${cls}`}>
      {children}
    </span>
  );
}

/** One to-do: a big tick, its name and what it belongs to, and who it's for. */
export function TodoRow({ x, uid, showList = true, hideToday = false }: { x: AnyTodo; uid: string; showList?: boolean; hideToday?: boolean }) {
  const done = isDone(x);
  const due = dueOf(x);
  const t0 = today();
  const late = !done && !!due && due < t0;
  const time = timeOf(x);
  const who = forOf(x).filter((u) => u !== uid);
  const members = x.source === "list" ? x.list.members : x.trip.members;
  const owner = x.source === "list" ? x.list.createdBy : x.trip.createdBy;
  const order = [owner, ...Object.keys(members).filter((u) => u !== owner)];
  const toggle = () =>
    x.source === "list"
      ? void toggleTodo(x.listId, x.id, x.t, uid)
      : void updateTripTodo(x.tripId, x.id, { status: done ? "todo" : "done" }, x.t.status, x.t.shop);
  return (
    <li className="mx-1 flex items-center gap-0.5 pr-2.5">
      <button
        type="button"
        aria-label={`${done ? "Not done" : "Done"}: ${titleOf(x)}`}
        aria-pressed={done}
        onClick={toggle}
        className="flex h-14 w-12 shrink-0 items-center justify-center"
      >
        {done ? (
          <span className="flex size-[26px] items-center justify-center rounded-full bg-accent text-on-accent">
            <Check className="size-[15px]" strokeWidth={3.2} />
          </span>
        ) : (
          <span className="size-[26px] rounded-full border-2 border-white/45" />
        )}
      </button>
      <Link to={itemPath(x)} className="flex min-w-0 flex-1 flex-col gap-1 py-2.5">
        <span className={`text-base font-semibold ${done ? "text-muted line-through" : ""}`}>{titleOf(x)}</span>
        {(due || time || showList || x.source === "trip") && (
          <span className="flex flex-wrap items-center gap-1.5">
            {x.source === "trip" ? (
              <Tag tone="trip">
                <Plane className="size-3 text-sky" aria-hidden="true" /> {x.trip.title}
              </Tag>
            ) : (
              showList && <Tag tone="list">{x.list.name}</Tag>
            )}
            {due && !(hideToday && due === t0) && <Tag tone={late ? "late" : "muted"}>{dueLabel(due, t0)}</Tag>}
            {time && <Tag>{time}</Tag>}
            {x.source === "list" && x.t.repeat !== "none" && (
              <Repeat className="size-3.5 text-accent" aria-label={repeatLabels[x.t.repeat]} />
            )}
            {x.source === "trip" && x.t.shop && <Tag>On {x.t.shop.listName}</Tag>}
            {x.source === "list" && x.t.via && <span className="text-[11px] text-muted">by {x.t.via}</span>}
          </span>
        )}
      </Link>
      {who.map((u) => (
        <Avatar key={u} uid={u} name={members[u]?.name || "?"} order={order} size={22} />
      ))}
    </li>
  );
}

export function TodoGroup({
  title,
  items,
  uid,
  tone,
  showList,
  hideToday,
}: {
  title: string;
  items: AnyTodo[];
  uid: string;
  tone?: "late";
  showList?: boolean;
  hideToday?: boolean;
}) {
  if (!items.length) return null;
  return (
    <section className="flex flex-col gap-1.5">
      <h2 className={`px-1 text-[13px] font-bold ${tone === "late" ? "text-danger-ink" : "text-muted"}`}>
        {title} · {items.length}
      </h2>
      <ul className="glass rounded-[22px] py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
        {items.map((x) => (
          <TodoRow key={x.key} x={x} uid={uid} showList={showList} hideToday={hideToday} />
        ))}
      </ul>
    </section>
  );
}

/**
 * D4 · Quick add at the bottom: "call plumber fri 9am #home @alex". Adds to the #list, else the
 * list you're on, else Personal.
 */
export function QuickAdd({
  uid,
  lists,
  defaultListId,
}: {
  uid: string;
  lists: WithId<TodoList>[];
  defaultListId?: string;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const parsed = text.trim() ? parseQuickTodo(text, new Date()) : null;
  const fallback =
    lists.find((l) => l.id === defaultListId) ??
    lists.find((l) => l.name === "Personal" && l.createdBy === uid) ??
    lists[0];
  const list = (parsed && matchList(parsed.list, lists)) || fallback;
  const person =
    parsed?.person && list
      ? (Object.entries(list.members).find(([, m]) =>
          (m.name || m.email).toLowerCase().startsWith(parsed.person!.toLowerCase()),
        )?.[0] ?? null)
      : null;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!parsed?.title || !list || busy) return;
    setBusy(true);
    try {
      await addTodo(list.id, uid, {
        title: parsed.title,
        note: "",
        due: parsed.due,
        time: parsed.time,
        repeat: parsed.repeat,
        forUid: person,
        remind: !!parsed.time,
      });
      setText("");
    } finally {
      setBusy(false);
    }
  };
  if (!list) return null;
  const chip = "rounded-full border border-accent/40 bg-accent/16 px-2 py-px text-[11px] font-bold";
  return (
    <form
      onSubmit={submit}
      className="fixed inset-x-3.5 bottom-[calc(96px+var(--flightbar,0px)+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-xl flex-col gap-1.5 rounded-[26px] border border-accent/45 bg-ground/80 p-1.5 shadow-[0_14px_34px_rgb(0_0_0/0.45)] backdrop-blur-2xl"
    >
      {parsed && (parsed.due || parsed.time || parsed.repeat !== "none" || parsed.list || parsed.person) && (
        <span className="flex flex-wrap gap-1.5 px-2.5 pt-1" aria-live="polite">
          {parsed.due && <span className={chip}>{dueLabel(parsed.due, today())}{parsed.time ? `, ${parsed.time}` : ""}</span>}
          {parsed.repeat !== "none" && <span className={chip}>{repeatLabels[parsed.repeat]}</span>}
          <span className={chip}>{list.name}</span>
          {person && <span className={chip}>For {(list.members[person]?.name || "").split(" ")[0]}</span>}
          {parsed.time && <span className="px-1 text-[11px] text-muted">Reminder at {parsed.time}</span>}
        </span>
      )}
      <span className="flex items-center gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add a to-do…  “plumber fri 9am #home”"
          aria-label="Add a to-do"
          enterKeyHint="send"
          className="min-w-0 flex-1 bg-transparent pl-3 text-[15px] outline-none placeholder:text-placeholder"
        />
        <button
          type="submit"
          aria-label="Add"
          disabled={!parsed?.title || busy}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent disabled:opacity-60"
        >
          {text.trim() ? <Send className="size-[18px]" /> : <Plus className="size-[22px]" />}
        </button>
      </span>
    </form>
  );
}
