import { traceBlastRadius, type SourceType } from "./blastRadius";
import { toCsv } from "./csv";
import { indexPlant } from "./plantIndex";
import { round, sum } from "./stats";
import type { Plant } from "./types";

export type ScenarioAction = "quarantine_lot" | "machine_outage" | "increase_inspection" | "hold_dispatch";

export interface ScenarioRequest {
  action_type: ScenarioAction;
  target_id: string;
  name?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  coverage_pct?: number;
  minutes_per_unit_inspection?: number;
  inspection_cost_per_unit?: number | null;
}

const ALLOWED_TARGETS: Record<ScenarioAction, SourceType[]> = {
  quarantine_lot: ["material_lot"],
  machine_outage: ["machine"],
  increase_inspection: ["material_lot", "machine", "production_batch"],
  hold_dispatch: ["supplier", "material_lot", "machine"],
};

/** Counts the work and stock value of one response. It counts records; it does not predict fewer defects. */
export function runScenario(plant: Plant, request: ScenarioRequest, id: string) {
  const { action_type: action, start_date: start = null, end_date: end = null } = request;
  const { minutes_per_unit_inspection: minutes = 2.5, inspection_cost_per_unit: costPerCheck = null } = request;
  if (start && end && start > end) throw new Error("The start date is after the end date.");

  const target = findTarget(plant, action, request.target_id);
  let batches = traceBlastRadius(plant, target.type, request.target_id).affected_batches;
  if (action === "machine_outage") {
    batches = batches.filter((b) => (!start || b.production_date >= start) && (!end || b.production_date <= end));
  } else if (action === "hold_dispatch") {
    const inPlant = batches.filter((b) => b.dispatch_status !== "dispatched");
    if (inPlant.length > 0) batches = inPlant;
  }

  const coverage = action === "quarantine_lot" ? 100 : (request.coverage_pct ?? 100);
  const breakdown = batches.map((b) => {
    // Parts already shipped cannot be inspected here; they need a customer trace instead.
    const inPlant = b.dispatched_quantity === 0 ? b.uninspected_quantity : 0;
    const open = b.explicit_status !== "Cleared";
    return {
      batch_id: b.batch_id,
      batch_code: b.batch_code,
      production_date: b.production_date,
      dispatch_status: b.dispatch_status,
      explicit_status: b.explicit_status,
      linked_products: b.linked_products_count,
      confirmed_defects: b.confirmed_defective_product_count,
      cleared_units: b.inspected_and_cleared_quantity,
      uninspected_in_plant: inPlant,
      dispatched_units: b.dispatched_quantity,
      units_to_inspect: open ? Math.ceil(inPlant * (coverage / 100)) : 0,
    };
  });

  const toInspect = sum(breakdown, (b) => b.units_to_inspect);
  const costsKnown = batches.length > 0 && batches.every((b) => b.unit_cost > 0);
  const stockValue = sum(breakdown, (b) => b.units_to_inspect * (batches.find((x) => x.batch_id === b.batch_id)?.unit_cost ?? 0));
  const canPrice = costsKnown || (costPerCheck !== null && batches.length > 0);
  const cost = canPrice ? round((costsKnown ? stockValue : 0) + toInspect * (costPerCheck ?? 0), 2) : null;

  const titles: Record<ScenarioAction, string> = {
    quarantine_lot: `Hold lot ${target.label}`,
    machine_outage: `Stop machine ${target.label}`,
    increase_inspection: `Inspect ${coverage.toFixed(0)}% of ${target.label}`,
    hold_dispatch: `Hold unshipped stock of ${target.label}`,
  };
  return {
    scenario_id: id,
    result_id: `${id}_result`,
    factory_id: plant.factory.id,
    name: request.name?.trim() || titles[action],
    action_type: action,
    target_type: target.type,
    target_id: request.target_id,
    target_label: target.label,
    parameters: {
      start_date: start,
      end_date: end,
      coverage_pct: coverage,
      minutes_per_unit_inspection: minutes,
      inspection_cost_per_unit: costPerCheck,
    },
    metrics: {
      affected_batches_count: batches.length,
      connected_products_count: sum(breakdown, (b) => b.linked_products),
      units_requiring_inspection: toInspect,
      units_already_cleared: sum(breakdown, (b) => b.cleared_units),
      inventory_awaiting_inspection: sum(breakdown, (b) => (b.explicit_status === "Cleared" ? 0 : b.uninspected_in_plant)),
      products_already_dispatched: sum(breakdown, (b) => b.dispatched_units),
      confirmed_defects_count: sum(breakdown, (b) => b.confirmed_defects),
      estimated_workload_hours: round((toInspect * minutes) / 60, 2),
      estimated_cost: cost,
      cost_data_complete: canPrice,
    },
    batch_breakdown: breakdown,
    assumptions: [
      `Counts ${batches.length} connected batch(es) from the production records.`,
      `Inspects ${coverage.toFixed(0)}% of the parts still in the plant that nobody has checked.`,
      `Assumes ${minutes.toFixed(1)} minutes to inspect one part.`,
      "Parts already shipped are not counted as inspection work; they need a customer trace.",
      cost === null
        ? "No cost is shown because the cost per part is missing for at least one batch."
        : "Cost is the value of the parts held or inspected, plus the inspection cost if you entered one.",
    ],
    methodology_note:
      "Calculated from recorded batches, stock and inspections. It does not predict how many defects this would prevent.",
  };
}

export type Scenario = ReturnType<typeof runScenario>;

export const scenariosToCsv = (plantName: string, scenarios: Scenario[]): string =>
  toCsv([
    ["What-if comparison"],
    ["Plant", plantName],
    [],
    ["Response", "Applies to", "Batches", "Parts", "Parts to inspect", "Already cleared", "Already shipped", "Defective so far", "Hours of work", "Cost (INR)"],
    ...scenarios.map(({ name, target_label, metrics: m }) => [
      name,
      target_label,
      m.affected_batches_count,
      m.connected_products_count,
      m.units_requiring_inspection,
      m.units_already_cleared,
      m.products_already_dispatched,
      m.confirmed_defects_count,
      m.estimated_workload_hours,
      m.estimated_cost,
    ]),
  ]);

function findTarget(plant: Plant, action: ScenarioAction, id: string): { type: SourceType; label: string } {
  const { lots, machines, suppliers, batches } = indexPlant(plant);
  for (const type of ALLOWED_TARGETS[action] ?? []) {
    const lot = type === "material_lot" && lots.get(id);
    if (lot) return { type, label: `${lot.lot_code} (${lot.grade})` };
    const machine = type === "machine" && machines.get(id);
    if (machine) return { type, label: `${machine.machine_code} (${machine.name})` };
    const supplier = type === "supplier" && suppliers.get(id);
    if (supplier) return { type, label: `${supplier.supplier_code} (${supplier.name})` };
    const batch = type === "production_batch" && batches.get(id);
    if (batch) return { type, label: `${batch.batch_code} (${batch.product_name})` };
  }
  throw new Error("Choose a lot, machine, supplier or batch that fits this response.");
}
