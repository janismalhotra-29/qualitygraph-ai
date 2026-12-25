import type { HistoryEntry } from "./history";
import type { Plant } from "./types";

const FORMAT = "qualitygraph-backup";
const VERSION = 1;

export interface Backup {
  plant: Plant;
  history: HistoryEntry[];
}

export const toBackup = ({ plant, history }: Backup, savedAt: string): string =>
  JSON.stringify({ format: FORMAT, version: VERSION, savedAt, plant, history });

type FieldType = "string" | "number" | "boolean";

/** The fields the calculations rely on. A file without them would break pages later, so it is refused now. */
const REQUIRED: Record<Exclude<keyof Plant, "factory">, Record<string, FieldType>> = {
  suppliers: { id: "string", supplier_code: "string", name: "string" },
  lots: { id: "string", lot_code: "string", supplier_id: "string", grade: "string", quantity_kg: "number" },
  machines: { id: "string", machine_code: "string", name: "string", status: "string" },
  batches: {
    id: "string",
    batch_code: "string",
    product_name: "string",
    product_category: "string",
    production_date: "string",
    shift: "string",
    quantity_produced: "number",
    unit_cost: "number",
    dispatch_status: "string",
    investigation_status: "string",
    material_lot_id: "string",
    machine_id: "string",
  },
  inspections: {
    id: "string",
    product_code: "string",
    batch_id: "string",
    inspection_date: "string",
    is_defective: "boolean",
    defect_category: "string",
    inspector_name: "string",
  },
  maintenance: { id: "string", machine_id: "string", maintenance_date: "string" },
  investigations: { id: "string", title: "string", priority: "string", status: "string", created_at: "string" },
  experiments: { id: "string", title: "string", status: "string" },
  actions: { id: "string", title: "string", owner: "string", due_date: "string", status: "string" },
  scenarios: { scenario_id: "string", name: "string" },
};

const DAMAGED = "This backup is damaged, so nothing was restored.";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasFields = (value: unknown, fields: Record<string, FieldType>) =>
  isObject(value) && Object.entries(fields).every(([name, type]) => typeof value[name] === type);

/** Reads a backup file, or explains why it cannot be used. */
export function parseBackup(text: string): Backup {
  let file: unknown;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("This is not a QualityGraph backup file.");
  }
  if (!isObject(file) || file.format !== FORMAT) throw new Error("This is not a QualityGraph backup file.");
  if (file.version !== VERSION) throw new Error("This backup was made by another version of the app.");

  const { plant, history } = file;
  if (!isObject(plant) || !hasFields(plant.factory, { id: "string", name: "string", industry: "string", location: "string", is_demo: "boolean" })) {
    throw new Error(DAMAGED);
  }
  for (const [collection, fields] of Object.entries(REQUIRED)) {
    const records = plant[collection];
    if (!Array.isArray(records) || !records.every((r) => hasFields(r, fields))) throw new Error(DAMAGED);
  }
  const isEntry = (e: unknown) => hasFields(e, { id: "string", at: "string", what: "string" }) && Array.isArray((e as HistoryEntry).earlier);
  if (!Array.isArray(history) || !history.every(isEntry)) throw new Error(DAMAGED);
  return { plant: plant as unknown as Plant, history: history as HistoryEntry[] };
}
