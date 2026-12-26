import { indexPlant } from "./plantIndex";
import { analyzeRootCause } from "./rootCause";
import { findSuspect } from "./suspect";
import type { Plant } from "./types";

/** Lists for selectors and record pages, with codes and names filled in. */
export function describePlant(plant: Plant) {
  const index = indexPlant(plant);
  const suspect = findSuspect(analyzeRootCause(plant).ranked_factors);
  return {
    suspect: suspect ? { type: suspect.dimension, id: suspect.factor_id } : null,
    shifts: [...new Set(plant.batches.map((b) => b.shift))].filter((shift) => shift !== "Not recorded").sort(),
    batches: plant.batches.map((b) => {
      const { lot, supplier, machine } = index.originOf(b);
      return {
        ...b,
        material_lot_code: lot?.lot_code ?? "",
        supplier_name: supplier?.name ?? "",
        machine_code: machine?.machine_code ?? "",
        machine_name: machine?.name ?? "",
      };
    }),
    machines: plant.machines,
    material_lots: plant.lots.map((l) => ({ ...l, supplier_name: index.suppliers.get(l.supplier_id)?.name ?? "" })),
    suppliers: plant.suppliers,
    maintenance_records: plant.maintenance.map((m) => ({
      ...m,
      machine_code: index.machines.get(m.machine_id)?.machine_code ?? "",
      machine_name: index.machines.get(m.machine_id)?.name ?? "",
    })),
  };
}
