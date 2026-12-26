import { displayDate } from "./dates";
import { titleCase } from "./graph";
import { indexPlant, tally, type PlantIndex } from "./plantIndex";
import { sum } from "./stats";
import type { Batch, Plant } from "./types";

/** More boxes would be too small to read. The most urgent batches are drawn. */
export const MAX_ON_MAP = 12;

export type SourceType = "supplier" | "material_lot" | "production_batch" | "machine" | "shift";

interface Source {
  id: string;
  code: string;
  label: string;
  reaches: (batch: Batch) => boolean;
}

/** Follows one suspected source to every batch it touched. */
export function traceBlastRadius(plant: Plant, type: SourceType, id: string) {
  const index = indexPlant(plant);
  const source = findSource(plant, index, type, id);
  const affected = plant.batches
    .filter(source.reaches)
    .map((batch) => describeBatch(index, source, type, batch))
    .sort(
      (a, b) =>
        Number(b.explicit_status !== "Cleared") - Number(a.explicit_status !== "Cleared") ||
        b.confirmed_defective_product_count - a.confirmed_defective_product_count ||
        b.uninspected_quantity - a.uninspected_quantity
    );
  const total = (key: "linked_products_count" | "inspected_count" | "confirmed_defective_product_count" | "uninspected_quantity" | "inspected_and_cleared_quantity" | "dispatched_quantity") =>
    sum(affected, (b) => b[key]);
  const uninspected = total("uninspected_quantity");
  const withoutInspection = affected.filter((b) => b.inspected_count === 0).length;
  const missingLinks = findMissingLinks(plant, index);

  return {
    factory_id: plant.factory.id,
    source: { source_type: type, source_id: id, code: source.code, label: source.label },
    summary: {
      affected_batches_count: affected.length,
      linked_products_count: total("linked_products_count"),
      inspected_count: total("inspected_count"),
      confirmed_defective_count: total("confirmed_defective_product_count"),
      uninspected_quantity: uninspected,
      inspected_and_cleared_quantity: total("inspected_and_cleared_quantity"),
      dispatched_quantity: total("dispatched_quantity"),
      batches_with_zero_inspections: withoutInspection,
    },
    uncertainty_report: {
      has_uncertainty: missingLinks.length > 0 || uninspected > 0,
      uninspected_units_total: uninspected,
      batches_with_zero_inspections: withoutInspection,
      missing_links: missingLinks,
      note: "Parts nobody has inspected are counted as not inspected. They are never counted as defective.",
    },
    affected_batches: affected,
    graph: drawTrace(plant, index, `${type}:${id}`, type, affected.slice(0, MAX_ON_MAP)),
  };
}

export type AffectedBatch = ReturnType<typeof describeBatch>;

function findSource(plant: Plant, index: PlantIndex, type: SourceType, id: string): Source {
  switch (type) {
    case "supplier": {
      const s = index.suppliers.get(id);
      if (s) return { id, code: s.supplier_code, label: s.name, reaches: (b) => index.originOf(b).supplier?.id === id };
      break;
    }
    case "material_lot": {
      const l = index.lots.get(id);
      if (l) return { id, code: l.lot_code, label: l.lot_code, reaches: (b) => b.material_lot_id === id };
      break;
    }
    case "machine": {
      const m = index.machines.get(id);
      if (m) return { id, code: m.machine_code, label: m.name, reaches: (b) => b.machine_id === id };
      break;
    }
    case "production_batch": {
      const b = index.batches.get(id);
      if (b) return { id, code: b.batch_code, label: b.batch_code, reaches: (x) => x.id === id };
      break;
    }
    case "shift":
      if (plant.batches.some((b) => b.shift === id)) {
        return { id, code: `SHIFT-${id.toUpperCase()}`, label: `${id} Shift`, reaches: (b) => b.shift === id };
      }
  }
  throw new Error(`Nothing called '${id}' is registered at this plant.`);
}

function describeBatch(index: PlantIndex, source: Source, type: SourceType, batch: Batch) {
  const { lot, supplier, machine } = index.originOf(batch);
  const { total, defective } = tally(index.inspectionsOf(batch));
  const uninspected = Math.max(0, batch.quantity_produced - total);
  const path = [source.code];
  if (type === "supplier" && lot) path.push(lot.lot_code);
  if (type !== "production_batch") path.push(batch.batch_code);

  const evidence = [`Production path: ${path.join(" → ")}`];
  if (lot) evidence.push(`Made from lot ${lot.lot_code} (${lot.grade}) from ${supplier?.name ?? "Unknown supplier"}`);
  if (machine) {
    evidence.push(`Made on ${machine.machine_code} (${machine.name}) in the ${batch.shift.toLowerCase()} shift on ${displayDate(batch.production_date)}`);
  }
  if (total === 0) evidence.push("Uncertain: nobody has inspected a part from this batch yet.");

  return {
    batch_id: batch.id,
    batch_code: batch.batch_code,
    product_category: batch.product_category,
    product_name: batch.product_name,
    production_date: batch.production_date,
    shift: batch.shift,
    unit_cost: batch.unit_cost,
    connected_suspected_source: `${source.code} (${source.label})`,
    material_lot_id: batch.material_lot_id,
    material_lot_code: lot?.lot_code ?? "Missing",
    supplier_name: supplier?.name ?? "Missing",
    machine_id: batch.machine_id,
    machine_code: machine?.machine_code ?? "Missing",
    linked_products_count: batch.quantity_produced,
    inspected_count: total,
    confirmed_defective_product_count: defective,
    uninspected_quantity: uninspected,
    inspected_and_cleared_quantity: total - defective,
    dispatched_quantity: batch.dispatch_status === "dispatched" ? batch.quantity_produced : 0,
    dispatch_status: batch.dispatch_status,
    explicit_status: statusOf(batch, total, defective, uninspected),
    lineage_path: path,
    evidence_reasons: evidence,
  };
}

function statusOf(batch: Batch, inspected: number, defective: number, uninspected: number): string {
  if (batch.investigation_status === "cleared_after_inspection") return "Cleared";
  if (batch.investigation_status === "verified_defect") return "Confirmed Defect";
  if (batch.investigation_status === "under_investigation") return "Under Investigation";
  if (batch.dispatch_status === "dispatched") return "Dispatched — Review Required";
  if (batch.investigation_status === "needs_inspection" && uninspected > 0) return "Awaiting Inspection";
  if (batch.investigation_status === "potentially_affected") return "Potentially Exposed";
  if (defective > 0) return "Confirmed Defect";
  if (uninspected > 0 || inspected === 0) return "Awaiting Inspection";
  return "Potentially Exposed";
}

function findMissingLinks(plant: Plant, index: PlantIndex): string[] {
  const orphans = plant.inspections.filter((i) => !index.batches.has(i.batch_id));
  const origins = plant.batches.map((b) => index.originOf(b));
  const withoutLot = origins.filter((o) => !o.lot).length;
  const withoutMachine = origins.filter((o) => !o.machine).length;
  const missing = [
    ...(withoutLot > 0 ? [`${withoutLot} of ${origins.length} batches have no material lot`] : []),
    ...(withoutMachine > 0 ? [`${withoutMachine} of ${origins.length} batches have no machine`] : []),
  ];
  if (orphans.length === 0) return missing;
  const examples = orphans.slice(0, 4).map((i) => i.product_code);
  return [`${orphans.length} inspections belong to a batch that is not on record (${examples.join(", ")})`, ...missing];
}

const STOCK_WORDS: Record<string, string> = {
  awaiting_dispatch: "Ready to ship",
  in_qc: "In quality check",
  quarantined: "On hold",
  dispatched: "Shipped",
};

/** Columns from left to right: supplier, lot and machine (and shift), batch, where the stock is now. */
function drawTrace(plant: Plant, index: PlantIndex, rootId: string, type: SourceType, affected: AffectedBatch[]) {
  const nodes: Array<{
    id: string;
    type: "blastNode";
    position: { x: number; y: number };
    data: {
      id: string;
      kind: string;
      code: string;
      title: string;
      subtitle: string;
      status: string;
      isSource: boolean;
      record: Record<string, unknown>;
      evidence: string;
    };
  }> = [];
  const edges: Array<{ id: string; source: string; target: string; label: string; animated: boolean }> = [];
  type NodeData = (typeof nodes)[number]["data"];
  const addNode = (id: string, x: number, y: number, data: Omit<NodeData, "id" | "isSource">) =>
    nodes.push({ id, type: "blastNode", position: { x, y }, data: { id, ...data, isSource: id === rootId } });
  const statusFor = (id: string, otherwise: string) => (id === rootId ? "Suspected Source" : otherwise);

  const batches = affected.map((row) => index.batches.get(row.batch_id)!);
  const uniqueSorted = (ids: Array<string | undefined>) =>
    [...new Set(ids.filter((id): id is string => id !== undefined))].sort();
  const supplierIds = uniqueSorted(batches.map((b) => index.originOf(b).supplier?.id));
  const lotIds = uniqueSorted(batches.map((b) => index.originOf(b).lot?.id));
  const machineIds = uniqueSorted(batches.map((b) => index.originOf(b).machine?.id));
  const shifts = type === "shift" ? uniqueSorted(batches.map((b) => b.shift)) : [];

  supplierIds.forEach((id, i) => {
    const s = index.suppliers.get(id)!;
    addNode(`supplier:${id}`, 20, 40 + i * 140, {
      kind: "supplier",
      code: s.supplier_code,
      title: s.name,
      subtitle: s.material_specialty,
      status: statusFor(`supplier:${id}`, "Upstream Supplier"),
      record: { supplier_code: s.supplier_code, name: s.name, region: s.region, tier: s.quality_tier, specialty: s.material_specialty },
      evidence: `Supplied material used in these batches.`,
    });
  });
  lotIds.forEach((id, i) => {
    const l = index.lots.get(id)!;
    addNode(`material_lot:${id}`, 300, 40 + i * 130, {
      kind: "material_lot",
      code: l.lot_code,
      title: l.lot_code,
      subtitle: l.quantity_kg > 0 ? `${l.grade}, ${l.quantity_kg.toFixed(0)} kg` : l.grade,
      status: statusFor(`material_lot:${id}`, "Material Lot"),
      record: {
        lot_code: l.lot_code,
        material_type: l.material_type,
        grade: l.grade,
        received_date: l.received_date,
        certificate_status: l.certificate_status,
      },
      evidence: "At least one of these batches was made from this lot.",
    });
    if (supplierIds.includes(l.supplier_id)) {
      edges.push({
        id: `e_s_${l.supplier_id}_${id}`,
        source: `supplier:${l.supplier_id}`,
        target: `material_lot:${id}`,
        label: "supplied lot",
        animated: true,
      });
    }
  });
  machineIds.forEach((id, i) => {
    const m = index.machines.get(id)!;
    const services = plant.maintenance.filter((x) => x.machine_id === id).length;
    addNode(`machine:${id}`, 300, 40 + lotIds.length * 130 + i * 125, {
      kind: "machine",
      code: m.machine_code,
      title: m.name,
      subtitle: m.line_name,
      status: statusFor(`machine:${id}`, "Production Machine"),
      record: {
        machine_code: m.machine_code,
        name: m.name,
        machine_type: m.machine_type,
        last_calibrated_at: m.last_calibrated_at,
        maintenance_events: services,
      },
      evidence: "At least one of these batches ran on this machine.",
    });
  });
  shifts.forEach((shift, i) => {
    addNode(`shift:${shift}`, 300, 40 + (lotIds.length + machineIds.length + i) * 128, {
      kind: "shift",
      code: `SHIFT-${shift.toUpperCase()}`,
      title: `${shift} Shift`,
      subtitle: "Everything made in this shift",
      status: "Suspected Source",
      record: { shift },
      evidence: `These batches were made in the ${shift.toLowerCase()} shift.`,
    });
  });

  affected.forEach((row, i) => {
    const batchNode = `production_batch:${row.batch_id}`;
    const stockNode = `inventory:${row.batch_id}`;
    addNode(batchNode, 620, 20 + i * 120, {
      kind: "production_batch",
      code: row.batch_code,
      title: row.batch_code,
      subtitle: `${row.linked_products_count} parts, ${row.confirmed_defective_product_count} defective`,
      status: row.explicit_status,
      record: row,
      evidence: row.evidence_reasons.join(" | "),
    });
    const link = (id: string, source: string, label: string, animated: boolean) =>
      edges.push({ id, source, target: batchNode, label, animated });
    if (lotIds.includes(row.material_lot_id)) {
      link(`e_l_${row.material_lot_id}_${row.batch_id}`, `material_lot:${row.material_lot_id}`, "consumed lot", row.explicit_status !== "Cleared");
    }
    if (machineIds.includes(row.machine_id)) {
      link(`e_m_${row.machine_id}_${row.batch_id}`, `machine:${row.machine_id}`, `${row.shift} shift`, false);
    }
    if (shifts.includes(row.shift)) link(`e_sh_${row.shift}_${row.batch_id}`, `shift:${row.shift}`, "shift", true);

    addNode(stockNode, 950, 20 + i * 120, {
      kind: "inventory",
      code: row.dispatch_status.toUpperCase(),
      title: `${STOCK_WORDS[row.dispatch_status] ?? titleCase(row.dispatch_status)}, ${row.linked_products_count} parts`,
      subtitle: `${row.inspected_and_cleared_quantity} passed, ${row.uninspected_quantity} not inspected`,
      status: row.explicit_status,
      record: {
        batch_code: row.batch_code,
        dispatch_status: row.dispatch_status,
        explicit_status: row.explicit_status,
        confirmed_defective: row.confirmed_defective_product_count,
        inspected_and_cleared: row.inspected_and_cleared_quantity,
        uninspected_quantity: row.uninspected_quantity,
        dispatched_quantity: row.dispatched_quantity,
      },
      evidence: `Where batch ${row.batch_code} is now. ${row.inspected_count} of its parts were inspected.`,
    });
    edges.push({
      id: `e_inv_${row.batch_id}`,
      source: batchNode,
      target: stockNode,
      label: "inventory state",
      animated: row.dispatch_status === "dispatched",
    });
  });
  return { nodes, edges };
}
