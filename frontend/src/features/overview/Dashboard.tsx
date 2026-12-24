"use client";

import { useState } from "react";
import Link from "next/link";
import { ActionList } from "./ActionList";
import { KpiStrip } from "./KpiStrip";
import { RateBars } from "./RateBars";
import { RiskPanel } from "./RiskPanel";
import { SegmentedControl } from "./SegmentedControl";
import { changeOverPeriod, readable, totals, trendInWindow, type DateWindow } from "./summary";
import { TrendPanel } from "./TrendPanel";
import type { Overview, RiskFactor } from "./types";

const WINDOWS: ReadonlyArray<{ id: DateWindow; label: string }> = [
  { id: "7d", label: "Last 7 days" },
  { id: "14d", label: "Last 14 days" },
  { id: "all", label: "All" },
];

interface DashboardProps {
  overview: Overview;
  factors: RiskFactor[];
  updatingActionId: string | null;
  onAdvanceAction: (id: string, status: string) => void;
}

export function Dashboard({ overview, factors, updatingActionId, onAdvanceAction }: DashboardProps) {
  const [window, setWindow] = useState<DateWindow>("all");
  const { factory, kpis, factory_health: health, defect_distribution: mix = [], defects_by_machine: machines } = overview;
  const trend = trendInWindow(overview.defect_trend, window);
  const period =
    window === "all"
      ? { inspected: kpis.total_inspected, defective: kpis.defective_products, ratePct: kpis.defect_rate_pct }
      : totals(trend);
  const onHold = health ? health.machines_total - health.machines_operational : 0;
  const worstMachineRate = Math.max(1, ...machines.map((m) => m.defect_rate_pct));

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-4 pb-2 md:flex-row md:items-end">
        <div>
          <h2 className="qg-display text-3xl">{factory.name}</h2>
          <p className="mt-1 text-sm text-muted">
            {factory.industry}, {factory.location}
            {health && `. Last inspection ${health.latest_inspection_date}`}
          </p>
        </div>
        <SegmentedControl label="Date range" value={window} options={WINDOWS} onChange={setWindow} />
      </div>

      <KpiStrip period={period} change={changeOverPeriod(trend)} kpis={kpis} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <TrendPanel points={trend} />
        <section aria-labelledby="mix-heading" className="qg-panel p-5">
          <h3 id="mix-heading" className="qg-display text-xl">
            Defect types
          </h3>
          <p className="mb-3 mt-1 text-xs text-muted">All recorded defects. Select one to see its inspections.</p>
          {mix.length === 0 ? (
            <p className="py-6 text-sm text-muted">No defects recorded at this plant.</p>
          ) : (
            <RateBars
              label="Defects by type"
              bars={mix.map((item) => ({
                id: item.category,
                label: readable(item.category),
                value: `${item.count} (${item.pct}%)`,
                pct: item.pct,
                tone: "neutral",
                href: `/inspections?view=categories&category=${encodeURIComponent(item.category)}`,
              }))}
            />
          )}
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <section aria-labelledby="machines-heading" className="qg-panel flex flex-col p-5">
          <h3 id="machines-heading" className="qg-display text-xl">
            Machines
          </h3>
          {health && (
            <p className="mb-3 mt-1 text-xs text-muted">
              {health.machines_operational} of {health.machines_total} running
              {onHold > 0 && `, ${onHold} on hold`}. {health.batches_cleared} of {health.batches_total} batches cleared.
            </p>
          )}
          <RateBars
            label="Machine defect rate breakdown"
            bars={machines.slice(0, 5).map((m) => ({
              id: m.machine_id,
              label: m.machine_code,
              hint: `${m.machine_name}, ${m.defective} of ${m.total} parts`,
              value: `${m.defect_rate_pct}%`,
              pct: (m.defect_rate_pct / worstMachineRate) * 100,
              tone: m.defect_rate_pct > kpis.defect_rate_pct ? "fault" : "neutral",
            }))}
          />
          <p className="mt-2 text-xs text-muted">Red bars are above the plant average of {kpis.defect_rate_pct}%.</p>
          <Link
            href="/machines?view=performance"
            className="mt-auto self-start pt-4 text-sm font-medium text-link hover:underline"
          >
            Open machine performance
          </Link>
        </section>
        <RiskPanel factors={factors} />
      </div>

      <ActionList
        actions={overview.priority_actions}
        updatingId={updatingActionId}
        onAdvance={onAdvanceAction}
      />
    </div>
  );
}
