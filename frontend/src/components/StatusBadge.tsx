type Tone = "bad" | "warn" | "active" | "good" | "quiet";

const TONES: Record<Tone, string> = {
  bad: "border-fault-line bg-fault-wash text-fault",
  warn: "border-warn-line bg-warn-wash text-warn",
  active: "border-link/35 bg-wash text-link",
  good: "border-ok-line bg-ok-wash text-ok",
  quiet: "border-line bg-surface text-muted",
};

/** Stored statuses in the words people use, with a colour that matches their urgency. */
const STATUSES: Record<string, [label: string, tone: Tone]> = {
  // Where a batch is
  awaiting_dispatch: ["Ready to ship", "warn"],
  in_qc: ["In quality check", "active"],
  quarantined: ["On hold", "bad"],
  dispatched: ["Shipped", "quiet"],
  // What is known about a batch
  needs_inspection: ["Needs inspection", "active"],
  potentially_affected: ["Possibly affected", "warn"],
  under_investigation: ["Under investigation", "active"],
  verified_defect: ["Defective", "bad"],
  cleared_after_inspection: ["Cleared", "good"],
  // Work
  pending: ["To do", "warn"],
  in_progress: ["In progress", "active"],
  verified: ["Done and checked", "good"],
  proposed: ["Not run yet", "warn"],
  completed: ["Completed", "good"],
  open: ["Open", "warn"],
  investigating: ["Investigating", "active"],
  monitoring: ["Watching", "active"],
  resolved: ["Resolved", "good"],
  // Machines
  operational: ["Running", "good"],
  inspection_hold: ["Stopped for a check", "warn"],
  // Urgency
  critical: ["Critical", "bad"],
  high: ["High", "warn"],
  medium: ["Medium", "active"],
  low: ["Low", "quiet"],
};

const find = (value: string) => STATUSES[value.toLowerCase().replace(/\s+/g, "_")];

export function statusLabel(value: string): string {
  const text = value.replace(/_/g, " ");
  return find(value)?.[0] ?? text.charAt(0).toUpperCase() + text.slice(1);
}

export function StatusBadge({ value, label }: { value: string; label?: string }) {
  const tone = find(value)?.[1] ?? "quiet";
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded border px-2.5 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {label ?? statusLabel(value)}
    </span>
  );
}
