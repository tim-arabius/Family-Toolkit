import { useEffect, useState, type FormEvent } from "react";
import { arrayUnion, getDocs, query, updateDoc, where } from "firebase/firestore";
import { Check, ExternalLink, KeyRound, Loader2 } from "lucide-react";
import { useRole, useUser } from "@/auth/AuthProvider";
import type { FlightLookupStatus } from "@toolbox/shared";
import { Button, SectionLabel } from "@/ui";
import { fetchLookupStatus, rawWalletDoc, saveLookupKey, useDirectory, useTravelPrefs, walletCol } from "../data";
import { Field, inputCls } from "../components/Chips";
import { PeoplePicker } from "../components/PeoplePicker";
import { TravelNav } from "../components/TravelNav";

/** Flight lookup key (write-only) and household: who can see and add to your wallet. */
export function TravelSettingsScreen() {
  const user = useUser();
  const admin = useRole() === "admin";
  const [prefs, setPrefs] = useTravelPrefs(user.uid);
  const directory = useDirectory().filter((p) => p.uid !== user.uid);
  const [key, setKey] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [keyMsg, setKeyMsg] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState<number | null>(null);
  // The key is shared by everyone, so its status comes from the server, not from your prefs.
  const [status, setStatus] = useState<FlightLookupStatus | null>(null);
  const [statusRev, setStatusRev] = useState(0);
  useEffect(() => {
    let live = true;
    fetchLookupStatus()
      .then((s) => live && setStatus(s))
      .catch(() => live && setStatus(null));
    return () => {
      live = false;
    };
  }, [statusRev]);

  const onKey = async (e: FormEvent) => {
    e.preventDefault();
    if (!key.trim()) return;
    setSavingKey(true);
    setKeyMsg(null);
    try {
      await saveLookupKey(key, user.displayName ?? user.email ?? "");
      setKey("");
      setKeyMsg("Saved for everyone. Try a flight lookup when adding a flight.");
      setStatusRev((r) => r + 1);
    } catch (err) {
      setKeyMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingKey(false);
    }
  };

  const applyToExisting = async () => {
    setApplying(true);
    try {
      const mine = await getDocs(query(walletCol(), where("viewerUids", "array-contains", user.uid)));
      const owned = mine.docs.filter((d) => d.data()?.ownerUid === user.uid);
      await Promise.all(
        owned.map((d) =>
          updateDoc(rawWalletDoc(d.id), {
            viewerUids: arrayUnion(...prefs.householdUids),
          }),
        ),
      );
      setApplied(owned.length);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <TravelNav />

      <section className="glass flex flex-col gap-3 rounded-[26px] p-4">
        <h2 className="flex items-center gap-2 text-[17px] font-bold">
          <KeyRound className="size-5" /> Flight lookup
        </h2>
        <p className="text-sm text-muted">
          Uses AeroDataBox (free tier on RapidAPI). One key works for everyone using Toolbox. It's stored on the server
          and can't be read back from the app, only replaced.
        </p>
        <p className="text-sm font-semibold">
          {status === null
            ? "Checking…"
            : status.set
              ? `Set${status.updatedBy ? ` by ${status.updatedBy.split(" ")[0]}` : ""}${
                  status.updatedAt
                    ? ` on ${new Date(status.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`
                    : ""
                }. Nobody else needs to add one.`
              : "No key yet: flight lookup won't work until someone adds one."}
        </p>
        {admin ? (
          <form onSubmit={onKey} className="flex flex-col gap-2.5">
            <Field label={status?.set ? "Replace key" : "RapidAPI key"}>
              <input
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="Paste X-RapidAPI-Key"
                autoComplete="off"
                spellCheck={false}
                className={inputCls}
              />
            </Field>
            <Button type="submit" disabled={!key.trim() || savingKey}>
              {savingKey ? <Loader2 className="size-5 animate-spin" /> : "Save key"}
            </Button>
            {keyMsg && (
              <p role="status" className="text-sm text-muted">
                {keyMsg}
              </p>
            )}
          </form>
        ) : (
          <p className="text-sm text-muted">Only an admin can add or replace this key.</p>
        )}
        <a
          href="https://rapidapi.com/aedbx-aedbx/api/aerodatabox/pricing"
          target="_blank"
          rel="noreferrer"
          className="flex min-h-11 items-center gap-1.5 text-sm font-semibold underline"
        >
          Get a key <ExternalLink className="size-4" />
        </a>
      </section>

      <section className="glass flex flex-col gap-3 rounded-[26px] p-4">
        <h2 className="text-[17px] font-bold">Household</h2>
        <p className="text-sm text-muted">
          People who can see and update the documents you add to your wallet, and whose documents you can add.
        </p>
        {directory.length === 0 ? (
          <p className="text-sm text-muted">Nobody else has signed in yet.</p>
        ) : (
          <>
            <SectionLabel className="px-0">Share my wallet with</SectionLabel>
            <PeoplePicker
              label="Household"
              people={directory.map((p) => ({ uid: p.uid, name: p.name }))}
              value={prefs.householdUids}
              onChange={(householdUids) => {
                setApplied(null);
                void setPrefs({ householdUids });
              }}
            />
            {prefs.householdUids.length > 0 && (
              <Button variant="secondary" onClick={() => void applyToExisting()} disabled={applying}>
                {applying ? (
                  <Loader2 className="size-5 animate-spin" />
                ) : applied !== null ? (
                  <>
                    <Check className="size-5" /> Shared {applied} documents
                  </>
                ) : (
                  "Share documents already in my wallet"
                )}
              </Button>
            )}
          </>
        )}
      </section>
    </div>
  );
}
