import { Link, useParams } from "react-router";
import { FileText, Pencil, Plus, QrCode } from "lucide-react";
import { Card, EmptyState } from "@/ui";
import { BASE, duration, firstName, itemTitle, localParts, nights, shortDate } from "../model";
import { useTripCtx } from "../tripContext";
import { Avatar } from "../components/Avatar";
import { DocRow } from "../components/DocRow";
import { kindIcon } from "../components/ItemCard";
import { secondaryLink } from "../components/links";

/** One flight/train/hotel/plan: its details, then each traveller's tickets and documents. */
export function ItemScreen() {
  const { trip, items, docs, people, order } = useTripCtx();
  const itemId = useParams().itemId ?? "";
  const item = items.find((i) => i.id === itemId);
  const base = `${BASE}/trip/${trip.id}`;
  if (!item)
    return (
      <EmptyState icon={kindIcon.other} title="Not found">
        It may have been deleted.
      </EmptyState>
    );

  const moving = item.kind === "flight" || item.kind === "train";
  const attached = docs.filter((d) => d.itemIds.includes(item.id));
  const tickets = attached.filter((d) => d.kind === "ticket");
  const shared = attached.filter((d) => d.kind === "document" && d.holderUids.length > 1);
  const s = localParts(item.start);
  const e = item.end ? localParts(item.end) : null;
  const who = people.filter((p) => item.travellerUids.includes(p.uid));
  const cell = (label: string, value: string) =>
    value ? (
      <span className="glass-thin flex min-w-0 flex-col rounded-2xl p-2.5">
        <span className="text-[11px] text-muted">{label}</span>
        <span className="truncate text-lg font-bold">{value}</span>
      </span>
    ) : null;

  return (
    <div className="flex flex-col gap-4">
      <section className="glass-thick flex flex-col gap-3.5 rounded-[28px] p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-bold">{itemTitle(item)}</span>
          <Link
            to={`${base}/item/${item.id}/edit`}
            aria-label="Edit"
            className="glass-thin flex size-10 shrink-0 items-center justify-center rounded-full"
          >
            <Pencil className="size-4" />
          </Link>
        </div>
        {moving ? (
          <div className="flex items-center gap-2.5">
            <span className="flex min-w-0 flex-col">
              <span className="text-[40px] leading-none font-bold">{item.from?.code || "—"}</span>
              <span className="truncate text-[13px] text-muted">
                {item.from?.city || item.from?.name}
                {item.from?.terminal ? ` · Terminal ${item.from.terminal}` : ""}
              </span>
            </span>
            <span className="flex flex-1 justify-center text-accent">
              {(() => {
                const I = kindIcon[item.kind];
                return <I className="size-[22px]" aria-hidden="true" />;
              })()}
            </span>
            <span className="flex min-w-0 flex-col items-end">
              <span className="text-[40px] leading-none font-bold">{item.to?.code || "—"}</span>
              <span className="truncate text-[13px] text-muted">{item.to?.city || item.to?.name}</span>
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <span className="text-[26px] font-bold tracking-tight">{item.title}</span>
            <span className="text-sm text-muted">{[item.from?.name, item.from?.city].filter(Boolean).join(", ")}</span>
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          {cell(
            moving ? "Departs" : item.kind === "hotel" ? "Check in" : "Starts",
            moving ? `${s.time}` : shortDate(s.date),
          )}
          {e &&
            cell(
              moving ? "Arrives" : item.kind === "hotel" ? "Check out" : "Ends",
              moving ? e.time : shortDate(e.date),
            )}
          {cell(item.kind === "hotel" ? "Confirmation" : "Booking", item.booking)}
        </div>
        <span className="text-[13px] text-muted">
          {s.day}
          {moving && duration(item.startUtc, item.endUtc) ? ` · ${duration(item.startUtc, item.endUtc)}` : ""}
          {item.kind === "hotel" && e ? ` · ${nights(item.start, item.end)} nights` : ""}
          {item.cabin ? ` · ${item.cabin}` : ""}
          {item.aircraft ? ` · ${item.aircraft}` : ""}
        </span>
      </section>

      {tickets.length > 0 && (
        <Link
          to={`${base}/item/${item.id}/passes`}
          className="glow-accent flex h-14 items-center justify-center gap-2 rounded-full bg-accent text-[17px] font-bold text-on-accent"
        >
          <QrCode className="size-5" /> Show {item.kind === "flight" ? "boarding passes" : "tickets"}
        </Link>
      )}

      {who.map((p) => {
        const mineTickets = tickets.filter((d) => d.holderUids.includes(p.uid));
        const mineDocs = attached.filter(
          (d) => d.kind === "document" && d.holderUids.length === 1 && d.holderUids[0] === p.uid,
        );
        return (
          <section key={p.uid} className="flex flex-col gap-2">
            <h2 className="flex items-center gap-2 px-1 text-[15px] font-bold">
              <Avatar uid={p.uid} name={p.name} order={order} size={26} /> {firstName(p.name)}
            </h2>
            <ul className="glass rounded-[24px] py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
              {mineTickets.map((d) => (
                <DocRow key={d.id} d={d} to={`${base}/doc/${d.id}`} people={people} order={order} />
              ))}
              {moving && mineTickets.length === 0 && (
                <li className="mx-1">
                  <Link
                    to={`${base}/doc/new?kind=ticket&item=${item.id}&holder=${p.uid}`}
                    className="flex items-center gap-3 px-3 py-2.5"
                  >
                    <span className="flex size-9 items-center justify-center rounded-xl border border-dashed border-white/35">
                      <Plus className="size-4" />
                    </span>
                    <span className="flex flex-col">
                      <span className="text-[15px] font-semibold">
                        Add {item.kind === "flight" ? "boarding pass" : "ticket"}
                      </span>
                      <span className="text-xs text-muted">Photo, screenshot or PDF</span>
                    </span>
                  </Link>
                </li>
              )}
              {mineDocs.map((d) => (
                <DocRow key={d.id} d={d} to={`${base}/doc/${d.id}`} people={people} order={order} />
              ))}
              {!moving && mineTickets.length === 0 && mineDocs.length === 0 && (
                <li className="mx-1 px-3 py-3 text-sm text-muted">Nothing attached for {firstName(p.name)}.</li>
              )}
            </ul>
          </section>
        );
      })}

      {shared.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-[15px] font-bold">For {who.length > 2 ? "everyone" : "both"}</h2>
          <ul className="glass rounded-[24px] py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
            {shared.map((d) => (
              <DocRow key={d.id} d={d} to={`${base}/doc/${d.id}`} people={people} order={order} />
            ))}
          </ul>
        </section>
      )}

      <div className="flex gap-2.5">
        {moving && (
          <Link to={`${base}/doc/new?kind=ticket&item=${item.id}`} className={`${secondaryLink} flex-1`}>
            <QrCode className="size-[18px]" /> Add ticket
          </Link>
        )}
        <Link to={`${base}/doc/new?item=${item.id}`} className={`${secondaryLink} flex-1`}>
          <FileText className="size-[18px]" /> Attach document
        </Link>
      </div>
      <Card className="p-3.5 text-xs text-muted">
        {item.via ? `Added by ${item.via}. ` : ""}Tickets belong to one person on one {item.kind === "train" ? "train" : "flight"}. Documents can be for one or
        more people and attached to as many items as need them.
      </Card>
    </div>
  );
}
