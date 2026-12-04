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
      <div className="bg-white border border-[#dde2e8] px-5 py-4 rounded-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-[#0e6ba8]" /> Production Data Import Centre
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Ingest scattered factory CSV/Excel registers with automated column mapping and relational integrity validation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`${API_BASE_URL}/api/import/sample/${datasetType}?fmt=csv`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-sm hover:bg-slate-50 text-slate-700"
          >
            <Download className="w-3.5 h-3.5" /> Sample CSV
          </a>
          <a
            href={`${API_BASE_URL}/api/import/sample/${datasetType}?fmt=xlsx`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-sm hover:bg-slate-50 text-slate-700"
          >
            <Download className="w-3.5 h-3.5" /> Sample Excel (.xlsx)
          </a>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-sm text-xs">
          {error}
        </div>
      )}
      {commitSuccess && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-4 py-3 rounded-sm text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{commitSuccess}</span>
        </div>
      )}

      {/* Upload & Dataset Type Selector */}
      <div className="bg-white border border-[#dde2e8] rounded-sm p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
        <div className="md:col-span-4">
          <label className="block text-xs font-semibold text-slate-800 mb-1.5">
            Target Production Register
          </label>
          <select
            value={datasetType}
            onChange={(e) => {
              setDatasetType(e.target.value);
              setPreview(null);
              setFile(null);
            }}
            className="w-full text-xs border border-[#cbd5e1] rounded-sm px-3 py-2 bg-white focus:outline-none focus:border-[#0e6ba8]"
          >
            {DATASET_TYPES.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-5">
          <label className="block text-xs font-semibold text-slate-800 mb-1.5">
            Upload CSV or Excel File (.csv, .xlsx)
          </label>
          <label className="flex items-center gap-2 border border-[#cbd5e1] bg-[#f8fafc] hover:bg-slate-100 rounded-sm px-3 py-2 cursor-pointer text-xs text-slate-700">
            <Upload className="w-4 h-4 text-[#0e6ba8] shrink-0" />
            <span className="truncate">{file ? file.name : "Choose production register file..."}</span>
            <input type="file" accept=".csv,.xlsx,.xls" onChange={handleFileSelect} className="hidden" />
          </label>
        </div>

        <div className="md:col-span-3">
          {["inspections", "batches", "maintenance"].includes(datasetType) && (
            <button
              type="button"
              onClick={() => void handleLoadSampleIntoPreview()}
              disabled={loading}
              className="w-full py-2 px-3 text-xs font-medium bg-[#161b22] hover:bg-slate-800 text-white rounded-sm"
            >
              {loading ? "Validating..." : "Test With Sample File"}
            </button>
          )}
        </div>
      </div>

      {/* Column Mapping & Validation Results */}
      {preview && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Mapping Matrix */}
          <div className="lg:col-span-6 bg-white border border-[#dde2e8] rounded-sm p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Column Mapping Review
              </h2>
              {file && (
                <button
                  type="button"
                  onClick={() => void runPreview(file, mapping)}
                  className="text-xs font-medium text-[#0e6ba8] hover:underline"
                >
                  Re-Validate Mapping
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-200 border border-[#dde2e8] rounded-sm">
              {preview.target_fields.map((tf) => {
                const isReq = preview.required_fields.includes(tf);
                return (
                  <div key={tf} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="font-mono-tech font-medium text-slate-800">{tf}</span>
                      {isReq && <span className="ml-1.5 text-[10px] text-red-700 font-semibold">REQUIRED</span>}
                    </div>
                    <select
                      value={mapping[tf] || ""}
                      onChange={(e) => setMapping({ ...mapping, [tf]: e.target.value })}
                      className="text-xs border border-[#cbd5e1] rounded-sm px-2 py-1 bg-white min-w-[170px]"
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

          {/* Validation Summary */}
          <div className="lg:col-span-6 bg-white border border-[#dde2e8] rounded-sm p-4 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Relational & Data Validation</h2>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="bg-[#f8fafc] border border-slate-200 p-2.5 rounded-sm">
                <div className="text-[11px] text-slate-500">Total Rows</div>
                <div className="text-lg font-mono-tech font-semibold text-slate-900">{preview.total_rows}</div>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 p-2.5 rounded-sm">
                <div className="text-[11px] text-emerald-700">Valid Rows</div>
                <div className="text-lg font-mono-tech font-semibold text-emerald-800">{preview.valid_rows}</div>
              </div>
              <div className="bg-amber-50 border border-amber-200 p-2.5 rounded-sm">
                <div className="text-[11px] text-amber-700">Flagged Rows</div>
                <div className="text-lg font-mono-tech font-semibold text-amber-800">{preview.error_rows}</div>
              </div>
            </div>

            {preview.issues.length === 0 ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-sm p-3 text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                All rows passed missing-value, duplicate, and foreign-key checks.
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto border border-[#dde2e8] rounded-sm divide-y divide-slate-200">
                {preview.issues.map((iss, idx) => (
                  <div key={idx} className="px-3 py-2 text-xs flex items-start gap-2">
                    <AlertTriangle
                      className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                        iss.severity === "error" ? "text-red-600" : "text-amber-600"
                      }`}
                    />
                    <div>
                      <span className="font-mono-tech font-semibold">Row {iss.row}</span> ({iss.field}):{" "}
                      <span className="text-slate-700">{iss.message}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleCommit()}
              disabled={committing || preview.valid_rows === 0}
              className="w-full py-2.5 px-4 bg-[#0b7a75] hover:bg-[#09635f] text-white text-xs font-semibold rounded-sm disabled:opacity-50"
            >
              {committing
                ? "Importing Validated Records..."
                : `Confirm & Import ${preview.valid_rows} Validated Record(s)`}
            </button>
          </div>

          {/* Data Preview Table */}
          <div className="lg:col-span-12 bg-white border border-[#dde2e8] rounded-sm overflow-x-auto">
            <div className="px-4 py-2.5 border-b border-[#dde2e8] text-xs font-semibold text-slate-800">
              Uploaded Row Preview (First {preview.preview_rows.length} rows)
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#f8fafc] border-b border-[#dde2e8] text-[11px] text-slate-600">
                  {preview.source_columns.map((col) => (
                    <th key={col} className="py-2 px-3 font-mono-tech font-semibold">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {preview.preview_rows.map((r, i) => (
                  <tr key={i} className="hover:bg-slate-50">
                    {preview.source_columns.map((col) => (
                      <td key={col} className="py-1.5 px-3 text-slate-700 whitespace-nowrap">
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
