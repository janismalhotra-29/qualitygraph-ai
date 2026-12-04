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

interface SampleItem {
  key: string;
  label: string;
  filename: string;
  suggested_category: string;
  image_url: string;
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
  is_defective: boolean;
  confidence: number | null;
  class_probabilities: Record<string, number>;
  prediction_source: string;
  model_version: string;
  model_disclaimer: string;
  highlighted_regions: Array<{ x: number; y: number; width: number; height: number; severity_score: number; label: string }>;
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

  const loadContext = useCallback(async () => {
    try {
      const [sampList, ctx] = await Promise.all([
        apiFetch<SampleItem[]>("/api/vision/samples"),
        apiFetch<{ batches: BatchItem[]; inspections: HistoryItem[] }>(
          `/api/factory/${encodeURIComponent(factoryId)}/context`
        ),
      ]);
      setSamples(sampList);
      setBatches(ctx.batches);
      setHistory(ctx.inspections);
      if (ctx.batches.length > 0 && (!batchId || !ctx.batches.some((b) => b.id === batchId))) {
        const flagged = ctx.batches.find((b) => b.batch_code === "BTH-2026-118") || ctx.batches[0];
        setBatchId(flagged.id);
      }
      if (sampList.length > 0 && !selectedFile && !selectedSample) {
        setSelectedSample(sampList[0].filename);
        setPreviewUrl(mediaUrl(sampList[0].image_url));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load studio context.");
    }
  }, [factoryId, batchId, selectedFile, selectedSample]);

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

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#dde2e8] px-5 py-4 rounded-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight flex items-center gap-2">
            <Camera className="w-5 h-5 text-[#0e6ba8]" /> Defect Detection Studio
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Run morphological & gradient surface CV classification on metal components and bind findings to batch lineage.
          </p>
        </div>
        <span className="text-[11px] font-mono-tech bg-slate-100 border border-slate-300 px-2.5 py-1 rounded-sm text-slate-700">
          Model: SurfaceRF-v1.0 (Scikit-learn + SciPy Vision)
        </span>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-sm text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Control & Upload Workspace */}
        <form
          onSubmit={runAnalysis}
          className="lg:col-span-5 bg-white border border-[#dde2e8] rounded-sm p-4 space-y-4"
        >
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1.5">
              1. Upload Component Image (PNG / JPG / WEBP, max 10 MB)
            </label>
            <label className="flex flex-col items-center justify-center border border-dashed border-[#94a3b8] bg-[#f8fafc] hover:bg-slate-100 rounded-sm p-4 cursor-pointer transition-colors">
              <Upload className="w-5 h-5 text-[#0e6ba8] mb-1.5" />
              <span className="text-xs font-medium text-slate-700">
                {selectedFile ? selectedFile.name : "Click to upload inspection photograph"}
              </span>
              <span className="text-[11px] text-slate-500 mt-0.5">
                Supports scratches, cracks, pitting, dents, oxidation & normal parts
              </span>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/bmp" onChange={handleFileChange} className="hidden" />
            </label>
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-800 mb-1.5">
              Or Select Built-in Metallic Component Sample
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {samples.map((s) => {
                const active = selectedSample === s.filename && !selectedFile;
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => handlePickSample(s)}
                    className={`text-left border rounded-sm p-1.5 transition-colors ${
                      active ? "border-[#0e6ba8] bg-sky-50" : "border-[#dde2e8] hover:border-slate-400 bg-white"
                    }`}
                  >
                    <img
                      src={mediaUrl(s.image_url)}
                      alt={s.label}
                      className="w-full h-14 object-cover rounded-sm border border-slate-200 mb-1"
                    />
                    <div className="text-[10px] font-medium text-slate-800 leading-tight line-clamp-2">
                      {s.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {previewUrl && (
            <div className="border border-[#dde2e8] rounded-sm p-2.5 bg-[#f8fafc]">
              <div className="text-[11px] font-medium text-slate-600 mb-1.5 flex items-center justify-between">
                <span>Selected Input Preview</span>
                <span className="font-mono-tech text-[10px] text-slate-500">
                  {selectedFile ? "Uploaded File" : selectedSample}
                </span>
              </div>
              <img
                src={previewUrl}
                alt="Inspection input preview"
                className="w-full max-h-44 object-contain bg-slate-900 rounded-sm"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Product / Serial Code *
              </label>
              <input
                type="text"
                required
                value={productCode}
                onChange={(e) => setProductCode(e.target.value)}
                className="w-full text-xs font-mono-tech border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#0e6ba8]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Product Category *
              </label>
              <select
                value={productCategory}
                onChange={(e) => setProductCategory(e.target.value)}
                className="w-full text-xs border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#0e6ba8]"
              >
                <option value="Valve Housing">Valve Housing</option>
                <option value="Hydraulic Flange">Hydraulic Flange</option>
                <option value="Mounting Bracket">Mounting Bracket</option>
                <option value="Drive Shaft">Drive Shaft</option>
                <option value="Gearbox Cover">Gearbox Cover</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Inspection Type
              </label>
              <select
                value={inspectionType}
                onChange={(e) => setInspectionType(e.target.value)}
                className="w-full text-xs border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#0e6ba8]"
              >
                <option value="Automated Optical + CV Inspection">Automated Optical + CV Inspection</option>
                <option value="Pre-Dispatch Final QC">Pre-Dispatch Final QC</option>
                <option value="In-Process First-Piece Check">In-Process First-Piece Check</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Production Batch
              </label>
              <select
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                className="w-full text-xs font-mono-tech border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white focus:outline-none focus:border-[#0e6ba8]"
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
            className="w-full py-2.5 px-4 bg-[#0e6ba8] hover:bg-[#0b5687] text-white text-xs font-semibold rounded-sm flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <ScanSearch className="w-4 h-4" />
            {analyzing ? "Running Morphological CV Pipeline..." : "Analyze Component Image"}
          </button>
        </form>

        {/* Right Result & Batch Lineage Panel */}
        <div className="lg:col-span-7 space-y-4">
          {!result ? (
            <div className="bg-white border border-[#dde2e8] rounded-sm p-8 text-center">
              <Eye className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <h2 className="text-sm font-semibold text-slate-800">
                Ready for Surface Defect Inspection
              </h2>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Upload a metallic component image or select a demo sample on the left and click
                &ldquo;Analyze Component Image&rdquo; to inspect predicted defect class, localized anomaly overlay,
                and reconstructed production batch lineage.
              </p>
            </div>
          ) : (
            <>
              <div className="bg-white border border-[#dde2e8] rounded-sm p-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <div className="text-[11px] font-mono-tech text-slate-500 uppercase">
                      Inspection ID: {result.inspection_id} • {result.product_code}
                    </div>
                    <div className="flex items-center gap-2.5 mt-1">
                      <h2 className="text-base font-semibold text-slate-900 capitalize">
                        Predicted: {result.predicted_defect_category.replace("_", " ")}
                      </h2>
                      <StatusBadge
                        value={result.is_defective ? "verified_defect" : "cleared_after_inspection"}
                        label={result.is_defective ? "Defective" : "Normal / Pass"}
                      />
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-500">Model Confidence</div>
                    <div className="text-xl font-semibold font-mono-tech text-[#0e6ba8]">
                      {result.confidence !== null ? `${(result.confidence * 100).toFixed(1)}%` : "N/A"}
                    </div>
                  </div>
                </div>

                {/* Honest Model Disclaimer */}
                <div className="bg-sky-50 border border-sky-200 rounded-sm px-3 py-2 text-[11px] text-sky-900 flex items-start gap-2">
                  <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#0e6ba8]" />
                  <div>
                    <span className="font-semibold">Model Provenance ({result.model_version}): </span>
                    {result.model_disclaimer}
                  </div>
                </div>

                {/* Image Comparison */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-800">
                      Surface Inspection Comparison ({result.highlighted_regions.length} localized region
                      {result.highlighted_regions.length === 1 ? "" : "s"})
                    </span>
                    <div className="inline-flex border border-slate-300 rounded-sm overflow-hidden text-[11px]">
                      {(["split", "overlay", "original"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setViewMode(m)}
                          className={`px-2.5 py-1 capitalize ${
                            viewMode === m ? "bg-[#161b22] text-white" : "bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className={`grid gap-3 ${viewMode === "split" ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
                    {(viewMode === "split" || viewMode === "original") && (
                      <div className="border border-slate-200 rounded-sm p-2 bg-slate-50">
                        <div className="text-[10px] font-mono-tech uppercase text-slate-500 mb-1">
                          Original Capture ({result.image_dimensions.width}×{result.image_dimensions.height})
                        </div>
                        <img
                          src={mediaUrl(result.original_image_url)}
                          alt="Original inspection"
                          className="w-full max-h-56 object-contain bg-slate-900 rounded-sm"
                        />
                      </div>
                    )}
                    {(viewMode === "split" || viewMode === "overlay") && (
                      <div className="border border-slate-200 rounded-sm p-2 bg-slate-50">
                        <div className="text-[10px] font-mono-tech uppercase text-slate-500 mb-1">
                          Localized Anomaly Overlay
                        </div>
                        <img
                          src={mediaUrl(result.overlay_image_url)}
                          alt="Anomaly overlay"
                          className="w-full max-h-56 object-contain bg-slate-900 rounded-sm"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Class Probabilities & Extracted Vision Signals */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-800 mb-2">
                      Class Probability Distribution
                    </div>
                    <div className="space-y-1.5">
                      {Object.entries(result.class_probabilities)
                        .sort((a, b) => b[1] - a[1])
                        .map(([cls, prob]) => (
                          <div key={cls} className="text-xs">
                            <div className="flex justify-between mb-0.5">
                              <span className="capitalize text-slate-700">{cls.replace("_", " ")}</span>
                              <span className="font-mono-tech text-slate-900">{(prob * 100).toFixed(1)}%</span>
                            </div>
                            <div className="h-1.5 bg-slate-200 rounded-sm overflow-hidden">
                              <div
                                className={`h-full ${
                                  cls === result.predicted_defect_category ? "bg-[#0e6ba8]" : "bg-slate-400"
                                }`}
                                style={{ width: `${Math.max(2, prob * 100)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-slate-800 mb-2">
                      Extracted CV Surface Signals
                    </div>
                    <div className="bg-[#f8fafc] border border-[#dde2e8] rounded-sm p-2.5 space-y-1.5 text-[11px]">
                      {Object.entries(result.feature_signals).map(([k, v]) => (
                        <div key={k} className="flex justify-between">
                          <span className="text-slate-600 capitalize">{k.replace(/_/g, " ")}</span>
                          <span className="font-mono-tech font-medium text-slate-900">{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Linked Batch Production Lineage */}
              {result.linked_batch_context && (
                <div className="bg-white border border-[#dde2e8] rounded-sm p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-[#0b7a75]" /> Reconstructed Batch Lineage
                    </h3>
                    <span className="font-mono-tech text-xs font-semibold text-[#0e6ba8]">
                      {result.linked_batch_context.batch_code}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="bg-[#f8fafc] border border-slate-200 p-2.5 rounded-sm">
                      <div className="text-[10px] text-slate-500 uppercase">Material Lot</div>
                      <div className="font-mono-tech font-semibold text-slate-900 mt-0.5">
                        {result.linked_batch_context.material_lot_code}
                      </div>
                    </div>
                    <div className="bg-[#f8fafc] border border-slate-200 p-2.5 rounded-sm">
                      <div className="text-[10px] text-slate-500 uppercase">Supplier</div>
                      <div className="font-medium text-slate-900 mt-0.5">
                        {result.linked_batch_context.supplier_name}
                      </div>
                    </div>
                    <div className="bg-[#f8fafc] border border-slate-200 p-2.5 rounded-sm">
                      <div className="text-[10px] text-slate-500 uppercase">Machine</div>
                      <div className="font-mono-tech font-semibold text-slate-900 mt-0.5">
                        {result.linked_batch_context.machine_code}
                      </div>
                    </div>
                    <div className="bg-[#f8fafc] border border-slate-200 p-2.5 rounded-sm">
                      <div className="text-[10px] text-slate-500 uppercase">Shift & Date</div>
                      <div className="font-medium text-slate-900 mt-0.5">
                        {result.linked_batch_context.shift} • {result.linked_batch_context.production_date}
                      </div>
                    </div>
                  </div>
                  {result.linked_batch_context.batch_total_inspections !== undefined && (
                    <div className="mt-3 bg-slate-50 border border-slate-200 rounded-sm p-2.5 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800">
                          Batch Inspection History ({result.linked_batch_context.batch_code}):
                        </span>
                        <span className="font-mono-tech text-slate-900">
                          {result.linked_batch_context.batch_defective_count}/
                          {result.linked_batch_context.batch_total_inspections} defective (
                          {result.linked_batch_context.batch_defect_rate_pct}%)
                        </span>
                      </div>
                      {result.linked_batch_context.latest_maintenance_note && (
                        <div className="text-[11px] text-slate-600">
                          <span className="font-semibold">Latest Machine Maintenance:</span>{" "}
                          {result.linked_batch_context.latest_maintenance_note}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="mt-3 pt-3 border-t border-slate-200 flex flex-wrap gap-2">
                    <Link
                      href="/root-cause"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#161b22] text-white rounded-sm hover:bg-slate-800"
                    >
                      Investigate Root Cause <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    <Link
                      href="/impact"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0b7a75] text-white rounded-sm hover:bg-[#09635f]"
                    >
                      Trace Affected Batches <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    <Link
                      href="/graph"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-sm hover:bg-slate-50"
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

      {/* Inspection History */}
      <section className="bg-white border border-[#dde2e8] rounded-sm">
        <div className="px-4 py-3 border-b border-[#dde2e8] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Studio & QC Inspection History</h2>
          <span className="text-xs text-slate-500">Showing latest {history.length} inspections</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#f8fafc] border-b border-[#dde2e8] text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-2 px-4 font-semibold">Capture</th>
                <th className="py-2 px-4 font-semibold">Product Code</th>
                <th className="py-2 px-4 font-semibold">Category</th>
                <th className="py-2 px-4 font-semibold">Defect Class</th>
                <th className="py-2 px-4 font-semibold">Confidence</th>
                <th className="py-2 px-4 font-semibold">Model / Source</th>
                <th className="py-2 px-4 font-semibold">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {history.slice(0, 10).map((h) => (
                <tr key={h.id} className="hover:bg-slate-50">
                  <td className="py-2 px-4">
                    {h.overlay_path || h.image_path ? (
                      <img
                        src={mediaUrl(h.overlay_path || h.image_path)}
                        alt={h.product_code}
                        className="w-10 h-8 object-cover border border-slate-300 rounded-sm"
                      />
                    ) : (
                      <div className="w-10 h-8 bg-slate-100 rounded-sm" />
                    )}
                  </td>
                  <td className="py-2 px-4 font-mono-tech font-medium text-slate-900">{h.product_code}</td>
                  <td className="py-2 px-4 text-slate-700">{h.product_category}</td>
                  <td className="py-2 px-4">
                    <StatusBadge
                      value={h.is_defective ? "verified_defect" : "cleared_after_inspection"}
                      label={h.defect_category}
                    />
                  </td>
                  <td className="py-2 px-4 font-mono-tech">
                    {h.confidence !== null ? `${(h.confidence * 100).toFixed(1)}%` : "—"}
                  </td>
                  <td className="py-2 px-4 text-slate-500 text-[11px]">{h.model_version}</td>
                  <td className="py-2 px-4 font-mono-tech text-slate-600">{h.inspection_date}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
