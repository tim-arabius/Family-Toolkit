import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Check, Loader2, ShoppingCart, X } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { Button, SectionLabel } from "@/ui";
import { Avatar } from "@/components/Avatar";
import { Field, inputCls } from "@/components/Chips";
import { lookupPerson, useDirectory } from "@/lib/directory";
import { firstName } from "@/lib/people";
import { createList, type Person } from "@/tools/shopping/data";
import { linkTodo } from "../data";
import { BASE } from "../model";
import { useTripCtx } from "../tripContext";

/**
 * L2 · A shopping list made from a trip (a pharmacy run, say): name it, put some of the trip's
 * to-dos on it, and share it with anyone on Toolbox, on the trip or not. It then lives in Shopping.
 */
export function NewShopListScreen() {
  const user = useUser();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { trip, todos, people } = useTripCtx();
  const directory = useDirectory();
  const me: Person = { uid: user.uid, name: user.displayName ?? "", email: (user.email ?? "").toLowerCase() };
  const open = todos.filter((t) => t.status !== "done" && !t.shop);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>(params.get("todo") ? [params.get("todo")!] : []);
  // Everyone else on the trip by default; remove or add anyone.
  const [others, setOthers] = useState<Person[]>(
    people
      .filter((p) => p.uid !== user.uid)
      .map((p) => ({ uid: p.uid, name: p.name, email: trip.members[p.uid]?.email ?? "" })),
  );
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onTrip = new Set(trip.memberUids);
  const shareUids = new Set([user.uid, ...others.map((o) => o.uid)]);
  const suggestions = directory
    .filter((d) => !shareUids.has(d.uid))
    .map((d) => ({ uid: d.uid, name: d.name || d.email, email: d.email }));

  const forNames = (forUids: string[]) =>
    (forUids.length ? people.filter((p) => forUids.includes(p.uid)) : people).map((p) => firstName(p.name));

  const addByEmail = async () => {
    const e = email.trim().toLowerCase();
    if (!e) return;
    setError(null);
    const found = await lookupPerson(e);
    if (!found) setError("Nobody with that email has signed in to Toolbox yet. They need access and to sign in once.");
    else if (shareUids.has(found.uid)) setError("They're already on it.");
    else {
      setOthers((o) => [...o, { uid: found.uid, name: found.name, email: e }]);
      setEmail("");
    }
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const listId = await createList(me, name, others);
      for (const t of open.filter((x) => picked.includes(x.id))) {
        await linkTodo(trip, t, forNames(t.forUids), { id: listId, name: name.trim() }, user.uid, {
          qty: null,
          note: "",
        });
      }
      navigate(`${BASE}/trip/${trip.id}/todos`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={create} className="flex flex-col gap-4">
      <p className="px-1 text-sm text-muted">
        A list just for this, made from {trip.title}. It shows up in Shopping like any other list.
      </p>
      <Field label="List name">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Pharmacy run"
          maxLength={60}
          autoFocus
          required
          className={`${inputCls} text-lg font-bold`}
        />
      </Field>

      <section className="flex flex-col gap-2">
        <SectionLabel>Put these to-dos on it</SectionLabel>
        {open.length === 0 ? (
          <p className="px-1 text-sm text-muted">No open to-dos that aren't on a list already.</p>
        ) : (
          <ul className="glass rounded-[22px] py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
            {open.map((t) => {
              const on = picked.includes(t.id);
              return (
                <li key={t.id} className="mx-1">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => setPicked(on ? picked.filter((x) => x !== t.id) : [...picked, t.id])}
                    className="flex min-h-[52px] w-full items-center gap-1 pr-3 text-left"
                  >
                    <span className="flex h-[52px] w-11 shrink-0 items-center justify-center">
                      {on ? (
                        <span className="flex size-6 items-center justify-center rounded-full bg-accent text-on-accent">
                          <Check className="size-3.5" strokeWidth={3.2} />
                        </span>
                      ) : (
                        <span className="size-6 rounded-full border-2 border-white/45" />
                      )}
                    </span>
                    <span className="flex flex-1 flex-col gap-0.5 py-2">
                      <span className="text-[15px] font-semibold">{t.text}</span>
                      <span className="text-xs text-muted">
                        For {forNames(t.forUids).join(" & ")}
                        {t.due ? ` · due ${t.due.slice(5)}` : ""}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <SectionLabel>Share the list with</SectionLabel>
        <ul className="glass rounded-[22px] px-3.5 py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
          {[me, ...others].map((p) => (
            <li key={p.uid} className="flex items-center gap-3 py-2.5">
              <Avatar uid={p.uid} name={p.name} size={36} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[15px] font-semibold">
                  {p.name || p.email}
                  {p.uid === user.uid ? " (you)" : ""}
                </span>
                <span className="text-xs text-muted">
                  {p.uid === user.uid
                    ? "Makes the list"
                    : onTrip.has(p.uid)
                      ? "On the trip"
                      : "Not on the trip: sees this list only, not the trip"}
                </span>
              </span>
              {p.uid !== user.uid && (
                <button
                  type="button"
                  aria-label={`Remove ${p.name}`}
                  onClick={() => setOthers(others.filter((o) => o.uid !== p.uid))}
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
              <button
                key={p.uid}
                type="button"
                onClick={() => setOthers((o) => [...o, p])}
                className="flex h-10 items-center gap-2 rounded-full border border-white/12 bg-white/5 pr-4 pl-1.5 text-sm font-semibold"
              >
                <Avatar uid={p.uid} name={p.name} size={26} /> Add {firstName(p.name)}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2">
          <Field label="Add anyone on Toolbox by email" className="flex-1">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@gmail.com"
              autoComplete="off"
              className={inputCls}
            />
          </Field>
          <Button type="button" className="h-12" disabled={!email.trim()} onClick={() => void addByEmail()}>
            Add
          </Button>
        </div>
        {error && (
          <p role="alert" className="px-1 text-sm text-danger-ink">
            {error}
          </p>
        )}
      </section>

      <Button type="submit" className="h-14 text-[17px] font-bold" disabled={busy || !name.trim()}>
        {busy ? <Loader2 className="size-5 animate-spin" /> : <ShoppingCart className="size-5" />}
        {picked.length ? ` Create list with ${picked.length} item${picked.length === 1 ? "" : "s"}` : " Create list"}
      </Button>
      <p className="px-1 text-xs text-muted">
        Whoever shops sees “{trip.title}” on each item. When they tick one off, the to-do is marked done here, even if
        they aren't on the trip.
      </p>
    </form>
  );
}
