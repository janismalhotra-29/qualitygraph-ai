import { tally } from "./plantIndex";
import type { Plant } from "./types";

const MIN_PARTS = 10;
/** How unlikely an unbroken run of bad parts must be before it is questioned. */
const MAX_CHANCE = 0.001;

export interface OneSidedRecords {
  /** The last day on which a good part was recorded. */
  lastGood: string;
  /** Parts recorded since then, all of them bad. */
  parts: number;
}

/**
 * Some factories stop writing down good parts. The defect rate then looks like 100%, and whatever ran
 * at that time looks guilty. This finds such a stretch at the end of the records.
 */
export function findOneSidedRecords(plant: Plant): OneSidedRecords | undefined {
  const lastGood = plant.inspections.reduce((max, i) => (!i.is_defective && i.inspection_date > max ? i.inspection_date : max), "");
  if (!lastGood) return undefined;
  const parts = plant.inspections.filter((i) => i.inspection_date > lastGood).length;
  const before = tally(plant.inspections.filter((i) => i.inspection_date <= lastGood));
  const chance = (before.defective / before.total) ** parts;
  return parts >= MIN_PARTS && chance < MAX_CHANCE ? { lastGood, parts } : undefined;
}
