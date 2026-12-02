import { createContext, useContext, useEffect, type ReactNode } from "react";
import { Outlet, useParams } from "react-router";
import { Luggage } from "lucide-react";
import {
  alertsSignature,
  type JetlagSettings,
  type Trip,
  type TripDoc,
  type TripItem,
  type TripTodo,
} from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { EmptyState } from "@/ui";
import { FullScreenSpinner } from "@/components/FullScreenSpinner";
import { rawTripDoc, syncJetlagPushes, useDocs, useItems, useJetlag, useTodos, useTrip } from "./data";
import { useUser } from "@/auth/AuthProvider";
import { futureAlerts, tripMoves, tripPlan } from "./jetlagView";
import { makeOffline } from "./files";
import { itemTime } from "./model";
import { sortTodos } from "./todos";

interface TripCtx {
  trip: WithId<Trip>;
  items: WithId<TripItem>[];
  docs: WithId<TripDoc>[];
  /** Sorted: open by deadline, then done. */
  todos: WithId<TripTodo>[];
  /** Jet lag settings by traveller uid. */
  jetlag: Record<string, JetlagSettings>;
  /** Member uids in a stable order (for avatar colours). */
  order: string[];
  people: { uid: string; name: string }[];
  travellers: { uid: string; name: string }[];
}
const Ctx = createContext<TripCtx | null>(null);

/** Loads a trip, its items and documents once for every screen under /trip/:tripId. */
export function TripLayout({ children }: { children?: ReactNode }) {
  const tripId = useParams().tripId ?? "";
  const trip = useTrip(tripId);
  const items = useItems(tripId);
  const docs = useDocs(tripId);
  const todos = useTodos(tripId);
  const jetlag = useJetlag(tripId);
  const user = useUser();
  const mine = jetlag.data.find((j) => j.id === user.uid);
  // Keep my queued jet lag pushes in step with the plan (flights or settings changed). Only my own
  // queue is writable, so each traveller's phone does this for them when they open the trip.
  const itemsKey = items.data.map((i) => `${i.id}:${i.startUtc}:${i.endUtc}`).join(",");
  useEffect(() => {
    if (!mine || items.loading) return;
    const alerts = futureAlerts(tripPlan(tripMoves(items.data), mine), mine, Date.now());
    const sig = alertsSignature(alerts);
    if (sig !== mine.syncedSig) void syncJetlagPushes(user.uid, tripId, alerts, sig).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, itemsKey, mine?.updatedAt, mine?.syncedSig, items.loading]);
  // Keep every file for this trip on the phone, so documents open without signal.
  const docKey = docs.data.map((d) => `${d.id}:${d.files.length}`).join(",");
  useEffect(() => {
    for (const d of docs.data) if (d.files.length) void makeOffline(rawTripDoc(tripId, d.id)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, docKey]);
  if (trip.loading) return <FullScreenSpinner />;
  if (!trip.data)
    return (
      <EmptyState icon={Luggage} title="Trip not found">
        It may have been deleted, or you're no longer on it.
      </EmptyState>
    );
  const t = trip.data;
  const order = [t.createdBy, ...t.memberUids.filter((u) => u !== t.createdBy)];
  const people = order.map((uid) => ({ uid, name: t.members[uid]?.name || t.members[uid]?.email || "Someone" }));
  const value: TripCtx = {
    trip: t,
    items: [...items.data].sort((a, b) => itemTime(a) - itemTime(b)),
    docs: docs.data,
    todos: sortTodos(todos.data),
    jetlag: Object.fromEntries(jetlag.data.map(({ id, ...j }) => [id, j])),
    order,
    people,
    travellers: people.filter((p) => t.members[p.uid]?.travelling),
  };
  return <Ctx.Provider value={value}>{children ?? <Outlet />}</Ctx.Provider>;
}

export function useTripCtx(): TripCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useTripCtx outside TripLayout");
  return c;
}
