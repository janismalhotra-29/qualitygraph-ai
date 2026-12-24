"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from "lucide-react";
import { API_BASE_URL, apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { FeatureBreadcrumb } from "@/components/FeatureHub";

interface PreviewResponse {
  dataset_type: string;
  total_rows: number;
  valid_rows: number;
  error_rows: number;
  source_columns: string[];
  target_fields: string[];
  required_fields: string[];
  suggested_mapping: Record<string, string>;
  issues: Array<{ row: number; severity: string; field: string; message: string }>;
  preview_rows: Array<Record<string, unknown>>;
  all_rows: Array<Record<string, unknown>>;
}

const DATASET_TYPES = [
  { value: "inspections", label: "Product Inspection Records" },
  { value: "batches", label: "Production Batch Logs" },
  { value: "material_lots", label: "Raw-Material Batch / Lot Records" },
  { value: "suppliers", label: "Supplier Master Records" },
  { value: "maintenance", label: "Machine Maintenance Records" },
];

export default function ProductionDataImportPage() {
  const { factoryId, triggerRefresh } = useFactory();
  const [datasetType, setDatasetType] = useState("inspections");
  const [file, setFile] = useState<File | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commitSuccess, setCommitSuccess] = useState<string | null>(null);

  React.useEffect(() => {
    setPreview(null);
    setCommitSuccess(null);
    setError(null);
  }, [factoryId]);

  const runPreview = async (targetFile: File, customMap?: Record<string, string>) => {
    setLoading(true);
    setError(null);
    setCommitSuccess(null);
    try {
      const form = new FormData();
      form.append("factory_id", factoryId);
      form.append("dataset_type", datasetType);
      form.append("file", targetFile);
      if (customMap) {
        form.append("custom_mapping_json", JSON.stringify(customMap));
      }
      const res = await fetch(`${API_BASE_URL}/api/import/preview`, {
        method: "POST",
        body: form,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Preview failed (${res.status})`);
      }
      const data = (await res.json()) as PreviewResponse;
      setPreview(data);
      setMapping(data.suggested_mapping);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to parse file.");
    } finally {
      setLoading(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    void runPreview(f);
  };

  const handleLoadSampleIntoPreview = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/import/sample/${datasetType}?fmt=csv`);
      if (!res.ok) throw new Error("Sample download failed.");
      const blob = await res.blob();
      const sampleFile = new File([blob], `sample_${datasetType}.csv`, { type: "text/csv" });
      setFile(sampleFile);
      await runPreview(sampleFile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load sample CSV.");
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    setCommitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ inserted: number; skipped: number; dataset_type: string }>(
        "/api/import/commit",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            factory_id: factoryId,
            dataset_type: preview.dataset_type,
            column_mapping: mapping,
            rows: preview.all_rows,
          }),
        }
      );
      setCommitSuccess(
        `Imported ${res.inserted} record(s) into ${res.dataset_type} (${res.skipped} invalid or duplicate row(s) skipped).`
      );
      triggerRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import commit failed.");
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <FeatureBreadcrumb
        sectionLabel="Inspection"
        sectionHref="/inspections"
        currentLabel="Production Data Import"
      />
      <div className="qg-page-header flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-ink flex items-center gap-2 mt-0.5">
            <FileSpreadsheet className="w-5 h-5 text-link" /> Production Data Import Centre
          </h1>
          <p className="text-xs text-muted mt-0.5">
            Ingest factory CSV/Excel registers with automated column mapping and relational integrity validation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`${API_BASE_URL}/api/import/sample/${datasetType}?fmt=csv`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-line rounded-md hover:bg-wash text-ink"
          >
            <Download className="w-3.5 h-3.5" /> Sample CSV
          </a>
          <a
            href={`${API_BASE_URL}/api/import/sample/${datasetType}?fmt=xlsx`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-line rounded-md hover:bg-wash text-ink"
          >
            <Download className="w-3.5 h-3.5" /> Sample Excel (.xlsx)
          </a>
        </div>
      </div>

      {error && (
        <div role="alert" className="qg-panel border-fault-line bg-fault-wash text-fault px-4 py-3 text-xs">
          {error}
        </div>
      )}
      {commitSuccess && (
        <div role="status" aria-live="polite" className="qg-panel border-ok-line bg-ok-wash text-ok px-4 py-3 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-ok" />
          <span>{commitSuccess}</span>
        </div>
      )}

      {/* Upload & Dataset Type Selector */}
      <div className="qg-panel p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
        <div className="md:col-span-4">
          <label htmlFor="import-dataset-type" className="block text-xs font-semibold text-ink mb-1.5">
            Target Production Register
          </label>
          <select
            id="import-dataset-type"
            value={datasetType}
            onChange={(e) => {
              setDatasetType(e.target.value);
              setPreview(null);
              setFile(null);
            }}
            className="qg-input w-full text-xs px-3 py-2"
          >
            {DATASET_TYPES.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-5">
          <span className="block text-xs font-semibold text-ink mb-1.5">
            Upload CSV or Excel File (.csv, .xlsx)
          </span>
          <label className="flex items-center gap-2 border border-line bg-surface hover:bg-wash hover:border-signal-line rounded-md px-3 py-2 cursor-pointer text-xs text-ink transition-colors">
            <Upload className="w-4 h-4 text-link shrink-0" />
            <span className="truncate">{file ? file.name : "Choose production register file..."}</span>
            <input type="file" accept=".csv,.xlsx,.xls" onChange={handleFileSelect} className="sr-only" />
          </label>
        </div>

        <div className="md:col-span-3">
          {["inspections", "batches", "maintenance"].includes(datasetType) && (
            <button
              type="button"
              onClick={() => void handleLoadSampleIntoPreview()}
              disabled={loading}
              className="w-full py-2 px-3 text-xs font-medium bg-ink hover:bg-steel-800 text-white rounded-md cursor-pointer"
            >
              {loading ? "Validating..." : "Test With Sample File"}
            </button>
          )}
        </div>
      </div>

      {/* Column Mapping & Validation Results */}
      {preview && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 qg-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink">Column Mapping Review</h2>
              {file && (
                <button
                  type="button"
                  onClick={() => void runPreview(file, mapping)}
                  className="text-xs font-data text-link hover:underline cursor-pointer"
                >
                  Re-Validate Mapping
                </button>
              )}
            </div>
            <div className="divide-y divide-line border border-line rounded-lg">
              {preview.target_fields.map((tf) => {
                const isReq = preview.required_fields.includes(tf);
                return (
                  <div key={tf} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="font-data font-medium text-ink">{tf}</span>
                      {isReq && <span className="ml-1.5 text-2xs text-warn font-semibold">REQUIRED</span>}
                    </div>
                    <select
                      aria-label={`Map source column for ${tf}`}
                      value={mapping[tf] || ""}
                      onChange={(e) => setMapping({ ...mapping, [tf]: e.target.value })}
                      className="qg-input text-xs px-2 py-1 min-w-[170px]"
                    >
                      <option value="">-- Unmapped --</option>
                      {preview.source_columns.map((sc) => (
                        <option key={sc} value={sc}>
                          {sc}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-6 qg-panel p-4 space-y-3">
            <h2 className="text-sm font-semibold text-ink">Relational &amp; Data Validation</h2>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="qg-surface p-2.5">
                <div className="text-2xs text-muted">Total Rows</div>
                <div className="text-lg font-data font-semibold text-ink">{preview.total_rows}</div>
              </div>
              <div className="bg-ok-wash border border-ok-line p-2.5 rounded-md">
                <div className="text-2xs text-ok">Valid Rows</div>
                <div className="text-lg font-data font-semibold text-ok">{preview.valid_rows}</div>
              </div>
              <div className="bg-wash border border-signal p-2.5 rounded-md">
                <div className="text-2xs text-link">Flagged Rows</div>
                <div className="text-lg font-data font-semibold text-link">{preview.error_rows}</div>
              </div>
            </div>

            {preview.issues.length === 0 ? (
              <div className="bg-ok-wash border border-ok-line rounded-md p-3 text-xs text-ok flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-ok" />
                All rows passed missing-value, duplicate, and foreign-key checks.
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto border border-line rounded-md divide-y divide-line">
                {preview.issues.map((iss, idx) => (
                  <div key={idx} className="px-3 py-2 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-warn" />
                    <div>
                      <span className="font-data font-semibold text-ink">Row {iss.row}</span>{" "}
                      <span className="text-muted">({iss.field}):</span>{" "}
                      <span className="text-muted">{iss.message}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleCommit()}
              disabled={committing || preview.valid_rows === 0}
              className="w-full py-2.5 px-4 bg-signal hover:bg-signal-hover text-ink border border-signal-line text-xs font-semibold rounded-md disabled:opacity-50 cursor-pointer"
            >
              {committing
                ? "Importing Validated Records..."
                : `Confirm & Import ${preview.valid_rows} Validated Record(s)`}
            </button>
          </div>

          <div className="lg:col-span-12 qg-panel overflow-x-auto">
            <div className="px-4 py-2.5 border-b border-line bg-surface text-xs font-semibold text-ink">
              Uploaded Row Preview (First {preview.preview_rows.slice(0, 5).length} rows)
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="qg-table-head">
                  {preview.source_columns.map((col) => (
                    <th key={col} className="py-2 px-3 font-data font-semibold">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.preview_rows.slice(0, 5).map((r, i) => (
                  <tr key={i} className="qg-table-row">
                    {preview.source_columns.map((col) => (
                      <td key={col} className="py-1.5 px-3 text-muted whitespace-nowrap">
                        {String(r[col] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
