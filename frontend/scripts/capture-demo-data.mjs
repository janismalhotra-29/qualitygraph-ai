/**
 * Saves the demo plants' API answers to public/demo-data, so the site keeps
 * working while the server sleeps. Run it against a freshly reset local backend:
 *
 *   npm run capture-demo-data
 */
import { mkdir, writeFile } from "node:fs/promises";

const API = process.env.API_URL ?? "http://127.0.0.1:8000";
const OUT = new URL("../public/demo-data/", import.meta.url);

async function get(path) {
  const res = await fetch(API + path);
  if (!res.ok) throw new Error(`${path} answered ${res.status}`);
  return res.json();
}

async function allInspections(factoryId) {
  const items = [];
  for (let page = 1; ; page++) {
    const batch = await get(`/api/inspections?factory_id=${factoryId}&page_size=100&page=${page}`);
    items.push(...batch.items);
    if (page >= batch.total_pages) return items;
  }
}

async function capturePlant(factoryId) {
  const responses = {};
  const save = async (path) => (responses[path] = await get(path));
  const scope = `factory_id=${factoryId}`;

  const context = await save(`/api/factory/${factoryId}/context`);
  const overview = await save(`/api/dashboard/overview?${scope}`);
  for (const name of ["investigations", "experiments", "actions", "scenarios"]) await save(`/api/${name}?${scope}`);

  const categories = ["all", ...new Set([...overview.defect_distribution.map((d) => d.category), "cracks", "pitting", "scratches", "surface_defect", "dents"])];
  for (const c of categories) await save(`/api/analytics/root-cause?${scope}&defect_category=${c}`);
  for (const only of [false, true]) await save(`/api/graph/production?${scope}&only_suspicious=${only}`);

  for (const lot of ["", ...context.material_lots.map((l) => l.id)]) {
    for (const machine of ["", ...context.machines.map((m) => m.id)]) {
      await save(`/api/impact/batches?${scope}${lot && `&lot_id=${lot}`}${machine && `&machine_id=${machine}`}`);
    }
  }

  await save(`/api/reports/investigation?${scope}`);
  for (const inv of responses[`/api/investigations?${scope}`]) {
    await save(`/api/reports/investigation?${scope}&investigation_id=${inv.id}`);
  }

  const sources = [
    ...context.suppliers.map((s) => ["supplier", s.id]),
    ...context.material_lots.map((l) => ["material_lot", l.id]),
    ...context.batches.map((b) => ["production_batch", b.id]),
    ...context.machines.map((m) => ["machine", m.id]),
    ...["Night", "Swing", "Day"].map((shift) => ["shift", shift]),
  ];
  for (const [type, id] of sources) {
    // A shift that never ran at this plant has nothing to trace.
    await save(`/api/blast-radius?${scope}&source_type=${type}&source_id=${id}`).catch((err) => console.warn(String(err)));
  }
  for (const print of await save(`/api/defect-dna?${scope}`)) {
    await save(`/api/defect-dna/${print.inspection_id}/similar?${scope}`);
  }
  return { responses, inspections: await allInspections(factoryId) };
}

await mkdir(OUT, { recursive: true });
const factories = await get("/api/factories");
const shared = {
  "/api/factories": factories,
  "/api/vision/samples": await get("/api/vision/samples"),
  "/api/vision/model-status": await get("/api/vision/model-status"),
};
await writeFile(new URL("shared.json", OUT), JSON.stringify(shared));
for (const { id } of factories) {
  const json = JSON.stringify(await capturePlant(id));
  await writeFile(new URL(`${id}.json`, OUT), json);
  console.log(`${id}: ${Math.round(json.length / 1024)} KB`);
}
