"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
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
import { addDays, today } from "@/engine/dates";
import { rupees } from "@/engine/money";
import { scenariosToCsv, type Scenario } from "@/engine/scenarios";
import { apiFetch } from "@/lib/api";
import { downloadText } from "@/lib/download";
import { useFactory } from "@/context/FactoryContext";

type ScenarioItem = Scenario;

export function WhatIfSimulatorTab() {
  const { factoryId, activeFactory, refreshTick } = useFactory();
  const [context, setContext] = useState<{
    suspect: { type: string; id: string } | null;
    suppliers: Array<{ id: string; supplier_code: string; name: string }>;
    material_lots: Array<{ id: string; lot_code: string; grade: string }>;
    batches: Array<{ id: string; batch_code: string; product_name: string }>;
    machines: Array<{ id: string; machine_code: string; name: string }>;
  } | null>(null);

  const [actionType, setActionType] = useState<string>("quarantine_lot");
  const [targetId, setTargetId] = useState<string>("");
  const [startDate, setStartDate] = useState(() => addDays(today(), -7));
  const [endDate, setEndDate] = useState(today);
  const [coveragePct, setCoveragePct] = useState<number>(100);
  const [minutesPerUnit, setMinutesPerUnit] = useState<number>(2.5);
  const [inspCostPerUnit, setInspCostPerUnit] = useState<string>("25");

  const [scenarios, setScenarios] = useState<ScenarioItem[]>([]);
  const [selectedScenario, setSelectedScenario] = useState<ScenarioItem | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTargetId("");
    setSelectedScenario(null);
  }, [factoryId]);

  const request = useRef(0);
  const loadAll = useCallback(async () => {
    const mine = ++request.current;
    try {
      const [ctx, scenList] = await Promise.all([
        apiFetch<{
          suspect: { type: string; id: string } | null;
    suppliers: Array<{ id: string; supplier_code: string; name: string }>;
          material_lots: Array<{ id: string; lot_code: string; grade: string }>;
          batches: Array<{ id: string; batch_code: string; product_name: string }>;
          machines: Array<{ id: string; machine_code: string; name: string }>;
        }>(`/api/factory/${encodeURIComponent(factoryId)}/context`),
        apiFetch<ScenarioItem[]>(`/api/scenarios?factory_id=${encodeURIComponent(factoryId)}`),
      ]);
      // Another plant or filter was chosen while this one loaded.
      if (mine !== request.current) return;
      setContext(ctx);
      // Without lots on record there is no lot to hold.
      if (ctx.material_lots.length === 0) setActionType((type) => (type === "quarantine_lot" ? "hold_dispatch" : type));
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
        targetOptions.find((o) => o.id === context?.suspect?.id) || targetOptions[0];
      setTargetId(pref.id);
    }
  }, [targetOptions, targetId, context]);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetId) return;
    setRunning(true);
    setError(null);
    try {
      const created = await apiFetch<ScenarioItem>("/api/scenarios/run", {
        method: "POST",
        body: JSON.stringify({
          factory_id: factoryId,
          action_type: actionType,
          target_id: targetId,
          start_date: actionType === "machine_outage" ? startDate : undefined,
          end_date: actionType === "machine_outage" ? endDate : undefined,
          coverage_pct: Number(coveragePct),
          minutes_per_unit_inspection: Number(minutesPerUnit),
          inspection_cost_per_unit:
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
    Shipped: s.metrics.products_already_dispatched,
  }));

  return (
    <div className="space-y-4">
      <div className="bg-wash border border-link/30 rounded-lg px-4 py-2.5 text-xs text-ink flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-link" />
        <div>
          Compare the work and cost of each response before you choose one. The numbers are counted from your batches and
          inspections. They do not predict how many defects a response would prevent.
        </div>
      </div>

      {error && (
        <div role="alert" className="qg-panel border-fault-line bg-fault-wash text-fault px-4 py-3 text-xs">
          {error}
        </div>
      )}

      <form onSubmit={handleRun} className="qg-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-ink flex items-center gap-2">
            <Sliders className="w-4 h-4 text-link" /> What would you like to try?
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={scenarios.length === 0}
              onClick={() => downloadText("what-if-comparison.csv", scenariosToCsv(activeFactory?.name ?? "", scenarios))}
              className="qg-btn-quiet inline-flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" /> Download as CSV
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div>
            <label htmlFor="sim-action" className="block text-2xs font-semibold text-ink mb-1">Response</label>
            <select
              id="sim-action"
              value={actionType}
              onChange={(e) => {
                setActionType(e.target.value);
                setTargetId("");
              }}
              className="qg-input w-full px-2.5 py-1.5"
            >
              <option value="quarantine_lot">Hold a material lot</option>
              <option value="machine_outage">Stop a machine</option>
              <option value="increase_inspection">Inspect more parts</option>
              <option value="hold_dispatch">Hold stock before it ships</option>
            </select>
          </div>

          <div>
            <label htmlFor="sim-target" className="block text-2xs font-semibold text-ink mb-1">On what?</label>
            <select id="sim-target" value={targetId} onChange={(e) => setTargetId(e.target.value)} className="qg-input w-full font-data px-2.5 py-1.5">
              {targetOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sim-coverage" className="block text-2xs font-semibold text-ink mb-1">
              Parts to inspect (%)
            </label>
            <input
              id="sim-coverage"
              type="number"
              min={5}
              max={100}
              disabled={actionType === "quarantine_lot"}
              value={actionType === "quarantine_lot" ? 100 : coveragePct}
              onChange={(e) => setCoveragePct(Number(e.target.value))}
              className="qg-input w-full font-data px-2.5 py-1.5 disabled:opacity-50"
            />
          </div>

          <div>
            <span className="block text-2xs font-semibold text-ink mb-1">
              Minutes and cost (₹) to check one part
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                step="0.5"
                min={0.5}
                aria-label="Minutes to inspect one part"
                value={minutesPerUnit}
                onChange={(e) => setMinutesPerUnit(Number(e.target.value))}
                className="qg-input font-data px-2 py-1.5"
                title="Minutes to inspect one part"
              />
              <input
                type="number"
                step="0.5"
                min={0}
                aria-label="Cost to inspect one part, in rupees"
                value={inspCostPerUnit}
                onChange={(e) => setInspCostPerUnit(e.target.value)}
                className="qg-input font-data px-2 py-1.5"
                title="Cost to inspect one part, in rupees"
              />
            </div>
          </div>
        </div>

        {actionType === "machine_outage" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs max-w-md">
            <div>
              <label htmlFor="sim-start" className="block text-2xs font-semibold text-ink mb-1">Stopped from</label>
              <input id="sim-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="qg-input w-full font-data px-2.5 py-1.5" />
            </div>
            <div>
              <label htmlFor="sim-end" className="block text-2xs font-semibold text-ink mb-1">Stopped until</label>
              <input id="sim-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="qg-input w-full font-data px-2.5 py-1.5" />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={running || !targetId}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-signal hover:bg-signal-hover text-ink border border-signal-line text-xs font-semibold rounded-md disabled:opacity-50 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 text-link" />
          {running ? "Calculating" : "Calculate"}
        </button>
      </form>

      {scenarios.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 qg-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-line bg-surface flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">
                Compare responses
              </h2>
              <span className="text-xs font-data text-muted">Select a row for its batches</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="qg-table-head">
                    <th className="py-2 px-3">Response</th>
                    <th className="py-2 px-3">Batches</th>
                    <th className="py-2 px-3">To Inspect</th>
                    <th className="py-2 px-3">Cleared</th>
                    <th className="py-2 px-3">Shipped</th>
                    <th className="py-2 px-3">Work</th>
                    <th className="py-2 px-3">Cost</th>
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
                        <td className="py-2 px-3 font-medium text-ink">{s.name}</td>
                        <td className="py-2 px-3 font-data text-muted">{s.metrics.affected_batches_count}</td>
                        <td className="py-2 px-3 font-data font-semibold text-link">
                          {s.metrics.units_requiring_inspection}
                        </td>
                        <td className="py-2 px-3 font-data text-ok">
                          {s.metrics.units_already_cleared}
                        </td>
                        <td className="py-2 px-3 font-data text-link">
                          {s.metrics.products_already_dispatched}
                        </td>
                        <td className="py-2 px-3 font-data text-ink">{s.metrics.estimated_workload_hours}h</td>
                        <td className="py-2 px-3 font-data text-ink">
                          {s.metrics.estimated_cost !== null ? rupees(s.metrics.estimated_cost) : "Cost missing"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 qg-panel p-4">
            <h2 className="text-sm font-semibold text-ink mb-3">Parts affected by each response</h2>
            <div className="h-56 w-full" role="img" aria-label="Bar chart comparing parts to inspect, cleared and shipped for each response">
              <div className="w-full h-full" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: "var(--color-muted)" }} />
                  <YAxis tick={{ fontSize: 10, fill: "var(--color-muted)" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--color-ink)",
                      borderColor: "var(--color-ink)",
                      borderRadius: "6px",
                      color: "#FFFFFF",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px", color: "var(--color-muted)" }} />
                  <Bar dataKey="To Inspect" fill="var(--color-link)" />
                  <Bar dataKey="Cleared" fill="var(--color-ok)" />
                  <Bar dataKey="Shipped" fill="var(--color-steel-300)" />
                </BarChart>
              </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedScenario && (
        <div className="qg-panel p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">{selectedScenario.name}</h2>
              <p className="text-xs text-muted">{selectedScenario.methodology_note}</p>
            </div>
            <span className="font-data text-xs bg-ok-wash border border-ok-line text-ok font-semibold px-2.5 py-1 rounded">
              Work: {selectedScenario.metrics.estimated_workload_hours} hrs
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <div className="font-semibold text-ink mb-1">How this was worked out</div>
              <ul className="list-disc pl-4 space-y-1 text-muted">
                {selectedScenario.assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>

            <div className="overflow-x-auto border border-line rounded-lg">
              <table className="w-full text-left border-collapse text-2xs">
                <thead>
                  <tr className="qg-table-head">
                    <th className="py-1.5 px-2.5">Batch</th>
                    <th className="py-1.5 px-2.5">Status</th>
                    <th className="py-1.5 px-2.5">To Inspect</th>
                    <th className="py-1.5 px-2.5">Shipped</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedScenario.batch_breakdown.map((b) => (
                    <tr key={b.batch_id} className="qg-table-row">
                      <td className="py-1.5 px-2.5 font-data font-semibold text-ink">{b.batch_code}</td>
                      <td className="py-1.5 px-2.5 text-muted">{b.explicit_status}</td>
                      <td className="py-1.5 px-2.5 font-data text-link">{b.units_to_inspect}</td>
                      <td className="py-1.5 px-2.5 font-data text-link">{b.dispatched_units}</td>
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
