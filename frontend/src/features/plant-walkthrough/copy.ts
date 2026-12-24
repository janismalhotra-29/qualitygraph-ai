import type { TraceAnchor } from "./scene/trace";

export interface MachineFact {
  label: string;
  ratePct: number;
}

/** Live figures shown inside the plant. Any of them may be missing while the server starts. */
export interface PlantFacts {
  inspected?: number;
  defective?: number;
  defectRatePct?: number;
  topDefect?: string;
  /** Worst machine first. */
  machines: MachineFact[];
  lot?: { label: string; ratePct: number; relativeRisk: number };
  supplier?: { label: string; ratePct: number };
}

export function stageCaption(index: number, facts: PlantFacts): string {
  switch (index) {
    case 1:
      return "Cameras check every part on the line. Green brackets passed, red ones are flagged.";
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

export interface PlantLabel {
  anchor: string;
  /** Which part of the walk shows it. */
  during: "floor" | "crack" | "trace";
  tone: "alert" | "ok";
  kind: string;
  value: string;
  detail?: string;
}

const defective = (pct: number) => `${pct}% defective`;

export function plantLabels(facts: PlantFacts, tagCount: number): PlantLabel[] {
  const trace = (anchor: TraceAnchor, kind: string, value: string, detail: string): PlantLabel => ({
    anchor,
    during: "trace",
    tone: "alert",
    kind,
    value,
    detail,
  });
  const labels: PlantLabel[] = facts.machines.slice(0, tagCount).map((machine, i) => {
    const alert = machine.ratePct > (facts.defectRatePct ?? Infinity);
    return {
      anchor: `tag-${i}`,
      during: "floor",
      tone: alert ? "alert" : "ok",
      kind: machine.label,
      value: defective(machine.ratePct),
      detail: alert ? "Above plant average" : "Within plant average",
    };
  });
  labels.push({ anchor: "crack", during: "crack", tone: "alert", kind: "Inspection camera", value: "Crack found" });

  if (facts.inspected !== undefined && facts.defective !== undefined) {
    labels.push(trace("defect", "Defects found", `${facts.defective} parts`, `of ${facts.inspected} inspected`));
  }
  const [worst] = facts.machines;
  if (worst) labels.push(trace("machine", "Machine", worst.label, defective(worst.ratePct)));
  if (facts.lot) labels.push(trace("lot", "Material lot", facts.lot.label, defective(facts.lot.ratePct)));
  if (facts.supplier) labels.push(trace("supplier", "Supplier", facts.supplier.label, defective(facts.supplier.ratePct)));
  return labels;
}
