import { Link } from "react-router";
import { AlertTriangle, BellRing, IdCard, Plus } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { AccentScope, EmptyState, ToolTile } from "@/ui";
import { useWallet } from "../data";
import { BASE, docTypeLabels, firstName } from "../model";
import { TravelNav } from "../components/TravelNav";
import { Avatar } from "../components/Avatar";
import { ExpiryBadge, expiryTone } from "../components/Expiry";
import { primaryLink } from "../components/links";

/** Reusable documents for you and your household, with expiry status and alerts. */
export function WalletScreen() {
  const user = useUser();
  const { data, loading } = useWallet(user.uid);
  const withTone = data.map((w) => ({ w, e: expiryTone(w.expiresOn) }));
  const alerts = withTone
    .filter(({ e }) => e.tone === "bad" || (e.tone === "warn" && e.days !== null && e.days <= 183))
    .sort((a, b) => (a.e.days ?? 0) - (b.e.days ?? 0));

  const holders = new Map<string, string>();
  for (const w of data) holders.set(w.holderUid, w.holderName);
  const order = [user.uid, ...[...holders.keys()].filter((u) => u !== user.uid)];

  return (
    <div className="flex flex-col gap-4">
      <TravelNav />
      <p className="px-1 text-sm text-muted">
        Documents you use again and again. Attach them to any trip; you'll get reminders before they expire.
      </p>

      {alerts.map(({ w, e }) => (
        <Link
          key={w.id}
          to={`${BASE}/wallet/${w.id}`}
          className={`flex items-center gap-2.5 rounded-[18px] border px-3.5 py-3 ${e.tone === "bad" ? "border-danger/40 bg-danger/12" : "border-amber/35 bg-amber/12"}`}
        >
          {e.tone === "bad" ? (
            <AlertTriangle className="size-[18px] shrink-0 text-danger" />
          ) : (
            <BellRing className="size-[18px] shrink-0 text-amber" />
          )}
          <span className="flex-1 text-sm">
            {w.holderUid === user.uid ? "Your" : `${firstName(w.holderName)}'s`} {w.name}:{" "}
            <strong>{e.text.toLowerCase()}</strong>
          </span>
        </Link>
      ))}

      {!loading && data.length === 0 && (
        <EmptyState icon={IdCard} title="Wallet is empty">
          Add passports, residency, multi-entry visas and licences once, then attach them to trips.
        </EmptyState>
      )}

      {order
        .filter((uid) => holders.has(uid))
        .map((uid) => (
          <section key={uid} className="flex flex-col gap-2">
            <h2 className="flex items-center gap-2 px-1 text-[15px] font-bold">
              <Avatar uid={uid} name={holders.get(uid) ?? ""} order={order} size={26} />{" "}
              {uid === user.uid ? "You" : firstName(holders.get(uid) ?? "")}
            </h2>
            <ul className="glass rounded-[24px] py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
              {withTone
                .filter(({ w }) => w.holderUid === uid)
                .sort((a, b) => (a.e.days ?? 1e9) - (b.e.days ?? 1e9))
                .map(({ w }) => (
                  <li key={w.id} className="mx-1">
                    <Link to={`${BASE}/wallet/${w.id}`} className="flex items-center gap-3 px-3 py-2.5">
                      <AccentScope accent="sky" className="contents">
                        <ToolTile icon={IdCard} size="sm" />
                      </AccentScope>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-[15px] font-semibold">{w.name}</span>
                        <span className="truncate text-xs text-muted">
                          {[docTypeLabels[w.type], w.country, w.number ? `ends ${w.number.slice(-4)}` : ""]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <ExpiryBadge expiresOn={w.expiresOn} />
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
        ))}

      <Link to={`${BASE}/wallet/new`} className={primaryLink}>
        <Plus className="size-5" /> Add to wallet
      </Link>
    </div>
  );
}
