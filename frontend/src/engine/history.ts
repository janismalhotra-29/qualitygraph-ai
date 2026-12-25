import type { Plant } from "./types";

/** The parts of a plant that hold records. */
type Collection = Exclude<keyof Plant, "factory">;
type PlantRecord = Plant[Collection][number];

const COLLECTIONS: Collection[] = [
  "suppliers",
  "lots",
  "machines",
  "batches",
  "inspections",
  "maintenance",
  "investigations",
  "experiments",
  "actions",
  "scenarios",
];

/** How one record looked before a change. Null when the change added it. */
interface Earlier {
  collection: Collection;
  id: string;
  record: PlantRecord | null;
}

export interface HistoryEntry {
  id: string;
  at: string;
  what: string;
  /** Kept in the list after an undo, so the history never hides anything. */
  undoneAt: string | null;
  earlier: Earlier[];
}

/** Older entries are dropped, so the records do not grow forever. */
const MAX_ENTRIES = 300;

const idOf = (record: PlantRecord) => ("scenario_id" in record ? String(record.scenario_id) : String(record.id));

/** Lists what a change added or edited. Changes never delete records. */
export function compare(before: Plant, after: Plant): Earlier[] {
  return COLLECTIONS.flatMap((collection) => {
    // Untouched collections are shared between the two plants, which makes this cheap.
    if (before[collection] === after[collection]) return [];
    const known = new Map<string, PlantRecord>(before[collection].map((r) => [idOf(r), r]));
    return (after[collection] as PlantRecord[])
      .filter((record) => known.get(idOf(record)) !== record)
      .map((record) => ({ collection, id: idOf(record), record: known.get(idOf(record)) ?? null }));
  });
}

export const record = (history: HistoryEntry[], entry: HistoryEntry): HistoryEntry[] =>
  [...history, entry].slice(-MAX_ENTRIES);

/** Only the newest change can be undone, because older ones may have been built upon since. */
export const newestChange = (history: HistoryEntry[]): HistoryEntry | undefined =>
  history.findLast((entry) => entry.undoneAt === null);

export function undo(plant: Plant, entry: HistoryEntry): Plant {
  const next: Plant = { ...plant };
  for (const collection of COLLECTIONS) {
    const earlier = new Map(entry.earlier.filter((e) => e.collection === collection).map((e) => [e.id, e.record]));
    if (earlier.size === 0) continue;
    const restored = (plant[collection] as PlantRecord[]).flatMap((current) => {
      const before = earlier.get(idOf(current));
      if (before === undefined) return [current];
      return before === null ? [] : [before];
    });
    Object.assign(next, { [collection]: restored });
  }
  return next;
}
