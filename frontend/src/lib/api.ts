import { traceBlastRadius, type SourceType } from "@/engine/blastRadius";
import * as changes from "@/engine/changes";
import { daysBetween, moveDates, today } from "@/engine/dates";
import { concludeExperiment, planExperiment, type ExperimentOutcome, type ExperimentRequest } from "@/engine/experiments";
import { buildGraph } from "@/engine/graph";
import { findAffectedBatches } from "@/engine/impact";
import { describePlant, listInspections } from "@/engine/inspections";
import { buildOverview } from "@/engine/overview";
import { rankInvestigations } from "@/engine/plantIndex";
import { buildReport } from "@/engine/report";
import { analyzeRootCause } from "@/engine/rootCause";
import { runScenario, type ScenarioRequest } from "@/engine/scenarios";
import type { Action, BatchStatus, Investigation, Plant } from "@/engine/types";
import { changePlant, getPlant, listPlants, newId } from "./plantStore";

/**
 * Answers the pages' requests from the plant records on this device. Requests
 * look like web requests, so a shared company server can take over later by
 * replacing `apiFetch` alone.
 */

const MEDIA = "/api/media/demo/";

/** Address of a photo: one that ships with the demo, or one saved with an inspection. */
export function mediaUrl(path?: string | null): string {
  if (!path) return "";
  return path.startsWith(MEDIA) ? `/plants/media/${path.slice(MEDIA.length)}` : path;
}

type Answer = (plant: Plant, query: URLSearchParams, id: string) => unknown;
type Change<Body> = (plant: Plant, body: Body, id: string) => { plant: Plant; answer: unknown };

const READS: Array<[RegExp, Answer]> = [
  [/^\/api\/factory\/([^/]+)\/context$/, describePlant],
  [/^\/api\/dashboard\/overview$/, buildOverview],
  [/^\/api\/analytics\/root-cause$/, (plant, q) => analyzeRootCause(plant, q.get("defect_category") ?? "all")],
  [
    /^\/api\/inspections$/,
    (plant, q) =>
      listInspections(plant, {
        search: q.get("search") ?? undefined,
        category: q.get("defect_category") ?? undefined,
        status: q.get("status") ?? undefined,
        sortBy: q.get("sort_by") ?? undefined,
        descending: q.get("sort_dir") !== "asc",
        page: Number(q.get("page") ?? 1),
        pageSize: Number(q.get("page_size") ?? 12),
      }),
  ],
  [
    /^\/api\/graph\/production$/,
    (plant, q) =>
      buildGraph(plant, {
        focusId: q.get("focus_node_id") ?? undefined,
        onlySuspicious: q.get("only_suspicious") === "true",
      }),
  ],
  [
    /^\/api\/impact\/batches$/,
    (plant, q) =>
      findAffectedBatches(plant, {
        lotId: q.get("lot_id") ?? undefined,
        machineId: q.get("machine_id") ?? undefined,
        supplierId: q.get("supplier_id") ?? undefined,
      }),
  ],
  [
    /^\/api\/blast-radius$/,
    (plant, q) => traceBlastRadius(plant, q.get("source_type") as SourceType, q.get("source_id") ?? ""),
  ],
  [/^\/api\/reports\/investigation$/, (plant, q) => buildReport(plant, q.get("investigation_id") ?? undefined)],
  [/^\/api\/investigations$/, rankInvestigations],
  [/^\/api\/experiments$/, (plant) => [...plant.experiments].reverse()],
  [/^\/api\/scenarios$/, (plant) => [...plant.scenarios].reverse()],
];

const write = <Body>(method: string, path: RegExp, change: Change<Body>) => ({
  method,
  path,
  change: change as Change<unknown>,
});

const WRITES = [
  write<Partial<Action>>("PATCH", /^\/api\/actions\/([^/]+)$/, (plant, { status, notes }, id) => ({
    plant: changes.updateAction(plant, id, { ...(status && { status }), ...(notes && { notes }) }),
    answer: { id, status },
  })),
  write<Omit<Action, "id" | "status">>("POST", /^\/api\/actions$/, (plant, body) => {
    const action: Action = {
      id: newId("act"),
      investigation_id: body.investigation_id,
      title: body.title,
      owner: body.owner,
      due_date: body.due_date,
      action_type: body.action_type,
      notes: body.notes,
      status: "pending",
    };
    return { plant: changes.addAction(plant, action), answer: action };
  }),
  write<{ investigation_status: BatchStatus }>("PATCH", /^\/api\/batches\/([^/]+)\/status$/, (plant, body, id) => ({
    plant: changes.setBatchStatus(plant, id, body.investigation_status),
    answer: { batch_id: id, investigation_status: body.investigation_status },
  })),
  write<Pick<Investigation, "title" | "summary" | "priority" | "suspected_factor_type" | "suspected_factor_id">>(
    "POST",
    /^\/api\/investigations$/,
    (plant, body) => {
      const investigation: Investigation = {
        id: newId("inv"),
        title: body.title,
        summary: body.summary,
        priority: body.priority,
        suspected_factor_type: body.suspected_factor_type,
        suspected_factor_id: body.suspected_factor_id,
        status: "investigating",
        created_at: now(),
      };
      return { plant: changes.addInvestigation(plant, investigation), answer: investigation };
    }
  ),
  write<ExperimentRequest>("POST", /^\/api\/experiments\/generate$/, (plant, body) => {
    const experiment = planExperiment(plant, body, newId("exp"), now());
    return { plant: changes.addExperiment(plant, experiment), answer: experiment };
  }),
  write<ExperimentOutcome>("POST", /^\/api\/experiments\/([^/]+)\/outcome$/, (plant, body, id) => {
    const { group_a_tested, group_a_defects, group_b_tested, group_b_defects, outcome_notes } = body;
    const outcome = { group_a_tested, group_a_defects, group_b_tested, group_b_defects, outcome_notes };
    const next = changes.updateExperiment(plant, id, (e) => concludeExperiment(e, outcome, now()));
    return { plant: next, answer: next.experiments.find((e) => e.id === id) };
  }),
  write<ScenarioRequest>("POST", /^\/api\/scenarios\/run$/, (plant, body) => {
    const scenario = runScenario(plant, body, newId("scn"));
    return { plant: { ...plant, scenarios: [...plant.scenarios, scenario] }, answer: scenario };
  }),
];

const now = () => `${today()}T${new Date().toTimeString().slice(0, 8)}`;

const decodeId = (path: string, pattern: RegExp) => decodeURIComponent(path.match(pattern)?.[1] ?? "");

/** Similar-looking defects were compared once by an image model, for the demo photos only. */
async function readSimilarDefects(plant: Plant, path: string): Promise<unknown> {
  if (!plant.factory.is_demo) return [];
  const response = await fetch(`/plants/${encodeURIComponent(plant.factory.id)}.dna.json`);
  if (!response.ok) throw new Error("The defect comparison could not be loaded.");
  const saved = await response.json();
  if (!(path in saved)) throw new Error("No similar defects were compared for this photo.");
  // The plant's own dates were moved to the present; move these by as much.
  const { batch_id: id, production_date: savedDate } = saved.dated_by;
  const batch = plant.batches.find((b) => b.id === id);
  return batch ? moveDates(saved[path], daysBetween(savedDate, batch.production_date)) : saved[path];
}

async function respond(path: string, init?: RequestInit): Promise<unknown> {
  const { pathname, searchParams } = new URL(path, "http://device");
  const method = init?.method?.toUpperCase() ?? "GET";

  if (method === "GET") {
    if (pathname === "/api/factories") return listPlants();
    const read = READS.find(([pattern]) => pattern.test(pathname));
    const plantId = searchParams.get("factory_id") ?? decodeId(pathname, READS[0][0]);
    if (pathname.startsWith("/api/defect-dna")) return readSimilarDefects(await getPlant(plantId), pathname);
    if (read) return read[1](await getPlant(plantId), searchParams, plantId);
  } else {
    const route = WRITES.find((r) => r.method === method && r.path.test(pathname));
    if (route) {
      const { factory_id: plantId, ...body } = JSON.parse(String(init?.body));
      let answer: unknown;
      await changePlant(plantId, (plant) => {
        const result = route.change(plant, body, decodeId(pathname, route.path));
        answer = result.answer;
        return result.plant;
      });
      return answer;
    }
  }
  throw new Error(`Nothing answers ${method} ${pathname}.`);
}

export const apiFetch = async <T>(path: string, init?: RequestInit): Promise<T> => (await respond(path, init)) as T;
