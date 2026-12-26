"use client";

import { useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { shortDate } from "@/engine/dates";
import { SegmentedControl } from "./SegmentedControl";
import { byMonth, trendInWindow, type DateWindow } from "./summary";
import type { TrendPoint } from "./types";

type Metric = "defect_rate_pct" | "defective" | "total_inspected";

const METRICS: ReadonlyArray<{ id: Metric; label: string; color: string; unit: string }> = [
  { id: "defect_rate_pct", label: "Defect rate", color: "var(--color-fault)", unit: "%" },
  { id: "defective", label: "Defects", color: "var(--color-fault)", unit: "" },
  { id: "total_inspected", label: "Inspections", color: "var(--color-link)", unit: "" },
];

const WINDOWS: ReadonlyArray<{ id: DateWindow; label: string }> = [
  { id: "7d", label: "7 days" },
  { id: "14d", label: "14 days" },
  { id: "all", label: "All" },
];

const AXIS_TICK = { fontSize: 12, fill: "var(--color-muted)" };

const describe = (p: TrendPoint) =>
  `${p.defect_rate_pct}% defect rate, ${p.defective} defective of ${p.total_inspected} inspected`;

const monthLabel = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" });

export function TrendView({ trend }: { trend: TrendPoint[] }) {
  const [metricId, setMetricId] = useState<Metric>("defect_rate_pct");
  const [range, setRange] = useState<DateWindow>("all");
  const { points, isMonthly } = byMonth(trendInWindow(trend, range));
  const label = isMonthly ? monthLabel : shortDate;
  const metric = METRICS.find((m) => m.id === metricId) ?? METRICS[0];

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <SegmentedControl label="Trend metric" value={metricId} options={METRICS} onChange={setMetricId} />
        <SegmentedControl label="Production days" value={range} options={WINDOWS} onChange={setRange} />
      </div>

      <div className="mt-4 h-72" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="date" tick={AXIS_TICK} tickFormatter={label} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis tick={AXIS_TICK} unit={metric.unit} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip
              cursor={{ stroke: "var(--color-line-strong)" }}
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as TrendPoint | undefined;
                if (!active || !point) return null;
                return (
                  <div className="rounded bg-ink px-3 py-2 text-xs text-white shadow-lg">
                    <p className="font-semibold">{label(point.date)}</p>
                    <p className="mt-0.5 text-steel-100">{describe(point)}</p>
                  </div>
                );
              }}
            />
            {/* Straight segments: a smoothed curve would suggest readings between days that do not exist. */}
            <Area
              type="linear"
              isAnimationActive={false}
              dataKey={metric.id}
              stroke={metric.color}
              strokeWidth={2}
              fill={metric.color}
              fillOpacity={0.09}
              dot={{ r: 3, fill: metric.color, strokeWidth: 0, fillOpacity: 1 }}
              activeDot={{ r: 5, stroke: "#ffffff", strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <ul className="sr-only" aria-label={`${isMonthly ? "Monthly" : "Daily"} ${metric.label.toLowerCase()} summary`}>
        {points.map((p) => (
          <li key={p.date}>
            {label(p.date)}: {describe(p)}
          </li>
        ))}
      </ul>
    </div>
  );
}
