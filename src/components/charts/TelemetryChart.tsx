"use client";

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

export interface ChartDatum {
  label: string;
  [key: string]: string | number | null;
}

interface SeriesSpec {
  key: string;
  name: string;
  color: string;
}

interface TelemetryChartProps {
  data: ChartDatum[];
  series: SeriesSpec[];
  type?: "area" | "line" | "bar";
  height?: number;
  yAxisFormatter?: (v: number) => string;
  tooltipFormatter?: (v: number) => string;
}

export function TelemetryChart({
  data,
  series,
  type = "area",
  height = 260,
  yAxisFormatter,
  tooltipFormatter,
}: TelemetryChartProps) {
  if (!data || data.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center rounded-xl border border-dashed border-white/10 text-xs text-slate-400"
      >
        No data series available for the selected range.
      </div>
    );
  }

  const axisProps = {
    stroke: "#64748b",
    fontSize: 11,
    tickLine: false,
    axisLine: false,
  };

  const tooltip = (
    <Tooltip
      contentStyle={{
        backgroundColor: "rgba(6, 14, 30, 0.96)",
        border: "1px solid rgba(34, 211, 238, 0.3)",
        borderRadius: "10px",
        color: "#f0f6ff",
        fontSize: "12px",
      }}
      formatter={(val: unknown, name: unknown) => {
        const num = typeof val === "number" ? val : Number(val);
        const formatted = Number.isFinite(num)
          ? tooltipFormatter
            ? tooltipFormatter(num)
            : num.toLocaleString("en-US", { maximumFractionDigits: 2 })
          : String(val ?? "N/A");
        return [formatted, String(name ?? "")];
      }}
    />
  );

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        {type === "bar" ? (
          <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,197,255,0.08)" vertical={false} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} tickFormatter={yAxisFormatter} width={52} />
            {tooltip}
            {series.map((s) => (
              <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={[5, 5, 0, 0]} />
            ))}
          </BarChart>
        ) : type === "line" ? (
          <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,197,255,0.08)" vertical={false} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} tickFormatter={yAxisFormatter} width={52} />
            {tooltip}
            {series.map((s) => (
              <Line
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.name}
                stroke={s.color}
                strokeWidth={2.2}
                dot={false}
                activeDot={{ r: 4, fill: s.color }}
                connectNulls
              />
            ))}
          </LineChart>
        ) : (
          <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
            <defs>
              {series.map((s) => (
                <linearGradient key={s.key} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={s.color} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={s.color} stopOpacity={0} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,197,255,0.08)" vertical={false} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} tickFormatter={yAxisFormatter} width={52} />
            {tooltip}
            {series.map((s) => (
              <Area
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.name}
                stroke={s.color}
                strokeWidth={2}
                fill={`url(#grad-${s.key})`}
                connectNulls
              />
            ))}
          </AreaChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
