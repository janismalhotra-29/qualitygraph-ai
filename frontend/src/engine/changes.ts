import type { Action, Batch, BatchStatus, Experiment, Inspection, Investigation, Plant } from "./types";

/** Changes to a plant's records. Each returns a new plant and leaves the old one untouched. */

function replace<T extends { id: string }>(items: T[], id: string, change: (item: T) => T, what: string): T[] {
  if (!items.some((item) => item.id === id)) throw new Error(`This ${what} no longer exists. Reload the page.`);
  return items.map((item) => (item.id === id ? change(item) : item));
}

const mapBatch = (plant: Plant, id: string, change: (batch: Batch) => Batch): Plant => ({
  ...plant,
  batches: replace(plant.batches, id, change, "batch"),
});

export const setBatchStatus = (plant: Plant, id: string, status: BatchStatus): Plant =>
  mapBatch(plant, id, (batch) => ({
    ...batch,
    investigation_status: status,
    dispatch_status: status === "verified_defect" ? "quarantined" : batch.dispatch_status,
  }));

/** Shipped parts cannot be held; they need a customer trace. */
export const canHold = (batch: Batch) =>
  batch.dispatch_status === "awaiting_dispatch" || batch.dispatch_status === "in_qc";

/** Stops batches that are still in the plant from shipping. */
export const holdBatches = (plant: Plant, ids: string[]): Plant => ({
  ...plant,
  batches: plant.batches.map((batch) =>
    ids.includes(batch.id) && canHold(batch)
      ? {
          ...batch,
          dispatch_status: "quarantined",
          investigation_status:
            batch.investigation_status === "verified_defect" ? "verified_defect" : "under_investigation",
        }
      : batch
  ),
});

export const releaseBatch = (plant: Plant, id: string): Plant =>
  mapBatch(plant, id, (batch) => ({
    ...batch,
    dispatch_status: "awaiting_dispatch",
    investigation_status: "cleared_after_inspection",
  }));

export const addInspection = (plant: Plant, inspection: Inspection): Plant => ({
  ...plant,
  inspections: [...plant.inspections, inspection],
});

export const addInvestigation = (plant: Plant, investigation: Investigation): Plant => ({
  ...plant,
  investigations: [...plant.investigations, investigation],
});

export const addAction = (plant: Plant, action: Action): Plant => ({ ...plant, actions: [...plant.actions, action] });

export const updateAction = (plant: Plant, id: string, fields: Partial<Omit<Action, "id">>): Plant => ({
  ...plant,
  actions: replace(plant.actions, id, (action) => ({ ...action, ...fields }), "action"),
});

export const addExperiment = (plant: Plant, experiment: Experiment): Plant => ({
  ...plant,
  experiments: [...plant.experiments, experiment],
});

export const updateExperiment = (plant: Plant, id: string, change: (e: Experiment) => Experiment): Plant => ({
  ...plant,
  experiments: replace(plant.experiments, id, change, "test"),
});
