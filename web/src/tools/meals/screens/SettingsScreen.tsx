import { useEffect, useState } from "react";
import { CheckCircle2, KeyRound, Loader2, XCircle } from "lucide-react";
import type { AiProvider, MealsAiStatus } from "@toolbox/shared";
import { Button, SectionLabel } from "@/ui";
import { ChoiceChips, Field, inputCls } from "@/components/Chips";
import { firstName } from "@/lib/people";
import { useLists } from "@/tools/shopping/data";
import {
  aiError,
  aiStatus,
  saveAiKey,
  saveConfig,
  savePrefs,
  useConfig,
  usePrefs,
} from "../data";
import { useMeals } from "../context";
import { useRole } from "@/auth/AuthProvider";

const info: Record<
  AiProvider,
  { name: string; note: string; placeholder: string }
> = {
  gemini: {
    name: "Gemini",
    note: "Free tier: daily limits, plenty for a household. Google may use free-tier requests to improve its products. Get a key at aistudio.google.com → Get API key.",
    placeholder: "Gemini API key (AIza…)",
  },
  claude: {
    name: "Claude",
    note: "Pay as you go (not part of a Claude subscription): roughly a few cents per recipe. Get a key at console.anthropic.com → API keys.",
    placeholder: "Claude API key (sk-ant-…)",
  },
};

const dateText = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** M9 · Which AI Meals uses, the shared keys (write-only), and my default shopping list. */
export function SettingsScreen() {
  const admin = useRole() === "admin";
  const { me } = useMeals();
  const config = useConfig();
  const prefs = usePrefs(me.uid);
  const lists = useLists(me.uid);
  const [status, setStatus] = useState<MealsAiStatus | null>(null);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = (test = false) =>
    aiStatus(test)
      .then(setStatus)
      .catch((e: unknown) => setError(aiError(e)));
  useEffect(() => {
    void refresh();
  }, []);

  return (
    <div className="flex flex-col gap-3.5">
      <h1 className="text-[26px] leading-tight font-bold">Meals settings</h1>
      <SectionLabel>AI for finding and reading recipes</SectionLabel>
      {admin ? (
        <ChoiceChips
          label="AI provider"
          value={config.provider}
          onChange={(p) => {
            setStatus((s) => (s ? { ...s, provider: p, test: undefined } : s));
            void saveConfig({ provider: p });
          }}
          options={[
            { value: "gemini", label: "Gemini" },
            { value: "claude", label: "Claude" },
          ]}
        />
      ) : (
        <p className="glass rounded-[18px] px-4 py-3 text-[15px]">
          Using{" "}
          <strong>{config.provider === "claude" ? "Claude" : "Gemini"}</strong>.
          Only an admin can change the AI or its keys.
        </p>
      )}
      <p className="px-1 text-xs text-muted">
        One key works for everyone on Toolbox. Keys are stored on the server and
        can't be read back, only replaced. Your recipes, weeks and lists don't
        change when you switch.
      </p>
      {admin &&
        (["gemini", "claude"] as const).map((p) => (
          <KeyBox
            key={p}
            provider={p}
            chosen={config.provider === p}
            status={status?.[p] ?? null}
            onSave={async (key) => {
              await saveAiKey(p, key, me.name || me.email);
              await refresh();
            }}
          />
        ))}
      <Button
        variant="secondary"
        disabled={testing}
        onClick={async () => {
          setTesting(true);
          setError(null);
          await refresh(true);
          setTesting(false);
        }}
      >
        {testing && <Loader2 className="size-5 animate-spin" />} Test the AI
      </Button>
      {status?.test && (
        <p
          role="status"
          className={`glass flex items-center gap-2 rounded-[18px] px-4 py-3 text-sm font-semibold ${status.test.ok ? "" : "text-danger-ink"}`}
        >
          {status.test.ok ? (
            <CheckCircle2 className="size-5 text-accent" />
          ) : (
            <XCircle className="size-5" />
          )}
          {info[status.provider].name}: {status.test.message}
        </p>
      )}
      {error && (
        <p role="alert" className="px-1 text-sm text-danger-ink">
          {error}
        </p>
      )}

      <SectionLabel className="mt-2">Add ingredients to</SectionLabel>
      {lists.data.length ? (
        <div
          role="radiogroup"
          aria-label="Default shopping list"
          className="flex flex-wrap gap-2"
        >
          {lists.data.map((l) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={prefs.defaultListId === l.id}
              onClick={() => void savePrefs(me.uid, { defaultListId: l.id })}
              className={`h-11 rounded-full border px-4 text-sm font-semibold ${
                prefs.defaultListId === l.id
                  ? "border-white/30 bg-accent/30"
                  : "border-white/12 bg-white/5 text-ink/80"
              }`}
            >
              {l.name}
            </button>
          ))}
        </div>
      ) : (
        <p className="px-1 text-sm text-muted">
          You're not on any shopping lists yet.
        </p>
      )}
      <p className="px-1 text-xs text-muted">
        The default for “Shop for this week”; you can still pick another list
        each time.
      </p>
    </div>
  );
}

function KeyBox({
  provider,
  chosen,
  status,
  onSave,
}: {
  provider: AiProvider;
  chosen: boolean;
  status: MealsAiStatus["gemini"] | null;
  onSave: (key: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const i = info[provider];
  const open = editing || (status !== null && !status.set);
  return (
    <section
      className={`${chosen ? "glass-thick border-accent/45" : "glass"} flex flex-col gap-2.5 rounded-[22px] p-3.5`}
    >
      <div className="flex items-center gap-2">
        <KeyRound
          className={`size-5 ${chosen ? "text-accent" : "text-muted"}`}
          aria-hidden="true"
        />
        <span className="flex flex-1 flex-col">
          <span className="text-[15px] font-bold">{i.name} key</span>
          <span className="text-xs text-muted">
            {status === null
              ? "Checking…"
              : status.set
                ? `Set${status.setBy ? ` by ${firstName(status.setBy)}` : ""}${status.setAt ? ` · ${dateText(status.setAt)}` : ""}`
                : "Not set"}
          </span>
        </span>
        {status?.set && !editing && (
          <Button
            variant="secondary"
            className="h-11 px-4"
            onClick={() => setEditing(true)}
          >
            Replace key
          </Button>
        )}
      </div>
      {open && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!key.trim()) return;
            setBusy(true);
            await onSave(key);
            setKey("");
            setEditing(false);
            setBusy(false);
          }}
          className="flex items-center gap-2"
        >
          <Field label={`${i.name} API key`} className="flex-1">
            <input
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={i.placeholder}
              autoComplete="off"
              className={inputCls}
            />
          </Field>
          <Button type="submit" className="h-12" disabled={busy || !key.trim()}>
            Save
          </Button>
        </form>
      )}
      <p className="text-xs text-muted">{i.note}</p>
    </section>
  );
}
