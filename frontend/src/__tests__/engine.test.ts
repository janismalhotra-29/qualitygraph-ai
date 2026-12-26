import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addInspection, holdBatches, releaseBatch, setBatchStatus } from "@/engine/changes";
import { buildControlChart } from "@/engine/controlChart";
import { parseCsv, toCsv } from "@/engine/csv";
import { moveToPresent, parseDate } from "@/engine/dates";
import { concludeExperiment } from "@/engine/experiments";
import { exportLog, importRows, sampleLog, suggestMapping, type SheetKind, type SheetRow } from "@/engine/importer";
import { compare, undo } from "@/engine/history";
import { dailySummary, lotsWithDefects, supplierLetter } from "@/engine/messages";
import { chanceOfMissing, checkRelease, partsToCheck } from "@/engine/releaseCheck";
import { parseBackup, toBackup } from "@/engine/backup";
import { roughRupees, rupees } from "@/engine/money";
import { buildOverview } from "@/engine/overview";
import { materialOtherThanSteel } from "@/engine/detectorFit";
import { buildReport, reportToCsv } from "@/engine/report";
import { analyzeRootCause } from "@/engine/rootCause";
import { estimateSavings, savingsFromRecords } from "@/engine/savings";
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
    const held = holdBatches(["bth_115", "bth_114"])(demo).plant;
    expect(batch(held, "bth_115")).toMatchObject({ dispatch_status: "quarantined", investigation_status: "under_investigation" });
    expect(batch(held, "bth_114").dispatch_status).toBe("dispatched");
    expect(batch(demo, "bth_115").dispatch_status).toBe("awaiting_dispatch");
    expect(batch(releaseBatch("bth_115")(held).plant, "bth_115").investigation_status).toBe("cleared_after_inspection");
  });

  it("quarantines a batch marked as defective", () => {
    expect(batch(setBatchStatus("bth_119", "verified_defect")(demo).plant, "bth_119").dispatch_status).toBe("quarantined");
    expect(() => setBatchStatus("gone", "verified_defect")(demo)).toThrow("no longer exists");
  });

  it("counts a saved inspection in the analysis", () => {
    const more = addInspection({ ...demo.inspections[0], id: "new", batch_id: "bth_119", is_defective: true })(demo).plant;
    const lot = analyzeRootCause(more).ranked_factors.find((f) => f.factor_id === "lot_al_09b")!;
    expect([lot.defective_count, lot.sample_size]).toEqual([19, 61]);
  });
});

describe("false alarms", () => {
  /** A repeatable stand-in for chance (mulberry32). */
  function dice(seed: number) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /** Share of simulated plants in which something is accused. */
  function accused(rateOf: (batchId: string) => number, runs = 400) {
    const roll = dice(42);
    let count = 0;
    for (let i = 0; i < runs; i++) {
      const inspections = demo.inspections.map((x) => ({ ...x, is_defective: roll() < rateOf(x.batch_id) }));
      if (findSuspect(analyzeRootCause({ ...demo, inspections }).ranked_factors)) count += 1;
    }
    return count / runs;
  }

  it("rarely accuses anything in a healthy plant, and still finds a bad lot", () => {
    expect(accused(() => 0.05)).toBeLessThan(0.05);
    expect(accused(() => 0.1)).toBeLessThan(0.05);
    const bad = new Set(demo.batches.filter((b) => b.material_lot_id === "lot_al_09b").map((b) => b.id));
    expect(accused((id) => (bad.has(id) ? 0.3 : 0.045))).toBeGreaterThan(0.9);
  });
});

it("knows which batches the steel detector does not fit", () => {
  const other: Plant = JSON.parse(readFileSync("public/plants/fac_apex_castings.json", "utf8"));
  expect(demo.batches.map((b) => materialOtherThanSteel(demo, b)).filter(Boolean)).toEqual([]);
  expect(other.batches.map((b) => materialOtherThanSteel(other, b))).toEqual(["ADC12", "ADC12", "A356", "A356"]);
});

describe("undo", () => {
  const log = sampleLog(demo, "2026-12-05");
  const imported = () => importCsv(demo, "log", log).plant;

  it.each([
    ["a hold", () => holdBatches(["bth_115", "bth_116"])(demo).plant],
    ["a new inspection", () => addInspection({ ...demo.inspections[0], id: "new" })(demo).plant],
    ["an import that added batches and parts", imported],
  ])("puts everything back after %s", (_, change) => {
    const after = change();
    expect(after).not.toEqual(demo);
    // The history is saved as JSON-like data, so shared references are gone by then.
    const entry = structuredClone({ id: "1", at: "", what: "", undoneAt: null, earlier: compare(demo, after) });
    expect(undo(after, entry)).toEqual(demo);
  });

  it("says so instead of recording a hold that does nothing", () => {
    expect(() => holdBatches(["bth_114"])(demo)).toThrow("can no longer be held");
  });
});

describe("release check", () => {
  it("finds the smallest sample that is 95% sure, by the exact formula", () => {
    // 10 parts, none may be bad: 9 checked parts miss the bad one 1 time in 10, so all 10 are needed.
    expect(chanceOfMissing(10, 1, 9)).toBeCloseTo(0.1);
    expect(partsToCheck(10)).toBe(10);
    for (const size of [1, 7, 60, 180, 500, 10_000]) {
      const n = partsToCheck(size);
      const tooMany = Math.floor(size * 0.025) + 1;
      expect(chanceOfMissing(size, tooMany, n)).toBeLessThanOrEqual(0.05);
      if (n > 0) expect(chanceOfMissing(size, tooMany, n - 1)).toBeGreaterThan(0.05);
    }
    // Large batches approach the textbook 3 / 2.5% = 120.
    expect(partsToCheck(100_000)).toBeCloseTo(118, -1);
  });

  it("asks for more parts, for sorting, or lets the batch go", () => {
    const batch = demo.batches.find((b) => b.id === "bth_118")!;
    expect(checkRelease(demo, batch)).toMatchObject({ verdict: "sort_all", inspected: 12, remaining: 168 });
    const good = { ...demo, inspections: demo.inspections.map((i) => ({ ...i, is_defective: false })) };
    const { verdict, needed, remaining } = checkRelease(good, batch);
    expect([verdict, remaining]).toEqual(["inspect_more", needed - 12]);
    const enough = { ...good, inspections: Array.from({ length: needed }, () => ({ ...good.inspections[0], batch_id: batch.id })) };
    expect(checkRelease(enough, batch).verdict).toBe("ready");
    expect(checkRelease(good, { ...batch, quantity_produced: 0 }).verdict).toBe("unknown_size");
  });

  it("records why a batch was cleared early", () => {
    expect(releaseBatch("bth_118", "customer agreed")(demo).what).toContain("without a complete check: customer agreed");
  });
});

describe("backup", () => {
  const file = toBackup({ plant: demo, history: [] }, "2026-12-05T10:00:00");

  it("returns exactly what was saved", () => {
    expect(parseBackup(`\uFEFF${file}`)).toEqual({ plant: demo, history: [] });
  });

  it("refuses files that would break the app later", () => {
    const broken = (change: (f: any) => void) => { // eslint-disable-line @typescript-eslint/no-explicit-any
      const copy = JSON.parse(file);
      change(copy);
      return () => parseBackup(JSON.stringify(copy));
    };
    expect(() => parseBackup("hello")).toThrow("not a QualityGraph backup");
    expect(() => parseBackup("[]")).toThrow("not a QualityGraph backup");
    expect(broken((f) => (f.version = 9))).toThrow("another version");
    expect(broken((f) => delete f.plant.batches)).toThrow("damaged");
    expect(broken((f) => (f.plant.batches[3].quantity_produced = "many"))).toThrow("damaged");
    expect(broken((f) => (f.plant.inspections[0] = null))).toThrow("damaged");
    expect(broken((f) => (f.history = [{}]))).toThrow("damaged");
  });
});

describe("control chart", () => {
  const days = buildOverview(demo).defect_trend;

  it("leaves the suspect out of the normal rate and flags the days above the limit", () => {
    const suspect = findSuspect(analyzeRootCause(demo).ranked_factors);
    const chart = buildControlChart(days, suspect);
    // By hand: 5 of 108 parts, then 5/108 + 3 * sqrt(5/108 * 103/108 / 12).
    expect(chart.normal).toBe(4.6);
    expect(chart.points[0].limit).toBe(22.8);
    expect(chart.points.filter((p) => p.isAlarm).map((p) => p.date)).toEqual(["2026-11-27", "2026-11-28", "2026-12-01"]);
  });

  it("uses all parts without a suspect, and copes with no data", () => {
    expect(buildControlChart(days).normal).toBe(13.7);
    expect(buildControlChart([]).points).toEqual([]);
    const perfect = days.map((d) => ({ ...d, defective: 0 }));
    expect(buildControlChart(perfect).points.some((p) => p.isAlarm)).toBe(false);
  });
});

describe("messages", () => {
  it("writes the supplier letter from the records, without claiming a cause", () => {
    const [worst] = lotsWithDefects(demo);
    expect(worst).toMatchObject({ lotCode: "LOT-EN8-09B", standsOut: true });
    const { subject, body } = supplierLetter(demo, worst, "Asha Rao", "2026-12-05");
    expect(subject).toContain("LOT-EN8-09B");
    expect(body).toContain("18 of 60 inspected parts failed (30%). Parts from our other material fail at 4.6%.");
    expect(body).toContain("In total 765 parts");
    expect(body).toContain("by 12 December 2026");
    expect(body).toContain("The cause is not proven yet.");
    expect(body).toContain("Asha Rao");
  });

  it("leaves out what an imported plant does not know", () => {
    const { plant } = importCsv(empty, "log", "batch,result,lot\nB1,fail,L1\nB2,ok,L2");
    const { body } = supplierLetter(plant, lotsWithDefects(plant)[0], "", "2026-12-05");
    expect(body).not.toMatch(/Not recorded|Invalid|undefined|₹0/);
    expect(body).toContain("[Your name]");
  });

  it("sums up the day, and changes once the stock is on hold", () => {
    expect(dailySummary(demo, "2026-12-05")).toContain("Do not ship: 3 batches, 435 parts");
    const held = holdBatches(["bth_115", "bth_116", "bth_119"])(demo).plant;
    expect(dailySummary(held, "2026-12-05")).toContain("Nothing from it is waiting to ship.");
    expect(dailySummary(empty, "2026-12-05")).toContain("No lot, machine or supplier stands out.");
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
    const { issues } = importCsv(demo, "batches", "batch,lot,machine\nB1,NOPE,MCH-CNC-01\n,LOT-EN8-09A,MCH-CNC-01");
    expect(issues.map((i) => i.message)).toEqual(["Material lot NOPE is not on record.", "Batch number is missing."]);
  });

  it("offers a sample that imports cleanly", () => {
    for (const plant of [demo, empty]) expect(importCsv(plant, "log", sampleLog(plant, "2026-12-05")).issues).toEqual([]);
  });
});

describe("cost of bad parts", () => {
  it("multiplies the owner's numbers, and starts from the records", () => {
    const result = estimateSavings({ partsPerMonth: 5000, defectPct: 4, costPerPart: 250, avoidablePct: 25 });
    expect(result).toEqual({ badParts: 200, lostPerMonth: 50_000, lostPerYear: 600_000, savedPerYear: 150_000 });
    const start = savingsFromRecords(demo);
    expect(start.defectPct).toBe(13.7);
    expect(start.partsPerMonth).toBeGreaterThan(0);
    expect(savingsFromRecords(empty)).toEqual({ partsPerMonth: 0, defectPct: 0, costPerPart: 0 });
  });
});

describe("report and money", () => {
  it("lists the suspect and its batches", () => {
    const csv = reportToCsv(buildReport(demo));
    expect(csv).toContain("LOT-EN8-09B");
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
