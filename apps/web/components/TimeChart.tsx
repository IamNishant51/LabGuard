"use client";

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

const W = 640;
const H = 220;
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
  const defined = points.filter((p) => p.v !== null);
  if (defined.length === 0) {
    return (
      <div className="box" role="img" aria-label={`${title}: no data`}>
        <p className="muted">{emptyText}</p>
      </div>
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
  const ticks = [0, 1, 2, 3].map((i) => tMin + (span * i) / 3);
  const values = defined.map((p) => p.v as number);
  const latest = defined[defined.length - 1].v as number;
  const summary = `${title}: ${defined.length} samples, latest ${latest.toFixed(1)}${unit}, min ${Math.min(...values).toFixed(1)}${unit}, max ${Math.max(...values).toFixed(1)}${unit}.`;

  return (
    <figure style={{ margin: 0 }}>
      <figcaption className="muted" style={{ fontSize: 13, marginBottom: 8 }}>
        <strong style={{ color: "var(--fg)" }}>{title}</strong> · now {latest.toFixed(1)}
        {unit}, lowest {Math.min(...values).toFixed(1)}
        {unit}, highest {Math.max(...values).toFixed(1)}
        {unit}
      </figcaption>
      <div className="chart-scroll">
        <svg
          className="chart"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={summary}
          preserveAspectRatio="xMidYMid meet"
        >
          {[0, 25, 50, 75, 100].map((grid) => (
            <g key={grid}>
              <line
                x1={PAD_LEFT}
                x2={W - PAD_RIGHT}
                y1={y(grid)}
                y2={y(grid)}
                stroke="var(--border)"
                strokeWidth={1}
              />
              <text x={PAD_LEFT - 6} y={y(grid) + 4} textAnchor="end">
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
              stroke="var(--info)"
              strokeWidth={2}
              strokeLinejoin="round"
            />
          ))}
          {ticks.map((t, i) => (
            <text key={t} x={x(t)} y={H - 8} textAnchor={i === 0 ? "start" : i === 3 ? "end" : "middle"}>
              {fmt.format(new Date(t))}
            </text>
          ))}
        </svg>
      </div>
    </figure>
  );
}
