import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addInspection, holdBatches, releaseBatch, setBatchStatus } from "@/engine/changes";
import { parseCsv, toCsv } from "@/engine/csv";
import { moveToPresent, parseDate } from "@/engine/dates";
import { concludeExperiment } from "@/engine/experiments";
import { exportLog, importRows, sampleLog, suggestMapping, type SheetKind, type SheetRow } from "@/engine/importer";
import { roughRupees, rupees } from "@/engine/money";
import { buildReport, reportToCsv } from "@/engine/report";
import { analyzeRootCause } from "@/engine/rootCause";
import { runScenario } from "@/engine/scenarios";
import { fisherDiffers, fisherWorse, round } from "@/engine/stats";
import { findEarlyWarning, findSuspect, plantOn } from "@/engine/suspect";
import type { Plant } from "@/engine/types";

const demo: Plant = JSON.parse(readFileSync("public/plants/fac_precision_forge.json", "utf8"));
const empty: Plant = {
  ...demo,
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
};

const toRows = (csv: string): { columns: string[]; rows: SheetRow[] } => {
  const [columns, ...body] = parseCsv(csv);
  return { columns, rows: body.map((cells) => Object.fromEntries(columns.map((c, i) => [c, cells[i] ?? ""]))) };
};
let nextId = 0;
function importCsv(plant: Plant, kind: SheetKind, csv: string) {
  const { columns, rows } = toRows(csv);
  return importRows(plant, {
    kind,
    rows,
    mapping: suggestMapping(kind, columns),
    today: "2026-12-05",
    newId: (prefix) => `${prefix}_${nextId++}`,
  });
}

describe("statistics", () => {
  it("matches published Fisher values", () => {
    // Fisher's tea-tasting table: 3 of 4 right.
    expect(fisherWorse({ bad: 3, good: 1 }, { bad: 1, good: 3 })).toBeCloseTo(0.2429, 4);
    expect(fisherDiffers({ bad: 3, good: 1 }, { bad: 1, good: 3 })).toBeCloseTo(0.4857, 4);
  });

  it("rounds exact halves to even, like the original service", () => {
    expect([round(0.5), round(1.5), round(2.5), round(12.25, 1)]).toEqual([0, 2, 2, 12.2]);
  });
});

describe("early warning", () => {
  const warning = findEarlyWarning(demo)!;

  it("finds the first day today's suspect stood out", () => {
    expect(warning.day).toBe("2026-11-27");
    expect(warning.suspect.factor_id).toBe("lot_al_09b");
    expect(warning.madeAfter).toEqual({ batches: 4, units: 615, value: 1141550 });
    const dayBefore = plantOn(demo, "2026-11-26");
    expect(findSuspect(analyzeRootCause(dayBefore).ranked_factors)).toBeUndefined();
  });

  it("stays silent without a suspect", () => {
    expect(findEarlyWarning(empty)).toBeUndefined();
    const allGood = { ...demo, inspections: demo.inspections.map((i) => ({ ...i, is_defective: false })) };
    expect(findEarlyWarning(allGood)).toBeUndefined();
  });
});

describe("changes", () => {
  const batch = (plant: Plant, id: string) => plant.batches.find((b) => b.id === id)!;

  it("holds only batches that are still in the plant", () => {
    const held = holdBatches(demo, ["bth_115", "bth_114"]);
    expect(batch(held, "bth_115")).toMatchObject({ dispatch_status: "quarantined", investigation_status: "under_investigation" });
    expect(batch(held, "bth_114").dispatch_status).toBe("dispatched");
    expect(batch(demo, "bth_115").dispatch_status).toBe("awaiting_dispatch");
    expect(batch(releaseBatch(held, "bth_115"), "bth_115").investigation_status).toBe("cleared_after_inspection");
  });

  it("quarantines a batch marked as defective", () => {
    expect(batch(setBatchStatus(demo, "bth_119", "verified_defect"), "bth_119").dispatch_status).toBe("quarantined");
    expect(() => setBatchStatus(demo, "gone", "verified_defect")).toThrow("no longer exists");
  });

  it("counts a saved inspection in the analysis", () => {
    const more = addInspection(demo, { ...demo.inspections[0], id: "new", batch_id: "bth_119", is_defective: true });
    const lot = analyzeRootCause(more).ranked_factors.find((f) => f.factor_id === "lot_al_09b")!;
    expect([lot.defective_count, lot.sample_size]).toEqual([19, 61]);
  });
});

describe("swap tests", () => {
  const conclude = (a: number, b: number) =>
    concludeExperiment(
      demo.experiments[0],
      { group_a_tested: 15, group_a_defects: a, group_b_tested: 15, group_b_defects: b },
      "2026-12-05T10:00:00"
    ).conclusion;

  it("names the likely cause only when the difference is clear", () => {
    expect(conclude(6, 0)).toContain("The material is the likely cause");
    expect(conclude(0, 6)).toContain("The machine is the likely cause");
    expect(conclude(3, 0)).toContain("leans towards the material");
    expect(conclude(1, 1)).toContain("No clear answer");
    expect(conclude(8, 8)).toContain("Both groups failed often");
    expect(() => conclude(16, 0)).toThrow("More parts failed than were tested");
  });
});

describe("what-if", () => {
  it("counts only unchecked parts still in the plant, and prices them", () => {
    const { metrics } = runScenario(demo, { action_type: "quarantine_lot", target_id: "lot_al_09b" }, "s1");
    expect(metrics).toMatchObject({
      affected_batches_count: 5,
      connected_products_count: 765,
      products_already_dispatched: 150,
      units_requiring_inspection: 615 - 48,
    });
    expect(() => runScenario(demo, { action_type: "machine_outage", target_id: "lot_al_09b" }, "s2")).toThrow();
  });
});

describe("spreadsheets", () => {
  it("survives quotes, line breaks, semicolons and Excel's opening mark", () => {
    const rows = [["a", 'say "hi"', "two\nlines"], ["1", "x,y", ""]];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
    expect(parseCsv("\uFEFFa;b\r\n1;2,5\r\n\r\n")).toEqual([["a", "b"], ["1", "2,5"]]);
  });

  it("never writes a cell that Excel would run", () => {
    expect(toCsv([["=HYPERLINK(1)", "+1", "-5", -5]])).toBe("'=HYPERLINK(1),'+1,'-5,-5");
  });

  it("reads dates the way they are written in India", () => {
    expect(["2026-12-04", "04/12/2026", "4-12-26", "4 Dec 2026", "2026-12-04T10:00"].map(parseDate)).toEqual(
      Array(5).fill("2026-12-04")
    );
    expect(["31/02/2026", "12/31/2026", "soon", ""].map(parseDate)).toEqual(Array(4).fill(undefined));
  });

  it("builds a whole plant from one inspection log", () => {
    const { plant, added, issues } = importCsv(
      empty,
      "log",
      'WO No,QC Result,Fault Type,Heat No,Vendor,M/C,Mfg Date,Qty\nW1,OK,,H7,Asha Metals,L1,1/12/2026,"1,200"\nW1,Reject,Crack,H7,Asha Metals,L1,1/12/2026,1200\nW2,ok,,H8,Asha Metals,L2,2/12/2026,50\nW2,maybe,,H8,Asha Metals,L2,2/12/2026,50'
    );
    expect(added).toBe(3);
    expect(issues).toEqual([{ row: 5, message: 'Result "maybe" is neither pass nor fail.', isDuplicate: false }]);
    expect(plant.batches.map((b) => [b.batch_code, b.quantity_produced, b.production_date])).toEqual([
      ["W1", 1200, "2026-12-01"],
      ["W2", 50, "2026-12-02"],
    ]);
    expect([plant.lots.length, plant.suppliers.length, plant.machines.length]).toEqual([2, 1, 2]);
    expect(plant.inspections.filter((i) => i.is_defective).map((i) => i.defect_category)).toEqual(["crack"]);
  });

  it("finds the same suspect after a round trip through Excel", () => {
    const { plant, added, issues } = importCsv(empty, "log", exportLog(demo));
    expect([added, issues.length]).toEqual([168, 0]);
    const before = findSuspect(analyzeRootCause(demo).ranked_factors)!;
    const after = findSuspect(analyzeRootCause(plant).ranked_factors)!;
    expect([after.defective_count, after.sample_size, after.p_value]).toEqual([before.defective_count, before.sample_size, before.p_value]);
  });

  it("skips parts already on record and explains unknown codes", () => {
    const again = importCsv(demo, "log", exportLog(demo));
    expect(again.added).toBe(0);
    expect(again.issues.every((i) => i.isDuplicate)).toBe(true);
    const { issues } = importCsv(demo, "batches", "batch,lot,machine\nB1,NOPE,MCH-CNC-01\n,LOT-AL7075-09A,MCH-CNC-01");
    expect(issues.map((i) => i.message)).toEqual(["Material lot NOPE is not on record.", "Batch number is missing."]);
  });

  it("offers a sample that imports cleanly", () => {
    for (const plant of [demo, empty]) expect(importCsv(plant, "log", sampleLog(plant, "2026-12-05")).issues).toEqual([]);
  });
});

describe("report and money", () => {
  it("lists the suspect and its batches", () => {
    const csv = reportToCsv(buildReport(demo));
    expect(csv).toContain("LOT-AL7075-09B");
    expect(csv).toContain("BTH-2026-115");
    expect(buildReport(empty).investigation.title).toBe("Plant quality report");
  });

  it("writes rupees the Indian way", () => {
    expect([rupees(1141550), roughRupees(1141550), roughRupees(25000000), roughRupees(950)]).toEqual([
      "₹11,41,550",
      "₹11.4 lakh",
      "₹2.5 crore",
      "₹950",
    ]);
  });
});

it("moves demo dates so that the last inspection was yesterday", () => {
  const moved = moveToPresent(demo, "2027-03-10");
  expect(moved.inspections.at(-1)!.inspection_date).toBe("2027-03-09");
  expect(findEarlyWarning(moved)!.day).toBe("2027-03-03");
  expect(moved.batches[0].batch_code).toBe(demo.batches[0].batch_code);
});
