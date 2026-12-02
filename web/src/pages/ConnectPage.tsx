import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { signOut } from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { ArrowLeftRight, Ban, Dumbbell, Loader2, Lock, Plane, ShoppingCart, Sparkles, CookingPot, X } from "lucide-react";
import type { McpConsentRequest, McpConsentResponse } from "@toolbox/shared";
import { auth, functions } from "@/firebase";
import { useAuth } from "@/auth/AuthProvider";
import { GoogleG } from "@/auth/LoginPage";
import { Avatar } from "@/components/Avatar";
import { BrandMark, Button, Wallpaper } from "@/ui";

const consent = (req: McpConsentRequest) =>
  httpsCallable<McpConsentRequest, McpConsentResponse>(functions, "mcpConsent")(req).then((r) => r.data);

/** Claude's mark beside Toolbox's (Claude's brand colour, not an app accent). */
function Marks() {
  return (
    <div aria-hidden="true" className="flex items-center justify-center gap-3.5 pt-6">
      <span className="flex size-14 items-center justify-center rounded-[18px]" style={{ background: "#D97757" }}>
        <Sparkles className="size-7 text-white" />
      </span>
      <ArrowLeftRight className="size-5 text-muted" />
      <BrandMark size={56} />
    </div>
  );
}

const shell = (children: React.ReactNode) => (
  <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-5 pt-[calc(24px+env(safe-area-inset-top))] pb-[calc(24px+env(safe-area-inset-bottom))]">
    <Wallpaper />
    <Marks />
    {children}
  </main>
);

/**
 * C1/C2 · Where Claude sends you to connect: sign in with Google (approved accounts only), then
 * allow. The sign-in endpoints (functions/src/mcp/oauth.ts) send the browser here with ?r=…
 */
export default function ConnectPage() {
  const { state, signIn } = useAuth();
  const requestId = useSearchParams()[0].get("r") ?? "";
  const [info, setInfo] = useState<{ clientName: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"allow" | "deny" | "signin" | null>(null);
  const signedIn = state.status === "signed-in";

  useEffect(() => {
    if (!signedIn || !requestId) return;
    consent({ requestId, action: "info" })
      .then((r) => setInfo({ clientName: r.clientName }))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [signedIn, requestId]);

  if (!requestId)
    return shell(
      <p role="alert" className="glass rounded-[20px] p-4 text-center">
        Open this from Claude: Settings → Connectors → Toolbox → Connect.
      </p>,
    );
  if (state.status === "loading") return shell(<Loader2 className="mx-auto mt-10 size-8 animate-spin text-muted" />);

  if (!signedIn) {
    return shell(
      <>
        <h1 className="mt-2 text-center text-[26px] font-bold tracking-[-0.02em]">Connect Claude to Toolbox</h1>
        <p className="text-center text-[15px] text-muted">Sign in with the Google account you use for Toolbox.</p>
        {state.status === "denied" && (
          <div role="alert" className="glass flex gap-2.5 rounded-[20px] border-red-300/45 p-3.5">
            <Ban className="size-5 shrink-0 text-red-300" />
            <span className="flex flex-col gap-1">
              <span className="text-[15px] font-semibold">{state.email ?? "That account"} can't use Toolbox</span>
              <span className="text-[13px] text-muted">Only approved accounts can connect. Try another Google account.</span>
            </span>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-danger-ink">{error}</p>}
        <button
          type="button"
          disabled={busy === "signin"}
          onClick={async () => {
            setBusy("signin");
            setError(null);
            try {
              await signIn();
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
            } finally {
              setBusy(null);
            }
          }}
          className="mt-3 flex h-14 items-center justify-center gap-3 rounded-full bg-white text-[17px] font-semibold text-ground transition active:scale-[0.98] disabled:opacity-60"
        >
          <GoogleG /> {busy === "signin" ? "Signing in…" : state.status === "denied" ? "Use another account" : "Continue with Google"}
        </button>
      </>,
    );
  }

  const user = state.user;
  const who = info?.clientName && !/claude/i.test(info.clientName) ? info.clientName : "Claude";
  const answer = async (action: "allow" | "deny") => {
    setBusy(action);
    setError(null);
    try {
      const r = await consent({ requestId, action });
      if (r.redirect) window.location.assign(r.redirect);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };
  const rows = [
    [Plane, "Travel", "See and add trips, flights, lodging, to-dos, documents and your wallet, including document numbers"],
    [CookingPot, "Meals", "Plan weeks, add recipes, and send a week's shopping to a list"],
    [ShoppingCart, "Shopping", "Add, tick off and remove items on your lists"],
    [Dumbbell, "Lifting", "See your workouts and PRs, and log lifts"],
    [X, "Delete single things", "A flight, a meal, a list item. Not whole trips, weeks or lists"],
  ] as const;

  return shell(
    <>
      <h1 className="mt-1 text-center text-[26px] leading-tight font-bold tracking-[-0.02em]">
        Allow {who} to use your Toolbox?
      </h1>
      <div className="glass flex items-center gap-3 rounded-[20px] py-2 pr-2 pl-3.5">
        <Avatar uid={user.uid} name={user.displayName ?? user.email ?? "?"} size={36} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[15px] font-semibold">{user.displayName || user.email}</span>
          <span className="truncate text-[13px] text-muted">{user.email}</span>
        </span>
        <button type="button" onClick={() => void signOut(auth)} className="h-11 px-2 text-sm font-semibold text-accent">
          Not you?
        </button>
      </div>
      <section className="flex flex-col gap-1.5">
        <h2 className="px-1 text-[13px] font-semibold text-muted">{who} will be able to, as you</h2>
        <ul className="glass rounded-[22px] px-3.5 py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
          {rows.map(([Icon, title, sub]) => (
            <li key={title} className="flex gap-3 py-3">
              <Icon className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
              <span className="flex flex-col gap-0.5">
                <span className="text-[15px] font-semibold">{title}</span>
                <span className="text-[13px] leading-snug text-muted">{sub}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <p className="flex gap-2 px-1 text-[13px] leading-snug text-muted">
        <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        Only what you can already see. It can't read API keys or other people's private data, and you can disconnect
        it any time in Settings.
      </p>
      {error && (
        <p role="alert" className="glass rounded-[18px] px-4 py-3 text-sm text-danger-ink">
          {error}
        </p>
      )}
      <Button className="h-14 text-[17px] font-bold" disabled={!info || !!busy} onClick={() => void answer("allow")}>
        {busy === "allow" && <Loader2 className="size-5 animate-spin" />} Allow
      </Button>
      <Button variant="secondary" disabled={!info || !!busy} onClick={() => void answer("deny")}>
        Cancel
      </Button>
    </>,
  );
}
