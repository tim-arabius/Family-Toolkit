import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { ArrowRight, Loader2, SunMoon } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { Button, SectionLabel } from "@/ui";
import { jetlagSettingsSchema, type JetlagSettings } from "@toolbox/shared";
import { deleteJetlag, saveJetlag } from "../data";
import { BASE, firstName } from "../model";
import { useTripCtx } from "../tripContext";
import { diffText, stayLength, tripMoves, tripPlan } from "../jetlagView";
import { ChoiceChips, Field, inputCls } from "../components/Chips";
import { PeoplePicker } from "../components/PeoplePicker";
import { SwitchRow } from "../components/Switch";

const utc = (m: number) => `UTC${m >= 0 ? "+" : "−"}${Math.abs(m) / 60}`;

/** Set up a traveller's jet lag plan: their usual sleep, when to start, and extras. */
export function JetlagSetupScreen() {
  const user = useUser();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { trip, items, jetlag, travellers, order } = useTripCtx();
  const people = travellers.length ? travellers : [{ uid: user.uid, name: user.displayName ?? "Me" }];
  const [uid, setUid] = useState(params.get("u") ?? user.uid);
  const existing = jetlag[uid];
  const preview = tripPlan(tripMoves(items), null);
  const base = `${BASE}/trip/${trip.id}/jetlag`;
  const name = people.find((p) => p.uid === uid)?.name ?? "";
  const isMe = uid === user.uid;

  // Form state per person; switching person loads their saved values.
  const initial = (u: string): JetlagSettings => jetlag[u] ?? jetlagSettingsSchema.parse({ updatedAt: 0 });
  const [form, setForm] = useState<JetlagSettings>(initial(uid));
  const [saving, setSaving] = useState(false);
  const pick = (u: string) => {
    setUid(u);
    setForm(initial(u));
  };
  const set = (p: Partial<JetlagSettings>) => setForm((f) => ({ ...f, ...p }));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    await saveJetlag(trip.id, uid, {
      name,
      bed: form.bed,
      wake: form.wake,
      preDays: form.preDays,
      caffeine: form.caffeine,
      melatonin: form.melatonin,
      alerts: form.alerts,
      ...(existing ? {} : { syncedSig: "", calendarAddedAt: null }),
    });
    navigate(`${base}?u=${uid}`, { replace: true });
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-[18px]">
      {preview && (
        <section className="glass-thick flex flex-col gap-2.5 rounded-[26px] p-4">
          <p className="flex items-center gap-2.5 text-lg font-bold">
            <SunMoon className="size-6 text-accent" aria-hidden="true" /> {trip.title}: {preview.stays.length - 1}{" "}
            {preview.stays.length === 2 ? "stop" : "stops"}
          </p>
          <ol className="flex flex-col gap-1.5 text-sm">
            {preview.stays.map((s, i) => (
              <li key={i} className="flex items-center gap-2">
                {i > 0 && <ArrowRight className="size-4 shrink-0 text-muted" aria-hidden="true" />}
                <span className="font-semibold">{s.city}</span>
                <span className="text-xs text-muted">
                  {utc(s.offset)}
                  {i > 0 && ` · ${diffText(s.diffMin)}`}
                  {stayLength(s) && ` · ${stayLength(s)}`}
                  {s.mode === "hold" && " · short stay, no adjusting"}
                </span>
              </li>
            ))}
          </ol>
          <p className="text-[13px] text-muted">
            Found from the flights. The plan adjusts you to each stop of 3 days or more and carries your body clock
            through shorter ones.
          </p>
        </section>
      )}

      {people.length > 1 && (
        <section className="flex flex-col gap-2">
          <SectionLabel>Plan for</SectionLabel>
          <PeoplePicker
            label="Plan for"
            people={people}
            value={[uid]}
            onChange={(v) => v[0] && pick(v[0])}
            order={order}
            single
          />
          <p className="px-1 text-xs text-muted">Each traveller has their own plan from their own sleep times.</p>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <SectionLabel>{isMe ? "Your" : `${firstName(name)}'s`} usual sleep at home</SectionLabel>
        <div className="flex gap-2.5">
          <Field label="Bedtime" className="flex-1">
            <input
              type="time"
              required
              value={form.bed}
              onChange={(e) => set({ bed: e.target.value })}
              className={`${inputCls} text-xl font-bold [color-scheme:dark]`}
            />
          </Field>
          <Field label="Wake up" className="flex-1">
            <input
              type="time"
              required
              value={form.wake}
              onChange={(e) => set({ wake: e.target.value })}
              className={`${inputCls} text-xl font-bold [color-scheme:dark]`}
            />
          </Field>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <SectionLabel>Start adjusting</SectionLabel>
        <ChoiceChips
          label="Start adjusting"
          value={String(form.preDays)}
          onChange={(v) => set({ preDays: Number(v) })}
          options={[
            { value: "2", label: "2 days before" },
            { value: "3", label: "3 days before" },
            { value: "1", label: "1 day before" },
            { value: "0", label: "On travel day" },
          ]}
        />
        <p className="px-1 text-xs text-muted">
          Shifting a little before you go means fewer bad days after you land. Sleep never moves more than 1 h a night
          beforehand, and the plan works around your flight times.
        </p>
      </section>

      <section className="glass flex flex-col rounded-[24px] px-3.5 py-1.5 [&>button+button]:border-t [&>button+button]:border-hairline">
        <SwitchRow
          label="Caffeine timing"
          sub="When to have your last coffee each day"
          checked={form.caffeine}
          onChange={(v) => set({ caffeine: v })}
        />
        <SwitchRow
          label="Melatonin timing"
          sub="Optional. Leave off unless you already use it; ask your doctor first"
          checked={form.melatonin}
          onChange={(v) => set({ melatonin: v })}
        />
      </section>

      <Button type="submit" className="h-14 text-[17px] font-bold" disabled={saving || !form.bed || !form.wake}>
        {saving ? (
          <Loader2 className="size-5 animate-spin" />
        ) : existing ? (
          "Save"
        ) : isMe ? (
          "Make my plan"
        ) : (
          `Make ${firstName(name)}'s plan`
        )}
      </Button>
      {existing && (
        <Button
          variant="danger"
          onClick={async () => {
            if (!confirm("Turn this plan off? Its alerts stop too.")) return;
            await deleteJetlag(trip.id, uid, isMe);
            navigate(`${base}?u=${uid}`, { replace: true });
          }}
        >
          Turn plan off
        </Button>
      )}
      <p className="px-1 text-xs text-muted">
        General guidance from published light and sleep research, not medical advice.
      </p>
    </form>
  );
}
