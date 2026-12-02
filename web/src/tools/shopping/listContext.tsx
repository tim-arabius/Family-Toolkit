import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { Outlet, useParams } from "react-router";
import { ShoppingCart } from "lucide-react";
import type { HistoryEntry, ListItem, ShoppingList, Staple } from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { useUser } from "@/auth/AuthProvider";
import { EmptyState } from "@/ui";
import { FullScreenSpinner } from "@/components/FullScreenSpinner";
import { runScheduledStaples, useHistory, useItems, useList, useStaples } from "./data";

interface ListCtx {
  list: WithId<ShoppingList>;
  items: WithId<ListItem>[];
  staples: WithId<Staple>[];
  history: WithId<HistoryEntry>[];
  /** Members in a stable order (creator first) for avatar colours. */
  order: string[];
  people: { uid: string; name: string; email: string }[];
}
const Ctx = createContext<ListCtx | null>(null);

/** Loads a list with its items, staples and history for every screen under /l/:listId. */
export function ListLayout({ children }: { children?: ReactNode }) {
  const user = useUser();
  const listId = useParams().listId ?? "";
  const list = useList(listId);
  const items = useItems(listId);
  const staples = useStaples(listId);
  const history = useHistory(listId);

  // The weekly staples run: once everything has loaded, whoever opens the list first after the scheduled time.
  const ran = useRef<string | null>(null);
  const ready = !list.loading && !items.loading && !staples.loading;
  useEffect(() => {
    if (!ready || !list.data || ran.current === listId) return;
    ran.current = listId;
    void runScheduledStaples(list.data, user.uid, staples.data, items.data).catch(() => {});
  }, [ready, list.data, listId, user.uid, staples.data, items.data]);

  if (list.loading) return <FullScreenSpinner />;
  if (!list.data)
    return (
      <EmptyState icon={ShoppingCart} title="List not found">
        It may have been deleted, or you're no longer on it.
      </EmptyState>
    );
  const l = list.data;
  const order = [l.createdBy, ...l.memberUids.filter((u) => u !== l.createdBy)];
  const value: ListCtx = {
    list: l,
    items: items.data,
    staples: [...staples.data].sort((a, b) => a.name.localeCompare(b.name)),
    history: history.data,
    order,
    people: order.map((uid) => ({
      uid,
      name: l.members[uid]?.name || l.members[uid]?.email || "Someone",
      email: l.members[uid]?.email ?? "",
    })),
  };
  return <Ctx.Provider value={value}>{children ?? <Outlet />}</Ctx.Provider>;
}

export function useListCtx(): ListCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useListCtx outside ListLayout");
  return c;
}
