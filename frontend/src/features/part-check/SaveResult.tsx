"use client";

import { useState } from "react";
import Link from "next/link";
import { addInspection, canHold, holdBatches } from "@/engine/changes";
import { today } from "@/engine/dates";
import type { Batch, Plant } from "@/engine/types";
import { readable } from "@/features/overview/summary";
import { newId } from "@/lib/plantStore";
import type { PhotoCheck } from "./detector";
import { toSavedPhotos } from "./savedPhoto";

/** The detector's six types, and others an inspector can see but it cannot. */
const DEFECT_TYPES = [
  "scratches",
  "pitting",
  "pitted_surface",
  "patches",
  "inclusion",
  "crazing",
  "rolled-in_scale",
  "cracks",
  "dents",
  "porosity",
  "other",
];

interface SaveResultProps {
  source: Blob;
  check: PhotoCheck;
  batch: Batch;
  onChange: (edit: (plant: Plant) => Plant) => Promise<Plant>;
}

/** The inspector, not the detector, decides what goes on record. */
export function SaveResult({ source, check, batch, onChange }: SaveResultProps) {
  const top = check.detections.at(0);
  const [defect, setDefect] = useState<string>(top?.label ?? DEFECT_TYPES[0]);
  const [inspector, setInspector] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState<{ failed: number; total: number } | null>(null);
  const [isHeld, setIsHeld] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (isDefective: boolean) => {
    setIsSaving(true);
    setError(null);
    try {
      const photos = await toSavedPhotos(source, check);
      const id = newId("insp");
      const plant = await onChange((current) =>
        addInspection(current, {
          id,
          product_code: `${batch.batch_code}-${id.slice(-4).toUpperCase()}`,
          batch_id: batch.id,
          product_category: batch.product_category,
          inspection_type: "Photo check",
          inspection_date: today(),
          is_defective: isDefective,
          defect_category: isDefective ? defect : "normal",
          confidence: isDefective && top?.label === defect ? top.confidence : null,
          prediction_source: "photo_check",
          model_version: "YOLOv8n NEU-DET",
          inspector_name: inspector.trim() || "Not recorded",
          image_path: photos.image,
          overlay_path: photos.overlay,
          notes: top
            ? `The detector marked ${readable(top.label)} (${Math.round(top.confidence * 100)}% sure).`
            : "The detector marked nothing.",
        })
      );
      const fromBatch = plant.inspections.filter((i) => i.batch_id === batch.id);
      setSaved({ total: fromBatch.length, failed: fromBatch.filter((i) => i.is_defective).length });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The result could not be saved.");
    } finally {
      setIsSaving(false);
    }
  };

  const hold = async () => {
    await onChange((plant) => holdBatches(plant, [batch.id]));
    setIsHeld(true);
  };

  if (saved) {
    return (
      <div role="status" className="rounded border border-ok-line bg-ok-wash p-4">
        <p className="text-base font-semibold">Saved to {batch.batch_code}</p>
        <p className="mt-1 text-sm">
          {saved.failed} of its {saved.total} inspected parts have now failed.
          {isHeld && " The batch is on hold and will not ship."}
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          {canHold(batch) && !isHeld && saved.failed > 0 && (
            <button type="button" onClick={() => void hold()} className="qg-btn-signal px-4 py-2 text-sm">
              Hold this batch
            </button>
          )}
          <Link href="/#dashboard" className="qg-btn-quiet px-4 py-2 text-sm">
            See the dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h3 className="text-base font-semibold">What is your decision?</h3>
      <p className="mt-0.5 text-sm text-muted">The detector only helps. You decide what goes on record.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Type of defect
          <select value={defect} onChange={(e) => setDefect(e.target.value)} className="qg-input mt-1 w-full px-3 py-2 text-sm">
            {DEFECT_TYPES.map((type) => (
              <option key={type} value={type}>
                {readable(type)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium">
          Your name <span className="font-normal text-muted">Optional</span>
          <input
            type="text"
            autoComplete="name"
            maxLength={60}
            value={inspector}
            onChange={(e) => setInspector(e.target.value)}
            className="qg-input mt-1 w-full px-3 py-2 text-sm"
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-fault">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" disabled={isSaving} onClick={() => void save(true)} className="qg-btn-signal px-5 py-2.5 text-sm disabled:opacity-60">
          Save as defective
        </button>
        <button type="button" disabled={isSaving} onClick={() => void save(false)} className="qg-btn-quiet px-5 py-2.5 text-sm disabled:opacity-60">
          Save as good
        </button>
      </div>
    </div>
  );
}
