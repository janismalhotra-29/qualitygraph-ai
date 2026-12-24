import type { TraceAnchor } from "./scene/trace";

/** Live figures shown inside the plant. Any of them may be missing while the server starts. */
export interface PlantFacts {
  inspected?: number;
  defective?: number;
  topDefect?: string;
  machine?: { label: string; ratePct: number };
  lot?: { label: string; ratePct: number; relativeRisk: number };
  supplier?: { label: string; ratePct: number };
}

export function stageCaption(index: number, facts: PlantFacts): string {
  switch (index) {
    case 1:
      return "Every part leaves its cell with a lot, a machine and a shift attached.";
    case 2:
      return facts.inspected && facts.topDefect
        ? `${facts.defective} of ${facts.inspected} inspected parts were defective. The most common fault is ${facts.topDefect}.`
        : "The camera scans each housing and marks the flaw it finds.";
    case 3:
      return facts.lot
        ? `Parts from ${facts.lot.label} fail ${facts.lot.relativeRisk.toFixed(1)} times as often as the rest. That is where to look first, not proof of cause.`
        : "The flaw is followed back to the machine, material lot and supplier behind it.";
    default:
      return "";
  }
}

export interface TraceLabel {
  anchor: TraceAnchor;
  kind: string;
  value: string;
  detail: string;
}

export function traceLabels(facts: PlantFacts): TraceLabel[] {
  const labels: TraceLabel[] = [];
  const rate = (pct: number) => `${pct}% defective`;
  if (facts.inspected !== undefined && facts.defective !== undefined) {
    labels.push({
      anchor: "defect",
      kind: "Defects found",
      value: `${facts.defective} parts`,
      detail: `of ${facts.inspected} inspected`,
    });
  }
  if (facts.machine) labels.push({ anchor: "machine", kind: "Machine", value: facts.machine.label, detail: rate(facts.machine.ratePct) });
  if (facts.lot) labels.push({ anchor: "lot", kind: "Material lot", value: facts.lot.label, detail: rate(facts.lot.ratePct) });
  if (facts.supplier) labels.push({ anchor: "supplier", kind: "Supplier", value: facts.supplier.label, detail: rate(facts.supplier.ratePct) });
  return labels;
}
