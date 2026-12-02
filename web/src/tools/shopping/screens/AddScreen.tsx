import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { Check, Clock, Plus, Repeat, Search } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { SectionLabel } from "@/ui";
import { amountText, displayName, itemKey, matchSuggestions, parseQuickAdd } from "@toolbox/shared";
import { primaryLink } from "@/components/links";
import { addItem, queueAddedNotify, remembered, saveStaple } from "../data";
import { BASE } from "../model";
import { useListCtx } from "../listContext";

/**
 * S3 · Quick add. Type a few letters: things you've bought before come first with their usual
 * amount. Stays open for adding several in a row. "?staple=1" makes what you add a weekly staple.
 */
export function AddScreen() {
  const user = useUser();
  const [params] = useSearchParams();
  const asStaple = params.get("staple") === "1";
  const { list, items, staples, history } = useListCtx();
  const [text, setText] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const base = `${BASE}/l/${list.id}`;

  const stapleKeys = new Set(staples.map((s) => s.id));
  const onList = new Set(items.filter((i) => i.status === "need").map((i) => i.key));
  const pool = [
    ...history.map((h) => ({ id: h.id, name: h.name, count: h.count, qty: h.qty, unit: h.unit })),
    ...staples.map((s) => ({ id: s.id, name: s.name, count: 0, qty: s.qty, unit: s.unit })),
  ];
  const parsed = parseQuickAdd(text);
  const matches = matchSuggestions(parsed.name, pool);
  const usual = [...history]
    .filter((h) => !onList.has(h.id))
    .sort((a, b) => (stapleKeys.has(b.id) ? 1 : 0) - (stapleKeys.has(a.id) ? 1 : 0) || b.count - a.count)
    .slice(0, 6);

  const add = async (rawName: string, qty: number | null, unit: string) => {
    const name = displayName(rawName);
    if (!name) return;
    const r = remembered(name, history, staples);
    const res = await addItem(list.id, user.uid, items, {
      name,
      qty: qty ?? r.qty,
      unit: qty !== null ? unit : r.unit,
      aisle: r.aisle ?? undefined,
    });
    if (asStaple && !stapleKeys.has(itemKey(name))) {
      await saveStaple(list.id, {
        name,
        qty: qty ?? r.qty,
        unit: qty !== null ? unit : r.unit,
        note: "",
        aisle: r.aisle ?? "other",
      });
    }
    if (res === "exists") setMsg(`${name} is already on the list.`);
    else {
      setMsg(null);
      setAdded((a) => [name, ...a.filter((x) => x !== name)]);
      queueAddedNotify(list.id, name);
    }
    setText("");
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (parsed.name) void add(parsed.name, parsed.qty, parsed.unit);
  };

  return (
    <div className="flex flex-col gap-3.5">
      <form
        onSubmit={submit}
        className="glass-thick flex min-h-[54px] items-center gap-2.5 rounded-full border-accent/70 pr-2 pl-[18px]"
      >
        <Search className="size-5 shrink-0 text-muted" aria-hidden="true" />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label={asStaple ? "New staple" : "Item"}
          placeholder={asStaple ? "New staple, e.g. 2 L milk" : "e.g. 2 milk, 1 kg rice"}
          autoFocus
          enterKeyHint="done"
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[17px] font-semibold outline-none placeholder:text-placeholder"
        />
        <button
          type="submit"
          disabled={!parsed.name}
          className="min-h-10 rounded-full bg-accent px-4 text-sm font-bold text-on-accent disabled:opacity-50"
        >
          Add
        </button>
      </form>
      {msg && (
        <p role="status" className="px-1 text-sm text-muted">
          {msg}
        </p>
      )}

      {parsed.name && (
        <ul className="glass rounded-[22px] py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
          {matches.map((m) => {
            const isStaple = stapleKeys.has(m.id);
            return (
              <li key={m.id} className="mx-1">
                <button
                  type="button"
                  onClick={() => void add(m.name, parsed.qty, parsed.unit)}
                  className="flex min-h-14 w-full items-center gap-3 px-3 py-1.5 text-left"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/8 text-accent">
                    {isStaple ? <Repeat className="size-4" /> : <Clock className="size-4" />}
                  </span>
                  <span className="flex flex-1 flex-col gap-0.5">
                    <span className="text-base font-semibold">{m.name}</span>
                    <span className="text-xs text-muted">
                      {[
                        parsed.qty !== null ? amountText(parsed.qty, parsed.unit) : amountText(m.qty, m.unit),
                        m.count ? `bought ${m.count} time${m.count === 1 ? "" : "s"}` : "",
                        isStaple ? "a weekly staple" : "",
                        onList.has(m.id) ? "already on the list" : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  {onList.has(m.id) ? <Check className="size-5 text-muted" /> : <Plus className="size-5 text-accent" />}
                </button>
              </li>
            );
          })}
          {!matches.some((m) => m.id === itemKey(parsed.name)) && (
            <li className="mx-1">
              <button
                type="button"
                onClick={() => void add(parsed.name, parsed.qty, parsed.unit)}
                className="flex min-h-14 w-full items-center gap-3 px-3 py-1.5 text-left"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/8 text-accent">
                  <Plus className="size-4" />
                </span>
                <span className="flex flex-1 flex-col gap-0.5">
                  <span className="text-base font-semibold">Add “{displayName(parsed.name)}”</span>
                  <span className="text-xs text-muted">
                    {[amountText(parsed.qty, parsed.unit), "new: it finds its own aisle, and you can move it"]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </button>
            </li>
          )}
        </ul>
      )}

      {added.length > 0 && (
        <p className="flex flex-wrap items-center gap-1.5 px-1 text-sm text-muted">
          <Check className="size-4 text-emerald" aria-hidden="true" /> Added {added.slice(0, 4).join(", ")}
          {added.length > 4 ? ` and ${added.length - 4} more` : ""}
        </p>
      )}

      {!parsed.name && usual.length > 0 && (
        <section className="flex flex-col gap-2">
          <SectionLabel>Usually bought, not on the list</SectionLabel>
          <div className="grid grid-cols-3 gap-2">
            {usual.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => void add(h.name, null, "")}
                className="flex min-h-16 flex-col items-start justify-center gap-0.5 rounded-[18px] border border-white/12 bg-white/6 px-3 py-2 text-left text-sm font-semibold"
              >
                <span className="line-clamp-2">{h.name}</span>
                <span className="text-[11px] font-medium text-muted">
                  {stapleKeys.has(h.id) ? "staple" : `${h.count}×`}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <Link to={asStaple ? `${base}/staples` : base} className={primaryLink}>
        Done
      </Link>
      <p className="px-1 text-xs text-muted">
        Type an amount with the name ("2 milk", "rice 5kg"). Anything you've bought before comes up first, with the
        usual amount, and goes to the aisle you last put it in.
      </p>
    </div>
  );
}
