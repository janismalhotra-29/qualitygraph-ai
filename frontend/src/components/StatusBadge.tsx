"use client";

import React from "react";

const STYLES: Record<string, string> = {
  // Muted Red (critical defect / quarantined)
  verified_defect: "bg-[#FBF0EF] text-[#9E3A33] border-[#E6BDB9]",
  quarantined: "bg-[#FBF0EF] text-[#9E3A33] border-[#E6BDB9]",
  critical: "bg-[#FBF0EF] text-[#9E3A33] border-[#E6BDB9]",
  high_risk: "bg-[#FBF0EF] text-[#9E3A33] border-[#E6BDB9]",

  // Warm Amber (warnings, pending, holds)
  potentially_affected: "bg-[#FDF5EA] text-[#9C5E14] border-[#ECCFA8]",
  awaiting_dispatch: "bg-[#FDF5EA] text-[#9C5E14] border-[#ECCFA8]",
  high: "bg-[#FDF5EA] text-[#9C5E14] border-[#ECCFA8]",
  pending: "bg-[#FDF5EA] text-[#9C5E14] border-[#ECCFA8]",
  proposed: "bg-[#FDF5EA] text-[#9C5E14] border-[#ECCFA8]",
  open: "bg-[#FDF5EA] text-[#9C5E14] border-[#ECCFA8]",
  inspection_hold: "bg-[#FDF5EA] text-[#9C5E14] border-[#ECCFA8]",

  // Peach Accent (active investigation / in progress)
  under_investigation: "bg-[#FFF4EF] text-[#9A4E36] border-[#E9A184]",
  needs_inspection: "bg-[#FFF4EF] text-[#9A4E36] border-[#E9A184]",
  in_qc: "bg-[#FFF4EF] text-[#9A4E36] border-[#E9A184]",
  in_progress: "bg-[#FFF4EF] text-[#9A4E36] border-[#E9A184]",
  investigating: "bg-[#FFF4EF] text-[#9A4E36] border-[#E9A184]",
  medium: "bg-[#FFF4EF] text-[#9A4E36] border-[#E9A184]",

  // Muted Green (operational / cleared / verified)
  cleared_after_inspection: "bg-[#EDF6F2] text-[#2E6F56] border-[#BBD9CC]",
  verified: "bg-[#EDF6F2] text-[#2E6F56] border-[#BBD9CC]",
  completed: "bg-[#EDF6F2] text-[#2E6F56] border-[#BBD9CC]",
  resolved: "bg-[#EDF6F2] text-[#2E6F56] border-[#BBD9CC]",
  operational: "bg-[#EDF6F2] text-[#2E6F56] border-[#BBD9CC]",

  // Muted Neutral (dispatched / standard baseline)
  dispatched: "bg-[#F2F1EE] text-[#5B666D] border-[#D8D3CE]",
  low: "bg-[#F2F1EE] text-[#5B666D] border-[#D8D3CE]",
};

export function StatusBadge({ value, label }: { value: string; label?: string }) {
  const key = value.toLowerCase().replace(/\s+/g, "_");
  const cls = STYLES[key] || "bg-[#F2F1EE] text-[#5B666D] border-[#D8D3CE]";
  const text = label || value.replace(/_/g, " ");
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-[11px] font-medium capitalize border rounded-full whitespace-nowrap ${cls}`}
    >
      {text}
    </span>
  );
}
