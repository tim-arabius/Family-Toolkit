import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { formatNumber, fromKg, type Unit } from "../lib/units";

export interface ChartPoint {
  day: number;
  valueKg: number;
  /** The line: best estimate over the trailing weeks (defaults to the point itself). */
  trendKg?: number;
  /** rated = filled dot, assumed = hollow, easy = faint dashed. */
  kind?: "rated" | "assumed" | "easy";
  detail: string;
}

const H = 170;
const PAD = { top: 10, right: 8, bottom: 22, left: 34 };

function niceTicks(min: number, max: number, count = 3): number[] {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const start = Math.ceil(min / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= max + 1e-9; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}

const dateLabel = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/**
 * Single-series line chart of estimated 1RM over time. 2px line in the tool
 * accent, a marker on the best point, crosshair + tooltip on hover/tap.
 */
export function E1rmChart({ points, unit, title }: { points: ChartPoint[]; unit: Unit; title: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geo = useMemo(() => {
    const vals = points.map((p) => fromKg(p.valueKg, unit));
    const trend = points.map((p) => fromKg(p.trendKg ?? p.valueKg, unit));
    const lo = Math.min(...vals, ...trend);
    const hi = Math.max(...vals, ...trend);
    const pad = Math.max((hi - lo) * 0.15, hi * 0.03, 1);
    const yMin = lo - pad;
    const yMax = hi + pad;
    const t0 = points[0]?.day ?? 0;
    const t1 = points[points.length - 1]?.day ?? 1;
    const innerW = Math.max(width - PAD.left - PAD.right, 10);
    const innerH = H - PAD.top - PAD.bottom;
    const x = (t: number) => PAD.left + (t1 === t0 ? innerW / 2 : ((t - t0) / (t1 - t0)) * innerW);
    const y = (v: number) => PAD.top + innerH - ((v - yMin) / (yMax - yMin)) * innerH;
    const xy = points.map((p, i) => ({ x: x(p.day), y: y(vals[i] ?? 0), v: vals[i] ?? 0, ty: y(trend[i] ?? 0) }));
    const best = vals.reduce((b, v, i) => (v > (vals[b] ?? -Infinity) ? i : b), 0);
    return { xy, best, ticks: niceTicks(yMin, yMax), y };
  }, [points, unit, width]);

  if (points.length === 0) return null;

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    let nearest = 0;
    geo.xy.forEach((p, i) => {
      if (Math.abs(p.x - px) < Math.abs((geo.xy[nearest]?.x ?? 0) - px)) nearest = i;
    });
    setHover(nearest);
  };

  // The line follows the trend (best of recent weeks); each day's own estimate is a dot.
  const path = geo.xy.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.ty.toFixed(1)}`).join(" ");
  const h = hover !== null ? geo.xy[hover] : null;
  const hp = hover !== null ? points[hover] : null;
  const first = points[0];
  const last = points[points.length - 1];
  const bestPt = geo.xy[geo.best];
  const summary = `${title}: ${formatNumber(geo.xy[0]?.v ?? 0, 0)} ${unit} on ${first ? dateLabel(first.day) : ""} to ${formatNumber(
    geo.xy[geo.xy.length - 1]?.v ?? 0,
    0,
  )} ${unit} on ${last ? dateLabel(last.day) : ""}; best ${formatNumber(bestPt?.v ?? 0, 0)} ${unit}.`;

  return (
    <div ref={wrap} className="relative w-full">
      <svg
        width={width}
        height={H}
        role="img"
        aria-label={summary}
        className="block touch-pan-y"
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {geo.ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={geo.y(t)} y2={geo.y(t)} stroke="rgb(255 255 255 / 0.08)" />
            <text x={0} y={geo.y(t) + 4} fill="rgb(235 240 250 / 0.66)" fontSize={11}>
              {formatNumber(t, 0)}
            </text>
          </g>
        ))}
        <path
          d={path}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {geo.xy.map((p, i) => {
          const kind = points[i]?.kind ?? "rated";
          return kind === "rated" ? (
            <circle key={i} cx={p.x} cy={p.y} r={3.5} fill="var(--color-accent)" />
          ) : kind === "assumed" ? (
            <circle
              key={i}
              cx={p.x}
              cy={p.y}
              r={3.5}
              fill="var(--color-ground)"
              stroke="var(--color-accent)"
              strokeWidth={1.5}
            />
          ) : (
            <circle
              key={i}
              cx={p.x}
              cy={p.y}
              r={3.5}
              fill="none"
              stroke="color-mix(in srgb, var(--color-accent) 50%, transparent)"
              strokeWidth={1.5}
              strokeDasharray="2 2"
            />
          );
        })}
        {bestPt && (
          <circle
            cx={bestPt.x}
            cy={bestPt.y}
            r={5}
            fill="var(--color-accent)"
            stroke="var(--color-ground)"
            strokeWidth={2}
          />
        )}
        {h && (
          <>
            <line x1={h.x} x2={h.x} y1={PAD.top} y2={H - PAD.bottom} stroke="rgb(255 255 255 / 0.25)" />
            <circle cx={h.x} cy={h.y} r={5} fill="var(--color-ink)" stroke="var(--color-ground)" strokeWidth={2} />
          </>
        )}
        {first && (
          <text x={PAD.left} y={H - 4} fill="rgb(235 240 250 / 0.66)" fontSize={11}>
            {dateLabel(first.day)}
          </text>
        )}
        {last && points.length > 1 && (
          <text x={width - PAD.right} y={H - 4} fill="rgb(235 240 250 / 0.66)" fontSize={11} textAnchor="end">
            {dateLabel(last.day)}
          </text>
        )}
      </svg>
      {h && hp && (
        <div
          role="status"
          className="pointer-events-none absolute -top-1.5 flex w-[140px] flex-col gap-px rounded-[14px] border border-white/16 bg-[#141a2c]/92 px-2.5 py-2 shadow-[0_8px_24px_rgb(0_0_0/0.4)]"
          style={{ left: Math.min(Math.max(h.x - 70, 0), width - 140) }}
        >
          <span className="text-xs text-muted">{dateLabel(hp.day)}</span>
          <span className="text-sm font-bold">
            {formatNumber(h.v)} {unit} est. 1RM
          </span>
          <span className="text-xs text-muted">{hp.detail}</span>
        </div>
      )}
    </div>
  );
}
