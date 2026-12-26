import { daysBetween } from "./dates";
import { tally } from "./plantIndex";
import { percent, round, sum } from "./stats";
import type { Plant } from "./types";

export interface SavingsInput {
  partsPerMonth: number;
  defectPct: number;
  costPerPart: number;
  /** Share of the bad parts that an earlier warning could have prevented. A guess by the owner. */
  avoidablePct: number;
}

export function estimateSavings({ partsPerMonth, defectPct, costPerPart, avoidablePct }: SavingsInput) {
  const badParts = partsPerMonth * (defectPct / 100);
  const lost = badParts * costPerPart;
  return { badParts: round(badParts), lostPerMonth: lost, lostPerYear: lost * 12, savedPerYear: lost * 12 * (avoidablePct / 100) };
}

const DAYS_PER_MONTH = 30;

/** Starting values from the plant's own records, for the owner to correct. */
export function savingsFromRecords(plant: Plant): Omit<SavingsInput, "avoidablePct"> {
  const made = sum(plant.batches, (b) => b.quantity_produced);
  const priced = plant.batches.filter((b) => b.unit_cost > 0 && b.quantity_produced > 0);
  const pricedUnits = sum(priced, (b) => b.quantity_produced);
  const dates = plant.batches.map((b) => b.production_date).sort();
  const days = dates.length > 0 ? daysBetween(dates[0], dates[dates.length - 1]) + 1 : 0;
  const { total, defective } = tally(plant.inspections);
  return {
    partsPerMonth: days > 0 ? round((made / days) * DAYS_PER_MONTH) : 0,
    defectPct: percent(defective, total),
    costPerPart: pricedUnits > 0 ? round(sum(priced, (b) => b.unit_cost * b.quantity_produced) / pricedUnits) : 0,
  };
}
