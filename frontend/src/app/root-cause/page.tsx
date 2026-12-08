"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  FlaskConical,
  Info,
  Microscope,
  PlusCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { StatusBadge } from "@/components/StatusBadge";
import { FeatureBreadcrumb } from "@/components/FeatureHub";

interface RankedFactor {
  dimension: string;
  factor_id: string;
  factor_label: string;
  sample_size: number;
  defective_count: number;
  defect_rate_pct: number;
  rest_of_plant_rate_pct: number;
  baseline_rate_pct: number;
  confidence_interval_pct: [number, number];
  relative_risk: number;
  odds_ratio: number;
  p_value: number;
  statistical_strength: string;
  strength_score: number;
  dominant_defect_modes: string;
  linked_batches: string[];
  evidence_summary: string;
  alternative_explanations: string[];
  suggested_verification_steps: string[];
}

interface RootCauseResponse {
  factory_id: string;
  total_inspections_analyzed: number;
  total_defects: number;
  plant_baseline_defect_rate_pct: number;
  causation_notice: string;
  ranked_factors: RankedFactor[];
}

export default function RootCauseLabPage() {
  const { factoryId, refreshTick, triggerRefresh } = useFactory();
  const [defectFilter, setDefectFilter] = useState("all");
  const [dimensionFilter, setDimensionFilter] = useState("all");
  const [data, setData] = useState<RootCauseResponse | null>(null);
  const [selected, setSelected] = useState<RankedFactor | null>(null);
  const [loading, setLoading] = useState(true);
  const [creatingInv, setCreatingInv] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAnalysis = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<RootCauseResponse>(
        `/api/analytics/root-cause?factory_id=${encodeURIComponent(factoryId)}&defect_category=${encodeURIComponent(defectFilter)}`
      );
      setData(res);
      setSelected(res.ranked_factors[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run root-cause analysis.");
    } finally {
      setLoading(false);
    }
  }, [factoryId, defectFilter]);

  useEffect(() => {
    void loadAnalysis();
  }, [loadAnalysis, refreshTick]);

  const openInvestigationFromFactor = async (factor: RankedFactor) => {
    setCreatingInv(true);
    setToast(null);
    try {
      const res = await apiFetch<{ id: string; title: string }>("/api/investigations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          factory_id: factoryId,
          title: `Root-Cause Investigation: ${factor.factor_label}`,
          suspected_factor_type: factor.dimension,
          suspected_factor_id: factor.factor_id,
          priority: factor.strength_score >= 78 ? "critical" : "high",
          summary: `${factor.evidence_summary} Dominant modes: ${factor.dominant_defect_modes}.`,
        }),
      });
      setToast(`Investigation '${res.id}' opened and attached to ${factor.factor_label}.`);
      triggerRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open investigation.");
    } finally {
      setCreatingInv(false);
    }
  };

  const filteredFactors = (data?.ranked_factors ?? []).filter((f) =>
    dimensionFilter === "all" ? true : f.dimension === dimensionFilter
  );

  const chartData = filteredFactors.slice(0, 8).map((f) => ({
    name: f.factor_label.length > 22 ? `${f.factor_label.slice(0, 20)}..` : f.factor_label,
    defect_rate_pct: f.defect_rate_pct,
    sample_size: f.sample_size,
  }));

  return (
    <div className="space-y-5">
      <FeatureBreadcrumb
        sectionLabel="Investigation"
        sectionHref="/investigation"
        currentLabel="Root Cause Investigations"
      />
      <div className="qg-page-header flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#556068]">
            Statistical Inference · Confounder Control
          </div>
          <h1 className="text-xl font-semibold text-[#29343A] tracking-tight flex items-center gap-2 mt-0.5">
            <Microscope className="w-5 h-5 text-[#9E4F36]" /> Root-Cause Investigation Lab
          </h1>
          <p className="text-xs text-[#556068] mt-0.5">
            Fisher exact tests, 95% Wilson confidence intervals, and relative risk comparisons across suppliers, lots,
            machines, and shifts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={defectFilter}
            onChange={(e) => setDefectFilter(e.target.value)}
            className="qg-input text-xs px-2.5 py-1.5"
            aria-label="Filter by defect category"
          >
            <option value="all">All Defect Categories</option>
            <option value="cracks">Cracks</option>
            <option value="pitting">Pitting</option>
            <option value="scratches">Scratches</option>
            <option value="dents">Dents</option>
            <option value="surface_defect">Surface Defect</option>
          </select>

          <select
            value={dimensionFilter}
            onChange={(e) => setDimensionFilter(e.target.value)}
            className="qg-input text-xs px-2.5 py-1.5"
            aria-label="Filter by production dimension"
          >
            <option value="all">All Dimensions</option>
            <option value="machine_x_lot">Machine × Material Lot</option>
            <option value="material_lot">Material Lot</option>
            <option value="supplier">Supplier</option>
            <option value="machine">Machine</option>
            <option value="shift">Production Shift</option>
            <option value="time_period">Time Period</option>
            <option value="product_category">Product Category</option>
          </select>
        </div>
      </div>

      {data && (
        <div className="bg-[#FFF4EF] border border-[#E9A184]/60 rounded-lg px-4 py-2.5 text-xs text-[#29343A] flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#9E4F36]" />
          <div>
            <span className="font-semibold">Statistical Discipline: </span>
            {data.causation_notice} (Analyzed {data.total_inspections_analyzed} inspections, plant baseline:{" "}
            <span className="font-mono-tech font-semibold text-[#9E4F36]">
              {data.plant_baseline_defect_rate_pct}%
            </span>
            )
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="qg-panel border-[#ECCACA] bg-[#FBF0EF] text-[#9E3A33] px-4 py-3 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-[#9E3A33]" /> {error}
        </div>
      )}
      {toast && (
        <div role="status" aria-live="polite" className="qg-panel border-[#C6E3D7] bg-[#EDF6F2] text-[#2E6F56] px-4 py-2.5 text-xs">
          {toast}
        </div>
      )}

      {data && chartData.length > 0 && (
        <section className="qg-panel p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-[#29343A]">
              Defect Rate Comparison vs Plant Baseline ({data.plant_baseline_defect_rate_pct}%)
            </h2>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-[#9E4F36] font-mono-tech">
                <span className="w-4 border-t-2 border-dashed border-[#9E4F36] inline-block" />
                Plant Baseline ({data.plant_baseline_defect_rate_pct}%)
              </span>
              <span className="text-[#556068]">Top {chartData.length} factors in view</span>
            </div>
          </div>
          <div className="h-64 w-full" role="img" aria-label={`Bar chart comparing defect rates of top ${chartData.length} factors against ${data.plant_baseline_defect_rate_pct}% plant baseline`}>
            <div className="w-full h-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 16, right: 24, left: 36, bottom: 38 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E3DF" />
                <XAxis
                  dataKey="name"
                  interval={0}
                  angle={-14}
                  textAnchor="end"
                  height={62}
                  tick={{ fontSize: 10, fill: "#4B5860" }}
                />
                <YAxis tick={{ fontSize: 10, fill: "#556068" }} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#29343A",
                    borderColor: "#1E272B",
                    borderRadius: "6px",
                    color: "#FFFFFF",
                    fontSize: "12px",
                  }}
                  formatter={(v: number, _n, item) => [`${v}% (n=${item.payload.sample_size})`, "Defect Rate"]}
                />
                <Bar dataKey="defect_rate_pct" fill="#C26B4E" radius={[3, 3, 0, 0]} />
                <ReferenceLine
                  y={data.plant_baseline_defect_rate_pct}
                  stroke="#9E4F36"
                  strokeWidth={1.75}
                  strokeDasharray="4 4"
                />
              </BarChart>
            </ResponsiveContainer>
            </div>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 qg-panel overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E8E3DF] bg-[#FAF9F7] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#29343A]">Ranked Suspected Factors</h2>
            <span className="text-xs font-mono-tech text-[#556068]">
              {loading ? "Calculating..." : `${filteredFactors.length} factors`}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="qg-table-head">
                  <th className="py-2.5 px-3">Dimension</th>
                  <th className="py-2.5 px-3">Factor</th>
                  <th className="py-2.5 px-3">Defects / n</th>
                  <th className="py-2.5 px-3">Rate</th>
                  <th className="py-2.5 px-3">Rel. Risk</th>
                  <th className="py-2.5 px-3">Fisher p</th>
                  <th className="py-2.5 px-3">Strength</th>
                </tr>
              </thead>
              <tbody>
                {filteredFactors.map((f) => {
                  const isSel = selected?.factor_id === f.factor_id && selected?.dimension === f.dimension;
                  return (
                    <tr
                      key={`${f.dimension}_${f.factor_id}`}
                      tabIndex={0}
                      aria-selected={isSel}
                      onClick={() => setSelected(f)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelected(f);
                        }
                      }}
                      className={`cursor-pointer transition-colors ${
                        isSel ? "qg-table-row-selected" : "qg-table-row"
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono-tech text-[11px] text-[#556068]">{f.dimension}</td>
                      <td className="py-2.5 px-3 font-medium text-[#29343A]">{f.factor_label}</td>
                      <td className="py-2.5 px-3 font-mono-tech text-[#4B5860]">
                        {f.defective_count}/{f.sample_size}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech font-semibold text-[#9E4F36]">
                        {f.defect_rate_pct}%
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech text-[#29343A]">{f.relative_risk}×</td>
                      <td className="py-2.5 px-3 font-mono-tech text-[#556068]">{f.p_value}</td>
                      <td className="py-2.5 px-3">
                        <StatusBadge
                          value={f.strength_score >= 78 ? "critical" : f.strength_score >= 60 ? "high" : "low"}
                          label={f.statistical_strength.replace(" Statistical Association", "")}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 qg-panel p-4 space-y-4">
          {!selected ? (
            <div className="text-xs text-[#556068] py-8 text-center">
              Select a factor row to inspect statistical evidence, confounders, and verification steps.
            </div>
          ) : (
            <>
              <div className="border-b border-[#E8E3DF] pb-3">
                <div className="text-[11px] font-mono-tech uppercase text-[#9E4F36]">
                  {selected.dimension.replace(/_/g, " ")}
                </div>
                <h3 className="text-base font-semibold text-[#29343A] mt-0.5">{selected.factor_label}</h3>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono-tech bg-[#FFF4EF] border border-[#FFE5D9] px-2 py-0.5 rounded text-[#29343A]">
                    Rate: {selected.defect_rate_pct}% (95% CI {selected.confidence_interval_pct[0]}–{selected.confidence_interval_pct[1]}%)
                  </span>
                  <span className="font-mono-tech bg-[#FAF9F7] border border-[#E8E3DF] px-2 py-0.5 rounded text-[#556068]">
                    Rest of Plant: {selected.rest_of_plant_rate_pct}%
                  </span>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-[#29343A] mb-1">Quantitative Evidence</div>
                <p className="text-xs text-[#4B5860] leading-relaxed">{selected.evidence_summary}</p>
                <div className="text-[11px] text-[#556068] mt-1.5">
                  <span className="font-semibold text-[#29343A]">Dominant Defect Modes:</span>{" "}
                  {selected.dominant_defect_modes}
                </div>
                <div className="text-[11px] text-[#556068] mt-1">
                  <span className="font-semibold text-[#29343A]">Linked Batches:</span>{" "}
                  <span className="font-mono-tech text-[#9E4F36]">{selected.linked_batches.join(", ")}</span>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-[#29343A] mb-1">
                  Alternative Explanations &amp; Confounders
                </div>
                <ul className="list-disc pl-4 space-y-1 text-xs text-[#556068]">
                  {selected.alternative_explanations.map((alt, i) => (
                    <li key={i}>{alt}</li>
                  ))}
                </ul>
              </div>

              <div>
                <div className="text-xs font-semibold text-[#29343A] mb-1">Recommended Verification Steps</div>
                <ul className="list-disc pl-4 space-y-1 text-xs text-[#4B5860]">
                  {selected.suggested_verification_steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
              </div>

              <div className="pt-2 border-t border-[#E8E3DF] flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={creatingInv}
                  onClick={() => void openInvestigationFromFactor(selected)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] rounded-md disabled:opacity-50 cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5 text-[#9E4F36]" />
                  {creatingInv ? "Opening..." : "Open Investigation"}
                </button>
                <Link
                  href="/batches"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#29343A] hover:bg-[#38474F] text-white rounded-md"
                >
                  View Batches <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  href="/experiments"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E8E3DF] text-[#29343A] rounded-md hover:bg-[#FFF4EF]"
                >
                  <FlaskConical className="w-3.5 h-3.5" /> Plan Test
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
