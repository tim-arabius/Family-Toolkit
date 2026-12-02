import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { addDoc } from "firebase/firestore";
import { useUser } from "@/auth/AuthProvider";
import { Button, Card, Checkbox, SectionLabel } from "@/ui";
import type { Trip } from "@toolbox/shared";
import { tripsCol, useDirectory } from "../data";
import { BASE } from "../model";
import { Field, inputCls } from "../components/Chips";
import { PeoplePicker } from "../components/PeoplePicker";

/** Create a trip: name, who's travelling, and whether you're going or just planning. */
export function NewTripScreen() {
  const user = useUser();
  const navigate = useNavigate();
  const directory = useDirectory();
  const others = directory.filter((p) => p.uid !== user.uid).map((p) => ({ uid: p.uid, name: p.name || p.email }));
  const [title, setTitle] = useState("");
  const [goingMyself, setGoingMyself] = useState(true);
  const [withUids, setWithUids] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    const members: Trip["members"] = {
      [user.uid]: { name: user.displayName ?? "", email: user.email ?? "", role: "organizer", travelling: goingMyself },
    };
    for (const uid of withUids) {
      const p = directory.find((d) => d.uid === uid);
      members[uid] = { name: p?.name ?? "", email: p?.email ?? "", role: "traveller", travelling: true };
    }
    const trip: Trip = {
      title: title.trim(),
      createdBy: user.uid,
      createdAt: Date.now(),
      members,
      memberUids: Object.keys(members),
      followToken: null,
      followOpens: 0,
    };
    const ref = await addDoc(tripsCol(), trip);
    navigate(`${BASE}/trip/${ref.id}`, { replace: true });
  };

  return (
    <form onSubmit={create} className="flex flex-col gap-4">
      <Field label="Trip name">
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Ghana, London with Alex"
          maxLength={80}
          className={`${inputCls} text-xl`}
        />
      </Field>

      <Card className="flex items-center justify-between gap-3 py-1.5 pr-2 pl-4">
        {/* The text toggles too, so the whole row is one tap target. */}
        <span
          className="flex flex-1 cursor-pointer flex-col py-1"
          onClick={() => setGoingMyself(!goingMyself)}
          aria-hidden
        >
          <span className="text-[15px] font-semibold">I'm travelling</span>
          <span className="text-[13px] text-muted">Off = you're planning it for someone else</span>
        </span>
        <Checkbox label="I'm travelling" checked={goingMyself} onChange={() => setGoingMyself(!goingMyself)} />
      </Card>

      <section className="flex flex-col gap-2.5">
        <SectionLabel>{goingMyself ? "Travelling with" : "Who's travelling"}</SectionLabel>
        {others.length ? (
          <PeoplePicker label="Travellers" people={others} value={withUids} onChange={setWithUids} />
        ) : (
          <p className="px-1 text-sm text-muted">
            Others appear here once they've signed in to Toolbox. You can add them later from People.
          </p>
        )}
        <p className="px-1 text-xs text-muted">
          Travellers see the whole trip and every document, and add their own tickets. You can add planners or a follow
          link later.
        </p>
      </section>

      <Button
        type="submit"
        className="h-14 text-[17px] font-bold"
        disabled={!title.trim() || saving || (!goingMyself && !withUids.length)}
      >
        Create trip
      </Button>
    </form>
  );
}
