import { useNavigate, useParams } from "react-router";
import { deleteDoc, updateDoc } from "firebase/firestore";
import { FileText } from "lucide-react";
import { Button, Checkbox, EmptyState, SectionLabel } from "@/ui";
import { rawTripDoc } from "../data";
import { deleteFiles } from "../files";
import { BASE, docTypeLabels, firstName, itemTitle } from "../model";
import { useTripCtx } from "../tripContext";
import { FileImages, OfflineBadge } from "../components/FileView";
import { ExpiryBadge } from "../components/Expiry";
import { Avatar } from "../components/Avatar";

/** View a document or ticket (offline), change what it's attached to, or delete it. */
export function DocScreen() {
  const { trip, docs, items, people, order } = useTripCtx();
  const navigate = useNavigate();
  const docId = useParams().docId ?? "";
  const d = docs.find((x) => x.id === docId);
  if (!d)
    return (
      <EmptyState icon={FileText} title="Not found">
        It may have been deleted.
      </EmptyState>
    );
  const ref = rawTripDoc(trip.id, d.id);
  const holders = people.filter((p) => d.holderUids.includes(p.uid));
  const choosable = d.kind === "ticket" ? items.filter((i) => i.kind === "flight" || i.kind === "train") : items;

  const toggle = (id: string) => {
    const next =
      d.kind === "ticket" ? [id] : d.itemIds.includes(id) ? d.itemIds.filter((x) => x !== id) : [...d.itemIds, id];
    void updateDoc(ref, { itemIds: next });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 px-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-2xl font-bold tracking-tight">{d.name}</h2>
          <OfflineBadge parent={ref} files={d.files} />
        </div>
        <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
          {docTypeLabels[d.type]}
          {d.detail ? ` · ${d.detail}` : ""}
          {d.expiresOn && <ExpiryBadge expiresOn={d.expiresOn} />}
          {d.walletId && " · from wallet"}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-2">
          {holders.map((h) => (
            <span key={h.uid} className="flex items-center gap-1.5 text-sm">
              <Avatar uid={h.uid} name={h.name} order={order} size={22} /> {firstName(h.name)}
            </span>
          ))}
        </span>
      </div>

      <FileImages parent={ref} files={d.files} white={d.kind === "ticket"} />

      <section className="flex flex-col gap-2">
        <SectionLabel>{d.kind === "ticket" ? "For" : "Needed for"}</SectionLabel>
        <ul className="glass rounded-[24px] py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
          {choosable.map((i) => (
            <li key={i.id} className="mx-1 flex items-center gap-3 py-0.5 pr-1 pl-3">
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">
                {itemTitle(i)}
                {i.from?.code && i.to?.code ? ` · ${i.from.code} → ${i.to.code}` : ""}
              </span>
              <Checkbox
                label={`Needed for ${itemTitle(i)}`}
                checked={d.itemIds.includes(i.id)}
                onChange={() => toggle(i.id)}
              />
            </li>
          ))}
        </ul>
      </section>

      <Button
        variant="danger"
        onClick={async () => {
          if (!confirm(`Delete ${d.name} from this trip?`)) return;
          await deleteFiles(ref, d.files);
          await deleteDoc(ref);
          navigate(`${BASE}/trip/${trip.id}/docs`, { replace: true });
        }}
      >
        Delete {d.kind === "ticket" ? "ticket" : "document"}
      </Button>
    </div>
  );
}
