import { daysUntil } from "@toolbox/shared";
import { shortDate, todayLocal } from "../model";
import { Badge } from "./Chips";

/** Expiry status: red when expired/≤30 days, amber ≤ 6 months, green otherwise. */
export function expiryTone(
  expiresOn: string | null,
  today = todayLocal(),
): { tone: "ok" | "warn" | "bad" | "muted"; text: string; days: number | null } {
  if (!expiresOn) return { tone: "muted", text: "No expiry", days: null };
  const d = daysUntil(expiresOn, today);
  if (d < 0) return { tone: "bad", text: "Expired", days: d };
  if (d <= 30) return { tone: "bad", text: d === 0 ? "Expires today" : `${d} day${d === 1 ? "" : "s"} left`, days: d };
  if (d <= 183) return { tone: "warn", text: `${Math.round(d / 30)} months left`, days: d };
  return { tone: "ok", text: `Valid to ${shortDate(expiresOn)} ${expiresOn.slice(0, 4)}`, days: d };
}

export function ExpiryBadge({ expiresOn }: { expiresOn: string | null }) {
  const e = expiryTone(expiresOn);
  return <Badge tone={e.tone}>{e.text}</Badge>;
}
