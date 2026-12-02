import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { addDoc, deleteDoc, doc, updateDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { Loader2, Search } from "lucide-react";
import {
  normaliseFlightNumber,
  type ItemKind,
  type LookupFlightRequest,
  type LookupFlightResponse,
  type LookupFlightResult,
  type TripItem,
} from "@toolbox/shared";
import { FirebaseError } from "firebase/app";
import { functions } from "@/firebase";
import { AccentScope, Button, Card, SectionLabel, ToolTile } from "@/ui";
import { itemsCol } from "../data";
import { BASE, duration, kindLabels } from "../model";
import { useTripCtx } from "../tripContext";
import { Field, inputCls } from "../components/Chips";
import { PeoplePicker } from "../components/PeoplePicker";
import { kindIcon } from "../components/ItemCard";

type Form = {
  title: string;
  carrier: string;
  carrierCode: string;
  number: string;
  fromCode: string;
  fromCity: string;
  fromName: string;
  terminal: string;
  toCode: string;
  toCity: string;
  start: string;
  end: string;
  booking: string;
  cabin: string;
  aircraft: string;
  notes: string;
};
const empty: Form = {
  title: "",
  carrier: "",
  carrierCode: "",
  number: "",
  fromCode: "",
  fromCity: "",
  fromName: "",
  terminal: "",
  toCode: "",
  toCity: "",
  start: "",
  end: "",
  booking: "",
  cabin: "",
  aircraft: "",
  notes: "",
};

const fromItem = (i: TripItem): Form => ({
  title: i.title,
  carrier: i.carrier,
  carrierCode: i.carrierCode,
  number: i.number,
  fromCode: i.from?.code ?? "",
  fromCity: i.from?.city ?? "",
  fromName: i.from?.name ?? "",
  terminal: i.from?.terminal ?? "",
  toCode: i.to?.code ?? "",
  toCity: i.to?.city ?? "",
  start: i.start,
  end: i.end,
  booking: i.booking,
  cabin: i.cabin,
  aircraft: i.aircraft,
  notes: i.notes,
});

/** Add or edit a flight, train, lodging or other plan. Flights can be looked up by number. */
export function AddItemScreen() {
  const { trip, items, travellers, order } = useTripCtx();
  const navigate = useNavigate();
  const itemId = useParams().itemId;
  const existing = itemId ? items.find((i) => i.id === itemId) : undefined;
  const [params] = useSearchParams();
  const [kind, setKind] = useState<ItemKind>(existing?.kind ?? ((params.get("kind") as ItemKind) || "flight"));
  const [f, setF] = useState<Form>(existing ? fromItem(existing) : empty);
  const [who, setWho] = useState<string[]>(existing?.travellerUids ?? travellers.map((t) => t.uid));
  const [utc, setUtc] = useState<{ start: number | null; end: number | null; for: string }>({
    start: existing?.startUtc ?? null,
    end: existing?.endUtc ?? null,
    for: existing ? `${existing.start}|${existing.end}` : "",
  });
  const [query, setQuery] = useState("");
  const [date, setDate] = useState(existing?.start.slice(0, 10) ?? "");
  const [lookup, setLookup] = useState<{ busy: boolean; msg: string | null; results: LookupFlightResult[] }>({
    busy: false,
    msg: null,
    results: [],
  });
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<Form>) => setF({ ...f, ...patch });
  const base = `${BASE}/trip/${trip.id}`;

  const runLookup = async () => {
    const flight = normaliseFlightNumber(query);
    if (!flight) return setLookup({ busy: false, msg: "Type a flight like “TK 141” or “Turkish 141”.", results: [] });
    if (!date) return setLookup({ busy: false, msg: "Pick the date of the flight.", results: [] });
    setLookup({ busy: true, msg: null, results: [] });
    try {
      const call = httpsCallable<LookupFlightRequest, LookupFlightResponse>(functions, "lookupFlight");
      const { flights } = (await call({ flight, date })).data;
      if (flights.length === 1) pick(flights[0]!);
      setLookup({
        busy: false,
        msg: flights.length ? null : `No ${flight} found on ${date}. Fill it in below.`,
        results: flights.length > 1 ? flights : [],
      });
    } catch (e) {
      const m = e instanceof FirebaseError ? e.message : String(e);
      setLookup({
        busy: false,
        msg: /no-key/.test(m)
          ? "Flight lookup isn't set up yet: add the AeroDataBox key in Travel settings (once, for everyone). You can fill it in by hand meanwhile."
          : /bad-key/.test(m)
            ? "The flight lookup key was rejected. Check it in Travel settings."
            : `Lookup failed: ${m}`,
        results: [],
      });
    }
  };

  const pick = (r: LookupFlightResult) => {
    setF({
      ...f,
      carrier: r.carrier,
      carrierCode: r.carrierCode,
      number: r.number,
      fromCode: r.from.code,
      fromCity: r.from.city,
      fromName: r.from.name,
      terminal: r.from.terminal,
      toCode: r.to.code,
      toCity: r.to.city,
      start: r.start,
      end: r.end,
      aircraft: r.aircraft,
    });
    setUtc({ start: r.startUtc, end: r.endUtc, for: `${r.start}|${r.end}` });
    setLookup((l) => ({ ...l, results: [] }));
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!f.start || saving) return;
    setSaving(true);
    const keepUtc = utc.for === `${f.start}|${f.end}`;
    const item: TripItem = {
      kind,
      title: f.title.trim(),
      carrier: f.carrier.trim(),
      carrierCode: f.carrierCode.trim().toUpperCase(),
      number: f.number.trim(),
      from: {
        code: f.fromCode.trim().toUpperCase(),
        city: f.fromCity.trim(),
        name: f.fromName.trim(),
        terminal: f.terminal.trim(),
      },
      to:
        kind === "flight" || kind === "train"
          ? { code: f.toCode.trim().toUpperCase(), city: f.toCity.trim(), name: "", terminal: "" }
          : null,
      start: f.start,
      end: f.end,
      startUtc: keepUtc ? utc.start : null,
      endUtc: keepUtc ? utc.end : null,
      aircraft: f.aircraft,
      booking: f.booking.trim(),
      cabin: f.cabin.trim(),
      travellerUids: who,
      notes: f.notes.trim(),
      createdAt: existing?.createdAt ?? Date.now(),
      via: existing?.via ?? null,
      done: existing?.done ?? { start: null, end: null },
      // Live flight status belongs to that flight on that day; a different one starts fresh.
      live:
        existing?.live &&
        existing.carrierCode === f.carrierCode.trim().toUpperCase() &&
        existing.number === f.number.trim() &&
        existing.start.slice(0, 10) === f.start.slice(0, 10)
          ? existing.live
          : null,
    };
    if (existing) await updateDoc(doc(itemsCol(trip.id), existing.id), item as unknown as Record<string, unknown>);
    else await addDoc(itemsCol(trip.id), item);
    navigate(base, { replace: true });
  };

  const moving = kind === "flight" || kind === "train";
  const t = (
    label: string,
    key: keyof Form,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
    className = "",
  ) => (
    <Field label={label} className={className}>
      <input
        value={f[key]}
        onChange={(e) => set({ [key]: e.target.value } as Partial<Form>)}
        className={inputCls}
        {...props}
      />
    </Field>
  );

  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      {!existing && (
        <div role="radiogroup" aria-label="What are you adding" className="grid grid-cols-4 gap-2">
          {(["flight", "train", "hotel", "other"] as const).map((k) => {
            const Icon = kindIcon[k];
            return (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => setKind(k)}
                className={`flex flex-col items-center gap-1.5 rounded-[18px] border px-1 py-3 text-[13px] font-bold ${kind === k ? "border-accent/70 bg-accent/22" : "border-white/12 bg-white/5 text-ink/80"}`}
              >
                <Icon className="size-[22px]" /> {kindLabels[k]}
              </button>
            );
          })}
        </div>
      )}

      {kind === "flight" && (
        <Card className="flex flex-col gap-2.5 p-4">
          <h2 className="text-[15px] font-bold">Look up by flight number</h2>
          <div className="flex gap-2">
            <label className="sr-only" htmlFor="flight-q">
              Flight number
            </label>
            <input
              id="flight-q"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void runLookup())}
              placeholder="TK 141"
              autoCapitalize="characters"
              className="glass h-[52px] min-w-0 flex-1 rounded-full px-[18px] text-xl font-bold tracking-wide outline-none focus:border-accent"
            />
            <label className="sr-only" htmlFor="flight-date">
              Date
            </label>
            <input
              id="flight-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="glass h-[52px] w-[150px] rounded-full px-3.5 text-[15px] font-semibold outline-none focus:border-accent"
            />
          </div>
          <Button variant="secondary" onClick={() => void runLookup()} disabled={lookup.busy}>
            {lookup.busy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Look up
          </Button>
          {lookup.msg && (
            <p role="status" className="text-sm text-muted">
              {lookup.msg}{" "}
              {/no-key|rejected/.test(lookup.msg) && (
                <Link to={`${BASE}/settings`} className="text-ink underline">
                  Open settings
                </Link>
              )}
            </p>
          )}
          {lookup.results.map((r, i) => (
            <button
              key={i}
              type="button"
              onClick={() => pick(r)}
              className="glass-thin flex flex-col rounded-2xl px-3.5 py-2.5 text-left"
            >
              <span className="font-bold">
                {r.from.code} → {r.to.code} · {r.start.slice(11)}
              </span>
              <span className="text-xs text-muted">
                {r.carrier} {r.carrierCode} {r.number}
              </span>
            </button>
          ))}
        </Card>
      )}

      {moving && f.fromCode && f.toCode && utc.start && (
        <section className="glass-thick flex items-center gap-3 rounded-[26px] p-4" aria-label="Flight found">
          <AccentScope accent="sky" className="contents">
            <ToolTile icon={kindIcon[kind]} size="sm" />
          </AccentScope>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-bold">
              {f.carrier} {f.carrierCode} {f.number}
            </span>
            <span className="text-[13px] text-muted">
              {f.fromCode} {f.start.slice(11)} → {f.toCode} {f.end.slice(11)} · {duration(utc.start, utc.end)}
              {f.aircraft ? ` · ${f.aircraft}` : ""}
            </span>
          </span>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <SectionLabel>{moving ? "Details" : kind === "hotel" ? "Lodging" : "Plan"}</SectionLabel>
        {moving ? (
          <>
            <div className="flex gap-2">
              {t(
                kind === "flight" ? "Airline" : "Operator",
                "carrier",
                { placeholder: kind === "flight" ? "Turkish Airlines" : "Haramain" },
                "flex-[2]",
              )}
              {t("Code", "carrierCode", { placeholder: kind === "flight" ? "TK" : "", maxLength: 4 }, "flex-1")}
              {t("Number", "number", { placeholder: "141", maxLength: 10 }, "flex-1")}
            </div>
            <div className="flex gap-2">
              {t("From", "fromCode", { placeholder: kind === "flight" ? "RUH" : "", maxLength: 5 }, "flex-1")}
              {t("City / station", "fromCity", { placeholder: "Lisbon" }, "flex-[2]")}
            </div>
            <div className="flex gap-2">
              {t("To", "toCode", { placeholder: kind === "flight" ? "IST" : "", maxLength: 5 }, "flex-1")}
              {t("City / station", "toCity", { placeholder: "Istanbul" }, "flex-[2]")}
            </div>
            <div className="flex gap-2">
              {t("Departs (local)", "start", { type: "datetime-local", required: true }, "flex-1")}
              {t("Arrives (local)", "end", { type: "datetime-local" }, "flex-1")}
            </div>
            <div className="flex gap-2">
              {t(kind === "flight" ? "Booking ref (PNR)" : "Booking ref", "booking", {}, "flex-[2]")}
              {t("Class", "cabin", { placeholder: "Economy" }, "flex-1")}
              {kind === "flight" && t("Terminal", "terminal", {}, "flex-1")}
            </div>
          </>
        ) : (
          <>
            {t(kind === "hotel" ? "Name (hotel, Airbnb, guesthouse…)" : "What", "title", {
              required: true,
              placeholder: kind === "hotel" ? "Kempinski Hotel" : "Dinner, tour, car rental…",
            })}
            <div className="flex gap-2">
              {t("City", "fromCity", { placeholder: "Accra" }, "flex-1")}
              {t(kind === "hotel" ? "Address" : "Place", "fromName", {}, "flex-[2]")}
            </div>
            <div className="flex gap-2">
              {t(
                kind === "hotel" ? "Check in" : "Starts",
                "start",
                { type: "datetime-local", required: true },
                "flex-1",
              )}
              {t(kind === "hotel" ? "Check out" : "Ends", "end", { type: "datetime-local" }, "flex-1")}
            </div>
            {t(kind === "hotel" ? "Confirmation number" : "Booking ref", "booking")}
            {kind === "other" && t("Notes", "notes")}
          </>
        )}
      </section>

      {travellers.length > 0 && (
        <section className="flex flex-col gap-2">
          <SectionLabel>{kind === "hotel" ? "Who's staying" : "Who's on this"}</SectionLabel>
          <PeoplePicker label="Travellers" people={travellers} value={who} onChange={setWho} order={order} />
        </section>
      )}

      <Button type="submit" className="h-14 text-[17px] font-bold" disabled={!f.start || saving}>
        {existing ? "Save changes" : `Add ${kindLabels[kind].toLowerCase()}`}
      </Button>
      {existing && (
        <Button
          variant="danger"
          onClick={async () => {
            if (!confirm("Delete this from the trip? Tickets attached to it are kept but unlinked.")) return;
            await deleteDoc(doc(itemsCol(trip.id), existing.id));
            navigate(base, { replace: true });
          }}
        >
          Delete
        </Button>
      )}
    </form>
  );
}
