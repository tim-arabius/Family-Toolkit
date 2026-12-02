import { useMemo, useState } from "react";
import { Link } from "react-router";
import { collection, deleteDoc, doc, limit, orderBy, query } from "firebase/firestore";
import { Check, Copy, Sparkles } from "lucide-react";
import { mcpGrantSchema, mcpLogSchema, paths } from "@toolbox/shared";
import { db } from "@/firebase";
import { useLiveQuery, zodConverter } from "@/lib/firestore";
import { Button, SectionLabel } from "@/ui";

const ago = (t: number, now: number) => {
  const m = Math.round((now - t) / 60_000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
};
const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** C3 · Settings: assistants connected to Toolbox (Disconnect), what they changed, and how to connect Claude. */
export function ConnectedAssistants({ uid }: { uid: string }) {
  const [now] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);
  const grants = useLiveQuery(
    useMemo(() => collection(db, `${paths.user(uid)}/mcpGrants`).withConverter(zodConverter(mcpGrantSchema)), [uid]),
  );
  const log = useLiveQuery(
    useMemo(
      () =>
        query(
          collection(db, `${paths.user(uid)}/mcpLog`).withConverter(zodConverter(mcpLogSchema)),
          orderBy("at", "desc"),
          limit(8),
        ),
      [uid],
    ),
  );
  const url = `${window.location.origin}/mcp`;
  const sorted = [...grants.data].sort((a, b) => (b.lastUsedAt ?? b.createdAt) - (a.lastUsedAt ?? a.createdAt));

  return (
    <>
      <section className="flex flex-col gap-2.5">
        <SectionLabel>Connected assistants</SectionLabel>
        {sorted.length === 0 ? (
          <p className="px-1 text-[15px] text-muted">Nothing connected yet.</p>
        ) : (
          sorted.map((g) => (
            <div key={g.id} className="glass-thick flex flex-col gap-3 rounded-[22px] p-3.5">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-[13px]"
                  style={{ background: "#D97757" }}
                >
                  <Sparkles className="size-5 text-white" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-base font-bold">{/claude/i.test(g.clientName) ? "Claude" : g.clientName}</span>
                  <span className="text-[13px] text-muted">
                    Connected {day(g.createdAt)}
                    {g.lastUsedAt ? ` · last used ${ago(g.lastUsedAt, now)}` : ""}
                  </span>
                </span>
              </div>
              <Button variant="danger" className="h-11" onClick={() => void deleteDoc(doc(db, `${paths.user(uid)}/mcpGrants/${g.id}`))}>
                Disconnect
              </Button>
            </div>
          ))
        )}
        {sorted.length > 0 && (
          <p className="px-1 text-xs text-muted">
            One line per connection (each phone or computer you connect from). Disconnecting stops it straight away.
          </p>
        )}
      </section>

      {log.data.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <SectionLabel>Recent changes by Claude</SectionLabel>
          <ul className="glass rounded-[22px] px-1 py-0.5 [&>li+li]:border-t [&>li+li]:border-hairline">
            {log.data.map((e) => {
              const body = (
                <>
                  <span className="text-sm font-semibold">{e.text}</span>
                  <span className="text-xs text-muted">{[e.where, ago(e.at, now)].filter(Boolean).join(" · ")}</span>
                </>
              );
              return (
                <li key={e.id}>
                  {e.link ? (
                    <Link to={e.link} className="flex min-h-12 flex-col justify-center gap-0.5 px-3 py-2">
                      {body}
                    </Link>
                  ) : (
                    <div className="flex min-h-12 flex-col justify-center gap-0.5 px-3 py-2">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="px-1 text-xs text-muted">Things Claude adds also show “by Claude” where they appear.</p>
        </section>
      )}

      <section className="flex flex-col gap-2.5">
        <SectionLabel>Connect Claude</SectionLabel>
        <div className="glass flex flex-col gap-3 rounded-[22px] p-3.5">
          <div className="flex items-center gap-2 rounded-[16px] border border-white/10 bg-black/25 py-1 pr-1 pl-3.5">
            <code className="min-w-0 flex-1 truncate font-mono text-sm font-semibold text-accent">{url}</code>
            <button
              type="button"
              aria-label="Copy link"
              onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true))}
              className="glass-thin flex size-11 items-center justify-center rounded-[12px]"
            >
              {copied ? <Check className="size-[18px] text-accent" /> : <Copy className="size-[18px]" />}
            </button>
          </div>
          <ol className="flex flex-col gap-2.5">
            {[
              <>
                On claude.ai (computer or phone browser): <strong>Settings → Connectors → Add custom connector</strong>
              </>,
              <>
                Name it <strong>Toolbox</strong>, paste the link, then <strong>Add</strong>
              </>,
              <>
                Tap <strong>Connect</strong> and sign in with Google here. It then works in the Claude app on your phone
                too.
              </>,
            ].map((t, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-[13px] font-bold text-on-accent">
                  {i + 1}
                </span>
                <span className="text-sm leading-snug">{t}</span>
              </li>
            ))}
          </ol>
        </div>
        <p className="px-1 text-xs text-muted">
          Then just ask: “Plan dinners for next week and put the shopping on Weekly shop.”
        </p>
      </section>
    </>
  );
}
