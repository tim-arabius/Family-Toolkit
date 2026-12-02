import { useMemo, useState } from "react";
import { Link } from "react-router";
import { ChevronDown, Plus } from "lucide-react";
import {
  groupMovements,
  matchesSearch,
  movementGroups,
} from "../lib/movements";
import { addCustomMovement, useFavorites, useLifting } from "../data";
import { BASE } from "../model";
import { PillButton } from "./PillButton";
import { StarButton } from "./StarButton";

/**
 * Favorites as quick chips, plus an expandable, searchable list of every lift
 * where you can star favorites or add a new lift.
 */
export function MovementPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const data = useLifting();
  const { favorites, isFavorite, toggleFavorite } = useFavorites();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const chips = useMemo(() => {
    const ids = favorites.includes(value) ? favorites : [value, ...favorites];
    return ids.flatMap((id) => {
      const m = data.movement(id);
      return m ? [m] : [];
    });
  }, [favorites, value, data]);

  const grouped = useMemo(
    () =>
      groupMovements(data.movements.filter((m) => matchesSearch(m, search))),
    [data.movements, search],
  );
  const exact = data.movements.some(
    (m) => m.name.toLowerCase() === search.trim().toLowerCase(),
  );

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
    setSearch("");
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-2">
        {chips.map((m) => (
          <PillButton
            key={m.id}
            selected={m.id === value}
            onClick={() => onChange(m.id)}
          >
            {m.name}
          </PillButton>
        ))}
        <PillButton
          selected={false}
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
        >
          <span className="flex items-center gap-1">
            {open ? "Close list" : "All lifts"}{" "}
            <ChevronDown
              className={`size-4 transition ${open ? "rotate-180" : ""}`}
            />
          </span>
        </PillButton>
      </div>

      {open && (
        <div className="glass flex flex-col gap-2 rounded-[26px] p-2">
          <label className="sr-only" htmlFor="movement-search">
            Search lifts
          </label>
          <input
            id="movement-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${data.movements.length} lifts or add one…`}
            className="glass-thin h-11 rounded-full px-4 text-base text-ink outline-none focus:border-accent"
          />
          <div className="flex max-h-[360px] flex-col gap-3 overflow-y-auto px-1 pb-1">
            {grouped.map(([group, items]) => (
              <div key={group} className="flex flex-col">
                <span className="px-2 pt-1 pb-1.5 text-xs font-semibold text-muted">
                  {movementGroups[group]}
                </span>
                {items.map((m) => (
                  <div
                    key={m.id}
                    className={`flex items-center rounded-[14px] ${m.id === value ? "bg-accent/20 font-semibold" : ""}`}
                  >
                    <button
                      type="button"
                      onClick={() => pick(m.id)}
                      className="flex min-h-11 flex-1 items-center px-2.5 text-left text-[15px]"
                    >
                      {m.name}
                    </button>
                    <StarButton
                      name={m.name}
                      on={isFavorite(m.id)}
                      onToggle={() => void toggleFavorite(m.id)}
                    />
                  </div>
                ))}
              </div>
            ))}
            {search.trim() && !exact && (
              <button
                type="button"
                onClick={async () =>
                  pick(await addCustomMovement(data, search))
                }
                className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-left text-[15px] font-semibold hover:bg-white/8"
              >
                <Plus className="size-4" /> Add “{search.trim()}” as a new lift
              </button>
            )}
          </div>
          <Link
            to={`${BASE}/lifts`}
            className="glass-thin flex min-h-11 items-center justify-center rounded-full text-sm font-semibold"
          >
            Manage lifts &amp; add your own
          </Link>
        </div>
      )}
    </div>
  );
}
