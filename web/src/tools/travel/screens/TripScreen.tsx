import { useState } from "react";
import { Link } from "react-router";
import { AlertTriangle, ChevronRight, FileText, ListTodo, Plus, Ticket } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { EmptyState, SectionLabel } from "@/ui";
import { BASE, firstName, localParts } from "../model";
import { useTripCtx } from "../tripContext";
import { tripWarnings } from "../warnings";
import { dueTone } from "../todos";
import { at, eventTitle, nowStatus, planHeadline, tripMoves, tripPlan } from "../jetlagView";
import { JetlagEntry } from "../components/Jetlag";
import { ItemCard, kindIcon } from "../components/ItemCard";
import { AvatarStack } from "../components/Avatar";
import { Badge } from "../components/Chips";
import { TripTabs } from "../components/TravelNav";
import { duration } from "../model";
import { summarise } from "../summaries";

/** Trip itinerary: everything grouped by day, with ticket/document badges and warnings. */
export function TripScreen() {
  const user = useUser();
  const { trip, items, docs, todos, jetlag, order, travellers } = useTripCtx();
  const warnings = tripWarnings(trip, items, docs);
  const s = summarise(items);
  const [now] = useState(() => Date.now());
  const moves = tripMoves(items);
  const jlPreview = tripPlan(moves, null);
  const myJetlag = jetlag[user.uid];
  const jlNow = myJetlag ? nowStatus(tripPlan(moves, myJetlag), now) : null;
  const openTodos = todos.filter((t) => t.status !== "done");
  const urgentTodos = openTodos.filter((t) => (dueTone(t.due, t.status)?.tone ?? "muted") !== "muted");
  const overdueTodos = openTodos.filter((t) => dueTone(t.due, t.status)?.tone === "bad");
  const base = `${BASE}/trip/${trip.id}`;

  const days = new Map<string, typeof items>();
  for (const i of items) {
    const d = localParts(i.start).day;
    days.set(d, [...(days.get(d) ?? []), i]);
  }

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <AvatarStack people={travellers} order={order} size={30} />
          <span className="truncate text-[13px] text-muted">
            {travellers.map((p) => (p.uid === user.uid ? "You" : firstName(p.name))).join(" & ")}
            {trip.followToken ? " · follow link on" : ""}
          </span>
        </span>
        <span className="shrink-0 text-[13px] text-muted">{s?.dates}</span>
      </div>
      <TripTabs tripId={trip.id} />

      {warnings.map((w, i) => (
        <div
          key={i}
          role="status"
          className={`flex items-start gap-2.5 rounded-[18px] border px-3.5 py-3 ${w.tone === "bad" ? "border-danger/40 bg-danger/12" : "border-amber/35 bg-amber/12"}`}
        >
          <AlertTriangle
            className={`mt-px size-[18px] shrink-0 ${w.tone === "bad" ? "text-danger" : "text-amber"}`}
            aria-hidden="true"
          />
          <span className="text-sm">{w.text}</span>
        </div>
      ))}

      {jlPreview && (
        <JetlagEntry
          to={`${base}/jetlag`}
          headline={planHeadline(jlPreview)}
          line={
            jlNow
              ? `${jlNow.current ? "Now" : "Next"}: ${eventTitle[jlNow.event.kind].toLowerCase()} ${jlNow.current ? "until" : "at"} ${at(jlNow.plan, jlNow.current ? jlNow.event.end : jlNow.event.start)}`
              : myJetlag
                ? "Sleep and light plan ready"
                : "Make a sleep and light plan to adjust faster"
          }
        />
      )}

      {openTodos.length > 0 && (
        <Link
          to={`${base}/todos`}
          className={`flex items-center gap-2.5 rounded-[18px] border px-3.5 py-3 ${
            overdueTodos.length
              ? "border-danger/40 bg-danger/12"
              : urgentTodos.length
                ? "border-amber/35 bg-amber/12"
                : "glass-thin border-transparent"
          }`}
        >
          <ListTodo className="size-[18px] shrink-0" aria-hidden="true" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm font-semibold">
              {openTodos.length} to-do{openTodos.length === 1 ? "" : "s"} open
              {overdueTodos.length
                ? ` · ${overdueTodos.length} overdue`
                : urgentTodos.length
                  ? ` · ${urgentTodos.length} due soon`
                  : ""}
            </span>
            <span className="truncate text-xs text-muted">{(urgentTodos[0] ?? openTodos[0])?.text}</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
        </Link>
      )}

      {items.length === 0 && (
        <EmptyState icon={kindIcon.flight} title="Nothing planned yet">
          Add flights, trains, lodging and anything else for this trip.
        </EmptyState>
      )}

      {[...days].map(([day, list]) => (
        <section key={day} className="flex flex-col gap-2.5">
          <SectionLabel className="pt-1.5">{day}</SectionLabel>
          {list.map((i, idx) => {
            const mine = docs.filter((d) => d.itemIds.includes(i.id));
            const tickets = mine.filter((d) => d.kind === "ticket");
            const documents = mine.filter((d) => d.kind === "document");
            const moving = i.kind === "flight" || i.kind === "train";
            const next = list[idx + 1];
            const layover =
              moving &&
              next &&
              (next.kind === "flight" || next.kind === "train") &&
              i.to?.code &&
              i.to.code === next.from?.code
                ? duration(i.endUtc ?? null, next.startUtc ?? null) || ""
                : "";
            return (
              <div key={i.id} className="flex flex-col gap-2.5">
                <ItemCard
                  item={i}
                  to={`${base}/item/${i.id}`}
                  badges={
                    <>
                      {moving && i.travellerUids.length > 0 && (
                        <Badge tone={tickets.length >= i.travellerUids.length ? "accent" : "muted"}>
                          <Ticket className="size-3" /> {tickets.length} of {i.travellerUids.length}
                        </Badge>
                      )}
                      {documents.map((d) => (
                        <Badge key={d.id}>
                          <FileText className="size-3" /> {d.name}
                          {d.holderUids.length > 1 ? ` ×${d.holderUids.length}` : ""}
                        </Badge>
                      ))}
                    </>
                  }
                />
                {layover && (
                  <span className="flex items-center gap-2.5 px-2">
                    <span className="ml-[17px] h-6 w-0.5 bg-white/18" />
                    <span className="text-[13px] text-muted">
                      Layover {layover} · {i.to?.city || i.to?.code}
                    </span>
                  </span>
                )}
              </div>
            );
          })}
        </section>
      ))}

      <Link
        to={`${base}/add`}
        className="flex min-h-[52px] items-center justify-center gap-2 rounded-full border border-dashed border-white/30 text-[15px] font-semibold"
      >
        <Plus className="size-[18px]" /> Add to trip
      </Link>
    </div>
  );
}
