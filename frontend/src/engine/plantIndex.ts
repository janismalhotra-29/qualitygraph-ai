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
      const supplier = suppliers.get(lot?.supplier_id || batch.supplier_id || "");
      return { lot, supplier, machine: machines.get(batch.machine_id) };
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

/** Each item with the batches that belong to it and how their inspected parts did. */
export function withResults<T>(plant: Plant, items: T[], belongs: (batch: Batch, item: T, origin: Origin) => boolean) {
  const index = indexPlant(plant);
  const batches = plant.batches.map((batch) => ({ batch, origin: index.originOf(batch), tally: tally(index.inspectionsOf(batch)) }));
  return items.map((item) => {
    const own = batches.filter(({ batch, origin }) => belongs(batch, item, origin));
    return {
      ...item,
      batches: own.map(({ batch }) => batch),
      tally: {
        total: own.reduce((n, b) => n + b.tally.total, 0),
        defective: own.reduce((n, b) => n + b.tally.defective, 0),
      },
    };
  });
}
