import { formatNumber, type Unit } from "../lib/units";
import { plateColors } from "../lib/plates";

/** Drawn size of a plate: bumpers are full height, change plates smaller. */
function plateSize(w: number, unit: Unit): { h: number; wd: number } {
  if (unit === "kg") {
    const h = w >= 10 ? 124 : w >= 5 ? 92 : w >= 2 ? 74 : 60;
    const wd = w >= 25 ? 24 : w >= 20 ? 22 : w >= 15 ? 20 : w >= 10 ? 18 : w >= 2 ? 15 : 13;
    return { h, wd };
  }
  const h = w >= 25 ? 124 : w >= 10 ? 96 : w >= 5 ? 78 : 64;
  const wd = w >= 45 ? 24 : w >= 35 ? 22 : w >= 25 ? 20 : w >= 10 ? 16 : 14;
  return { h, wd };
}

/** Dark text on light plates (white, yellow, green, light grey), white on the rest. */
function labelColor(color: string): string {
  const n = parseInt(color.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#0b1120" : "#ffffff";
}

const H = 150;
const MID = 66; // bar centre line
const GAP = 2;
const SLEEVE_STUB = 10;
const SHAFT = 64;
const COLLAR_W = 10;

/**
 * A barbell with plates mirrored on both sides, each plate labelled with its
 * weight. Drawn as SVG so it scales down to fit heavy loads on a phone.
 * `perSide` is heaviest (innermost) first.
 */
export function BarDiagram({
  perSide,
  unit,
  bar,
  collar = 0,
  label,
}: {
  perSide: number[];
  unit: Unit;
  bar: number;
  /** Weight of one collar in `unit` (0 = none drawn). */
  collar?: number;
  label: string;
}) {
  const plates = perSide.map((w) => ({ w, ...plateSize(w, unit), color: plateColors[unit][String(w)] ?? "#9ca3af" }));
  const side = plates.reduce((s, p) => s + p.wd + GAP, 0) + (collar > 0 ? COLLAR_W + GAP : 0);
  const sleeveLen = Math.max(side + 18, 60);
  const width = 2 * (sleeveLen + SLEEVE_STUB) + SHAFT;
  const shaftX = sleeveLen + SLEEVE_STUB;

  // Plates sit against the inner collar of each sleeve, heaviest innermost.
  const rightItems: { x: number; p: (typeof plates)[number] }[] = [];
  let x = shaftX + SHAFT + SLEEVE_STUB;
  for (const p of plates) {
    rightItems.push({ x, p });
    x += p.wd + GAP;
  }
  const rightCollarX = x;

  const plate = (px: number, p: (typeof plates)[number], key: string) => (
    <g key={key}>
      <rect x={px} y={MID - p.h / 2} width={p.wd} height={p.h} rx={3} fill={p.color} />
      <rect x={px} y={MID - p.h / 2} width={p.wd} height={p.h} rx={3} fill="url(#plate-gloss)" />
      <text
        x={px + p.wd / 2}
        y={MID}
        transform={`rotate(-90 ${px + p.wd / 2} ${MID})`}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={p.wd >= 18 ? 12 : 10}
        fontWeight={700}
        fill={labelColor(p.color)}
      >
        {formatNumber(p.w, 2)}
      </text>
    </g>
  );

  return (
    <svg
      viewBox={`0 0 ${width} ${H}`}
      width="100%"
      style={{ maxWidth: width, maxHeight: H }}
      role="img"
      aria-label={label}
      className="mx-auto block"
    >
      <defs>
        <linearGradient id="plate-gloss" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="0.12" stopColor="#fff" stopOpacity="0.05" />
          <stop offset="0.85" stopColor="#000" stopOpacity="0.05" />
          <stop offset="1" stopColor="#000" stopOpacity="0.3" />
        </linearGradient>
        <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e2e7ef" />
          <stop offset="1" stopColor="#7c8595" />
        </linearGradient>
      </defs>

      {/* Sleeves, inner collars and shaft */}
      <rect x={0} y={MID - 9} width={sleeveLen} height={18} rx={3} fill="url(#steel)" />
      <rect x={sleeveLen} y={MID - 15} width={SLEEVE_STUB} height={30} rx={2} fill="url(#steel)" />
      <rect x={shaftX} y={MID - 4} width={SHAFT} height={8} fill="url(#steel)" />
      <rect x={shaftX + SHAFT} y={MID - 15} width={SLEEVE_STUB} height={30} rx={2} fill="url(#steel)" />
      <rect x={shaftX + SHAFT + SLEEVE_STUB} y={MID - 9} width={sleeveLen} height={18} rx={3} fill="url(#steel)" />

      {rightItems.map(({ x: px, p }, i) => plate(px, p, `r${i}`))}
      {rightItems.map(({ x: px, p }, i) => plate(width - px - p.wd, p, `l${i}`))}

      {collar > 0 && (
        <>
          <rect x={rightCollarX} y={MID - 18} width={COLLAR_W} height={36} rx={3} fill="#cbd2dd" />
          <rect x={width - rightCollarX - COLLAR_W} y={MID - 18} width={COLLAR_W} height={36} rx={3} fill="#cbd2dd" />
        </>
      )}

      <text x={width / 2} y={H - 6} textAnchor="middle" fontSize={12} fill="rgb(235 240 250 / 0.66)">
        {`Bar ${formatNumber(bar, 2)} ${unit}${collar > 0 ? ` · collars ${formatNumber(collar, 2)} ${unit} each` : ""}`}
      </text>
    </svg>
  );
}

export function PlateLegend({ counts, unit }: { counts: { plate: number; count: number }[]; unit: Unit }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Plates per side">
      {counts.map(({ plate, count }) => (
        <li key={plate} className="flex items-center gap-1.5 rounded-full bg-white/6 py-1 pr-2.5 pl-1.5 text-[13px] font-semibold">
          <span
            aria-hidden="true"
            className="size-3.5 rounded-full"
            style={{ background: plateColors[unit][String(plate)] ?? "#9ca3af" }}
          />
          {formatNumber(plate, 2)} {unit} × {count}
        </li>
      ))}
    </ul>
  );
}
