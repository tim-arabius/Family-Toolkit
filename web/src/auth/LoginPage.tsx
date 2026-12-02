import { useState } from "react";
import { Navigate, useLocation } from "react-router";
import { CircleAlert, Lock } from "lucide-react";
import { useAuth } from "./AuthProvider";
import { FullScreenSpinner } from "@/components/FullScreenSpinner";
import { tools } from "@/tools/registry";
import { toolAccent } from "@/tools/types";
import { AccentScope, BrandMark, ToolTile, Wallpaper } from "@/ui";

/** The install's name (the installer sets VITE_APP_NAME). */
export const appName: string = import.meta.env.VITE_APP_NAME || "Toolbox";

/** 3×3 cluster: the logo in the middle, your tools around it, glass slots for tools to come. */
function ToolCluster() {
  const around = tools.slice(0, 8);
  const slots = [0, 1, 2, 3, null, 4, 5, 6, 7] as const;
  return (
    <div aria-hidden="true" className="grid w-[220px] grid-cols-3 justify-items-center gap-3.5 self-center">
      {slots.map((slot, i) => {
        if (slot === null) return <BrandMark key={i} size={64} />;
        const tool = around[slot];
        if (!tool) return <span key={i} className="glass-thin size-16 rounded-tile" />;
        return (
          <AccentScope key={i} accent={toolAccent(tool)} className="contents">
            <ToolTile icon={tool.icon} />
          </AccentScope>
        );
      })}
    </div>
  );
}

export function GoogleG() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9h-4v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 0 1 0-4.7V6.6h-4a12 12 0 0 0 0 10.8l4-3z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8z" />
    </svg>
  );
}

export function LoginPage() {
  const { state, signIn } = useAuth();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (state.status === "loading") return <FullScreenSpinner />;
  if (state.status === "signed-in") {
    const from = (location.state as { from?: string } | null)?.from ?? "/";
    return <Navigate to={from} replace />;
  }

  const handleSignIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const problem =
    state.status === "denied"
      ? `${state.email ?? "This account"} isn’t on this ${appName}. Ask whoever set it up to add this email in Settings → People, or sign in with the Google account they added.`
      : error;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pt-[calc(84px+env(safe-area-inset-top))] pb-[calc(24px+env(safe-area-inset-bottom))]">
      <Wallpaper />
      <ToolCluster />

      <div className="mt-13 flex flex-col items-center gap-2.5 px-2 text-center">
        <h1 className="text-[40px] leading-none font-bold tracking-[-0.03em]">{appName}</h1>
        <p className="max-w-[300px] text-[17px] leading-snug text-muted">
          Your private set of tools: workouts, to-dos, trips and more, in one place.
        </p>
      </div>

      <div className="flex-1" />

      <div className="glass-thick flex flex-col gap-4 rounded-panel p-5">
        {problem && (
          <div role="alert" className="flex items-start gap-3 rounded-[20px] border border-red-300/35 bg-danger/16 px-4 py-3.5">
            <CircleAlert className="mt-px size-5 shrink-0 text-red-300" />
            <p className="text-[15px] leading-snug text-red-100">{problem}</p>
          </div>
        )}
        <button
          type="button"
          onClick={handleSignIn}
          disabled={busy}
          className="flex h-14 items-center justify-center gap-3 rounded-full bg-white text-[17px] font-semibold text-ground shadow-[inset_0_-1px_0_rgb(0_0_0/0.08),0_6px_18px_rgb(0_0_0/0.25)] transition active:scale-[0.98] disabled:opacity-60"
        >
          <GoogleG />
          {busy ? "Signing in…" : state.status === "denied" ? "Use another Google account" : "Continue with Google"}
        </button>
        <p className="flex items-center justify-center gap-2 text-[13px] text-muted">
          <Lock className="size-3.5" aria-hidden="true" />
          Private: only approved accounts can sign in
        </p>
      </div>
    </main>
  );
}
