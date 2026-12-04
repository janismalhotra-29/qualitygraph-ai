"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Info, Layers, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { StatusBadge } from "@/components/StatusBadge";

interface AffectedBatch {
  batch_id: string;
  batch_code: string;
  product_category: string;
  product_name: string;
  production_date: string;
  shift: string;
  quantity_produced: number;
  unit_cost_usd: number;
  exposure_value_usd: number;
  dispatch_status: string;
  investigation_status: string;
  investigation_status_label: string;
  material_lot_code: string;
  supplier_name: string;
  machine_code: string;
  machine_name: string;
  inspected_count: number;
  defective_count: number;
  observed_defect_rate_pct: number;
  inclusion_reasons: string[];
  recommended_priority: string;
}

interface ImpactResponse {
  trace_criteria: {
    focus_lot_id: string | null;
    focus_lot_code: string | null;
    focus_machine_id: string | null;
    focus_machine_code: string | null;
    focus_supplier_id: string | null;
    focus_supplier_name: string | null;
  };
  policy_notice: string;
  inventory_summary: {
    total_affected_units: number;
    awaiting_dispatch_units: number;
    dispatched_units: number;
    in_qc_units: number;
    quarantined_units: number;
    estimated_exposure_usd: number;
  };
  affected_batches: AffectedBatch[];
}

export default function AffectedBatchImpactPage() {
  const { factoryId, refreshTick, triggerRefresh } = useFactory();
  const [lots, setLots] = useState<Array<{ id: string; lot_code: string }>>([]);
  const [machines, setMachines] = useState<Array<{ id: string; machine_code: string; name: string }>>([]);
  const [selectedLot, setSelectedLot] = useState("");
  const [selectedMachine, setSelectedMachine] = useState("");
  const [data, setData] = useState<ImpactResponse | null>(null);
  const [selectedBatch, setSelectedBatch] = useState<AffectedBatch | null>(null);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadContextAndImpact = useCallback(async () => {
    setError(null);
    try {
      const ctx = await apiFetch<{
        material_lots: Array<{ id: string; lot_code: string }>;
        machines: Array<{ id: string; machine_code: string; name: string }>;
      }>(`/api/factory/${encodeURIComponent(factoryId)}/context`);
      setLots(ctx.material_lots);
      setMachines(ctx.machines);

      const qs = new URLSearchParams({ factory_id: factoryId });
      if (selectedLot) qs.set("lot_id", selectedLot);
      if (selectedMachine) qs.set("machine_id", selectedMachine);
      const res = await apiFetch<ImpactResponse>(`/api/impact/batches?${qs.toString()}`);
      setData(res);
      setSelectedBatch((prev) =>
        prev
          ? res.affected_batches.find((b) => b.batch_id === prev.batch_id) || res.affected_batches[0] || null
          : res.affected_batches[0] || null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to compute affected batch impact.");
    }
  }, [factoryId, selectedLot, selectedMachine]);

  useEffect(() => {
    setSelectedLot("");
    setSelectedMachine("");
    setSelectedBatch(null);
  }, [factoryId]);

  useEffect(() => {
    void loadContextAndImpact();
  }, [loadContextAndImpact, refreshTick]);

  const updateBatchStatus = async (batchId: string, status: string) => {
    setUpdating(true);
    try {
      await apiFetch(`/api/batches/${batchId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ investigation_status: status }),
      });
      triggerRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update batch status.");
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#dde2e8] px-5 py-4 rounded-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight flex items-center gap-2">
            <Layers className="w-5 h-5 text-[#0e6ba8]" /> Affected Batch Impact Analysis
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Trace potentially affected inventory across shared material lots, suppliers, and equipment windows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedLot}
            onChange={(e) => setSelectedLot(e.target.value)}
            className="text-xs font-mono-tech border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white"
            aria-label="Filter by material lot"
          >
            <option value="">Auto (Active Investigation Lot)</option>
            {lots.map((l) => (
              <option key={l.id} value={l.id}>
                {l.lot_code}
              </option>
            ))}
          </select>

          <select
            value={selectedMachine}
            onChange={(e) => setSelectedMachine(e.target.value)}
            className="text-xs font-mono-tech border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white"
            aria-label="Filter by machine"
          >
            <option value="">Auto (Linked Machine)</option>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.machine_code}
              </option>
            ))}
          </select>
        </div>
      </div>

      {data && (
        <>
          <div className="bg-amber-50 border border-amber-200 rounded-sm px-4 py-2.5 text-xs text-amber-900 flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <div>
              <span className="font-semibold">Traceability Policy: </span>
              {data.policy_notice}
            </div>
          </div>

          {/* Exposure Strip */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="bg-white border border-[#dde2e8] p-3.5 rounded-sm">
              <div className="text-[11px] text-slate-500 uppercase">Potentially Affected</div>
              <div className="text-2xl font-semibold font-mono-tech text-slate-900 mt-1">
                {data.inventory_summary.total_affected_units}
              </div>
              <div className="text-[11px] text-slate-500">Units across flagged batches</div>
            </div>
            <div className="bg-white border border-amber-200 bg-amber-50/40 p-3.5 rounded-sm">
              <div className="text-[11px] text-amber-800 uppercase">Awaiting Dispatch</div>
              <div className="text-2xl font-semibold font-mono-tech text-amber-800 mt-1">
                {data.inventory_summary.awaiting_dispatch_units}
              </div>
              <div className="text-[11px] text-amber-700">Hold before shipment</div>
            </div>
            <div className="bg-white border border-red-200 bg-red-50/40 p-3.5 rounded-sm">
              <div className="text-[11px] text-red-800 uppercase">Already Dispatched</div>
              <div className="text-2xl font-semibold font-mono-tech text-red-700 mt-1">
                {data.inventory_summary.dispatched_units}
              </div>
              <div className="text-[11px] text-red-700">Customer trace review</div>
            </div>
            <div className="bg-white border border-[#dde2e8] p-3.5 rounded-sm">
              <div className="text-[11px] text-slate-500 uppercase">In QC / Quarantined</div>
              <div className="text-2xl font-semibold font-mono-tech text-[#0e6ba8] mt-1">
                {data.inventory_summary.in_qc_units + data.inventory_summary.quarantined_units}
              </div>
              <div className="text-[11px] text-slate-500">Contained in plant</div>
            </div>
            <div className="bg-white border border-[#dde2e8] p-3.5 rounded-sm">
              <div className="text-[11px] text-slate-500 uppercase">Inventory Exposure</div>
              <div className="text-2xl font-semibold font-mono-tech text-slate-900 mt-1">
                ${data.inventory_summary.estimated_exposure_usd.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-500">At-risk batch value</div>
            </div>
          </div>
        </>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-sm text-xs">
          {error}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Affected Batches Table */}
          <div className="lg:col-span-8 bg-white border border-[#dde2e8] rounded-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-[#dde2e8] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Traced Production Batches ({data.affected_batches.length})
              </h2>
              <span className="text-[11px] font-mono-tech text-slate-500">
                Focus: {data.trace_criteria.focus_lot_code || "All"} / {data.trace_criteria.focus_machine_code || "All"}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-[#dde2e8] text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-3 font-semibold">Batch</th>
                    <th className="py-2.5 px-3 font-semibold">Lot / Machine</th>
                    <th className="py-2.5 px-3 font-semibold">Units</th>
                    <th className="py-2.5 px-3 font-semibold">Dispatch</th>
                    <th className="py-2.5 px-3 font-semibold">Inspection Rate</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold">Priority</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.affected_batches.map((b) => {
                    const isSel = selectedBatch?.batch_id === b.batch_id;
                    return (
                      <tr
                        key={b.batch_id}
                        onClick={() => setSelectedBatch(b)}
                        className={`cursor-pointer ${isSel ? "bg-sky-50" : "hover:bg-slate-50"}`}
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-mono-tech font-semibold text-slate-900">{b.batch_code}</div>
                          <div className="text-[11px] text-slate-500">{b.product_category}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono-tech text-[11px] text-slate-700">
                          <div>{b.material_lot_code}</div>
                          <div className="text-slate-500">{b.machine_code} • {b.shift}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono-tech">{b.quantity_produced}</td>
                        <td className="py-2.5 px-3">
                          <StatusBadge value={b.dispatch_status} />
                        </td>
                        <td className="py-2.5 px-3 font-mono-tech">
                          {b.observed_defect_rate_pct}% ({b.defective_count}/{b.inspected_count})
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusBadge value={b.investigation_status} label={b.investigation_status_label} />
                        </td>
                        <td className="py-2.5 px-3 text-[11px] font-medium text-slate-800">
                          {b.recommended_priority}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Batch Traceability Detail & Disposition */}
          <div className="lg:col-span-4 bg-white border border-[#dde2e8] rounded-sm p-4 space-y-4">
            {!selectedBatch ? (
              <div className="text-xs text-slate-500 py-8 text-center">
                Select a batch to view inclusion lineage and update inspection disposition.
              </div>
            ) : (
              <>
                <div className="border-b border-slate-200 pb-3">
                  <div className="text-[11px] font-mono-tech text-slate-500 uppercase">
                    Batch Traceability Record
                  </div>
                  <div className="flex items-center justify-between mt-1">
                    <h3 className="text-base font-semibold font-mono-tech text-slate-900">
                      {selectedBatch.batch_code}
                    </h3>
                    <StatusBadge
                      value={selectedBatch.investigation_status}
                      label={selectedBatch.investigation_status_label}
                    />
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {selectedBatch.product_name} • {selectedBatch.quantity_produced} units (${selectedBatch.exposure_value_usd.toLocaleString()})
                  </p>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-800 mb-1.5 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Why This Batch Was Included
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                    {selectedBatch.inclusion_reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>

                <div className="bg-[#f8fafc] border border-slate-200 rounded-sm p-3 space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Supplier</span>
                    <span className="font-medium text-slate-900">{selectedBatch.supplier_name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Material Lot</span>
                    <span className="font-mono-tech text-slate-900">{selectedBatch.material_lot_code}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Machine</span>
                    <span className="font-mono-tech text-slate-900">{selectedBatch.machine_code}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Production Date / Shift</span>
                    <span className="font-mono-tech text-slate-900">
                      {selectedBatch.production_date} ({selectedBatch.shift})
                    </span>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#0b7a75]" /> Update QC Disposition
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {[
                      { val: "needs_inspection", label: "Mark: Needs inspection" },
                      { val: "under_investigation", label: "Mark: Under investigation" },
                      { val: "verified_defect", label: "Mark: Verified defect (Quarantine)" },
                      { val: "cleared_after_inspection", label: "Mark: Cleared after inspection" },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        disabled={updating || selectedBatch.investigation_status === opt.val}
                        onClick={() => void updateBatchStatus(selectedBatch.batch_id, opt.val)}
                        className={`text-left px-3 py-1.5 text-xs border rounded-sm transition-colors ${
                          selectedBatch.investigation_status === opt.val
                            ? "bg-[#161b22] text-white border-[#161b22]"
                            : "bg-white hover:bg-slate-50 text-slate-800 border-slate-300"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200">
                  <Link
                    href="/experiments"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#0e6ba8] text-white rounded-sm hover:bg-[#0b5687]"
                  >
                    Generate Controlled Verification Test <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
