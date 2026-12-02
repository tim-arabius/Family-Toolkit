import { firstName } from "../model";
import { Avatar } from "./Avatar";

export interface Person {
  uid: string;
  name: string;
}

/** Chips to pick one or more people. `single` = radio behaviour. */
export function PeoplePicker({
  label,
  people,
  value,
  onChange,
  single = false,
  order,
}: {
  label: string;
  people: Person[];
  value: string[];
  onChange: (uids: string[]) => void;
  single?: boolean;
  order?: string[];
}) {
  const all = people.length > 1 && !single;
  return (
    <div role={single ? "radiogroup" : "group"} aria-label={label} className="flex flex-wrap gap-2">
      {people.map((p) => {
        const on = value.includes(p.uid);
        return (
          <button
            key={p.uid}
            type="button"
            role={single ? "radio" : "checkbox"}
            aria-checked={on}
            onClick={() => onChange(single ? [p.uid] : on ? value.filter((v) => v !== p.uid) : [...value, p.uid])}
            className={`flex h-10 items-center gap-2 rounded-full border pr-4 pl-1.5 text-sm font-semibold transition ${
              on ? "border-white/30 bg-accent/30" : "border-white/12 bg-white/5 text-ink/80"
            }`}
          >
            <Avatar uid={p.uid} name={p.name} order={order} size={26} />
            {firstName(p.name)}
          </button>
        );
      })}
      {all && (
        <button
          type="button"
          onClick={() => onChange(value.length === people.length ? [] : people.map((p) => p.uid))}
          className="h-10 rounded-full border border-white/12 bg-white/5 px-4 text-sm font-semibold text-ink/80"
        >
          {value.length === people.length ? "None" : "Everyone"}
        </button>
      )}
    </div>
  );
}
