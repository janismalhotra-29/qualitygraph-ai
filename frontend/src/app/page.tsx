"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  GitFork,
  Layers,
  Microscope,
  Package,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { StatusBadge } from "@/components/StatusBadge";
import { FactoryHeroStory } from "@/components/FactoryHeroStory";

interface OverviewData {
  factory: { id: string; name: string; industry: string; location: string; is_demo: boolean };
  is_demo_data: boolean;
  kpis: {
    total_inspected: number;
    defective_products: number;
    defect_rate_pct: number;
    batches_under_investigation: number;
    potentially_affected_inventory: number;
    estimated_scrap_rework_cost_usd: number;
    high_priority_alerts: number;
  };
  defect_trend: Array<{
    date: string;
    total_inspected: number;
    defective: number;
    defect_rate_pct: number;
  }>;
  defects_by_machine: Array<{
    machine_id: string;
    machine_code: string;
    machine_name: string;
    total: number;
    defective: number;
    defect_rate_pct: number;
  }>;
  defects_by_supplier: Array<{
    supplier_id: string;
    name: string;
    total: number;
    defective: number;
    defect_rate_pct: number;
  }>;
  defect_distribution?: Array<{ category: string; count: number; pct: number }>;
  factory_health?: {
    machines_total: number;
    machines_operational: number;
    batches_total: number;
    batches_cleared: number;
    batches_flagged: number;
    batches_dispatched: number;
    latest_inspection_date: string;
  };
  priority_actions: Array<{
    id: string;
    title: string;
    owner: string;
    due_date: string;
    status: string;
    action_type: string;
  }>;
}

interface RootCauseHighlights {
  ranked_factors: Array<{
    dimension: string;
    factor_id: string;
    factor_label: string;
    defect_rate_pct: number;
    defective_count: number;
    sample_size: number;
    relative_risk: number;
    p_value: number;
    statistical_strength: string;
  }>;
}

interface GraphSummary {
  nodes: Array<{
    id: string;
    data: {
      nodeType: string;
      label: string;
      risk: string;
      defectRatePct: number;
      defective: number;
      inspected: number;
    };
  }>;
  edges: Array<{ id: string }>;
}

interface MaterialLotItem {
  id: string;
  lot_code: string;
  grade: string;
  supplier_name: string;
  certificate_status?: string;
}

type TrendMetric = "defect_rate_pct" | "total_inspected" | "defective";
type DateWindow = "7d" | "14d" | "all";
type IntelTab = "root_cause" | "material" | "machine" | "impact";

const CHART_TOOLTIP_STYLE = {
  fontSize: 12,
  backgroundColor: "#29343A",
  borderColor: "#1E272B",
  color: "#FFFFFF",
  borderRadius: "8px",
  padding: "8px 12px",
};

const CATEGORY_COLORS = ["#B9684D", "#E9A184", "#C97A63", "#9C5E14", "#6B8E7E", "#78838A"];

export default function ExecutiveOverviewPage() {
  const { factoryId, refreshTick, triggerRefresh } = useFactory();
  const [data, setData] = useState<OverviewData | null>(null);
  const [rca, setRca] = useState<RootCauseHighlights | null>(null);
  const [graph, setGraph] = useState<GraphSummary | null>(null);
  const [lots, setLots] = useState<MaterialLotItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dateWindow, setDateWindow] = useState<DateWindow>("all");
  const [trendMetric, setTrendMetric] = useState<TrendMetric>("defect_rate_pct");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [intelTab, setIntelTab] = useState<IntelTab>("root_cause");
  const [updatingActionId, setUpdatingActionId] = useState<string | null>(null);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const fid = encodeURIComponent(factoryId);
      const [overviewRes, rcaRes, graphRes, ctxRes] = await Promise.all([
        apiFetch<OverviewData>(`/api/dashboard/overview?factory_id=${fid}`),
        apiFetch<RootCauseHighlights>(`/api/analytics/root-cause?factory_id=${fid}&defect_category=all`).catch(() => null),
        apiFetch<GraphSummary>(`/api/graph/production?factory_id=${fid}`).catch(() => null),
        apiFetch<{ material_lots: MaterialLotItem[] }>(`/api/factory/${fid}/context`).catch(() => null),
      ]);
      setData(overviewRes);
      setRca(rcaRes);
      setGraph(graphRes);
      setLots(ctxRes?.material_lots || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard overview.");
    } finally {
      setLoading(false);
    }
  }, [factoryId]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview, refreshTick]);

  useEffect(() => {
    setSelectedCategory(null);
  }, [factoryId]);

  const cycleActionStatus = async (actionId: string, current: string) => {
    const next = current === "pending" ? "in_progress" : current === "in_progress" ? "verified" : "pending";
    setUpdatingActionId(actionId);
    try {
      await apiFetch(`/api/actions/${actionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ factory_id: factoryId, status: next }),
      });
      triggerRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update action status.");
    } finally {
      setUpdatingActionId(null);
    }
  };

  // Real time-series slice matching selected date window
  const fullTrend = useMemo(() => data?.defect_trend || [], [data]);
  const visibleTrend = useMemo(() => {
    if (dateWindow === "7d") return fullTrend.slice(-7);
    if (dateWindow === "14d") return fullTrend.slice(-14);
    return fullTrend;
  }, [fullTrend, dateWindow]);

  // Period-over-period delta computed strictly when at least 4 daily points exist
  const periodDelta = useMemo(() => {
    if (visibleTrend.length < 4) return null;
    const mid = Math.floor(visibleTrend.length / 2);
    const prev = visibleTrend.slice(0, mid);
    const curr = visibleTrend.slice(mid);
    const sum = (arr: typeof visibleTrend, k: "total_inspected" | "defective") =>
      arr.reduce((acc, item) => acc + (item[k] || 0), 0);

    const prevInsp = sum(prev, "total_inspected");
    const currInsp = sum(curr, "total_inspected");
    const prevDef = sum(prev, "defective");
    const currDef = sum(curr, "defective");
    const prevRate = prevInsp > 0 ? (prevDef / prevInsp) * 100 : 0;
    const currRate = currInsp > 0 ? (currDef / currInsp) * 100 : 0;

    return {
      inspDelta: currInsp - prevInsp,
      defDelta: currDef - prevDef,
      rateDeltaPts: Number((currRate - prevRate).toFixed(1)),
    };
  }, [visibleTrend]);

  const windowSummary = useMemo(() => {
    if (dateWindow === "all" && data) {
      return {
        inspected: data.kpis.total_inspected,
        defective: data.kpis.defective_products,
        ratePct: data.kpis.defect_rate_pct,
      };
    }
    const inspected = visibleTrend.reduce((acc, p) => acc + (p.total_inspected || 0), 0);
    const defective = visibleTrend.reduce((acc, p) => acc + (p.defective || 0), 0);
    return {
      inspected,
      defective,
      ratePct: inspected > 0 ? Number(((defective / inspected) * 100).toFixed(1)) : 0,
    };
  }, [dateWindow, data, visibleTrend]);

  if (loading && !data) {
    return (
      <div className="space-y-5 pt-4">
        <div className="h-56 qg-panel animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 qg-panel animate-pulse" />
          ))}
        </div>
        <div className="h-80 qg-panel animate-pulse" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div role="alert" className="qg-panel border-[#E9A184] p-6 text-[#29343A] mt-6">
        <h1 className="text-sm font-semibold">Unable to connect to QUALITYGRAPH AI backend</h1>
        <p className="text-xs mt-1 text-[#556068]">{error}</p>
        <button
          type="button"
          onClick={() => void fetchOverview()}
          className="mt-3 px-3.5 py-1.5 text-xs font-semibold bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] rounded-md cursor-pointer"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { kpis } = data;
  const health = data.factory_health;
  const distribution = data.defect_distribution || [];
  const activeCategoryObj =
    distribution.find((d) => d.category === selectedCategory) || distribution[0] || null;

  const rankedFactors = rca?.ranked_factors || [];
  const topRootCauses = rankedFactors.slice(0, 2);
  const topHeroFactor = topRootCauses[0] ?? null;

  const materialRiskFactors = rankedFactors.filter(
    (f) => f.dimension === "material_lot" || f.dimension === "supplier"
  );
  const pendingCoaLots = lots.filter((l) => l.certificate_status && l.certificate_status !== "Verified");

  const topMachinesRisk = (data.defects_by_machine || []).slice(0, 2);
  const graphNodes = graph?.nodes || [];
  const graphEdges = graph?.edges || [];
  const topImpactNodes = graphNodes
    .filter((n) => n.data?.risk === "high" || n.data?.risk === "elevated")
    .slice(0, 2);

  const topActions = (data.priority_actions || []).slice(0, 2);

  const machinesHealthy = health ? health.machines_operational === health.machines_total : true;
  const metricLabel =
    trendMetric === "defect_rate_pct"
      ? "Defect Rate (%)"
      : trendMetric === "total_inspected"
      ? "Inspection Volume"
      : "Defective Units";
  const metricColor =
    trendMetric === "defect_rate_pct" ? "#B9684D" : trendMetric === "total_inspected" ? "#2E6F56" : "#9E3A33";

  return (
    <div className="space-y-6">
      {/* Scroll-Driven Industrial Factory Cinema Journey */}
      <FactoryHeroStory
        factoryName={data.factory.name}
        industry={data.factory.industry}
        location={data.factory.location}
        isDemo={data.is_demo_data}
        totalInspected={kpis.total_inspected}
        defectiveProducts={kpis.defective_products}
        defectRatePct={kpis.defect_rate_pct}
        flaggedBatches={kpis.batches_under_investigation}
        exposedInventory={kpis.potentially_affected_inventory}
        nodeCount={graphNodes.length}
        edgeCount={graphEdges.length}
        topFactorLabel={topHeroFactor ? `${topHeroFactor.factor_label} (${topHeroFactor.dimension})` : null}
        topFactorDetail={topHeroFactor ? `${topHeroFactor.defect_rate_pct}% defect rate` : null}
      />

      {/* Interactive Industrial Operations Command Center */}
      <div id="dashboard-workspace" className="space-y-6 pt-2 scroll-mt-16">
        {/* SECTION A — Factory Overview Header */}
        <section
          aria-label="Factory Overview Header"
          className="qg-panel px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-semibold text-[#29343A] tracking-tight">{data.factory.name}</h2>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-mono-tech rounded-full border ${
                  machinesHealthy
                    ? "bg-[#EDF6F2] text-[#2E6F56] border-[#C6E3D7]"
                    : "bg-[#FDF5EA] text-[#9C5E14] border-[#EDD3B0]"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${machinesHealthy ? "bg-[#2E6F56]" : "bg-[#9C5E14]"}`}
                />
                {machinesHealthy
                  ? "All Systems Operational"
                  : `${health ? health.machines_total - health.machines_operational : 1} Machine on Hold`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#556068]">
              <span>
                {data.factory.industry} · {data.factory.location}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono-tech">
                <Calendar className="w-3.5 h-3.5 text-[#9E4F36]" />
                Latest Inspection: {health?.latest_inspection_date || "Live"}
              </span>
            </div>
          </div>

          {/* Date Range Filter Control */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono-tech uppercase text-[#556068]">Window:</span>
            <div role="group" aria-label="Date range window" className="inline-flex border border-[#E8E3DF] rounded-md overflow-hidden bg-white text-xs">
              {(
                [
                  { id: "7d", label: "7 Days" },
                  { id: "14d", label: "14 Days" },
                  { id: "all", label: "All Logged" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={dateWindow === opt.id}
                  onClick={() => setDateWindow(opt.id)}
                  className={`px-3 py-1.5 font-medium transition-colors cursor-pointer ${
                    dateWindow === opt.id
                      ? "bg-[#FFE5D9] text-[#29343A] font-semibold"
                      : "text-[#556068] hover:bg-[#FFF4EF]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION B — Key Performance Indicators (4 Compact KPIs) */}
        <section aria-label="Key Performance Indicators" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* 1. Total Inspections */}
          <div className="qg-panel p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-mono-tech uppercase tracking-wider text-[#556068]">
                <ClipboardCheck className="w-3.5 h-3.5 text-[#2E6F56]" />
                Total Inspections
              </div>
              <div className="mt-1.5 text-2xl font-semibold font-mono-tech text-[#29343A]">
                {windowSummary.inspected}
              </div>
              {periodDelta && (
                <div className="mt-1 text-[11px] text-[#556068] inline-flex items-center gap-1">
                  {periodDelta.inspDelta >= 0 ? (
                    <TrendingUp className="w-3 h-3 text-[#2E6F56]" />
                  ) : (
                    <TrendingDown className="w-3 h-3 text-[#9C5E14]" />
                  )}
                  <span>
                    {periodDelta.inspDelta >= 0 ? "+" : ""}
                    {periodDelta.inspDelta} vs prior half
                  </span>
                </div>
              )}
            </div>
            {visibleTrend.length >= 2 && (
              <div className="w-20 h-11 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={visibleTrend}>
                    <Line type="monotone" dataKey="total_inspected" stroke="#2E6F56" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* 2. Defect Rate */}
          <div className="qg-panel p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-mono-tech uppercase tracking-wider text-[#556068]">
                <Activity className="w-3.5 h-3.5 text-[#9E4F36]" />
                Defect Rate
              </div>
              <div className="mt-1.5 text-2xl font-semibold font-mono-tech text-[#29343A]">
                {windowSummary.ratePct}%
              </div>
              {periodDelta && (
                <div className="mt-1 text-[11px] text-[#556068] inline-flex items-center gap-1">
                  {periodDelta.rateDeltaPts > 0 ? (
                    <TrendingUp className="w-3 h-3 text-[#9E3A33]" />
                  ) : (
                    <TrendingDown className="w-3 h-3 text-[#2E6F56]" />
                  )}
                  <span>
                    {periodDelta.rateDeltaPts > 0 ? "+" : ""}
                    {periodDelta.rateDeltaPts} pts vs prior half
                  </span>
                </div>
              )}
            </div>
            {visibleTrend.length >= 2 && (
              <div className="w-20 h-11 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={visibleTrend}>
                    <Line type="monotone" dataKey="defect_rate_pct" stroke="#B9684D" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* 3. Total Defects */}
          <div className="qg-panel p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-mono-tech uppercase tracking-wider text-[#556068]">
                <AlertTriangle className="w-3.5 h-3.5 text-[#9E3A33]" />
                Total Defects
              </div>
              <div className="mt-1.5 text-2xl font-semibold font-mono-tech text-[#9E3A33]">
                {windowSummary.defective}
              </div>
              {periodDelta && (
                <div className="mt-1 text-[11px] text-[#556068] inline-flex items-center gap-1">
                  {periodDelta.defDelta > 0 ? (
                    <TrendingUp className="w-3 h-3 text-[#9E3A33]" />
                  ) : (
                    <TrendingDown className="w-3 h-3 text-[#2E6F56]" />
                  )}
                  <span>
                    {periodDelta.defDelta > 0 ? "+" : ""}
                    {periodDelta.defDelta} vs prior half
                  </span>
                </div>
              )}
            </div>
            {visibleTrend.length >= 2 && (
              <div className="w-20 h-11 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={visibleTrend}>
                    <Line type="monotone" dataKey="defective" stroke="#9E3A33" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* 4. High-Risk Batches */}
          <div className="qg-panel p-4 border-l-4 border-l-[#E9A184] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-mono-tech uppercase tracking-wider text-[#9E4F36]">
                <ShieldAlert className="w-3.5 h-3.5 text-[#9E4F36]" />
                High-Risk Batches
              </div>
              <div className="mt-1.5 text-2xl font-semibold font-mono-tech text-[#29343A]">
                {kpis.batches_under_investigation}
              </div>
              <div className="mt-1 text-[11px] text-[#556068]">
                {kpis.high_priority_alerts} active investigation alert(s)
              </div>
            </div>
            <Link
              href="/batches?view=batches"
              className="px-2.5 py-1 text-[11px] font-semibold rounded bg-[#FFF4EF] text-[#9E4F36] border border-[#FFE5D9] hover:bg-[#FFE5D9] shrink-0"
            >
              Inspect
            </Link>
          </div>
        </section>

        {/* SECTION C — Production & Quality Trends (Interactive Centerpiece Chart) */}
        <section aria-label="Production & Quality Trends" className="qg-panel p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-[#29343A]">Production &amp; Quality Trends</h3>
              <p className="text-xs text-[#556068] mt-0.5">
                Interactive daily trajectory across {visibleTrend.length} production day(s) — hover points for inspection and defect totals.
              </p>
            </div>

            {/* Metric Switcher */}
            <div role="group" aria-label="Trend metric selector" className="inline-flex border border-[#E8E3DF] rounded-md overflow-hidden bg-white text-xs self-start">
              {(
                [
                  { id: "defect_rate_pct", label: "Defect Rate" },
                  { id: "total_inspected", label: "Inspections" },
                  { id: "defective", label: "Defects" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={trendMetric === m.id}
                  onClick={() => setTrendMetric(m.id)}
                  className={`px-3 py-1.5 font-medium transition-colors cursor-pointer ${
                    trendMetric === m.id
                      ? "bg-[#FFE5D9] text-[#29343A] font-semibold"
                      : "text-[#556068] hover:bg-[#FFF4EF]"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-72 w-full" role="img" aria-label={`Production and quality ${metricLabel} trend chart across ${visibleTrend.length} days`}>
            <div className="w-full h-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={visibleTrend} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="qgTrendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={metricColor} stopOpacity={0.25} />
                    <stop offset="95%" stopColor={metricColor} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E3DF" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: "#556068" }}
                  tickFormatter={(v) => String(v).slice(5)}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: "#556068" }}
                  unit={trendMetric === "defect_rate_pct" ? "%" : ""}
                />
                <Tooltip
                  contentStyle={CHART_TOOLTIP_STYLE}
                  formatter={(value: number, _name, item) => {
                    const row = item?.payload;
                    if (!row) return [value, metricLabel];
                    return [
                      trendMetric === "defect_rate_pct"
                        ? `${value}% (${row.defective} / ${row.total_inspected} parts)`
                        : trendMetric === "total_inspected"
                        ? `${value} parts (${row.defective} defects · ${row.defect_rate_pct}%)`
                        : `${value} defects (${row.defect_rate_pct}% of ${row.total_inspected})`,
                      metricLabel,
                    ];
                  }}
                />
                <Area
                  type="monotone"
                  dataKey={trendMetric}
                  stroke={metricColor}
                  strokeWidth={2.4}
                  fill="url(#qgTrendFill)"
                  activeDot={{ r: 5, fill: metricColor, stroke: "#FFFFFF", strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
            </div>
            {visibleTrend.length > 0 && (
              <ul className="sr-only" aria-label={`Daily ${metricLabel} summary`}>
                {visibleTrend.map((row) => (
                  <li key={row.date}>
                    {row.date}: {row.defect_rate_pct}% defect rate, {row.defective} defective of {row.total_inspected} inspected
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFECE8] text-xs text-[#556068]">
            <div className="flex items-center gap-2">
              <span className="w-3 h-1.5 rounded-full inline-block" style={{ backgroundColor: metricColor }} />
              <span>
                Active Metric: <strong className="text-[#29343A]">{metricLabel}</strong>
              </span>
            </div>
            <Link
              href="/inspections?view=history"
              className="text-[#9E4F36] font-medium hover:underline inline-flex items-center gap-1"
            >
              Open Inspection History <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </section>

        {/* SECTION D — Quality Distribution */}
        <section aria-label="Quality Distribution" className="qg-panel p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#29343A]">Quality Distribution</h3>
              <p className="text-xs text-[#556068] mt-0.5">
                Click any defect class to inspect its share and jump directly to filtered inspection records.
              </p>
            </div>
            <span className="text-xs font-mono-tech text-[#556068]">
              {kpis.defective_products} confirmed surface defects
            </span>
          </div>

          {distribution.length === 0 ? (
            <p className="text-xs text-[#556068] py-6 text-center">No defective records logged for this facility.</p>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {/* Donut Visualization */}
              <div className="lg:col-span-4 h-56 relative" role="img" aria-label="Defect category distribution donut chart">
                <div className="w-full h-full" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={distribution}
                      dataKey="count"
                      nameKey="category"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={86}
                      paddingAngle={2}
                      onClick={(entry) => {
                        if (entry?.category) setSelectedCategory(entry.category);
                      }}
                    >
                      {distribution.map((entry, idx) => (
                        <Cell
                          key={entry.category}
                          fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]}
                          stroke={activeCategoryObj?.category === entry.category ? "#29343A" : "#FFFFFF"}
                          strokeWidth={activeCategoryObj?.category === entry.category ? 2.5 : 1.5}
                          className="cursor-pointer"
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={CHART_TOOLTIP_STYLE}
                      formatter={(val: number, name: string) => [
                        `${val} defects`,
                        String(name).replace(/_/g, " "),
                      ]}
                    />
                  </PieChart>
                </ResponsiveContainer>
                </div>
              </div>

              {/* Clickable Category Bars + Active Category Summary */}
              <div className="lg:col-span-8 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {distribution.map((item, idx) => {
                    const active = activeCategoryObj?.category === item.category;
                    return (
                      <button
                        key={item.category}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedCategory(item.category)}
                        className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? "bg-[#FFF4EF] border-[#E9A184]"
                            : "bg-[#FAF9F7] border-[#E8E3DF] hover:bg-[#FFF4EF]/55"
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="font-semibold text-[#29343A] capitalize flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }}
                            />
                            {item.category.replace(/_/g, " ")}
                          </span>
                          <span className="font-mono-tech text-[#556068]">
                            {item.count} ({item.pct}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#EAE6E1] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(5, item.pct)}%`,
                              backgroundColor: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>

                {activeCategoryObj && (
                  <div className="bg-[#FAF9F7] border border-[#E8E3DF] rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-[#29343A] capitalize">
                        {activeCategoryObj.category.replace(/_/g, " ")}:
                      </span>{" "}
                      <span className="text-[#556068]">
                        {activeCategoryObj.count} recorded cases representing {activeCategoryObj.pct}% of plant surface defects.
                      </span>
                    </div>
                    <Link
                      href={`/inspections?view=categories&category=${encodeURIComponent(activeCategoryObj.category)}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold rounded-md bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] shrink-0"
                    >
                      View {activeCategoryObj.category.replace(/_/g, " ")} Inspections <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        {/* SECTION E — Factory Health */}
        <section aria-label="Factory Health" className="qg-panel p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#29343A] flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#9E4F36]" /> Factory Health
              </h3>
              <p className="text-xs text-[#556068] mt-0.5">
                Equipment operational readiness, batch clearance, and machine-level defect telemetry.
              </p>
            </div>
            <Link
              href="/machines?view=registry"
              className="qg-btn-peach px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 self-start"
            >
              View Machines <ArrowRight className="w-3.5 h-3.5 text-[#9E4F36]" />
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            <div className="lg:col-span-4 grid grid-cols-2 lg:grid-cols-1 gap-3">
              <div className="qg-surface p-3.5">
                <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Machines Operational</div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-2xl font-mono-tech font-semibold text-[#2E6F56]">
                    {health ? `${health.machines_operational} / ${health.machines_total}` : "—"}
                  </span>
                  <StatusBadge
                    value={machinesHealthy ? "operational" : "Inspection Hold"}
                    label={machinesHealthy ? "Healthy" : "Hold Active"}
                  />
                </div>
              </div>

              <div className="qg-surface p-3.5">
                <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Batches Cleared</div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-2xl font-mono-tech font-semibold text-[#29343A]">
                    {health ? `${health.batches_cleared} / ${health.batches_total}` : "—"}
                  </span>
                  <span className="text-[11px] font-mono-tech text-[#556068]">
                    {health ? `${health.batches_flagged} flagged` : ""}
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-8 h-48 w-full" role="img" aria-label="Horizontal bar chart of defect rate percentage by machine">
              <div className="w-full h-full" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={(data.defects_by_machine || []).slice(0, 5)}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E3DF" />
                  <XAxis type="number" tick={{ fontSize: 11, fill: "#556068" }} unit="%" />
                  <YAxis type="category" dataKey="machine_code" tick={{ fontSize: 11, fill: "#29343A" }} width={95} />
                  <Tooltip
                    contentStyle={CHART_TOOLTIP_STYLE}
                    formatter={(v: number, _n, item) => [
                      `${v}% (${item?.payload?.defective ?? 0}/${item?.payload?.total ?? 0})`,
                      item?.payload?.machine_name || "Defect Rate",
                    ]}
                  />
                  <Bar dataKey="defect_rate_pct" radius={[0, 4, 4, 0]}>
                    {(data.defects_by_machine || []).slice(0, 5).map((m) => (
                      <Cell
                        key={m.machine_id}
                        fill={m.defect_rate_pct >= 15 ? "#9E4F36" : m.defect_rate_pct >= 8 ? "#C26B4E" : "#2E6F56"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              </div>
              {(data.defects_by_machine || []).length > 0 && (
                <ul className="sr-only" aria-label="Machine defect rate breakdown">
                  {(data.defects_by_machine || []).slice(0, 5).map((m) => (
                    <li key={m.machine_id}>
                      {m.machine_code}: {m.defect_rate_pct}% defect rate ({m.defective} defective of {m.total})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>

        {/* SECTION F — Risk & Intelligence (Single Active Tab · Max 2 Findings) */}
        <section aria-label="Risk & Intelligence" className="qg-panel p-6 sm:p-7 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[#29343A] tracking-tight">Risk &amp; Intelligence</h2>
              <p className="text-xs text-[#556068]">
                Priority quality signals across root causes, material lots, machines, and downstream batch exposure.
              </p>
            </div>

            <div role="tablist" aria-label="Risk and intelligence categories" className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#F5F2EE] border border-[#E8E3DF]/80 text-xs self-start">
              {(
                [
                  { id: "root_cause", label: "Root Cause Insights" },
                  { id: "material", label: "Material Risk" },
                  { id: "machine", label: "Machine Risk" },
                  { id: "impact", label: "Production Impact" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={intelTab === tab.id}
                  onClick={() => setIntelTab(tab.id)}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                    intelTab === tab.id
                      ? "bg-[#FFE5D9] text-[#29343A] font-semibold shadow-2xs"
                      : "text-[#556068] hover:text-[#29343A] hover:bg-white/60"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {(() => {
            const tabConfig: Record<
              typeof intelTab,
              {
                cards: Array<{ key: string; tag: string; metric: string; title: string; summary: string }>;
                links: Array<{ href: string; label: string; primary?: boolean }>;
              }
            > = {
              root_cause: {
                cards: topRootCauses.map((f) => ({
                  key: `${f.dimension}-${f.factor_id}`,
                  tag: f.dimension.replace(/_x_/g, " × ").replace(/_/g, " "),
                  metric: `${f.statistical_strength.replace(/\s*Statistical Association/i, "")} · ${f.relative_risk}x risk`,
                  title: f.factor_label,
                  summary: `${f.defect_rate_pct}% defect rate across ${f.defective_count}/${f.sample_size} inspected units`,
                })),
                links: [{ href: "/root-cause", label: "Open Root Cause Investigations", primary: true }],
              },
              material: {
                cards: (materialRiskFactors.length > 0 ? materialRiskFactors : pendingCoaLots)
                  .slice(0, 2)
                  .map((item) =>
                    "factor_label" in item
                      ? {
                          key: `${item.dimension}-${item.factor_id}`,
                          tag: item.dimension.replace(/_/g, " "),
                          metric: `${item.defect_rate_pct}% defect rate`,
                          title: item.factor_label,
                          summary: `${item.defective_count} defects in ${item.sample_size} inspected units (RR ${item.relative_risk}x)`,
                        }
                      : {
                          key: String(item.id),
                          tag: "Material Lot",
                          metric: item.certificate_status || "Review",
                          title: `${item.lot_code} (${item.grade})`,
                          summary: `Supplied by ${item.supplier_name}`,
                        },
                  ),
                links: [{ href: "/materials?view=risk", label: "Open Material Risk Analysis", primary: true }],
              },
              machine: {
                cards: topMachinesRisk.map((m) => ({
                  key: String(m.machine_id),
                  tag: m.machine_code,
                  metric: `${m.defect_rate_pct}% defect rate`,
                  title: m.machine_name,
                  summary: `${m.defective} confirmed defects out of ${m.total} inspected components`,
                })),
                links: [{ href: "/machines?view=performance", label: "Open Machine Performance", primary: true }],
              },
              impact: {
                cards: topImpactNodes.map((n) => ({
                  key: n.id,
                  tag: n.data.nodeType.replace("_", " "),
                  metric: `${n.data.defectRatePct}% (${n.data.defective}/${n.data.inspected})`,
                  title: n.data.label,
                  summary: `Lineage graph: ${graphNodes.length} nodes, ${graphEdges.length} edges · ${kpis.potentially_affected_inventory.toLocaleString()} exposed units`,
                })),
                links: [
                  { href: "/graph", label: "Production Graph" },
                  { href: "/intelligence?tab=blast", label: "Open Blast Radius", primary: true },
                ],
              },
            };

            const active = tabConfig[intelTab];
            const LinkIcon =
              intelTab === "root_cause"
                ? Microscope
                : intelTab === "material"
                  ? Package
                  : intelTab === "machine"
                    ? Cpu
                    : Layers;

            return (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                  {active.cards.map((card) => (
                    <div
                      key={card.key}
                      className="rounded-lg bg-[#FAF9F7] border border-[#E8E3DF]/70 p-5 sm:p-6 flex flex-col justify-between gap-3.5 hover:border-[#E9A184]/70 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[11px] font-medium capitalize text-[#556068] flex items-center gap-2 min-w-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#E9A184] shrink-0" />
                          <span className="truncate">{card.tag}</span>
                        </span>
                        <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#FFF4EF] text-[#9A4E36] whitespace-nowrap shrink-0">
                          {card.metric}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-[15px] font-semibold text-[#29343A] leading-snug tracking-tight">
                          {card.title}
                        </div>
                        <p className="text-xs text-[#556068] leading-relaxed">{card.summary}</p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-end gap-5 pt-1">
                  {active.links.map((l) => (
                    <Link
                      key={l.href}
                      href={l.href}
                      className={`text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                        l.primary ? "text-[#9E4F36] hover:text-[#9A4E36] hover:underline" : "text-[#556068] hover:text-[#29343A]"
                      }`}
                    >
                      {l.primary ? <LinkIcon className="w-3.5 h-3.5" /> : <GitFork className="w-3.5 h-3.5" />}
                      {l.label}
                      {l.primary && <ArrowRight className="w-3.5 h-3.5" />}
                    </Link>
                  ))}
                </div>
              </div>
            );
          })()}
        </section>

        {/* SECTION G — Actions Requiring Attention (Max 2 Priority Items) */}
        <section aria-label="Actions Requiring Attention" className="qg-panel p-6 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-[#29343A] flex items-center gap-2 tracking-tight">
                <AlertTriangle className="w-4 h-4 text-[#9E4F36]" /> Actions Requiring Attention
              </h3>
              <p className="text-xs text-[#556068]">
                Priority containment and engineering actions queued for verification.
              </p>
            </div>
            <Link
              href="/actions?view=register"
              className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#FFF4EF] hover:bg-[#FFE5D9] text-[#29343A] border border-[#E8E3DF] inline-flex items-center gap-1.5 self-start transition-colors"
            >
              View All Actions <ArrowRight className="w-3.5 h-3.5 text-[#9E4F36]" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            {topActions.map((a) => {
              const statusLower = a.status.toLowerCase();
              const statusPillClass =
                statusLower === "verified" || statusLower === "closed"
                  ? "bg-[#EDF6F0] text-[#2F6849]"
                  : statusLower === "in_progress" || statusLower === "in progress"
                    ? "bg-[#FFF4EF] text-[#9A4E36]"
                    : "bg-[#FEF6E6] text-[#926220]";

              return (
                <div
                  key={a.id}
                  className="rounded-lg bg-[#FAF9F7] border border-[#E8E3DF]/70 p-5 sm:p-6 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] font-medium capitalize text-[#556068]">{a.action_type}</span>
                    <span className={`text-[11px] font-medium capitalize px-2.5 py-0.5 rounded-full ${statusPillClass}`}>
                      {a.status.replace(/_/g, " ")}
                    </span>
                  </div>

                  <div className="text-sm font-semibold text-[#29343A] leading-relaxed">{a.title}</div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E8E3DF]/70 text-xs text-[#556068]">
                    <div className="flex flex-wrap items-center gap-3">
                      <span>Owner: {a.owner}</span>
                      <span className="text-[#C7CFD5]">•</span>
                      <span>Due {a.due_date}</span>
                    </div>
                    <button
                      type="button"
                      disabled={updatingActionId === a.id}
                      onClick={() => void cycleActionStatus(a.id, a.status)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-[#9A4E36] bg-[#FFF4EF] hover:bg-[#FFE5D9] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Update Status
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
