import { useState } from "react";
import { parseList, type PatternDef, type PatternParams as Params } from "../lib/patterns";
import { formatNumber } from "../lib/units";

/** Editable numbers for a pattern (sets, reps, %…). Lists are typed like "3/2/1". */
export function PatternParams({
  def,
  value,
  onChange,
}: {
  def: PatternDef;
  value: Params;
  onChange: (p: Params) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {def.fields.map((f) => (
        <Field
          key={`${def.id}.${f.key}`}
          label={f.label}
          list={f.kind === "list" || f.kind === "percentList"}
          suffix={f.kind === "percent" || f.kind === "percentList" ? "%" : ""}
          value={value[f.key] ?? def.defaults[f.key] ?? 0}
          onChange={(v) => onChange({ ...value, [f.key]: v })}
        />
      ))}
    </div>
  );
}

function Field({
  label,
  list,
  suffix,
  value,
  onChange,
}: {
  label: string;
  list: boolean;
  suffix: string;
  value: number | number[];
  onChange: (v: number | number[]) => void;
}) {
  const shown = Array.isArray(value) ? value.map((x) => formatNumber(x)).join("/") : formatNumber(value);
  // Keep what's typed (e.g. "3/2/") until it parses; the parent only sees valid values.
  const [text, setText] = useState(shown);
  const id = `pp-${label.replace(/\W+/g, "-")}`;
  return (
    <label
      htmlFor={id}
      className="glass-thin flex min-w-0 flex-col gap-0.5 rounded-2xl px-3 py-2 focus-within:border-accent"
    >
      <span className="text-xs font-semibold text-muted">{label}</span>
      <span className="flex items-baseline gap-1">
        <input
          id={id}
          inputMode={list ? "text" : "decimal"}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (list) {
              const l = parseList(e.target.value);
              if (l.length) onChange(l);
            } else {
              const n = parseFloat(e.target.value);
              if (Number.isFinite(n)) onChange(n);
            }
          }}
          className="w-full min-w-0 bg-transparent text-[17px] font-bold outline-none focus-visible:outline-none"
        />
        {suffix && <span className="text-sm text-muted">{suffix}</span>}
      </span>
    </label>
  );
}
