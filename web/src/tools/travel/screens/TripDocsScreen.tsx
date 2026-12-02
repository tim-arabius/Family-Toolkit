import { useState } from "react";
import { Link } from "react-router";
import { FileText, Plus } from "lucide-react";
import { EmptyState, SectionLabel } from "@/ui";
import type { DocType } from "@toolbox/shared";
import { BASE, firstName } from "../model";
import { useTripCtx } from "../tripContext";
import { TripTabs } from "../components/TravelNav";
import { DocRow } from "../components/DocRow";
import { primaryLink } from "../components/links";
import { Avatar } from "../components/Avatar";

const groups: { title: string; types: DocType[] }[] = [
  { title: "Tickets & boarding passes", types: ["ticket"] },
  { title: "Visas & entry", types: ["visa", "vaccination", "residency"] },
  { title: "Passports & ID", types: ["passport", "licence"] },
  { title: "Bookings & insurance", types: ["hotel", "insurance", "other"] },
];

/** Every document and ticket on the trip, filterable by person. All are kept on the phone. */
export function TripDocsScreen() {
  const { trip, docs, items, people, order } = useTripCtx();
  const [who, setWho] = useState<string | null>(null);
  const base = `${BASE}/trip/${trip.id}`;
  const shown = docs.filter((d) => !who || d.holderUids.includes(who));
  const itemName = (id: string) => {
    const i = items.find((x) => x.id === id);
    return i ? [i.carrierCode, i.number].filter(Boolean).join(" ") || i.title || i.kind : "";
  };

  return (
    <div className="flex flex-col gap-3.5">
      <TripTabs tripId={trip.id} />
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Show documents for">
        {[{ uid: null as string | null, name: "Everyone" }, ...people].map((p) => (
          <button
            key={p.uid ?? "all"}
            type="button"
            role="radio"
            aria-checked={who === p.uid}
            onClick={() => setWho(p.uid)}
            className={`flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold ${who === p.uid ? "border-white/30 bg-accent/30" : "border-white/12 bg-white/5 text-ink/80"}`}
          >
            {p.uid && <Avatar uid={p.uid} name={p.name} order={order} size={20} />}
            {p.uid ? firstName(p.name) : p.name}
          </button>
        ))}
      </div>
      <p className="px-1 text-[13px] text-muted">Every file here is saved on this phone, so it opens without signal.</p>
      {shown.length === 0 && (
        <EmptyState icon={FileText} title="No documents yet">
          Add visas, passports, insurance and tickets.
        </EmptyState>
      )}
      {groups.map((g) => {
        const list = shown.filter((d) => g.types.includes(d.type));
        if (!list.length) return null;
        return (
          <section key={g.title} className="flex flex-col gap-2">
            <SectionLabel>{g.title}</SectionLabel>
            <ul className="glass rounded-[24px] py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
              {list.map((d) => (
                <DocRow
                  key={d.id}
                  d={d}
                  to={`${base}/doc/${d.id}`}
                  people={people}
                  order={order}
                  sub={d.itemIds.length ? `For ${d.itemIds.map(itemName).filter(Boolean).join(", ")}` : "Whole trip"}
                />
              ))}
            </ul>
          </section>
        );
      })}
      <Link to={`${base}/doc/new`} className={primaryLink}>
        <Plus className="size-5" /> Add document
      </Link>
    </div>
  );
}
