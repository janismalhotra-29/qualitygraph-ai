import { parseCsv } from "./csv";
import { findReadings, importRows, type Mapping } from "./importer";
import { findOneSidedRecords } from "./recordCheck";
import { plantOn } from "./suspect";
import type { Factory, Plant } from "./types";

export const PRINTING_PLANT: Factory = {
  id: "real_printing_plant",
  name: "Printing plant, USA",
  industry: "Magazine and catalog printing",
  location: "Tennessee, USA",
  is_demo: false,
  source: {
    credit: "Bob Evans, RR Donnelley & Sons: Cylinder Bands, UCI Machine Learning Repository, CC BY 4.0",
    url: "https://doi.org/10.24432/C50C7B",
    period: "1990 to 1991",
  },
};

const COLUMNS: Mapping = {
  batch_code: "job_number",
  result: "result",
  machine_code: "press",
  supplier: "paper_mill_location",
  product_name: "paper_type",
  inspection_date: "timestamp",
};

/**
 * Builds a plant from published records of a real factory. It goes through the same import as a
 * user's own sheet: the file still has the factory's dates, blanks and result words.
 */
export function buildPrintingPlant(csv: string): Plant {
  const [columns, ...cells] = parseCsv(csv);
  const rows = cells.map((row) => Object.fromEntries(columns.map((name, i) => [name, row[i] ?? ""])));
  let next = 1;
  const { plant } = importRows(
    {
      factory: PRINTING_PLANT,
      suppliers: [],
      lots: [],
      machines: [],
      batches: [],
      inspections: [],
      maintenance: [],
      investigations: [],
      experiments: [],
      actions: [],
      scenarios: [],
    },
    {
      kind: "log",
      mapping: COLUMNS,
      rows,
      today: "1994-12-31",
      newId: (prefix) => `${prefix}_${next++}`,
      words: { band: true, noband: false },
      readings: findReadings(columns, rows, COLUMNS),
    }
  );
  // After this day the file lists 66 bad jobs and not one good one. Those rows would only mislead.
  const usable = plantOn(plant, findOneSidedRecords(plant)?.lastGood ?? "9999");
  return {
    ...usable,
    inspections: usable.inspections.map((i) => ({
      ...i,
      defect_category: i.is_defective ? "cylinder_bands" : i.defect_category,
      notes: "From the published records.",
    })),
    // Printed more than thirty years ago.
    batches: usable.batches.map((b) => ({ ...b, dispatch_status: "dispatched" as const })),
  };
}
