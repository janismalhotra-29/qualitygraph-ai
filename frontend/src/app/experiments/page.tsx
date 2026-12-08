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
import { FeatureBreadcrumb } from "@/components/FeatureHub";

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
          factory_id: factoryId,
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
      <FeatureBreadcrumb
        sectionLabel="Investigation"
        sectionHref="/investigation"
        currentLabel="Evidence and Findings"
      />
      <div className="qg-page-header flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#556068]">
            Controlled Verification · 2×2 Factorial Protocols
          </div>
          <h1 className="text-xl font-semibold text-[#29343A] tracking-tight flex items-center gap-2 mt-0.5">
            <FlaskConical className="w-5 h-5 text-[#9E4F36]" /> Experiment Planner
          </h1>
          <p className="text-xs text-[#556068] mt-0.5">
            Design controlled shop-floor verification tests to isolate competing causes and record verified outcomes.
          </p>
        </div>
        <Link
          href="/reports"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E8E3DF] text-[#29343A] rounded-md hover:bg-[#FFF4EF]"
        >
          View Investigation Report
        </Link>
      </div>

      <div className="bg-[#FFF4EF] border border-[#E9A184]/60 rounded-lg px-4 py-2.5 text-xs text-[#29343A] flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#9E4F36]" />
        <div>
          <span className="font-semibold">Evidence Integrity Rule: </span>
          Proposed tests are hypotheses and verification protocols ONLY. An experiment is never treated as verified
          evidence until shop-floor outcomes are logged.
        </div>
      </div>

      {error && (
        <div role="alert" className="qg-panel border-[#ECCACA] bg-[#FBF0EF] text-[#9E3A33] px-4 py-3 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-[#9E3A33]" /> {error}
        </div>
      )}

      <form onSubmit={handleGenerate} className="qg-panel p-4 space-y-3">
        <div className="text-sm font-semibold text-[#29343A] flex items-center gap-2">
          <Plus className="w-4 h-4 text-[#9E4F36]" /> Generate Controlled Verification Experiment
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label htmlFor="exp-inv" className="block text-[11px] font-semibold text-[#29343A] mb-1">Target Investigation</label>
            <select id="exp-inv" value={invId} onChange={(e) => setInvId(e.target.value)} className="qg-input w-full text-xs px-2.5 py-1.5">
              {investigations.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="exp-lot" className="block text-[11px] font-semibold text-[#29343A] mb-1">
              Suspected Material Lot (Optional)
            </label>
            <select
              id="exp-lot"
              value={lotId}
              onChange={(e) => setLotId(e.target.value)}
              className="qg-input w-full text-xs font-mono-tech px-2.5 py-1.5"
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
            <label htmlFor="exp-machine" className="block text-[11px] font-semibold text-[#29343A] mb-1">
              Suspected Machine (Optional)
            </label>
            <select
              id="exp-machine"
              value={machineId}
              onChange={(e) => setMachineId(e.target.value)}
              className="qg-input w-full text-xs font-mono-tech px-2.5 py-1.5"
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
            <label htmlFor="exp-hyp-a" className="block text-[11px] font-semibold text-[#29343A] mb-1">
              Hypothesis A Override (Optional)
            </label>
            <input
              id="exp-hyp-a"
              type="text"
              placeholder="e.g., Raw-material lot porosity is driving cracks..."
              value={hypA}
              onChange={(e) => setHypA(e.target.value)}
              className="qg-input w-full text-xs px-2.5 py-1.5"
            />
          </div>
          <div>
            <label htmlFor="exp-hyp-b" className="block text-[11px] font-semibold text-[#29343A] mb-1">
              Hypothesis B Override (Optional)
            </label>
            <input
              id="exp-hyp-b"
              type="text"
              placeholder="e.g., Machine spindle runout or coolant drop is driving defects..."
              value={hypB}
              onChange={(e) => setHypB(e.target.value)}
              className="qg-input w-full text-xs px-2.5 py-1.5"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={generating || investigations.length === 0}
          className="px-4 py-2 bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] text-xs font-semibold rounded-md disabled:opacity-50 cursor-pointer"
        >
          {generating ? "Generating Protocol..." : "Generate Controlled Experiment Plan"}
        </button>
      </form>

      <div className="space-y-4">
        {experiments.map((exp) => {
          const form = outcomeForm[exp.id] || { aTested: 15, aDef: 4, bTested: 15, bDef: 0, notes: "" };
          return (
            <section key={exp.id} className="qg-panel p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E8E3DF] pb-3">
                <div>
                  <div className="text-[11px] font-mono-tech text-[#556068]">EXPERIMENT PROTOCOL</div>
                  <h2 className="text-base font-semibold text-[#29343A] mt-0.5">{exp.title}</h2>
                </div>
                <StatusBadge
                  value={exp.is_verified_evidence ? "completed" : "proposed"}
                  label={exp.is_verified_evidence ? "Verified Evidence" : "Proposed (Unverified)"}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="qg-surface p-3">
                  <div className="font-semibold text-[#29343A] mb-1">Hypothesis A</div>
                  <p className="text-[#4B5860] leading-relaxed">{exp.hypothesis_a}</p>
                </div>
                <div className="qg-surface p-3">
                  <div className="font-semibold text-[#29343A] mb-1">Hypothesis B</div>
                  <p className="text-[#4B5860] leading-relaxed">{exp.hypothesis_b}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="font-semibold text-[#29343A] mb-1">Purpose</div>
                  <p className="text-[#556068] leading-relaxed">{exp.purpose}</p>
                </div>
                <div>
                  <div className="font-semibold text-[#29343A] mb-1">Required Resources</div>
                  <p className="text-[#556068] leading-relaxed">{exp.required_resources}</p>
                </div>
                <div>
                  <div className="font-semibold text-[#29343A] mb-1">Expected Observation</div>
                  <p className="text-[#556068] leading-relaxed">{exp.expected_observation}</p>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-[#29343A] mb-1.5">Controlled Test Protocol</div>
                <ol className="space-y-1 text-xs text-[#4B5860] qg-surface p-3">
                  {exp.test_protocol.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>

              {exp.is_verified_evidence ? (
                <div className="bg-[#EDF6F2] border border-[#C6E3D7] rounded-lg p-4 space-y-2 text-xs">
                  <div className="font-semibold text-[#2E6F56] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#2E6F56]" /> Recorded Experimental Outcome (Verified Evidence)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-tech text-[#2E6F56]">
                    <div>Group A: {exp.group_a_defects}/{exp.group_a_tested} defects</div>
                    <div>Group B: {exp.group_b_defects}/{exp.group_b_tested} defects</div>
                  </div>
                  <p className="text-[#29343A] font-medium">{exp.conclusion}</p>
                  {exp.outcome_notes && <p className="text-[#4B5860]">Notes: {exp.outcome_notes}</p>}
                </div>
              ) : (
                <div className="border-t border-[#E8E3DF] pt-3 space-y-3">
                  <div className="text-xs font-semibold text-[#29343A] flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4 text-[#9E4F36]" /> Log Shop-Floor Test Outcomes
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label htmlFor={`exp-a-tested-${exp.id}`} className="block text-[11px] text-[#556068] mb-1">Group A Tested</label>
                      <input
                        id={`exp-a-tested-${exp.id}`}
                        type="number"
                        min={1}
                        value={form.aTested}
                        onChange={(e) =>
                          setOutcomeForm({ ...outcomeForm, [exp.id]: { ...form, aTested: Number(e.target.value) } })
                        }
                        className="qg-input w-full font-mono-tech px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label htmlFor={`exp-a-def-${exp.id}`} className="block text-[11px] text-[#556068] mb-1">Group A Defects</label>
                      <input
                        id={`exp-a-def-${exp.id}`}
                        type="number"
                        min={0}
                        value={form.aDef}
                        onChange={(e) =>
                          setOutcomeForm({ ...outcomeForm, [exp.id]: { ...form, aDef: Number(e.target.value) } })
                        }
                        className="qg-input w-full font-mono-tech px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label htmlFor={`exp-b-tested-${exp.id}`} className="block text-[11px] text-[#556068] mb-1">Group B Tested</label>
                      <input
                        id={`exp-b-tested-${exp.id}`}
                        type="number"
                        min={1}
                        value={form.bTested}
                        onChange={(e) =>
                          setOutcomeForm({ ...outcomeForm, [exp.id]: { ...form, bTested: Number(e.target.value) } })
                        }
                        className="qg-input w-full font-mono-tech px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label htmlFor={`exp-b-def-${exp.id}`} className="block text-[11px] text-[#556068] mb-1">Group B Defects</label>
                      <input
                        id={`exp-b-def-${exp.id}`}
                        type="number"
                        min={0}
                        value={form.bDef}
                        onChange={(e) =>
                          setOutcomeForm({ ...outcomeForm, [exp.id]: { ...form, bDef: Number(e.target.value) } })
                        }
                        className="qg-input w-full font-mono-tech px-2 py-1.5"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      aria-label="Physical observations from controlled run"
                      value={form.notes}
                      onChange={(e) =>
                        setOutcomeForm({ ...outcomeForm, [exp.id]: { ...form, notes: e.target.value } })
                      }
                      placeholder="Summarize physical observations from controlled run..."
                      className="qg-input flex-1 text-xs px-2.5 py-1.5"
                    />
                    <button
                      type="button"
                      disabled={submittingId === exp.id}
                      onClick={() => void handleRecordOutcome(exp.id)}
                      className="px-4 py-1.5 bg-[#2E6F56] hover:bg-[#245944] text-white text-xs font-semibold rounded-md shrink-0 disabled:opacity-50 cursor-pointer"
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
