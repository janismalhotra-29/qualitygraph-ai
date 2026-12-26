import { indexPlant } from "./plantIndex";
import type { Batch, Plant } from "./types";

/** Common shop materials the detector never saw. Unknown names are not flagged. */
const NOT_STEEL = /alumin|\bal[- ]?\d|\badc ?\d|\ba3\d\d|brass|bronze|copper|zinc|zamak|titanium|cast iron|plastic|nylon|rubber/i;

/** The detector learned on steel only. Names the batch's material when it is something else. */
export function materialOtherThanSteel(plant: Plant, batch: Batch): string | undefined {
  const lot = indexPlant(plant).originOf(batch).lot;
  if (!lot || !NOT_STEEL.test(`${lot.material_type} ${lot.grade}`)) return undefined;
  return NOT_STEEL.test(lot.grade) ? lot.grade : lot.material_type;
}
