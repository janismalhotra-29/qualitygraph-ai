import { moveToPresent, today } from "@/engine/dates";
import type { Factory, Plant } from "@/engine/types";
import { deviceStorage } from "./deviceStorage";

/**
 * The plants' records. They live in this browser, so nothing needs a server and
 * no factory data leaves the device. Demo plants start from public/plants.
 */

interface StoredPlant {
  plant: Plant;
  /** Demo plants only: the day the demo dates were moved to. */
  datedOn: string;
  isEdited: boolean;
}

const DEMO_PLANTS = ["fac_precision_forge", "fac_apex_castings"];

const loaded = new Map<string, Promise<StoredPlant>>();
const listeners = new Set<() => void>();
let savesToDevice = true;

export const isSavingToDevice = () => savesToDevice;

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Tells this browser's other tabs to read the records again. */
const otherTabs = typeof BroadcastChannel === "undefined" ? undefined : new BroadcastChannel("qualitygraph");
otherTabs?.addEventListener("message", () => {
  loaded.clear();
  listeners.forEach((listener) => listener());
});

/** Storage can be blocked or full. The app then keeps working and says that changes will not last. */
async function orWithoutStorage<T>(access: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await access();
  } catch {
    savesToDevice = false;
    return fallback;
  }
}

async function readDemo(id: string): Promise<StoredPlant> {
  const response = await fetch(`/plants/${encodeURIComponent(id)}.json`);
  if (!response.ok) throw new Error("This plant could not be found.");
  const datedOn = today();
  return { plant: moveToPresent(await response.json(), datedOn), datedOn, isEdited: false };
}

async function read(id: string): Promise<StoredPlant> {
  const stored = await orWithoutStorage(() => deviceStorage.get<StoredPlant>(id), undefined);
  if (stored?.isEdited) return stored;
  if (DEMO_PLANTS.includes(id)) return readDemo(id);
  throw new Error("This plant could not be found.");
}

function load(id: string): Promise<StoredPlant> {
  let entry = loaded.get(id);
  if (!entry) {
    entry = read(id);
    loaded.set(id, entry);
    // A failed download must not be remembered.
    entry.catch(() => loaded.delete(id));
  }
  return entry;
}

export const getPlant = async (id: string): Promise<Plant> => (await load(id)).plant;

async function save(id: string, entry: StoredPlant) {
  loaded.set(id, Promise.resolve(entry));
  await orWithoutStorage(() => deviceStorage.set(id, entry), undefined);
  announce();
}

function announce() {
  listeners.forEach((listener) => listener());
  otherTabs?.postMessage("changed");
}

/** One change at a time, so two quick clicks cannot overwrite each other. */
let queue: Promise<unknown> = Promise.resolve();

export function changePlant(id: string, change: (plant: Plant) => Plant): Promise<Plant> {
  const result = queue.then(async () => {
    const entry = await load(id);
    const plant = change(entry.plant);
    await save(id, { ...entry, plant, isEdited: true });
    return plant;
  });
  queue = result.catch(() => undefined);
  return result;
}

export async function listPlants(): Promise<Factory[]> {
  const saved = await orWithoutStorage(() => deviceStorage.keys(), []);
  const ids = new Set([...DEMO_PLANTS, ...saved, ...loaded.keys()]);
  return Promise.all([...ids].map(async (id) => (await getPlant(id)).factory));
}

/** Starts a plant without records, ready for an import. */
export async function createPlant(details: Pick<Factory, "name" | "industry" | "location">): Promise<Factory> {
  const factory: Factory = { id: newId("plant"), ...details, is_demo: false };
  await save(factory.id, {
    plant: {
      factory,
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
    },
    datedOn: today(),
    isEdited: true,
  });
  return factory;
}

/** Puts a demo plant back to how it started, or deletes one of the user's own. */
export async function removeChanges(id: string): Promise<void> {
  loaded.delete(id);
  await orWithoutStorage(() => deviceStorage.delete(id), undefined);
  announce();
}

export const resetDemoPlants = async () => {
  for (const id of DEMO_PLANTS) await removeChanges(id);
};

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
