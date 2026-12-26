import { groupBy, indexPlant } from "./plantIndex";
import { percent, sum } from "./stats";
import type { Plant } from "./types";

/** Fewer parts than this per reading say too little. */
const MIN_PARTS = 30;
const CLEAR = 0.01;
const POSSIBLE = 0.05;

interface Measured {
  value: number;
  isBad: boolean;
  machine: string;
  batch: string;
}

export interface Band {
  from: number;
  to: number;
  total: number;
  defective: number;
  ratePct: number;
}

export interface ReadingLink {
  name: string;
  parts: number;
  /** Which end of the scale has more bad parts. */
  worseWhen: "low" | "high";
  /** Chance of a difference this big by luck, already corrected for the number of readings compared. */
  chance: number;
  strength: "Clear link" | "Possible link" | "No clear link";
  /** Low, middle and high values, with about the same number of parts in each. */
  bands: Band[];
}

/**
 * Finds the readings, such as speed or temperature, that differ between good and bad parts.
 *
 * Parts are only compared with others from the same machine (van Elteren's rank test). Otherwise a
 * bad machine that also runs slowly would make speed look guilty. Parts of one batch share their
 * settings and often their fate, so whole batches count as evidence, not single parts.
 */
export function compareReadings(plant: Plant): ReadingLink[] {
  const { batches } = indexPlant(plant);
  const byName = new Map<string, Measured[]>();
  for (const { readings, is_defective: isBad, batch_id } of plant.inspections) {
    const machine = batches.get(batch_id)?.machine_id ?? "";
    for (const [name, value] of Object.entries(readings ?? {})) {
      const measured = byName.get(name) ?? [];
      measured.push({ value, isBad, machine, batch: batch_id });
      byName.set(name, measured);
    }
  }

  const usable = [...byName].filter(([, parts]) => parts.length >= MIN_PARTS);
  return usable
    .map(([name, parts]): ReadingLink => {
      const z = rankDifference(parts);
      const chance = Math.min(1, twoSided(z) * usable.length);
      return {
        name,
        parts: parts.length,
        worseWhen: z < 0 ? "low" : "high",
        chance,
        strength: chance < CLEAR ? "Clear link" : chance < POSSIBLE ? "Possible link" : "No clear link",
        bands: thirds(parts),
      };
    })
    .sort((a, b) => a.chance - b.chance);
}

/** Above zero when bad parts have higher values than good ones from the same machine. A z-score. */
export function rankDifference(parts: Measured[]): number {
  let difference = 0;
  let variance = 0;
  const byBatch = new Map<string, number>();
  for (const group of groupBy(parts, (p) => p.machine).values()) {
    const n = group.length;
    const badShare = group.filter((p) => p.isBad).length / n;
    if (badShare === 0 || badShare === 1) continue;
    const middle = (n + 1) / 2;
    let spread = 0;
    for (const { part, rank } of ranked(group)) {
      const pull = ((Number(part.isBad) - badShare) * (rank - middle)) / (n + 1);
      difference += pull;
      spread += (rank - middle) ** 2;
      byBatch.set(part.batch, (byBatch.get(part.batch) ?? 0) + pull);
    }
    variance += (badShare * (1 - badShare) * n * spread) / (n - 1) / (n + 1) ** 2;
  }
  // Single parts and whole batches give two answers to how much luck can do. The larger one is used.
  const betweenBatches = sum(byBatch.values(), (pull) => pull ** 2);
  const luck = Math.sqrt(Math.max(variance, betweenBatches));
  return luck > 0 ? difference / luck : 0;
}

/** Ranks from low to high. Equal values share the average of their ranks. */
function ranked(group: Measured[]): Array<{ part: Measured; rank: number }> {
  const sorted = [...group].sort((a, b) => a.value - b.value);
  const result: Array<{ part: Measured; rank: number }> = [];
  for (let start = 0; start < sorted.length; ) {
    let end = start;
    while (end < sorted.length && sorted[end].value === sorted[start].value) end++;
    for (const part of sorted.slice(start, end)) result.push({ part, rank: (start + end + 1) / 2 });
    start = end;
  }
  return result;
}

/** Chance of a z-score at least this far from zero (Abramowitz and Stegun 7.1.26). */
export function twoSided(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const series = [1.061405429, -1.453152027, 1.421413741, -0.284496736, 0.254829592].reduce((sum, c) => (sum + c) * t, 0);
  return Math.min(1, series * Math.exp(-x * x));
}

/** Equal values stay together, so there can be fewer than three groups. */
function thirds(parts: Measured[]): Band[] {
  const values = parts.map((p) => p.value).sort((a, b) => a - b);
  const cuts = [values[Math.floor(values.length / 3)], values[Math.floor((values.length * 2) / 3)]];
  return [...groupBy(parts, ({ value }) => cuts.filter((cut) => value >= cut).length)]
    .sort(([a], [b]) => a - b)
    .map(([, group]) => {
      const defective = group.filter((p) => p.isBad).length;
      const own = group.map((p) => p.value);
      return {
        from: own.reduce((a, b) => Math.min(a, b)),
        to: own.reduce((a, b) => Math.max(a, b)),
        total: group.length,
        defective,
        ratePct: percent(defective, group.length),
      };
    });
}
