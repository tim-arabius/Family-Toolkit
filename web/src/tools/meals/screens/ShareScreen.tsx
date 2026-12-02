import { useState } from "react";
import { X } from "lucide-react";
import type { MealWeek } from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { Button, SectionLabel } from "@/ui";
import { Avatar } from "@/components/Avatar";
import { Field, inputCls } from "@/components/Chips";
import { lookupPerson, useDirectory } from "@/lib/directory";
import { firstName } from "@/lib/people";
import { addWeekMember, removeWeekMember } from "../data";
import { useMeals, WeekGate } from "../context";

/** M8 · Who sees and can change this week's plan. */
export function ShareScreen() {
  return <WeekGate>{(w) => <Share week={w} />}</WeekGate>;
}

function Share({ week }: { week: WithId<MealWeek> }) {
  const { me } = useMeals();
  const directory = useDirectory();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const order = [
    week.createdBy,
    ...week.memberUids.filter((u) => u !== week.createdBy),
  ];
  const on = new Set(week.memberUids);
  const suggestions = directory.filter((d) => !on.has(d.uid));
  const isCreator = week.createdBy === me.uid;

  const addByEmail = async () => {
    const e = email.trim().toLowerCase();
    if (!e) return;
    setError(null);
    const found = await lookupPerson(e);
    if (!found)
      setError(
        "Nobody with that email has signed in to Toolbox yet. They need access and to sign in once.",
      );
    else if (on.has(found.uid)) setError("They're already on this week.");
    else {
      await addWeekMember(week.id, {
        uid: found.uid,
        name: found.name,
        email: e,
      });
      setEmail("");
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      <h1 className="text-[26px] leading-tight font-bold">Share this week</h1>
      <ul className="glass rounded-[22px] px-3.5 py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
        {order.map((uid) => {
          const p = week.members[uid];
          const name = p?.name || p?.email || "Someone";
          return (
            <li key={uid} className="flex items-center gap-3 py-2.5">
              <Avatar uid={uid} name={name} order={order} size={36} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[15px] font-semibold">
                  {name}
                  {uid === me.uid ? " (you)" : ""}
                </span>
                <span className="text-xs text-muted">
                  {uid === week.createdBy
                    ? "Planned this week"
                    : "Can see and change the plan"}
                </span>
              </span>
              {uid !== week.createdBy && (isCreator || uid === me.uid) && (
                <button
                  type="button"
                  aria-label={
                    uid === me.uid ? "Leave this week" : `Remove ${name}`
                  }
                  onClick={() => void removeWeekMember(week.id, uid)}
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
              onClick={() =>
                void addWeekMember(week.id, {
                  uid: p.uid,
                  name: p.name,
                  email: p.email,
                })
              }
              className="flex h-11 items-center gap-2 rounded-full border border-white/12 bg-white/5 pr-4 pl-1.5 text-sm font-semibold"
            >
              <Avatar uid={p.uid} name={p.name || p.email} size={28} /> Add{" "}
              {firstName(p.name || p.email)}
            </button>
          ))}
        </div>
      )}
      <SectionLabel>Add anyone on Toolbox by email</SectionLabel>
      <div className="flex items-center gap-2">
        <Field label="Email" className="flex-1">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@gmail.com"
            autoComplete="off"
            className={inputCls}
          />
        </Field>
        <Button
          className="h-12"
          disabled={!email.trim()}
          onClick={() => void addByEmail()}
        >
          Add
        </Button>
      </div>
      {error && (
        <p role="alert" className="px-1 text-sm text-danger-ink">
          {error}
        </p>
      )}
      <p className="px-1 text-xs text-muted">
        Only the people here see this week's plan. Shopping lists it adds to
        keep their own sharing: shoppers see the ingredients, not the plan.
      </p>
    </div>
  );
}
