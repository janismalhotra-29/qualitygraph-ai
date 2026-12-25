import type { Batch, Inspection, Machine, MaterialLot, Plant, Supplier } from "./types";

export interface Tally {
  total: number;
  defective: number;
}

/** Where a batch came from. Links can be missing in imported data. */
export interface Origin {
  lot?: MaterialLot;
  supplier?: Supplier;
  machine?: Machine;
}

const byId = <T extends { id: string }>(items: T[]) => new Map(items.map((item) => [item.id, item]));

export function groupBy<T, K>(items: Iterable<T>, key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}

export const tally = (inspections: Inspection[]): Tally => ({
  total: inspections.length,
  defective: inspections.filter((i) => i.is_defective).length,
});

/** Fast lookups between a plant's records. */
export function indexPlant(plant: Plant) {
  const batches = byId(plant.batches);
  const lots = byId(plant.lots);
  const suppliers = byId(plant.suppliers);
  const machines = byId(plant.machines);
  const inspectionsByBatch = groupBy(plant.inspections, (i) => i.batch_id);

  return {
    batches,
    lots,
    suppliers,
    machines,
    inspectionsOf: (batch: Batch) => inspectionsByBatch.get(batch.id) ?? [],
    originOf(batch: Batch): Origin {
      const lot = lots.get(batch.material_lot_id);
      return { lot, supplier: lot && suppliers.get(lot.supplier_id), machine: machines.get(batch.machine_id) };
    },
  };
}

export type PlantIndex = ReturnType<typeof indexPlant>;

const PRIORITY = ["critical", "high", "medium", "low"];
/** Most urgent first; the newest wins between equals. */
export function rankInvestigations(plant: Plant) {
  const rank = (priority: string) => (PRIORITY.includes(priority) ? PRIORITY.indexOf(priority) : PRIORITY.length);
  return [...plant.investigations].sort(
    (a, b) => rank(a.priority) - rank(b.priority) || b.created_at.localeCompare(a.created_at)
  );
}
