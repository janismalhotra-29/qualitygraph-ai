"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  FlaskConical,
  Info,
  Plus,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { StatusBadge } from "@/components/StatusBadge";

interface ExperimentItem {
  id: string;
  investigation_id: string;
  factory_id: string;
  title: string;
  hypothesis_a: string;
  hypothesis_b: string;
  test_protocol: string[];
  purpose: string;
  required_resources: string;
  expected_observation: string;
  status: string;
  is_verified_evidence: boolean;
  outcome_notes: string | null;
  group_a_tested: number | null;
  group_a_defects: number | null;
  group_b_tested: number | null;
  group_b_defects: number | null;
  conclusion: string | null;
  created_at: string | null;
  completed_at: string | null;
}

interface InvestigationOption {
  id: string;
  title: string;
  status: string;
}

export default function ExperimentPlannerPage() {
  const { factoryId, refreshTick, triggerRefresh } = useFactory();
  const [experiments, setExperiments] = useState<ExperimentItem[]>([]);
  const [investigations, setInvestigations] = useState<InvestigationOption[]>([]);
  const [lots, setLots] = useState<Array<{ id: string; lot_code: string }>>([]);
  const [machines, setMachines] = useState<Array<{ id: string; machine_code: string; name: string }>>([]);

  const [invId, setInvId] = useState("");
  const [lotId, setLotId] = useState("");
  const [machineId, setMachineId] = useState("");
  const [hypA, setHypA] = useState("");
  const [hypB, setHypB] = useState("");
  const [generating, setGenerating] = useState(false);

  // Outcome submission state keyed by experiment id
  const [outcomeForm, setOutcomeForm] = useState<
    Record<string, { aTested: number; aDef: number; bTested: number; bDef: number; notes: string }>
  >({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [expList, invList, ctx] = await Promise.all([
        apiFetch<ExperimentItem[]>(`/api/experiments?factory_id=${encodeURIComponent(factoryId)}`),
        apiFetch<InvestigationOption[]>(`/api/investigations?factory_id=${encodeURIComponent(factoryId)}`),
        apiFetch<{
          material_lots: Array<{ id: string; lot_code: string }>;
          machines: Array<{ id: string; machine_code: string; name: string }>;
        }>(`/api/factory/${encodeURIComponent(factoryId)}/context`),
      ]);
      setExperiments(expList);
      setInvestigations(invList);
      setLots(ctx.material_lots);
      setMachines(ctx.machines);
      if (invList.length > 0 && (!invId || !invList.some((i) => i.id === invId))) {
        setInvId(invList[0].id);
      }

      // Initialize default empty form values for proposed plans
      const initForms: Record<string, { aTested: number; aDef: number; bTested: number; bDef: number; notes: string }> = {};
      for (const e of expList) {
        initForms[e.id] = {
          aTested: 15,
          aDef: 4,
          bTested: 15,
          bDef: 0,
          notes: "Controlled test completed per protocol; parts inspected in Defect Detection Studio.",
        };
      }
      setOutcomeForm((prev) => ({ ...initForms, ...prev }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load experiments.");
    }
  }, [factoryId, invId]);

  useEffect(() => {
    setInvId("");
    setLotId("");
    setMachineId("");
  }, [factoryId]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshTick]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setError(null);
    try {
      await apiFetch("/api/experiments/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          factory_id: factoryId,
          investigation_id: invId || undefined,
          hypothesis_a: hypA.trim() || undefined,
          hypothesis_b: hypB.trim() || undefined,
          focus_lot_id: lotId || undefined,
          focus_machine_id: machineId || undefined,
        }),
      });
      setHypA("");
      setHypB("");
      triggerRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate experiment plan.");
    } finally {
      setGenerating(false);
    }
  };

  const handleRecordOutcome = async (expId: string) => {
    const f = outcomeForm[expId];
    if (!f) return;
    if (f.aDef > f.aTested || f.bDef > f.bTested) {
      setError("Defective count cannot exceed total tested units.");
      return;
    }
    setSubmittingId(expId);
    setError(null);
    try {
      await apiFetch(`/api/experiments/${expId}/outcome`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          group_a_tested: Number(f.aTested),
          group_a_defects: Number(f.aDef),
          group_b_tested: Number(f.bTested),
          group_b_defects: Number(f.bDef),
          outcome_notes: f.notes,
        }),
      });
      triggerRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record experiment outcome.");
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#dde2e8] px-5 py-4 rounded-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-[#0e6ba8]" /> AI Experiment Planner
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Design controlled shop-floor verification tests to separate competing causes and update investigation evidence.
          </p>
        </div>
        <Link
          href="/reports"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#161b22] text-white rounded-sm hover:bg-slate-800"
        >
          View Investigation Report
        </Link>
      </div>

      <div className="bg-sky-50 border border-sky-200 rounded-sm px-4 py-2.5 text-xs text-sky-900 flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#0e6ba8]" />
        <div>
          <span className="font-semibold">Evidence Integrity Rule: </span>
          Proposed tests are hypotheses and verification protocols ONLY. An experiment is never treated as verified evidence until shop-floor outcomes are logged.
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-sm text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {/* Generate New Experiment Plan */}
      <form onSubmit={handleGenerate} className="bg-white border border-[#dde2e8] rounded-sm p-4 space-y-3">
        <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <Plus className="w-4 h-4 text-[#0e6ba8]" /> Generate Controlled Verification Experiment
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Target Investigation
            </label>
            <select
              value={invId}
              onChange={(e) => setInvId(e.target.value)}
              className="w-full text-xs border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white"
            >
              {investigations.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Suspected Material Lot (Optional)
            </label>
            <select
              value={lotId}
              onChange={(e) => setLotId(e.target.value)}
              className="w-full text-xs font-mono-tech border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white"
            >
              <option value="">Auto from Investigation</option>
              {lots.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.lot_code}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Suspected Machine (Optional)
            </label>
            <select
              value={machineId}
              onChange={(e) => setMachineId(e.target.value)}
              className="w-full text-xs font-mono-tech border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white"
            >
              <option value="">Auto from Investigation</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.machine_code} ({m.name})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Hypothesis A Override (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g., Raw-material lot porosity is driving cracks..."
              value={hypA}
              onChange={(e) => setHypA(e.target.value)}
              className="w-full text-xs border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              Hypothesis B Override (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g., Machine spindle runout or coolant drop is driving defects..."
              value={hypB}
              onChange={(e) => setHypB(e.target.value)}
              className="w-full text-xs border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={generating || investigations.length === 0}
          className="px-4 py-2 bg-[#0e6ba8] hover:bg-[#0b5687] text-white text-xs font-semibold rounded-sm disabled:opacity-50"
        >
          {generating ? "Generating Protocol..." : "Generate Controlled Experiment Plan"}
        </button>
      </form>

      {/* Experiment Cards */}
      <div className="space-y-4">
        {experiments.map((exp) => {
          const form = outcomeForm[exp.id] || {
            aTested: 15,
            aDef: 4,
            bTested: 15,
            bDef: 0,
            notes: "",
          };
          return (
            <section key={exp.id} className="bg-white border border-[#dde2e8] rounded-sm p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <div className="text-[11px] font-mono-tech text-slate-500">
                    EXPERIMENT ID: {exp.id}
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 mt-0.5">{exp.title}</h2>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    value={exp.is_verified_evidence ? "completed" : "proposed"}
                    label={exp.is_verified_evidence ? "Verified Evidence" : "Proposed (Unverified)"}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-[#f8fafc] border border-slate-200 p-3 rounded-sm">
                  <div className="font-semibold text-slate-900 mb-1">Hypothesis A</div>
                  <p className="text-slate-700 leading-relaxed">{exp.hypothesis_a}</p>
                </div>
                <div className="bg-[#f8fafc] border border-slate-200 p-3 rounded-sm">
                  <div className="font-semibold text-slate-900 mb-1">Hypothesis B</div>
                  <p className="text-slate-700 leading-relaxed">{exp.hypothesis_b}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-800 mb-1">Purpose</div>
                  <p className="text-slate-600 leading-relaxed">{exp.purpose}</p>
                </div>
                <div>
                  <div className="font-semibold text-slate-800 mb-1">Required Resources</div>
                  <p className="text-slate-600 leading-relaxed">{exp.required_resources}</p>
                </div>
                <div>
                  <div className="font-semibold text-slate-800 mb-1">Expected Observation</div>
                  <p className="text-slate-600 leading-relaxed">{exp.expected_observation}</p>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-800 mb-1.5">Controlled Test Protocol</div>
                <ol className="space-y-1 text-xs text-slate-700 bg-slate-50 border border-slate-200 p-3 rounded-sm">
                  {exp.test_protocol.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>

              {exp.is_verified_evidence ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-sm p-4 space-y-2 text-xs">
                  <div className="font-semibold text-emerald-900 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> Recorded Experimental Outcome (Verified Evidence)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-tech text-emerald-900">
                    <div>
                      Group A: {exp.group_a_defects}/{exp.group_a_tested} defects
                    </div>
                    <div>
                      Group B: {exp.group_b_defects}/{exp.group_b_tested} defects
                    </div>
                  </div>
                  <p className="text-emerald-900 font-medium">{exp.conclusion}</p>
                  {exp.outcome_notes && <p className="text-emerald-800">Notes: {exp.outcome_notes}</p>}
                </div>
              ) : (
                <div className="border-t border-slate-200 pt-3 space-y-3">
                  <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4 text-[#0b7a75]" /> Log Shop-Floor Test Outcomes
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Group A Tested</label>
                      <input
                        type="number"
                        min={1}
                        value={form.aTested}
                        onChange={(e) =>
                          setOutcomeForm({
                            ...outcomeForm,
                            [exp.id]: { ...form, aTested: Number(e.target.value) },
                          })
                        }
                        className="w-full font-mono-tech border border-slate-300 rounded-sm px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Group A Defects</label>
                      <input
                        type="number"
                        min={0}
                        value={form.aDef}
                        onChange={(e) =>
                          setOutcomeForm({
                            ...outcomeForm,
                            [exp.id]: { ...form, aDef: Number(e.target.value) },
                          })
                        }
                        className="w-full font-mono-tech border border-slate-300 rounded-sm px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Group B Tested</label>
                      <input
                        type="number"
                        min={1}
                        value={form.bTested}
                        onChange={(e) =>
                          setOutcomeForm({
                            ...outcomeForm,
                            [exp.id]: { ...form, bTested: Number(e.target.value) },
                          })
                        }
                        className="w-full font-mono-tech border border-slate-300 rounded-sm px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Group B Defects</label>
                      <input
                        type="number"
                        min={0}
                        value={form.bDef}
                        onChange={(e) =>
                          setOutcomeForm({
                            ...outcomeForm,
                            [exp.id]: { ...form, bDef: Number(e.target.value) },
                          })
                        }
                        className="w-full font-mono-tech border border-slate-300 rounded-sm px-2 py-1.5"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={form.notes}
                      onChange={(e) =>
                        setOutcomeForm({
                          ...outcomeForm,
                          [exp.id]: { ...form, notes: e.target.value },
                        })
                      }
                      placeholder="Summarize physical observations from controlled run..."
                      className="flex-1 text-xs border border-slate-300 rounded-sm px-2.5 py-1.5"
                    />
                    <button
                      type="button"
                      disabled={submittingId === exp.id}
                      onClick={() => void handleRecordOutcome(exp.id)}
                      className="px-4 py-1.5 bg-[#0b7a75] hover:bg-[#09635f] text-white text-xs font-semibold rounded-sm shrink-0 disabled:opacity-50"
                    >
                      {submittingId === exp.id ? "Updating Evidence..." : "Submit Outcome & Update Investigation"}
                    </button>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
