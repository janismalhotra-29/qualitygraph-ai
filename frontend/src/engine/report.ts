import { toCsv } from "./csv";
import { findAffectedBatches } from "./impact";
import { indexPlant, rankInvestigations } from "./plantIndex";
import { buildOverview } from "./overview";
import { analyzeRootCause } from "./rootCause";
import type { Plant } from "./types";

const MAX_FACTORS = 6;
const MAX_PHOTOS = 6;

/** Everything needed to brief a manager or a supplier about one investigation. */
export function buildReport(plant: Plant, investigationId?: string) {
  const ranked = rankInvestigations(plant);
  const investigation = ranked.find((i) => i.id === investigationId) ?? ranked.at(0);
  const { suspected_factor_type: type, suspected_factor_id: suspect } = investigation ?? {};
  const focusOn = (kind: string) => (type === kind && suspect ? suspect : undefined);
  const impact = findAffectedBatches(plant, {
    lotId: focusOn("material_lot"),
    machineId: focusOn("machine"),
    supplierId: focusOn("supplier"),
  });
  const analysis = analyzeRootCause(plant);
  const { batches } = indexPlant(plant);

  const seen = new Set<string>();
  const photos = [...plant.inspections]
    .filter((i) => i.is_defective && i.image_path)
    .sort((a, b) => b.inspection_date.localeCompare(a.inspection_date))
    .filter((i) => {
      const isNew = !seen.has(i.defect_category);
      seen.add(i.defect_category);
      return isNew;
    })
    .slice(0, MAX_PHOTOS)
    .map((i) => ({
      inspection_id: i.id,
      product_code: i.product_code,
      batch_code: batches.get(i.batch_id)?.batch_code ?? "Unknown",
      defect_category: i.defect_category,
      confidence: i.confidence,
      prediction_source: i.prediction_source,
      inspection_date: i.inspection_date,
      image_path: i.image_path,
      overlay_path: i.overlay_path,
    }));

  return {
    factory: plant.factory,
    investigation: investigation ?? {
      id: "",
      title: "Plant quality report",
      status: "open",
      priority: "medium",
      summary: "No investigation has been opened yet. This report covers all records of the plant.",
      suspected_factor_type: null,
      suspected_factor_id: null,
    },
    metrics_summary: {
      total_inspected: analysis.total_inspections_analyzed,
      total_defects: analysis.total_defects,
      baseline_defect_rate_pct: analysis.plant_baseline_defect_rate_pct,
      potentially_affected_units: impact.inventory_summary.total_affected_units,
      estimated_exposure: impact.inventory_summary.estimated_exposure,
    },
    defect_distribution: buildOverview(plant).defect_distribution,
    defect_images: photos,
    suspected_factors: analysis.ranked_factors.slice(0, MAX_FACTORS),
    affected_batches: impact.affected_batches,
    experiments: [...plant.experiments].reverse(),
    corrective_actions: plant.actions,
  };
}

export type Report = ReturnType<typeof buildReport>;

export function reportToCsv(report: Report): string {
  const { factory, investigation, metrics_summary: metrics } = report;
  return toCsv([
    ["Quality investigation report"],
    ["Plant", factory.name],
    ["Data", factory.is_demo ? "Demo data" : "Plant records"],
    ["Investigation", investigation.title],
    ["Status", investigation.status],
    ["Priority", investigation.priority],
    ["Parts inspected", metrics.total_inspected],
    ["Defective", metrics.total_defects],
    ["Defect rate %", metrics.baseline_defect_rate_pct],
    ["Parts to check", metrics.potentially_affected_units],
    ["Value of parts to check (INR)", metrics.estimated_exposure],
    [],
    ["What bad parts share (a link, not proof of cause)"],
    ["Type", "Factor", "Defective", "Inspected", "Defect rate %", "Times the rest", "p-value", "Strength"],
    ...report.suspected_factors.map((f) => [
      f.dimension,
      f.factor_label,
      f.defective_count,
      f.sample_size,
      f.defect_rate_pct,
      f.relative_risk,
      f.p_value,
      f.statistical_strength,
    ]),
    [],
    ["Batches to check"],
    ["Batch", "Product", "Made on", "Material lot", "Machine", "Units", "Where it is", "Status", "Priority", "Why"],
    ...report.affected_batches.map((b) => [
      b.batch_code,
      b.product_name,
      b.production_date,
      b.material_lot_code,
      b.machine_code,
      b.quantity_produced,
      b.dispatch_status,
      b.investigation_status_label,
      b.recommended_priority,
      b.inclusion_reasons.join("; "),
    ]),
    [],
    ["Actions"],
    ["Action", "Type", "Owner", "Due", "Status", "Notes"],
    ...report.corrective_actions.map((a) => [a.title, a.action_type, a.owner, a.due_date, a.status, a.notes]),
  ]);
}
