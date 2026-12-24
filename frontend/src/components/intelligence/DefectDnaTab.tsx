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
    return <div role="status" aria-live="polite" className="qg-panel p-8 text-xs text-muted">Loading Defect DNA fingerprints...</div>;
  }

  return (
    <div className="space-y-4">
      <div className="bg-wash border border-link/30 rounded-lg px-4 py-2.5 text-xs text-ink flex items-start gap-2">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-link" />
        <div>
          <span className="font-semibold">Visual Similarity ≠ Root Cause: </span>
          {simData?.epistemic_notice ||
            "Defect DNA matches extracted morphological, gradient, and texture descriptors across inspections."}
        </div>
      </div>

      {error && (
        <div role="alert" className="qg-panel border-fault-line bg-fault-wash text-fault px-4 py-3 text-xs">
          {error}
        </div>
      )}

      <div className="qg-panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-1">
          <Fingerprint className="w-4 h-4 text-link shrink-0" />
          <label htmlFor="dna-select" className="text-xs font-semibold text-ink shrink-0">
            Select Inspected Defect:
          </label>
          <select
            id="dna-select"
            value={selectedInspId}
            onChange={(e) => setSelectedInspId(e.target.value)}
            className="qg-input text-xs font-data px-2.5 py-1.5 flex-1 max-w-xl"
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
          className="px-3 py-1.5 text-xs font-medium bg-white hover:bg-wash border border-line rounded-md text-ink cursor-pointer"
        >
          {showOverlay ? "Showing Localized Overlays" : "Showing Original Captures"}
        </button>
      </div>

      {simData && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-4">
            <div className="qg-panel p-4 space-y-3">
              <div className="flex items-start justify-between gap-2 border-b border-line pb-2.5">
                <div>
                  <div className="text-2xs font-data text-muted">
                    {simData.target.model_version} · {simData.target.embedding_dim}-D descriptor
                  </div>
                  <h2 className="text-sm font-semibold text-ink mt-0.5">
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
                  <div className="text-2xs text-muted">Center Loc</div>
                  <div className="font-data font-semibold text-ink">
                    {simData.target.location_x_pct !== null
                      ? `${simData.target.location_x_pct}%, ${simData.target.location_y_pct}%`
                      : "Full Frame"}
                  </div>
                </div>
                <div className="qg-surface p-2">
                  <div className="text-2xs text-muted">Relative Area</div>
                  <div className="font-data font-semibold text-ink">
                    {simData.target.defect_area_pct}%
                  </div>
                </div>
                <div className="qg-surface p-2">
                  <div className="text-2xs text-muted">Aspect / Elong.</div>
                  <div className="font-data font-semibold text-ink">
                    {simData.target.aspect_ratio} / {simData.target.elongation}
                  </div>
                </div>
                <div className="qg-surface p-2">
                  <div className="text-2xs text-muted">Edge / Anisotropy</div>
                  <div className="font-data font-semibold text-ink">
                    {simData.target.edge_sharpness} / {simData.target.directional_anisotropy}
                  </div>
                </div>
              </div>

              <div className="text-2xs text-muted flex flex-wrap gap-x-4 gap-y-1">
                <span>
                  <strong className="text-ink">Timestamp:</strong>{" "}
                  <span className="font-data">{simData.target.inspection_timestamp}</span>
                </span>
                <span>
                  <strong className="text-ink">Lineage:</strong> {simData.target.lineage?.batch_code} ·{" "}
                  {simData.target.lineage?.material_lot_code} · {simData.target.lineage?.machine_code}
                </span>
              </div>
            </div>

            <div className="qg-panel p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">Side-by-Side Defect Comparison</h2>
                {compareMatch && (
                  <span className="font-data text-xs font-semibold text-ok">
                    Visual Similarity: {compareMatch.similarity_pct}%
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="qg-surface p-2.5 space-y-2">
                  <div className="text-2xs font-data font-semibold text-ink">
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
                      className="w-full h-44 object-contain bg-ink rounded"
                    />
                  )}
                  <div className="text-2xs text-muted space-y-0.5">
                    <div>Batch: <span className="font-data text-ink font-medium">{simData.target.lineage?.batch_code}</span></div>
                    <div>Lot: <span className="font-data text-ink">{simData.target.lineage?.material_lot_code}</span></div>
                    <div>Machine: <span className="font-data text-ink">{simData.target.lineage?.machine_code}</span> ({simData.target.lineage?.shift})</div>
                  </div>
                </div>

                {compareMatch ? (
                  <div className="border border-signal-line rounded-lg p-2.5 bg-wash/65 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-2xs font-data font-semibold text-ink">
                        MATCH: {compareMatch.fingerprint.product_code}
                      </span>
                      <span className="text-2xs font-data px-1.5 py-0.5 bg-white border border-line rounded text-ink">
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
                        className="w-full h-44 object-contain bg-ink rounded"
                      />
                    )}
                    <div className="text-2xs text-muted space-y-0.5">
                      <div>
                        Batch: <span className="font-data text-ink font-medium">{compareMatch.fingerprint.lineage?.batch_code}</span>{" "}
                        {compareMatch.same_material_lot && (
                          <span className="text-link font-semibold">(Shared Lot)</span>
                        )}
                      </div>
                      <div>Lot: <span className="font-data text-ink">{compareMatch.fingerprint.lineage?.material_lot_code}</span></div>
                      <div>
                        Machine: <span className="font-data text-ink">{compareMatch.fingerprint.lineage?.machine_code}</span>{" "}
                        ({compareMatch.fingerprint.lineage?.shift})
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="qg-surface p-4 text-xs text-muted flex items-center justify-center">
                    No similar captures available for comparison.
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 qg-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-line bg-surface flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-link" /> Visually Similar Inspections
              </h2>
              <span className="text-2xs font-data text-muted">Click row to compare</span>
            </div>
            <div className="divide-y divide-line max-h-[540px] overflow-y-auto">
              {simData.similar_defects.map((m) => {
                const active = compareMatch?.fingerprint.inspection_id === m.fingerprint.inspection_id;
                return (
                  <button
                    key={m.fingerprint.inspection_id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCompareMatch(m)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      active ? "bg-signal/65 border-l-2 border-l-link" : "hover:bg-wash/65"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-data text-xs font-semibold text-ink">
                          {m.fingerprint.product_code}
                        </span>
                        <span className="text-2xs capitalize text-muted">
                          {m.fingerprint.defect_category.replace("_", " ")}
                        </span>
                      </div>
                      <div className="text-2xs text-muted mt-0.5 truncate">
                        {m.fingerprint.lineage?.batch_code} · {m.fingerprint.lineage?.material_lot_code} ·{" "}
                        {m.fingerprint.lineage?.machine_code}
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {!m.same_batch && (
                          <span className="text-2xs px-1.5 py-0.5 bg-wash text-link border border-line rounded">
                            Cross-Batch
                          </span>
                        )}
                        {m.same_material_lot && (
                          <span className="text-2xs px-1.5 py-0.5 bg-wash text-link border border-signal rounded">
                            Shared Lot
                          </span>
                        )}
                        {m.same_machine && (
                          <span className="text-2xs px-1.5 py-0.5 bg-ok-wash text-ok border border-ok-line rounded">
                            Shared Machine
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-data text-sm font-semibold text-ok">
                        {m.similarity_pct}%
                      </div>
                      <div className="text-2xs text-muted">visual match</div>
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
