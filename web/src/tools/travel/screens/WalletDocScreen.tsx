import { useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { deleteDoc, doc } from "firebase/firestore";
import { Eye, EyeOff, IdCard, Loader2, X } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { Button, EmptyState, IconButton, SectionLabel } from "@/ui";
import { FullScreenSpinner } from "@/components/FullScreenSpinner";
import { daysUntil, defaultRemindDays, docTypes, type DocType, type FileRef, type WalletDoc } from "@toolbox/shared";
import { rawWalletDoc, saveWalletDoc, useDirectory, useTravelPrefs, useWallet, walletCol } from "../data";
import { deleteFiles, prepareUpload, storeFile } from "../files";
import { BASE, docTypeLabels, firstName, shortDate, todayLocal } from "../model";
import { ChoiceChips, Field, inputCls } from "../components/Chips";
import { PeoplePicker } from "../components/PeoplePicker";
import { FilePick } from "../components/FilePick";
import { FileImages, OfflineBadge } from "../components/FileView";

const REMIND = [
  { days: 180, label: "6 months" },
  { days: 90, label: "3 months" },
  { days: 30, label: "1 month" },
  { days: 14, label: "2 weeks" },
  { days: 7, label: "1 week" },
  { days: 0, label: "On the day" },
];
type Prepared = { blob: Blob; name: string; type: string; url: string };

/** Add or edit a wallet document: whose it is, dates, files, and when to be reminded. */
export function WalletDocScreen() {
  const user = useUser();
  const id = useParams().docId;
  const wallet = useWallet(user.uid);
  const existing = id ? wallet.data.find((w) => w.id === id) : undefined;
  if (id && wallet.loading) return <FullScreenSpinner />;
  if (id && !existing)
    return (
      <EmptyState icon={IdCard} title="Document not found">
        It may have been deleted.
      </EmptyState>
    );
  return <WalletDocForm key={existing?.id ?? "new"} existing={existing} />;
}

function WalletDocForm({ existing }: { existing: (WalletDoc & { id: string }) | undefined }) {
  const user = useUser();
  const navigate = useNavigate();
  const directory = useDirectory();
  const [prefs] = useTravelPrefs(user.uid);
  // Anyone who has signed in to Toolbox can hold a document (a passport you keep for Alex, say).
  const people = [
    { uid: user.uid, name: user.displayName ?? "Me" },
    ...directory.filter((p) => p.uid !== user.uid).map((p) => ({ uid: p.uid, name: p.name || p.email })),
    ...(existing && existing.holderUid !== user.uid && !directory.some((p) => p.uid === existing.holderUid)
      ? [{ uid: existing.holderUid, name: existing.holderName }]
      : []),
  ];

  const [type, setType] = useState<DocType>(existing?.type ?? "passport");
  const [name, setName] = useState(existing?.name ?? "");
  const [holder, setHolder] = useState(existing?.holderUid ?? user.uid);
  const [country, setCountry] = useState(existing?.country ?? "");
  const [number, setNumber] = useState(existing?.number ?? "");
  const [showNumber, setShowNumber] = useState(false);
  const [issuedOn, setIssuedOn] = useState(existing?.issuedOn ?? "");
  const [expiresOn, setExpiresOn] = useState(existing?.expiresOn ?? "");
  const [remind, setRemind] = useState<number[]>(existing?.remindDays ?? defaultRemindDays("passport"));
  const [files, setFiles] = useState<Prepared[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onPick = async (list: File[]) => {
    if (!list?.length) return;
    setBusy("Preparing…");
    try {
      const out: Prepared[] = [];
      for (const f of Array.from(list))
        for (const p of await prepareUpload(f)) out.push({ ...p, url: URL.createObjectURL(p.blob) });
      setFiles((c) => [...c, ...out]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() && !type) return;
    setError(null);
    setBusy("Saving…");
    try {
      const ref = rawWalletDoc(existing?.id ?? doc(walletCol()).id);
      const holderName = people.find((p) => p.uid === holder)?.name ?? existing?.holderName ?? "";
      const data = {
        ownerUid: existing?.ownerUid ?? user.uid,
        // The holder can always see it (and gets its expiry reminders), even if they changed.
        viewerUids: [...new Set([...(existing?.viewerUids ?? [user.uid, ...prefs.householdUids]), holder])],
        holderUid: holder,
        holderName,
        type,
        name: name.trim() || docTypeLabels[type],
        country: country.trim(),
        number: number.trim(),
        issuedOn: issuedOn || null,
        expiresOn: expiresOn || null,
        remindDays: remind,
        notified: existing && existing.expiresOn === (expiresOn || null) ? existing.notified : [],
        files: existing?.files ?? [],
        via: null,
      };
      // A new document must exist before its photos: the rules check who may see them against it.
      if (!existing && files.length) await saveWalletDoc(ref.id, data, null);
      const stored: FileRef[] = [];
      for (const [i, f] of files.entries()) {
        setBusy(`Saving file ${i + 1} of ${files.length}…`);
        stored.push(await storeFile(ref, f));
      }
      await saveWalletDoc(ref.id, { ...data, files: [...data.files, ...stored] }, existing?.createdAt ?? null);
      navigate(`${BASE}/wallet`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  };

  const left = expiresOn ? daysUntil(expiresOn, todayLocal()) : null;
  const masked = number && !showNumber ? `•••• ${number.slice(-4)}` : number;

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      {left !== null && (
        <div
          className={`flex items-center gap-3 rounded-[22px] border px-4 py-3.5 ${left < 0 || left <= 30 ? "border-danger/40 bg-danger/12" : left <= 183 ? "border-amber/40 bg-amber/12" : "border-emerald/40 bg-emerald/12"}`}
        >
          <span className="text-[34px] leading-none font-bold tracking-tight">{Math.abs(left)}</span>
          <span className="flex flex-col">
            <span className="text-[15px] font-bold">{left < 0 ? "days since it expired" : "days left"}</span>
            <span className="text-[13px] text-muted">
              Expires {shortDate(expiresOn)} {expiresOn.slice(0, 4)}
            </span>
          </span>
        </div>
      )}

      {existing && existing.files.length > 0 && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <SectionLabel className="px-0">Files</SectionLabel>
            <OfflineBadge parent={rawWalletDoc(existing.id)} files={existing.files} />
          </div>
          <FileImages parent={rawWalletDoc(existing.id)} files={existing.files} />
        </section>
      )}

      <section className="flex flex-col gap-2.5 rounded-[26px] border border-dashed border-white/30 p-4">
        {files.length > 0 && (
          <div className="flex flex-wrap gap-2.5">
            {files.map((f, i) => (
              <span key={f.url} className="relative">
                <img src={f.url} alt={f.name} className="h-24 w-[72px] rounded-lg bg-white object-cover" />
                <IconButton
                  label={`Remove ${f.name}`}
                  className="absolute -top-2 -right-2 size-7"
                  onClick={() => setFiles(files.filter((_, j) => j !== i))}
                >
                  <X className="size-3.5" />
                </IconButton>
              </span>
            ))}
          </div>
        )}
        <FilePick onPick={(f) => void onPick(f)} />
      </section>

      <section className="flex flex-col gap-2">
        <SectionLabel>Type</SectionLabel>
        <ChoiceChips
          label="Type"
          value={type}
          onChange={(t) => {
            setType(t);
            if (!existing) setRemind(defaultRemindDays(t));
          }}
          options={docTypes.filter((t) => t !== "ticket").map((t) => ({ value: t, label: docTypeLabels[t] }))}
        />
      </section>
      <Field label="Name">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Saudi multiple exit/re-entry visa"
          maxLength={80}
          className={inputCls}
        />
      </Field>
      <section className="flex flex-col gap-2">
        <SectionLabel>Belongs to</SectionLabel>
        <PeoplePicker
          label="Belongs to"
          people={people}
          value={[holder]}
          onChange={(v) => setHolder(v[0] ?? user.uid)}
          single
        />
        {holder !== user.uid && (
          <p className="px-1 text-xs text-muted">
            {firstName(people.find((p) => p.uid === holder)?.name ?? "They")} can see it in their wallet and gets its
            expiry reminders too.
          </p>
        )}
      </section>
      <div className="flex gap-2">
        <Field label="Country" className="flex-1">
          <input
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            placeholder="Saudi Arabia"
            className={inputCls}
          />
        </Field>
      </div>
      <Field label="Number">
        <span className="flex items-center gap-2">
          <input
            value={showNumber ? number : masked}
            onChange={(e) => showNumber && setNumber(e.target.value)}
            onFocus={() => setShowNumber(true)}
            placeholder="Tap to enter"
            className={inputCls}
            autoComplete="off"
          />
          <button
            type="button"
            aria-label={showNumber ? "Hide number" : "Show number"}
            onClick={() => setShowNumber(!showNumber)}
            className="flex size-9 items-center justify-center"
          >
            {showNumber ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </span>
      </Field>
      <div className="flex gap-2">
        <Field label="Issued" className="flex-1">
          <input type="date" value={issuedOn} onChange={(e) => setIssuedOn(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Expires" className="flex-1">
          <input type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} className={inputCls} />
        </Field>
      </div>

      <section className="flex flex-col gap-2">
        <SectionLabel>Remind me before it expires</SectionLabel>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Reminders">
          {REMIND.map((r) => {
            const on = remind.includes(r.days);
            return (
              <button
                key={r.days}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  setRemind(on ? remind.filter((d) => d !== r.days) : [...remind, r.days].sort((a, b) => b - a))
                }
                className={`h-9 rounded-full border px-3.5 text-sm font-semibold ${on ? "border-white/30 bg-accent/30" : "border-white/12 bg-white/5 text-ink/80"}`}
              >
                {r.label}
              </button>
            );
          })}
        </div>
        <p className="px-1 text-xs text-muted">
          Sent as notifications to {holder === user.uid ? "you" : "both of you"} at 9 am. Passports default to 6 months,
          since many countries need 6 months' validity to enter.
        </p>
      </section>

      {error && (
        <p role="alert" className="text-sm text-danger-ink">
          {error}
        </p>
      )}
      <Button type="submit" className="h-14 text-[17px] font-bold" disabled={!!busy}>
        {busy ? (
          <>
            <Loader2 className="size-5 animate-spin" /> {busy}
          </>
        ) : existing ? (
          "Save"
        ) : (
          "Add to wallet"
        )}
      </Button>
      {existing && existing.ownerUid === user.uid && (
        <Button
          variant="danger"
          onClick={async () => {
            if (
              !confirm(`Delete ${existing.name} from the wallet? Copies already attached to trips stay on those trips.`)
            )
              return;
            await deleteFiles(rawWalletDoc(existing.id), existing.files);
            await deleteDoc(rawWalletDoc(existing.id));
            navigate(`${BASE}/wallet`, { replace: true });
          }}
        >
          Delete
        </Button>
      )}
    </form>
  );
}
