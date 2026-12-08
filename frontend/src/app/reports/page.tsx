"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Download, FileText, Plus, Printer } from "lucide-react";
import { API_BASE_URL, apiFetch, mediaUrl } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { StatusBadge } from "@/components/StatusBadge";
import { FeatureBreadcrumb } from "@/components/FeatureHub";

interface ReportPayload {
  factory: { id: string; name: string; industry: string; location: string; is_demo: boolean };
  investigation: {
    id: string;
    title: string;
    status: string;
    priority: string;
    summary: string;
  };
  metrics_summary: {
    total_inspected: number;
    total_defects: number;
    baseline_defect_rate_pct: number;
    potentially_affected_units: number;
    estimated_exposure_usd: number;
  };
  defect_distribution: Array<{ category: string; count: number }>;
  defect_images: Array<{
    inspection_id: string;
    product_code: string;
    batch_code: string;
    defect_category: string;
    confidence: number | null;
    prediction_source: string;
    inspection_date: string;
    image_path: string;
    overlay_path: string | null;
  }>;
  suspected_factors: Array<{
    dimension: string;
    factor_label: string;
    defective_count: number;
    sample_size: number;
    defect_rate_pct: number;
    relative_risk: number;
    p_value: number;
    statistical_strength: string;
    evidence_summary: string;
  }>;
  affected_batches: Array<{
    batch_code: string;
    product_name: string;
    material_lot_code: string;
    machine_code: string;
    quantity_produced: number;
    dispatch_status: string;
    investigation_status: string;
    investigation_status_label: string;
    recommended_priority: string;
    inclusion_reasons: string[];
  }>;
  experiments: Array<{
    id: string;
    title: string;
    status: string;
    is_verified_evidence: boolean;
    conclusion: string | null;
  }>;
  corrective_actions: Array<{
    id: string;
    investigation_id: string;
    title: string;
    owner: string;
    due_date: string;
    status: string;
    action_type: string;
    notes: string;
  }>;
}

export default function ReportsAndActionsPage() {
  const { factoryId, refreshTick, triggerRefresh } = useFactory();
  const [investigations, setInvestigations] = useState<Array<{ id: string; title: string; priority: string }>>([]);
  const [selectedInvId, setSelectedInvId] = useState<string>("");
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState("");
  const [newOwner, setNewOwner] = useState("M. Patil (QC Lead)");
  const [newDue, setNewDue] = useState("2026-12-08");
  const [newType, setNewType] = useState("Containment & Inspection");
  const [newNotes, setNewNotes] = useState("");
  const [savingAction, setSavingAction] = useState(false);

  const loadReport = useCallback(async () => {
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
      if (effectiveInv && effectiveInv !== selectedInvId) {
        setSelectedInvId(effectiveInv);
      }
      const qs = new URLSearchParams({ factory_id: factoryId });
      if (effectiveInv) qs.set("investigation_id", effectiveInv);
      const res = await apiFetch<ReportPayload>(`/api/reports/investigation?${qs.toString()}`);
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
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ factory_id: factoryId, status: next }),
      });
      triggerRefresh();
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
        headers: { "Content-Type": "application/json" },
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
      triggerRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add corrective action.");
    } finally {
      setSavingAction(false);
    }
  };

  if (loading && !report) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold text-[#29343A] tracking-tight">
          Corrective Actions &amp; Investigation Report
        </h1>
        <div role="status" aria-live="polite" className="qg-panel p-8 text-xs text-[#556068]">
          Loading investigation report...
        </div>
      </div>
    );
  }
  if (error && !report) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold text-[#29343A] tracking-tight">
          Corrective Actions &amp; Investigation Report
        </h1>
        <div role="alert" className="qg-panel border-[#ECCACA] bg-[#FBF0EF] p-4 text-xs text-[#9E3A33]">
          {error}
        </div>
      </div>
    );
  }
  if (!report) return null;

  return (
    <div className="space-y-5">
      <div className="no-print">
        <FeatureBreadcrumb
          sectionLabel="Corrective Actions"
          sectionHref="/actions"
          currentLabel="Audit Reports & Exports"
        />
      </div>
      <div className="no-print qg-page-header flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#556068]">
            Audit Dossier · Corrective Actions · Exports
          </div>
          <h1 className="text-xl font-semibold text-[#29343A] tracking-tight flex items-center gap-2 mt-0.5">
            <FileText className="w-5 h-5 text-[#9E4F36]" /> Corrective Actions &amp; Investigation Report
          </h1>
          <p className="text-xs text-[#556068] mt-0.5">
            Audit-ready investigation dossier with evidence, batch traceability, and exportable PDF/CSV outputs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {investigations.length > 0 && (
            <select
              value={selectedInvId}
              onChange={(e) => setSelectedInvId(e.target.value)}
              aria-label="Select investigation dossier"
              className="qg-input text-xs px-2.5 py-1.5 max-w-[260px]"
            >
              {investigations.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  [{inv.priority.toUpperCase()}] {inv.title}
                </option>
              ))}
            </select>
          )}
          <a
            href={`${API_BASE_URL}/api/reports/export/pdf?factory_id=${encodeURIComponent(factoryId)}${
              selectedInvId ? `&investigation_id=${encodeURIComponent(selectedInvId)}` : ""
            }`}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] rounded-md"
          >
            <Download className="w-3.5 h-3.5 text-[#9E4F36]" /> Export PDF
          </a>
          <a
            href={`${API_BASE_URL}/api/reports/export/csv?factory_id=${encodeURIComponent(factoryId)}${
              selectedInvId ? `&investigation_id=${encodeURIComponent(selectedInvId)}` : ""
            }`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#29343A] hover:bg-[#38474F] text-white rounded-md"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E8E3DF] hover:bg-[#FFF4EF] text-[#29343A] rounded-md cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Print View
          </button>
        </div>
      </div>

      {/* Print-Friendly Formal Audit Dossier */}
      <div className="qg-panel p-6 space-y-6">
        <div className="border-b border-[#E8E3DF] pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#9E4F36]">
              QUALITYGRAPH AI · INVESTIGATION DOSSIER
            </div>
            <h2 className="text-xl font-semibold text-[#29343A] mt-1">{report.investigation.title}</h2>
            <p className="text-xs text-[#556068] mt-1">
              {report.factory.name} · {report.factory.location} ·{" "}
              {report.factory.is_demo ? "Synthetic Demonstration Environment" : "Live Facility"}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <StatusBadge value={report.investigation.priority} />
            <StatusBadge value={report.investigation.status} />
          </div>
        </div>

        <p className="text-xs text-[#4B5860] leading-relaxed whitespace-pre-line">{report.investigation.summary}</p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="qg-surface p-3.5">
            <div className="text-xs font-semibold text-[#29343A] mb-2">1. Scope &amp; Inventory Exposure</div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-[#556068] block">Inspected / Defective</span>
                <span className="font-mono-tech font-semibold text-[#29343A]">
                  {report.metrics_summary.total_inspected} / {report.metrics_summary.total_defects} (
                  {report.metrics_summary.baseline_defect_rate_pct}%)
                </span>
              </div>
              <div>
                <span className="text-[#556068] block">Potentially Affected Inventory</span>
                <span className="font-mono-tech font-semibold text-[#9E4F36]">
                  {report.metrics_summary.potentially_affected_units} units ($
                  {report.metrics_summary.estimated_exposure_usd.toLocaleString()})
                </span>
              </div>
            </div>
          </div>

          <div className="qg-surface p-3.5">
            <div className="text-xs font-semibold text-[#29343A] mb-2">2. Defect Mode Distribution</div>
            <div className="flex flex-wrap gap-2">
              {report.defect_distribution.map((d) => (
                <div key={d.category} className="bg-white border border-[#E8E3DF] px-2.5 py-1 rounded text-xs">
                  <span className="capitalize text-[#4B5860]">{d.category.replace("_", " ")}: </span>
                  <span className="font-mono-tech font-semibold text-[#29343A]">{d.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-[#29343A] mb-2">3. Representative Defect Captures</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {report.defect_images.slice(0, 5).map((img) => (
              <div key={img.inspection_id} className="qg-surface p-1.5">
                <img
                  src={mediaUrl(img.overlay_path || img.image_path)}
                  alt={`Representative defect capture for ${img.product_code} (${img.defect_category.replace("_", " ")})`}
                  className="w-full h-20 object-cover rounded border border-[#E8E3DF]"
                />
                <div className="text-[10px] font-mono-tech font-semibold text-[#29343A] mt-1 truncate">
                  {img.product_code}
                </div>
                <div className="text-[10px] text-[#556068] capitalize">
                  {img.defect_category.replace("_", " ")} · {img.batch_code}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-[#29343A] mb-2">
            4. Ranked Suspected Contributing Factors (Correlation ≠ Causation)
          </h3>
          <div className="overflow-x-auto border border-[#E8E3DF] rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="qg-table-head">
                  <th className="py-2 px-3">Dimension</th>
                  <th className="py-2 px-3">Factor</th>
                  <th className="py-2 px-3">Rate (n)</th>
                  <th className="py-2 px-3">Rel. Risk</th>
                  <th className="py-2 px-3">Fisher p</th>
                  <th className="py-2 px-3">Strength</th>
                </tr>
              </thead>
              <tbody>
                {report.suspected_factors.map((f, idx) => (
                  <tr key={idx} className="qg-table-row">
                    <td className="py-2 px-3 font-mono-tech text-[11px] text-[#556068]">{f.dimension}</td>
                    <td className="py-2 px-3 font-medium text-[#29343A]">{f.factor_label}</td>
                    <td className="py-2 px-3 font-mono-tech text-[#9E4F36]">
                      {f.defect_rate_pct}% ({f.defective_count}/{f.sample_size})
                    </td>
                    <td className="py-2 px-3 font-mono-tech text-[#29343A]">{f.relative_risk}×</td>
                    <td className="py-2 px-3 font-mono-tech text-[#4B5860]">{f.p_value}</td>
                    <td className="py-2 px-3 text-[#4B5860]">{f.statistical_strength}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-[#29343A] mb-2">
            5. Affected Batches &amp; Recommended Inspection Priorities
          </h3>
          <div className="overflow-x-auto border border-[#E8E3DF] rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="qg-table-head">
                  <th className="py-2 px-3">Batch</th>
                  <th className="py-2 px-3">Lot / Machine</th>
                  <th className="py-2 px-3">Qty</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3">Recommended Priority</th>
                  <th className="py-2 px-3">Traceability Reason</th>
                </tr>
              </thead>
              <tbody>
                {report.affected_batches.map((b) => (
                  <tr key={b.batch_code} className="qg-table-row">
                    <td className="py-2 px-3 font-mono-tech font-semibold text-[#29343A]">{b.batch_code}</td>
                    <td className="py-2 px-3 font-mono-tech text-[11px] text-[#4B5860]">
                      {b.material_lot_code} / {b.machine_code}
                    </td>
                    <td className="py-2 px-3 font-mono-tech text-[#29343A]">{b.quantity_produced}</td>
                    <td className="py-2 px-3">
                      <StatusBadge value={b.investigation_status} label={b.investigation_status_label} />
                    </td>
                    <td className="py-2 px-3 font-medium text-[#29343A]">{b.recommended_priority}</td>
                    <td className="py-2 px-3 text-[#556068]">{b.inclusion_reasons.join("; ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div>
            <h3 className="text-sm font-semibold text-[#29343A] mb-2">6. Controlled Verification Tests</h3>
            <div className="space-y-2">
              {report.experiments.map((e) => (
                <div key={e.id} className="qg-surface p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#29343A]">{e.title}</span>
                    <StatusBadge
                      value={e.is_verified_evidence ? "completed" : "proposed"}
                      label={e.is_verified_evidence ? "Verified" : "Unverified"}
                    />
                  </div>
                  <p className="text-[#556068] mt-1">
                    {e.conclusion || "Pending physical execution — not yet counted as verified evidence."}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div id="corrective-actions" className="scroll-mt-20">
            <h3 className="text-sm font-semibold text-[#29343A] mb-2">7. Corrective &amp; Containment Actions</h3>
            <div className="space-y-2">
              {report.corrective_actions.map((a) => (
                <div key={a.id} className="qg-surface p-3 text-xs flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-[#29343A]">{a.title}</div>
                    <div className="text-[11px] text-[#556068] mt-0.5">
                      {a.action_type} · Owner: {a.owner} · Due: {a.due_date}
                    </div>
                    <p className="text-[#4B5860] mt-1">{a.notes}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleAction(a.id, a.status)}
                    className="no-print shrink-0 flex flex-col items-end gap-1 cursor-pointer"
                  >
                    <StatusBadge value={a.status} />
                    <span className="text-[10px] font-mono-tech text-[#9E4F36] hover:underline flex items-center gap-0.5">
                      <CheckCircle2 className="w-3 h-3" /> Cycle
                    </span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <form onSubmit={addAction} className="no-print qg-panel p-4 space-y-3">
        <div className="text-sm font-semibold text-[#29343A] flex items-center gap-1.5">
          <Plus className="w-4 h-4 text-[#9E4F36]" /> Assign New Corrective Action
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
            className="qg-input px-2.5 py-1.5 font-mono-tech"
          />
        </div>
        <div className="flex flex-col sm:flex-row gap-2 text-xs">
          <select aria-label="Action type" value={newType} onChange={(e) => setNewType(e.target.value)} className="qg-input px-2.5 py-1.5">
            <option value="Containment & Inspection">Containment &amp; Inspection</option>
            <option value="Machine Maintenance">Machine Maintenance</option>
            <option value="Supplier Corrective Action (SCAR)">Supplier Corrective Action (SCAR)</option>
            <option value="Process Parameter Update">Process Parameter Update</option>
          </select>
          <input
            type="text"
            required
            aria-label="Action instructions and verification criteria"
            placeholder="Action instructions / verification criteria..."
            value={newNotes}
            onChange={(e) => setNewNotes(e.target.value)}
            className="qg-input flex-1 px-2.5 py-1.5"
          />
          <button
            type="submit"
            disabled={savingAction}
            className="px-4 py-1.5 bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] font-semibold rounded-md cursor-pointer"
          >
            {savingAction ? "Saving..." : "Add Action"}
          </button>
        </div>
      </form>
    </div>
  );
}
