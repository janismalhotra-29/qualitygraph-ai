import type { Action, Batch, BatchStatus, Experiment, Inspection, Investigation, Plant, SavedScenario } from "./types";

/**
 * Every way to change a plant's records. A change is a function that returns a
 * new plant and says what it did, in words for the history. It never edits the
 * old plant, so the store can compare the two and undo the change.
 */
export type Change = (plant: Plant) => { plant: Plant; what: string };

const STATUS_WORDS: Record<BatchStatus, string> = {
  needs_inspection: "marked as needing inspection",
  potentially_affected: "marked as possibly affected",
  under_investigation: "put under investigation",
  verified_defect: "marked as defective and put on hold",
  cleared_after_inspection: "cleared after inspection",
};

const ACTION_WORDS: Record<string, string> = { pending: "reopened", in_progress: "started", verified: "marked as verified" };

function find<T extends { id: string }>(items: T[], id: string, what: string): T {
  const item = items.find((i) => i.id === id);
  if (!item) throw new Error(`This ${what} no longer exists. Reload the page.`);
  return item;
}

const swap = <T extends { id: string }>(items: T[], next: T): T[] =>
  items.map((item) => (item.id === next.id ? next : item));

export const setBatchStatus =
  (id: string, status: BatchStatus): Change =>
  (plant) => {
    const batch = find(plant.batches, id, "batch");
    const next: Batch = {
      ...batch,
      investigation_status: status,
      dispatch_status: status === "verified_defect" ? "quarantined" : batch.dispatch_status,
    };
    return {
      plant: { ...plant, batches: swap(plant.batches, next) },
      what: `${batch.batch_code} ${STATUS_WORDS[status]}`,
    };
  };

/** Shipped parts cannot be held; they need a customer trace. */
export const canHold = (batch: Batch) =>
  batch.dispatch_status === "awaiting_dispatch" || batch.dispatch_status === "in_qc";

/** Stops batches that are still in the plant from shipping. */
export const holdBatches =
  (ids: string[]): Change =>
  (plant) => {
    const held = plant.batches.filter((b) => ids.includes(b.id) && canHold(b));
    if (held.length === 0) throw new Error("These batches can no longer be held. They have shipped or are already on hold.");
    const hold = (batch: Batch): Batch => ({
      ...batch,
      dispatch_status: "quarantined",
      investigation_status: batch.investigation_status === "verified_defect" ? "verified_defect" : "under_investigation",
    });
    return {
      plant: { ...plant, batches: plant.batches.map((b) => (held.includes(b) ? hold(b) : b)) },
      what: `${held.length === 1 ? held[0].batch_code : `${held.length} batches`} on hold`,
    };
  };

/** `reason` is needed when the inspection was not completed, and stays in the history. */
export const releaseBatch =
  (id: string, reason?: string): Change =>
  (plant) => {
    const batch = find(plant.batches, id, "batch");
    const next: Batch = {
      ...batch,
      dispatch_status: "awaiting_dispatch",
      investigation_status: "cleared_after_inspection",
    };
    return { plant: { ...plant, batches: swap(plant.batches, next) }, what: `${batch.batch_code} cleared ${reason ? `without a complete check: ${reason}` : "and ready to ship"}` };
  };

export const addInspection =
  (inspection: Inspection): Change =>
  (plant) => ({
    plant: { ...plant, inspections: [...plant.inspections, inspection] },
    what: `Part ${inspection.product_code} saved as ${inspection.is_defective ? "defective" : "good"}`,
  });

export const addInvestigation =
  (investigation: Investigation): Change =>
  (plant) => ({
    plant: { ...plant, investigations: [...plant.investigations, investigation] },
    what: `Investigation opened: ${investigation.title}`,
  });

export const addAction =
  (action: Action): Change =>
  (plant) => ({
    plant: { ...plant, actions: [...plant.actions, action] },
    what: `Action added for ${action.owner}: ${action.title}`,
  });

export const updateAction =
  (id: string, fields: Partial<Omit<Action, "id">>): Change =>
  (plant) => {
    const action = find(plant.actions, id, "action");
    const word = fields.status === undefined ? "updated" : (ACTION_WORDS[fields.status] ?? "updated");
    return {
      plant: { ...plant, actions: swap(plant.actions, { ...action, ...fields }) },
      what: `Action ${word}: ${action.title}`,
    };
  };

export const addExperiment =
  (experiment: Experiment): Change =>
  (plant) => ({
    plant: { ...plant, experiments: [...plant.experiments, experiment] },
    what: `Test planned: ${experiment.title}`,
  });

export const updateExperiment =
  (id: string, update: (e: Experiment) => Experiment): Change =>
  (plant) => {
    const experiment = find(plant.experiments, id, "test");
    return {
      plant: { ...plant, experiments: swap(plant.experiments, update(experiment)) },
      what: `Test results saved: ${experiment.title}`,
    };
  };

export const addScenario =
  (scenario: SavedScenario & { name: string }): Change =>
  (plant) => ({
    plant: { ...plant, scenarios: [...plant.scenarios, scenario] },
    what: `What-if calculated: ${scenario.name}`,
  });
