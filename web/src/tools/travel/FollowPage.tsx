import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { httpsCallable } from "firebase/functions";
import { BedDouble, CalendarClock, Check, Loader2, Luggage, Plane, TrainFront } from "lucide-react";
import { statusLabels, type FollowView } from "@toolbox/shared";
import { functions } from "@/firebase";
import { AccentScope, EmptyState, Wallpaper } from "@/ui";
import { localParts, nights } from "./model";

const icons = { flight: Plane, train: TrainFront, hotel: BedDouble, other: CalendarClock } as const;

/**
 * Public, sign-in-free itinerary for followers (/f/:token). Served by the followTrip
 * function, which strips names, bookings and documents. Nothing here is cached offline.
 */
export default function FollowPage() {
  const token = useParams().token ?? "";
  const [view, setView] = useState<FollowView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = () =>
      httpsCallable<{ token: string }, FollowView>(
        functions,
        "followTrip",
      )({ token })
        .then((r) => setView(r.data))
        .catch((e: unknown) => setError(e instanceof Error ? e.message : "This link isn't available."));
    void load();
    // Keep up with the journey (done marks, delays) while the page is open.
    const t = setInterval(() => document.visibilityState === "visible" && void load(), 120_000);
    return () => clearInterval(t);
  }, [token]);

  const days = new Map<string, FollowView["items"]>();
  for (const i of view?.items ?? []) {
    const d = i.start.slice(0, 10);
    days.set(d, [...(days.get(d) ?? []), i]);
  }

  return (
    <AccentScope
      accent="sky"
      className="relative mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4 px-5 pt-[calc(24px+env(safe-area-inset-top))] pb-10"
    >
      <Wallpaper tinted />
      {!view && !error && (
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="size-8 animate-spin text-muted" aria-label="Loading" />
        </div>
      )}
      {error && (
        <EmptyState icon={Luggage} title="Trip not available">
          {error}
        </EmptyState>
      )}
      {view && (
        <>
          <header className="flex flex-col gap-1 px-1">
            <p className="text-sm font-semibold text-muted">Following</p>
            <h1 className="text-[28px] leading-tight font-bold tracking-tight">{view.title}</h1>
            {view.travellers.length > 0 && <p className="text-sm text-muted">{view.travellers.join(" & ")}</p>}
          </header>
          {view.items.length === 0 && <EmptyState icon={Luggage} title="Nothing planned yet" />}
          {[...days.entries()].map(([date, items]) => (
            <section key={date} className="flex flex-col gap-2">
              <h2 className="px-1 text-sm font-bold text-muted">{localParts(date).day}</h2>
              <ul className="glass rounded-[24px] py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
                {items.map((i, n) => {
                  const Icon = icons[i.kind];
                  const s = localParts(i.start);
                  const e = i.end ? localParts(i.end) : null;
                  const title =
                    i.kind === "hotel"
                      ? `Staying in ${i.from?.city || "town"}${i.end ? ` · ${nights(i.start, i.end)} nights` : ""}`
                      : i.from && i.to
                        ? `${i.from.code || i.from.city} → ${i.to.code || i.to.city}`
                        : i.label || "Plans";
                  const sub =
                    i.kind === "hotel"
                      ? ""
                      : [i.carrier, i.kind === "other" ? "" : i.label].filter(Boolean).join(" · ");
                  return (
                    <li key={n} className="mx-1 flex items-center gap-3 px-3 py-3">
                      <span
                        className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
                          i.done ? "bg-emerald text-on-accent" : "bg-accent/25"
                        }`}
                      >
                        {i.done ? <Check className="size-5" strokeWidth={3} aria-label="Done" /> : <Icon className="size-5" />}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className={`truncate text-[15px] font-semibold ${i.done ? "text-muted" : ""}`}>{title}</span>
                        {(sub || i.status || i.done || i.checkedOut) && (
                          <span className="flex flex-wrap items-center gap-1.5 truncate text-xs text-muted">
                            {i.status && !i.done && (
                              <span
                                className={`rounded-full border px-2 py-px font-bold ${
                                  ["Delayed", "Canceled", "Diverted"].includes(i.status)
                                    ? "border-amber/50 bg-amber/16 text-amber"
                                    : "border-accent/45 bg-accent/18 text-ink"
                                }`}
                              >
                                {statusLabels[i.status] ?? i.status}
                              </span>
                            )}
                            {!i.done && i.checkedOut && <span className="font-semibold text-emerald">Checked out</span>}
                            {i.done && (
                              <span className="font-semibold text-emerald">
                                {i.kind === "flight" ? "Landed" : i.kind === "hotel" ? "Checked in" : "Done"}
                                {i.kind === "hotel" && i.checkedOut ? " · checked out" : ""}
                              </span>
                            )}
                            {sub && <span className="truncate">{sub}</span>}
                          </span>
                        )}
                      </span>
                      <span className="text-right text-sm font-semibold tabular-nums">
                        {i.depRevised && i.depRevised.slice(11) !== s.time ? (
                          <>
                            <span className="text-amber">{i.depRevised.slice(11)}</span>
                            <span className="block text-xs font-normal text-muted">
                              was <s>{s.time}</s>
                            </span>
                          </>
                        ) : (
                          s.time
                        )}
                        {e && i.kind !== "hotel" && e.time && (
                          <span className="block text-xs font-normal text-muted">
                            → {e.time}
                            {e.date !== s.date ? " +1" : ""}
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <p className="px-1 text-xs text-muted">
            Times are local to each place. Shared privately; no documents or bookings are shown.
          </p>
        </>
      )}
    </AccentScope>
  );
}
