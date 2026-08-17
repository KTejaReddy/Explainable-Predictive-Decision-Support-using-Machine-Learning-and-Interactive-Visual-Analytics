import React, { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

export const AXIS = { stroke: "#3a4266", fontSize: 11, tickLine: false };
export const GRID = { stroke: "#1b2133" };
export const TOOLTIP_STYLE = {
  backgroundColor: "#0f1320",
  border: "1px solid #242c44",
  borderRadius: 10,
  fontSize: 12,
  color: "#e2e8f0",
};

export const PALETTE = ["#6366f1", "#34d399", "#38bdf8", "#fbbf24", "#fb7185", "#a78bfa", "#f472b6", "#2dd4bf"];

/* ------------------------------- Bar chart ------------------------------- */
export function BarV({
  data,
  dataKey,
  xKey = "name",
  height = 240,
  color = "#6366f1",
  horizontal,
  rounded,
}: {
  data: any[];
  dataKey: string;
  xKey?: string;
  height?: number;
  color?: string;
  horizontal?: boolean;
  rounded?: boolean;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout={horizontal ? "vertical" : "horizontal"} margin={{ left: 0, right: 8, top: 4, bottom: 0 }}>
        <CartesianGrid {...GRID} vertical={false} />
        {horizontal ? (
          <>
            <XAxis type="number" {...AXIS} />
            <YAxis type="category" dataKey={xKey} width={110} {...AXIS} />
          </>
        ) : (
          <>
            <XAxis dataKey={xKey} {...AXIS} interval={data.length > 12 ? "preserveStartEnd" : 0} />
            <YAxis {...AXIS} />
          </>
        )}
        <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "rgba(99,102,241,0.06)" }} />
        <Bar dataKey={dataKey} fill={color} radius={rounded === false ? 0 : [4, 4, 0, 0]} maxBarSize={44} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/* ------------------------------ Line / Area ------------------------------ */
export function LineV({ data, lines, xKey = "name", height = 240 }: { data: any[]; lines: { key: string; color: string; name?: string }[]; xKey?: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ left: 0, right: 8, top: 4, bottom: 0 }}>
        <CartesianGrid {...GRID} />
        <XAxis dataKey={xKey} {...AXIS} />
        <YAxis {...AXIS} />
        <Tooltip contentStyle={TOOLTIP_STYLE} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        {lines.map((l) => (
          <Line key={l.key} type="monotone" dataKey={l.key} name={l.name || l.key} stroke={l.color} strokeWidth={2} dot={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function AreaV({ data, keys, xKey = "name", height = 220 }: { data: any[]; keys: { key: string; color: string }[]; xKey?: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ left: 0, right: 8, top: 4, bottom: 0 }}>
        <defs>
          {keys.map((k) => (
            <linearGradient key={k.key} id={`grad-${k.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={k.color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={k.color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid {...GRID} />
        <XAxis dataKey={xKey} {...AXIS} />
        <YAxis {...AXIS} />
        <Tooltip contentStyle={TOOLTIP_STYLE} />
        {keys.map((k) => (
          <Area key={k.key} type="monotone" dataKey={k.key} stroke={k.color} strokeWidth={2} fill={`url(#grad-${k.key})`} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

/* --------------------------------- Pie ----------------------------------- */
export function PieV({ data, height = 230, innerRadius = 55 }: { data: { name: string; value: number }[]; height?: number; innerRadius?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={innerRadius} outerRadius={85} paddingAngle={3}>
          {data.map((_, i) => (
            <Cell key={i} fill={PALETTE[i % PALETTE.length]} />
          ))}
        </Pie>
        <Tooltip contentStyle={TOOLTIP_STYLE} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

/* ------------------------------- Scatter --------------------------------- */
export function ScatterV({ data, xKey, yKey, height = 260, color = "#6366f1" }: { data: any[]; xKey: string; yKey: string; height?: number; color?: string }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ScatterChart margin={{ left: 0, right: 8, top: 4, bottom: 0 }}>
        <CartesianGrid {...GRID} />
        <XAxis type="number" dataKey={xKey} name={xKey} {...AXIS} />
        <YAxis type="number" dataKey={yKey} name={yKey} {...AXIS} />
        <ZAxis range={[40, 40]} />
        <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ strokeDasharray: "3 3" }} />
        <Scatter data={data} fill={color} fillOpacity={0.5} />
      </ScatterChart>
    </ResponsiveContainer>
  );
}

/* ------------------------- SHAP beeswarm (SVG) --------------------------- */
export function Beeswarm({ data, height = 420 }: { data: { feature: string; shap_values: number[]; feature_values: (number | string)[] }[]; height?: number }) {
  const [hover, setHover] = useState<string | null>(null);
  const W = 760;
  const rowH = 34;
  const padTop = 14;
  const h = padTop + data.length * rowH;
  const maxAbs = Math.max(1, ...data.flatMap((d) => d.shap_values.map(Math.abs)));

  const heatColor = (v: number) => {
    const t = Math.min(1, Math.max(0, (v - 0) / 1));
    return `rgba(${Math.round(239 + (99 - 239) * t)}, ${Math.round(68 + (102 - 68) * t)}, ${Math.round(68 + (241 - 68) * t)}, 0.85)`;
  };

  return (
    <div className="overflow-x-auto">
      <svg width={W} height={h} className="min-w-[560px]">
        <line x1={W / 2} y1={padTop - 6} x2={W / 2} y2={h - 6} stroke="#2b3350" strokeWidth={1} strokeDasharray="3 3" />
        {data.map((row, ri) => {
          const y = padTop + ri * rowH;
          const spread = W / 2 - 70;
          const visible = hover === null || hover === row.feature;
          return (
            <g key={row.feature} opacity={visible ? 1 : 0.18} onMouseEnter={() => setHover(row.feature)} onMouseLeave={() => setHover(null)}>
              <text x={6} y={y + 3} fontSize={10.5} fill={hover === row.feature ? "#fff" : "#8b93b8"} className="select-none">
                {row.feature}
              </text>
              {row.shap_values.map((sv, i) => {
                const x = W / 2 + (sv / maxAbs) * spread;
                const fv = row.feature_values[i];
                const num = typeof fv === "number" ? fv : 0;
                const jitter = (i % 5) * 3 - 6;
                return (
                  <circle
                    key={i}
                    cx={x}
                    cy={y + 3 + jitter}
                    r={3.4}
                    fill={heatColor(typeof fv === "number" ? num : 0.5)}
                    opacity={0.75}
                  >
                    <title>{`${row.feature} SHAP=${sv.toFixed(3)} value=${fv}`}</title>
                  </circle>
                );
              })}
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex items-center gap-3 text-[10px] text-slate-500">
        <span>← pushes toward negative</span>
        <span className="mx-1 h-px w-8 bg-base-600" />
        <span>pushes toward positive →</span>
        <span className="ml-auto flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: "#fb7185" }} /> low value
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: "#6366f1" }} /> high value
        </span>
      </div>
    </div>
  );
}

/* --------------------------- Correlation heatmap ------------------------- */
export function Heatmap({ matrix, columns, height = 340 }: { matrix: Record<string, Record<string, number>>; columns: string[]; height?: number }) {
  const [hoverCell, setHoverCell] = useState<{ a: string; b: string; v: number } | null>(null);
  const cell = 34;
  const pad = 130;
  const W = pad + columns.length * cell;
  const H = 40 + columns.length * cell;
  const color = (v: number) => {
    const t = Math.min(1, Math.abs(v));
    return v >= 0 ? `rgba(99,102,241,${0.12 + t * 0.85})` : `rgba(251,113,133,${0.12 + t * 0.85})`;
  };
  return (
    <div className="overflow-x-auto">
      <svg width={W} height={H} className="min-w-[480px]">
        {columns.map((c, i) => (
          <text key={`h${i}`} x={pad + i * cell + cell / 2} y={16} fontSize={9.5} fill="#8b93b8" textAnchor="middle" transform={`rotate(-45 ${pad + i * cell + cell / 2} 16)`}>
            {c}
          </text>
        ))}
        {columns.map((c, i) => (
          <text key={`v${i}`} x={pad - 8} y={42 + i * cell + cell / 2} fontSize={9.5} fill="#8b93b8" textAnchor="end">
            {c}
          </text>
        ))}
        {columns.map((c1, i) =>
          columns.map((c2, j) => {
            const v = matrix?.[c1]?.[c2] ?? 0;
            return (
              <rect
                key={`${i}-${j}`}
                x={pad + j * cell}
                y={40 + i * cell}
                width={cell - 2}
                height={cell - 2}
                rx={4}
                fill={i === j ? "#2b3350" : color(v)}
                onMouseEnter={() => setHoverCell({ a: c1, b: c2, v })}
                onMouseLeave={() => setHoverCell(null)}
              >
                <title>{`${c1} × ${c2} = ${v.toFixed(3)}`}</title>
              </rect>
            );
          })
        )}
      </svg>
      {hoverCell && (
        <p className="mt-1 font-mono text-[11px] text-slate-400">
          {hoverCell.a} × {hoverCell.b} = <span className="text-white">{hoverCell.v.toFixed(3)}</span>
        </p>
      )}
    </div>
  );
}

/* ------------------------------- ROC curve ------------------------------- */
export function ROC({ fpr, tpr, auc }: { fpr: number[]; tpr: number[]; auc?: number }) {
  const data = fpr.map((f, i) => ({ fpr: f, tpr: tpr[i] }));
  return (
    <ResponsiveContainer width="100%" height={230}>
      <LineChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
        <CartesianGrid {...GRID} />
        <XAxis dataKey="fpr" type="number" domain={[0, 1]} {...AXIS} label={{ value: "False positive rate", position: "insideBottom", offset: -2, fontSize: 10, fill: "#8b93b8" }} />
        <YAxis type="number" domain={[0, 1]} {...AXIS} />
        <Tooltip contentStyle={TOOLTIP_STYLE} />
        <Line type="monotone" dataKey="tpr" stroke="#6366f1" strokeWidth={2.5} dot={false} name="True positive rate" />
        <Line dataKey={() => 0} data={[{ fpr: 0, tpr: 0 }, { fpr: 1, tpr: 1 }]} stroke="#2b3350" strokeDasharray="4 4" dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

/* --------------------------- Confusion matrix ---------------------------- */
export function Confusion({ matrix, labels }: { matrix: number[][]; labels: string[] }) {
  const [hover, setHover] = useState<{ r: number; c: number } | null>(null);
  const total = Math.max(1, matrix.flat().reduce((a, b) => a + b, 0));
  return (
    <div className="overflow-x-auto">
      <table className="border-separate" style={{ borderSpacing: 4 }}>
        <thead>
          <tr>
            <th />
            <th colSpan={labels.length} className="pb-1 text-center text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Predicted
            </th>
          </tr>
          <tr>
            <th />
            {labels.map((l) => (
              <th key={l} className="px-3 pb-1 text-[11px] font-semibold text-slate-400">
                {l}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, r) => (
            <tr key={r}>
              <td className="pr-2 text-right text-[11px] font-semibold text-slate-400">
                {r === 0 && labels.length ? <span>Actual</span> : null}
              </td>
              <td className="text-right text-[11px] font-semibold text-slate-400">{labels[r]}</td>
              {row.map((v, c) => (
                <td
                  key={c}
                  onMouseEnter={() => setHover({ r, c })}
                  className="min-w-[52px] cursor-pointer rounded-lg px-3 py-2 text-center font-mono text-sm"
                  style={{ background: `rgba(99,102,241,${0.08 + (v / total) * 0.9})`, color: v / total > 0.35 ? "#fff" : "#a5b0d4" }}
                >
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {hover && (
        <p className="mt-2 text-[11px] text-slate-500">
          {labels[hover.r]} actually, predicted {labels[hover.c]}: <span className="font-semibold text-white">{matrix[hover.r][hover.c]}</span>
        </p>
      )}
    </div>
  );
}

/* ------------------------- Distribution histogram ------------------------ */
export function Histogram({ bins, counts, color = "#6366f1" }: { bins: number[]; counts: number[]; color?: string }) {
  const data = bins.slice(0, -1).map((b, i) => ({ name: b.toFixed(1), count: counts[i] }));
  return <BarV data={data} dataKey="count" xKey="name" color={color} height={200} />;
}

/* ------------------------------ PDP / ICE -------------------------------- */
export function PDPChart({ pdp, ice }: { pdp: { value: number | string; y: number }[]; ice: { instance: number; points: { value: number | string; y: number }[] }[] }) {
  const pdpData = pdp.map((p) => ({ ...p, name: String(p.value) }));
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={pdpData} margin={{ left: 0, right: 8, top: 4, bottom: 0 }}>
        <CartesianGrid {...GRID} />
        <XAxis dataKey="name" {...AXIS} />
        <YAxis {...AXIS} />
        <Tooltip contentStyle={TOOLTIP_STYLE} />
        {ice.slice(0, 12).map((curve) => (
          <Line
            key={curve.instance}
            data={curve.points.map((p) => ({ name: String(p.value), ice: p.y }))}
            dataKey="ice"
            stroke="#2b3350"
            strokeWidth={1}
            dot={false}
            isAnimationActive={false}
          />
        ))}
        <Line dataKey="y" stroke="#6366f1" strokeWidth={3} dot={false} name="Partial dependence" />
      </LineChart>
    </ResponsiveContainer>
  );
}

/* ------------------------------ Distribution ----------------------------- */
export function DistributionBars({ values, height = 190 }: { values: { label: string; count: number }[]; height?: number }) {
  const total = values.reduce((a, b) => a + b.count, 0) || 1;
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div className="flex h-full flex-col justify-end gap-1" style={{ height }}>
      <div className="flex flex-1 items-end gap-1">
        {values.map((v, i) => (
          <div
            key={i}
            className="group relative flex-1 rounded-t-md transition-all"
            style={{
              height: `${Math.max(4, (v.count / total) * 100)}%`,
              background: hover === i ? "#818cf8" : "#4f46e5",
              opacity: hover === null || hover === i ? 1 : 0.5,
            }}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <div className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-base-800 px-2 py-0.5 text-[10px] text-white opacity-0 transition-opacity group-hover:opacity-100">
              {v.label}: {v.count}
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-1">
        {values.map((v, i) => (
          <div key={i} className="flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-center text-[9px] text-slate-500">
            {v.label}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ----------------------------- Sparkline -------------------------------- */
export function Sparkline({ data, color = "#34d399", height = 40 }: { data: number[]; color?: string; height?: number }) {
  const points = useMemo(() => {
    if (!data.length) return "";
    const max = Math.max(...data), min = Math.min(...data);
    const range = max - min || 1;
    return data
      .map((v, i) => `${(i / (data.length - 1)) * 100},${height - 4 - ((v - min) / range) * (height - 8)}`)
      .join(" ");
  }, [data, height]);
  return (
    <svg width="100%" height={height} viewBox={`0 0 100 ${height}`} preserveAspectRatio="none">
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
