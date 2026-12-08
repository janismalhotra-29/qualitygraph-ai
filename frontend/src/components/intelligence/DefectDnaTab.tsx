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
    return <div role="status" aria-live="polite" className="qg-panel p-8 text-xs text-[#556068]">Loading Defect DNA fingerprints...</div>;
  }

  return (
    <div className="space-y-4">
      <div className="bg-[#FFF4EF] border border-[#E9A184]/60 rounded-lg px-4 py-2.5 text-xs text-[#29343A] flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#9E4F36]" />
        <div>
          <span className="font-semibold">Visual Similarity ≠ Root Cause: </span>
          {simData?.epistemic_notice ||
            "Defect DNA matches extracted morphological, gradient, and texture descriptors across inspections."}
        </div>
      </div>

      {error && (
        <div role="alert" className="qg-panel border-[#ECCACA] bg-[#FBF0EF] text-[#9E3A33] px-4 py-3 text-xs">
          {error}
        </div>
      )}

      <div className="qg-panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-1">
          <Fingerprint className="w-4 h-4 text-[#9E4F36] shrink-0" />
          <label htmlFor="dna-select" className="text-xs font-semibold text-[#29343A] shrink-0">
            Select Inspected Defect:
          </label>
          <select
            id="dna-select"
            value={selectedInspId}
            onChange={(e) => setSelectedInspId(e.target.value)}
            className="qg-input text-xs font-mono-tech px-2.5 py-1.5 flex-1 max-w-xl"
          >
            {items.map((item) => (
              <option key={item.inspection_id} value={item.inspection_id}>
                {item.product_code} — {item.defect_category} ({item.lineage?.batch_code || item.batch_id} ·{" "}
                {item.lineage?.material_lot_code || ""})
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          aria-pressed={showOverlay}
          onClick={() => setShowOverlay((v) => !v)}
          className="px-3 py-1.5 text-xs font-medium bg-white hover:bg-[#FFF4EF] border border-[#E8E3DF] rounded-md text-[#29343A] cursor-pointer"
        >
          {showOverlay ? "Showing Localized Overlays" : "Showing Original Captures"}
        </button>
      </div>

      {simData && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-4">
            <div className="qg-panel p-4 space-y-3">
              <div className="flex items-start justify-between gap-2 border-b border-[#E8E3DF] pb-2.5">
                <div>
                  <div className="text-[11px] font-mono-tech text-[#556068]">
                    {simData.target.model_version} · {simData.target.embedding_dim}-D descriptor
                  </div>
                  <h2 className="text-sm font-semibold text-[#29343A] mt-0.5">
                    {simData.target.product_code} —{" "}
                    <span className="capitalize">{simData.target.defect_category.replace("_", " ")}</span>
                  </h2>
                </div>
                <StatusBadge
                  value="verified_defect"
                  label={`${simData.other_batches_matched} other batch(es) matched`}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="qg-surface p-2">
                  <div className="text-[10px] text-[#556068] uppercase">Center Loc</div>
                  <div className="font-mono-tech font-semibold text-[#29343A]">
                    {simData.target.location_x_pct !== null
                      ? `${simData.target.location_x_pct}%, ${simData.target.location_y_pct}%`
                      : "Full Frame"}
                  </div>
                </div>
                <div className="qg-surface p-2">
                  <div className="text-[10px] text-[#556068] uppercase">Relative Area</div>
                  <div className="font-mono-tech font-semibold text-[#29343A]">
                    {simData.target.defect_area_pct}%
                  </div>
                </div>
                <div className="qg-surface p-2">
                  <div className="text-[10px] text-[#556068] uppercase">Aspect / Elong.</div>
                  <div className="font-mono-tech font-semibold text-[#29343A]">
                    {simData.target.aspect_ratio} / {simData.target.elongation}
                  </div>
                </div>
                <div className="qg-surface p-2">
                  <div className="text-[10px] text-[#556068] uppercase">Edge / Anisotropy</div>
                  <div className="font-mono-tech font-semibold text-[#29343A]">
                    {simData.target.edge_sharpness} / {simData.target.directional_anisotropy}
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-[#556068] flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  <strong className="text-[#29343A]">Timestamp:</strong>{" "}
                  <span className="font-mono-tech">{simData.target.inspection_timestamp}</span>
                </span>
                <span>
                  <strong className="text-[#29343A]">Lineage:</strong> {simData.target.lineage?.batch_code} ·{" "}
                  {simData.target.lineage?.material_lot_code} · {simData.target.lineage?.machine_code}
                </span>
              </div>
            </div>

            <div className="qg-panel p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#29343A]">Side-by-Side Defect Comparison</h2>
                {compareMatch && (
                  <span className="font-mono-tech text-xs font-semibold text-[#2E6F56]">
                    Visual Similarity: {compareMatch.similarity_pct}%
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="qg-surface p-2.5 space-y-2">
                  <div className="text-[11px] font-mono-tech font-semibold text-[#29343A]">
                    TARGET: {simData.target.product_code}
                  </div>
                  {(simData.target.overlay_path || simData.target.image_path) && (
                    <img
                      src={mediaUrl(
                        showOverlay
                          ? simData.target.overlay_path || simData.target.image_path
                          : simData.target.image_path
                      )}
                      alt={`Target inspection ${simData.target.product_code} (${simData.target.defect_category.replace("_", " ")})`}
                      className="w-full h-44 object-contain bg-[#29343A] rounded"
                    />
                  )}
                  <div className="text-[11px] text-[#4B5860] space-y-0.5">
                    <div>Batch: <span className="font-mono-tech text-[#29343A] font-medium">{simData.target.lineage?.batch_code}</span></div>
                    <div>Lot: <span className="font-mono-tech text-[#29343A]">{simData.target.lineage?.material_lot_code}</span></div>
                    <div>Machine: <span className="font-mono-tech text-[#29343A]">{simData.target.lineage?.machine_code}</span> ({simData.target.lineage?.shift})</div>
                  </div>
                </div>

                {compareMatch ? (
                  <div className="border border-[#E9A184] rounded-lg p-2.5 bg-[#FFF4EF]/65 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-mono-tech font-semibold text-[#29343A]">
                        MATCH: {compareMatch.fingerprint.product_code}
                      </span>
                      <span className="text-[10px] font-mono-tech px-1.5 py-0.5 bg-white border border-[#E8E3DF] rounded text-[#29343A]">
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
                        alt={`Similar inspection ${compareMatch.fingerprint.product_code} (${compareMatch.similarity_pct}% visual match)`}
                        className="w-full h-44 object-contain bg-[#29343A] rounded"
                      />
                    )}
                    <div className="text-[11px] text-[#4B5860] space-y-0.5">
                      <div>
                        Batch: <span className="font-mono-tech text-[#29343A] font-medium">{compareMatch.fingerprint.lineage?.batch_code}</span>{" "}
                        {compareMatch.same_material_lot && (
                          <span className="text-[#9E4F36] font-semibold">(Shared Lot)</span>
                        )}
                      </div>
                      <div>Lot: <span className="font-mono-tech text-[#29343A]">{compareMatch.fingerprint.lineage?.material_lot_code}</span></div>
                      <div>
                        Machine: <span className="font-mono-tech text-[#29343A]">{compareMatch.fingerprint.lineage?.machine_code}</span>{" "}
                        ({compareMatch.fingerprint.lineage?.shift})
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="qg-surface p-4 text-xs text-[#556068] flex items-center justify-center">
                    No similar captures available for comparison.
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 qg-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E8E3DF] bg-[#FAF9F7] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#29343A] flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#9E4F36]" /> Visually Similar Inspections
              </h2>
              <span className="text-[11px] font-mono-tech text-[#556068]">Click row to compare</span>
            </div>
            <div className="divide-y divide-[#EFECE8] max-h-[540px] overflow-y-auto">
              {simData.similar_defects.map((m) => {
                const active = compareMatch?.fingerprint.inspection_id === m.fingerprint.inspection_id;
                return (
                  <button
                    key={m.fingerprint.inspection_id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCompareMatch(m)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      active ? "bg-[#FFE5D9]/65 border-l-2 border-l-[#B9684D]" : "hover:bg-[#FFF4EF]/65"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tech text-xs font-semibold text-[#29343A]">
                          {m.fingerprint.product_code}
                        </span>
                        <span className="text-[11px] capitalize text-[#556068]">
                          {m.fingerprint.defect_category.replace("_", " ")}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#556068] mt-0.5 truncate">
                        {m.fingerprint.lineage?.batch_code} · {m.fingerprint.lineage?.material_lot_code} ·{" "}
                        {m.fingerprint.lineage?.machine_code}
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {!m.same_batch && (
                          <span className="text-[10px] px-1.5 py-0.5 bg-[#EEF3F6] text-[#426B82] border border-[#D4DFE6] rounded">
                            Cross-Batch
                          </span>
                        )}
                        {m.same_material_lot && (
                          <span className="text-[10px] px-1.5 py-0.5 bg-[#FFF4EF] text-[#9A4E36] border border-[#FFE5D9] rounded">
                            Shared Lot
                          </span>
                        )}
                        {m.same_machine && (
                          <span className="text-[10px] px-1.5 py-0.5 bg-[#EDF6F2] text-[#2E6F56] border border-[#C6E3D7] rounded">
                            Shared Machine
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-tech text-sm font-semibold text-[#2E6F56]">
                        {m.similarity_pct}%
                      </div>
                      <div className="text-[10px] text-[#556068]">visual match</div>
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
