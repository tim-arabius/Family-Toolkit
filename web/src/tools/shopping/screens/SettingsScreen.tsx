import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { Loader2, X } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { Button, SectionLabel } from "@/ui";
import type { ShoppingList } from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { Avatar } from "@/components/Avatar";
import { Field, inputCls } from "@/components/Chips";
import { SwitchRow } from "@/components/Switch";
import { lookupPerson, useDirectory } from "@/lib/directory";
import { firstName } from "@/lib/people";
import { addMember, createList, deleteListDeep, removeMember, setNotify, updateList, type Person } from "../data";
import { BASE } from "../model";
import { useListCtx } from "../listContext";

/** S6 inside a list: name, who it's shared with, my notifications, delete/leave. */
export function SettingsScreen() {
  const { list, people, order } = useListCtx();
  return <ListForm list={list} people={people} order={order} />;
}

/** /new: the same form, creating a list. */
export function NewListScreen() {
  return <ListForm list={null} people={[]} order={[]} />;
}

function ListForm({ list, people, order }: { list: WithId<ShoppingList> | null; people: Person[]; order: string[] }) {
  const user = useUser();
  const navigate = useNavigate();
  const directory = useDirectory();
  const me: Person = { uid: user.uid, name: user.displayName ?? "", email: (user.email ?? "").toLowerCase() };
  const [name, setName] = useState(list?.name ?? "Weekly shop");
  // New list: people picked before it exists.
  const [picked, setPicked] = useState<Person[]>([]);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const members = list ? people : [me, ...picked];
  const memberUids = new Set(members.map((p) => p.uid));
  const suggestions = directory
    .filter((d) => !memberUids.has(d.uid))
    .map((d) => ({ uid: d.uid, name: d.name || d.email, email: d.email }));
  const isCreator = !list || list.createdBy === user.uid;

  const addPerson = async (p: Person) => {
    setError(null);
    if (list) await addMember(list.id, p);
    else setPicked((x) => [...x, p]);
  };
  const addByEmail = async () => {
    const e = email.trim().toLowerCase();
    if (!e) return;
    setBusy(true);
    try {
      const found = await lookupPerson(e);
      if (!found)
        setError("Nobody with that email has signed in to Toolbox yet. They need access and to sign in once.");
      else if (memberUids.has(found.uid)) setError("They're already on this list.");
      else {
        await addPerson({ uid: found.uid, name: found.name, email: e });
        setEmail("");
      }
    } finally {
      setBusy(false);
    }
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    if (list) {
      if (name.trim() !== list.name) await updateList(list.id, { name: name.trim() });
      navigate(`${BASE}/l/${list.id}`, { replace: true });
    } else {
      const id = await createList(me, name, picked);
      navigate(`${BASE}/l/${id}`, { replace: true });
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <Field label="List name">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required className={inputCls} />
      </Field>

      <section className="flex flex-col gap-2">
        <SectionLabel>Shared with</SectionLabel>
        <ul className="glass rounded-[22px] px-3.5 py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
          {members.map((p) => {
            const you = p.uid === user.uid;
            const canRemove = !you && (isCreator || !list);
            return (
              <li key={p.uid} className="flex items-center gap-3 py-2.5">
                <Avatar uid={p.uid} name={p.name} order={order.length ? order : members.map((m) => m.uid)} size={36} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-semibold">
                    {p.name || p.email}
                    {you ? " (you)" : ""}
                  </span>
                  <span className="text-xs text-muted">
                    {list?.createdBy === p.uid || (!list && you) ? "Made this list" : "Can add, tick off and edit"}
                  </span>
                </span>
                {canRemove && (
                  <button
                    type="button"
                    aria-label={`Remove ${p.name}`}
                    onClick={() =>
                      list ? void removeMember(list.id, p.uid) : setPicked((x) => x.filter((y) => y.uid !== p.uid))
                    }
                    className="flex size-11 items-center justify-center text-muted"
                  >
                    <X className="size-[18px]" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {suggestions.map((p) => (
              <button
                key={p.uid}
                type="button"
                onClick={() => void addPerson(p)}
                className="flex h-10 items-center gap-2 rounded-full border border-white/12 bg-white/5 pr-4 pl-1.5 text-sm font-semibold"
              >
                <Avatar uid={p.uid} name={p.name} size={26} /> Add {firstName(p.name)}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2">
          <Field label="Add by Google email" className="flex-1">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@gmail.com"
              className={inputCls}
              autoComplete="off"
            />
          </Field>
          <Button type="button" onClick={() => void addByEmail()} disabled={busy || !email.trim()} className="h-12">
            Add
          </Button>
        </div>
        {error && (
          <p role="alert" className="px-1 text-sm text-danger-ink">
            {error}
          </p>
        )}
        <p className="px-1 text-xs text-muted">Anyone with Toolbox access. Everyone on the list sees changes live.</p>
      </section>

      {list && (
        <section className="glass flex flex-col rounded-[22px] px-3.5 py-1 [&>button+button]:border-t [&>button+button]:border-hairline">
          <SwitchRow
            label="Tell me when someone adds items"
            sub="One notification for a batch, not one per item"
            checked={list.notifyAdds.includes(user.uid)}
            onChange={(on) => void setNotify(list.id, user.uid, "notifyAdds", on)}
          />
          <SwitchRow
            label="Tell me when shopping is done"
            sub="So nobody buys milk twice"
            checked={list.notifyDone.includes(user.uid)}
            onChange={(on) => void setNotify(list.id, user.uid, "notifyDone", on)}
          />
        </section>
      )}

      <Button type="submit" className="h-14 text-[17px] font-bold" disabled={busy || !name.trim()}>
        {busy ? <Loader2 className="size-5 animate-spin" /> : list ? "Save" : "Create list"}
      </Button>
      {list && (
        <Button
          variant="danger"
          onClick={async () => {
            if (isCreator) {
              if (!confirm(`Delete ${list.name} for everyone? Its items, staples and history go too.`)) return;
              await deleteListDeep(list.id);
            } else {
              if (!confirm(`Leave ${list.name}? You won't see it any more.`)) return;
              await removeMember(list.id, user.uid);
            }
            navigate(BASE, { replace: true });
          }}
        >
          {isCreator ? "Delete list" : "Leave list"}
        </Button>
      )}
    </form>
  );
}
