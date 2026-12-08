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
      <div className="bg-[#FFF4EF] border border-[#E9A184]/60 rounded-lg px-4 py-2.5 text-xs text-[#29343A] flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#9E4F36]" />
        <div>
          <span className="font-semibold">Deterministic Simulation Discipline: </span>
          All quantities are computed deterministically from recorded batch lineage, inspections, and dispatch states.
          The simulator never claims an intervention reduces defects by an unverified percentage.
        </div>
      </div>

      {error && (
        <div role="alert" className="qg-panel border-[#ECCACA] bg-[#FBF0EF] text-[#9E3A33] px-4 py-3 text-xs">
          {error}
        </div>
      )}

      <form onSubmit={handleRun} className="qg-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-[#29343A] flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#9E4F36]" /> Configure Intervention Scenario
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={`${API_BASE_URL}/api/scenarios/export/pdf?factory_id=${encodeURIComponent(factoryId)}`}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] rounded-md"
            >
              <Download className="w-3.5 h-3.5 text-[#9E4F36]" /> Export Scenario PDF
            </a>
            <a
              href={`${API_BASE_URL}/api/scenarios/export/csv?factory_id=${encodeURIComponent(factoryId)}`}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#29343A] hover:bg-[#38474F] text-white rounded-md"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div>
            <label htmlFor="sim-action" className="block text-[11px] font-semibold text-[#29343A] mb-1">Action</label>
            <select
              id="sim-action"
              value={actionType}
              onChange={(e) => {
                setActionType(e.target.value);
                setTargetId("");
              }}
              className="qg-input w-full px-2.5 py-1.5"
            >
              <option value="quarantine_lot">A. Quarantine Material Lot</option>
              <option value="machine_outage">B. Take Machine Out of Production</option>
              <option value="increase_inspection">C. Increase Inspection Coverage</option>
              <option value="hold_dispatch">D. Hold Pre-Dispatch Inventory</option>
            </select>
          </div>

          <div>
            <label htmlFor="sim-target" className="block text-[11px] font-semibold text-[#29343A] mb-1">Target Entity</label>
            <select id="sim-target" value={targetId} onChange={(e) => setTargetId(e.target.value)} className="qg-input w-full font-mono-tech px-2.5 py-1.5">
              {targetOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sim-coverage" className="block text-[11px] font-semibold text-[#29343A] mb-1">
              Inspection Coverage (%)
            </label>
            <input
              id="sim-coverage"
              type="number"
              min={5}
              max={100}
              disabled={actionType === "quarantine_lot"}
              value={actionType === "quarantine_lot" ? 100 : coveragePct}
              onChange={(e) => setCoveragePct(Number(e.target.value))}
              className="qg-input w-full font-mono-tech px-2.5 py-1.5 disabled:opacity-50"
            />
          </div>

          <div>
            <span className="block text-[11px] font-semibold text-[#29343A] mb-1">
              Mins/Unit &amp; Insp. Cost ($/unit)
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                step="0.5"
                min={0.5}
                aria-label="Minutes per unit inspection"
                value={minutesPerUnit}
                onChange={(e) => setMinutesPerUnit(Number(e.target.value))}
                className="qg-input font-mono-tech px-2 py-1.5"
                title="Minutes per unit inspection"
              />
              <input
                type="number"
                step="0.5"
                min={0}
                aria-label="Inspection cost per unit in USD"
                value={inspCostPerUnit}
                onChange={(e) => setInspCostPerUnit(e.target.value)}
                className="qg-input font-mono-tech px-2 py-1.5"
                title="Inspection cost per unit (USD)"
              />
            </div>
          </div>
        </div>

        {actionType === "machine_outage" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs max-w-md">
            <div>
              <label htmlFor="sim-start" className="block text-[11px] font-semibold text-[#29343A] mb-1">Outage Window Start</label>
              <input id="sim-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="qg-input w-full font-mono-tech px-2.5 py-1.5" />
            </div>
            <div>
              <label htmlFor="sim-end" className="block text-[11px] font-semibold text-[#29343A] mb-1">Outage Window End</label>
              <input id="sim-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="qg-input w-full font-mono-tech px-2.5 py-1.5" />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={running || !targetId}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] text-xs font-semibold rounded-md disabled:opacity-50 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 text-[#9E4F36]" />
          {running ? "Running Deterministic Simulation..." : "Run What-If Scenario"}
        </button>
      </form>

      {scenarios.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 qg-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E8E3DF] bg-[#FAF9F7] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#29343A]">
                Side-by-Side Scenario Comparison ({scenarios.length})
              </h2>
              <span className="text-xs font-mono-tech text-[#556068]">Click row for breakdown</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="qg-table-head">
                    <th className="py-2 px-3">Scenario</th>
                    <th className="py-2 px-3">Batches</th>
                    <th className="py-2 px-3">To Inspect</th>
                    <th className="py-2 px-3">Cleared</th>
                    <th className="py-2 px-3">Dispatched</th>
                    <th className="py-2 px-3">Workload</th>
                    <th className="py-2 px-3">Est. Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {scenarios.map((s) => {
                    const active = selectedScenario?.scenario_id === s.scenario_id;
                    return (
                      <tr
                        key={s.scenario_id}
                        tabIndex={0}
                        aria-selected={active}
                        onClick={() => setSelectedScenario(s)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedScenario(s);
                          }
                        }}
                        className={`cursor-pointer ${active ? "qg-table-row-selected" : "qg-table-row"}`}
                      >
                        <td className="py-2 px-3 font-medium text-[#29343A]">{s.name}</td>
                        <td className="py-2 px-3 font-mono-tech text-[#4B5860]">{s.metrics.affected_batches_count}</td>
                        <td className="py-2 px-3 font-mono-tech font-semibold text-[#426B82]">
                          {s.metrics.units_requiring_inspection}
                        </td>
                        <td className="py-2 px-3 font-mono-tech text-[#2E6F56]">
                          {s.metrics.units_already_cleared}
                        </td>
                        <td className="py-2 px-3 font-mono-tech text-[#9E4F36]">
                          {s.metrics.products_already_dispatched}
                        </td>
                        <td className="py-2 px-3 font-mono-tech text-[#29343A]">{s.metrics.estimated_workload_hours}h</td>
                        <td className="py-2 px-3 font-mono-tech text-[#29343A]">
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

          <div className="lg:col-span-5 qg-panel p-4">
            <h2 className="text-sm font-semibold text-[#29343A] mb-3">Inspection &amp; Exposure Comparison</h2>
            <div className="h-56 w-full" role="img" aria-label="Bar chart comparing To Inspect, Cleared, and Dispatched unit counts across scenarios">
              <div className="w-full h-full" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E3DF" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#4B5860" }} />
                  <YAxis tick={{ fontSize: 10, fill: "#556068" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#29343A",
                      borderColor: "#1E272B",
                      borderRadius: "6px",
                      color: "#FFFFFF",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px", color: "#4B5860" }} />
                  <Bar dataKey="To Inspect" fill="#426B82" />
                  <Bar dataKey="Cleared" fill="#2E6F56" />
                  <Bar dataKey="Dispatched" fill="#C26B4E" />
                </BarChart>
              </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedScenario && (
        <div className="qg-panel p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E3DF] pb-2">
            <div>
              <h2 className="text-sm font-semibold text-[#29343A]">{selectedScenario.name}</h2>
              <p className="text-xs text-[#556068]">{selectedScenario.methodology_note}</p>
            </div>
            <span className="font-mono-tech text-xs bg-[#EDF6F2] border border-[#C6E3D7] text-[#2E6F56] font-semibold px-2.5 py-1 rounded">
              Workload: {selectedScenario.metrics.estimated_workload_hours} hrs
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <div className="font-semibold text-[#29343A] mb-1">Deterministic Assumptions</div>
              <ul className="list-disc pl-4 space-y-1 text-[#556068]">
                {selectedScenario.assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>

            <div className="overflow-x-auto border border-[#E8E3DF] rounded-lg">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="qg-table-head">
                    <th className="py-1.5 px-2.5">Batch</th>
                    <th className="py-1.5 px-2.5">Status</th>
                    <th className="py-1.5 px-2.5">To Inspect</th>
                    <th className="py-1.5 px-2.5">Dispatched</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedScenario.batch_breakdown.map((b) => (
                    <tr key={b.batch_id} className="qg-table-row">
                      <td className="py-1.5 px-2.5 font-mono-tech font-semibold text-[#29343A]">{b.batch_code}</td>
                      <td className="py-1.5 px-2.5 text-[#4B5860]">{b.explicit_status}</td>
                      <td className="py-1.5 px-2.5 font-mono-tech text-[#426B82]">{b.units_to_inspect}</td>
                      <td className="py-1.5 px-2.5 font-mono-tech text-[#9E4F36]">{b.dispatched_units}</td>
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
