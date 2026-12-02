import { Link } from "react-router";
import { Plus, ShoppingCart } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { EmptyState } from "@/ui";
import { AvatarStack } from "@/components/Avatar";
import { primaryLink } from "@/components/links";
import { firstName } from "@/lib/people";
import { useLists } from "../data";
import { BASE } from "../model";
import { ListCount } from "../components/ListCount";

/** S1 · Every list you're on, with who it's shared with and how much is left to buy. */
export function ListsScreen() {
  const user = useUser();
  const { data, loading } = useLists(user.uid);
  const lists = [...data].sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <div className="flex flex-col gap-3.5">
      {!loading && lists.length === 0 && (
        <EmptyState icon={ShoppingCart} title="No lists yet">
          Make a weekly shopping list and share it with whoever does the shopping with you.
        </EmptyState>
      )}
      {lists.map((l, i) => {
        const others = l.memberUids.filter((u) => u !== user.uid);
        const people = [l.createdBy, ...l.memberUids.filter((u) => u !== l.createdBy)].map((uid) => ({
          uid,
          name: l.members[uid]?.name || "Someone",
        }));
        return (
          <Link
            key={l.id}
            to={`${BASE}/l/${l.id}`}
            className={`${i === 0 ? "glass-thick" : "glass"} flex items-center gap-3.5 rounded-[24px] p-4`}
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate text-lg font-bold">{l.name}</span>
              <span className="flex items-center gap-1.5 text-xs text-muted">
                <AvatarStack people={people} order={people.map((p) => p.uid)} size={22} />
                {others.length
                  ? `You & ${others.map((u) => firstName(l.members[u]?.name || "someone")).join(", ")}`
                  : "Only you"}
              </span>
            </span>
            <ListCount listId={l.id} />
          </Link>
        );
      })}
      <Link to={`${BASE}/new`} className={primaryLink}>
        <Plus className="size-5" /> New list
      </Link>
      <p className="px-1 text-xs text-muted">
        Lists update live on everyone's phone and work offline in the shop. Choose who each list is shared with.
      </p>
    </div>
  );
}
