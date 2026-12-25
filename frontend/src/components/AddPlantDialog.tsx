"use client";

import { useRef, useState } from "react";
import { useFactory } from "@/context/FactoryContext";
import { createPlant } from "@/lib/plantStore";

const FIELDS = [
  { id: "name", label: "Plant name", placeholder: "Sharma Engineering, Unit 1", required: true },
  { id: "industry", label: "What you make", placeholder: "CNC machined parts", required: false },
  { id: "location", label: "Where it is", placeholder: "Ludhiana", required: false },
] as const;

/** Starts an empty plant for the visitor's own records and switches to it. */
export function AddPlantDialog({ className, onAdded }: { className: string; onAdded?: () => void }) {
  const { setFactoryId } = useFactory();
  const dialog = useRef<HTMLDialogElement>(null);
  const [isSaving, setIsSaving] = useState(false);

  const add = async (form: HTMLFormElement) => {
    const data = new FormData(form);
    const text = (id: string) => String(data.get(id) ?? "").trim();
    if (!text("name")) return;
    setIsSaving(true);
    const factory = await createPlant({
      name: text("name"),
      industry: text("industry") || "Not recorded",
      location: text("location") || "Location not recorded",
    });
    setIsSaving(false);
    setFactoryId(factory.id);
    form.reset();
    dialog.current?.close();
    onAdded?.();
  };

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className={className}>
        Add your plant
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="add-plant-heading"
        className="m-auto w-[28rem] max-w-[calc(100vw-2rem)] rounded-md bg-white p-6 text-left text-ink shadow-2xl backdrop:bg-ink/60"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void add(e.currentTarget);
          }}
        >
          <h2 id="add-plant-heading" className="qg-display text-xl">
            Add your plant
          </h2>
          <p className="mt-1.5 text-sm text-muted">It starts empty. Your records stay in this browser and are not uploaded.</p>
          {FIELDS.map((field) => (
            <label key={field.id} className="mt-4 block text-sm font-medium">
              {field.label} {!field.required && <span className="font-normal text-muted">Optional</span>}
              <input
                name={field.id}
                required={field.required}
                maxLength={80}
                placeholder={field.placeholder}
                className="qg-input mt-1 w-full px-3 py-2 text-sm"
              />
            </label>
          ))}
          <div className="mt-6 flex justify-end gap-3">
            <button type="button" onClick={() => dialog.current?.close()} className="qg-btn-quiet px-4 py-2 text-sm">
              Cancel
            </button>
            <button type="submit" disabled={isSaving} className="qg-btn-signal px-4 py-2 text-sm disabled:opacity-60">
              Add plant
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
