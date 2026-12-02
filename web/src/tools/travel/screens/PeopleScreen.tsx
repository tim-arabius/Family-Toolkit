import { useState } from "react";
import { useNavigate } from "react-router";
import { arrayRemove, arrayUnion, deleteField, updateDoc } from "firebase/firestore";
import { Check, Copy, Eye, Link2, Lock, Share2, Trash2 } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { Button, Card, Checkbox, IconButton, SectionLabel } from "@/ui";
import type { MemberRole } from "@toolbox/shared";
import { deleteTripDeep, lookupPerson, tripRef, useDirectory } from "../data";
import { BASE, firstName, newToken } from "../model";
import { useTripCtx } from "../tripContext";
import { TripTabs } from "../components/TravelNav";
import { Avatar } from "../components/Avatar";
import { Badge, ChoiceChips, Field, inputCls } from "../components/Chips";

const roleLabel: Record<MemberRole, string> = { organizer: "Organiser", traveller: "Traveller", planner: "Planner" };

/** Travellers & planners (full access), and the read-only follow link. */
export function PeopleScreen() {
  const user = useUser();
  const { trip, order } = useTripCtx();
  const navigate = useNavigate();
  const directory = useDirectory();
  const ref = tripRef(trip.id);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"traveller" | "planner">("traveller");
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const link = trip.followToken ? `${location.origin}/f/${trip.followToken}` : "";
  const suggestions = directory.filter((p) => !trip.memberUids.includes(p.uid));

  const add = async (addr: string) => {
    setMsg(null);
    const p = await lookupPerson(addr);
    if (!p)
      return setMsg("No one with that email has signed in to Toolbox yet. Ask them to sign in once, then add them.");
    if (trip.memberUids.includes(p.uid)) return setMsg("They're already on this trip.");
    await updateDoc(ref, {
      [`members.${p.uid}`]: { name: p.name, email: addr.trim().toLowerCase(), role, travelling: role === "traveller" },
      memberUids: arrayUnion(p.uid),
    });
    setEmail("");
    setMsg(`Added ${firstName(p.name)} as a ${roleLabel[role].toLowerCase()}.`);
  };

  const share = async () => {
    if (navigator.share) await navigator.share({ title: `Follow ${trip.title}`, url: link }).catch(() => {});
    else await copy();
  };
  const copy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex flex-col gap-4">
      <TripTabs tripId={trip.id} />

      <section className="flex flex-col gap-2">
        <SectionLabel>On this trip</SectionLabel>
        <ul className="glass rounded-[24px] py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
          {order.map((uid) => {
            const m = trip.members[uid];
            if (!m) return null;
            const me = uid === user.uid;
            return (
              <li key={uid} className="mx-1 flex items-center gap-3 py-2 pr-2 pl-3">
                <Avatar uid={uid} name={m.name} order={order} size={36} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-semibold">
                    {m.name || m.email}
                    {me ? " (you)" : ""}
                  </span>
                  <span className="truncate text-xs text-muted">
                    {m.travelling ? "Travelling" : "Planning only, not travelling"}
                  </span>
                </span>
                <Badge>{roleLabel[m.role]}</Badge>
                <Checkbox
                  label={`${m.name} is travelling`}
                  checked={m.travelling}
                  onChange={() => void updateDoc(ref, { [`members.${uid}.travelling`]: !m.travelling })}
                />
                {!me && uid !== trip.createdBy && (
                  <IconButton
                    label={`Remove ${m.name}`}
                    variant="bare"
                    onClick={() => {
                      if (confirm(`Remove ${m.name} from this trip?`))
                        void updateDoc(ref, { [`members.${uid}`]: deleteField(), memberUids: arrayRemove(uid) });
                    }}
                  >
                    <Trash2 className="size-[18px]" />
                  </IconButton>
                )}
              </li>
            );
          })}
        </ul>
        <p className="px-1 text-xs text-muted">
          Tick = travelling. Travellers and planners see the whole trip and every document; travellers add their own
          tickets.
        </p>
      </section>

      <Card className="flex flex-col gap-3 p-4">
        <h2 className="text-[15px] font-bold">Add a traveller or planner</h2>
        <div className="flex gap-2">
          <Field label="Google email" className="flex-1">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@gmail.com"
              className={inputCls}
            />
          </Field>
        </div>
        <ChoiceChips
          label="Role"
          value={role}
          onChange={setRole}
          options={[
            { value: "traveller", label: "Traveller" },
            { value: "planner", label: "Planner (not travelling)" },
          ]}
        />
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {suggestions.map((p) => (
              <button
                key={p.uid}
                type="button"
                onClick={() => void add(p.email)}
                className="flex h-10 items-center gap-2 rounded-full border border-white/12 bg-white/5 pr-4 pl-1.5 text-sm font-semibold"
              >
                <Avatar uid={p.uid} name={p.name} size={26} /> Add {firstName(p.name)}
              </button>
            ))}
          </div>
        )}
        <Button onClick={() => void add(email)} disabled={!email.includes("@")}>
          Add
        </Button>
        {msg && (
          <p role="status" className="text-sm text-muted">
            {msg}
          </p>
        )}
      </Card>

      <section className="flex flex-col gap-2">
        <SectionLabel>Follow link</SectionLabel>
        <Card className="flex flex-col gap-3 p-4">
          {trip.followToken ? (
            <>
              <div className="flex items-center gap-2.5">
                <Link2 className="size-5 shrink-0 text-accent" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{link}</span>
                <Badge tone="ok">On</Badge>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" className="h-10 text-sm" onClick={() => void share()}>
                  <Share2 className="size-4" /> Share
                </Button>
                <Button variant="secondary" className="h-10 text-sm" onClick={() => void copy()}>
                  {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy"}
                </Button>
                <Button
                  variant="secondary"
                  className="h-10 text-sm"
                  onClick={() => void updateDoc(ref, { followToken: newToken(), followOpens: 0 })}
                >
                  New link
                </Button>
                <Button
                  variant="plain"
                  className="h-10 text-sm"
                  onClick={() => void updateDoc(ref, { followToken: null })}
                >
                  Turn off
                </Button>
              </div>
              <p className="text-xs text-muted">
                Anyone with the link can follow; no account needed. A new link or turning it off stops old links
                working. Opened {trip.followOpens} time
                {trip.followOpens === 1 ? "" : "s"}.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm">Let family follow along with a link, without an account.</p>
              <Button
                variant="secondary"
                onClick={() => void updateDoc(ref, { followToken: newToken(), followOpens: 0 })}
              >
                <Link2 className="size-4" /> Create follow link
              </Button>
            </>
          )}
          <ul className="flex flex-col gap-1.5 text-[13px]">
            <li className="flex gap-2">
              <Eye className="size-3.5 shrink-0 translate-y-0.5 text-accent" /> Flights, trains, times and the cities
              you're staying in
            </li>
            <li className="flex gap-2 text-muted">
              <Lock className="size-3.5 shrink-0 translate-y-0.5" /> Never documents, tickets, booking refs, where you stay
              or passport details
            </li>
          </ul>
        </Card>
      </section>

      {trip.createdBy === user.uid && (
        <Button
          variant="danger"
          onClick={async () => {
            if (!confirm(`Delete the whole ${trip.title} trip for everyone?`)) return;
            await deleteTripDeep(trip.id);
            navigate(BASE, { replace: true });
          }}
        >
          Delete trip
        </Button>
      )}
    </div>
  );
}
