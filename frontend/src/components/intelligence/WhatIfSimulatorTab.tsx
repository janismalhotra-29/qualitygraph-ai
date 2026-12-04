"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Info, Play, Sliders } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { API_BASE_URL, apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";

interface ScenarioItem {
  scenario_id: string;
  name: string;
  action_type: string;
  target_type: string;
  target_id: string;
  target_label: string;
  metrics: {
    affected_batches_count: number;
    connected_products_count: number;
    units_requiring_inspection: number;
    units_already_cleared: number;
    inventory_awaiting_inspection: number;
    products_already_dispatched: number;
    confirmed_defects_count: number;
    estimated_workload_hours: number;
    estimated_cost_usd: number | null;
    cost_data_complete: boolean;
  };
  batch_breakdown: Array<{
    batch_id: string;
    batch_code: string;
    production_date: string;
    dispatch_status: string;
    explicit_status: string;
    linked_products: number;
    cleared_units: number;
    uninspected_in_plant: number;
    dispatched_units: number;
    units_to_inspect: number;
  }>;
  assumptions: string[];
  methodology_note: string;
  created_at: string;
}

export function WhatIfSimulatorTab() {
  const { factoryId, refreshTick } = useFactory();
  const [context, setContext] = useState<{
    suppliers: Array<{ id: string; supplier_code: string; name: string }>;
    material_lots: Array<{ id: string; lot_code: string; grade: string }>;
    batches: Array<{ id: string; batch_code: string; product_name: string }>;
    machines: Array<{ id: string; machine_code: string; name: string }>;
  } | null>(null);

  const [actionType, setActionType] = useState<string>("quarantine_lot");
  const [targetId, setTargetId] = useState<string>("");
  const [startDate, setStartDate] = useState<string>("2026-11-26");
  const [endDate, setEndDate] = useState<string>("2026-12-03");
  const [coveragePct, setCoveragePct] = useState<number>(100);
  const [minutesPerUnit, setMinutesPerUnit] = useState<number>(2.5);
  const [inspCostPerUnit, setInspCostPerUnit] = useState<string>("1.5");

  const [scenarios, setScenarios] = useState<ScenarioItem[]>([]);
  const [selectedScenario, setSelectedScenario] = useState<ScenarioItem | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTargetId("");
    setSelectedScenario(null);
  }, [factoryId]);

  const loadAll = useCallback(async () => {
    try {
      const [ctx, scenList] = await Promise.all([
        apiFetch<{
          suppliers: Array<{ id: string; supplier_code: string; name: string }>;
          material_lots: Array<{ id: string; lot_code: string; grade: string }>;
          batches: Array<{ id: string; batch_code: string; product_name: string }>;
          machines: Array<{ id: string; machine_code: string; name: string }>;
        }>(`/api/factory/${encodeURIComponent(factoryId)}/context`),
        apiFetch<ScenarioItem[]>(`/api/scenarios?factory_id=${encodeURIComponent(factoryId)}`),
      ]);
      setContext(ctx);
      setScenarios(scenList);
      if (scenList.length > 0) {
        setSelectedScenario((prev) =>
          prev && scenList.some((s) => s.scenario_id === prev.scenario_id) ? prev : scenList[0]
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load simulator context.");
    }
  }, [factoryId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, refreshTick]);

  const targetOptions = React.useMemo(() => {
    if (!context) return [];
    if (actionType === "quarantine_lot") {
      return context.material_lots.map((l) => ({ id: l.id, label: `${l.lot_code} (${l.grade})` }));
    }
    if (actionType === "machine_outage") {
      return context.machines.map((m) => ({ id: m.id, label: `${m.machine_code} — ${m.name}` }));
    }
    if (actionType === "increase_inspection") {
      return [
        ...context.material_lots.map((l) => ({ id: l.id, label: `Lot: ${l.lot_code}` })),
        ...context.machines.map((m) => ({ id: m.id, label: `Machine: ${m.machine_code}` })),
        ...context.batches.map((b) => ({ id: b.id, label: `Batch: ${b.batch_code}` })),
      ];
    }
    return [
      ...context.material_lots.map((l) => ({ id: l.id, label: `Lot: ${l.lot_code}` })),
      ...context.suppliers.map((s) => ({ id: s.id, label: `Supplier: ${s.name}` })),
      ...context.machines.map((m) => ({ id: m.id, label: `Machine: ${m.machine_code}` })),
    ];
  }, [context, actionType]);

  useEffect(() => {
    if (targetOptions.length === 0) return;
    if (!targetId || !targetOptions.some((o) => o.id === targetId)) {
      const pref =
        targetOptions.find((o) => o.id === "lot_al_09b" || o.id === "mch_cnc_b") || targetOptions[0];
      setTargetId(pref.id);
    }
  }, [targetOptions, targetId]);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetId) return;
    setRunning(true);
    setError(null);
    try {
      const created = await apiFetch<ScenarioItem>("/api/scenarios/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          factory_id: factoryId,
          action_type: actionType,
          target_id: targetId,
          start_date: actionType === "machine_outage" ? startDate : undefined,
          end_date: actionType === "machine_outage" ? endDate : undefined,
          coverage_pct: Number(coveragePct),
          minutes_per_unit_inspection: Number(minutesPerUnit),
          inspection_cost_per_unit_usd:
            inspCostPerUnit.trim() !== "" ? Number(inspCostPerUnit) : null,
        }),
      });
      await loadAll();
      setSelectedScenario(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scenario run failed.");
    } finally {
      setRunning(false);
    }
  };

  const chartData = scenarios.slice(0, 6).map((s) => ({
    name: s.name.length > 22 ? `${s.name.slice(0, 20)}..` : s.name,
    "To Inspect": s.metrics.units_requiring_inspection,
    Cleared: s.metrics.units_already_cleared,
    Dispatched: s.metrics.products_already_dispatched,
  }));

  return (
    <div className="space-y-4">
      <div className="bg-sky-50 border border-sky-200 rounded-sm px-4 py-2.5 text-xs text-sky-900 flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#0e6ba8]" />
        <div>
          <span className="font-semibold">Deterministic Simulation Discipline: </span>
          All quantities are computed deterministically from recorded batch lineage, inspections, and dispatch states.
          The simulator never claims an intervention reduces defects by an unverified percentage.
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-sm text-xs">
          {error}
        </div>
      )}

      {/* Scenario Builder */}
      <form onSubmit={handleRun} className="bg-white border border-[#dde2e8] rounded-sm p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#0e6ba8]" /> Configure Intervention Scenario
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={`${API_BASE_URL}/api/scenarios/export/pdf?factory_id=${encodeURIComponent(factoryId)}`}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#0e6ba8] text-white rounded-sm hover:bg-[#0b5687]"
            >
              <Download className="w-3.5 h-3.5" /> Export Scenario PDF
            </a>
            <a
              href={`${API_BASE_URL}/api/scenarios/export/csv?factory_id=${encodeURIComponent(factoryId)}`}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#0b7a75] text-white rounded-sm hover:bg-[#09635f]"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Action</label>
            <select
              value={actionType}
              onChange={(e) => {
                setActionType(e.target.value);
                setTargetId("");
              }}
              className="w-full border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white"
            >
              <option value="quarantine_lot">A. Quarantine Material Lot</option>
              <option value="machine_outage">B. Take Machine Out of Production</option>
              <option value="increase_inspection">C. Increase Inspection Coverage</option>
              <option value="hold_dispatch">D. Hold Pre-Dispatch Inventory</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Target Entity</label>
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full font-mono-tech border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white"
            >
              {targetOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Inspection Coverage (%)
            </label>
            <input
              type="number"
              min={5}
              max={100}
              disabled={actionType === "quarantine_lot"}
              value={actionType === "quarantine_lot" ? 100 : coveragePct}
              onChange={(e) => setCoveragePct(Number(e.target.value))}
              className="w-full font-mono-tech border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 disabled:bg-slate-100"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Mins/Unit &amp; Insp. Cost ($/unit)
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                step="0.5"
                min={0.5}
                value={minutesPerUnit}
                onChange={(e) => setMinutesPerUnit(Number(e.target.value))}
                className="font-mono-tech border border-[#cbd5e1] rounded-sm px-2 py-1.5"
                title="Minutes per unit inspection"
              />
              <input
                type="number"
                step="0.5"
                min={0}
                value={inspCostPerUnit}
                onChange={(e) => setInspCostPerUnit(e.target.value)}
                className="font-mono-tech border border-[#cbd5e1] rounded-sm px-2 py-1.5"
                title="Inspection cost per unit (USD)"
              />
            </div>
          </div>
        </div>

        {actionType === "machine_outage" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs max-w-md">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Outage Window Start</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full font-mono-tech border border-[#cbd5e1] rounded-sm px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Outage Window End</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full font-mono-tech border border-[#cbd5e1] rounded-sm px-2.5 py-1.5"
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={running || !targetId}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#161b22] hover:bg-slate-800 text-white text-xs font-semibold rounded-sm disabled:opacity-50"
        >
          <Play className="w-3.5 h-3.5" />
          {running ? "Running Deterministic Simulation..." : "Run What-If Scenario"}
        </button>
      </form>

      {/* Side-by-Side Scenario Comparison */}
      {scenarios.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-white border border-[#dde2e8] rounded-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-[#dde2e8] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Side-by-Side Scenario Comparison ({scenarios.length})
              </h3>
              <span className="text-xs text-slate-500">Click row for breakdown</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-[#dde2e8] text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2 px-3">Scenario</th>
                    <th className="py-2 px-3">Batches</th>
                    <th className="py-2 px-3">To Inspect</th>
                    <th className="py-2 px-3">Cleared</th>
                    <th className="py-2 px-3">Dispatched</th>
                    <th className="py-2 px-3">Workload</th>
                    <th className="py-2 px-3">Est. Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {scenarios.map((s) => {
                    const active = selectedScenario?.scenario_id === s.scenario_id;
                    return (
                      <tr
                        key={s.scenario_id}
                        onClick={() => setSelectedScenario(s)}
                        className={`cursor-pointer ${active ? "bg-sky-50" : "hover:bg-slate-50"}`}
                      >
                        <td className="py-2 px-3 font-medium text-slate-900">{s.name}</td>
                        <td className="py-2 px-3 font-mono-tech">{s.metrics.affected_batches_count}</td>
                        <td className="py-2 px-3 font-mono-tech font-semibold text-[#0e6ba8]">
                          {s.metrics.units_requiring_inspection}
                        </td>
                        <td className="py-2 px-3 font-mono-tech text-emerald-700">
                          {s.metrics.units_already_cleared}
                        </td>
                        <td className="py-2 px-3 font-mono-tech text-amber-800">
                          {s.metrics.products_already_dispatched}
                        </td>
                        <td className="py-2 px-3 font-mono-tech">{s.metrics.estimated_workload_hours}h</td>
                        <td className="py-2 px-3 font-mono-tech">
                          {s.metrics.estimated_cost_usd !== null
                            ? `$${s.metrics.estimated_cost_usd.toLocaleString()}`
                            : "N/A"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-[#dde2e8] rounded-sm p-4">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              Inspection & Exposure Comparison
            </h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={{ fontSize: "12px", borderRadius: "2px" }} />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Bar dataKey="To Inspect" fill="#0e6ba8" />
                  <Bar dataKey="Cleared" fill="#0b7a75" />
                  <Bar dataKey="Dispatched" fill="#d97706" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Selected Scenario Breakdown */}
      {selectedScenario && (
        <div className="bg-white border border-[#dde2e8] rounded-sm p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">{selectedScenario.name}</h3>
              <p className="text-xs text-slate-600">{selectedScenario.methodology_note}</p>
            </div>
            <span className="font-mono-tech text-xs bg-slate-100 border border-slate-300 px-2.5 py-1 rounded-sm">
              Workload: {selectedScenario.metrics.estimated_workload_hours} hrs
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <div className="font-semibold text-slate-800 mb-1">Deterministic Assumptions</div>
              <ul className="list-disc pl-4 space-y-1 text-slate-600">
                {selectedScenario.assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-sm">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-slate-200 text-slate-500">
                    <th className="py-1.5 px-2.5">Batch</th>
                    <th className="py-1.5 px-2.5">Status</th>
                    <th className="py-1.5 px-2.5">To Inspect</th>
                    <th className="py-1.5 px-2.5">Dispatched</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {selectedScenario.batch_breakdown.map((b) => (
                    <tr key={b.batch_id}>
                      <td className="py-1.5 px-2.5 font-mono-tech font-semibold">{b.batch_code}</td>
                      <td className="py-1.5 px-2.5">{b.explicit_status}</td>
                      <td className="py-1.5 px-2.5 font-mono-tech">{b.units_to_inspect}</td>
                      <td className="py-1.5 px-2.5 font-mono-tech">{b.dispatched_units}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
