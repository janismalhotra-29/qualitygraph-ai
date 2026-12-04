"use client";

import React from "react";

const STYLES: Record<string, string> = {
  // Batch investigation statuses
  verified_defect: "bg-red-50 text-red-800 border-red-200",
  under_investigation: "bg-sky-50 text-sky-800 border-sky-200",
  potentially_affected: "bg-amber-50 text-amber-800 border-amber-200",
  needs_inspection: "bg-indigo-50 text-indigo-800 border-indigo-200",
  cleared_after_inspection: "bg-emerald-50 text-emerald-800 border-emerald-200",
  // Dispatch statuses
  quarantined: "bg-red-50 text-red-800 border-red-200",
  awaiting_dispatch: "bg-amber-50 text-amber-800 border-amber-200",
  dispatched: "bg-slate-100 text-slate-700 border-slate-300",
  in_qc: "bg-sky-50 text-sky-800 border-sky-200",
  // Priorities & severities
  critical: "bg-red-50 text-red-800 border-red-200",
  high: "bg-amber-50 text-amber-800 border-amber-200",
  medium: "bg-sky-50 text-sky-800 border-sky-200",
  low: "bg-slate-100 text-slate-700 border-slate-200",
  // Actions & Experiments
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  proposed: "bg-amber-50 text-amber-800 border-amber-200",
  in_progress: "bg-sky-50 text-sky-800 border-sky-200",
  verified: "bg-emerald-50 text-emerald-800 border-emerald-200",
  completed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  resolved: "bg-emerald-50 text-emerald-800 border-emerald-200",
  investigating: "bg-sky-50 text-sky-800 border-sky-200",
  open: "bg-amber-50 text-amber-800 border-amber-200",
};

export function StatusBadge({ value, label }: { value: string; label?: string }) {
  const key = value.toLowerCase();
  const cls = STYLES[key] || "bg-slate-100 text-slate-700 border-slate-200";
  const text = label || value.replace(/_/g, " ");
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium uppercase tracking-wider border rounded-sm ${cls}`}
    >
      {text}
    </span>
  );
}
