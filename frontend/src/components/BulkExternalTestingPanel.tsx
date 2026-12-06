"use client";

import React, { useState } from "react";
import { Download, Eye, FileArchive, Loader2, Play, Upload } from "lucide-react";
import { API_BASE_URL, mediaUrl } from "@/lib/api";
import { StatusBadge } from "@/components/StatusBadge";

interface BulkBox {
  x: number;
  y: number;
  width: number;
  height: number;
  severity_score: number;
  confidence?: number;
  label: string;
}

interface BulkResultItem {
  filename: string;
  relative_path: string;
  width: number;
  height: number;
  ground_truth: string | null;
  predicted_class: string;
  app_category: string;
  confidence: number;
  detection_count: number;
  bounding_boxes: BulkBox[];
  evaluation_status: "match" | "mismatch" | null;
  original_image_url: string | null;
  overlay_image_url: string | null;
}

interface BulkAnalyzeResponse {
  archive_name: string;
  model_version: string;
  contains_normal_class: boolean;
  total_entries_scanned: number;
  processed_count: number;
  skipped_count: number;
  skipped_files: Array<{ filename: string; reason: string }>;
  summary: {
    total_images: number;
    total_detections: number;
    images_with_detections: number;
    no_detection_count: number;
    class_distribution: Record<string, number>;
    ground_truth_available_count: number;
    accuracy_pct: number | null;
  };
  results: BulkResultItem[];
}

export function BulkExternalTestingPanel() {
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [validatedCount, setValidatedCount] = useState<number | null>(null);
  const [phaseLabel, setPhaseLabel] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bulkData, setBulkData] = useState<BulkAnalyzeResponse | null>(null);
  const [selectedItem, setSelectedItem] = useState<BulkResultItem | null>(null);

  const handleZipChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setError(null);
    setBulkData(null);
    setSelectedItem(null);
    setValidatedCount(null);
    if (!file) {
      setZipFile(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith(".zip")) {
      setError("Unsupported file format. Please select a .zip archive.");
      setZipFile(null);
      return;
    }
    setZipFile(file);
    setBusy(true);
    setPhaseLabel("Validating ZIP contents...");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${API_BASE_URL}/api/vision/bulk-validate`, {
        method: "POST",
        body: form,
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.detail || `ZIP validation failed (${res.status})`);
      }
      const data = await res.json();
      setValidatedCount(data.valid_image_count);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to validate ZIP archive.");
    } finally {
      setBusy(false);
      setPhaseLabel("");
    }
  };

  const runBulkInference = async () => {
    if (!zipFile) return;
    setBusy(true);
    setError(null);
    setPhaseLabel("Running sequential NEU-DET YOLOv8n ONNX inference...");
    try {
      const form = new FormData();
      form.append("file", zipFile);
      const res = await fetch(`${API_BASE_URL}/api/vision/bulk-analyze`, {
        method: "POST",
        body: form,
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.detail || `Bulk ONNX inference failed (${res.status})`);
      }
      const data = (await res.json()) as BulkAnalyzeResponse;
      setBulkData(data);
      setValidatedCount(data.processed_count);
      setSelectedItem(data.results[0] || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk inference failed.");
    } finally {
      setBusy(false);
      setPhaseLabel("");
    }
  };

  const downloadCsv = async () => {
    if (!bulkData || bulkData.results.length === 0) return;
    setExporting(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/vision/bulk-export-csv`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          archive_name: bulkData.archive_name,
          results: bulkData.results,
        }),
      });
      if (!res.ok) {
        throw new Error(`CSV export failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${bulkData.archive_name.replace(/\.zip$/i, "")}_report.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "CSV download failed.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <section aria-label="Bulk External Testing" className="qg-panel p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E8E3DF] pb-3.5">
        <div>
          <h2 className="text-sm font-semibold text-[#29343A] flex items-center gap-2">
            <FileArchive className="w-4 h-4 text-[#9E4F36]" /> Bulk External Testing (ZIP Batch ONNX)
          </h2>
          <p className="text-xs text-[#556068] mt-0.5">
            Upload a `.zip` archive of JPG/JPEG/PNG steel surface images for sequential `NEU-DET-YOLOv8n-ONNX` evaluation and CSV export.
          </p>
        </div>
        {bulkData && (
          <button
            type="button"
            disabled={exporting}
            onClick={() => void downloadCsv()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] cursor-pointer disabled:opacity-50 self-start"
          >
            <Download className="w-3.5 h-3.5 text-[#9E4F36]" />
            {exporting ? "Exporting CSV..." : "Download CSV Report"}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <label className="lg:col-span-6 flex items-center gap-3 border border-dashed border-[#E8E3DF] bg-[#FAF9F7] hover:bg-[#FFF4EF] hover:border-[#E9A184] rounded-md px-4 py-3 cursor-pointer transition-colors">
          <Upload className="w-4 h-4 text-[#9E4F36] shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-[#29343A] truncate">
              {zipFile ? zipFile.name : "Select ZIP archive of JPG / JPEG / PNG images"}
            </div>
            <div className="text-[11px] text-[#556068]">
              {validatedCount !== null
                ? `${validatedCount} valid image${validatedCount === 1 ? "" : "s"} ready`
                : "Max 50 MB ZIP · Path-traversal & corruption checked"}
            </div>
          </div>
          <input type="file" accept=".zip,application/zip" onChange={handleZipChange} className="hidden" />
        </label>

        <div className="lg:col-span-6 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={!zipFile || busy || validatedCount === null}
            onClick={() => void runBulkInference()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#29343A] hover:bg-[#38474F] text-white disabled:opacity-50 cursor-pointer transition-colors"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 text-[#FFE5D9]" />}
            {busy ? phaseLabel || "Processing..." : "Run Bulk ONNX Inference"}
          </button>

          {busy && (
            <div className="flex-1 min-w-[160px] space-y-1" role="status" aria-live="polite">
              <div className="text-[11px] text-[#556068]">{phaseLabel}</div>
              <div className="h-1.5 w-full bg-[#F1EEEB] rounded-full overflow-hidden">
                <div className="h-full w-2/3 bg-[#E9A184] animate-pulse rounded-full" />
              </div>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-[#ECCACA] bg-[#FBF0EF] text-[#9E3A33] px-3.5 py-2.5 text-xs">
          {error}
        </div>
      )}

      {bulkData && (
        <div className="space-y-4 pt-1">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="qg-surface p-3">
              <div className="text-[10px] font-mono-tech uppercase text-[#556068]">Processed Images</div>
              <div className="text-lg font-semibold font-mono-tech text-[#29343A] mt-0.5">
                {bulkData.summary.total_images}
              </div>
            </div>
            <div className="qg-surface p-3">
              <div className="text-[10px] font-mono-tech uppercase text-[#556068]">Total Detections</div>
              <div className="text-lg font-semibold font-mono-tech text-[#9E4F36] mt-0.5">
                {bulkData.summary.total_detections}
              </div>
            </div>
            <div className="qg-surface p-3">
              <div className="text-[10px] font-mono-tech uppercase text-[#556068]">No Detection</div>
              <div className="text-lg font-semibold font-mono-tech text-[#29343A] mt-0.5">
                {bulkData.summary.no_detection_count}
              </div>
            </div>
            <div className="qg-surface p-3">
              <div className="text-[10px] font-mono-tech uppercase text-[#556068]">
                {bulkData.summary.accuracy_pct !== null ? "Folder GT Accuracy" : "Skipped Entries"}
              </div>
              <div className="text-lg font-semibold font-mono-tech text-[#2E6F56] mt-0.5">
                {bulkData.summary.accuracy_pct !== null
                  ? `${bulkData.summary.accuracy_pct}%`
                  : bulkData.skipped_count}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 overflow-x-auto border border-[#E8E3DF] rounded-md">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="qg-table-head">
                    <th className="py-2 px-3">Image</th>
                    <th className="py-2 px-3">Predicted</th>
                    <th className="py-2 px-3">Conf</th>
                    <th className="py-2 px-3">Boxes</th>
                    <th className="py-2 px-3">GT / Eval</th>
                    <th className="py-2 px-3 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody>
                  {bulkData.results.map((item) => {
                    const active = selectedItem?.relative_path === item.relative_path;
                    return (
                      <tr
                        key={item.relative_path}
                        className={`qg-table-row ${active ? "bg-[#FFF4EF]" : ""}`}
                      >
                        <td className="py-2 px-3 font-mono-tech text-[#29343A] truncate max-w-[140px]">
                          {item.filename}
                        </td>
                        <td className="py-2 px-3 capitalize text-[#29343A]">
                          {item.predicted_class.replace(/_/g, " ")}
                        </td>
                        <td className="py-2 px-3 font-mono-tech text-[#29343A]">
                          {(item.confidence * 100).toFixed(1)}%
                        </td>
                        <td className="py-2 px-3 font-mono-tech text-[#556068]">{item.detection_count}</td>
                        <td className="py-2 px-3">
                          {item.ground_truth ? (
                            <StatusBadge
                              value={item.evaluation_status === "match" ? "cleared_after_inspection" : "high"}
                              label={`${item.ground_truth} (${item.evaluation_status})`}
                            />
                          ) : (
                            <span className="text-[#556068]">—</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedItem(item)}
                            className="inline-flex items-center gap-1 text-[#9E4F36] hover:underline font-medium cursor-pointer"
                          >
                            <Eye className="w-3 h-3" /> View
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="lg:col-span-5 qg-surface p-3.5 space-y-3">
              {selectedItem ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#29343A] truncate">
                      {selectedItem.filename}
                    </span>
                    <span className="text-[11px] font-mono-tech text-[#556068]">
                      {selectedItem.width}×{selectedItem.height}
                    </span>
                  </div>
                  {selectedItem.overlay_image_url && (
                    <img
                      src={mediaUrl(selectedItem.overlay_image_url)}
                      alt={`Defect detection overlay for ${selectedItem.filename}`}
                      className="w-full max-h-48 object-contain bg-[#29343A] rounded"
                    />
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {selectedItem.bounding_boxes.length > 0 ? (
                      selectedItem.bounding_boxes.map((b, i) => (
                        <span
                          key={`${b.label}-${i}`}
                          className="text-[10px] font-mono-tech px-2 py-0.5 rounded bg-white border border-[#E8E3DF] text-[#29343A]"
                        >
                          {b.label} {((b.confidence ?? b.severity_score) * 100).toFixed(0)}% ({b.x},{b.y})
                        </span>
                      ))
                    ) : (
                      <span className="text-[11px] text-[#556068]">
                        No defect boxes detected above 25% confidence (no normal class in NEU-DET).
                      </span>
                    )}
                  </div>
                </>
              ) : (
                <div className="text-xs text-[#556068] py-8 text-center">
                  Select any row to inspect its overlay and bounding boxes.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
