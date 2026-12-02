import { useState } from "react";
import { Link } from "react-router";
import { BellRing, ChevronRight, Luggage, Plus } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { EmptyState, SectionLabel } from "@/ui";
import { primaryLink } from "../components/links";
import { useTrips, useWallet } from "../data";
import { BASE, firstName } from "../model";
import { TravelNav } from "../components/TravelNav";
import { AvatarStack } from "../components/Avatar";
import { Badge } from "../components/Chips";
import { expiryTone } from "../components/Expiry";
import { useTripSummaries } from "../summaries";

/** Trips home: upcoming trips, trips you plan for others, past trips, and wallet alerts. */
export function TripsScreen() {
  const user = useUser();
  const trips = useTrips(user.uid);
  const wallet = useWallet(user.uid);
  const summaries = useTripSummaries(trips.data);

  const urgent = wallet.data
    .map((w) => ({ w, e: expiryTone(w.expiresOn) }))
    .filter(({ e }) => e.days !== null && e.days <= 60)
    .sort((a, b) => (a.e.days ?? 0) - (b.e.days ?? 0));

  const [now] = useState(() => Date.now());
  const rows = trips.data
    .map((t) => ({ t, s: summaries[t.id] }))
    .sort((a, b) => (a.s?.start ?? Infinity) - (b.s?.start ?? Infinity));
  const mine = rows.filter(({ t }) => t.members[user.uid]?.travelling);
  const upcoming = mine.filter(({ s }) => !s || s.end >= now - 86_400_000);
  const past = mine.filter(({ s }) => s && s.end < now - 86_400_000).reverse();
  const planning = rows.filter(({ t }) => !t.members[user.uid]?.travelling);

  const card = ({ t, s }: (typeof rows)[number], big = false) => {
    const travellers = Object.entries(t.members)
      .filter(([, m]) => m.travelling)
      .map(([uid, m]) => ({ uid, name: m.name }));
    const days = s?.start ? Math.ceil((s.start - now) / 86_400_000) : null;
    return (
      <Link
        key={t.id}
        to={`${BASE}/trip/${t.id}`}
        className={`${big ? "glass-thick rounded-[28px] p-[18px]" : "glass rounded-card p-4"} flex flex-col gap-3`}
      >
        <div className="flex items-start justify-between gap-3">
          <span className="flex min-w-0 flex-col gap-1">
            <span className={`${big ? "text-2xl" : "text-[17px]"} truncate font-bold tracking-tight`}>{t.title}</span>
            <span className="text-sm text-muted">{s?.dates ?? "No plans yet"}</span>
          </span>
          {days !== null && days > 0 && <Badge>{days === 1 ? "tomorrow" : `in ${days} days`}</Badge>}
          {days !== null && days <= 0 && s && s.end >= now && <Badge tone="ok">now</Badge>}
        </div>
        {s?.route && <span className="text-[15px] font-bold tracking-wide">{s.route}</span>}
        {big && s?.next && (
          <span className="glass-thin flex flex-col rounded-[18px] px-3.5 py-2.5">
            <span className="text-sm font-bold">Next: {s.next.title}</span>
            <span className="text-xs text-muted">{s.next.when}</span>
          </span>
        )}
        <span className="flex items-center gap-2.5">
          <AvatarStack people={travellers} order={[t.createdBy, ...t.memberUids]} size={28} />
          <span className="text-[13px] text-muted">
            {travellers.map((p) => (p.uid === user.uid ? "You" : firstName(p.name))).join(" & ") || "No travellers"}
            {s?.counts ? ` · ${s.counts}` : ""}
          </span>
        </span>
      </Link>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <TravelNav />
      {urgent.slice(0, 2).map(({ w, e }) => (
        <Link
          key={w.id}
          to={`${BASE}/wallet/${w.id}`}
          className="flex items-center gap-2.5 rounded-[18px] border border-amber/35 bg-amber/12 px-3.5 py-3"
        >
          <BellRing className="size-[18px] shrink-0 text-amber" aria-hidden="true" />
          <span className="flex-1 text-sm">
            {w.holderUid === user.uid ? "Your" : `${firstName(w.holderName)}'s`} {w.name}: {e.text.toLowerCase()}
          </span>
          <ChevronRight className="size-4 text-muted" />
        </Link>
      ))}

      {!trips.loading && trips.data.length === 0 ? (
        <EmptyState icon={Luggage} title="No trips yet">
          Create a trip, then add flights, trains, lodging and documents to it.
        </EmptyState>
      ) : (
        <>
          {upcoming.length > 0 && (
            <section className="flex flex-col gap-2.5">
              <SectionLabel>Upcoming</SectionLabel>
              {upcoming.map((r, i) => card(r, i === 0))}
            </section>
          )}
          {planning.length > 0 && (
            <section className="flex flex-col gap-2.5">
              <SectionLabel>Planning for others</SectionLabel>
              {planning.map((r) => card(r))}
            </section>
          )}
          {past.length > 0 && (
            <section className="flex flex-col gap-2.5">
              <SectionLabel>Past trips</SectionLabel>
              {past.map((r) => card(r))}
            </section>
          )}
        </>
      )}

      <Link to={`${BASE}/new`} className={primaryLink}>
        <Plus className="size-5" /> New trip
      </Link>
    </div>
  );
}
