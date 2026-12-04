"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Fingerprint, Info, Layers } from "lucide-react";
import { apiFetch, mediaUrl } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { StatusBadge } from "@/components/StatusBadge";

interface FingerprintItem {
  id: string;
  inspection_id: string;
  product_code: string;
  batch_id: string;
  defect_category: string;
  bboxes: Array<{ x: number; y: number; width: number; height: number; severity_score?: number }>;
  location_x_pct: number | null;
  location_y_pct: number | null;
  defect_area_pct: number;
  aspect_ratio: number;
  elongation: number;
  edge_sharpness: number;
  directional_anisotropy: number;
  chroma_spread: number;
  texture_descriptors: Record<string, number | boolean>;
  embedding_dim: number;
  model_version: string;
  inspection_timestamp: string;
  confidence: number | null;
  prediction_source: string;
  image_path: string | null;
  overlay_path: string | null;
  lineage: {
    batch_code: string;
    material_lot_code: string;
    supplier_name: string;
    machine_code: string;
    shift: string;
    production_date: string;
  } | null;
}

interface SimilarMatch {
  similarity_pct: number;
  same_defect_category: boolean;
  same_batch: boolean;
  same_material_lot: boolean;
  same_machine: boolean;
  area_delta_pct: number;
  aspect_ratio_delta: number;
  fingerprint: FingerprintItem;
}

interface SimilarResponse {
  target: FingerprintItem;
  similar_defects: SimilarMatch[];
  other_batches_matched: number;
  epistemic_notice: string;
}

export function DefectDnaTab() {
  const { factoryId, refreshTick } = useFactory();
  const [items, setItems] = useState<FingerprintItem[]>([]);
  const [selectedInspId, setSelectedInspId] = useState<string>("");
  const [simData, setSimData] = useState<SimilarResponse | null>(null);
  const [compareMatch, setCompareMatch] = useState<SimilarMatch | null>(null);
  const [showOverlay, setShowOverlay] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await apiFetch<FingerprintItem[]>(
        `/api/defect-dna?factory_id=${encodeURIComponent(factoryId)}`
      );
      setItems(list);
      if (list.length > 0) {
        const nextId =
          selectedInspId && list.some((i) => i.inspection_id === selectedInspId)
            ? selectedInspId
            : list[0].inspection_id;
        setSelectedInspId(nextId);
      } else {
        setSelectedInspId("");
        setSimData(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Defect DNA records.");
    } finally {
      setLoading(false);
    }
  }, [factoryId, selectedInspId]);

  useEffect(() => {
    setSelectedInspId("");
    setCompareMatch(null);
    setSimData(null);
  }, [factoryId]);

  useEffect(() => {
    void loadList();
  }, [loadList, refreshTick]);

  useEffect(() => {
    if (!selectedInspId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<SimilarResponse>(
          `/api/defect-dna/${encodeURIComponent(selectedInspId)}/similar?factory_id=${encodeURIComponent(factoryId)}`
        );
        if (!cancelled) {
          setSimData(res);
          setCompareMatch(res.similar_defects[0] || null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Similarity lookup failed.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [factoryId, selectedInspId]);

  if (loading && items.length === 0) {
    return <div className="bg-white border border-[#dde2e8] p-8 rounded-sm text-xs">Loading Defect DNA fingerprints...</div>;
  }

  return (
    <div className="space-y-4">
      <div className="bg-sky-50 border border-sky-200 rounded-sm px-4 py-2.5 text-xs text-sky-900 flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#0e6ba8]" />
        <div>
          <span className="font-semibold">Visual Similarity ≠ Root Cause: </span>
          {simData?.epistemic_notice ||
            "Defect DNA matches extracted morphological, gradient, and texture descriptors across inspections. Verify shared production causes independently in Root-Cause Lab."}
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-sm text-xs">
          {error}
        </div>
      )}

      {/* Selector Bar */}
      <div className="bg-white border border-[#dde2e8] rounded-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-1">
          <Fingerprint className="w-4 h-4 text-[#0e6ba8] shrink-0" />
          <label htmlFor="dna-select" className="text-xs font-semibold text-slate-800 shrink-0">
            Select Inspected Defect:
          </label>
          <select
            id="dna-select"
            value={selectedInspId}
            onChange={(e) => setSelectedInspId(e.target.value)}
            className="text-xs font-mono-tech border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white flex-1 max-w-xl"
          >
            {items.map((item) => (
              <option key={item.inspection_id} value={item.inspection_id}>
                {item.product_code} — {item.defect_category} ({item.lineage?.batch_code || item.batch_id} •{" "}
                {item.lineage?.material_lot_code || ""})
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => setShowOverlay((v) => !v)}
          className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-sm text-slate-800"
        >
          {showOverlay ? "Showing Localized Overlays" : "Showing Original Captures"}
        </button>
      </div>

      {simData && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Target Fingerprint + Side-by-Side Comparison */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-[#dde2e8] rounded-sm p-4 space-y-3">
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-2.5">
                <div>
                  <div className="text-[11px] font-mono-tech text-slate-500">
                    FINGERPRINT {simData.target.id} • {simData.target.model_version}
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 mt-0.5">
                    {simData.target.product_code} —{" "}
                    <span className="capitalize">{simData.target.defect_category.replace("_", " ")}</span>
                  </h3>
                </div>
                <StatusBadge
                  value="verified_defect"
                  label={`${simData.other_batches_matched} other batch(es) matched`}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="bg-[#f8fafc] border border-slate-200 p-2 rounded-sm">
                  <div className="text-[10px] text-slate-500 uppercase">Center Loc</div>
                  <div className="font-mono-tech font-semibold text-slate-900">
                    {simData.target.location_x_pct !== null
                      ? `${simData.target.location_x_pct}%, ${simData.target.location_y_pct}%`
                      : "Full Frame"}
                  </div>
                </div>
                <div className="bg-[#f8fafc] border border-slate-200 p-2 rounded-sm">
                  <div className="text-[10px] text-slate-500 uppercase">Relative Area</div>
                  <div className="font-mono-tech font-semibold text-slate-900">
                    {simData.target.defect_area_pct}%
                  </div>
                </div>
                <div className="bg-[#f8fafc] border border-slate-200 p-2 rounded-sm">
                  <div className="text-[10px] text-slate-500 uppercase">Aspect / Elong.</div>
                  <div className="font-mono-tech font-semibold text-slate-900">
                    {simData.target.aspect_ratio} / {simData.target.elongation}
                  </div>
                </div>
                <div className="bg-[#f8fafc] border border-slate-200 p-2 rounded-sm">
                  <div className="text-[10px] text-slate-500 uppercase">Edge / Anisotropy</div>
                  <div className="font-mono-tech font-semibold text-slate-900">
                    {simData.target.edge_sharpness} / {simData.target.directional_anisotropy}
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  <strong className="text-slate-800">Embedding:</strong> {simData.target.embedding_dim}-D descriptor vector
                </span>
                <span>
                  <strong className="text-slate-800">Timestamp:</strong>{" "}
                  <span className="font-mono-tech">{simData.target.inspection_timestamp}</span>
                </span>
                <span>
                  <strong className="text-slate-800">Lineage:</strong> {simData.target.lineage?.batch_code} •{" "}
                  {simData.target.lineage?.material_lot_code} • {simData.target.lineage?.machine_code}
                </span>
              </div>
            </div>

            {/* Side-by-Side Visual & Lineage Comparison */}
            <div className="bg-white border border-[#dde2e8] rounded-sm p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Side-by-Side Defect Comparison
                </h3>
                {compareMatch && (
                  <span className="font-mono-tech text-xs font-semibold text-[#0e6ba8]">
                    Visual Similarity: {compareMatch.similarity_pct}%
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Target */}
                <div className="border border-slate-200 rounded-sm p-2.5 bg-[#f8fafc] space-y-2">
                  <div className="text-[11px] font-mono-tech font-semibold text-slate-900">
                    TARGET: {simData.target.product_code}
                  </div>
                  {(simData.target.overlay_path || simData.target.image_path) && (
                    <img
                      src={mediaUrl(
                        showOverlay
                          ? simData.target.overlay_path || simData.target.image_path
                          : simData.target.image_path
                      )}
                      alt={simData.target.product_code}
                      className="w-full h-44 object-contain bg-slate-900 rounded-sm"
                    />
                  )}
                  <div className="text-[11px] text-slate-700 space-y-0.5">
                    <div>Batch: <span className="font-mono-tech">{simData.target.lineage?.batch_code}</span></div>
                    <div>Lot: <span className="font-mono-tech">{simData.target.lineage?.material_lot_code}</span></div>
                    <div>Machine: <span className="font-mono-tech">{simData.target.lineage?.machine_code}</span> ({simData.target.lineage?.shift})</div>
                  </div>
                </div>

                {/* Compared Match */}
                {compareMatch ? (
                  <div className="border border-[#0e6ba8]/40 rounded-sm p-2.5 bg-sky-50/40 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono-tech font-semibold text-slate-900">
                        MATCH: {compareMatch.fingerprint.product_code}
                      </span>
                      <span className="text-[10px] font-mono-tech px-1.5 py-0.5 bg-white border border-slate-300 rounded-sm">
                        {compareMatch.same_batch ? "Same Batch" : "Other Batch"}
                      </span>
                    </div>
                    {(compareMatch.fingerprint.overlay_path || compareMatch.fingerprint.image_path) && (
                      <img
                        src={mediaUrl(
                          showOverlay
                            ? compareMatch.fingerprint.overlay_path || compareMatch.fingerprint.image_path
                            : compareMatch.fingerprint.image_path
                        )}
                        alt={compareMatch.fingerprint.product_code}
                        className="w-full h-44 object-contain bg-slate-900 rounded-sm"
                      />
                    )}
                    <div className="text-[11px] text-slate-700 space-y-0.5">
                      <div>
                        Batch: <span className="font-mono-tech">{compareMatch.fingerprint.lineage?.batch_code}</span>{" "}
                        {compareMatch.same_material_lot && (
                          <span className="text-amber-800 font-semibold">(Shared Lot)</span>
                        )}
                      </div>
                      <div>Lot: <span className="font-mono-tech">{compareMatch.fingerprint.lineage?.material_lot_code}</span></div>
                      <div>
                        Machine: <span className="font-mono-tech">{compareMatch.fingerprint.lineage?.machine_code}</span>{" "}
                        ({compareMatch.fingerprint.lineage?.shift})
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-sm p-4 text-xs text-slate-500 flex items-center justify-center">
                    No similar captures available for comparison.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Similar Defects Ranked Table */}
          <div className="lg:col-span-5 bg-white border border-[#dde2e8] rounded-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-[#dde2e8] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#0e6ba8]" /> Visually Similar Inspections
              </h3>
              <span className="text-[11px] text-slate-500">Click row to compare</span>
            </div>
            <div className="divide-y divide-slate-200 max-h-[540px] overflow-y-auto">
              {simData.similar_defects.map((m) => {
                const active = compareMatch?.fingerprint.inspection_id === m.fingerprint.inspection_id;
                return (
                  <button
                    key={m.fingerprint.inspection_id}
                    type="button"
                    onClick={() => setCompareMatch(m)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                      active ? "bg-sky-50" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tech text-xs font-semibold text-slate-900">
                          {m.fingerprint.product_code}
                        </span>
                        <span className="text-[11px] capitalize text-slate-600">
                          {m.fingerprint.defect_category.replace("_", " ")}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {m.fingerprint.lineage?.batch_code} • {m.fingerprint.lineage?.material_lot_code} •{" "}
                        {m.fingerprint.lineage?.machine_code}
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {!m.same_batch && (
                          <span className="text-[10px] px-1.5 py-0.5 bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-sm">
                            Cross-Batch
                          </span>
                        )}
                        {m.same_material_lot && (
                          <span className="text-[10px] px-1.5 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-sm">
                            Shared Lot
                          </span>
                        )}
                        {m.same_machine && (
                          <span className="text-[10px] px-1.5 py-0.5 bg-sky-50 text-sky-800 border border-sky-200 rounded-sm">
                            Shared Machine
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-tech text-sm font-semibold text-[#0e6ba8]">
                        {m.similarity_pct}%
                      </div>
                      <div className="text-[10px] text-slate-500">visual match</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
