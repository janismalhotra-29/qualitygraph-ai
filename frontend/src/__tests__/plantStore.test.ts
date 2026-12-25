import { beforeEach, expect, it, vi } from "vitest";
import { updateAction } from "@/engine/changes";
import { addDays, today } from "@/engine/dates";
import { servePublicFiles } from "./publicFiles";

const PLANT = "fac_precision_forge";

/** A minimal stand-in for the browser's database, which jsdom does not have. */
const disk = new Map<string, unknown>();
vi.mock("@/lib/deviceStorage", () => ({
  deviceStorage: {
    get: async (key: string) => structuredClone(disk.get(key)),
    keys: async () => [...disk.keys()],
    set: async (key: string, value: unknown) => void disk.set(key, structuredClone(value)),
    delete: async (key: string) => void disk.delete(key),
  },
}));

/** A new copy of the modules, as after closing and opening the browser. */
async function openApp() {
  vi.resetModules();
  return { store: await import("@/lib/plantStore"), api: await import("@/lib/api") };
}

beforeEach(() => {
  disk.clear();
  servePublicFiles();
});

it("opens the demo with recent dates", async () => {
  const { store } = await openApp();
  const plant = await store.getPlant(PLANT);
  expect(plant.inspections.at(-1)!.inspection_date).toBe(addDays(today(), -1));
});

it("keeps changes after the browser is closed, until the demo is started again", async () => {
  const first = await openApp();
  await first.api.apiFetch("/api/batches/bth_115/status", {
    method: "PATCH",
    body: JSON.stringify({ factory_id: PLANT, investigation_status: "verified_defect" }),
  });

  const second = await openApp();
  const status = async () => (await second.store.getPlant(PLANT)).batches.find((b) => b.id === "bth_115")!.dispatch_status;
  expect(await status()).toBe("quarantined");
  await second.store.resetDemoPlants();
  expect(await status()).toBe("awaiting_dispatch");
});

it("does not lose one of two changes made at the same moment", async () => {
  const { store } = await openApp();
  const rename = (from: string) =>
    store.changePlant(PLANT, updateAction(from, { owner: "Asha" }));
  await Promise.all([rename("act_f1_01"), rename("act_f1_02")]);
  const owners = (await store.getPlant(PLANT)).actions.map((a) => a.owner);
  expect(owners.filter((o) => o === "Asha")).toHaveLength(2);
});

it("undoes the newest change first, also after the browser was closed", async () => {
  const { store } = await openApp();
  await store.changePlant(PLANT, updateAction("act_f1_01", { owner: "Asha" }));
  await store.changePlant(PLANT, updateAction("act_f1_02", { owner: "Ravi" }));

  const later = (await openApp()).store;
  const { history, plant } = await later.getRecords(PLANT);
  const originalOwner = (await (await fetch(`/plants/${PLANT}.json`)).json()).actions[1].owner;
  expect(plant.actions[1].owner).toBe("Ravi");
  await expect(later.undoChange(PLANT, history[0].id)).rejects.toThrow("newest change first");
  await later.undoChange(PLANT, history[1].id);
  await later.undoChange(PLANT, history[0].id);
  const after = await later.getRecords(PLANT);
  expect(after.plant.actions[1].owner).toBe(originalOwner);
  expect(after.history.map((e) => e.undoneAt !== null)).toEqual([true, true]);
});

it("opens records saved before the history existed", async () => {
  const { store } = await openApp();
  disk.set(PLANT, { plant: await store.getPlant(PLANT), datedOn: today(), isEdited: true });
  expect((await (await openApp()).store.getRecords(PLANT)).history).toEqual([]);
});

it("a failed change is reported and does not block the next one", async () => {
  const { api } = await openApp();
  const update = (id: string) =>
    api.apiFetch(`/api/actions/${id}`, { method: "PATCH", body: JSON.stringify({ factory_id: PLANT, status: "verified" }) });
  await expect(update("gone")).rejects.toThrow("no longer exists");
  await expect(update("act_f1_01")).resolves.toMatchObject({ status: "verified" });
});

it("adds, lists and deletes the user's own plant", async () => {
  const { store } = await openApp();
  const mine = await store.createPlant({ name: "Sharma Engineering", industry: "CNC", location: "Ludhiana" });
  const reopened = (await openApp()).store;
  expect((await reopened.listPlants()).map((f) => f.name)).toContain("Sharma Engineering");
  await reopened.removeChanges(mine.id);
  expect((await reopened.listPlants()).map((f) => f.name)).not.toContain("Sharma Engineering");
});

it("restores a backup as a separate plant and never overwrites", async () => {
  const { store } = await openApp();
  const backup = await store.getRecords(PLANT);
  await store.changePlant(PLANT, updateAction("act_f1_01", { owner: "Asha" }));
  const restored = await store.restorePlant(backup);
  expect(restored.id).not.toBe(PLANT);
  expect((await store.getPlant(restored.id)).actions[0].owner).not.toBe("Asha");
  expect((await store.getPlant(PLANT)).actions[0].owner).toBe("Asha");
});

it("answers every request the pages make", async () => {
  const { api } = await openApp();
  const reads = [
    "/api/factories",
    `/api/factory/${PLANT}/context`,
    ...[
      "dashboard/overview", "analytics/root-cause", "inspections", "graph/production", "impact/batches",
      "reports/investigation", "investigations", "experiments", "scenarios", "defect-dna",
    ].map((path) => `/api/${path}?factory_id=${PLANT}`),
    `/api/blast-radius?factory_id=${PLANT}&source_type=machine&source_id=mch_cnc_b`,
  ];
  for (const path of reads) await expect(api.apiFetch(path), path).resolves.toBeTruthy();
  await expect(api.apiFetch("/api/unknown")).rejects.toThrow("Nothing answers");
});
