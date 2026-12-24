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
          <h1 className="text-ink flex items-center gap-2 mt-0.5">
            <Layers className="w-5 h-5 text-link" /> Affected Batch Impact Analysis
          </h1>
          <p className="text-xs text-muted mt-0.5">
            Trace potentially affected inventory across shared material lots, suppliers, and equipment windows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedLot}
            onChange={(e) => setSelectedLot(e.target.value)}
            className="qg-input text-xs font-data px-2.5 py-1.5"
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
            className="qg-input text-xs font-data px-2.5 py-1.5"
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
          <div className="bg-wash border border-link/30 rounded-lg px-4 py-2.5 text-xs text-ink flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-link" />
            <div>
              <span className="font-semibold">Traceability Policy: </span>
              {data.policy_notice}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="qg-panel p-3.5">
              <div className="text-2xs font-data text-muted uppercase">Potentially Affected</div>
              <div className="text-2xl font-semibold font-data text-ink mt-1">
                {data.inventory_summary.total_affected_units}
              </div>
              <div className="text-2xs text-muted">Units across flagged batches</div>
            </div>
            <div className="qg-panel border-l-4 border-l-signal-line p-3.5">
              <div className="text-2xs font-data text-link uppercase">Awaiting Dispatch</div>
              <div className="text-2xl font-semibold font-data text-link mt-1">
                {data.inventory_summary.awaiting_dispatch_units}
              </div>
              <div className="text-2xs text-muted">Hold before shipment</div>
            </div>
            <div className="qg-panel p-3.5">
              <div className="text-2xs font-data text-muted uppercase">Already Dispatched</div>
              <div className="text-2xl font-semibold font-data text-fault mt-1">
                {data.inventory_summary.dispatched_units}
              </div>
              <div className="text-2xs text-muted">Customer trace review</div>
            </div>
            <div className="qg-panel p-3.5">
              <div className="text-2xs font-data text-muted uppercase">In QC / Quarantined</div>
              <div className="text-2xl font-semibold font-data text-ink mt-1">
                {data.inventory_summary.in_qc_units + data.inventory_summary.quarantined_units}
              </div>
              <div className="text-2xs text-muted">Contained in plant</div>
            </div>
            <div className="qg-panel p-3.5">
              <div className="text-2xs font-data text-muted uppercase">Inventory Exposure</div>
              <div className="text-2xl font-semibold font-data text-ok mt-1">
                ${data.inventory_summary.estimated_exposure_usd.toLocaleString()}
              </div>
              <div className="text-2xs text-muted">At-risk batch value</div>
            </div>
          </div>
        </>
      )}

      {error && (
        <div className="qg-panel border-fault-line bg-fault-wash text-fault px-4 py-3 text-xs">
          {error}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 qg-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-line bg-surface flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  Traced Production Batches ({data.affected_batches.length})
                </h2>
                <span className="text-2xs font-data text-muted">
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
                            <div className="font-data font-semibold text-ink">{b.batch_code}</div>
                            <div className="text-2xs text-muted">{b.product_category}</div>
                          </td>
                          <td className="py-2.5 px-3 font-data text-2xs text-muted">
                            <div>{b.material_lot_code}</div>
                            <div className="text-muted">{b.machine_code} · {b.shift}</div>
                          </td>
                          <td className="py-2.5 px-3 font-data text-ink">{b.quantity_produced}</td>
                          <td className="py-2.5 px-3">
                            <StatusBadge value={b.dispatch_status} />
                          </td>
                          <td className="py-2.5 px-3 font-data text-ink">
                            {b.observed_defect_rate_pct}% ({b.defective_count}/{b.inspected_count})
                          </td>
                          <td className="py-2.5 px-3">
                            <StatusBadge value={b.investigation_status} label={b.investigation_status_label} />
                          </td>
                          <td className="py-2.5 px-3 text-2xs font-medium text-ink">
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
              <div className="text-xs text-muted py-8 text-center">
                Select a batch to view inclusion lineage and update inspection disposition.
              </div>
            ) : (
              <>
                <div className="border-b border-line pb-3">
                  <div className="text-2xs font-data text-link uppercase">
                    Batch Traceability Record
                  </div>
                  <div className="flex items-center justify-between mt-1">
                    <h3 className="text-base font-semibold font-data text-ink">
                      {selectedBatch.batch_code}
                    </h3>
                    <StatusBadge
                      value={selectedBatch.investigation_status}
                      label={selectedBatch.investigation_status_label}
                    />
                  </div>
                  <p className="text-xs text-muted mt-1">
                    {selectedBatch.product_name} · {selectedBatch.quantity_produced} units (${selectedBatch.exposure_value_usd.toLocaleString()})
                  </p>
                </div>

                <div>
                  <div className="text-xs font-semibold text-ink mb-1.5 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-link" /> Why This Batch Was Included
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-muted">
                    {selectedBatch.inclusion_reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>

                <div className="qg-surface p-3 space-y-1.5 text-2xs">
                  <div className="flex justify-between">
                    <span className="text-muted">Supplier</span>
                    <span className="font-medium text-ink">{selectedBatch.supplier_name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Material Lot</span>
                    <span className="font-data text-ink">{selectedBatch.material_lot_code}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Machine</span>
                    <span className="font-data text-ink">{selectedBatch.machine_code}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Production Date / Shift</span>
                    <span className="font-data text-ink">
                      {selectedBatch.production_date} ({selectedBatch.shift})
                    </span>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-line">
                  <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-ok" /> Update QC Disposition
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
                            ? "bg-signal text-ink border-signal-line font-semibold"
                            : "bg-white hover:bg-wash text-ink border-line"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-line">
                  <Link
                    href="/experiments"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-signal hover:bg-signal-hover text-ink border border-signal-line rounded-md"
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
