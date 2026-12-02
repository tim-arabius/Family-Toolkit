/**
 * Flight mode (F1–F4): from 4 hours before a flight you're on, a bar above every screen opens a
 * drawer with the journey around it, one part at a time. Done marks are shared by everyone on
 * the trip; nothing moves on by itself, so a delay never skips you ahead. See shared/src/flightmode.ts.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { doc, onSnapshot, query, updateDoc, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import {
  BedDouble,
  CalendarClock,
  Check,
  ChevronUp,
  FileText,
  Lock,
  Navigation,
  Plane,
  QrCode,
  RefreshCw,
  TrainFront,
  X,
} from "lucide-react";
import {
  activeJourney,
  minutesLate,
  statusLabels,
  tripJourneys,
  type FlightJourney,
  type JourneyPart,
  type Trip,
  type TripDoc,
  type TripItem,
} from "@toolbox/shared";
import { db, functions } from "@/firebase";
import type { WithId } from "@/lib/firestore";
import { AccentScope } from "@/ui";
import { docsCol, itemsCol, tripsCol } from "./data";
import { localParts } from "./model";

type Item = WithId<TripItem>;
const BASE = "/tools/travel";

// ---- Data -------------------------------------------------------------------------------------

/** My trips and their items, live; and the journey that's on now (rechecked every minute). */
function useActiveJourney(uid: string) {
  const [trips, setTrips] = useState<WithId<Trip>[]>([]);
  const [items, setItems] = useState<Record<string, Item[]>>({});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(
    () =>
      onSnapshot(
        query(tripsCol(), where("memberUids", "array-contains", uid)),
        (s) => setTrips(s.docs.flatMap((d) => (d.data() ? [{ ...d.data()!, id: d.id }] : []))),
        () => setTrips([]),
      ),
    [uid],
  );
  const ids = trips.map((t) => t.id).join(",");
  useEffect(() => {
    const unsubs = ids
      .split(",")
      .filter(Boolean)
      .map((id) =>
        onSnapshot(
          itemsCol(id),
          (s) =>
            setItems((m) => ({ ...m, [id]: s.docs.flatMap((d) => (d.data() ? [{ ...d.data()!, id: d.id }] : [])) })),
          () => undefined,
        ),
      );
    return () => unsubs.forEach((u) => u());
  }, [ids]);
  const journey = useMemo(
    () => activeJourney(trips.flatMap((t) => tripJourneys(t.id, items[t.id] ?? [], uid)), now),
    [trips, items, uid, now],
  );
  const trip = trips.find((t) => t.id === journey?.tripId) ?? null;
  return { journey, trip, items: journey ? (items[journey.tripId] ?? []) : [] };
}

function useDocs(tripId: string | null) {
  const [docs, setDocs] = useState<WithId<TripDoc>[]>([]);
  useEffect(() => {
    if (!tripId) return;
    return onSnapshot(
      docsCol(tripId),
      (s) => setDocs(s.docs.flatMap((d) => (d.data() ? [{ ...d.data()!, id: d.id }] : []))),
      () => setDocs([]),
    );
  }, [tripId]);
  return tripId ? docs : [];
}

const flightLive = (tripId: string, itemId: string, refresh = false) =>
  httpsCallable<{ tripId: string; itemId: string; refresh: boolean }, { ok: boolean; message?: string }>(
    functions,
    "flightLive",
  )({ tripId, itemId, refresh }).then((r) => r.data);

const setDone = (tripId: string, p: JourneyPart, uid: string | null) =>
  updateDoc(doc(db, "trips", tripId, "items", p.itemId), {
    [`done.${p.edge}`]: uid ? { at: Date.now(), by: uid } : null,
  });

// ---- Presentation helpers ----------------------------------------------------------------------------

const icons = { flight: Plane, train: TrainFront, other: CalendarClock, checkin: BedDouble, checkout: BedDouble } as const;
const hm = (local: string) => localParts(local).time;
const flightNo = (i: Item) => `${i.carrierCode} ${i.number}`.trim();
const route = (i: Item) => [i.from?.code || i.from?.city, i.to?.code || i.to?.city].filter(Boolean).join(" → ");

function partTitle(p: JourneyPart, i: Item): string {
  if (p.kind === "flight") return [flightNo(i) || "Flight", route(i)].filter(Boolean).join(" · ");
  if (p.kind === "train") return [i.title || flightNo(i) || "Train", route(i)].filter(Boolean).join(" · ");
  if (p.kind === "checkin") return `Check in · ${i.title || "lodging"}`;
  if (p.kind === "checkout") return `Check out · ${i.title || "lodging"}`;
  return i.title || "Plan";
}

/** Google Maps directions to where this part happens. */
export function directionsUrl(p: Pick<JourneyPart, "kind">, i: Pick<TripItem, "title" | "from">): string | null {
  const f = i.from;
  const q =
    p.kind === "flight"
      ? f?.name || (f?.code ? `${f.code} airport` : "")
      : p.kind === "checkin" || p.kind === "checkout"
        ? [i.title, f?.name, f?.city].filter(Boolean).join(", ")
        : [f?.name || i.title, f?.city].filter(Boolean).join(", ");
  return q ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}` : null;
}

/** Documents for a part: its tickets (mine first) and documents, plus passports/visas for flights. */
function docsFor(p: JourneyPart, i: Item, docs: WithId<TripDoc>[], uid: string) {
  const linked = docs.filter((d) => d.itemIds.includes(i.id));
  const travel =
    p.kind === "flight"
      ? docs.filter(
          (d) => !d.itemIds.length && ["passport", "visa", "residency"].includes(d.type) && d.holderUids.includes(uid),
        )
      : [];
  return [...linked, ...travel].sort(
    (a, b) =>
      Number(b.holderUids.includes(uid)) - Number(a.holderUids.includes(uid)) ||
      Number(b.kind === "ticket") - Number(a.kind === "ticket"),
  );
}

// ---- F1 · The bar -----------------------------------------------------------------------------------

export function FlightModeBar({ uid, aboveTabBar }: { uid: string; aboveTabBar: boolean }) {
  const { journey, trip, items } = useActiveJourney(uid);
  const [params, setParams] = useSearchParams();
  const [opened, setOpened] = useState(false);
  // A flight notification opens the drawer (?flight=1).
  const open = opened || !!params.get("flight");
  const setOpen = (v: boolean) => {
    setOpened(v);
    if (!v && params.get("flight")) {
      const next = new URLSearchParams(params);
      next.delete("flight");
      setParams(next, { replace: true });
    }
  };
  // Other bottom bars (To-dos quick add) sit above the flight bar while it's showing.
  const showing = !!journey && !!trip;
  useEffect(() => {
    document.documentElement.style.setProperty("--flightbar", showing ? "76px" : "0px");
    return () => document.documentElement.style.setProperty("--flightbar", "0px");
  }, [showing]);
  if (!journey || !trip) return null;
  const part = journey.parts[journey.current]!;
  const item = items.find((i) => i.id === part.itemId)!;
  const nextFlight = journey.parts.slice(journey.current).find((p) => p.kind === "flight");
  const fl = items.find((i) => i.id === nextFlight?.itemId) ?? item;
  const live = fl.live;
  const late = minutesLate(live?.depScheduledUtc ?? fl.startUtc, live?.depRevisedUtc ?? null);
  const sub = [
    live?.depGate ? `Gate ${live.depGate}` : "",
    `departs ${hm(live?.depRevised || fl.start)}`,
    live && live.status !== "Unknown" ? (late >= 5 ? `${late} min late` : statusLabels[live.status] ?? live.status) : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <AccentScope accent="sky" className="contents">
      <button
        type="button"
        onClick={() => setOpen(true)}
        onTouchStart={(e) => ((e.currentTarget as HTMLElement).dataset.y = String(e.touches[0]?.clientY ?? 0))}
        onTouchEnd={(e) => {
          const y0 = Number((e.currentTarget as HTMLElement).dataset.y);
          if (y0 - (e.changedTouches[0]?.clientY ?? y0) > 30) setOpen(true);
        }}
        aria-label="Open flight mode"
        className={`fixed inset-x-3.5 z-30 mx-auto flex max-w-xl items-center gap-3 rounded-[24px] border border-accent/55 bg-ground/75 py-2.5 pr-3 pl-3.5 text-left shadow-[0_18px_40px_rgb(0_0_0/0.5),0_0_26px_color-mix(in_srgb,var(--color-accent)_25%,transparent)] backdrop-blur-2xl ${
          aboveTabBar ? "bottom-[calc(96px+env(safe-area-inset-bottom))]" : "bottom-[calc(14px+env(safe-area-inset-bottom))]"
        }`}
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-accent text-on-accent">
          <Plane className="size-[22px]" aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-base font-bold">{[flightNo(fl) || "Flight", route(fl)].filter(Boolean).join(" · ")}</span>
          <span className={`truncate text-[13px] ${late >= 5 ? "text-amber" : "text-muted"}`}>{sub}</span>
        </span>
        <span className="glass-thin flex size-11 items-center justify-center rounded-full" aria-hidden="true">
          <ChevronUp className="size-5" />
        </span>
      </button>
      {open && <Drawer uid={uid} trip={trip} journey={journey} items={items} onClose={() => setOpen(false)} />}
    </AccentScope>
  );
}

// ---- F2–F4 · The drawer ---------------------------------------------------------------------------------

function Drawer({
  uid,
  trip,
  journey,
  items,
  onClose,
}: {
  uid: string;
  trip: WithId<Trip>;
  journey: FlightJourney;
  items: Item[];
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const docs = useDocs(trip.id);
  const sheet = useRef<HTMLElement>(null);
  const startY = useRef<number | null>(null);
  const byId = new Map(items.map((i) => [i.id, i]));
  const who = (u: string) => (u === uid ? "you" : (trip.members[u]?.name ?? "someone").split(" ")[0]);
  const lastDone = journey.current - 1;
  const go = (to: string) => {
    onClose();
    navigate(to);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50">
      <button type="button" aria-label="Close flight mode" onClick={onClose} className="absolute inset-0 bg-ground/60" />
      <section
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-label="Flight mode"
        onTouchStart={(e) => {
          if ((sheet.current?.scrollTop ?? 0) <= 0) startY.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchEnd={(e) => {
          if (startY.current !== null && (e.changedTouches[0]?.clientY ?? 0) - startY.current > 90) onClose();
          startY.current = null;
        }}
        className="absolute inset-x-0 bottom-0 mx-auto flex max-h-[92dvh] max-w-2xl flex-col overflow-y-auto rounded-t-[30px] border border-white/16 bg-ground/90 pb-[calc(20px+env(safe-area-inset-bottom))] shadow-[0_-20px_50px_rgb(0_0_0/0.5)] backdrop-blur-2xl"
      >
        <span aria-hidden="true" className="mx-auto mt-2.5 h-[5px] w-11 shrink-0 rounded-full bg-white/35" />
        <header className="flex items-center gap-2.5 px-[18px] pt-2.5 pb-1.5">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-xs font-bold tracking-wide text-accent uppercase">Flight mode</span>
            <span className="truncate text-xl font-bold">{trip.title}</span>
          </span>
          <button type="button" onClick={() => go(`${BASE}/trip/${trip.id}`)} className="glass-thin h-11 rounded-full px-3.5 text-sm font-semibold">
            Open trip
          </button>
          <button type="button" aria-label="Close" onClick={onClose} className="glass-thin flex size-11 items-center justify-center rounded-full">
            <X className="size-5" />
          </button>
        </header>
        <ol className="flex flex-col gap-2.5 px-3.5 pt-2">
          {journey.parts.map((p, n) => {
            const i = byId.get(p.itemId);
            if (!i) return null;
            const Icon = icons[p.kind];
            if (n < journey.current) {
              const mark = p.edge === "end" ? i.done.end : i.done.start;
              return (
                <li key={p.key} className="flex items-center gap-3 rounded-[18px] border border-emerald/25 bg-emerald/8 py-1.5 pr-2 pl-3">
                  <span className="flex size-[30px] shrink-0 items-center justify-center rounded-full bg-emerald text-on-accent">
                    <Check className="size-4" strokeWidth={3} aria-label="Done" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col py-1.5">
                    <span className="truncate text-[15px] font-semibold text-muted line-through">{partTitle(p, i)}</span>
                    <span className="text-xs text-muted">
                      {p.kind === "flight" && i.live?.baggageBelt ? `Belt ${i.live.baggageBelt} · ` : ""}
                      Done
                      {mark ? ` ${new Date(mark.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} by ${who(mark.by)}` : ""}
                    </span>
                  </span>
                  {n === lastDone && (
                    <button type="button" onClick={() => void setDone(trip.id, p, null)} className="h-11 px-2 text-[13px] font-semibold text-accent underline">
                      Undo
                    </button>
                  )}
                </li>
              );
            }
            if (n > journey.current) {
              const count = docsFor(p, i, docs, uid).length;
              return (
                <li key={p.key} className="flex items-center gap-3 rounded-[18px] border border-dashed border-white/16 bg-white/4 p-3">
                  <span className="flex size-[30px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-white/25 text-muted">
                    <Icon className="size-[15px]" aria-hidden="true" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[15px] font-semibold text-ink/75">{partTitle(p, i)}</span>
                    <span className="text-xs text-muted">
                      {n === journey.current + 1 ? `After ${partTitle(journey.parts[journey.current]!, byId.get(journey.parts[journey.current]!.itemId)!).split(" · ")[0]} is done` : partWhen(p, i)}
                    </span>
                  </span>
                  <span className="flex items-center gap-1 text-xs text-muted">
                    <Lock className="size-3" aria-hidden="true" /> {count ? `${count} doc${count === 1 ? "" : "s"}` : "Next"}
                  </span>
                </li>
              );
            }
            return (
              <CurrentPart
                key={p.key}
                trip={trip}
                part={p}
                item={i}
                docs={docsFor(p, i, docs, uid)}
                uid={uid}
                last={n === journey.parts.length - 1}
                go={go}
              />
            );
          })}
        </ol>
      </section>
    </div>
  );
}

function partWhen(p: JourneyPart, i: Item): string {
  const local = p.edge === "end" ? i.end : i.start;
  const t = hm(local);
  if (p.kind === "checkin") return t ? `From ${t}` : "Check-in";
  if (p.kind === "checkout") return t ? `By ${t}` : "Check-out";
  return t ? `${localParts(local).day} ${t}` : localParts(local).day;
}

function Fact({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "amber" | "accent" }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-[16px] bg-white/6 px-3 py-2.5">
      <span className="text-[11px] font-semibold text-muted">{label}</span>
      <span
        className={`truncate font-bold tracking-tight ${value.length > 7 ? "text-[17px]" : "text-[22px]"} ${
          tone === "amber" ? "text-amber" : tone === "accent" ? "text-accent" : ""
        }`}
      >
        {value}
      </span>
      {sub && <span className="text-xs font-semibold text-muted">{sub}</span>}
    </span>
  );
}

function CurrentPart({
  trip,
  part: p,
  item: i,
  docs,
  uid,
  last,
  go,
}: {
  trip: WithId<Trip>;
  part: JourneyPart;
  item: Item;
  docs: WithId<TripDoc>[];
  uid: string;
  last: boolean;
  go: (to: string) => void;
}) {
  const Icon = icons[p.kind];
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const live = p.kind === "flight" ? i.live : null;
  // Opening flight mode on a flight makes sure it's watched and has a status.
  useEffect(() => {
    if (p.kind === "flight") void flightLive(trip.id, i.id).then((r) => !r.ok && setNote(r.message ?? null)).catch(() => {});
  }, [p.kind, trip.id, i.id]);
  const late = minutesLate(live?.depScheduledUtc ?? i.startUtc, live?.depRevisedUtc ?? null);
  const status = live && live.status !== "Unknown" ? live.status : null;
  const badTone = status && ["Delayed", "Canceled", "Diverted", "CanceledUncertain"].includes(status);
  const seat = docs.find((d) => d.kind === "ticket" && d.holderUids.includes(uid))?.detail;
  const maps = directionsUrl(p, i);
  const doneLabel = last
    ? `${p.kind === "checkin" ? "Checked in" : p.kind === "flight" ? "Landed" : "Done"}: finish journey`
    : p.kind === "flight"
      ? "Mark flight done"
      : p.kind === "train"
        ? "Mark train done"
        : p.kind === "checkin"
          ? "Checked in"
          : p.kind === "checkout"
            ? "Checked out"
            : "Done";
  const ago = live?.updatedAt ? Math.max(0, Math.round((now - live.updatedAt) / 60_000)) : null;

  return (
    <li className="glass-thick flex flex-col gap-3 rounded-[24px] border-accent/55 p-3.5">
      {p.kind === "flight" && live && (late >= 15 || live.status === "Canceled") && (
        <div role="status" className="flex items-start gap-2.5 rounded-[16px] border border-amber/45 bg-amber/14 px-3 py-2.5 text-[13px] leading-snug">
          {live.status === "Canceled" ? (
            <span><strong>This flight is cancelled.</strong> Check with the airline; the next part waits until you mark this one done.</span>
          ) : (
            <span>
              Departure moved to <strong>{hm(live.depRevised)}</strong>, {late} min late. Your next part stays put until you mark this flight done.
            </span>
          )}
        </div>
      )}
      <div className="flex items-center gap-2.5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-[13px] bg-accent text-on-accent">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-lg leading-tight font-bold">{partTitle(p, i)}</span>
          <span className="truncate text-[13px] text-muted">
            {p.kind === "flight" || p.kind === "train"
              ? [i.carrier, [i.from?.code && `${i.from.code}${live?.depTerminal || i.from.terminal ? ` T${(live?.depTerminal || i.from.terminal).replace(/^T/i, "")}` : ""}`, i.to?.code].filter(Boolean).join(" → ")].filter(Boolean).join(" · ")
              : [i.from?.name, i.from?.city].filter(Boolean).join(", ")}
          </span>
        </span>
        {status ? (
          <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-bold ${badTone ? "border-amber/50 bg-amber/18 text-amber" : status === "Expected" ? "border-emerald/45 bg-emerald/16 text-emerald" : "border-accent/50 bg-accent/20 text-ink"}`}>
            {status === "Delayed" && late ? `Delayed ${late} min` : statusLabels[status] ?? status}
          </span>
        ) : (
          <span className="shrink-0 rounded-full border border-accent/50 bg-accent/20 px-2.5 py-0.5 text-xs font-bold">Now</span>
        )}
      </div>

      {p.kind === "flight" ? (
        <div className="flex gap-2">
          <Fact
            label="Departs"
            value={hm(live?.depRevised || i.start)}
            sub={live?.depRevised && hm(live.depRevised) !== hm(i.start) ? `was ${hm(i.start)}` : undefined}
            tone={late >= 5 ? "amber" : undefined}
          />
          <Fact label="Gate" value={live?.depGate || "Not yet"} tone={live?.depGate ? "accent" : undefined} />
          <Fact label="Seat" value={seat || "—"} />
        </div>
      ) : p.kind === "checkin" || p.kind === "checkout" ? (
        <div className="flex gap-2">
          <Fact label={p.kind === "checkin" ? "Check-in" : "Check-out"} value={hm(p.kind === "checkin" ? i.start : i.end) || "—"} />
          {i.booking && <Fact label="Confirmation" value={i.booking} />}
        </div>
      ) : (
        <div className="flex gap-2">
          <Fact label="Starts" value={hm(i.start) || "—"} />
          {i.end && <Fact label="Ends" value={hm(i.end)} />}
          {i.booking && <Fact label="Booking" value={i.booking} />}
        </div>
      )}

      {p.kind === "flight" && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {[
            live?.checkInDesk && `Check-in desk ${live.checkInDesk}`,
            i.end && `Arrives ${hm(live?.arrRevised || i.end)} local`,
            live?.arrTerminal && `Arrival T${live.arrTerminal.replace(/^T/i, "")}`,
            live?.baggageBelt && `Bags: belt ${live.baggageBelt}`,
            i.booking && `Booking ${i.booking}`,
          ]
            .filter(Boolean)
            .map((t) => (
              <span key={t as string} className="rounded-full border border-white/14 bg-white/8 px-2.5 py-0.5 font-semibold text-muted">
                {t}
              </span>
            ))}
        </div>
      )}

      {(docs.length > 0 || maps) && (
        <div className="flex flex-wrap gap-2">
          {maps && (
            <a href={maps} target="_blank" rel="noreferrer" className="glass-thin flex min-h-11 items-center gap-1.5 rounded-[14px] px-3.5 text-sm font-semibold">
              <Navigation className="size-4 text-accent" aria-hidden="true" /> Directions
            </a>
          )}
          {docs.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() =>
                go(d.kind === "ticket" ? `${BASE}/trip/${trip.id}/item/${i.id}/passes` : `${BASE}/trip/${trip.id}/doc/${d.id}`)
              }
              className="glass-thin flex min-h-11 items-center gap-1.5 rounded-[14px] px-3.5 text-sm font-semibold"
            >
              {d.kind === "ticket" ? <QrCode className="size-4 text-accent" aria-hidden="true" /> : <FileText className="size-4 text-accent" aria-hidden="true" />}
              {d.kind === "ticket" ? (d.holderUids.includes(uid) ? "Boarding pass" : `${(trip.members[d.holderUids[0]!]?.name ?? "").split(" ")[0]}'s pass`) : d.name}
            </button>
          ))}
        </div>
      )}

      {p.kind === "flight" && (
        <div className="flex items-center gap-2 text-xs text-muted">
          <span className="flex-1">
            {note ??
              (ago === null
                ? "Waiting for live status…"
                : `Updated ${ago < 1 ? "just now" : `${ago} min ago`}${status ? "" : " · no live data from this airport yet"}`)}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const r = await flightLive(trip.id, i.id, true).catch((e: unknown) => ({ ok: false, message: e instanceof Error ? e.message : "Couldn't refresh." }));
              setNote(r.ok ? null : (r.message ?? null));
              setBusy(false);
            }}
            className="glass-thin flex h-9 items-center gap-1.5 rounded-full px-3 font-semibold text-ink disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${busy ? "animate-spin" : ""}`} aria-hidden="true" /> Refresh
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => void setDone(trip.id, p, uid)}
        className="glow-accent flex h-[52px] items-center justify-center gap-2 rounded-full bg-accent text-base font-bold text-on-accent"
      >
        <Check className="size-5" strokeWidth={3} aria-hidden="true" /> {doneLabel}
      </button>
      {!last && <p className="-mt-1 text-center text-xs text-muted">Marks it done for everyone on the trip</p>}
    </li>
  );
}

