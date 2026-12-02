import { useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { addDoc, doc, setDoc, updateDoc } from "firebase/firestore";
import { Loader2, X } from "lucide-react";
import { useUser } from "@/auth/AuthProvider";
import { Button, Card, Checkbox, IconButton, SectionLabel } from "@/ui";
import { defaultRemindDays, docTypes, type DocType, type FileRef, type TripDoc, type WalletDoc } from "@toolbox/shared";
import { docsCol, rawTripDoc, rawWalletDoc, useWallet, useTravelPrefs, walletCol } from "../data";
import { BASE, docTypeLabels, firstName, itemTitle } from "../model";
import { copyFiles, prepareUpload, storeFile } from "../files";
import { FilePick } from "../components/FilePick";
import { useTripCtx } from "../tripContext";
import { ChoiceChips, Field, inputCls } from "../components/Chips";
import { PeoplePicker } from "../components/PeoplePicker";
import { ExpiryBadge } from "../components/Expiry";

const walletTypes: DocType[] = ["passport", "visa", "residency", "licence", "vaccination", "insurance"];
type Prepared = { blob: Blob; name: string; type: string; url: string };

/**
 * Add a document or ticket to the trip: upload new (optionally also saving it
 * to the wallet) or attach one from the wallet. Choose who it's for and every
 * flight/train/hotel it's needed for.
 */
export function AddDocScreen() {
  const user = useUser();
  const { trip, items, travellers, order } = useTripCtx();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const isTicket = params.get("kind") === "ticket";
  const presetItem = params.get("item");
  const presetHolder = params.get("holder");
  const wallet = useWallet(user.uid);
  const [prefs] = useTravelPrefs(user.uid);

  const [source, setSource] = useState<"upload" | "wallet">(isTicket ? "upload" : "upload");
  const [files, setFiles] = useState<Prepared[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState<DocType>(isTicket ? "ticket" : "visa");
  const [name, setName] = useState("");
  const [holders, setHolders] = useState<string[]>(
    presetHolder ? [presetHolder] : isTicket ? [] : travellers.length === 1 ? [travellers[0]!.uid] : [],
  );
  const [itemIds, setItemIds] = useState<string[]>(presetItem ? [presetItem] : []);
  const [expiresOn, setExpiresOn] = useState("");
  const [detail, setDetail] = useState("");
  const [saveToWallet, setSaveToWallet] = useState(false);
  const [walletPick, setWalletPick] = useState<string | null>(null);

  const ticketItems = items.filter((i) => i.kind === "flight" || i.kind === "train");
  const choosable = isTicket ? ticketItems : items;
  const travellerUids = travellers.map((t) => t.uid);
  const walletChoices = useMemo(
    () => wallet.data.filter((w) => travellerUids.includes(w.holderUid)),
    [wallet.data, travellerUids],
  );
  const picked = walletChoices.find((w) => w.id === walletPick);
  const canWallet = !isTicket && walletTypes.includes(type) && holders.length === 1;

  const onPick = async (list: File[]) => {
    if (!list?.length) return;
    setError(null);
    setBusy("Preparing…");
    try {
      const out: Prepared[] = [];
      for (const f of Array.from(list))
        for (const p of await prepareUpload(f)) out.push({ ...p, url: URL.createObjectURL(p.blob) });
      setFiles((cur) => [...cur, ...out]);
      if (!name) setName(Array.from(list)[0]!.name.replace(/\.\w+$/, ""));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const toggleItem = (id: string) =>
    setItemIds(isTicket ? [id] : itemIds.includes(id) ? itemIds.filter((x) => x !== id) : [...itemIds, id]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      if (source === "wallet") {
        if (!picked) return;
        setBusy("Attaching…");
        const ref = await addDoc(docsCol(trip.id), {
          kind: "document",
          type: picked.type,
          name: picked.name,
          holderUids: [picked.holderUid],
          itemIds,
          files: [],
          expiresOn: picked.expiresOn,
          detail: "",
          walletId: picked.id,
          createdBy: user.uid,
          createdAt: Date.now(),
          via: null,
        } satisfies TripDoc);
        await copyFiles(rawWalletDoc(picked.id), rawTripDoc(trip.id, ref.id), picked.files);
        await updateDoc(rawTripDoc(trip.id, ref.id), { files: picked.files });
      } else {
        if (!files.length || !holders.length) return;
        setBusy("Saving…");
        const base: TripDoc = {
          kind: isTicket ? "ticket" : "document",
          type,
          name: name.trim() || docTypeLabels[type],
          holderUids: holders,
          itemIds,
          files: [],
          expiresOn: expiresOn || null,
          detail: detail.trim(),
          walletId: null,
          createdBy: user.uid,
          createdAt: Date.now(),
          via: null,
        };
        const ref = await addDoc(docsCol(trip.id), base);
        const stored: FileRef[] = [];
        for (const [i, f] of files.entries()) {
          setBusy(`Saving file ${i + 1} of ${files.length}…`);
          stored.push(await storeFile(rawTripDoc(trip.id, ref.id), f));
        }
        let walletId: string | null = null;
        if (canWallet && saveToWallet) {
          setBusy("Saving to wallet…");
          const holder = travellers.find((t) => t.uid === holders[0])!;
          const wref = doc(walletCol());
          const w: WalletDoc = {
            ownerUid: user.uid,
            viewerUids: [...new Set([user.uid, holder.uid, ...prefs.householdUids])],
            holderUid: holder.uid,
            holderName: holder.name,
            type,
            name: base.name,
            country: "",
            number: "",
            issuedOn: null,
            expiresOn: base.expiresOn,
            remindDays: defaultRemindDays(type),
            notified: [],
            files: stored,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            via: null,
          };
          await setDoc(wref, w);
          await copyFiles(rawTripDoc(trip.id, ref.id), rawWalletDoc(wref.id), stored);
          walletId = wref.id;
        }
        await updateDoc(rawTripDoc(trip.id, ref.id), { files: stored, walletId });
      }
      navigate(presetItem ? `${BASE}/trip/${trip.id}/item/${presetItem}` : `${BASE}/trip/${trip.id}/docs`, {
        replace: true,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      {!isTicket && (
        <ChoiceChips
          label="Source"
          value={source}
          onChange={setSource}
          options={[
            { value: "upload", label: "Upload" },
            { value: "wallet", label: "From wallet" },
          ]}
        />
      )}

      {source === "wallet" ? (
        <section className="flex flex-col gap-2">
          <SectionLabel>Pick from the wallet</SectionLabel>
          {walletChoices.length === 0 ? (
            <Card className="p-4 text-sm text-muted">
              No wallet documents for these travellers yet. Upload one and tick “Save to wallet”.
            </Card>
          ) : (
            <ul className="glass rounded-[24px] py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
              {walletChoices.map((w) => (
                <li key={w.id} className="mx-1">
                  <button
                    type="button"
                    onClick={() => setWalletPick(w.id)}
                    aria-pressed={walletPick === w.id}
                    className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left ${walletPick === w.id ? "bg-accent/20" : ""}`}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[15px] font-semibold">{w.name}</span>
                      <span className="text-xs text-muted">
                        {firstName(w.holderName)} · {docTypeLabels[w.type]}
                      </span>
                    </span>
                    <ExpiryBadge expiresOn={w.expiresOn} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <>
          <section className="flex flex-col gap-2.5 rounded-[26px] border border-dashed border-white/30 p-4">
            {files.length > 0 && (
              <div className="flex flex-wrap gap-2.5">
                {files.map((f, i) => (
                  <span key={f.url} className="relative">
                    <img src={f.url} alt={f.name} className="h-24 w-[72px] rounded-lg bg-white object-cover" />
                    <IconButton
                      label={`Remove ${f.name}`}
                      variant="glass"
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
            <p className="text-center text-xs text-muted">
              PDFs are turned into page images so they open on any phone, even offline.
            </p>
          </section>

          {!isTicket && (
            <section className="flex flex-col gap-2">
              <SectionLabel>Type</SectionLabel>
              <ChoiceChips
                label="Type"
                value={type}
                onChange={setType}
                options={docTypes.filter((t) => t !== "ticket").map((t) => ({ value: t, label: docTypeLabels[t] }))}
              />
            </section>
          )}
          <Field label="Name">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isTicket ? "Boarding pass" : "Ghana visa"}
              maxLength={80}
              className={inputCls}
            />
          </Field>
          <section className="flex flex-col gap-2">
            <SectionLabel>{isTicket ? "Whose ticket" : "Who it's for"}</SectionLabel>
            <PeoplePicker
              label="Who it's for"
              people={travellers}
              value={holders}
              onChange={setHolders}
              single={isTicket}
              order={order}
            />
          </section>
          <div className="flex gap-2">
            {isTicket ? (
              <Field label="Seat / group" className="flex-1">
                <input
                  value={detail}
                  onChange={(e) => setDetail(e.target.value)}
                  placeholder="23A · group 3"
                  maxLength={60}
                  className={inputCls}
                />
              </Field>
            ) : (
              <Field label="Valid until" className="flex-1">
                <input
                  type="date"
                  value={expiresOn}
                  onChange={(e) => setExpiresOn(e.target.value)}
                  className={inputCls}
                />
              </Field>
            )}
          </div>
          {canWallet && (
            <Card className="flex items-center justify-between gap-3 py-1 pr-2 pl-4">
              <span className="flex flex-col">
                <span className="text-[15px] font-semibold">Also save to wallet</span>
                <span className="text-xs text-muted">Reuse on future trips, with expiry reminders</span>
              </span>
              <Checkbox
                label="Also save to wallet"
                checked={saveToWallet}
                onChange={() => setSaveToWallet(!saveToWallet)}
              />
            </Card>
          )}
        </>
      )}

      <section className="flex flex-col gap-2">
        <SectionLabel>{isTicket ? "For which" : "Needed for (pick all that apply)"}</SectionLabel>
        {choosable.length === 0 ? (
          <p className="px-1 text-sm text-muted">Nothing on the trip yet. It will apply to the whole trip.</p>
        ) : (
          <ul className="glass rounded-[24px] py-1 [&>li+li]:border-t [&>li+li]:border-hairline">
            {choosable.map((i) => (
              <li key={i.id} className="mx-1 flex items-center gap-3 py-0.5 pr-1 pl-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[15px] font-semibold">
                    {itemTitle(i)}
                    {i.from?.code && i.to?.code ? ` · ${i.from.code} → ${i.to.code}` : ""}
                  </span>
                  <span className="text-xs text-muted">{i.start.replace("T", " ")}</span>
                </span>
                <Checkbox
                  label={`Needed for ${itemTitle(i)}`}
                  checked={itemIds.includes(i.id)}
                  onChange={() => toggleItem(i.id)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {error && (
        <p role="alert" className="text-sm text-danger-ink">
          {error}
        </p>
      )}
      <Button
        type="submit"
        className="h-14 text-[17px] font-bold"
        disabled={
          !!busy || (source === "wallet" ? !picked : !files.length || !holders.length || (isTicket && !itemIds.length))
        }
      >
        {busy ? (
          <>
            <Loader2 className="size-5 animate-spin" /> {busy}
          </>
        ) : isTicket ? (
          "Save ticket"
        ) : (
          "Save document"
        )}
      </Button>
    </form>
  );
}
