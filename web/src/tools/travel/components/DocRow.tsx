import { Link } from "react-router";
import { FileText, QrCode } from "lucide-react";
import type { TripDoc } from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { AccentScope, ToolTile } from "@/ui";
import { docTypeLabels } from "../model";
import { AvatarStack } from "./Avatar";
import { ExpiryBadge } from "./Expiry";

export function DocRow({
  d,
  to,
  people,
  order,
  sub,
}: {
  d: WithId<TripDoc>;
  to: string;
  people: { uid: string; name: string }[];
  order: string[];
  sub?: string;
}) {
  const holders = people.filter((p) => d.holderUids.includes(p.uid));
  return (
    <li className="mx-1">
      <Link to={to} className="flex items-center gap-3 px-3 py-2.5">
        <AccentScope accent="sky" className="contents">
          <ToolTile icon={d.kind === "ticket" ? QrCode : FileText} size="sm" />
        </AccentScope>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[15px] font-semibold">{d.name}</span>
          <span className="truncate text-xs text-muted">
            {sub ??
              [docTypeLabels[d.type], d.detail, `${d.files.length} file${d.files.length === 1 ? "" : "s"}`, d.via ? `by ${d.via}` : ""]
                .filter(Boolean)
                .join(" · ")}
          </span>
        </span>
        {d.expiresOn && <ExpiryBadge expiresOn={d.expiresOn} />}
        <AvatarStack people={holders} order={order} size={24} />
      </Link>
    </li>
  );
}
