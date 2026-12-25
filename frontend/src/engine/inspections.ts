import { indexPlant } from "./plantIndex";
import type { Inspection, Plant } from "./types";

export interface InspectionQuery {
  search?: string;
  category?: string;
  status?: string;
  sortBy?: string;
  descending?: boolean;
  page?: number;
  pageSize?: number;
}

/** One page of inspection records, filtered and sorted. */
export function listInspections(plant: Plant, query: InspectionQuery) {
  const { category = "all", status = "all", sortBy = "inspection_date", descending = true, pageSize = 12 } = query;
  const { batches } = indexPlant(plant);
  const needle = query.search?.trim().toLowerCase();

  const rows = plant.inspections
    .map((inspection) => ({ ...inspection, batch_code: batches.get(inspection.batch_id)?.batch_code ?? "Unlinked" }))
    .filter(
      (r) =>
        (category === "all" || r.defect_category === category) &&
        (status === "all" || r.is_defective === (status === "defective")) &&
        (!needle ||
          [r.product_code, r.batch_code, r.product_category, r.defect_category, r.inspector_name].some((text) =>
            text.toLowerCase().includes(needle)
          ))
    );
  const keyOf = (r: Inspection) =>
    sortBy === "status" ? Number(r.is_defective) : (r[sortBy as keyof Inspection] ?? "");
  const direction = descending ? -1 : 1;
  rows.sort((a, b) => {
    const [x, y] = [keyOf(a), keyOf(b)];
    return (x < y ? -1 : x > y ? 1 : 0) * direction || Number(b.is_defective) - Number(a.is_defective);
  });

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(Math.max(1, query.page ?? 1), totalPages);
  return {
    items: rows.slice((page - 1) * pageSize, page * pageSize),
    total: rows.length,
    page,
    page_size: pageSize,
    total_pages: totalPages,
  };
}

/** Lists for selectors and record pages, with codes and names filled in. */
export function describePlant(plant: Plant) {
  const index = indexPlant(plant);
  return {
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
    inspections: listInspections(plant, { pageSize: 40 }).items,
    maintenance_records: plant.maintenance.map((m) => ({
      ...m,
      machine_code: index.machines.get(m.machine_id)?.machine_code ?? "",
      machine_name: index.machines.get(m.machine_id)?.name ?? "",
    })),
  };
}
