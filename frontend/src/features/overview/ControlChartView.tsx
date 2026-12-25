"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { buildControlChart, type ControlChart, type ControlPoint } from "@/engine/controlChart";
import { shortDate } from "@/engine/dates";
import type { TrendPoint } from "./types";

const AXIS_TICK = { fontSize: 12, fill: "var(--color-muted)" };

/** Shows which days were worse than ordinary ups and downs. */
export function ControlChartView({ days, warningDay }: { days: TrendPoint[]; warningDay: string | undefined }) {
  const chart = buildControlChart(days, warningDay);
  return (
    <div>
      <p className="qg-display text-lg">{headline(chart)}</p>
      <p className="mt-1 max-w-[75ch] text-sm text-muted">
        The normal defect rate is {chart.normal}%, measured over{" "}
        {chart.isBeforeWarning ? `the ${chart.baselineDays} days before the first warning` : `all ${chart.baselineDays} days`}. A
        day above the dashed line is very unlikely to be chance, so look for a reason.
      </p>
      <div className="mt-4 h-72" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chart.points} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis dataKey="date" tick={AXIS_TICK} tickFormatter={shortDate} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis tick={AXIS_TICK} unit="%" tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip
              cursor={{ stroke: "var(--color-line-strong)" }}
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as ControlPoint | undefined;
                if (!active || !point) return null;
                return (
                  <div className="rounded bg-ink px-3 py-2 text-xs text-white shadow-lg">
                    <p className="font-semibold">{shortDate(point.date)}</p>
                    <p className="mt-0.5 text-steel-100">{describe(point)}</p>
                  </div>
                );
              }}
            />
            <ReferenceLine y={chart.normal} stroke="var(--color-ok)" />
            <Line
              // The limit belongs to one day's sample size, so it steps instead of sloping.
              type="step"
              dataKey="limit"
              stroke="var(--color-ink)"
              strokeDasharray="5 4"
              strokeWidth={1.5}
              dot={false}
              activeDot={false}
              isAnimationActive={false}
            />
            <Line
              type="linear"
              dataKey="rate"
              stroke="var(--color-steel-300)"
              strokeWidth={2}
              isAnimationActive={false}
              activeDot={false}
              dot={({ cx, cy, payload }) => (
                <circle
                  key={payload.date}
                  cx={cx}
                  cy={cy}
                  r={payload.isAlarm ? 6 : 3.5}
                  fill={payload.isAlarm ? "var(--color-fault)" : "var(--color-steel-300)"}
                />
              )}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted" aria-hidden="true">
        <li className="flex items-center gap-2">
          <span className="h-3 w-3 rounded-full bg-fault" /> Alarm
        </li>
        <li className="flex items-center gap-2">
          <span className="w-5 border-t-2 border-dashed border-ink" /> Limit
        </li>
        <li className="flex items-center gap-2">
          <span className="w-5 border-t-2 border-ok" /> Normal
        </li>
      </ul>
      <ul className="sr-only" aria-label="Control chart by day">
        {chart.points.map((p) => (
          <li key={p.date}>
            {p.date}: {describe(p)}
          </li>
        ))}
      </ul>
    </div>
  );
}

const describe = (p: ControlPoint) =>
  `${p.defective} of ${p.total_inspected} failed (${p.rate}%), limit ${p.limit}%${p.isAlarm ? ". Alarm" : ""}`;

function headline({ points }: ControlChart): string {
  const alarms = points.filter((p) => p.isAlarm).map((p) => shortDate(p.date));
  if (alarms.length === 0) return "No day was worse than normal ups and downs";
  const list = new Intl.ListFormat("en-GB").format(alarms);
  return alarms.length === 1 ? `1 day set off the alarm: ${list}` : `${alarms.length} days set off the alarm: ${list}`;
}
