import { useMemo, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { Button, IconButton, SectionLabel, TextField } from "@/ui";
import { addCustomMovement, useFavorites, useLifting } from "../data";
import {
  groupMovements,
  matchesSearch,
  movementGroupKeys,
  movementGroups,
  type Movement,
  type MovementGroup,
} from "../lib/movements";
import { PillButton } from "../components/PillButton";
import { StarButton } from "../components/StarButton";
import { fmtW } from "../format";

/** Browse every lift, star favorites, and add or remove your own. */
export function LiftsScreen() {
  const data = useLifting();
  const { favorites, isFavorite, toggleFavorite } = useFavorites();
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [group, setGroup] = useState<MovementGroup>("clean");
  const [message, setMessage] = useState<string | null>(null);

  const visible = useMemo(
    () => data.movements.filter((m) => matchesSearch(m, search)),
    [data.movements, search],
  );
  const favList = favorites.flatMap((id) => {
    const m = data.movement(id);
    return m && matchesSearch(m, search) ? [m] : [];
  });
  const customIds = new Set(data.settings.customMovements.map((m) => m.id));
  const logged = new Set(data.entries.map((e) => e.movementId));

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const existed = data.movements.some(
      (m) => m.name.toLowerCase() === name.trim().toLowerCase(),
    );
    await addCustomMovement(data, name, group);
    setMessage(
      existed
        ? `${name.trim()} is already in the list; it's now a favorite.`
        : `Added ${name.trim()} to favorites.`,
    );
    setName("");
  };

  const remove = (m: Movement) => {
    if (
      logged.has(m.id) &&
      !confirm(
        `${m.name} has logged lifts. Remove it from the list anyway? Your history is kept.`,
      )
    )
      return;
    void data.updateSettings({
      customMovements: data.settings.customMovements.filter(
        (c) => c.id !== m.id,
      ),
      favorites: favorites.filter((f) => f !== m.id),
    });
  };

  const row = (m: Movement) => {
    const rec = data.records.get(m.id);
    return (
      <li key={m.id} className="mx-1 flex items-center gap-1 pr-1 pl-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-2.5">
          <span className="text-base font-medium">{m.name}</span>
          <span className="truncate text-xs text-muted">
            {rec
              ? `Heaviest ${fmtW(rec.heaviest.weightKg, data.unitFor(m.id))}`
              : "Not logged yet"}
            {m.aliases?.length ? ` · aka ${m.aliases.join(", ")}` : ""}
          </span>
        </div>
        {customIds.has(m.id) && (
          <IconButton
            label={`Remove ${m.name}`}
            variant="bare"
            onClick={() => remove(m)}
          >
            <Trash2 className="size-[18px]" />
          </IconButton>
        )}
        <StarButton
          name={m.name}
          on={isFavorite(m.id)}
          onToggle={() => void toggleFavorite(m.id)}
        />
      </li>
    );
  };

  const list = (items: Movement[]) => (
    <ul className="glass rounded-[26px] py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
      {items.map(row)}
    </ul>
  );

  return (
    <div className="flex flex-col gap-4">
      <TextField
        label="Search lifts"
        hideLabel
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={`Search ${data.movements.length} lifts…`}
      />

      <form
        onSubmit={add}
        className="glass flex flex-col gap-3 rounded-card p-4"
      >
        <h2 className="text-[15px] font-bold">Add a lift</h2>
        <div className="flex items-end gap-2">
          <TextField
            label="Lift name"
            hideLabel
            className="flex-1"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Tall clean"
            maxLength={60}
          />
          <Button type="submit" disabled={!name.trim()}>
            Add
          </Button>
        </div>
        <div
          role="radiogroup"
          aria-label="Group"
          className="flex flex-wrap gap-1.5"
        >
          {movementGroupKeys.map((g) => (
            <PillButton
              key={g}
              role="radio"
              aria-checked={group === g}
              selected={group === g}
              onClick={() => setGroup(g)}
              small
            >
              {movementGroups[g]}
            </PillButton>
          ))}
        </div>
        <span role="status" className="text-xs text-muted">
          {message ?? "New lifts are added to your favorites."}
        </span>
      </form>

      {favList.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <SectionLabel>Favorites</SectionLabel>
          {list(favList)}
        </section>
      )}

      {groupMovements(visible).map(([g, items]) => (
        <section key={g} className="flex flex-col gap-2.5">
          <SectionLabel>{movementGroups[g]}</SectionLabel>
          {list(items)}
        </section>
      ))}

      {visible.length === 0 && (
        <p className="px-1 text-[15px] text-muted">
          No lifts match “{search}”. Add it above.
        </p>
      )}
    </div>
  );
}
