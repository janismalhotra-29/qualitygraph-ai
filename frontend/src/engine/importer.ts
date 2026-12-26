import { toCsv } from "./csv";
import { parseDate } from "./dates";
import { groupBy, indexPlant } from "./plantIndex";
import type { Batch, DispatchStatus, Plant } from "./types";

export type SheetKind = "log" | "suppliers" | "material_lots" | "machines" | "batches" | "inspections" | "maintenance";

/** One spreadsheet row, by column heading. */
export type SheetRow = Record<string, string>;
/** Field of ours to column heading of theirs. */
export type Mapping = Record<string, string>;

interface Field {
  id: string;
  label: string;
  required?: boolean;
  /** Headings other factories use for it, normalized. */
  aliases: string[];
}

interface Sheet {
  label: string;
  description: string;
  fields: Field[];
  add: (draft: Draft, row: Row) => void;
}

const field = (id: string, label: string, aliases: string, required = false): Field => ({
  id,
  label,
  required,
  aliases: [id, ...aliases.split(" ")],
});

const RESULT = field("result", "Result (pass or fail)", "defect_status is_defective qc_result pass_fail defective status ok_ng", true);
const DEFECT = field("defect_category", "Type of defect", "defect_type failure_mode defect fault_type fault rejection_reason");
const BATCH = field("batch_code", "Batch number", "batch_id batch batch_no work_order wo_id wo_no wo job_no job_number job_card batch_number", true);
const SHIFT = field("shift", "Shift", "production_shift shift_name");
const MADE_ON = field("production_date", "Date made", "prod_date mfg_date date");
const PRODUCT = field("product_name", "Product", "part_name sku_name product part item product_category category part_family");
const QUANTITY = field("quantity_produced", "Units in the batch", "qty quantity units batch_size qty_produced");
const COST = field("unit_cost", "Cost of one part (₹)", "unit_cost_inr unit_cost_usd cost rate price");
const DISPATCH = field("dispatch_status", "Where the batch is", "shipping_status inventory_state dispatch");
const LOT = "lot_number material_lot lot_id lot_code raw_material_lot heat_number heat_no lot";
const MACHINE = "machine_id machine equipment cell_id machine_no machine_number m_c m_c_no mc_no press";
const PART = field("product_code", "Part number", "product_id part_id serial serial_no unit_id part_no");
const INSPECTOR = field("inspector_name", "Inspector", "inspector operator checked_by");
const NOTES = field("notes", "Notes", "remarks comments findings");

export const SHEETS: Record<SheetKind, Sheet> = {
  log: {
    label: "Inspection log (all in one sheet)",
    description: "One row for each inspected part. New batches, lots, suppliers and machines are added for you.",
    fields: [
      BATCH,
      RESULT,
      DEFECT,
      PART,
      field("inspection_date", "Date inspected", "date checked_at timestamp prod_date production_date"),
      field("lot_code", "Material lot", LOT),
      field("supplier", "Supplier", "supplier_name supplier_code supplier_id vendor vendor_name vendor_id mill"),
      field("machine_code", "Machine", MACHINE),
      SHIFT,
      PRODUCT,
      QUANTITY,
      COST,
      INSPECTOR,
    ],
    add(draft, row) {
      const date = row.date("inspection_date");
      draft.addInspection(row, date, draft.batchFor(row, date));
    },
  },
  inspections: {
    label: "Inspections",
    description: "One row for each inspected part, for batches already on record.",
    fields: [
      PART,
      BATCH,
      RESULT,
      DEFECT,
      field("inspection_date", "Date inspected", "date checked_at timestamp"),
      INSPECTOR,
      NOTES,
    ],
    add(draft, row) {
      const batchId = draft.batchId(row.text("batch_code"));
      if (!batchId) throw new Error(`Batch ${row.text("batch_code")} is not on record.`);
      draft.addInspection(row, row.date("inspection_date"), batchId);
    },
  },
  batches: {
    label: "Batches",
    description: "One row for each production run.",
    fields: [
      BATCH,
      field("lot_code", "Material lot", LOT, true),
      field("machine_code", "Machine", MACHINE, true),
      SHIFT,
      MADE_ON,
      PRODUCT,
      QUANTITY,
      COST,
      DISPATCH,
    ],
    add(draft, row) {
      const code = row.text("batch_code");
      if (draft.batchId(code)) throw new Duplicate(`Batch ${code} is already on record.`);
      const lotId = draft.lotId(row.text("lot_code"));
      const machineId = draft.machineId(row.text("machine_code"));
      if (!lotId) throw new Error(`Material lot ${row.text("lot_code")} is not on record.`);
      if (!machineId) throw new Error(`Machine ${row.text("machine_code")} is not on record.`);
      draft.addBatch(row, row.date("production_date"), { code, lotId, machineId });
    },
  },
  material_lots: {
    label: "Material lots",
    description: "One row for each delivery of raw material.",
    fields: [
      field("lot_code", "Material lot", LOT, true),
      field("supplier", "Supplier code", "supplier_code supplier_id vendor_id vendor_code supplier_name", true),
      field("material_type", "Material", "material alloy_type"),
      field("grade", "Grade", "alloy_grade spec"),
      field("received_date", "Date received", "receipt_date date"),
      field("quantity_kg", "Weight (kg)", "weight_kg qty_kg weight"),
      field("certificate_status", "Certificate", "coa_status cert_status"),
    ],
    add(draft, row) {
      const code = row.text("lot_code");
      if (draft.lotId(code)) throw new Duplicate(`Material lot ${code} is already on record.`);
      const supplierId = draft.supplierId(row.text("supplier"));
      if (!supplierId) throw new Error(`Supplier ${row.text("supplier")} is not on record.`);
      draft.plant.lots.push({
        id: draft.newId("lot"),
        lot_code: code,
        supplier_id: supplierId,
        material_type: row.text("material_type", "Metal stock"),
        grade: row.text("grade", "Not recorded"),
        received_date: row.date("received_date"),
        quantity_kg: row.number("quantity_kg", 0),
        certificate_status: row.text("certificate_status", "Not recorded"),
      });
    },
  },
  suppliers: {
    label: "Suppliers",
    description: "One row for each company that sells you material.",
    fields: [
      field("supplier_code", "Supplier code", "supplier_id vendor_id vendor_code", true),
      field("name", "Name", "supplier_name vendor_name company", true),
      field("material_specialty", "What they supply", "specialty materials"),
      field("region", "Region", "location state city"),
      field("quality_tier", "Quality tier", "tier rating"),
    ],
    add(draft, row) {
      const code = row.text("supplier_code");
      if (draft.supplierId(code)) throw new Duplicate(`Supplier ${code} is already on record.`);
      draft.plant.suppliers.push({
        id: draft.newId("sup"),
        supplier_code: code,
        name: row.text("name"),
        material_specialty: row.text("material_specialty", "Not recorded"),
        region: row.text("region", "Not recorded"),
        quality_tier: row.text("quality_tier", "Not rated"),
      });
    },
  },
  machines: {
    label: "Machines",
    description: "One row for each machine.",
    fields: [
      field("machine_code", "Machine", MACHINE, true),
      field("name", "Name", "machine_name description"),
      field("machine_type", "Type", "type"),
      field("line_name", "Line", "line cell department"),
      field("last_calibrated_at", "Last calibrated", "calibration_date calibrated_on last_calibration"),
    ],
    add(draft, row) {
      const code = row.text("machine_code");
      if (draft.machineId(code)) throw new Duplicate(`Machine ${code} is already on record.`);
      draft.addMachine(code, {
        name: row.text("name", code),
        machine_type: row.text("machine_type", "Not recorded"),
        line_name: row.text("line_name", "Not recorded"),
        last_calibrated_at: row.has("last_calibrated_at") ? row.date("last_calibrated_at") : "Not recorded",
      });
    },
  },
  maintenance: {
    label: "Maintenance",
    description: "One row for each service visit.",
    fields: [
      field("machine_code", "Machine", MACHINE, true),
      field("maintenance_date", "Date", "service_date date", true),
      field("maintenance_type", "Work done", "service_type work_type type", true),
      field("technician", "Technician", "engineer tech"),
      field("downtime_hours", "Downtime (hours)", "downtime hours"),
      NOTES,
    ],
    add(draft, row) {
      const machineId = draft.machineId(row.text("machine_code"));
      if (!machineId) throw new Error(`Machine ${row.text("machine_code")} is not on record.`);
      draft.plant.maintenance.push({
        id: draft.newId("mnt"),
        machine_id: machineId,
        maintenance_date: row.date("maintenance_date"),
        maintenance_type: row.text("maintenance_type"),
        technician: row.text("technician", "Not recorded"),
        downtime_hours: row.number("downtime_hours", 0),
        notes: row.text("notes", "Imported from a spreadsheet."),
      });
    },
  },
};

/** Already on record. Reported, but not the user's mistake. */
class Duplicate extends Error {}

const FAILED = new Set("1 true yes y defective defect fail failed reject rejected ng not_ok bad".split(" "));
const PASSED = new Set("0 false no n normal pass passed ok good clear accepted".split(" "));

/** What people type when a value is not known. */
const BLANK = new Set(["?", "-", "--", "na", "n/a", "#n/a", "null", "nil"]);
const isBlank = (text: string) => text === "" || BLANK.has(text.toLowerCase());

const normalize = (text: string) => text.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

/** True for a bad part, undefined for a word the app does not know. */
const readResult = (answer: string): boolean | undefined =>
  FAILED.has(answer) ? true : PASSED.has(answer) ? false : undefined;

function readNumber(text: string): number | undefined {
  const cleaned = text.replace(/[,\s]/g, "");
  if (isBlank(cleaned)) return undefined;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : undefined;
}

export interface ResultWords {
  /** The factory's own words for a result, normalized. True means the part is bad. */
  words: Record<string, boolean>;
}

/** A typed view of one spreadsheet row. Complains in words a person can act on. */
class Row {
  constructor(
    private readonly cells: SheetRow,
    private readonly mapping: Mapping,
    private readonly labels: Map<string, string>,
    private readonly today: string,
    private readonly options: ResultWords & { readings: string[] }
  ) {}

  text(id: string, fallback = ""): string {
    const column = this.mapping[id];
    const text = (column && this.cells[column]?.trim()) || "";
    return isBlank(text) ? fallback : text;
  }

  has(id: string): boolean {
    return this.text(id) !== "";
  }

  number(id: string, fallback: number): number {
    const text = this.text(id);
    if (!text) return fallback;
    const value = Number(text.replace(/[₹,\s]/g, ""));
    if (!Number.isFinite(value) || value < 0) throw new Error(`${this.labels.get(id)} "${text}" is not a number.`);
    return value;
  }

  date(id: string): string {
    const text = this.text(id);
    if (!text) return this.today;
    const date = parseDate(text);
    if (!date) throw new Error(`${this.labels.get(id)} "${text}" is not a date. Use 2026-12-31 or 31/12/2026.`);
    return date;
  }

  failed(): boolean {
    const text = this.text("result");
    const answer = normalize(text);
    const known = this.options.words[answer] ?? readResult(answer);
    if (known === undefined) throw new Error(`Result "${text}" is neither pass nor fail.`);
    return known;
  }

  readings(): Record<string, number> | undefined {
    const found = this.options.readings.flatMap((column) => {
      const value = readNumber(this.cells[column] ?? "");
      return value === undefined ? [] : [[column, value] as const];
    });
    return found.length > 0 ? Object.fromEntries(found) : undefined;
  }
}

/** A copy of the plant that rows are added to one by one, so later rows can refer to earlier ones. */
class Draft {
  readonly plant: Plant;
  private readonly ids = { batch: new Map<string, string>(), lot: new Map<string, string>(), machine: new Map<string, string>(), supplier: new Map<string, string>() };
  private readonly parts: Set<string>;
  private readonly batches: Map<string, Batch>;
  /** Batches that came from more than one machine, lot, supplier or shift. */
  readonly split = new Set<string>();

  constructor(
    plant: Plant,
    readonly newId: (prefix: string) => string
  ) {
    this.plant = {
      ...plant,
      suppliers: [...plant.suppliers],
      lots: [...plant.lots],
      machines: [...plant.machines],
      batches: [...plant.batches],
      inspections: [...plant.inspections],
      maintenance: [...plant.maintenance],
    };
    this.parts = new Set(plant.inspections.map((i) => i.product_code));
    this.batches = new Map(plant.batches.map((b) => [b.id, b]));
  }

  private lookup<T extends { id: string }>(cache: Map<string, string>, items: T[], matches: (item: T) => boolean, code: string) {
    const known = cache.get(code);
    if (known) return known;
    const id = items.find(matches)?.id;
    if (id) cache.set(code, id);
    return id;
  }

  batchId = (code: string) => this.lookup(this.ids.batch, this.plant.batches, (b) => b.batch_code === code, code);
  lotId = (code: string) => this.lookup(this.ids.lot, this.plant.lots, (l) => l.lot_code === code, code);
  machineId = (code: string) => this.lookup(this.ids.machine, this.plant.machines, (m) => m.machine_code === code, code);
  supplierId = (codeOrName: string) =>
    this.lookup(
      this.ids.supplier,
      this.plant.suppliers,
      (s) => s.supplier_code === codeOrName || s.name === codeOrName,
      codeOrName
    );

  /**
   * The batch a row of the log belongs to. One batch can run on two machines. Its parts are then kept
   * apart, because counting them all on the first machine would accuse, or clear, the wrong one.
   */
  batchFor(row: Row, date: string): string {
    const code = row.text("batch_code");
    const lotId = row.has("lot_code") ? this.lotIdOrNew(row.text("lot_code"), row.text("supplier")) : "";
    const supplierId = !lotId && row.has("supplier") ? this.supplierIdOrNew(row.text("supplier")) : "";
    const machineId = row.has("machine_code") ? this.machineIdOrNew(row.text("machine_code")) : "";
    const origin = { lotId, supplierId, machineId };

    const known = this.batches.get(this.batchId(code) ?? "");
    if (!known) return this.addBatch(row, date, { code, ...origin });
    const differs = (theirs: string, ours: string | undefined) => theirs !== "" && theirs !== (ours ?? "");
    const differences = [
      differs(machineId, known.machine_id) && row.text("machine_code"),
      differs(lotId, known.material_lot_id) && row.text("lot_code"),
      differs(supplierId, known.supplier_id) && row.text("supplier"),
      row.has("shift") && row.text("shift") !== known.shift && row.text("shift"),
    ].filter(Boolean);
    if (differences.length === 0) return known.id;
    this.split.add(code);
    const own = [code, ...differences].join(" / ");
    return this.batchId(own) ?? this.addBatch(row, date, { code: own, ...origin });
  }

  private supplierIdOrNew = (name: string) => this.supplierId(name) ?? this.addSupplier(name);

  lotIdOrNew(code: string, supplier: string): string {
    const known = this.lotId(code);
    if (known) return known;
    const lot = {
      id: this.newId("lot"),
      lot_code: code,
      supplier_id: supplier ? this.supplierIdOrNew(supplier) : "",
      material_type: "Not recorded",
      grade: "Not recorded",
      received_date: "Not recorded",
      quantity_kg: 0,
      certificate_status: "Not recorded",
    };
    this.plant.lots.push(lot);
    return lot.id;
  }

  private addSupplier(name: string): string {
    const supplier = {
      id: this.newId("sup"),
      supplier_code: name,
      name,
      material_specialty: "Not recorded",
      region: "Not recorded",
      quality_tier: "Not rated",
    };
    this.plant.suppliers.push(supplier);
    return supplier.id;
  }

  machineIdOrNew = (code: string): string =>
    this.machineId(code) ??
    this.addMachine(code, {
      name: code,
      machine_type: "Not recorded",
      line_name: "Not recorded",
      last_calibrated_at: "Not recorded",
    });

  addMachine(code: string, details: { name: string; machine_type: string; line_name: string; last_calibrated_at: string }): string {
    const machine = { id: this.newId("mch"), machine_code: code, status: "Operational", ...details };
    this.plant.machines.push(machine);
    return machine.id;
  }

  addBatch(
    row: Row,
    madeOn: string,
    { code, lotId, machineId, supplierId }: { code: string; lotId: string; machineId: string; supplierId?: string }
  ): string {
    const product = row.text("product_name", "Not recorded");
    const batch: Batch = {
      id: this.newId("bth"),
      batch_code: code,
      product_category: product,
      product_name: product,
      production_date: madeOn,
      shift: row.text("shift", "Not recorded"),
      quantity_produced: Math.round(row.number("quantity_produced", 0)),
      unit_cost: row.number("unit_cost", 0),
      dispatch_status: readDispatch(row.text("dispatch_status")),
      investigation_status: "needs_inspection",
      material_lot_id: lotId,
      machine_id: machineId,
      ...(supplierId && { supplier_id: supplierId }),
    };
    this.plant.batches.push(batch);
    this.batches.set(batch.id, batch);
    return batch.id;
  }

  addInspection(row: Row, date: string, batchId: string) {
    const code = row.text("product_code");
    if (code && this.parts.has(code)) throw new Duplicate(`Part ${code} is already on record.`);
    const failed = row.failed();
    const batch = this.batches.get(batchId)!;
    const readings = row.readings();
    const id = this.newId("insp");
    const partCode = code || `${batch.batch_code}-${id.split("_").at(-1)}`;
    this.parts.add(partCode);
    this.plant.inspections.push({
      id,
      product_code: partCode,
      batch_id: batchId,
      product_category: batch.product_category,
      inspection_type: "Imported",
      inspection_date: date,
      is_defective: failed,
      defect_category: failed ? normalize(row.text("defect_category", "unspecified")) : "normal",
      confidence: null,
      prediction_source: "manual_qc",
      model_version: "",
      inspector_name: row.text("inspector_name", "Not recorded"),
      image_path: null,
      overlay_path: null,
      notes: row.text("notes", "Imported from a spreadsheet."),
      ...(readings && { readings }),
    });
  }

  /** A batch holds at least the parts that were inspected, also when the sheet does not give its size. */
  finish(): Plant {
    const inspected = groupBy(this.plant.inspections, (i) => i.batch_id);
    const batches = this.plant.batches.map((b) => {
      const atLeast = inspected.get(b.id)?.length ?? 0;
      return b.quantity_produced < atLeast ? { ...b, quantity_produced: atLeast } : b;
    });
    return { ...this.plant, batches };
  }
}

function readDispatch(text: string): DispatchStatus {
  const status = normalize(text);
  if (/dispatched|shipped|delivered/.test(status) && !/await|not/.test(status)) return "dispatched";
  if (/quarantin|hold|held/.test(status)) return "quarantined";
  return /await|ready/.test(status) ? "awaiting_dispatch" : "in_qc";
}

/** Matches their column headings to our fields: exact names first, then headings that contain one. */
export function suggestMapping(kind: SheetKind, columns: string[]): Mapping {
  const mapping: Mapping = {};
  const free = new Map(columns.map((column) => [normalize(column), column]));
  const take = (id: string, heading: string | undefined) => {
    if (heading === undefined || mapping[id]) return;
    mapping[id] = free.get(heading)!;
    free.delete(heading);
  };
  const { fields } = SHEETS[kind];
  for (const f of fields) take(f.id, f.aliases.find((alias) => free.has(alias)));
  for (const f of fields) {
    if (mapping[f.id]) continue;
    const words = (heading: string) => `_${heading}_`;
    take(f.id, [...free.keys()].find((heading) => f.aliases.some((alias) => words(heading).includes(words(alias)))));
  }
  return mapping;
}

const MIN_READINGS = 20;
const MIN_DIFFERENT_VALUES = 4;

/** Unused columns that hold measurements, such as speed or temperature. Numbers that only name things are left out. */
export function findReadings(columns: string[], rows: SheetRow[], mapping: Mapping): string[] {
  const used = new Set(Object.values(mapping));
  return columns.filter((column) => {
    if (used.has(column) || /(^|_)(no|id|number|code|date|time|timestamp|serial|year)$/.test(normalize(column))) return false;
    const filled = rows.map((r) => (r[column] ?? "").trim()).filter((text) => !isBlank(text));
    const values = filled.map(readNumber).filter((v) => v !== undefined);
    return values.length >= MIN_READINGS && values.length >= filled.length * 0.9 && new Set(values).size >= MIN_DIFFERENT_VALUES;
  });
}

/** Result words the app does not know, for the user to explain. Most common first. */
export function unknownResults(rows: SheetRow[], mapping: Mapping): Array<{ word: string; text: string; count: number }> {
  const texts = rows.map((r) => (r[mapping.result] ?? "").trim()).filter((text) => !isBlank(text));
  return [...groupBy(texts, normalize)]
    .filter(([word]) => readResult(word) === undefined)
    .map(([word, same]) => ({ word, text: same[0], count: same.length }))
    .sort((a, b) => b.count - a.count);
}

export interface ImportIssue {
  row: number;
  message: string;
  isDuplicate: boolean;
}

export interface ImportResult {
  plant: Plant;
  added: number;
  /** How many batches were kept apart because they came from more than one machine, lot, supplier or shift. */
  split: number;
  issues: ImportIssue[];
}

export interface ImportRequest extends Partial<ResultWords> {
  kind: SheetKind;
  mapping: Mapping;
  rows: SheetRow[];
  today: string;
  newId: (prefix: string) => string;
  /** Columns to keep as measurements. */
  readings?: string[];
}

/** Adds every usable row and explains the others. Preview and import both use this, so they always agree. */
export function importRows(
  plant: Plant,
  { kind, mapping, rows, today, newId, words = {}, readings = [] }: ImportRequest
): ImportResult {
  const sheet = SHEETS[kind];
  const draft = new Draft(plant, newId);
  const labels = new Map(sheet.fields.map((f) => [f.id, f.label]));
  const issues: ImportIssue[] = [];
  let added = 0;

  rows.forEach((cells, i) => {
    const row = new Row(cells, mapping, labels, today, { words, readings });
    const missing = sheet.fields.filter((f) => f.required && !row.has(f.id));
    // Row 1 of the file holds the headings.
    const rowNumber = i + 2;
    if (missing.length > 0) {
      issues.push({ row: rowNumber, message: `${missing.map((f) => f.label).join(", ")} is missing.`, isDuplicate: false });
      return;
    }
    try {
      sheet.add(draft, row);
      added += 1;
    } catch (error) {
      issues.push({ row: rowNumber, message: (error as Error).message, isDuplicate: error instanceof Duplicate });
    }
  });
  return { plant: draft.finish(), added, split: draft.split.size, issues };
}

const LOG_COLUMNS = ["Batch", "Part No", "Date", "Result", "Defect", "Material Lot", "Supplier", "Machine", "Shift", "Product", "Qty", "Unit Cost", "Inspector"];

/** All inspections in the all-in-one format, so the file can be edited in Excel and imported again. */
export function exportLog(plant: Plant): string {
  const index = indexPlant(plant);
  const readings = [...new Set(plant.inspections.flatMap((i) => Object.keys(i.readings ?? {})))];
  return toCsv([
    [...LOG_COLUMNS, ...readings],
    ...plant.inspections.map((i) => {
      const batch = index.batches.get(i.batch_id);
      const { lot, supplier, machine } = batch ? index.originOf(batch) : {};
      return [
        batch?.batch_code,
        i.product_code,
        i.inspection_date,
        i.is_defective ? "Fail" : "Pass",
        i.is_defective ? i.defect_category : "",
        lot?.lot_code,
        supplier?.name,
        machine?.machine_code,
        batch?.shift,
        batch?.product_name,
        batch?.quantity_produced,
        batch?.unit_cost,
        i.inspector_name,
        ...readings.map((name) => i.readings?.[name]),
      ];
    }),
  ]);
}

/** A small file to try the import with: a new batch from the plant's own lot and machine, partly failing. */
export function sampleLog(plant: Plant, today: string): string {
  const { lots, machines, suppliers } = plant;
  const lot = lots.at(0);
  const supplier = suppliers.find((s) => s.id === lot?.supplier_id);
  const defects = ["", "cracks", "", "pitting", "", "cracks", "", ""];
  const batch = `NEW-${today.replace(/-/g, "").slice(2)}`;
  return toCsv([
    LOG_COLUMNS,
    ...defects.map((defect, i) => [
      batch,
      `${batch}-${String(i + 1).padStart(2, "0")}`,
      today,
      defect ? "Fail" : "Pass",
      defect,
      lot?.lot_code ?? "LOT-001",
      supplier?.name ?? "Your supplier",
      machines[0]?.machine_code ?? "CNC-1",
      "Night",
      "Valve Housing",
      120,
      2000,
      "R. Verma",
    ]),
  ]);
}
