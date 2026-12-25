import { indexPlant, tally } from "./plantIndex";
import type { Batch, Plant } from "./types";

/**
 * How many parts to inspect before a batch may ship. This is zero-acceptance
 * sampling: the sample is large enough that a batch with too many bad parts
 * would very likely show at least one of them. It assumes parts are picked at
 * random from the whole batch.
 */

/** A batch may ship when at most this share of it could be bad. */
export const DEFAULT_ALLOWED_PCT = 2.5;
/** How sure the check must be. */
export const CONFIDENCE_PCT = 95;

/** Chance that a random sample misses every bad part in the batch. */
export function chanceOfMissing(batchSize: number, badParts: number, sample: number): number {
  let chance = 1;
  for (let i = 0; i < sample; i++) chance *= Math.max(0, batchSize - badParts - i) / (batchSize - i);
  return chance;
}

/** Smallest random sample that, with no bad part in it, clears the batch. */
export function partsToCheck(batchSize: number, allowedPct = DEFAULT_ALLOWED_PCT): number {
  // The mildest batch that must still be caught has one bad part too many.
  const tooMany = Math.floor((batchSize * allowedPct) / 100) + 1;
  const risk = 1 - CONFIDENCE_PCT / 100;
  let chance = 1;
  for (let sample = 0; sample < batchSize; sample++) {
    if (chance <= risk) return sample;
    chance *= Math.max(0, batchSize - tooMany - sample) / (batchSize - sample);
  }
  return batchSize;
}

export interface ReleaseCheck {
  verdict: "ready" | "inspect_more" | "sort_all" | "unknown_size";
  inspected: number;
  defective: number;
  needed: number;
  /** Parts still to inspect before the batch may ship. */
  remaining: number;
}

export function checkRelease(plant: Plant, batch: Batch): ReleaseCheck {
  const { total: inspected, defective } = tally(indexPlant(plant).inspectionsOf(batch));
  const size = batch.quantity_produced;
  if (size <= 0) return { verdict: "unknown_size", inspected, defective, needed: 0, remaining: 0 };
  if (defective > 0) {
    // A sample with a bad part in it proves nothing good, so only sorting every part helps.
    const remaining = Math.max(0, size - inspected);
    return { verdict: remaining > 0 ? "sort_all" : "ready", inspected, defective, needed: size, remaining };
  }
  const needed = partsToCheck(size);
  const remaining = Math.max(0, needed - inspected);
  return { verdict: remaining > 0 ? "inspect_more" : "ready", inspected, defective, needed, remaining };
}
