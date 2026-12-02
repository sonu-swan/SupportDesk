"use client";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CHART_COLORS } from "@/lib/format";

export interface Slice {
  name: string;
  value: number;
  color?: string;
}

export function Donut({
  data,
  center,
  sub,
  height = 190,
}: {
  data: Slice[];
  center?: string | number;
  sub?: string;
  height?: number;
}) {
  const rows = data.filter((d) => d.value > 0);
  return (
    <div className="relative" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={rows.length ? rows : [{ name: "none", value: 1 }]}
            dataKey="value"
            innerRadius="64%"
            outerRadius="92%"
            paddingAngle={rows.length > 1 ? 3 : 0}
            cornerRadius={6}
            stroke="none"
          >
            {(rows.length ? rows : [{ name: "none", value: 1, color: "#e2e8f0" }]).map((d, i) => (
              <Cell key={d.name} fill={(d as Slice).color ?? CHART_COLORS[i % CHART_COLORS.length]} />
            ))}
          </Pie>
          {rows.length > 0 && <Tooltip />}
        </PieChart>
      </ResponsiveContainer>
      {center !== undefined && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-semibold tracking-tight">{center}</span>
          {sub && <span className="text-xs text-slate-500">{sub}</span>}
        </div>
      )}
    </div>
  );
}

export function Legend({ data }: { data: Slice[] }) {
  return (
    <ul className="space-y-2.5 text-sm">
      {data.map((d, i) => (
        <li key={d.name} className="flex items-center gap-2.5">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ background: d.color ?? CHART_COLORS[i % CHART_COLORS.length] }}
          />
          <span className="flex-1 text-slate-600">{d.name}</span>
          <span className="font-medium tabular-nums">{d.value}</span>
        </li>
      ))}
    </ul>
  );
}

export function VolumeChart({
  data,
  height = 260,
}: {
  data: { date: string; created: number; resolved: number }[];
  height?: number;
}) {
  const rows = data.map((d) => ({
    ...d,
    label: new Date(d.date + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" }),
  }));
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barGap={2}>
          <CartesianGrid vertical={false} stroke="#eef0f6" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "#94a3b8" }}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          <YAxis
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "#94a3b8" }}
          />
          <Tooltip cursor={{ fill: "#f5f6fb" }} />
          <Bar dataKey="created" name="Created" fill="#5b5ef4" radius={[4, 4, 0, 0]} maxBarSize={14} />
          <Bar dataKey="resolved" name="Resolved" fill="#22c55e" radius={[4, 4, 0, 0]} maxBarSize={14} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
