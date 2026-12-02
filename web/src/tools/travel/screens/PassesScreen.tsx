import { useEffect } from "react";
import { useParams } from "react-router";
import { QrCode } from "lucide-react";
import { EmptyState } from "@/ui";
import { rawTripDoc } from "../data";
import { firstName, itemTitle } from "../model";
import { useTripCtx } from "../tripContext";
import { FileImages, OfflineBadge } from "../components/FileView";

/** Full-screen boarding passes for one flight: swipe between travellers. Keeps the screen awake. */
export function PassesScreen() {
  const { trip, items, docs, people } = useTripCtx();
  const itemId = useParams().itemId ?? "";
  const item = items.find((i) => i.id === itemId);
  const passes = docs.filter((d) => d.kind === "ticket" && d.itemIds.includes(itemId));

  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    void navigator.wakeLock
      ?.request("screen")
      .then((l) => (lock = l))
      .catch(() => {});
    return () => void lock?.release();
  }, []);

  if (!item || !passes.length)
    return (
      <EmptyState icon={QrCode} title="No tickets yet">
        Add one from the flight.
      </EmptyState>
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="-mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-2">
        {passes.map((d) => {
          const holder = people.find((p) => d.holderUids.includes(p.uid));
          return (
            <section
              key={d.id}
              className="flex w-[calc(100vw-40px)] max-w-md shrink-0 snap-center flex-col gap-3 rounded-[28px] bg-white p-4 text-ground shadow-[0_20px_50px_rgb(0_0_0/0.5)]"
            >
              <div className="flex items-center justify-between text-[13px] font-bold">
                <span>{itemTitle(item)}</span>
                <span>
                  {firstName(holder?.name ?? "")}
                  {d.detail ? ` · ${d.detail}` : ""}
                </span>
              </div>
              <FileImages parent={rawTripDoc(trip.id, d.id)} files={d.files} white />
              <div className="flex justify-end">
                <OfflineBadge parent={rawTripDoc(trip.id, d.id)} files={d.files} />
              </div>
            </section>
          );
        })}
      </div>
      <p className="text-center text-[13px] text-muted">
        {passes.length > 1 ? "Swipe for the next person's pass. " : ""}The screen stays on while this is open. Turn your
        brightness up for the scanner.
      </p>
    </div>
  );
}
