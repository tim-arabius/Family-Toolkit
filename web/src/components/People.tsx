import { useMemo, useState, type FormEvent } from "react";
import { collection, deleteDoc, doc, setDoc } from "firebase/firestore";
import { Check, ChevronDown, Copy, ShieldCheck } from "lucide-react";
import { accessEntrySchema, type AccessRole } from "@toolbox/shared";
import { db } from "@/firebase";
import { useLiveQuery, zodConverter } from "@/lib/firestore";
import { useDirectory } from "@/lib/directory";
import { Avatar } from "@/components/Avatar";
import { Field, inputCls } from "@/components/Chips";
import { Button, SectionLabel } from "@/ui";

const saveRole = (email: string, role: AccessRole, by: string) =>
  setDoc(doc(db, "access", email), { role, addedBy: by, addedAt: Date.now() }, { merge: true });

const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/** O1 · Settings → People (admins only): who can sign in to this Toolbox, and who's an admin. */
export function People({ myEmail }: { myEmail: string }) {
  const access = useLiveQuery(useMemo(() => collection(db, "access").withConverter(zodConverter(accessEntrySchema)), []));
  const directory = useDirectory();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const me = myEmail.toLowerCase();
  const people = [...access.data]
    .map((a) => ({ ...a, email: a.id, person: directory.find((d) => d.email === a.id) }))
    .sort((a, b) => Number(b.email === me) - Number(a.email === me) || Number(b.role === "admin") - Number(a.role === "admin") || a.email.localeCompare(b.email));
  const admins = people.filter((p) => p.role === "admin").length;

  const setRole = (e: string, role: AccessRole) => saveRole(e, role, me);

  const add = async (ev: FormEvent) => {
    ev.preventDefault();
    const e = email.trim().toLowerCase();
    setError(null);
    if (!validEmail(e)) return setError("That doesn't look like an email address.");
    if (people.some((p) => p.email === e)) return setError("They're already on the list.");
    await setRole(e, "member");
    setEmail("");
  };

  return (
    <section className="flex flex-col gap-2.5">
      <SectionLabel className="flex items-center gap-1.5">
        <ShieldCheck className="size-3.5" aria-hidden="true" /> People · admins only
      </SectionLabel>
      <ul className="glass rounded-[22px] px-3 py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
        {people.map((p) => {
          const you = p.email === me;
          const name = p.person?.name || (p.person ? p.email : "Not signed in yet");
          return (
            <li key={p.email} className="flex flex-col">
              <button
                type="button"
                disabled={you}
                aria-expanded={open === p.email}
                onClick={() => setOpen(open === p.email ? null : p.email)}
                className="flex min-h-14 items-center gap-3 py-2 text-left disabled:opacity-100"
              >
                {p.person ? <Avatar uid={p.person.uid} name={name} size={34} /> : <span className="flex size-[34px] items-center justify-center rounded-full bg-white/10 text-sm font-bold text-muted">?</span>}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-semibold">
                    {name}
                    {you ? " (you)" : ""}
                  </span>
                  <span className="truncate text-xs text-muted">{p.email}</span>
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    p.role === "admin" ? "border-accent/50 bg-accent/22 text-ink" : "border-white/14 bg-white/8 text-muted"
                  }`}
                >
                  {p.role === "admin" ? "Admin" : "Member"}
                </span>
                {!you && <ChevronDown className={`size-[18px] text-muted transition ${open === p.email ? "rotate-180" : ""}`} aria-hidden="true" />}
              </button>
              {open === p.email && !you && (
                <div className="flex flex-wrap gap-2 pb-3 pl-[46px]">
                  <Button variant="secondary" className="h-11" onClick={() => void setRole(p.email, p.role === "admin" ? "member" : "admin")}>
                    {p.role === "admin" ? "Make a member" : "Make an admin"}
                  </Button>
                  <Button
                    variant="danger"
                    className="h-11"
                    disabled={p.role === "admin" && admins <= 1}
                    onClick={async () => {
                      await deleteDoc(doc(db, "access", p.email));
                      setOpen(null);
                    }}
                  >
                    Remove
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <form onSubmit={add} className="flex items-center gap-2">
        <Field label="Add someone's Google email" className="flex-1">
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com" autoComplete="off" className={inputCls} />
        </Field>
        <Button type="submit" className="h-12" disabled={!email.trim()}>
          Add
        </Button>
      </form>
      {error && (
        <p role="alert" className="px-1 text-sm text-danger-ink">
          {error}
        </p>
      )}
      <p className="px-1 text-xs text-muted">
        Then send them the link below. They sign in with that Google account; nobody else can. Tap a person to make them an
        admin or remove them (their own data is kept, they just can't sign in).
      </p>
      <div className="flex items-center gap-2 rounded-[16px] border border-white/10 bg-black/25 py-1 pr-1 pl-3.5">
        <code className="min-w-0 flex-1 truncate font-mono text-sm font-semibold text-accent">{window.location.origin}</code>
        <button
          type="button"
          aria-label="Copy link"
          onClick={() => void navigator.clipboard.writeText(window.location.origin).then(() => setCopied(true))}
          className="glass-thin flex size-11 items-center justify-center rounded-[12px]"
        >
          {copied ? <Check className="size-[18px] text-accent" /> : <Copy className="size-[18px]" />}
        </button>
      </div>
    </section>
  );
}
