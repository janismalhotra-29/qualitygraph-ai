import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "@/engine/csv";
import { exportLog, findReadings, importRows, suggestMapping, unknownResults } from "@/engine/importer";
import { findAffectedBatches } from "@/engine/impact";
import { batchesFrom, findEarlyWarning, findSuspect, plantOn, productionDays, replaySteps } from "@/engine/suspect";
import { buildPrintingPlant } from "@/engine/printingPlant";
import { findOneSidedRecords } from "@/engine/recordCheck";
import { compareReadings, twoSided } from "@/engine/readings";
import { analyzeRootCause } from "@/engine/rootCause";
import type { Plant } from "@/engine/types";

/**
 * The app against records it was not designed around: a real printing plant, 1990 to 1994.
 * The expected counts were taken from the file with a separate Python script.
 */
const csv = readFileSync("public/plants/printing-plant.csv", "utf8");
const plant = buildPrintingPlant(csv);
const [columns, ...cells] = parseCsv(csv);
const rows = cells.map((row) => Object.fromEntries(columns.map((name, i) => [name, row[i]])));

/** Every row of the file, also the last 66, which hold only bad jobs. */
const everyRow = () =>
  importRows(empty, {
    kind: "log",
    mapping: suggestMapping("log", columns),
    rows,
    today: "2026-12-26",
    newId,
    words: { band: true, noband: false },
  }).plant;

const empty: Plant = { ...plant, suppliers: [], machines: [], lots: [], batches: [], inspections: [] };
let next = 1;
const newId = (prefix: string) => `${prefix}_${next++}`;
const log = (sheet: Array<Record<string, string>>, into = empty) =>
  importRows(into, { kind: "log", mapping: suggestMapping("log", Object.keys(sheet[0])), rows: sheet, today: "2026-12-26", newId });

const suspectIn = (p: Plant) => findSuspect(analyzeRootCause(p).ranked_factors);
const machine = (p: Plant, code: string) => analyzeRootCause(p).ranked_factors.find((f) => f.dimension === "machine" && f.factor_label === code)!;

function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("a sheet from a real factory", () => {
  it("reads its dates and blanks, and asks what its result words mean", () => {
    expect(everyRow().inspections).toHaveLength(540);
    expect(plant.inspections[0].inspection_date).toBe("1991-01-08");
    expect(plant.suppliers.map((s) => s.name)).not.toContain("?");
    expect(unknownResults(rows, { result: "result" }).map(({ text, count }) => [text, count])).toEqual([["noband", 312], ["band", 228]]);
    expect(log(rows).added).toBe(0);
  });

  it("counts every part on the machine it was made on, also when a job ran on two", () => {
    const all = everyRow();
    const counts = ["802", "813", "815", "816", "821", "824", "827", "828"].map((code) => {
      const { defective_count, sample_size } = machine(all, code);
      return `${defective_count}/${sample_size}`;
    });
    expect(counts).toEqual(["20/62", "9/48", "58/89", "54/103", "45/77", "15/63", "18/59", "9/39"]);
  });

  it("keeps the supplier when the sheet has no lot numbers", () => {
    expect(plant.suppliers).toHaveLength(5);
    const canadian = analyzeRootCause(everyRow()).ranked_factors.find((f) => f.factor_label === "canadian")!;
    // 41 of 159 in the file, plus two blank rows of a job that is known to use this paper.
    expect([canadian.defective_count, canadian.sample_size]).toEqual([42, 161]);
  });

  it("splits a batch the same way when a sheet is imported in two halves", () => {
    const sheet = [
      { batch: "J1", machine: "A", result: "ok" },
      { batch: "J1", machine: "B", result: "bad" },
      { batch: "J1", machine: "", result: "ok" },
    ];
    const once = log(sheet);
    expect(once.split).toBe(1);
    expect(once.plant.batches.map((b) => [b.batch_code, b.quantity_produced])).toEqual([["J1", 2], ["J1 / B", 1]]);
    expect(log([sheet[1]], once.plant).plant.batches).toHaveLength(2);
  });

  it("exports measurements, so nothing is lost on the way to Excel", () => {
    expect(exportLog(plant).split("\n")[0]).toContain("press_speed");
  });
});

describe("what the app finds in it", () => {
  it("names the same machine from the first half that is worst in the second half", () => {
    const days = productionDays(plant);
    const middle = plant.inspections.map((i) => i.inspection_date).sort()[270];
    const early = plantOn(plant, middle);
    expect(days[0]).toBe("1990-03-30");
    const suspect = suspectIn(early)!;
    expect(suspect.factor_label).toBe("815");

    const lateParts = plant.inspections.filter((i) => i.inspection_date > middle);
    const from815 = new Set(batchesFrom(plant, suspect).map((b) => b.id));
    const rate = (parts: typeof lateParts) => parts.filter((p) => p.is_defective).length / parts.length;
    const others = rate(lateParts.filter((p) => !from815.has(p.batch_id)));
    expect(rate(lateParts.filter((p) => from815.has(p.batch_id)))).toBeGreaterThan(others * 1.4);
  });

  it("lists the batches of that machine as affected, not the whole plant", () => {
    const { affected_batches: affected, trace_criteria: focus } = findAffectedBatches(plant);
    expect(focus.focus_machine_code).toBe("815");
    expect(new Set(affected.map((b) => b.machine_code))).toEqual(new Set(["815"]));
  });

  it("shortens four years of replay without losing the warning", () => {
    const days = productionDays(plant);
    const { day } = findEarlyWarning(plant)!;
    const steps = replaySteps(days, day);
    expect(steps.length).toBeLessThanOrEqual(61);
    expect(steps).toContain(day);
    expect(steps.at(-1)).toBe(days.at(-1));
  });

  it("calls slow running a possible link, and nothing else", () => {
    const links = compareReadings(plant).filter((r) => r.strength !== "No clear link");
    expect(links.map((r) => [r.name, r.worseWhen, r.strength])).toEqual([["press_speed", "low", "Possible link"]]);
  });

  it("notices that good jobs were no longer written down, and leaves that stretch out", () => {
    expect(findOneSidedRecords(everyRow())).toEqual({ lastGood: "1991-11-24", parts: 66 });
    expect(plant.inspections).toHaveLength(474);
    expect(findOneSidedRecords(plant)).toBeUndefined();
  });

  it("rarely accuses anyone when the machines are shuffled between jobs", () => {
    const roll = dice(7);
    let accused = 0;
    const runs = 300;
    for (let run = 0; run < runs; run++) {
      const origins = plant.batches.map((b) => ({ machine_id: b.machine_id, supplier_id: b.supplier_id }));
      for (let i = origins.length - 1; i > 0; i--) {
        const j = Math.floor(roll() * (i + 1));
        [origins[i], origins[j]] = [origins[j], origins[i]];
      }
      if (suspectIn({ ...plant, batches: plant.batches.map((b, i) => ({ ...b, ...origins[i] })) })) accused += 1;
    }
    expect(accused / runs).toBeLessThan(0.07);
  });
});

describe("measurements", () => {
  it("does not blame a setting for a bad machine that happens to use it", () => {
    const roll = dice(3);
    const sheet = Array.from({ length: 400 }, (_, i) => {
      const isBadMachine = i % 2 === 0;
      return {
        batch: `B${i}`,
        machine: isBadMachine ? "A" : "B",
        speed: String((isBadMachine ? 50 : 100) + Math.floor(roll() * 10)),
        result: roll() < (isBadMachine ? 0.5 : 0.05) ? "bad" : "ok",
      };
    });
    const { plant: made } = importRows(empty, { kind: "log", mapping: suggestMapping("log", Object.keys(sheet[0])), rows: sheet, today: "2026-12-26", newId, readings: ["speed"] });
    expect(compareReadings(made)[0].strength).toBe("No clear link");
  });

  it("offers measurements, not numbers that only name things", () => {
    const sheet = Array.from({ length: 30 }, (_, i) => ({ job_no: String(i), roll_id: String(i), temp: `${20 + (i % 7)}`, note: "fine" }));
    expect(findReadings(Object.keys(sheet[0]), sheet, {})).toEqual(["temp"]);
  });

  it("matches the normal distribution", () => {
    expect(twoSided(1.96)).toBeCloseTo(0.05, 4);
    expect(twoSided(-2.5758)).toBeCloseTo(0.01, 4);
  });
});
