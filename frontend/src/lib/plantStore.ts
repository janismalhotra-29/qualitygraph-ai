import type { Backup } from "@/engine/backup";
import type { Change } from "@/engine/changes";
import { moveToPresent, today } from "@/engine/dates";
import { compare, newestChange, record, undo, type HistoryEntry } from "@/engine/history";
import { buildPrintingPlant, PRINTING_PLANT } from "@/engine/printingPlant";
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
  history: HistoryEntry[];
}

const DEMO_PLANTS = ["fac_precision_forge", "fac_apex_castings"];
const BUILT_IN = [...DEMO_PLANTS, PRINTING_PLANT.id];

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
  return { plant: moveToPresent(await response.json(), datedOn), datedOn, isEdited: false, history: [] };
}

/** Its dates are history, so they do not move like those of the demo plants. */
async function readPrintingPlant(): Promise<StoredPlant> {
  const response = await fetch("/plants/printing-plant.csv");
  if (!response.ok) throw new Error("This plant could not be found.");
  return { plant: buildPrintingPlant(await response.text()), datedOn: today(), isEdited: false, history: [] };
}

async function read(id: string): Promise<StoredPlant> {
  const stored = await orWithoutStorage(() => deviceStorage.get<StoredPlant>(id), undefined);
  // Records saved before there was a history do not have one.
  if (stored?.isEdited) return { ...stored, history: stored.history ?? [] };
  if (DEMO_PLANTS.includes(id)) return readDemo(id);
  if (id === PRINTING_PLANT.id) return readPrintingPlant();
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

export async function getRecords(id: string): Promise<Pick<StoredPlant, "plant" | "history">> {
  const { plant, history } = await load(id);
  return { plant, history };
}

async function save(id: string, entry: StoredPlant) {
  loaded.set(id, Promise.resolve(entry));
  await orWithoutStorage(() => deviceStorage.set(id, entry), undefined);
  announce();
}

/** Closing the page in the middle of a save would lose the change, so the browser asks first. */
let unsavedChanges = 0;
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (event) => {
    if (unsavedChanges > 0) event.preventDefault();
  });
}

function announce() {
  listeners.forEach((listener) => listener());
  otherTabs?.postMessage("changed");
}

/** The change this tab made last, so the app can confirm it and offer to undo it. */
export interface Notice {
  plantId: string;
  entry: HistoryEntry;
}
let notice: Notice | undefined;
export const getNotice = () => notice;

export function dismissNotice() {
  notice = undefined;
  listeners.forEach((listener) => listener());
}

/** One change at a time, so two quick clicks cannot overwrite each other. */
let queue: Promise<unknown> = Promise.resolve();

function inTurn<T>(task: () => Promise<T>): Promise<T> {
  unsavedChanges += 1;
  const result = queue.then(task).finally(() => {
    unsavedChanges -= 1;
  });
  queue = result.catch(() => undefined);
  return result;
}

/** The only way to change a plant. Every change is saved, listed in the history and can be undone. */
export const changePlant = (id: string, change: Change): Promise<Plant> =>
  inTurn(async () => {
    const stored = await load(id);
    const { plant, what } = change(stored.plant);
    const entry = { id: newId("chg"), at: now(), what, undoneAt: null, earlier: compare(stored.plant, plant) };
    notice = { plantId: id, entry };
    await save(id, { ...stored, plant, isEdited: true, history: record(stored.history, entry) });
    return plant;
  });

export const undoChange = (plantId: string, changeId: string): Promise<void> =>
  inTurn(async () => {
    const stored = await load(plantId);
    const entry = newestChange(stored.history);
    if (entry?.id !== changeId) throw new Error("Something changed since. Undo the newest change first.");
    const undone = { ...entry, undoneAt: now() };
    notice = { plantId, entry: undone };
    await save(plantId, {
      ...stored,
      plant: undo(stored.plant, entry),
      history: stored.history.map((e) => (e.id === changeId ? undone : e)),
    });
  });

export async function listPlants(): Promise<Factory[]> {
  const saved = await orWithoutStorage(() => deviceStorage.keys(), []);
  const ids = new Set([...BUILT_IN, ...saved, ...loaded.keys()]);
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
    history: [],
  });
  return factory;
}

/** Adds a plant from a backup. It never replaces a plant that is already here. */
export async function restorePlant({ plant, history }: Backup): Promise<Factory> {
  const taken = (await listPlants()).some((f) => f.id === plant.factory.id);
  const factory = taken
    ? { ...plant.factory, id: newId("plant"), name: `${plant.factory.name} (restored)` }
    : plant.factory;
  await save(factory.id, { plant: { ...plant, factory }, history, datedOn: today(), isEdited: true });
  return factory;
}

/** Built-in plants can be started again, but not deleted. */
export const isBuiltIn = (id: string) => BUILT_IN.includes(id);

/** Puts a demo plant back to how it started, or deletes one of the user's own. */
export async function removeChanges(id: string): Promise<void> {
  loaded.delete(id);
  notice = undefined;
  await orWithoutStorage(() => deviceStorage.delete(id), undefined);
  announce();
}

export const resetDemoPlants = async () => {
  for (const id of BUILT_IN) await removeChanges(id);
};

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().slice(0, 8)}`;

/** Local date and time, such as 2026-12-25T09:30:00. */
export const now = () => `${today()}T${new Date().toTimeString().slice(0, 8)}`;
