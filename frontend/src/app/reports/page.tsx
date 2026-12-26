"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Download, Plus, Printer } from "lucide-react";
import { addDays, today } from "@/engine/dates";
import { rupees } from "@/engine/money";
import { reportToCsv, type Report } from "@/engine/report";
import { readable } from "@/features/overview/summary";
import { apiFetch, mediaUrl } from "@/lib/api";
import { downloadText } from "@/lib/download";
import { useFactory } from "@/context/FactoryContext";
import { ACTION_TYPES, actionTypeLabel } from "@/engine/actionTypes";
import { displayDate } from "@/engine/dates";
import { partCount } from "@/features/overview/summary";
import { StatusBadge } from "@/components/StatusBadge";

/** Keeps the printed report to a few pages. */
const MAX_BATCHES = 25;

export default function ReportsAndActionsPage() {
  const { factoryId, refreshTick } = useFactory();
  const [investigations, setInvestigations] = useState<Array<{ id: string; title: string; priority: string }>>([]);
  const [selectedInvId, setSelectedInvId] = useState<string>("");
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState("");
  const [newOwner, setNewOwner] = useState("M. Patil (QC Lead)");
  const [newDue, setNewDue] = useState(() => addDays(today(), 5));
  const [newType, setNewType] = useState("Containment & Inspection");
  const [newNotes, setNewNotes] = useState("");
  const [savingAction, setSavingAction] = useState(false);

  const request = useRef(0);
  const loadReport = useCallback(async () => {
    const mine = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const invList = await apiFetch<Array<{ id: string; title: string; priority: string }>>(
        `/api/investigations?factory_id=${encodeURIComponent(factoryId)}`
      );
      setInvestigations(invList);
      const effectiveInv =
        selectedInvId && invList.some((i) => i.id === selectedInvId)
          ? selectedInvId
          : invList[0]?.id || "";
      // Another plant or filter was chosen while this one loaded.
      if (mine !== request.current) return;
      if (effectiveInv && effectiveInv !== selectedInvId) {
        setSelectedInvId(effectiveInv);
      }
      const qs = new URLSearchParams({ factory_id: factoryId });
      if (effectiveInv) qs.set("investigation_id", effectiveInv);
      const res = await apiFetch<Report>(`/api/reports/investigation?${qs.toString()}`);
      // Another plant or filter was chosen while this one loaded.
      if (mine !== request.current) return;
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load investigation report.");
    } finally {
      setLoading(false);
    }
  }, [factoryId, selectedInvId]);

  useEffect(() => {
    setSelectedInvId("");
  }, [factoryId]);

  useEffect(() => {
    void loadReport();
  }, [loadReport, refreshTick]);

  const toggleAction = async (id: string, current: string) => {
    const next = current === "pending" ? "in_progress" : current === "in_progress" ? "verified" : "pending";
    try {
      await apiFetch(`/api/actions/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ factory_id: factoryId, status: next }),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update action status.");
    }
  };

  const addAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!report || !newTitle.trim() || !newNotes.trim()) return;
    setSavingAction(true);
    try {
      await apiFetch("/api/actions", {
        method: "POST",
        body: JSON.stringify({
          factory_id: factoryId,
          investigation_id: report.investigation.id,
          title: newTitle.trim(),
          owner: newOwner.trim(),
          due_date: newDue,
          action_type: newType,
          notes: newNotes.trim(),
        }),
      });
      setNewTitle("");
      setNewNotes("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add corrective action.");
    } finally {
      setSavingAction(false);
    }
  };

  if (loading && !report) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold text-ink tracking-tight">
          Quality report
        </h1>
        <div role="status" aria-live="polite" className="qg-panel p-8 text-xs text-muted">
          Loading investigation report...
        </div>
      </div>
    );
  }
  if (error && !report) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold text-ink tracking-tight">
          Quality report
        </h1>
        <div role="alert" className="qg-panel border-fault-line bg-fault-wash p-4 text-xs text-fault">
          {error}
        </div>
      </div>
    );
  }
  if (!report) return null;

  return (
    <div className="space-y-5">
      <div className="no-print qg-page-header flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1>Quality report</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            The evidence, the batches to check and who does what, ready for a manager, customer or supplier.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {investigations.length > 0 && (
            <select
              value={selectedInvId}
              onChange={(e) => setSelectedInvId(e.target.value)}
              aria-label="Select investigation"
              className="qg-input text-xs px-2.5 py-1.5 max-w-[260px]"
            >
              {investigations.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.title}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="qg-btn-signal inline-flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" /> Print or save as PDF
          </button>
          <button
            type="button"
            onClick={() => downloadText("quality-report.csv", reportToCsv(report))}
            className="qg-btn-quiet inline-flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" /> Download as CSV
          </button>
        </div>
      </div>

      {/* Print-Friendly Formal Audit Dossier */}
      <div className="qg-panel p-6 space-y-6">
        <div className="border-b border-line pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-ink mt-1">{report.investigation.title}</h2>
            <p className="text-xs text-muted mt-1">
              {report.factory.name}, {report.factory.location}. Printed from QualityGraph AI on {today()}.
              {report.factory.is_demo && " Demo data."}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <StatusBadge value={report.investigation.priority} />
            <StatusBadge value={report.investigation.status} />
          </div>
        </div>

        <p className="text-xs text-muted leading-relaxed whitespace-pre-line">{report.investigation.summary}</p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="qg-surface p-3.5">
            <div className="text-xs font-semibold text-ink mb-2">1. How big is it?</div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-muted block">Inspected / defective</span>
                <span className="font-data font-semibold text-ink">
                  {report.metrics_summary.total_inspected} / {report.metrics_summary.total_defects} (
                  {report.metrics_summary.baseline_defect_rate_pct}%)
                </span>
              </div>
              <div>
                <span className="text-muted block">Parts to check</span>
                <span className="font-data font-semibold text-link">
                  {partCount(report.metrics_summary.potentially_affected_units)}
                  {report.metrics_summary.estimated_exposure > 0 && ` (${rupees(report.metrics_summary.estimated_exposure)})`}
                </span>
              </div>
            </div>
          </div>

          <div className="qg-surface p-3.5">
            <div className="text-xs font-semibold text-ink mb-2">2. Types of defect</div>
            <div className="flex flex-wrap gap-2">
              {report.defect_distribution.map((d) => (
                <div key={d.category} className="bg-white border border-line px-2.5 py-1 rounded text-xs">
                  <span className="capitalize text-muted">{d.category.replace("_", " ")}: </span>
                  <span className="font-data font-semibold text-ink">{d.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-ink mb-2">3. Photos</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {report.defect_images.slice(0, 5).map((img) => (
              <div key={img.inspection_id} className="qg-surface p-1.5">
                <img
                  src={mediaUrl(img.overlay_path || img.image_path)}
                  alt={`Representative defect capture for ${img.product_code} (${img.defect_category.replace("_", " ")})`}
                  className="w-full h-20 object-cover rounded border border-line"
                />
                <div className="text-2xs font-data font-semibold text-ink mt-1 truncate">
                  {img.product_code}
                </div>
                <div className="text-2xs text-muted capitalize">
                  {img.defect_category.replace("_", " ")} · {img.batch_code}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-ink mb-2">
            4. What bad parts share (a link, not proof of cause)
          </h3>
          <div className="overflow-x-auto border border-line rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="qg-table-head">
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Factor</th>
                  <th className="py-2 px-3">Defect rate</th>
                  <th className="py-2 px-3">Times the rest</th>
                  <th className="py-2 px-3">p-value</th>
                  <th className="py-2 px-3">Strength</th>
                </tr>
              </thead>
              <tbody>
                {report.suspected_factors.map((f, idx) => (
                  <tr key={idx} className="qg-table-row">
                    <td className="py-2 px-3 font-data text-2xs text-muted">{readable(f.dimension)}</td>
                    <td className="py-2 px-3 font-medium text-ink">{f.factor_label}</td>
                    <td className="py-2 px-3 font-data text-fault">
                      {f.defect_rate_pct}% ({f.defective_count}/{f.sample_size})
                    </td>
                    <td className="py-2 px-3 font-data text-ink">{f.relative_risk}×</td>
                    <td className="py-2 px-3 font-data text-muted">{f.p_value || "<0.000001"}</td>
                    <td className="py-2 px-3 text-muted">{f.statistical_strength}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-ink mb-2">
            5. Batches to check
          </h3>
          <div className="overflow-x-auto border border-line rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="qg-table-head">
                  <th className="py-2 px-3">Batch</th>
                  <th className="py-2 px-3">Lot / Machine</th>
                  <th className="py-2 px-3">Qty</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3">Priority</th>
                  <th className="py-2 px-3">Why</th>
                </tr>
              </thead>
              <tbody>
                {report.affected_batches.slice(0, MAX_BATCHES).map((b) => (
                  <tr key={b.batch_code} className="qg-table-row">
                    <td className="py-2 px-3 font-data font-semibold text-ink">{b.batch_code}</td>
                    <td className="py-2 px-3 font-data text-2xs text-muted">
                      {b.material_lot_code} / {b.machine_code}
                    </td>
                    <td className="py-2 px-3 font-data text-ink">{b.quantity_produced}</td>
                    <td className="py-2 px-3">
                      <StatusBadge value={b.investigation_status} />
                    </td>
                    <td className="py-2 px-3 font-medium text-ink">{b.recommended_priority}</td>
                    <td className="py-2 px-3 text-muted">{b.inclusion_reasons.join("; ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {report.affected_batches.length > MAX_BATCHES && (
            <p className="mt-2 text-xs text-muted">
              The first {MAX_BATCHES} of {report.affected_batches.length} batches. The CSV file lists them all.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div>
            <h3 className="text-sm font-semibold text-ink mb-2">6. Tests to prove the cause</h3>
            <div className="space-y-2">
              {report.experiments.map((e) => (
                <div key={e.id} className="qg-surface p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink">{e.title}</span>
                    <StatusBadge
                      value={e.is_verified_evidence ? "completed" : "proposed"}
                      label={e.is_verified_evidence ? "Verified" : "Unverified"}
                    />
                  </div>
                  <p className="text-muted mt-1">
                    {e.conclusion || "Not run yet, so it does not count as evidence."}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div id="corrective-actions" className="scroll-mt-20">
            <h3 className="text-sm font-semibold text-ink mb-2">7. Actions</h3>
            <div className="space-y-2">
              {report.corrective_actions.map((a) => (
                <div key={a.id} className="qg-surface p-3 text-xs flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-ink">{a.title}</div>
                    <div className="text-2xs text-muted mt-0.5">
                      {actionTypeLabel(a.action_type)}. {a.owner}, due {displayDate(a.due_date)}
                    </div>
                    <p className="text-muted mt-1">{a.notes}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleAction(a.id, a.status)}
                    className="no-print shrink-0 flex flex-col items-end gap-1 cursor-pointer"
                  >
                    <StatusBadge value={a.status} />
                    <span className="text-2xs font-data text-link hover:underline flex items-center gap-0.5">
                      <CheckCircle2 className="w-3 h-3" /> Update
                    </span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <form onSubmit={addAction} className="no-print qg-panel p-4 space-y-3">
        <div className="text-sm font-semibold text-ink flex items-center gap-1.5">
          <Plus className="w-4 h-4 text-link" /> Add an action
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <input
            type="text"
            required
            aria-label="Action title"
            placeholder="Action title (e.g., Inspect Lot B hardness)..."
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="qg-input md:col-span-2 px-2.5 py-1.5"
          />
          <input
            type="text"
            required
            aria-label="Action owner"
            placeholder="Owner"
            value={newOwner}
            onChange={(e) => setNewOwner(e.target.value)}
            className="qg-input px-2.5 py-1.5"
          />
          <input
            type="date"
            required
            aria-label="Due date"
            value={newDue}
            onChange={(e) => setNewDue(e.target.value)}
            className="qg-input px-2.5 py-1.5 font-data"
          />
        </div>
        <div className="flex flex-col sm:flex-row gap-2 text-xs">
          <select aria-label="Action type" value={newType} onChange={(e) => setNewType(e.target.value)} className="qg-input px-2.5 py-1.5">
            {Object.entries(ACTION_TYPES).map(([type, label]) => (
              <option key={type} value={type}>
                {label}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            aria-label="Notes"
            placeholder="What to do, and how you will know it worked"
            value={newNotes}
            onChange={(e) => setNewNotes(e.target.value)}
            className="qg-input flex-1 px-2.5 py-1.5"
          />
          <button
            type="submit"
            disabled={savingAction}
            className="px-4 py-1.5 bg-signal hover:bg-signal-hover text-ink border border-signal-line font-semibold rounded-md cursor-pointer"
          >
            {savingAction ? "Saving..." : "Add Action"}
          </button>
        </div>
      </form>
    </div>
  );
}
