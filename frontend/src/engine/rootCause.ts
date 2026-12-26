import { groupBy, indexPlant, tally, type PlantIndex, type Tally } from "./plantIndex";
import { fisherWorse, percent, round, wilsonInterval } from "./stats";
import type { Batch, Inspection, Maintenance, Plant } from "./types";

/** Groups smaller than this are listed, but not judged. */
const MIN_SAMPLE = 5;

/** Checked in order; the first that fits wins. `lift` compares with the rest of the plant. */
const STRENGTHS = [
  { p: 0.001, lift: 1.8, label: "Strong link", score: 92 },
  { p: 0.01, lift: 1.4, label: "Clear link", score: 78 },
  { p: 0.05, lift: 1.2, label: "Possible link", score: 62 },
] as const;
const NOT_SIGNIFICANT = { label: "No clear link", score: 25 };

export type Dimension =
  | "supplier"
  | "material_lot"
  | "machine"
  | "shift"
  | "product_category"
  | "time_period"
  | "machine_x_lot";

/** What the import writes when a sheet has no such column. Not a group worth comparing. */
const NOT_RECORDED = "Not recorded";

const named = (code: string, name: string) => (code === name || name === NOT_RECORDED ? code : `${code} (${name})`);

interface Part {
  inspection: Inspection;
  batch: Batch;
  lotCode: string;
  machineCode: string;
}

interface FactorGroup {
  dimension: Dimension;
  id: string;
  label: string;
  parts: Part[];
}

export function analyzeRootCause(plant: Plant, defectCategory = "all") {
  const index = indexPlant(plant);
  const parts = plant.inspections.flatMap((inspection): Part[] => {
    const batch = index.batches.get(inspection.batch_id);
    if (!batch) return [];
    if (defectCategory !== "all" && inspection.is_defective && inspection.defect_category !== defectCategory) return [];
    const { lot, machine } = index.originOf(batch);
    return [{ inspection, batch, lotCode: lot?.lot_code ?? "", machineCode: machine?.machine_code ?? "" }];
  });
  const plantTally = tally(parts.map((p) => p.inspection));

  const byBatch = new Map([...groupBy(parts, (p) => p.batch.id)].map(([id, own]) => [id, tally(own.map((p) => p.inspection))]));
  const spread = spreadOf(byBatch.values());

  const ranked = [];
  const lowSample = [];
  for (const group of groupByFactor(parts, index)) {
    const { total, defective } = tally(group.parts.map((p) => p.inspection));
    const base = {
      dimension: group.dimension,
      factor_id: group.id,
      factor_label: group.label,
      sample_size: total,
      defective_count: defective,
      defect_rate_pct: percent(defective, total),
      confidence_interval_pct: wilsonInterval(defective, total),
    };
    if (total < MIN_SAMPLE) {
      lowSample.push({ ...base, note: "Fewer than 5 parts inspected, too few to judge." });
      continue;
    }

    const restTotal = plantTally.total - total;
    const restDefective = plantTally.defective - defective;
    const comparison = compare(defective, total, restDefective, restTotal);
    const rate = defective / total;
    const restRate = restTotal > 0 ? restDefective / restTotal : 0;
    const strength = STRENGTHS.find((s) => comparison.p < s.p && rate > restRate * s.lift) ?? NOT_SIGNIFICANT;
    const [low, high] = base.confidence_interval_pct;

    ranked.push({
      ...base,
      rest_of_plant_rate_pct: percent(restDefective, restTotal),
      baseline_rate_pct: percent(plantTally.defective, plantTally.total),
      relative_risk: round(comparison.relativeRisk, 2),
      odds_ratio: round(comparison.oddsRatio, 2),
      haldane_corrected: comparison.corrected,
      p_value: round(comparison.p, 6),
      cautious_p_value: allowForBatches(group, byBatch, spread, comparison.p),
      statistical_strength: strength.label,
      strength_score: strength.score,
      dominant_defect_modes: dominantDefects(group.parts),
      linked_batches: [...new Set(group.parts.map((p) => p.batch.batch_code))].sort(),
      evidence_summary:
        `${defective} of ${total} inspected parts defective (${(rate * 100).toFixed(1)}%, likely between ${low}% and ${high}%) ` +
        `against ${(restRate * 100).toFixed(1)}% across the rest of the plant.`,
      ...explain(group, plant.maintenance),
    });
  }

  ranked.sort(
    (a, b) => b.strength_score - a.strength_score || a.p_value - b.p_value || b.defect_rate_pct - a.defect_rate_pct
  );

  return {
    factory_id: plant.factory.id,
    total_inspections_analyzed: plantTally.total,
    total_defects: plantTally.defective,
    plant_baseline_defect_rate_pct: percent(plantTally.defective, plantTally.total),
    causation_notice:
      "These factors go together with defects. That does not prove they cause them: a bad lot and the machine it ran on " +
      "will both look guilty until a controlled test separates them.",
    ranked_factors: ranked,
    low_sample_factors: lowSample,
  };
}

export type RankedFactor = ReturnType<typeof analyzeRootCause>["ranked_factors"][number];

function groupByFactor(parts: Part[], index: PlantIndex): Iterable<FactorGroup> {
  const groups = new Map<string, FactorGroup>();
  const add = (dimension: Dimension, id: string, label: string, part: Part) => {
    const key = `${dimension}|${id}`;
    const group = groups.get(key);
    if (group) group.parts.push(part);
    else groups.set(key, { dimension, id, label, parts: [part] });
  };

  const dates = [...new Set(parts.map((p) => p.inspection.inspection_date))].sort();
  const middle = dates[Math.floor(dates.length / 2)];
  for (const part of parts) {
    const { batch, inspection } = part;
    const { lot, supplier, machine } = index.originOf(batch);
    if (supplier) add("supplier", supplier.id, named(supplier.supplier_code, supplier.name), part);
    if (lot) add("material_lot", lot.id, named(lot.lot_code, lot.grade), part);
    if (machine) add("machine", machine.id, named(machine.machine_code, machine.name), part);
    if (batch.shift !== NOT_RECORDED) add("shift", batch.shift, `${batch.shift} Shift`, part);
    if (batch.product_category !== NOT_RECORDED) add("product_category", batch.product_category, batch.product_category, part);
    if (inspection.inspection_date >= middle) add("time_period", "recent", `Since ${middle}`, part);
    else add("time_period", "early", `Before ${middle}`, part);
    if (lot && machine) {
      add("machine_x_lot", `${machine.id}__${lot.id}`, `${machine.machine_code} x ${lot.lot_code}`, part);
    }
  }
  return groups.values();
}

function compare(bad: number, total: number, restBad: number, restTotal: number) {
  if (restTotal <= 0) return { p: 1, oddsRatio: 1, relativeRisk: 1, corrected: false };
  const good = total - bad;
  const restGood = restTotal - restBad;
  const p = fisherWorse({ bad, good }, { bad: restBad, good: restGood });
  // Half a part is added to every cell only when an empty one would make the ratios infinite.
  const corrected = [bad, good, restBad, restGood].includes(0);
  const c = corrected ? 0.5 : 0;
  return {
    p,
    corrected,
    oddsRatio: ((bad + c) * (restGood + c)) / ((good + c) * (restBad + c)),
    relativeRisk: (bad + c) / (total + 2 * c) / ((restBad + c) / (restTotal + 2 * c)),
  };
}

interface BatchSpread extends Tally {
  batches: number;
  /** Sum of defective² / total over the batches. With the totals it gives the spread without a second pass. */
  squares: number;
}

function spreadOf(batches: Iterable<Tally>): BatchSpread {
  const spread = { batches: 0, total: 0, defective: 0, squares: 0 };
  for (const { total, defective } of batches) {
    spread.batches += 1;
    spread.total += total;
    spread.defective += defective;
    spread.squares += defective ** 2 / total;
  }
  return spread;
}

const without = (all: BatchSpread, part: BatchSpread): BatchSpread => ({
  batches: all.batches - part.batches,
  total: all.total - part.total,
  defective: all.defective - part.defective,
  squares: all.squares - part.squares,
});

/** How far the batches lie from their common rate, in units of what luck would give. */
function distance({ total, defective, squares }: BatchSpread): number {
  const rate = defective / total;
  return rate > 0 && rate < 1 ? (squares - rate * defective) / (rate * (1 - rate)) : 0;
}

/**
 * Parts of one batch tend to be good or bad together, so twelve parts from one batch say less than
 * twelve from different ones. This measures how much more the batches differ than luck allows
 * (quasi-binomial dispersion), shrinks the counts by that much and tests again.
 */
function allowForBatches(group: FactorGroup, byBatch: Map<string, Tally>, plant: BatchSpread, p: number): number {
  const own = [...groupBy(group.parts, (part) => part.batch.id)].map(([id, parts]) => ({
    all: byBatch.get(id)!,
    inside: tally(parts.map((part) => part.inspection)),
  }));
  const inside = spreadOf(own.map((b) => b.inside));
  const rest = without(plant, spreadOf(own.map((b) => b.all)));
  // A batch checked on two dates can lie partly outside the group.
  const leftOver = spreadOf(
    own
      .map(({ all, inside: part }) => ({ total: all.total - part.total, defective: all.defective - part.defective }))
      .filter((b) => b.total > 0)
  );
  const outside: BatchSpread = {
    batches: rest.batches + leftOver.batches,
    total: rest.total + leftOver.total,
    defective: rest.defective + leftOver.defective,
    squares: rest.squares + leftOver.squares,
  };
  const batches = inside.batches + outside.batches;
  if (outside.total <= 0 || batches <= 2) return p;

  const dispersion = (distance(inside) + distance(outside)) / (batches - 2);
  if (dispersion <= 1) return p;
  const shrink = (count: number) => Math.round(count / dispersion);
  const shrunk = fisherWorse(
    { bad: shrink(inside.defective), good: shrink(inside.total - inside.defective) },
    { bad: shrink(outside.defective), good: shrink(outside.total - outside.defective) }
  );
  return Math.max(p, shrunk);
}

/** Values with how often they occur, most common first. */
function count(values: string[]): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

function dominantDefects(parts: Part[]): string {
  const defects = parts.filter((p) => p.inspection.is_defective).map((p) => p.inspection.defect_category);
  const top = count(defects).slice(0, 3);
  return top.length ? top.map(([name, n]) => `${name} (${n})`).join(", ") : "None";
}

/** Other explanations to rule out, and how to check this one. */
function explain({ dimension, id, label, parts }: FactorGroup, maintenance: Maintenance[]) {
  const [machine] = count(parts.map((p) => p.machineCode));
  const [lot] = count(parts.map((p) => p.lotCode));
  const overlap = ([code, n]: [string, number], verb: string) =>
    `${round((n / parts.length) * 100)}% of these parts (${n} of ${parts.length}) ${verb} ${code}, so it could be the real cause.`;
  const alternatives: string[] = [];
  const steps: string[] = [];

  switch (dimension) {
    case "material_lot":
    case "supplier":
      if (machine) alternatives.push(overlap(machine, "ran on"));
      steps.push(`Inspect parts from ${label} made on two different machines.`);
      steps.push("Test the raw material itself, before any work is done on it.");
      break;
    case "machine": {
      if (lot) alternatives.push(overlap(lot, "used"));
      const latest = maintenance
        .filter((m) => m.machine_id === id)
        .sort((a, b) => a.maintenance_date.localeCompare(b.maintenance_date))
        .at(-1);
      if (latest) alternatives.push(`Latest maintenance note (${latest.maintenance_date}): ${latest.notes}`);
      steps.push(`Run a known good material lot on ${label} and compare with another machine.`);
      break;
    }
    case "shift":
      if (machine) alternatives.push(overlap(machine, "ran on"));
      alternatives.push("Temperature, coolant condition or which jobs were scheduled can also differ by shift.");
      steps.push("Compare tooling settings and coolant pressure logs between shifts.");
      break;
    case "machine_x_lot":
      alternatives.push("The two may add up, or a fixture may be clamping wrongly.");
      steps.push("Plan a controlled test that swaps the lot and the machine.");
      break;
    default:
      alternatives.push("Some products are harder to make or have tighter tolerances.");
      steps.push("Review tolerances and fixture alignment for this product.");
  }
  return { alternative_explanations: alternatives, suggested_verification_steps: steps };
}
