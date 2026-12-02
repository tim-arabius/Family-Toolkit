import { createContext, useContext, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, Route, Routes, useNavigate, useParams, useSearchParams } from "react-router";
import { ChevronRight, ListTodo, Loader2, Plane, Plus, Settings2, X } from "lucide-react";
import { addDaysTo, dueLabel, repeatLabels, repeats, type Repeat, type Todo, type TodoList, type Trip } from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { useUser } from "@/auth/AuthProvider";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Avatar, AvatarStack } from "@/components/Avatar";
import { ChoiceChips, Field, inputCls } from "@/components/Chips";
import { SwitchRow } from "@/components/Switch";
import { lookupPerson, useDirectory } from "@/lib/directory";
import { firstName } from "@/lib/people";
import { AccentScope, Button, EmptyState, SectionLabel } from "@/ui";
import {
  addListMember,
  addTodo,
  createList,
  deleteListDeep,
  deleteTodo,
  doneAtOf,
  dueOf,
  isDone,
  removeListMember,
  renameList,
  saveTodo,
  seedLists,
  sortKey,
  useAllTodos,
  type AnyTodo,
  type Person,
} from "./data";
import { QuickAdd, TodoGroup, today, ViewTabs } from "./components";

interface Ctx {
  me: Person;
  lists: WithId<TodoList>[];
  trips: WithId<Trip>[];
  all: AnyTodo[];
  loading: boolean;
}
const TodosCtx = createContext<Ctx | null>(null);
const useTodos = () => useContext(TodosCtx)!;

/** To-dos tab: every list you're on, plus trip to-dos that are yours. */
export function TodosPage() {
  const user = useUser();
  const me = useMemo<Person>(
    () => ({ uid: user.uid, name: user.displayName ?? "", email: (user.email ?? "").toLowerCase() }),
    [user.uid, user.displayName, user.email],
  );
  const data = useAllTodos(user.uid);
  const directory = useDirectory();
  // Starter lists on the first visit.
  const seeded = useRef(false);
  useEffect(() => {
    if (data.loading || !directory.length || seeded.current) return;
    seeded.current = true;
    const others = directory.filter((d) => d.uid !== user.uid).map((d) => ({ uid: d.uid, name: d.name, email: d.email }));
    void seedLists(me, others, data.lists).catch((e) => console.warn("Seeding to-do lists failed", e));
  }, [data.loading, directory, data.lists, user.uid, me]);
  return (
    <AccentScope accent="amber" className="contents">
      <TodosCtx.Provider value={{ me, ...data }}>
        <Routes>
          <Route index element={<Today />} />
          <Route path="upcoming" element={<Upcoming />} />
          <Route path="lists" element={<Lists />} />
          <Route path="list/:listId" element={<ListView />} />
          <Route path="list/:listId/settings" element={<ListSettings />} />
          <Route path="new-list" element={<ListSettings />} />
          <Route path="item/:listId/:todoId" element={<ItemScreen />} />
          <Route path="new" element={<ItemScreen />} />
        </Routes>
      </TodosCtx.Provider>
    </AccentScope>
  );
}

function Shell({ children, listId }: { children: React.ReactNode; listId?: string }) {
  const { me, lists } = useTodos();
  return (
    <>
      <ScreenHeader title="To-dos" back={false} />
      <main className="flex flex-col gap-4 px-5 pt-1 pb-24">
        <ViewTabs />
        {children}
      </main>
      <QuickAdd uid={me.uid} lists={lists} defaultListId={listId} />
    </>
  );
}

const byDue = (a: AnyTodo, b: AnyTodo) => sortKey(a).localeCompare(sortKey(b));
const doneToday = (all: AnyTodo[]) => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return all.filter((x) => isDone(x) && (doneAtOf(x) ?? 0) >= start.getTime());
};

// ---- D1 · Today -----------------------------------------------------------------------------------

function Today() {
  const { me, all, loading } = useTodos();
  const [showDone, setShowDone] = useState(false);
  const t = today();
  const open = all.filter((x) => !isDone(x));
  const overdue = open.filter((x) => (dueOf(x) ?? "9999") < t).sort(byDue);
  const due = open.filter((x) => dueOf(x) === t).sort(byDue);
  const done = doneToday(all);
  return (
    <Shell>
      {!loading && !overdue.length && !due.length && (
        <EmptyState icon={ListTodo} title="Nothing due today">
          Add one below, or see what's coming in Upcoming.
        </EmptyState>
      )}
      <TodoGroup title="Overdue" items={overdue} uid={me.uid} tone="late" />
      <TodoGroup title={`Today · ${new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}`} items={due} uid={me.uid} hideToday />
      {done.length > 0 && (
        <>
          <button type="button" onClick={() => setShowDone(!showDone)} className="h-11 self-start px-1 text-sm font-semibold text-accent underline">
            {showDone ? "Hide" : "Done today"} · {done.length}
          </button>
          {showDone && <TodoGroup title="Done today" items={done} uid={me.uid} />}
        </>
      )}
    </Shell>
  );
}

// ---- D2 · Upcoming -------------------------------------------------------------------------------

function Upcoming() {
  const { me, all, loading } = useTodos();
  const t = today();
  const open = all.filter((x) => !isDone(x));
  const dated = open.filter((x) => (dueOf(x) ?? "") > t).sort(byDue);
  const weekEnd = addDaysTo(t, 7);
  const days = new Map<string, AnyTodo[]>();
  for (const x of dated.filter((x) => dueOf(x)! <= weekEnd)) days.set(dueOf(x)!, [...(days.get(dueOf(x)!) ?? []), x]);
  const later = dated.filter((x) => dueOf(x)! > weekEnd);
  const undated = open.filter((x) => !dueOf(x)).sort(byDue);
  return (
    <Shell>
      {!loading && !dated.length && !undated.length && (
        <EmptyState icon={ListTodo} title="Nothing coming up">
          To-dos with a date after today show here, then ones with no date.
        </EmptyState>
      )}
      {[...days].map(([d, items]) => (
        <TodoGroup key={d} title={dueLabel(d, t)} items={items} uid={me.uid} />
      ))}
      <TodoGroup title="Later" items={later} uid={me.uid} />
      <TodoGroup title="No date" items={undated} uid={me.uid} />
    </Shell>
  );
}

// ---- D3 · Lists -------------------------------------------------------------------------------------

function Lists() {
  const { me, lists, trips, all } = useTodos();
  const openIn = (pred: (x: AnyTodo) => boolean) => all.filter((x) => !isDone(x) && pred(x)).length;
  const tripsWithTodos = trips.filter((tr) => all.some((x) => x.source === "trip" && x.tripId === tr.id));
  const row = "flex min-h-[60px] items-center gap-3 px-3.5 py-2";
  return (
    <Shell>
      <section className="flex flex-col gap-1.5">
        <SectionLabel>My lists</SectionLabel>
        <ul className="glass rounded-[22px] py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
          {lists.map((l) => {
            const order = [l.createdBy, ...l.memberUids.filter((u) => u !== l.createdBy)];
            const others = l.memberUids.filter((u) => u !== me.uid);
            return (
              <li key={l.id}>
                <Link to={`/todos/list/${l.id}`} className={row}>
                  <span className="flex size-9 items-center justify-center rounded-[12px] bg-accent/20 text-accent">
                    <ListTodo className="size-[18px]" aria-hidden="true" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-base font-semibold">{l.name}</span>
                    <span className="flex items-center gap-1.5 text-xs text-muted">
                      <AvatarStack people={order.map((uid) => ({ uid, name: l.members[uid]?.name || "?" }))} order={order} size={18} />
                      {others.length ? `You & ${others.map((u) => firstName(l.members[u]?.name || "someone")).join(", ")}` : "Just you"}
                    </span>
                  </span>
                  <span className="text-[15px] font-bold text-muted">{openIn((x) => x.source === "list" && x.listId === l.id)}</span>
                  <ChevronRight className="size-[18px] text-muted" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      {tripsWithTodos.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <SectionLabel>From around Toolbox</SectionLabel>
          <ul className="glass rounded-[22px] py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
            {tripsWithTodos.map((tr) => (
              <li key={tr.id}>
                <Link to={`/tools/travel/trip/${tr.id}/todos`} className={row}>
                  <span className="flex size-9 items-center justify-center rounded-[12px] bg-sky/20 text-sky">
                    <Plane className="size-[18px]" aria-hidden="true" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-base font-semibold">{tr.title} trip</span>
                    <span className="text-xs text-muted">Trip to-dos for you · edit them here or in Travel</span>
                  </span>
                  <span className="text-[15px] font-bold text-muted">{openIn((x) => x.source === "trip" && x.tripId === tr.id)}</span>
                  <ChevronRight className="size-[18px] text-muted" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          <p className="px-1 text-xs text-muted">
            Trip to-dos show up here automatically (the ones for you or for everyone). Ticking one off here ticks it off on the trip too.
          </p>
        </section>
      )}
      <Link to="/todos/new-list" className="glow-accent flex h-[52px] items-center justify-center gap-2 rounded-full bg-accent text-base font-bold text-on-accent">
        <Plus className="size-5" /> New list
      </Link>
    </Shell>
  );
}

function ListView() {
  const { me, lists, all, loading } = useTodos();
  const id = useParams().listId;
  const l = lists.find((x) => x.id === id);
  const [showDone, setShowDone] = useState(false);
  if (!l)
    return loading ? null : (
      <EmptyState icon={ListTodo} title="List not found">
        It may have been deleted, or you're no longer on it.
      </EmptyState>
    );
  const mine = all.filter((x) => x.source === "list" && x.listId === l.id);
  const open = mine.filter((x) => !isDone(x)).sort(byDue);
  const done = mine.filter(isDone).sort((a, b) => (doneAtOf(b) ?? 0) - (doneAtOf(a) ?? 0));
  return (
    <>
      <ScreenHeader
        title={l.name}
        trailing={
          <Link to={`/todos/list/${l.id}/settings`} aria-label="List settings and sharing" className="glass-thin flex size-11 items-center justify-center rounded-full">
            <Settings2 className="size-5" />
          </Link>
        }
      />
      <main className="flex flex-col gap-4 px-5 pt-1 pb-24">
        {open.length ? (
          <TodoGroup title="To do" items={open} uid={me.uid} showList={false} />
        ) : (
          <EmptyState icon={ListTodo} title="All done">
            Add one below.
          </EmptyState>
        )}
        {done.length > 0 && (
          <>
            <button type="button" onClick={() => setShowDone(!showDone)} className="h-11 self-start px-1 text-sm font-semibold text-accent underline">
              {showDone ? "Hide done" : "Done"} · {done.length}
            </button>
            {showDone && <TodoGroup title="Done" items={done.slice(0, 50)} uid={me.uid} showList={false} />}
          </>
        )}
      </main>
      <QuickAdd uid={me.uid} lists={lists} defaultListId={l.id} />
    </>
  );
}

// ---- D5 · A to-do --------------------------------------------------------------------------------------

function ItemScreen() {
  const { lists, all, loading } = useTodos();
  const { listId, todoId } = useParams();
  const [params] = useSearchParams();
  if (!todoId) {
    const start = lists.find((l) => l.id === params.get("list")) ?? lists[0];
    return start ? <TodoForm key="new" listId={start.id} id={null} t={null} /> : null;
  }
  const x = all.find((y) => y.source === "list" && y.listId === listId && y.id === todoId);
  if (!x || x.source !== "list")
    return loading ? null : (
      <EmptyState icon={ListTodo} title="To-do not found">
        It may have been deleted.
      </EmptyState>
    );
  return <TodoForm key={x.key} listId={x.listId} id={x.id} t={x.t} />;
}

function TodoForm({ listId, id, t }: { listId: string; id: string | null; t: Todo | null }) {
  const { me, lists } = useTodos();
  const navigate = useNavigate();
  const t0 = today();
  const [title, setTitle] = useState(t?.title ?? "");
  const [note, setNote] = useState(t?.note ?? "");
  const [to, setTo] = useState(listId);
  const [due, setDue] = useState<string | null>(t?.due ?? null);
  const [time, setTime] = useState<string | null>(t?.time ?? null);
  const [repeat, setRepeat] = useState<Repeat>(t?.repeat ?? "none");
  const [forUid, setFor] = useState<string | null>(t?.forUid ?? null);
  const [remind, setRemind] = useState(t?.remind ?? false);
  const [busy, setBusy] = useState(false);
  const list = lists.find((l) => l.id === to) ?? lists[0]!;
  const nextMonday = (() => {
    const d = new Date();
    const n = (8 - d.getDay()) % 7 || 7;
    return addDaysTo(t0, n);
  })();
  const dueOptions: { value: string; label: string }[] = [
    { value: t0, label: "Today" },
    { value: addDaysTo(t0, 1), label: "Tomorrow" },
    { value: nextMonday, label: "Next week" },
    { value: "none", label: "No date" },
  ];
  if (due && !dueOptions.some((o) => o.value === due)) dueOptions.splice(2, 0, { value: due, label: dueLabel(due, t0) });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    const input = { title, note: note.trim(), due, time: due ? time : null, repeat, forUid: forUid && list.memberUids.includes(forUid) ? forUid : null, remind: remind && !!due && !!time };
    if (t && id) await saveTodo(listId, id, to, t, input, me.uid);
    else await addTodo(to, me.uid, input);
    navigate(-1);
  };
  const order = [list.createdBy, ...list.memberUids.filter((u) => u !== list.createdBy)];

  return (
    <>
      <ScreenHeader title={t ? "To-do" : "New to-do"} />
      <form onSubmit={save} className="flex flex-col gap-3.5 px-5 pt-1 pb-6">
        <Field label="To-do">
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required autoFocus={!t} className={`${inputCls} text-lg font-bold`} />
        </Field>
        <Field label="Note">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="Anything to remember" className={inputCls} />
        </Field>
        <section className="flex flex-col gap-2">
          <SectionLabel>List</SectionLabel>
          <ChoiceChips label="List" value={to} onChange={setTo} options={lists.map((l) => ({ value: l.id, label: l.name }))} />
        </section>
        <section className="flex flex-col gap-2">
          <SectionLabel>When</SectionLabel>
          <ChoiceChips label="Date" value={due ?? "none"} onChange={(v) => setDue(v === "none" ? null : v)} options={dueOptions} />
          <div className="flex gap-2">
            <Field label="Pick a date" className="flex-1">
              <input type="date" value={due ?? ""} onChange={(e) => setDue(e.target.value || null)} className={inputCls} />
            </Field>
            <Field label="Time" className="w-32">
              <input type="time" value={time ?? ""} disabled={!due} onChange={(e) => setTime(e.target.value || null)} className={inputCls} />
            </Field>
          </div>
        </section>
        <section className="flex flex-col gap-2">
          <SectionLabel>Repeat</SectionLabel>
          <ChoiceChips label="Repeat" value={repeat} onChange={setRepeat} options={repeats.map((r) => ({ value: r, label: repeatLabels[r] }))} />
        </section>
        {list.memberUids.length > 1 && (
          <section className="flex flex-col gap-2">
            <SectionLabel>For</SectionLabel>
            <ChoiceChips
              label="For"
              value={forUid ?? "anyone"}
              onChange={(v) => setFor(v === "anyone" ? null : v)}
              options={[
                ...order.map((u) => ({
                  value: u,
                  label: (
                    <>
                      <Avatar uid={u} name={list.members[u]?.name || "?"} order={order} size={22} /> {u === me.uid ? "Me" : firstName(list.members[u]?.name || "someone")}
                    </>
                  ),
                })),
                { value: "anyone", label: "Anyone" },
              ]}
            />
          </section>
        )}
        <section className="glass rounded-[22px] px-3.5 py-1">
          <SwitchRow
            label="Remind me"
            sub={due && time ? `A notification at ${time} ${dueLabel(due, t0) === "Today" || dueLabel(due, t0) === "Tomorrow" ? dueLabel(due, t0).toLowerCase() : `on ${dueLabel(due, t0)}`} to ${forUid ? "whoever it's for" : "everyone on the list"}` : "Pick a date and time first"}
            checked={remind && !!due && !!time}
            onChange={setRemind}
          />
        </section>
        <Button type="submit" className="h-14 text-[17px] font-bold" disabled={busy || !title.trim()}>
          {busy && <Loader2 className="size-5 animate-spin" />} Save
        </Button>
        {t && id && (
          <>
            <p className="text-center text-xs text-muted">
              Added by {t.createdBy === me.uid ? "you" : firstName(list.members[t.createdBy]?.name || "someone")}
              {t.via ? ` (via ${t.via})` : ""}
            </p>
            <Button
              variant="danger"
              onClick={async () => {
                await deleteTodo(listId, id);
                navigate(-1);
              }}
            >
              Delete to-do
            </Button>
          </>
        )}
      </form>
    </>
  );
}

// ---- D6 · A list's name and sharing ------------------------------------------------------------------

function ListSettings() {
  const { me, lists } = useTodos();
  const id = useParams().listId;
  const l = id ? lists.find((x) => x.id === id) : null;
  const navigate = useNavigate();
  const directory = useDirectory();
  const [name, setName] = useState(l?.name ?? "");
  const [picked, setPicked] = useState<Person[]>([]);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  if (id && !l) return null;
  const members: Person[] = l
    ? [l.createdBy, ...l.memberUids.filter((u) => u !== l.createdBy)].map((uid) => ({ uid, name: l.members[uid]?.name ?? "", email: l.members[uid]?.email ?? "" }))
    : [me, ...picked];
  const on = new Set(members.map((p) => p.uid));
  const suggestions = directory.filter((d) => !on.has(d.uid));
  const add = async (p: Person) => {
    setError(null);
    if (l) await addListMember(l.id, p);
    else setPicked((x) => [...x, p]);
  };
  const addByEmail = async () => {
    const e = email.trim().toLowerCase();
    if (!e) return;
    const found = await lookupPerson(e);
    if (!found) setError("Nobody with that email has signed in to Toolbox yet.");
    else if (on.has(found.uid)) setError("They're already on this list.");
    else {
      await add({ uid: found.uid, name: found.name, email: e });
      setEmail("");
    }
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    if (l) {
      if (name.trim() !== l.name) await renameList(l.id, name);
      navigate(`/todos/list/${l.id}`, { replace: true });
    } else {
      const newId = await createList(me, name, picked);
      navigate(`/todos/list/${newId}`, { replace: true });
    }
  };
  const order = members.map((p) => p.uid);
  return (
    <>
      <ScreenHeader title={l ? "List settings" : "New list"} />
      <form onSubmit={save} className="flex flex-col gap-4 px-5 pt-1 pb-6">
        <Field label="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required placeholder="e.g. Garden" className={`${inputCls} text-lg font-bold`} />
        </Field>
        <section className="flex flex-col gap-2">
          <SectionLabel>Shared with</SectionLabel>
          <ul className="glass rounded-[22px] px-3.5 py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
            {members.map((p) => (
              <li key={p.uid} className="flex items-center gap-3 py-2.5">
                <Avatar uid={p.uid} name={p.name || p.email} order={order} size={34} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-semibold">
                    {p.name || p.email}
                    {p.uid === me.uid ? " (you)" : ""}
                  </span>
                  <span className="text-xs text-muted">{p.uid === (l?.createdBy ?? me.uid) ? "Made the list" : "Can add, tick off, edit"}</span>
                </span>
                {p.uid !== (l?.createdBy ?? me.uid) && (l ? l.createdBy === me.uid || p.uid === me.uid : true) && (
                  <button
                    type="button"
                    aria-label={p.uid === me.uid ? "Leave list" : `Remove ${p.name}`}
                    onClick={async () => {
                      if (l) {
                        await removeListMember(l.id, p.uid);
                        if (p.uid === me.uid) navigate("/todos/lists", { replace: true });
                      } else setPicked((x) => x.filter((y) => y.uid !== p.uid));
                    }}
                    className="flex size-11 items-center justify-center text-muted"
                  >
                    <X className="size-[18px]" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {suggestions.map((p) => (
                <button key={p.uid} type="button" onClick={() => void add({ uid: p.uid, name: p.name, email: p.email })} className="flex h-11 items-center gap-2 rounded-full border border-white/12 bg-white/5 pr-4 pl-1.5 text-sm font-semibold">
                  <Avatar uid={p.uid} name={p.name || p.email} size={28} /> Add {firstName(p.name || p.email)}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2">
            <Field label="Add anyone on Toolbox by email" className="flex-1">
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" autoComplete="off" className={inputCls} />
            </Field>
            <Button className="h-12" disabled={!email.trim()} onClick={() => void addByEmail()}>
              Add
            </Button>
          </div>
          {error && <p role="alert" className="px-1 text-sm text-danger-ink">{error}</p>}
          <p className="px-1 text-xs text-muted">Same as shopping lists. People get a notification when a to-do is given to them, and when one they gave is ticked off.</p>
        </section>
        <Button type="submit" className="h-14 text-[17px] font-bold" disabled={busy || !name.trim()}>
          {l ? "Save" : "Create list"}
        </Button>
        {l && l.createdBy === me.uid && (
          confirm ? (
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => setConfirm(false)}>Keep it</Button>
              <Button variant="danger" className="flex-1" onClick={async () => { await deleteListDeep(l.id); navigate("/todos/lists", { replace: true }); }}>
                Delete list and its to-dos
              </Button>
            </div>
          ) : (
            <Button variant="plain" onClick={() => setConfirm(true)}>Delete list</Button>
          )
        )}
      </form>
    </>
  );
}
