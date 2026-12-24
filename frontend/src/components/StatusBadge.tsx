"use client";

import React from "react";

const STYLES: Record<string, string> = {
  // Red (critical defect / quarantined)
  verified_defect: "bg-fault-wash text-fault border-fault-line",
  quarantined: "bg-fault-wash text-fault border-fault-line",
  critical: "bg-fault-wash text-fault border-fault-line",
  high_risk: "bg-fault-wash text-fault border-fault-line",

  // Amber (warnings, pending, holds)
  potentially_affected: "bg-warn-wash text-warn border-warn-line",
  awaiting_dispatch: "bg-warn-wash text-warn border-warn-line",
  high: "bg-warn-wash text-warn border-warn-line",
  pending: "bg-warn-wash text-warn border-warn-line",
  proposed: "bg-warn-wash text-warn border-warn-line",
  open: "bg-warn-wash text-warn border-warn-line",
  inspection_hold: "bg-warn-wash text-warn border-warn-line",

  // Blue (active investigation / in progress)
  under_investigation: "bg-wash text-link border-link/35",
  needs_inspection: "bg-wash text-link border-link/35",
  in_qc: "bg-wash text-link border-link/35",
  in_progress: "bg-wash text-link border-link/35",
  investigating: "bg-wash text-link border-link/35",
  medium: "bg-wash text-link border-link/35",

  // Green (operational / cleared / verified)
  cleared_after_inspection: "bg-ok-wash text-ok border-ok-line",
  verified: "bg-ok-wash text-ok border-ok-line",
  completed: "bg-ok-wash text-ok border-ok-line",
  resolved: "bg-ok-wash text-ok border-ok-line",
  operational: "bg-ok-wash text-ok border-ok-line",

  // Neutral (dispatched / standard baseline)
  dispatched: "bg-surface text-muted border-line",
  low: "bg-surface text-muted border-line",
};

export function StatusBadge({ value, label }: { value: string; label?: string }) {
  const key = value.toLowerCase().replace(/\s+/g, "_");
  const cls = STYLES[key] || "bg-surface text-muted border-line";
  const text = label || value.replace(/_/g, " ");
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 text-2xs font-medium capitalize border rounded whitespace-nowrap ${cls}`}
    >
      {text}
    </span>
  );
}
