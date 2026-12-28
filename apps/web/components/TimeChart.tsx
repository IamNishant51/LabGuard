"use client";

import { useEffect, useRef, useState } from "react";

export interface ChartPoint {
  t: number;
  v: number | null;
}

interface TimeChartProps {
  title: string;
  unit: string;
  points: ChartPoint[];
  emptyText: string;
}

const H = 200;
const PAD_LEFT = 44;
const PAD_RIGHT = 12;
const PAD_TOP = 12;
const PAD_BOTTOM = 28;

function tickFormat(spanMs: number): Intl.DateTimeFormatOptions {
  if (spanMs <= 90 * 60 * 1000) return { hour: "2-digit", minute: "2-digit" };
  if (spanMs <= 30 * 60 * 60 * 1000)
    return { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" };
  return { day: "numeric", month: "short" };
}

/** Responsive SVG line chart. Null values break the line (never plotted as zero). */
export default function TimeChart({ title, unit, points, emptyText }: TimeChartProps) {
  // Drawn at its real width, so the labels keep their size on every screen.
  const box = useRef<HTMLElement>(null);
  const [W, setW] = useState(400);
  const empty = points.every((p) => p.v === null);
  useEffect(() => {
    if (box.current === null) return;
    const observer = new ResizeObserver(([entry]) => setW(Math.max(240, entry.contentRect.width)));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [empty]);
  const [picked, setPicked] = useState<number | null>(null);
  const defined = points.filter((p) => p.v !== null);
  if (defined.length === 0) {
    return (
      <figure>
        <figcaption className="font-medium">{title}</figcaption>
        <p className="mt-2 text-muted-foreground">{emptyText}</p>
      </figure>
    );
  }
  const tMin = Math.min(...defined.map((p) => p.t));
  const tMax = Math.max(...defined.map((p) => p.t));
  const span = Math.max(tMax - tMin, 60_000);
  const yMax = 100;
  const x = (t: number) =>
    PAD_LEFT + ((t - tMin) / span) * (W - PAD_LEFT - PAD_RIGHT);
  const y = (v: number) =>
    PAD_TOP + (1 - Math.min(Math.max(v, 0), yMax) / yMax) * (H - PAD_TOP - PAD_BOTTOM);

  // Build one sub-path per run of defined points so gaps stay visible.
  const segments: string[] = [];
  let current: string[] = [];
  for (const p of points) {
    if (p.v === null) {
      if (current.length > 0) {
        segments.push(current.join(" "));
        current = [];
      }
      continue;
    }
    current.push(`${current.length === 0 ? "M" : "L"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`);
  }
  if (current.length > 0) segments.push(current.join(" "));

  const fmt = new Intl.DateTimeFormat(undefined, tickFormat(span));
  const steps = W < 440 ? 2 : 3;
  const ticks = Array.from({ length: steps + 1 }, (_, i) => tMin + (span * i) / steps);
  const values = defined.map((p) => p.v as number);
  const latest = defined[defined.length - 1].v as number;
  const summary = `${title}: ${defined.length} samples, latest ${latest.toFixed(1)}${unit}, min ${Math.min(...values).toFixed(1)}${unit}, max ${Math.max(...values).toFixed(1)}${unit}.`;

  const near = (t: number) =>
    defined.reduce((best, p) => (Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best));
  const hover = picked === null ? null : near(picked);
  const exact = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

  return (
    <figure ref={box} className="min-w-0">
      <figcaption className="mb-3 grid gap-0.5">
        <strong className="text-[15px] font-medium">{title}</strong>
        <span className="text-[13px] text-muted-foreground tabular-nums">
          {hover === null
            ? `Now ${latest.toFixed(1)}${unit}, lowest ${Math.min(...values).toFixed(1)}${unit}, highest ${Math.max(...values).toFixed(1)}${unit}`
            : `${(hover.v as number).toFixed(1)}${unit} at ${exact.format(new Date(hover.t))}`}
        </span>
      </figcaption>
      <svg
        className="block h-auto w-full touch-pan-y"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={summary}
        onPointerMove={(event) => {
          const area = event.currentTarget.getBoundingClientRect();
          const px = ((event.clientX - area.left) / area.width) * W;
          setPicked(tMin + ((px - PAD_LEFT) / (W - PAD_LEFT - PAD_RIGHT)) * span);
        }}
        onPointerLeave={() => setPicked(null)}
      >
        {[0, 50, 100].map((grid) => (
          <g key={grid}>
            <line
              x1={PAD_LEFT}
              x2={W - PAD_RIGHT}
              y1={y(grid)}
              y2={y(grid)}
              stroke="var(--hairline)"
            />
            <text x={PAD_LEFT - 8} y={y(grid) + 4} textAnchor="end" fontSize={12} fill="var(--ink-muted)">
              {grid}
              {unit}
            </text>
          </g>
        ))}
        {segments.map((d, i) => (
          <path
            key={i}
            d={d}
            fill="none"
            stroke="var(--blue)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {hover !== null && (
          <g aria-hidden="true">
            <line x1={x(hover.t)} x2={x(hover.t)} y1={PAD_TOP} y2={H - PAD_BOTTOM} stroke="var(--edge)" />
            <circle
              cx={x(hover.t)}
              cy={y(hover.v as number)}
              r={4.5}
              fill="var(--blue)"
              stroke="var(--paper)"
              strokeWidth={2}
            />
          </g>
        )}
        {ticks.map((t, i) => (
          <text
            key={t}
            x={x(t)}
            y={H - 6}
            fontSize={12}
            fill="var(--ink-muted)"
            textAnchor={i === 0 ? "start" : i === steps ? "end" : "middle"}
          >
            {fmt.format(new Date(t))}
          </text>
        ))}
      </svg>
    </figure>
  );
}
