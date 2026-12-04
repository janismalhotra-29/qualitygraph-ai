"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  Layers,
  Microscope,
  PackageSearch,
  ShieldAlert,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch, mediaUrl } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { StatusBadge } from "@/components/StatusBadge";

interface OverviewData {
  factory: { id: string; name: string; industry: string; location: string; is_demo: boolean };
  is_demo_data: boolean;
  demo_banner: string;
  kpis: {
    total_inspected: number;
    defective_products: number;
    defect_rate_pct: number;
    batches_under_investigation: number;
    potentially_affected_inventory: number;
    estimated_scrap_rework_cost_usd: number;
    high_priority_alerts: number;
  };
  defect_trend: Array<{ date: string; total_inspected: number; defective: number; defect_rate_pct: number }>;
  defects_by_machine: Array<{ machine_code: string; machine_name: string; total: number; defective: number; defect_rate_pct: number }>;
  defects_by_supplier: Array<{ supplier_code: string; supplier_name: string; total: number; defective: number; defect_rate_pct: number }>;
  defects_by_shift: Array<{ shift: string; total: number; defective: number; defect_rate_pct: number }>;
  recent_inspections: Array<{
    id: string;
    product_code: string;
    batch_code: string;
    product_category: string;
    inspection_date: string;
    is_defective: boolean;
    defect_category: string;
    confidence: number | null;
    prediction_source: string;
    image_path: string | null;
  }>;
  active_investigations: Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    suspected_factor_type: string;
    summary: string;
  }>;
  priority_actions: Array<{
    id: string;
    title: string;
    owner: string;
    due_date: string;
    status: string;
    action_type: string;
    notes: string;
  }>;
}

export default function ExecutiveOverviewPage() {
  const { factoryId, refreshTick, triggerRefresh } = useFactory();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingActionId, setUpdatingActionId] = useState<string | null>(null);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<OverviewData>(
        `/api/dashboard/overview?factory_id=${encodeURIComponent(factoryId)}`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard overview.");
    } finally {
      setLoading(false);
    }
  }, [factoryId]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview, refreshTick]);

  const cycleActionStatus = async (actionId: string, current: string) => {
    const next = current === "pending" ? "in_progress" : current === "in_progress" ? "verified" : "pending";
    setUpdatingActionId(actionId);
    try {
      await apiFetch(`/api/actions/${actionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      triggerRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update action status.");
    } finally {
      setUpdatingActionId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-14 bg-white border border-[#dde2e8] rounded-sm animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 bg-white border border-[#dde2e8] rounded-sm animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-[#dde2e8] rounded-sm animate-pulse" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-sm p-6 text-red-900">
        <h2 className="text-sm font-semibold">Unable to connect to QUALITYGRAPH AI backend</h2>
        <p className="text-xs mt-1">{error}</p>
        <button
          type="button"
          onClick={() => void fetchOverview()}
          className="mt-3 px-3 py-1.5 text-xs font-medium bg-red-700 text-white rounded-sm"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { kpis } = data;

  return (
    <div className="space-y-5">
      {/* Page Header + Demo Disclosure */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white border border-[#dde2e8] px-5 py-4 rounded-sm">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
              Executive Quality Overview
            </h1>
            {data.is_demo_data && (
              <span className="px-2 py-0.5 text-[10px] font-mono-tech uppercase bg-amber-50 text-amber-800 border border-amber-200 rounded-sm">
                Demo Environment
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 mt-0.5">
            {data.factory.name} • {data.factory.industry} • {data.factory.location}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/studio"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0e6ba8] hover:bg-[#0b5687] text-white rounded-sm"
          >
            Inspect Part Image <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            href="/root-cause"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white hover:bg-slate-50 text-slate-800 border border-[#cbd5e1] rounded-sm"
          >
            Open Root-Cause Lab
          </Link>
        </div>
      </div>

      {/* Primary KPI Strip (7 required metrics) */}
      <div className="grid grid-cols-2 md:grid-cols-4 2xl:grid-cols-7 gap-3">
        <div className="bg-white border border-[#dde2e8] p-3.5 rounded-sm">
          <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
            Total Inspected
          </div>
          <div className="mt-1.5 text-2xl font-semibold font-mono-tech text-slate-900">
            {kpis.total_inspected}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Units logged</div>
        </div>

        <div className="bg-white border border-[#dde2e8] p-3.5 rounded-sm">
          <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
            Defective Units
          </div>
          <div className="mt-1.5 text-2xl font-semibold font-mono-tech text-red-700">
            {kpis.defective_products}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Confirmed rejects</div>
        </div>

        <div className="bg-white border border-[#dde2e8] p-3.5 rounded-sm">
          <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
            Defect Rate
          </div>
          <div className="mt-1.5 text-2xl font-semibold font-mono-tech text-slate-900">
            {kpis.defect_rate_pct}%
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Plant baseline</div>
        </div>

        <div className="bg-white border border-[#dde2e8] p-3.5 rounded-sm">
          <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider flex items-center gap-1">
            <Microscope className="w-3.5 h-3.5 text-[#0e6ba8]" /> Flagged Batches
          </div>
          <div className="mt-1.5 text-2xl font-semibold font-mono-tech text-[#0e6ba8]">
            {kpis.batches_under_investigation}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Under trace / hold</div>
        </div>

        <div className="bg-white border border-[#dde2e8] p-3.5 rounded-sm">
          <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-amber-700" /> Affected Inv.
          </div>
          <div className="mt-1.5 text-2xl font-semibold font-mono-tech text-amber-700">
            {kpis.potentially_affected_inventory}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Units needing review</div>
        </div>

        <div className="bg-white border border-[#dde2e8] p-3.5 rounded-sm">
          <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider flex items-center gap-1">
            <DollarSign className="w-3.5 h-3.5 text-slate-600" /> Est. Scrap Cost
          </div>
          <div className="mt-1.5 text-2xl font-semibold font-mono-tech text-slate-900">
            ${kpis.estimated_scrap_rework_cost_usd.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">From batch rates</div>
        </div>

        <div className="bg-white border border-red-200 bg-red-50/40 p-3.5 rounded-sm">
          <div className="text-[11px] font-medium text-red-800 uppercase tracking-wider flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5" /> Priority Alerts
          </div>
          <div className="mt-1.5 text-2xl font-semibold font-mono-tech text-red-700">
            {kpis.high_priority_alerts}
          </div>
          <div className="mt-1 text-[11px] text-red-700">Critical / High open</div>
        </div>
      </div>

      {/* Analytical Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. Defect-Rate Trend */}
        <section className="bg-white border border-[#dde2e8] rounded-sm p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Defect-Rate Trend Over Time</h2>
              <p className="text-[11px] text-slate-500">Daily percentage of inspected parts flagged defective</p>
            </div>
            <span className="text-[11px] font-mono-tech text-slate-500">14-Day Window</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.defect_trend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#6b7280" }} tickFormatter={(v) => String(v).slice(5)} />
                <YAxis tick={{ fontSize: 10, fill: "#6b7280" }} unit="%" />
                <Tooltip
                  contentStyle={{ fontSize: "12px", borderRadius: "2px", borderColor: "#cbd5e1" }}
                  formatter={(value: number) => [`${value}%`, "Defect Rate"]}
                />
                <Area
                  type="monotone"
                  dataKey="defect_rate_pct"
                  stroke="#0e6ba8"
                  strokeWidth={2}
                  fill="#0e6ba8"
                  fillOpacity={0.12}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 2. Defects by Machine */}
        <section className="bg-white border border-[#dde2e8] rounded-sm p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Defect Concentration by Machine</h2>
              <p className="text-[11px] text-slate-500">Defect rate (%) across shop-floor equipment</p>
            </div>
            <Link href="/root-cause" className="text-[11px] text-[#0e6ba8] hover:underline font-medium">
              Statistical Details →
            </Link>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.defects_by_machine} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="machine_code" tick={{ fontSize: 10, fill: "#374151" }} />
                <YAxis tick={{ fontSize: 10, fill: "#6b7280" }} unit="%" />
                <Tooltip
                  contentStyle={{ fontSize: "12px", borderRadius: "2px", borderColor: "#cbd5e1" }}
                  formatter={(value: number, _name, item) => [
                    `${value}% (${item.payload.defective}/${item.payload.total})`,
                    item.payload.machine_name,
                  ]}
                />
                <Bar dataKey="defect_rate_pct" fill="#0b7a75" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 3. Defects by Supplier */}
        <section className="bg-white border border-[#dde2e8] rounded-sm p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Defect Rate by Raw-Material Supplier</h2>
              <p className="text-[11px] text-slate-500">Supplier lineage aggregated across consumed material lots</p>
            </div>
            <Link href="/impact" className="text-[11px] text-[#0e6ba8] hover:underline font-medium">
              Trace Lots →
            </Link>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.defects_by_supplier} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="supplier_code" tick={{ fontSize: 10, fill: "#374151" }} />
                <YAxis tick={{ fontSize: 10, fill: "#6b7280" }} unit="%" />
                <Tooltip
                  contentStyle={{ fontSize: "12px", borderRadius: "2px", borderColor: "#cbd5e1" }}
                  formatter={(value: number, _name, item) => [
                    `${value}% (${item.payload.defective}/${item.payload.total})`,
                    item.payload.supplier_name,
                  ]}
                />
                <Bar dataKey="defect_rate_pct" fill="#334155" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 4. Defects by Shift */}
        <section className="bg-white border border-[#dde2e8] rounded-sm p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Defect Rate by Production Shift</h2>
              <p className="text-[11px] text-slate-500">Comparison across Day, Swing, and Night shift runs</p>
            </div>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.defects_by_shift} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="shift" tick={{ fontSize: 11, fill: "#374151" }} />
                <YAxis tick={{ fontSize: 10, fill: "#6b7280" }} unit="%" />
                <Tooltip
                  contentStyle={{ fontSize: "12px", borderRadius: "2px", borderColor: "#cbd5e1" }}
                  formatter={(value: number, _name, item) => [
                    `${value}% (${item.payload.defective}/${item.payload.total})`,
                    `${item.payload.shift} Shift`,
                  ]}
                />
                <Bar dataKey="defect_rate_pct" fill="#0e6ba8" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Investigations + Priority Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Active Investigations */}
        <section className="bg-white border border-[#dde2e8] rounded-sm p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" /> Active Quality Investigations
            </h2>
            <Link href="/root-cause" className="text-xs text-[#0e6ba8] hover:underline font-medium">
              Analyze Evidence
            </Link>
          </div>
          <div className="divide-y divide-slate-200">
            {data.active_investigations.map((inv) => (
              <div key={inv.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900">{inv.title}</div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <StatusBadge value={inv.priority} />
                    <StatusBadge value={inv.status} />
                  </div>
                </div>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{inv.summary}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Link
                    href="/graph"
                    className="text-[11px] font-medium text-[#0e6ba8] hover:underline"
                  >
                    Inspect Lineage Graph →
                  </Link>
                  <Link
                    href="/impact"
                    className="text-[11px] font-medium text-[#0b7a75] hover:underline"
                  >
                    Trace Affected Batches →
                  </Link>
                  <Link
                    href="/experiments"
                    className="text-[11px] font-medium text-slate-700 hover:underline"
                  >
                    Plan Verification Test →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Priority Action List */}
        <section className="bg-white border border-[#dde2e8] rounded-sm p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-[#0e6ba8]" /> Priority Action List
            </h2>
            <Link href="/reports" className="text-xs text-[#0e6ba8] hover:underline font-medium">
              Full Report
            </Link>
          </div>
          <div className="divide-y divide-slate-200">
            {data.priority_actions.map((act) => (
              <div key={act.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900">{act.title}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {act.action_type} • Owner: {act.owner} • Due: <span className="font-mono-tech">{act.due_date}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">{act.notes}</p>
                </div>
                <button
                  type="button"
                  disabled={updatingActionId === act.id}
                  onClick={() => void cycleActionStatus(act.id, act.status)}
                  className="shrink-0 flex flex-col items-end gap-1 group"
                  title="Click to advance action status"
                >
                  <StatusBadge value={act.status} />
                  <span className="text-[10px] text-[#0e6ba8] group-hover:underline flex items-center gap-0.5">
                    <CheckCircle2 className="w-3 h-3" /> Update
                  </span>
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Recent Inspections Table */}
      <section className="bg-white border border-[#dde2e8] rounded-sm">
        <div className="px-4 py-3 border-b border-[#dde2e8] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <PackageSearch className="w-4 h-4 text-[#0e6ba8]" /> Recent Component Inspections
          </h2>
          <Link href="/studio" className="text-xs font-medium text-[#0e6ba8] hover:underline">
            New Vision Inspection →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#f8fafc] border-b border-[#dde2e8] text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4 font-semibold">Sample</th>
                <th className="py-2.5 px-4 font-semibold">Product Code</th>
                <th className="py-2.5 px-4 font-semibold">Batch</th>
                <th className="py-2.5 px-4 font-semibold">Category</th>
                <th className="py-2.5 px-4 font-semibold">Result</th>
                <th className="py-2.5 px-4 font-semibold">Confidence</th>
                <th className="py-2.5 px-4 font-semibold">Source</th>
                <th className="py-2.5 px-4 font-semibold">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {data.recent_inspections.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50">
                  <td className="py-2 px-4">
                    {item.image_path ? (
                      <img
                        src={mediaUrl(item.image_path)}
                        alt={item.product_code}
                        className="w-10 h-8 object-cover border border-slate-300 rounded-sm"
                      />
                    ) : (
                      <div className="w-10 h-8 bg-slate-100 border border-slate-200 rounded-sm" />
                    )}
                  </td>
                  <td className="py-2 px-4 font-mono-tech font-medium text-slate-900">{item.product_code}</td>
                  <td className="py-2 px-4 font-mono-tech text-slate-700">{item.batch_code}</td>
                  <td className="py-2 px-4 text-slate-700">{item.product_category}</td>
                  <td className="py-2 px-4">
                    <StatusBadge
                      value={item.is_defective ? "verified_defect" : "cleared_after_inspection"}
                      label={item.is_defective ? item.defect_category : "normal"}
                    />
                  </td>
                  <td className="py-2 px-4 font-mono-tech text-slate-700">
                    {item.confidence !== null ? `${(item.confidence * 100).toFixed(1)}%` : "—"}
                  </td>
                  <td className="py-2 px-4 text-slate-500 text-[11px]">
                    {item.prediction_source.replace(/_/g, " ")}
                  </td>
                  <td className="py-2 px-4 font-mono-tech text-slate-600">{item.inspection_date}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
