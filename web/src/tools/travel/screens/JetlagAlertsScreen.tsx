import { useState } from "react";
import { useSearchParams } from "react-router";
import { CalendarCheck, Coffee, Glasses, Loader2, Moon, Plane, Sun, SunMoon, WifiOff } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { Button, EmptyState, SectionLabel } from "@/ui";
import { buildIcs, clock, displayOffset, type JetlagAlertKind } from "@toolbox/shared";
import { markCalendarAdded, saveJetlag } from "../data";
import { firstName } from "../model";
import { useTripCtx } from "../tripContext";
import { futureAlerts, tripMoves, tripPlan } from "../jetlagView";
import { SwitchRow } from "../components/Switch";

const kinds: { kind: JetlagAlertKind; label: string; sub: string; icon: React.ReactNode }[] = [
  {
    kind: "sleep",
    label: "Time to sleep",
    sub: "30 min before, and at bedtime",
    icon: <Moon className="size-[17px]" style={{ color: "#818CF8" }} />,
  },
  {
    kind: "wake",
    label: "Time to wake up",
    sub: "The plan's wake time",
    icon: <Sun className="size-[17px] text-amber" />,
  },
  {
    kind: "light",
    label: "Get bright light",
    sub: "When each light window starts",
    icon: <Sun className="size-[17px] text-amber" />,
  },
  {
    kind: "dark",
    label: "Avoid bright light",
    sub: "When to dim lights or wear sunglasses",
    icon: <Glasses className="size-[17px]" />,
  },
  { kind: "caffeine", label: "Last coffee", sub: "When to stop caffeine", icon: <Coffee className="size-[17px]" /> },
  {
    kind: "plane",
    label: "On the plane",
    sub: "Sleep, stay awake, shade up or down",
    icon: <Plane className="size-[17px] text-accent" />,
  },
];

/** Which alerts to send, and a calendar file so they ring with no signal on the plane. */
export function JetlagAlertsScreen() {
  const user = useUser();
  const [params] = useSearchParams();
  const { trip, items, jetlag, people } = useTripCtx();
  const uid = params.get("u") ?? user.uid;
  const s = jetlag[uid];
  const [now] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (!s)
    return (
      <EmptyState icon={SunMoon} title="No plan yet">
        Make a jet lag plan first.
      </EmptyState>
    );
  const isMe = uid === user.uid;
  const name = firstName(people.find((p) => p.uid === uid)?.name ?? s.name);
  const plan = tripPlan(tripMoves(items), s);
  const alerts = futureAlerts(plan, s, now);
  const off = (t: number) => (plan ? displayOffset(plan, t) : 0);

  const addToCalendar = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const ics = buildIcs(alerts, `Jet lag: ${trip.title}${isMe ? "" : ` (${name})`}`);
      const file = new File([ics], `jet-lag-${trip.title.replace(/[^\w-]+/g, "-").toLowerCase()}.ics`, {
        type: "text/calendar",
      });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "Jet lag alerts" });
      } else {
        const url = URL.createObjectURL(file);
        const a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
      await markCalendarAdded(trip.id, uid);
      setMsg("Choose your calendar app to import them. Check one shows up there before you fly.");
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError")) setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="px-1 text-sm text-muted">
        {isMe ? "Your" : `${name}'s`} plan for {trip.title}. Alerts follow the plan in whatever time zone you're in,
        including in the air.
      </p>
      <section className="glass flex flex-col rounded-[24px] px-3.5 py-1.5 [&>button+button]:border-t [&>button+button]:border-hairline">
        {kinds.map((k) => (
          <SwitchRow
            key={k.kind}
            label={k.label}
            sub={k.sub}
            icon={k.icon}
            checked={s.alerts[k.kind]}
            onChange={(v) => void saveJetlag(trip.id, uid, { alerts: { ...s.alerts, [k.kind]: v } })}
          />
        ))}
      </section>
      {!isMe && (
        <p className="px-1 text-xs text-muted">
          Notifications go to {name}'s phone once {name} opens this trip.
        </p>
      )}

      <section className="glass-thick flex flex-col gap-2.5 rounded-[24px] border-emerald/40 p-4">
        <p className="flex items-center gap-2.5 text-base font-bold">
          <WifiOff className="size-5 text-emerald" aria-hidden="true" /> Works without data
        </p>
        <p className="text-[13px] text-ink/80">
          Alerts come through Toolbox while you have signal. On a plane there's none, so before you fly, add the plan to
          your phone's calendar: the calendar rings each alert by itself.
        </p>
        <Button onClick={() => void addToCalendar()} disabled={busy || alerts.length === 0}>
          {busy ? <Loader2 className="size-5 animate-spin" /> : <CalendarCheck className="size-5" />}
          {alerts.length ? `Add ${alerts.length} alerts to calendar` : "No upcoming alerts"}
        </Button>
        {msg && (
          <p role="status" className="text-[13px] text-ink/80">
            {msg}
          </p>
        )}
        <p className="text-xs text-muted">
          {s.calendarAddedAt
            ? `Last added ${new Date(s.calendarAddedAt).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. Add again if the plan or flights change (delete the old ones first).`
            : "Re-add if the plan or your flights change."}
        </p>
      </section>

      {alerts.length > 0 && (
        <section className="flex flex-col gap-2">
          <SectionLabel>Coming up</SectionLabel>
          {alerts.slice(0, 3).map((a) => (
            <div key={a.key} className="flex gap-2.5 rounded-[20px] border border-white/12 bg-ground/90 px-3.5 py-3">
              <span className="flex flex-1 flex-col gap-0.5">
                <span className="flex text-[11px] text-muted">
                  <span className="flex-1">Toolbox · Jet lag</span>
                  {clock(a.at, off(a.at))}
                </span>
                <span className="text-sm font-bold">{a.title}</span>
                <span className="text-[13px] text-ink/80">{a.body}</span>
              </span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
