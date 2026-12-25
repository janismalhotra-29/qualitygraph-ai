import { groupBy, indexPlant, rankInvestigations, tally } from "./plantIndex";
import { percent, round, sum } from "./stats";
import type { BatchStatus, Inspection, Plant } from "./types";

const FLAGGED: ReadonlySet<BatchStatus> = new Set([
  "under_investigation",
  "needs_inspection",
  "potentially_affected",
  "verified_defect",
]);

export function buildOverview(plant: Plant) {
  const index = indexPlant(plant);
  const { factory, inspections, batches, machines } = plant;
  const all = tally(inspections);
  const flagged = batches.filter((b) => FLAGGED.has(b.investigation_status));

  /** Defect rate per value of `keyOf`, worst first. Inspections without that link are left out. */
  const breakdown = <T extends object>(keyOf: (i: Inspection) => string | undefined, describe: (key: string) => T) =>
    [...groupBy(inspections, keyOf)]
      .flatMap(([key, group]) => {
        if (key === undefined) return [];
        const { total, defective } = tally(group);
        return [{ ...describe(key), total, defective, defect_rate_pct: percent(defective, total) }];
      })
      .sort((a, b) => b.defect_rate_pct - a.defect_rate_pct);

  const originOf = (i: Inspection) => {
    const batch = index.batches.get(i.batch_id);
    return batch ? index.originOf(batch) : {};
  };

  const defects = inspections.filter((i) => i.is_defective);
  const latest = [...inspections]
    .sort((a, b) => b.inspection_date.localeCompare(a.inspection_date) || Number(b.is_defective) - Number(a.is_defective))
    .slice(0, 12);

  return {
    factory,
    is_demo_data: factory.is_demo,
    kpis: {
      total_inspected: all.total,
      defective_products: all.defective,
      defect_rate_pct: percent(all.defective, all.total),
      batches_under_investigation: flagged.length,
      potentially_affected_inventory: sum(flagged, (b) => b.quantity_produced),
      potentially_affected_value: round(sum(flagged, (b) => b.quantity_produced * b.unit_cost), 2),
      estimated_scrap_rework_cost: round(
        sum(batches, (b) => {
          const { total, defective } = tally(index.inspectionsOf(b));
          return total ? b.quantity_produced * (defective / total) * b.unit_cost : 0;
        }),
        2
      ),
      high_priority_alerts: plant.investigations.filter(
        (i) => (i.priority === "critical" || i.priority === "high") && i.status !== "resolved"
      ).length,
    },
    factory_health: {
      machines_total: machines.length,
      machines_operational: machines.filter((m) => m.status.toLowerCase() === "operational").length,
      batches_total: batches.length,
      batches_cleared: batches.filter((b) => b.investigation_status === "cleared_after_inspection").length,
      batches_flagged: flagged.length,
      batches_dispatched: batches.filter((b) => b.dispatch_status === "dispatched").length,
      latest_inspection_date: latest[0]?.inspection_date ?? "",
    },
    defect_distribution: [...groupBy(defects, (i) => i.defect_category || "unknown")]
      .map(([category, group]) => ({ category, count: group.length, pct: percent(group.length, defects.length) }))
      .sort((a, b) => b.count - a.count),
    defect_trend: [...groupBy(inspections, (i) => i.inspection_date)]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, group]) => {
        const { total, defective } = tally(group);
        return { date, total_inspected: total, defective, defect_rate_pct: percent(defective, total) };
      }),
    defects_by_machine: breakdown(
      (i) => originOf(i).machine?.id,
      (id) => ({
        machine_id: id,
        machine_code: index.machines.get(id)?.machine_code ?? "",
        machine_name: index.machines.get(id)?.name ?? "",
      })
    ),
    defects_by_supplier: breakdown(
      (i) => originOf(i).supplier?.id,
      (id) => ({
        supplier_id: id,
        supplier_code: index.suppliers.get(id)?.supplier_code ?? "",
        supplier_name: index.suppliers.get(id)?.name ?? "",
      })
    ),
    defects_by_shift: breakdown(
      (i) => index.batches.get(i.batch_id)?.shift,
      (shift) => ({ shift })
    ),
    recent_inspections: latest.map((i) => ({
      id: i.id,
      product_code: i.product_code,
      batch_id: i.batch_id,
      batch_code: index.batches.get(i.batch_id)?.batch_code ?? "Unknown",
      product_category: i.product_category,
      inspection_date: i.inspection_date,
      is_defective: i.is_defective,
      defect_category: i.defect_category,
      confidence: i.confidence,
      prediction_source: i.prediction_source,
      image_path: i.image_path,
      overlay_path: i.overlay_path,
    })),
    active_investigations: rankInvestigations(plant),
    priority_actions: plant.actions,
  };
}
