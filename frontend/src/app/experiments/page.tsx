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

/** Kept as typed, so an empty box stays empty instead of becoming 0. */
interface OutcomeForm {
  aTested: string;
  aDef: string;
  bTested: string;
  bDef: string;
  notes: string;
}
const EMPTY_OUTCOME: OutcomeForm = { aTested: "", aDef: "", bTested: "", bDef: "", notes: "" };

export default function ExperimentPlannerPage() {
  const { factoryId, refreshTick } = useFactory();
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
    Record<string, OutcomeForm>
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate experiment plan.");
    } finally {
      setGenerating(false);
    }
  };

  const handleRecordOutcome = async (expId: string) => {
    const f = outcomeForm[expId] ?? EMPTY_OUTCOME;
    if ([f.aTested, f.aDef, f.bTested, f.bDef].some((n) => n.trim() === "")) {
      setError("Fill in how many parts were tested and how many failed, for both groups.");
      return;
    }
    setSubmittingId(expId);
    setError(null);
    try {
      await apiFetch(`/api/experiments/${expId}/outcome`, {
        method: "POST",
        body: JSON.stringify({
          factory_id: factoryId,
          group_a_tested: Number(f.aTested),
          group_a_defects: Number(f.aDef),
          group_b_tested: Number(f.bTested),
          group_b_defects: Number(f.bDef),
          outcome_notes: f.notes,
        }),
      });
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
        currentLabel="Test a theory"
      />
      <div className="qg-page-header flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-ink flex items-center gap-2 mt-0.5">
            <FlaskConical className="w-5 h-5 text-link" /> Test a theory
          </h1>
          <p className="text-xs text-muted mt-0.5">
            Is it the material or the machine? A small swap test tells you, before you return stock or stop a line.
          </p>
        </div>
        <Link
          href="/reports"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-line text-ink rounded-md hover:bg-wash"
        >
          Open the report
        </Link>
      </div>

      <div className="bg-wash border border-link/30 rounded-lg px-4 py-2.5 text-xs text-ink flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-link" />
        <div>
          <span className="font-semibold">Good to know: </span>
          A planned test is only a plan. It counts as evidence after you run it and enter the results.
        </div>
      </div>

      {error && (
        <div role="alert" className="qg-panel border-fault-line bg-fault-wash text-fault px-4 py-3 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-fault" /> {error}
        </div>
      )}

      <form onSubmit={handleGenerate} className="qg-panel p-4 space-y-3">
        <div className="text-sm font-semibold text-ink flex items-center gap-2">
          <Plus className="w-4 h-4 text-link" /> Plan a new test
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label htmlFor="exp-inv" className="block text-2xs font-semibold text-ink mb-1">Investigation</label>
            <select id="exp-inv" value={invId} onChange={(e) => setInvId(e.target.value)} className="qg-input w-full text-xs px-2.5 py-1.5">
              {investigations.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="exp-lot" className="block text-2xs font-semibold text-ink mb-1">
              Suspected lot (optional)
            </label>
            <select
              id="exp-lot"
              value={lotId}
              onChange={(e) => setLotId(e.target.value)}
              className="qg-input w-full text-xs font-data px-2.5 py-1.5"
            >
              <option value="">From the investigation</option>
              {lots.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.lot_code}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="exp-machine" className="block text-2xs font-semibold text-ink mb-1">
              Suspected machine (optional)
            </label>
            <select
              id="exp-machine"
              value={machineId}
              onChange={(e) => setMachineId(e.target.value)}
              className="qg-input w-full text-xs font-data px-2.5 py-1.5"
            >
              <option value="">From the investigation</option>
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
            <label htmlFor="exp-hyp-a" className="block text-2xs font-semibold text-ink mb-1">
              Theory A (optional)
            </label>
            <input
              id="exp-hyp-a"
              type="text"
              placeholder="The material is porous"
              value={hypA}
              onChange={(e) => setHypA(e.target.value)}
              className="qg-input w-full text-xs px-2.5 py-1.5"
            />
          </div>
          <div>
            <label htmlFor="exp-hyp-b" className="block text-2xs font-semibold text-ink mb-1">
              Theory B (optional)
            </label>
            <input
              id="exp-hyp-b"
              type="text"
              placeholder="The spindle is out of true"
              value={hypB}
              onChange={(e) => setHypB(e.target.value)}
              className="qg-input w-full text-xs px-2.5 py-1.5"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={generating || investigations.length === 0}
          className="px-4 py-2 bg-signal hover:bg-signal-hover text-ink border border-signal-line text-xs font-semibold rounded-md disabled:opacity-50 cursor-pointer"
        >
          {generating ? "Planning" : "Plan the test"}
        </button>
      </form>

      <div className="space-y-4">
        {experiments.map((exp) => {
          const form = outcomeForm[exp.id] ?? EMPTY_OUTCOME;
          return (
            <section key={exp.id} className="qg-panel p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
                <div>
                  <h2 className="text-base font-semibold text-ink mt-0.5">{exp.title}</h2>
                </div>
                <StatusBadge
                  value={exp.is_verified_evidence ? "completed" : "proposed"}
                  label={exp.is_verified_evidence ? "Verified Evidence" : "Proposed (Unverified)"}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="qg-surface p-3">
                  <div className="font-semibold text-ink mb-1">Theory A</div>
                  <p className="text-muted leading-relaxed">{exp.hypothesis_a}</p>
                </div>
                <div className="qg-surface p-3">
                  <div className="font-semibold text-ink mb-1">Theory B</div>
                  <p className="text-muted leading-relaxed">{exp.hypothesis_b}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="font-semibold text-ink mb-1">Why</div>
                  <p className="text-muted leading-relaxed">{exp.purpose}</p>
                </div>
                <div>
                  <div className="font-semibold text-ink mb-1">What you need</div>
                  <p className="text-muted leading-relaxed">{exp.required_resources}</p>
                </div>
                <div>
                  <div className="font-semibold text-ink mb-1">What to look for</div>
                  <p className="text-muted leading-relaxed">{exp.expected_observation}</p>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-ink mb-1.5">Steps</div>
                <ol className="space-y-1 text-xs text-muted qg-surface p-3">
                  {exp.test_protocol.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>

              {exp.is_verified_evidence ? (
                <div className="bg-ok-wash border border-ok-line rounded-lg p-4 space-y-2 text-xs">
                  <div className="font-semibold text-ok flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-ok" /> Recorded Experimental Outcome (Verified Evidence)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-data text-ok">
                    <div>Group A: {exp.group_a_defects}/{exp.group_a_tested} defects</div>
                    <div>Group B: {exp.group_b_defects}/{exp.group_b_tested} defects</div>
                  </div>
                  <p className="text-ink font-medium">{exp.conclusion}</p>
                  {exp.outcome_notes && <p className="text-muted">Notes: {exp.outcome_notes}</p>}
                </div>
              ) : (
                <div className="border-t border-line pt-3 space-y-3">
                  <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4 text-link" /> Enter the results
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label htmlFor={`exp-a-tested-${exp.id}`} className="block text-2xs text-muted mb-1">Group A, parts tested</label>
                      <input
                        id={`exp-a-tested-${exp.id}`}
                        type="number"
                        min={1}
                        value={form.aTested}
                        onChange={(e) =>
                          setOutcomeForm({ ...outcomeForm, [exp.id]: { ...form, aTested: e.target.value } })
                        }
                        className="qg-input w-full font-data px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label htmlFor={`exp-a-def-${exp.id}`} className="block text-2xs text-muted mb-1">Group A, parts failed</label>
                      <input
                        id={`exp-a-def-${exp.id}`}
                        type="number"
                        min={0}
                        value={form.aDef}
                        onChange={(e) =>
                          setOutcomeForm({ ...outcomeForm, [exp.id]: { ...form, aDef: e.target.value } })
                        }
                        className="qg-input w-full font-data px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label htmlFor={`exp-b-tested-${exp.id}`} className="block text-2xs text-muted mb-1">Group B, parts tested</label>
                      <input
                        id={`exp-b-tested-${exp.id}`}
                        type="number"
                        min={1}
                        value={form.bTested}
                        onChange={(e) =>
                          setOutcomeForm({ ...outcomeForm, [exp.id]: { ...form, bTested: e.target.value } })
                        }
                        className="qg-input w-full font-data px-2 py-1.5"
                      />
                    </div>
                    <div>
                      <label htmlFor={`exp-b-def-${exp.id}`} className="block text-2xs text-muted mb-1">Group B, parts failed</label>
                      <input
                        id={`exp-b-def-${exp.id}`}
                        type="number"
                        min={0}
                        value={form.bDef}
                        onChange={(e) =>
                          setOutcomeForm({ ...outcomeForm, [exp.id]: { ...form, bDef: e.target.value } })
                        }
                        className="qg-input w-full font-data px-2 py-1.5"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      aria-label="Notes"
                      value={form.notes}
                      onChange={(e) =>
                        setOutcomeForm({ ...outcomeForm, [exp.id]: { ...form, notes: e.target.value } })
                      }
                      placeholder="Anything you noticed (optional)"
                      className="qg-input flex-1 text-xs px-2.5 py-1.5"
                    />
                    <button
                      type="button"
                      disabled={submittingId === exp.id}
                      onClick={() => void handleRecordOutcome(exp.id)}
                      className="px-4 py-1.5 qg-btn-signal text-xs font-semibold rounded-md shrink-0 disabled:opacity-50 cursor-pointer"
                    >
                      {submittingId === exp.id ? "Saving" : "Save the results"}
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
