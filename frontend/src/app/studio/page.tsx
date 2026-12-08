"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Eye,
  Info,
  ScanSearch,
  Upload,
} from "lucide-react";
import { API_BASE_URL, apiFetch, mediaUrl } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { StatusBadge } from "@/components/StatusBadge";
import { FeatureBreadcrumb } from "@/components/FeatureHub";
import { BulkExternalTestingPanel } from "@/components/BulkExternalTestingPanel";

interface SampleItem {
  key: string;
  label: string;
  filename: string;
  suggested_category: string;
  image_url: string;
  dataset?: "neu_det" | "synthetic_demo";
}

interface ModelStatus {
  active_detector: string;
  active_provenance: string;
  detector_modes?: string[];
  synthetic_fallback_model?: {
    model_version: string;
    classes: string[];
    cv_accuracy_synthetic: number;
  };
  neu_det_detector?: {
    ready: boolean;
    classes: string[];
    contains_normal_class?: boolean;
    note_on_normal_class?: string;
    provenance?: {
      model_version?: string;
      evaluation_val_split?: {
        precision?: number;
        recall?: number;
        mAP50?: number;
        mAP50_95?: number;
      };
    } | null;
  };
}

interface BatchItem {
  id: string;
  batch_code: string;
  product_category: string;
  product_name: string;
  material_lot_code: string;
  supplier_name: string;
  machine_code: string;
  shift: string;
  production_date: string;
}

interface HistoryItem {
  id: string;
  product_code: string;
  batch_id: string;
  product_category: string;
  inspection_type: string;
  inspection_date: string;
  is_defective: boolean;
  defect_category: string;
  confidence: number | null;
  prediction_source: string;
  model_version: string;
  image_path: string | null;
  overlay_path: string | null;
}

interface VisionResult {
  inspection_id: string;
  product_code: string;
  batch_id: string | null;
  batch_code: string | null;
  product_category: string;
  inspection_type: string;
  predicted_defect_category: string;
  dataset_label?: string | null;
  mapping_rule?: string;
  is_defective: boolean;
  confidence: number | null;
  class_probabilities: Record<string, number>;
  prediction_source: string;
  model_provenance?: string;
  model_version: string;
  contains_normal_class?: boolean;
  model_disclaimer: string;
  highlighted_regions: Array<{ x: number; y: number; width: number; height: number; severity_score: number; confidence?: number; label: string }>;
  original_image_url: string;
  overlay_image_url: string;
  image_dimensions: { width: number; height: number };
  feature_signals: Record<string, number>;
  linked_batch_context: {
    batch_id: string;
    batch_code: string;
    production_date: string;
    shift: string;
    quantity_produced?: number;
    dispatch_status?: string;
    investigation_status?: string;
    batch_total_inspections?: number;
    batch_defective_count?: number;
    batch_defect_rate_pct?: number;
    material_lot_code: string;
    supplier_name: string;
    machine_code: string;
    machine_name: string;
    latest_maintenance_note?: string | null;
  } | null;
}

export default function DefectDetectionStudioPage() {
  const { factoryId, refreshTick, triggerRefresh } = useFactory();
  const [samples, setSamples] = useState<SampleItem[]>([]);
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedSample, setSelectedSample] = useState<string>("");
  const [previewUrl, setPreviewUrl] = useState<string>("");

  const [productCode, setProductCode] = useState("PRD-2026-118-99");
  const [productCategory, setProductCategory] = useState("Valve Housing");
  const [inspectionType, setInspectionType] = useState("Automated Optical + CV Inspection");
  const [batchId, setBatchId] = useState("");

  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VisionResult | null>(null);
  const [viewMode, setViewMode] = useState<"split" | "overlay" | "original">("split");
  const [modelStatus, setModelStatus] = useState<ModelStatus | null>(null);
  const [detector, setDetector] = useState<"neu_det_onnx" | "synthetic_rf">("neu_det_onnx");

  const loadContext = useCallback(async () => {
    try {
      const [sampList, ctx, mStatus] = await Promise.all([
        apiFetch<SampleItem[]>("/api/vision/samples"),
        apiFetch<{ batches: BatchItem[]; inspections: HistoryItem[] }>(
          `/api/factory/${encodeURIComponent(factoryId)}/context`
        ),
        apiFetch<ModelStatus>("/api/vision/model-status"),
      ]);
      setSamples(sampList);
      setBatches(ctx.batches);
      setHistory(ctx.inspections);
      setModelStatus(mStatus);
      const onnxReady = Boolean(mStatus.neu_det_detector?.ready);
      if (!onnxReady) {
        setDetector("synthetic_rf");
      }
      if (ctx.batches.length > 0) {
        const flagged = ctx.batches.find((b) => b.batch_code === "BTH-2026-118") || ctx.batches[0];
        setBatchId((prev) => (prev && ctx.batches.some((b) => b.id === prev) ? prev : flagged.id));
      }
      if (sampList.length > 0) {
        const preferred = onnxReady
          ? sampList.find((s) => s.dataset === "neu_det") || sampList[0]
          : sampList.find((s) => s.dataset !== "neu_det") || sampList[0];
        setSelectedSample((prev) => {
          if (prev) return prev;
          setProductCategory(preferred.suggested_category);
          setPreviewUrl((curr) => curr || mediaUrl(preferred.image_url));
          return preferred.filename;
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load studio context.");
    }
  }, [factoryId]);

  useEffect(() => {
    return () => {
      if (previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    setResult(null);
    setBatchId("");
  }, [factoryId]);

  useEffect(() => {
    void loadContext();
  }, [loadContext, refreshTick]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setError(null);
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError("File exceeds 10 MB maximum limit.");
      return;
    }
    if (!["image/png", "image/jpeg", "image/webp", "image/bmp"].includes(file.type)) {
      setError("Unsupported file type. Upload a PNG, JPG, or WEBP image.");
      return;
    }
    setSelectedFile(file);
    setSelectedSample("");
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handlePickSample = (s: SampleItem) => {
    setError(null);
    setSelectedFile(null);
    setSelectedSample(s.filename);
    setProductCategory(s.suggested_category);
    setPreviewUrl(mediaUrl(s.image_url));
  };

  const runAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile && !selectedSample) {
      setError("Select a sample component image or upload a product photograph first.");
      return;
    }
    setAnalyzing(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("factory_id", factoryId);
      form.append("product_code", productCode);
      form.append("product_category", productCategory);
      form.append("inspection_type", inspectionType);
      form.append("detector", detector);
      if (batchId) form.append("batch_id", batchId);
      if (selectedFile) {
        form.append("file", selectedFile);
      } else if (selectedSample) {
        form.append("sample_filename", selectedSample);
      }
      const res = await fetch(`${API_BASE_URL}/api/vision/analyze`, {
        method: "POST",
        body: form,
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.detail || `Analysis failed (${res.status})`);
      }
      const data = (await res.json()) as VisionResult;
      setResult(data);
      triggerRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image analysis failed.");
    } finally {
      setAnalyzing(false);
    }
  };

  const recentRuns = history.slice(0, 4);

  return (
    <div className="space-y-5">
      <FeatureBreadcrumb
        sectionLabel="Inspection"
        sectionHref="/inspections"
        currentLabel="Defect Detection Studio"
      />
      <div className="qg-page-header flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#556068]">
            Optical Inspection · Laptop Safe Mode Inference
          </div>
          <h1 className="text-xl font-semibold text-[#29343A] tracking-tight flex items-center gap-2 mt-0.5">
            <Camera className="w-5 h-5 text-[#9E4F36]" /> Defect Detection Studio
          </h1>
          <p className="text-xs text-[#556068] mt-0.5">
            Run surface CV classification on machined component photos and bind findings to batch lineage.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/inspections"
            className="text-xs font-medium px-3 py-1.5 rounded-md bg-white border border-[#E8E3DF] hover:bg-[#FFF4EF] text-[#29343A]"
          >
            Inspection History
          </Link>
          <span className="text-[11px] font-mono-tech bg-[#EDF6F2] border border-[#C6E3D7] px-3 py-1 rounded text-[#2E6F56]">
            {detector === "neu_det_onnx" && modelStatus?.neu_det_detector?.ready
              ? `Active: ${modelStatus.neu_det_detector.provenance?.model_version || "NEU-DET-YOLOv8n-ONNX-v1.0"} · mAP50 ${((modelStatus.neu_det_detector.provenance?.evaluation_val_split?.mAP50 ?? 0) * 100).toFixed(1)}%`
              : `Fallback: ${modelStatus?.synthetic_fallback_model?.model_version || "SurfaceRF-v1.0-synthetic"}`}
          </span>
        </div>
      </div>

      {error && (
        <div role="alert" className="qg-panel border-[#ECCACA] bg-[#FBF0EF] text-[#9E3A33] px-4 py-3 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-[#9E3A33]" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form onSubmit={runAnalysis} className="lg:col-span-5 qg-panel p-4 space-y-4">
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-[#29343A]">
              Active Vision Detector
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="group" aria-label="Active Vision Detector">
              <button
                type="button"
                aria-pressed={detector === "neu_det_onnx"}
                disabled={!modelStatus?.neu_det_detector?.ready}
                onClick={() => {
                  setDetector("neu_det_onnx");
                  const neuSample = samples.find((s) => s.dataset === "neu_det");
                  if (neuSample && !selectedFile) {
                    handlePickSample(neuSample);
                  }
                }}
                className={`text-left px-3 py-2 rounded-md border text-xs transition-colors cursor-pointer disabled:opacity-50 ${
                  detector === "neu_det_onnx"
                    ? "bg-[#FFE5D9]/80 border-[#E9A184] text-[#29343A]"
                    : "bg-[#FAF9F7] border-[#E8E3DF] text-[#4B5860] hover:bg-[#FFF4EF]"
                }`}
              >
                <div className="font-semibold">NEU-DET YOLOv8n (ONNX)</div>
                <div className="text-[10px] text-[#556068]">6 steel defect classes · No normal class</div>
              </button>
              <button
                type="button"
                aria-pressed={detector === "synthetic_rf"}
                onClick={() => {
                  setDetector("synthetic_rf");
                  const synSample = samples.find((s) => s.dataset !== "neu_det");
                  if (synSample && !selectedFile) {
                    handlePickSample(synSample);
                  }
                }}
                className={`text-left px-3 py-2 rounded-md border text-xs transition-colors cursor-pointer ${
                  detector === "synthetic_rf"
                    ? "bg-[#FFE5D9]/80 border-[#E9A184] text-[#29343A]"
                    : "bg-[#FAF9F7] border-[#E8E3DF] text-[#4B5860] hover:bg-[#FFF4EF]"
                }`}
              >
                <div className="font-semibold">SurfaceRF Fallback (RF)</div>
                <div className="text-[10px] text-[#556068]">6 synthetic classes · Baseline</div>
              </button>
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-[#29343A] mb-1.5">
              1. Upload Component Image (PNG / JPG / WEBP, max 10 MB)
            </span>
            <label className="flex flex-col items-center justify-center border border-dashed border-[#E8E3DF] bg-[#FAF9F7] hover:bg-[#FFF4EF] hover:border-[#E9A184] rounded-md p-4 cursor-pointer transition-colors">
              <Upload className="w-5 h-5 text-[#9E4F36] mb-1.5" />
              <span className="text-xs font-medium text-[#29343A]">
                {selectedFile ? selectedFile.name : "Click to upload inspection photograph"}
              </span>
              <span className="text-[11px] text-[#556068] mt-0.5 text-center">
                {detector === "neu_det_onnx"
                  ? "NEU-DET classes: crazing, inclusion, patches, pitted_surface, rolled-in_scale, scratches"
                  : "Synthetic RF classes: normal, scratches, cracks, pitting, surface_defect, dents"}
              </span>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/bmp" onChange={handleFileChange} className="sr-only" />
            </label>
          </div>

          <div>
            <div className="text-xs font-semibold text-[#29343A] mb-1.5">
              Or Select Reference Component Sample
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {samples.map((s) => {
                const active = selectedSample === s.filename && !selectedFile;
                return (
                  <button
                    key={s.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handlePickSample(s)}
                    className={`text-left border rounded-md p-1.5 transition-colors cursor-pointer ${
                      active
                        ? "border-[#E9A184] bg-[#FFE5D9]/65"
                        : "border-[#E8E3DF] hover:border-[#E9A184] bg-[#FAF9F7]"
                    }`}
                  >
                    <img
                      src={mediaUrl(s.image_url)}
                      alt={s.label}
                      className="w-full h-14 object-cover rounded border border-[#E8E3DF] mb-1"
                    />
                    <div className="text-[10px] font-medium text-[#29343A] leading-tight line-clamp-2">
                      {s.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {previewUrl && (
            <div className="qg-surface p-2.5">
              <div className="text-[11px] font-medium text-[#556068] mb-1.5 flex items-center justify-between">
                <span>Selected Input Preview</span>
                <span className="font-mono-tech text-[10px] text-[#4B5860]">
                  {selectedFile ? "Uploaded File" : selectedSample}
                </span>
              </div>
              <img
                src={previewUrl}
                alt="Inspection input preview"
                className="w-full max-h-44 object-contain bg-[#29343A] rounded"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="studio-product-code" className="block text-[11px] font-semibold text-[#29343A] mb-1">
                Product / Serial Code *
              </label>
              <input
                id="studio-product-code"
                type="text"
                required
                value={productCode}
                onChange={(e) => setProductCode(e.target.value)}
                className="qg-input w-full text-xs font-mono-tech px-2.5 py-1.5"
              />
            </div>
            <div>
              <label htmlFor="studio-product-category" className="block text-[11px] font-semibold text-[#29343A] mb-1">
                Product Category *
              </label>
              <select
                id="studio-product-category"
                value={productCategory}
                onChange={(e) => setProductCategory(e.target.value)}
                className="qg-input w-full text-xs px-2.5 py-1.5"
              >
                <option value="Valve Housing">Valve Housing</option>
                <option value="Hydraulic Flange">Hydraulic Flange</option>
                <option value="Mounting Bracket">Mounting Bracket</option>
                <option value="Drive Shaft">Drive Shaft</option>
                <option value="Gearbox Cover">Gearbox Cover</option>
              </select>
            </div>
            <div>
              <label htmlFor="studio-inspection-type" className="block text-[11px] font-semibold text-[#29343A] mb-1">
                Inspection Type
              </label>
              <select
                id="studio-inspection-type"
                value={inspectionType}
                onChange={(e) => setInspectionType(e.target.value)}
                className="qg-input w-full text-xs px-2.5 py-1.5"
              >
                <option value="Automated Optical + CV Inspection">Automated Optical + CV Inspection</option>
                <option value="Pre-Dispatch Final QC">Pre-Dispatch Final QC</option>
                <option value="In-Process First-Piece Check">In-Process First-Piece Check</option>
              </select>
            </div>
            <div>
              <label htmlFor="studio-batch-id" className="block text-[11px] font-semibold text-[#29343A] mb-1">
                Production Batch
              </label>
              <select
                id="studio-batch-id"
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                className="qg-input w-full text-xs font-mono-tech px-2.5 py-1.5"
              >
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batch_code} ({b.material_lot_code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={analyzing}
            className="w-full py-2.5 px-4 bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] text-xs font-semibold rounded-md flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer transition-colors"
          >
            <ScanSearch className="w-4 h-4 text-[#9E4F36]" />
            {analyzing
              ? detector === "neu_det_onnx"
                ? "Running YOLOv8n ONNX Inference..."
                : "Running Morphological RF Pipeline..."
              : "Analyze Component Image"}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-4">
          {!result ? (
            <div className="qg-panel p-10 text-center">
              <Eye className="w-8 h-8 text-[#9E4F36] mx-auto mb-2" />
              <h2 className="text-sm font-semibold text-[#29343A]">
                Ready for Surface Defect Inspection
              </h2>
              <p className="text-xs text-[#556068] mt-1 max-w-md mx-auto">
                Upload a metallic component image or select a reference sample on the left and click
                &ldquo;Analyze Component Image&rdquo; to inspect predicted defect class, localized anomaly overlay,
                and linked production batch lineage.
              </p>
            </div>
          ) : (
            <>
              <div className="qg-panel p-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E8E3DF] pb-3">
                  <div>
                    <div className="text-[11px] font-mono-tech text-[#556068] uppercase">
                      Part: {result.product_code} · Batch {result.batch_code || "Unlinked"}
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 mt-1">
                      <h2 className="text-base font-semibold text-[#29343A] capitalize">
                        Predicted: {(result.dataset_label || result.predicted_defect_category).replace(/_/g, " ")}
                      </h2>
                      <StatusBadge
                        value={
                          result.is_defective
                            ? "verified_defect"
                            : result.model_provenance === "neu_det_real_onnx"
                              ? "pending"
                              : "cleared_after_inspection"
                        }
                        label={
                          result.is_defective
                            ? "Defective"
                            : result.model_provenance === "neu_det_real_onnx"
                              ? "No Defect Box Detected"
                              : "Normal / Pass"
                        }
                      />
                    </div>
                    {result.dataset_label && (
                      <div className="text-[11px] text-[#556068] mt-1">
                        App Mapping: <span className="font-mono-tech text-[#29343A]">{result.predicted_defect_category}</span>
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-[#556068]">Model Confidence</div>
                    <div className="text-xl font-semibold font-mono-tech text-[#2E6F56]">
                      {result.confidence !== null ? `${(result.confidence * 100).toFixed(1)}%` : "N/A"}
                    </div>
                  </div>
                </div>

                <div className="bg-[#FFF4EF] border border-[#E9A184]/60 rounded-md px-3 py-2 text-[11px] text-[#29343A] flex items-start gap-2">
                  <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#9E4F36]" />
                  <div>
                    <span className="font-semibold">Model Provenance ({result.model_version}): </span>
                    {result.model_disclaimer}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-[#29343A]">
                      Surface Inspection Comparison ({result.highlighted_regions.length} localized region
                      {result.highlighted_regions.length === 1 ? "" : "s"})
                    </span>
                    <div role="group" aria-label="Image comparison view mode" className="inline-flex border border-[#E8E3DF] rounded-md overflow-hidden text-[11px]">
                      {(["split", "overlay", "original"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          aria-pressed={viewMode === m}
                          onClick={() => setViewMode(m)}
                          className={`px-2.5 py-1 capitalize cursor-pointer ${
                            viewMode === m ? "bg-[#FFE5D9] text-[#29343A] font-semibold" : "bg-white text-[#4B5860] hover:bg-[#FFF4EF]"
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className={`grid gap-3 ${viewMode === "split" ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
                    {(viewMode === "split" || viewMode === "original") && (
                      <div className="qg-surface p-2">
                        <div className="text-[10px] font-mono-tech uppercase text-[#556068] mb-1">
                          Original Capture ({result.image_dimensions.width}×{result.image_dimensions.height})
                        </div>
                        <img
                          src={mediaUrl(result.original_image_url)}
                          alt="Original inspection"
                          className="w-full max-h-56 object-contain bg-[#29343A] rounded"
                        />
                      </div>
                    )}
                    {(viewMode === "split" || viewMode === "overlay") && (
                      <div className="qg-surface p-2">
                        <div className="text-[10px] font-mono-tech uppercase text-[#556068] mb-1">
                          Localized Anomaly Overlay
                        </div>
                        <img
                          src={mediaUrl(result.overlay_image_url)}
                          alt="Anomaly overlay"
                          className="w-full max-h-56 object-contain bg-[#29343A] rounded"
                        />
                      </div>
                    )}
                  </div>
                  {result.highlighted_regions.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {result.highlighted_regions.map((box, idx) => (
                        <span
                          key={`${box.label}-${idx}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#FAF9F7] border border-[#E8E3DF] text-[11px] text-[#29343A]"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#9E4F36]" />
                          <span className="font-semibold">{box.label}</span>
                          <span className="font-mono-tech text-[#556068]">
                            {((box.confidence ?? box.severity_score) * 100).toFixed(1)}% · ({box.x},{box.y}) {box.width}×{box.height}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div>
                    <div className="text-xs font-semibold text-[#29343A] mb-2">
                      {result.model_provenance === "neu_det_real_onnx"
                        ? "NEU-DET Class Confidences (6 Steel Classes)"
                        : "Class Probability Distribution"}
                    </div>
                    <div className="space-y-1.5">
                      {Object.entries(result.class_probabilities)
                        .sort((a, b) => b[1] - a[1])
                        .map(([cls, prob]) => (
                          <div key={cls} className="text-xs">
                            <div className="flex justify-between mb-0.5">
                              <span className="capitalize text-[#4B5860]">{cls.replace("_", " ")}</span>
                              <span className="font-mono-tech text-[#29343A]">{(prob * 100).toFixed(1)}%</span>
                            </div>
                            <div className="h-1.5 bg-[#F1EEEB] rounded-sm overflow-hidden">
                              <div
                                className={`h-full ${
                                  cls === (result.dataset_label || result.predicted_defect_category)
                                    ? "bg-[#C26B4E]"
                                    : "bg-[#556068]"
                                }`}
                                style={{ width: `${Math.max(2, prob * 100)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-[#29343A] mb-2">
                      Extracted CV Surface Signals
                    </div>
                    <div className="qg-surface p-2.5 space-y-1.5 text-[11px]">
                      {Object.entries(result.feature_signals).map(([k, v]) => (
                        <div key={k} className="flex justify-between">
                          <span className="text-[#556068] capitalize">{k.replace(/_/g, " ")}</span>
                          <span className="font-mono-tech font-medium text-[#29343A]">{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {result.linked_batch_context && (
                <div className="qg-panel p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold text-[#29343A] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-[#2E6F56]" /> Reconstructed Batch Lineage
                    </h3>
                    <span className="font-mono-tech text-xs font-semibold text-[#9E4F36]">
                      {result.linked_batch_context.batch_code}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="qg-surface p-2.5">
                      <div className="text-[10px] font-mono-tech text-[#556068] uppercase">Material Lot</div>
                      <div className="font-mono-tech font-semibold text-[#29343A] mt-0.5">
                        {result.linked_batch_context.material_lot_code}
                      </div>
                    </div>
                    <div className="qg-surface p-2.5">
                      <div className="text-[10px] font-mono-tech text-[#556068] uppercase">Supplier</div>
                      <div className="font-medium text-[#29343A] mt-0.5">
                        {result.linked_batch_context.supplier_name}
                      </div>
                    </div>
                    <div className="qg-surface p-2.5">
                      <div className="text-[10px] font-mono-tech text-[#556068] uppercase">Machine</div>
                      <div className="font-mono-tech font-semibold text-[#29343A] mt-0.5">
                        {result.linked_batch_context.machine_code}
                      </div>
                    </div>
                    <div className="qg-surface p-2.5">
                      <div className="text-[10px] font-mono-tech text-[#556068] uppercase">Shift &amp; Date</div>
                      <div className="font-medium text-[#29343A] mt-0.5">
                        {result.linked_batch_context.shift} · {result.linked_batch_context.production_date}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 pt-3 border-t border-[#E8E3DF] flex flex-wrap gap-2">
                    <Link
                      href="/root-cause"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] rounded-md"
                    >
                      Investigate Root Cause <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    <Link
                      href="/batches"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#29343A] hover:bg-[#38474F] text-white rounded-md"
                    >
                      View Batches <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    <Link
                      href="/graph"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E8E3DF] text-[#29343A] rounded-md hover:bg-[#FFF4EF]"
                    >
                      Open Production Graph
                    </Link>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <BulkExternalTestingPanel />

      {/* Compact Recent Studio Runs Preview (Max 4 rows, link to full Inspection History) */}
      <section className="qg-panel overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E8E3DF] bg-[#FAF9F7] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#29343A]">Recent Studio Captures</h2>
            <span className="text-[11px] text-[#556068]">
              Latest {recentRuns.length} runs of {history.length} total inspection records
            </span>
          </div>
          <Link
            href="/inspections"
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white hover:bg-[#FFF4EF] text-[#9E4F36] border border-[#E8E3DF] rounded-md"
          >
            Open Full Inspection History <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <div className="overflow-x-auto">
          {recentRuns.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#556068]">
              No inspection history logged yet for this facility.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="qg-table-head">
                  <th className="py-2.5 px-4">Capture</th>
                  <th className="py-2.5 px-4">Product Code</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Defect Class</th>
                  <th className="py-2.5 px-4">Confidence</th>
                  <th className="py-2.5 px-4">Model</th>
                  <th className="py-2.5 px-4">Date</th>
                </tr>
              </thead>
              <tbody>
                {recentRuns.map((h) => (
                  <tr key={h.id} className="qg-table-row">
                    <td className="py-2.5 px-4">
                      {h.overlay_path || h.image_path ? (
                        <img
                          src={mediaUrl(h.overlay_path || h.image_path)}
                          alt={`Recent inspection thumbnail for ${h.product_code} (${h.defect_category})`}
                          className="w-10 h-8 object-cover border border-[#E8E3DF] rounded"
                        />
                      ) : (
                        <div className="w-10 h-8 bg-[#F3F1ED] rounded" />
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono-tech font-medium text-[#29343A]">{h.product_code}</td>
                    <td className="py-2.5 px-4 text-[#4B5860]">{h.product_category}</td>
                    <td className="py-2.5 px-4">
                      <StatusBadge
                        value={h.is_defective ? "verified_defect" : "cleared_after_inspection"}
                        label={h.defect_category}
                      />
                    </td>
                    <td className="py-2.5 px-4 font-mono-tech text-[#29343A]">
                      {h.confidence !== null ? `${(h.confidence * 100).toFixed(1)}%` : "—"}
                    </td>
                    <td className="py-2.5 px-4 text-[#556068] text-[11px]">{h.model_version}</td>
                    <td className="py-2.5 px-4 font-mono-tech text-[#556068]">{h.inspection_date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
