import { useItems } from "../data";

/** "16 to buy" for a list card. */
export function ListCount({ listId }: { listId: string }) {
  const { data } = useItems(listId);
  const n = data.filter((i) => i.status === "need").length;
  return (
    <span className="flex flex-col items-end">
      <span className="text-[28px] leading-none font-bold tracking-tight">{n}</span>
      <span className="text-xs text-muted">to buy</span>
    </span>
  );
}
