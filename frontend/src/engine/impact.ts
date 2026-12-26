import { indexPlant, rankInvestigations, tally } from "./plantIndex";
import { analyzeRootCause } from "./rootCause";
import { percent, round, sum } from "./stats";
import { findSuspect } from "./suspect";
import type { Batch, BatchStatus, Plant } from "./types";

export const STATUS_LABELS: Record<BatchStatus, string> = {
  needs_inspection: "Needs inspection",
  potentially_affected: "Potentially affected",
  under_investigation: "Under investigation",
  verified_defect: "Verified defect",
  cleared_after_inspection: "Cleared after inspection",
};

export interface ImpactFocus {
  lotId?: string;
  machineId?: string;
  supplierId?: string;
}

/** Lists every batch that shares a suspected lot, machine or supplier. Shared origin is a reason to check, not a verdict. */
export function findAffectedBatches(plant: Plant, requested: ImpactFocus = {}) {
  const index = indexPlant(plant);
  const focus = resolveFocus(plant, requested);
  const lot = focus.lotId ? index.lots.get(focus.lotId) : undefined;
  const machine = focus.machineId ? index.machines.get(focus.machineId) : undefined;
  const supplier = focus.supplierId ? index.suppliers.get(focus.supplierId) : undefined;

  // Every imported batch starts as "needs inspection". While most still say so, the mark singles nothing out.
  const isUntouched = plant.batches.filter((b) => b.investigation_status === "needs_inspection").length > plant.batches.length / 2;

  const rows = [...plant.batches]
    .sort((a, b) => b.production_date.localeCompare(a.production_date))
    .flatMap((batch) => {
      const origin = index.originOf(batch);
      const reasons: string[] = [];
      let score = 0;
      if (lot && batch.material_lot_id === lot.id) {
        reasons.push(`Made from the suspected lot ${lot.lot_code}`);
        score += 50;
      }
      if (machine && batch.machine_id === machine.id) {
        reasons.push(`Ran on ${machine.machine_code}`);
        score += 35;
      }
      if (supplier && origin.supplier?.id === supplier.id && batch.material_lot_id !== lot?.id) {
        reasons.push(origin.lot ? `Another lot from ${supplier.name} (${origin.lot.lot_code})` : `Material from ${supplier.name}`);
        score += 20;
      }
      const { total, defective } = tally(index.inspectionsOf(batch));
      const isMarked = batch.investigation_status !== "needs_inspection" || !isUntouched || !(lot || machine || supplier);
      if (reasons.length === 0 && batch.investigation_status !== "cleared_after_inspection" && isMarked) {
        reasons.push(`Marked "${STATUS_LABELS[batch.investigation_status]}"`);
        score += 25;
      }
      if (reasons.length === 0) return [];

      return [
        {
          batch_id: batch.id,
          batch_code: batch.batch_code,
          product_category: batch.product_category,
          product_name: batch.product_name,
          production_date: batch.production_date,
          shift: batch.shift,
          quantity_produced: batch.quantity_produced,
          unit_cost: batch.unit_cost,
          exposure_value: round(batch.quantity_produced * batch.unit_cost, 2),
          dispatch_status: batch.dispatch_status,
          investigation_status: batch.investigation_status,
          investigation_status_label: STATUS_LABELS[batch.investigation_status],
          material_lot_id: batch.material_lot_id,
          material_lot_code: origin.lot?.lot_code ?? "Unknown",
          supplier_name: origin.supplier?.name ?? "Unknown",
          machine_id: batch.machine_id,
          machine_code: origin.machine?.machine_code ?? "Unknown",
          machine_name: origin.machine?.name ?? "Unknown",
          inspected_count: total,
          defective_count: defective,
          observed_defect_rate_pct: percent(defective, total),
          inclusion_reasons: reasons,
          recommended_priority: priorityOf(batch, score),
          risk_score: Math.min(100, score),
        },
      ];
    });

  const open = rows.filter((r) => r.investigation_status !== "cleared_after_inspection");
  const unitsWhere = (status: string) =>
    sum(open.filter((r) => r.dispatch_status === status), (r) => r.quantity_produced);

  return {
    factory_id: plant.factory.id,
    trace_criteria: {
      focus_lot_id: lot?.id ?? null,
      focus_lot_code: lot?.lot_code ?? null,
      focus_machine_id: machine?.id ?? null,
      focus_machine_code: machine?.machine_code ?? null,
      focus_supplier_id: supplier?.id ?? null,
      focus_supplier_name: supplier?.name ?? null,
    },
    policy_notice:
      "These batches share a lot, machine or supplier with bad parts. They need checking; none is called defective until someone inspects it.",
    inventory_summary: {
      total_affected_units: sum(open, (r) => r.quantity_produced),
      awaiting_dispatch_units: unitsWhere("awaiting_dispatch"),
      dispatched_units: unitsWhere("dispatched"),
      in_qc_units: unitsWhere("in_qc"),
      quarantined_units: unitsWhere("quarantined"),
      estimated_exposure: round(sum(open, (r) => r.quantity_produced * r.unit_cost), 2),
    },
    affected_batches: rows,
  };
}

/** Without a request, follows the most urgent investigation, or else the suspect of the dashboard. Then adds the lot's supplier and its worst machine. */
function resolveFocus(plant: Plant, requested: ImpactFocus): ImpactFocus {
  const focus = { ...requested };
  if (!focus.lotId && !focus.machineId && !focus.supplierId) {
    const [top] = rankInvestigations(plant);
    const suspect = top?.suspected_factor_id ? undefined : findSuspect(analyzeRootCause(plant).ranked_factors);
    const kind = suspect?.dimension ?? top?.suspected_factor_type;
    const id = suspect?.factor_id ?? top?.suspected_factor_id ?? undefined;
    if (kind === "material_lot") focus.lotId = id;
    else if (kind === "machine") focus.machineId = id;
    else if (kind === "supplier") focus.supplierId = id;
  }
  const lot = plant.lots.find((l) => l.id === focus.lotId);
  if (!lot) return focus;

  const index = indexPlant(plant);
  const defects = (b: Batch) => tally(index.inspectionsOf(b)).defective;
  const worst = plant.batches
    .filter((b) => b.material_lot_id === lot.id)
    .reduce<Batch | undefined>((worst, b) => (!worst || defects(b) > defects(worst) ? b : worst), undefined);
  return { ...focus, supplierId: focus.supplierId ?? lot.supplier_id, machineId: focus.machineId ?? worst?.machine_id };
}

function priorityOf(batch: Batch, score: number): string {
  const { investigation_status: status, dispatch_status: dispatch } = batch;
  if (status === "cleared_after_inspection") return "Cleared";
  if (status === "verified_defect" || (score >= 70 && (dispatch === "awaiting_dispatch" || dispatch === "quarantined"))) {
    return "1. Hold now";
  }
  if (dispatch === "dispatched" && score >= 45) return "1. Tell the customer";
  if (score >= 45 || dispatch === "awaiting_dispatch") return "2. Hold and inspect";
  return "3. Check a sample";
}
