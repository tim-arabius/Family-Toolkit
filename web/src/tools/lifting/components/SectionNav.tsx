import { Link, NavLink } from "react-router";
import { Settings2 } from "lucide-react";
import { BASE } from "../model";

const sections = [
  { to: BASE, label: "History", end: true },
  { to: `${BASE}/prs`, label: "PRs", end: false },
  { to: `${BASE}/calc`, label: "Calculator", end: false },
] as const;

/** Segmented control for the lifting sections, plus a shortcut to lifting settings. */
export function SectionNav() {
  return (
    <div className="flex items-center justify-between gap-2">
      <nav aria-label="Lifting sections" className="glass-thin flex gap-0.5 rounded-full p-1">
        {sections.map((s) => (
          <NavLink
            key={s.to}
            to={s.to}
            end={s.end}
            className={({ isActive }) =>
              `flex h-9 items-center rounded-full px-3 text-sm font-semibold transition ${
                isActive ? "glass-selected text-ink" : "text-muted hover:text-ink"
              }`
            }
          >
            {s.label}
          </NavLink>
        ))}
      </nav>
      <div className="flex gap-1.5">
        <Link
          to={`${BASE}/settings`}
          aria-label="Lifting settings"
          className="glass-thin flex size-11 items-center justify-center rounded-full text-ink"
        >
          <Settings2 className="size-5" />
        </Link>
      </div>
    </div>
  );
}
