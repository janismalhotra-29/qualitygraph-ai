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
import type { analyzeRootCause, RankedFactor } from "@/engine/rootCause";
import { findSuspect } from "@/engine/suspect";
import { readable } from "@/features/overview/summary";
import { apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { StatusBadge } from "@/components/StatusBadge";
import { FeatureBreadcrumb } from "@/components/FeatureHub";

type RootCauseResponse = ReturnType<typeof analyzeRootCause>;

/** Strength score from which a link is more than chance. */
const LINKED = 60;

export default function RootCauseLabPage() {
  const { factoryId, refreshTick } = useFactory();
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
      setSelected(findSuspect(res.ranked_factors) ?? res.ranked_factors[0] ?? null);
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
        body: JSON.stringify({
          factory_id: factoryId,
          title: `Why does ${factor.factor_label} fail more often?`,
          suspected_factor_type: factor.dimension,
          suspected_factor_id: factor.factor_id,
          priority: factor.strength_score >= 78 ? "critical" : "high",
          summary: `${factor.evidence_summary} Dominant modes: ${factor.dominant_defect_modes}.`,
        }),
      });
      setToast(`Investigation '${res.id}' opened and attached to ${factor.factor_label}.`);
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
        currentLabel="What bad parts share"
      />
      <div className="qg-page-header flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-ink flex items-center gap-2 mt-0.5">
            <Microscope className="w-5 h-5 text-link" /> What bad parts share
          </h1>
          <p className="text-xs text-muted mt-0.5">
            Every supplier, lot, machine and shift is compared with the rest of the plant. The strongest link comes first.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={defectFilter}
            onChange={(e) => setDefectFilter(e.target.value)}
            className="qg-input text-xs px-2.5 py-1.5"
            aria-label="Filter by defect category"
          >
            <option value="all">All defects</option>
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
            <option value="all">Everything</option>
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
        <div className="bg-wash border border-link/30 rounded-lg px-4 py-2.5 text-xs text-ink flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-link" />
          <div>
            <span className="font-semibold">Good to know: </span>
            {data.causation_notice} (Analyzed {data.total_inspections_analyzed} inspections, plant baseline:{" "}
            <span className="font-data font-semibold text-fault">
              {data.plant_baseline_defect_rate_pct}%
            </span>
            )
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="qg-panel border-fault-line bg-fault-wash text-fault px-4 py-3 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-fault" /> {error}
        </div>
      )}
      {toast && (
        <div role="status" aria-live="polite" className="qg-panel border-ok-line bg-ok-wash text-ok px-4 py-2.5 text-xs">
          {toast}
        </div>
      )}

      {data && chartData.length > 0 && (
        <section className="qg-panel p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-ink">
              Defect rate against the plant average ({data.plant_baseline_defect_rate_pct}%)
            </h2>
            <div className="flex items-center gap-3 text-2xs">
              <span className="inline-flex items-center gap-1.5 text-ink font-data">
                <span className="w-4 border-t-2 border-dashed border-ink inline-block" />
                Plant average ({data.plant_baseline_defect_rate_pct}%)
              </span>
              <span className="text-muted">Top {chartData.length}</span>
            </div>
          </div>
          <div className="h-64 w-full" role="img" aria-label={`Bar chart comparing defect rates of top ${chartData.length} factors against ${data.plant_baseline_defect_rate_pct}% plant baseline`}>
            <div className="w-full h-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 16, right: 24, left: 36, bottom: 38 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" />
                <XAxis
                  dataKey="name"
                  interval={0}
                  angle={-14}
                  textAnchor="end"
                  height={62}
                  tick={{ fontSize: 10, fill: "var(--color-muted)" }}
                />
                <YAxis tick={{ fontSize: 10, fill: "var(--color-muted)" }} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--color-ink)",
                    borderColor: "var(--color-ink)",
                    borderRadius: "6px",
                    color: "#FFFFFF",
                    fontSize: "12px",
                  }}
                  formatter={(v: number, _n, item) => [`${v}% (n=${item.payload.sample_size})`, "Defect Rate"]}
                />
                <Bar dataKey="defect_rate_pct" isAnimationActive={false} fill="var(--color-fault)" radius={[3, 3, 0, 0]} />
                <ReferenceLine
                  y={data.plant_baseline_defect_rate_pct}
                  stroke="var(--color-ink)"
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
          <div className="px-4 py-3 border-b border-line bg-surface flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">Strongest link first</h2>
            <span className="text-xs font-data text-muted">
              {loading ? "Calculating..." : `${filteredFactors.length} factors`}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="qg-table-head">
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Factor</th>
                  <th className="py-2.5 px-3">Defective</th>
                  <th className="py-2.5 px-3">Rate</th>
                  <th className="py-2.5 px-3">Times the rest</th>
                  <th className="py-2.5 px-3">p-value</th>
                  <th className="py-2.5 px-3">Strength</th>
                </tr>
              </thead>
              <tbody>
                {filteredFactors.map((f) => {
                  const isSel = selected?.factor_id === f.factor_id && selected?.dimension === f.dimension;
                  return (
                    <tr
                      key={`${readable(f.dimension)}_${f.factor_id}`}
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
                      <td className="py-2.5 px-3 font-data text-2xs text-muted">{readable(f.dimension)}</td>
                      <td className="py-2.5 px-3 font-medium text-ink">{f.factor_label}</td>
                      <td className="py-2.5 px-3 font-data text-muted">
                        {f.defective_count}/{f.sample_size}
                      </td>
                      <td className={`py-2.5 px-3 font-data font-semibold ${f.strength_score >= LINKED ? "text-fault" : "text-ink"}`}>
                        {f.defect_rate_pct}%
                      </td>
                      <td className="py-2.5 px-3 font-data text-ink">{f.relative_risk}×</td>
                      <td className="py-2.5 px-3 font-data text-muted">{f.p_value}</td>
                      <td className="py-2.5 px-3">
                        <StatusBadge
                          value={f.strength_score >= 78 ? "critical" : f.strength_score >= 60 ? "high" : "low"}
                          label={f.statistical_strength}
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
            <div className="text-xs text-muted py-8 text-center">
              Select a row to see the evidence behind it.
            </div>
          ) : (
            <>
              <div className="border-b border-line pb-3">
                <div className="text-2xs font-data text-link">
                  {selected.dimension.replace(/_/g, " ")}
                </div>
                <h3 className="text-base font-semibold text-ink mt-0.5">{selected.factor_label}</h3>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-data bg-wash border border-signal px-2 py-0.5 rounded text-ink">
                    Rate: {selected.defect_rate_pct}% (likely {selected.confidence_interval_pct[0]}–{selected.confidence_interval_pct[1]}%)
                  </span>
                  <span className="font-data bg-surface border border-line px-2 py-0.5 rounded text-muted">
                    Rest of the plant: {selected.rest_of_plant_rate_pct}%
                  </span>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-ink mb-1">The numbers</div>
                <p className="text-xs text-muted leading-relaxed">{selected.evidence_summary}</p>
                <div className="text-2xs text-muted mt-1.5">
                  <span className="font-semibold text-ink">Most common defects:</span>{" "}
                  {selected.dominant_defect_modes}
                </div>
                <div className="text-2xs text-muted mt-1">
                  <span className="font-semibold text-ink">Batches:</span>{" "}
                  <span className="font-data text-link">{selected.linked_batches.join(", ")}</span>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-ink mb-1">
                  What else could explain it
                </div>
                <ul className="list-disc pl-4 space-y-1 text-xs text-muted">
                  {selected.alternative_explanations.map((alt, i) => (
                    <li key={i}>{alt}</li>
                  ))}
                </ul>
              </div>

              <div>
                <div className="text-xs font-semibold text-ink mb-1">How to check</div>
                <ul className="list-disc pl-4 space-y-1 text-xs text-muted">
                  {selected.suggested_verification_steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ul>
              </div>

              <div className="pt-2 border-t border-line flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={creatingInv}
                  onClick={() => void openInvestigationFromFactor(selected)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-signal hover:bg-signal-hover text-ink border border-signal-line rounded-md disabled:opacity-50 cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5 text-link" />
                  {creatingInv ? "Opening..." : "Open an investigation"}
                </button>
                <Link
                  href="/batches"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-ink hover:bg-steel-800 text-white rounded-md"
                >
                  See batches <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  href="/experiments"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-line text-ink rounded-md hover:bg-wash"
                >
                  <FlaskConical className="w-3.5 h-3.5" /> Plan a test
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
