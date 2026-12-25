import { indexPlant } from "./plantIndex";
import { analyzeRootCause, type RankedFactor } from "./rootCause";
import { sum } from "./stats";
import type { Batch, Plant } from "./types";

export type SuspectKind = "material_lot" | "machine" | "supplier";

export interface Suspect extends RankedFactor {
  dimension: SuspectKind;
}

/** Most specific first: a bad lot says more than the supplier it came from. */
const KINDS: SuspectKind[] = ["material_lot", "machine", "supplier"];
const MIN_RELATIVE_RISK = 1.5;
const MAX_P_VALUE = 0.05;

/** The one source to check first, or nothing when the numbers do not single one out. */
export function findSuspect(factors: RankedFactor[]): Suspect | undefined {
  return KINDS.map((kind) => factors.find((f) => f.dimension === kind)).find(
    (f): f is Suspect => f !== undefined && f.relative_risk >= MIN_RELATIVE_RISK && f.p_value < MAX_P_VALUE
  );
}

export function batchesFrom(plant: Plant, { dimension, factor_id: id }: Pick<Suspect, "dimension" | "factor_id">): Batch[] {
  const index = indexPlant(plant);
  return plant.batches.filter((batch) => {
    if (dimension === "material_lot") return batch.material_lot_id === id;
    if (dimension === "machine") return batch.machine_id === id;
    return index.originOf(batch).supplier?.id === id;
  });
}

export const unitsAndValue = (batches: Batch[]) => ({
  batches: batches.length,
  units: sum(batches, (b) => b.quantity_produced),
  value: sum(batches, (b) => b.quantity_produced * b.unit_cost),
});

/** The plant's records as they stood at the end of a day. */
export const plantOn = (plant: Plant, day: string): Plant => ({
  ...plant,
  batches: plant.batches.filter((b) => b.production_date <= day),
  inspections: plant.inspections.filter((i) => i.inspection_date <= day),
});

export const productionDays = (plant: Plant): string[] =>
  [...new Set([...plant.batches.map((b) => b.production_date), ...plant.inspections.map((i) => i.inspection_date)])].sort();

export interface EarlyWarning {
  /** First day from which the data kept pointing at today's suspect. */
  day: string;
  suspect: Suspect;
  /** Made from the suspect after that day. */
  madeAfter: ReturnType<typeof unitsAndValue>;
}

/** Replays the records day by day to find how early today's suspect already stood out. */
export function findEarlyWarning(plant: Plant): EarlyWarning | undefined {
  let warning: { day: string; suspect: Suspect } | undefined;
  for (const day of productionDays(plant).reverse()) {
    const suspect = findSuspect(analyzeRootCause(plantOn(plant, day)).ranked_factors);
    if (!suspect || (warning && suspect.factor_id !== warning.suspect.factor_id)) break;
    warning = { day, suspect };
  }
  if (!warning) return undefined;
  const { day, suspect } = warning;
  return { day, suspect, madeAfter: unitsAndValue(batchesFrom(plant, suspect).filter((b) => b.production_date > day)) };
}
