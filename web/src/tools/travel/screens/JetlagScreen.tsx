import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Bell, Glasses, Home, Moon, Plane, Sun, SunMoon, WifiOff } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { EmptyState } from "@/ui";
import { clock, dayLabel, displayOffset } from "@toolbox/shared";
import { BASE, firstName } from "../model";
import { useTripCtx } from "../tripContext";
import {
  at,
  diffText,
  eventTitle,
  nowStatus,
  planDays,
  stayLength,
  staySummary,
  tripMoves,
  tripPlan,
} from "../jetlagView";
import { DayBar, EventLine, Legend } from "../components/Jetlag";
import { Avatar } from "../components/Avatar";
import { Badge } from "../components/Chips";
import { primaryLink } from "../components/links";

/**
 * A traveller's sleep and light plan for the whole trip, stop by stop: it tracks the body clock from
 * home through each place, adjusting to stops of 3 days or more and carrying on through shorter ones.
 * Everything is computed on the phone, so it works offline.
 */
export function JetlagScreen() {
  const user = useUser();
  const { trip, items, jetlag, travellers, order } = useTripCtx();
  const [params, setParams] = useSearchParams();
  const [now] = useState(() => Date.now());
  const base = `${BASE}/trip/${trip.id}/jetlag`;
  const moves = tripMoves(items);
  const people = travellers.length ? travellers : [{ uid: user.uid, name: user.displayName ?? "Me" }];
  const uid = params.get("u") ?? (people.some((p) => p.uid === user.uid) ? user.uid : people[0]!.uid);
  const person = people.find((p) => p.uid === uid);
  const settings = jetlag[uid];
  const who = uid === user.uid ? "you" : firstName(person?.name ?? "");
  const qs = `?u=${uid}`;
  const preview = tripPlan(moves, null);

  if (!preview)
    return (
      <EmptyState icon={SunMoon} title="No big time change on this trip">
        Plans appear when a trip's flights change the clock by 3 hours or more. Flights need their times from the lookup
        (add by flight number) so their time zones are known.
      </EmptyState>
    );

  const plan = settings ? tripPlan(moves, settings) : null;
  const status = nowStatus(plan, now);
  const days = plan ? planDays(plan) : [];

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-2">
        {people.length > 1 ? (
          <div role="radiogroup" aria-label="Whose plan" className="flex flex-wrap gap-2">
            {people.map((p) => (
              <button
                key={p.uid}
                type="button"
                role="radio"
                aria-checked={p.uid === uid}
                onClick={() => setParams({ u: p.uid }, { replace: true })}
                className={`flex h-10 items-center gap-2 rounded-full border pr-4 pl-1.5 text-sm font-semibold ${p.uid === uid ? "border-white/30 bg-accent/30" : "border-white/12 bg-white/5 text-ink/80"}`}
              >
                <Avatar uid={p.uid} name={p.name} order={order} size={26} />
                {p.uid === user.uid ? "Me" : firstName(p.name)}
              </button>
            ))}
          </div>
        ) : (
          <span />
        )}
        {settings && (
          <Link
            to={`${base}/alerts${qs}`}
            aria-label="Alerts"
            className="glass-thin flex size-11 shrink-0 items-center justify-center rounded-full"
          >
            <Bell className="size-5" />
          </Link>
        )}
      </div>

      {/* The route at a glance: every stop, how long, and what the plan does there. */}
      <ol className="glass flex flex-col rounded-[24px] px-4 py-2 [&>li+li]:border-t [&>li+li]:border-hairline">
        {preview.stays.map((s, i) => (
          <li key={i} className="flex items-center gap-3 py-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/8">
              {i === 0 ? (
                <Home className="size-4" aria-hidden="true" />
              ) : (
                <Plane className="size-4 text-accent" aria-hidden="true" />
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[15px] font-semibold">{s.city}</span>
              <span className="text-xs text-muted">
                {i === 0 ? "Start" : [diffText(s.diffMin), stayLength(s)].filter(Boolean).join(" · ")}
              </span>
            </span>
            {s.mode === "hold" ? (
              <Badge tone="muted">Short stay</Badge>
            ) : i > 0 && Math.abs(s.diffMin) >= 60 ? (
              <Badge tone="accent">Adjust</Badge>
            ) : null}
          </li>
        ))}
      </ol>

      {!settings || !plan ? (
        <section className="glass-thick flex flex-col gap-3 rounded-[26px] p-4">
          <p className="flex items-center gap-2.5 text-lg font-bold">
            <SunMoon className="size-6 text-accent" aria-hidden="true" /> Sleep and light plan
          </p>
          <p className="text-sm text-muted">
            A day-by-day plan for the whole trip: when to sleep and when to get or avoid bright light, so{" "}
            {who === "you" ? "you adjust" : `${who} adjusts`} to each stop of 3 days or more as fast as possible, and
            {who === "you" ? " don't" : " doesn't"} bother adjusting to shorter ones. It needs{" "}
            {who === "you" ? "your" : `${who}'s`} usual bed and wake times.
          </p>
          <Link to={`${base}/setup${qs}`} className={primaryLink}>
            Make {who === "you" ? "my" : `${who}'s`} plan
          </Link>
        </section>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-[13px] text-muted">
              Usually {settings.bed}–{settings.wake}
            </span>
            <Link to={`${base}/setup${qs}`} className="flex min-h-11 items-center text-sm font-semibold underline">
              Edit
            </Link>
          </div>

          {status && (
            <section className="glass-thick flex flex-col gap-1 rounded-[26px] border-amber/45 p-4" aria-live="polite">
              <p className="text-xs font-bold tracking-wide text-amber uppercase">
                {status.current ? "Now" : "Next"} · {dayLabel(now, displayOffset(plan, now))},{" "}
                {clock(now, displayOffset(plan, now))}
              </p>
              <p className="flex items-center gap-2.5 text-xl font-bold">
                {status.event.kind === "sleep" ? (
                  <Moon className="size-6" style={{ color: "#818CF8" }} aria-hidden="true" />
                ) : status.event.kind === "light" ? (
                  <Sun className="size-6 text-amber" aria-hidden="true" />
                ) : (
                  <Glasses className="size-6" aria-hidden="true" />
                )}
                {eventTitle[status.event.kind]}
              </p>
              <p className="text-sm text-muted">
                {status.current
                  ? `Until ${at(plan, status.event.end)}.`
                  : `From ${at(plan, status.event.start)} to ${at(plan, status.event.end)}.`}
                {status.event.onPlane ? ` On ${status.event.onPlane}.` : ""}
              </p>
            </section>
          )}

          <Legend />

          {plan.stays.map((stay, i) => {
            const mine = days.filter((d) => d.stay === i);
            const summary = staySummary(plan, i);
            if (!mine.length && !summary) return null;
            return (
              <section key={i} className="flex flex-col gap-2">
                <div className="flex flex-col gap-1 px-1 pt-1">
                  <h2 className="flex items-center gap-2 text-[17px] font-bold">
                    {i === 0 ? `Before you go · ${stay.city}` : stay.city}
                    {i > 0 && <span className="text-[13px] font-semibold text-muted">{diffText(stay.diffMin)}</span>}
                  </h2>
                  {summary && <p className="text-[13px] text-muted">{summary}</p>}
                </div>
                {mine.map((day) => (
                  <div
                    key={day.key}
                    className={`${day.key.endsWith(new Date(now + day.offset * 60_000).toISOString().slice(0, 10)) ? "glass-thick" : "glass"} rounded-[24px] px-4 pt-3.5 pb-4`}
                  >
                    <h3 className="flex items-center gap-2 text-[15px] font-bold">
                      <span className="flex-1">{day.label}</span>
                      {day.adjusted && <Badge tone="ok">Adjusted</Badge>}
                    </h3>
                    <p className="text-xs text-muted">{day.place}</p>
                    <DayBar plan={plan} day={day} now={now} />
                    <ul className="mt-2.5 flex flex-col gap-2">
                      {day.events.map((e, k) => (
                        <EventLine key={k} plan={plan} e={e} />
                      ))}
                    </ul>
                  </div>
                ))}
              </section>
            );
          })}

          <div className="glass-thin flex items-center gap-2.5 rounded-[18px] px-3.5 py-3">
            <WifiOff className="size-[18px] shrink-0 text-emerald" aria-hidden="true" />
            <span className="text-[13px] text-muted">
              Saved on this phone; the plan opens in flight mode. For alerts without signal,{" "}
              <Link to={`${base}/alerts${qs}`} className="text-ink underline">
                add them to your calendar
              </Link>
              .
            </span>
          </div>
          <p className="px-1 text-xs text-muted">
            Based on light-timing research (Eastman &amp; Burgess, 2009) and advice to keep your current time for stays
            under 3 days (Waterhouse et al., 2007). General guidance, not medical advice.
          </p>
        </>
      )}
    </div>
  );
}
