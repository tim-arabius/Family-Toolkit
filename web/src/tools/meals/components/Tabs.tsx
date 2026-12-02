import { NavLink } from "react-router";
import { Settings } from "lucide-react";
import { BASE } from "../model";

/** Weeks | Recipes switch at the top of the two home screens, with settings beside it. */
export function MealsTabs() {
  const tab = ({ isActive }: { isActive: boolean }) =>
    `flex h-11 flex-1 items-center justify-center rounded-full text-[15px] font-bold transition ${
      isActive ? "bg-accent text-on-accent" : "text-muted"
    }`;
  return (
    <div className="flex items-center gap-2">
      <nav
        aria-label="Meals"
        className="glass-thin flex flex-1 gap-1 rounded-full p-1"
      >
        <NavLink to={BASE} end className={tab}>
          Weeks
        </NavLink>
        <NavLink to={`${BASE}/recipes`} className={tab}>
          Recipes
        </NavLink>
      </nav>
      <NavLink
        to={`${BASE}/settings`}
        aria-label="Meals settings"
        className="glass-thin flex size-[52px] shrink-0 items-center justify-center rounded-full"
      >
        <Settings className="size-5" />
      </NavLink>
    </div>
  );
}
