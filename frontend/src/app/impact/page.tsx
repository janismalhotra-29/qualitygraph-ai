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
  const [batchSearch, setBatchSearch] = useState("");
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
        body: JSON.stringify({ factory_id: factoryId, investigation_status: status }),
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
      <div className="qg-page-header flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#556068]">
            Batch Containment &amp; Disposition
          </div>
          <h1 className="text-xl font-semibold text-[#29343A] tracking-tight flex items-center gap-2 mt-0.5">
            <Layers className="w-5 h-5 text-[#9E4F36]" /> Affected Batch Impact Analysis
          </h1>
          <p className="text-xs text-[#556068] mt-0.5">
            Trace potentially affected inventory across shared material lots, suppliers, and equipment windows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedLot}
            onChange={(e) => setSelectedLot(e.target.value)}
            className="qg-input text-xs font-mono-tech px-2.5 py-1.5"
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
            className="qg-input text-xs font-mono-tech px-2.5 py-1.5"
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
          <div className="bg-[#FFF4EF] border border-[#E9A184]/60 rounded-lg px-4 py-2.5 text-xs text-[#29343A] flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#9E4F36]" />
            <div>
              <span className="font-semibold">Traceability Policy: </span>
              {data.policy_notice}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="qg-panel p-3.5">
              <div className="text-[10px] font-mono-tech text-[#556068] uppercase">Potentially Affected</div>
              <div className="text-2xl font-semibold font-mono-tech text-[#29343A] mt-1">
                {data.inventory_summary.total_affected_units}
              </div>
              <div className="text-[11px] text-[#556068]">Units across flagged batches</div>
            </div>
            <div className="qg-panel border-l-4 border-l-[#E9A184] p-3.5">
              <div className="text-[10px] font-mono-tech text-[#9E4F36] uppercase">Awaiting Dispatch</div>
              <div className="text-2xl font-semibold font-mono-tech text-[#9E4F36] mt-1">
                {data.inventory_summary.awaiting_dispatch_units}
              </div>
              <div className="text-[11px] text-[#556068]">Hold before shipment</div>
            </div>
            <div className="qg-panel p-3.5">
              <div className="text-[10px] font-mono-tech text-[#556068] uppercase">Already Dispatched</div>
              <div className="text-2xl font-semibold font-mono-tech text-[#9E3A33] mt-1">
                {data.inventory_summary.dispatched_units}
              </div>
              <div className="text-[11px] text-[#556068]">Customer trace review</div>
            </div>
            <div className="qg-panel p-3.5">
              <div className="text-[10px] font-mono-tech text-[#556068] uppercase">In QC / Quarantined</div>
              <div className="text-2xl font-semibold font-mono-tech text-[#29343A] mt-1">
                {data.inventory_summary.in_qc_units + data.inventory_summary.quarantined_units}
              </div>
              <div className="text-[11px] text-[#556068]">Contained in plant</div>
            </div>
            <div className="qg-panel p-3.5">
              <div className="text-[10px] font-mono-tech text-[#556068] uppercase">Inventory Exposure</div>
              <div className="text-2xl font-semibold font-mono-tech text-[#2E6F56] mt-1">
                ${data.inventory_summary.estimated_exposure_usd.toLocaleString()}
              </div>
              <div className="text-[11px] text-[#556068]">At-risk batch value</div>
            </div>
          </div>
        </>
      )}

      {error && (
        <div className="qg-panel border-[#ECCACA] bg-[#FBF0EF] text-[#9E3A33] px-4 py-3 text-xs">
          {error}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 qg-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E8E3DF] bg-[#FAF9F7] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#29343A]">
                  Traced Production Batches ({data.affected_batches.length})
                </h2>
                <span className="text-[11px] font-mono-tech text-[#556068]">
                  Focus: {data.trace_criteria.focus_lot_code || "All"} / {data.trace_criteria.focus_machine_code || "All"}
                </span>
              </div>
              <input
                type="text"
                value={batchSearch}
                onChange={(e) => setBatchSearch(e.target.value)}
                placeholder="Search batch, lot, or machine..."
                aria-label="Filter traced batches"
                className="qg-input text-xs px-2.5 py-1.5 w-52"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="qg-table-head">
                    <th className="py-2.5 px-3">Batch</th>
                    <th className="py-2.5 px-3">Lot / Machine</th>
                    <th className="py-2.5 px-3">Units</th>
                    <th className="py-2.5 px-3">Dispatch</th>
                    <th className="py-2.5 px-3">Inspection Rate</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Priority</th>
                  </tr>
                </thead>
                <tbody>
                  {data.affected_batches
                    .filter(
                      (b) =>
                        !batchSearch.trim() ||
                        b.batch_code.toLowerCase().includes(batchSearch.toLowerCase()) ||
                        b.material_lot_code.toLowerCase().includes(batchSearch.toLowerCase()) ||
                        b.machine_code.toLowerCase().includes(batchSearch.toLowerCase())
                    )
                    .map((b) => {
                      const isSel = selectedBatch?.batch_id === b.batch_id;
                      return (
                        <tr
                          key={b.batch_id}
                          tabIndex={0}
                          aria-selected={isSel}
                          onClick={() => setSelectedBatch(b)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedBatch(b);
                            }
                          }}
                          className={`cursor-pointer transition-colors ${isSel ? "qg-table-row-selected" : "qg-table-row"}`}
                        >
                          <td className="py-2.5 px-3">
                            <div className="font-mono-tech font-semibold text-[#29343A]">{b.batch_code}</div>
                            <div className="text-[11px] text-[#556068]">{b.product_category}</div>
                          </td>
                          <td className="py-2.5 px-3 font-mono-tech text-[11px] text-[#4B5860]">
                            <div>{b.material_lot_code}</div>
                            <div className="text-[#556068]">{b.machine_code} · {b.shift}</div>
                          </td>
                          <td className="py-2.5 px-3 font-mono-tech text-[#29343A]">{b.quantity_produced}</td>
                          <td className="py-2.5 px-3">
                            <StatusBadge value={b.dispatch_status} />
                          </td>
                          <td className="py-2.5 px-3 font-mono-tech text-[#29343A]">
                            {b.observed_defect_rate_pct}% ({b.defective_count}/{b.inspected_count})
                          </td>
                          <td className="py-2.5 px-3">
                            <StatusBadge value={b.investigation_status} label={b.investigation_status_label} />
                          </td>
                          <td className="py-2.5 px-3 text-[11px] font-medium text-[#29343A]">
                            {b.recommended_priority}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-4 qg-panel p-4 space-y-4">
            {!selectedBatch ? (
              <div className="text-xs text-[#556068] py-8 text-center">
                Select a batch to view inclusion lineage and update inspection disposition.
              </div>
            ) : (
              <>
                <div className="border-b border-[#E8E3DF] pb-3">
                  <div className="text-[11px] font-mono-tech text-[#9E4F36] uppercase">
                    Batch Traceability Record
                  </div>
                  <div className="flex items-center justify-between mt-1">
                    <h3 className="text-base font-semibold font-mono-tech text-[#29343A]">
                      {selectedBatch.batch_code}
                    </h3>
                    <StatusBadge
                      value={selectedBatch.investigation_status}
                      label={selectedBatch.investigation_status_label}
                    />
                  </div>
                  <p className="text-xs text-[#556068] mt-1">
                    {selectedBatch.product_name} · {selectedBatch.quantity_produced} units (${selectedBatch.exposure_value_usd.toLocaleString()})
                  </p>
                </div>

                <div>
                  <div className="text-xs font-semibold text-[#29343A] mb-1.5 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-[#9E4F36]" /> Why This Batch Was Included
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[#4B5860]">
                    {selectedBatch.inclusion_reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>

                <div className="qg-surface p-3 space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-[#556068]">Supplier</span>
                    <span className="font-medium text-[#29343A]">{selectedBatch.supplier_name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#556068]">Material Lot</span>
                    <span className="font-mono-tech text-[#29343A]">{selectedBatch.material_lot_code}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#556068]">Machine</span>
                    <span className="font-mono-tech text-[#29343A]">{selectedBatch.machine_code}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#556068]">Production Date / Shift</span>
                    <span className="font-mono-tech text-[#29343A]">
                      {selectedBatch.production_date} ({selectedBatch.shift})
                    </span>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#E8E3DF]">
                  <div className="text-xs font-semibold text-[#29343A] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#2E6F56]" /> Update QC Disposition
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
                        className={`text-left px-3 py-1.5 text-xs border rounded-md transition-colors cursor-pointer ${
                          selectedBatch.investigation_status === opt.val
                            ? "bg-[#FFE5D9] text-[#29343A] border-[#E9A184] font-semibold"
                            : "bg-white hover:bg-[#FFF4EF] text-[#29343A] border-[#E8E3DF]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-[#E8E3DF]">
                  <Link
                    href="/experiments"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] rounded-md"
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
