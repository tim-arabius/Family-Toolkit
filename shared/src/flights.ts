import type { FlightLive, LookupFlightResult, Place } from "./travel.js";

/** Common airlines by name, for lookups typed like "Turkish 141" or "Saudia 1020". */
export const airlineCodes: Record<string, string> = {
  turkish: "TK",
  "turkish airlines": "TK",
  thy: "TK",
  saudia: "SV",
  saudi: "SV",
  "saudi arabian": "SV",
  flynas: "XY",
  nas: "XY",
  flyadeal: "F3",
  riyadh: "RX",
  "riyadh air": "RX",
  emirates: "EK",
  qatar: "QR",
  "qatar airways": "QR",
  etihad: "EY",
  "gulf air": "GF",
  oman: "WY",
  "oman air": "WY",
  kuwait: "KU",
  "royal jordanian": "RJ",
  egyptair: "MS",
  "middle east": "ME",
  mea: "ME",
  flydubai: "FZ",
  "air arabia": "G9",
  pegasus: "PC",
  ethiopian: "ET",
  kenya: "KQ",
  "kenya airways": "KQ",
  "africa world": "AW",
  rwandair: "WB",
  lufthansa: "LH",
  british: "BA",
  "british airways": "BA",
  "air france": "AF",
  klm: "KL",
  swiss: "LX",
  austrian: "OS",
  iberia: "IB",
  "virgin atlantic": "VS",
  aegean: "A3",
  united: "UA",
  american: "AA",
  delta: "DL",
  "air canada": "AC",
  jetblue: "B6",
  singapore: "SQ",
  cathay: "CX",
  "air india": "AI",
  indigo: "6E",
};

/**
 * Normalise what someone typed into an IATA flight number: "Turkish 141",
 * "tk141", "TK 141" → "TK141". Returns null if it doesn't look like a flight.
 */
export function normaliseFlightNumber(input: string): string | null {
  const s = input.trim().toLowerCase().replace(/\s+/g, " ");
  const m = /^(.*?)[\s-]*(\d{1,4}[a-z]?)$/.exec(s);
  if (!m) return null;
  const head = (m[1] ?? "").replace(/\bairlines?\b|\bairways\b|\bflight\b/g, "").trim();
  const num = (m[2] ?? "").toUpperCase();
  if (/^[a-z0-9]{2}$/.test(head)) return `${head.toUpperCase()}${num}`;
  const code = airlineCodes[head] ?? airlineCodes[head.split(" ")[0] ?? ""];
  return code ? `${code}${num}` : null;
}

/** "TK141" → "TK 141" for display. */
export function formatFlightNumber(code: string, number: string): string {
  return [code, number].filter(Boolean).join(" ");
}

// ---- AeroDataBox response mapping -------------------------------------------
export interface AdbAirport {
  iata?: string;
  name?: string;
  municipalityName?: string;
  shortName?: string;
}
export interface AdbTime {
  utc?: string;
  local?: string;
}
export interface AdbLeg {
  airport?: AdbAirport;
  scheduledTime?: AdbTime;
  scheduledTimeLocal?: string;
  scheduledTimeUtc?: string;
  /** Actual or estimated time. */
  revisedTime?: AdbTime;
  terminal?: string;
  gate?: string;
  checkInDesk?: string;
  baggageBelt?: string;
}
export interface AdbFlight {
  number?: string;
  status?: string;
  airline?: { name?: string; iata?: string };
  aircraft?: { model?: string };
  departure?: AdbLeg;
  arrival?: AdbLeg;
}

/** "2026-12-18 09:40+03:00" → "2026-12-18T09:40" (the local wall-clock time). */
const localOf = (s?: string) => (s ? s.replace(" ", "T").slice(0, 16) : "");
/** "2026-12-18 06:40Z" → epoch ms */
const utcOf = (s?: string) => {
  if (!s) return null;
  const t = Date.parse(s.replace(" ", "T"));
  return Number.isFinite(t) ? t : null;
};
const place = (leg?: AdbLeg): Place => ({
  code: leg?.airport?.iata ?? "",
  name: leg?.airport?.name ?? "",
  city: leg?.airport?.municipalityName ?? leg?.airport?.shortName ?? "",
  terminal: leg?.terminal ?? "",
});

export function mapAdbFlight(f: AdbFlight): LookupFlightResult {
  const dep = f.departure;
  const arr = f.arrival;
  const code = f.airline?.iata ?? (f.number ?? "").split(" ")[0] ?? "";
  return {
    carrier: f.airline?.name ?? "",
    carrierCode: code,
    number: (f.number ?? "").replace(/^\S+\s*/, ""),
    from: place(dep),
    to: place(arr),
    start: localOf(dep?.scheduledTime?.local ?? dep?.scheduledTimeLocal),
    end: localOf(arr?.scheduledTime?.local ?? arr?.scheduledTimeLocal),
    startUtc: utcOf(dep?.scheduledTime?.utc ?? dep?.scheduledTimeUtc),
    endUtc: utcOf(arr?.scheduledTime?.utc ?? arr?.scheduledTimeUtc),
    aircraft: f.aircraft?.model ?? "",
    status: f.status ?? "",
  };
}


/** The live parts of an AeroDataBox flight (status, revised times, gate…) for a trip item. */
export function liveOf(f: AdbFlight, now: number): Omit<FlightLive, "subscriptionId"> {
  const dep = f.departure;
  const arr = f.arrival;
  return {
    status: f.status ?? "Unknown",
    depRevised: localOf(dep?.revisedTime?.local),
    arrRevised: localOf(arr?.revisedTime?.local),
    depRevisedUtc: utcOf(dep?.revisedTime?.utc),
    depScheduledUtc: utcOf(dep?.scheduledTime?.utc ?? dep?.scheduledTimeUtc),
    arrRevisedUtc: utcOf(arr?.revisedTime?.utc),
    depGate: dep?.gate ?? "",
    depTerminal: dep?.terminal ?? "",
    checkInDesk: dep?.checkInDesk ?? "",
    arrGate: arr?.gate ?? "",
    arrTerminal: arr?.terminal ?? "",
    baggageBelt: arr?.baggageBelt ?? "",
    updatedAt: now,
  };
}

/** Of the flights a number returns for a day (a route can have several legs), the one leaving `fromCode`. */
export const pickLeg = (flights: AdbFlight[], fromCode: string) =>
  flights.find((f) => fromCode && f.departure?.airport?.iata === fromCode) ?? flights[0] ?? null;

/** What changed between two live statuses that's worth a notification, or null. */
export function liveChange(prev: FlightLive | null, next: Omit<FlightLive, "subscriptionId">, fallbackScheduledUtc: number | null): string | null {
  const scheduledUtc = next.depScheduledUtc ?? fallbackScheduledUtc;
  const parts: string[] = [];
  if (next.status === "Canceled" && prev?.status !== "Canceled") return "Cancelled";
  if (next.status === "Diverted" && prev?.status !== "Diverted") return "Diverted";
  if (next.depGate && next.depGate !== (prev?.depGate ?? "")) parts.push(prev?.depGate ? `Gate changed to ${next.depGate} (was ${prev.depGate})` : `Gate ${next.depGate}`);
  const late = (u: number | null) => (scheduledUtc !== null && u !== null ? Math.round((u - scheduledUtc) / 60_000) : 0);
  const was = late(prev?.depRevisedUtc ?? null);
  const now = late(next.depRevisedUtc);
  if (now >= 15 && Math.abs(now - was) >= 10) parts.push(`Now departing ${next.depRevised.slice(11)} (${now} min late)`);
  if (next.status !== prev?.status && ["Boarding", "GateClosed", "Arrived"].includes(next.status))
    parts.push({ Boarding: "Boarding now", GateClosed: "Gate closed", Arrived: `Landed${next.baggageBelt ? `, bags on belt ${next.baggageBelt}` : ""}` }[next.status]!);
  return parts.length ? parts.join(". ") : null;
}
