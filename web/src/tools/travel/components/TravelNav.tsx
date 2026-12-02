import { Link, NavLink } from "react-router";
import { Settings2 } from "lucide-react";
import { BASE } from "../model";

/** Trips | Wallet, plus Travel settings. */
export function TravelNav() {
  const cls = ({ isActive }: { isActive: boolean }) =>
    `flex h-9 items-center rounded-full px-[18px] text-sm font-semibold transition ${isActive ? "glass-selected text-ink" : "text-muted hover:text-ink"}`;
  return (
    <div className="flex items-center justify-between gap-2">
      <nav aria-label="Travel sections" className="glass-thin flex gap-1 rounded-full p-1">
        <NavLink to={BASE} end className={cls}>
          Trips
        </NavLink>
        <NavLink to={`${BASE}/wallet`} className={cls}>
          Wallet
        </NavLink>
      </nav>
      <Link
        to={`${BASE}/settings`}
        aria-label="Travel settings"
        className="glass-thin flex size-11 items-center justify-center rounded-full"
      >
        <Settings2 className="size-5" />
      </Link>
    </div>
  );
}

/** Itinerary | Docs | To-do | People inside a trip. */
export function TripTabs({ tripId }: { tripId: string }) {
  const base = `${BASE}/trip/${tripId}`;
  const cls = ({ isActive }: { isActive: boolean }) =>
    `flex h-9 items-center rounded-full px-3.5 text-sm font-semibold transition ${isActive ? "glass-selected text-ink" : "text-muted hover:text-ink"}`;
  return (
    <nav aria-label="Trip sections" className="glass-thin flex gap-1 self-start rounded-full p-1">
      <NavLink to={base} end className={cls}>
        Itinerary
      </NavLink>
      <NavLink to={`${base}/docs`} className={cls}>
        Docs
      </NavLink>
      <NavLink to={`${base}/todos`} className={cls}>
        To-do
      </NavLink>
      <NavLink to={`${base}/people`} className={cls}>
        People
      </NavLink>
    </nav>
  );
}
