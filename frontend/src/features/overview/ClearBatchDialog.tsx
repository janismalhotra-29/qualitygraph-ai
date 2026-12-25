"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { releaseBatch, type Change } from "@/engine/changes";
import { checkRelease, CONFIDENCE_PCT, DEFAULT_ALLOWED_PCT, type ReleaseCheck } from "@/engine/releaseCheck";
import type { Batch, Plant } from "@/engine/types";

interface ClearBatchDialogProps {
  plant: Plant;
  batch: Batch;
  onChange: (change: Change) => Promise<unknown>;
}

/** Lets a held batch go only after enough parts were inspected, or with a reason on record. */
export function ClearBatchDialog({ plant, batch, onChange }: ClearBatchDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const check = checkRelease(plant, batch);
  const isReady = check.verdict === "ready";
  const headingId = `clear-${batch.id}`;

  const clear = async () => {
    await onChange(releaseBatch(batch.id, isReady ? undefined : reason.trim()));
    dialog.current?.close();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-label={`Clear ${batch.batch_code} after inspection`}
        className="qg-btn-quiet w-20 py-1.5 text-xs"
      >
        Clear
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={headingId}
        className="m-auto w-[30rem] max-w-[calc(100vw-2rem)] rounded-md bg-white p-6 text-left text-ink shadow-2xl backdrop:bg-ink/60"
      >
        <h2 id={headingId} className="qg-display text-xl">
          {isReady ? `${batch.batch_code} can ship` : `${batch.batch_code} is not ready to ship`}
        </h2>
        <p className="mt-2 text-sm leading-relaxed">{explain(check, batch)}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void clear();
          }}
        >
          {!isReady && (
            <label className="mt-5 block border-t border-line pt-4 text-sm font-medium">
              Clear it anyway? Give a reason
              <input
                required
                pattern=".*\S.*"
                title="Write a reason"
                maxLength={160}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="qg-input mt-1 w-full px-3 py-2 text-sm"
              />
              <span className="mt-1 block text-xs font-normal text-muted">The reason stays in the change history.</span>
            </label>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <button type="button" onClick={() => dialog.current?.close()} className="qg-btn-quiet px-4 py-2 text-sm">
              Keep on hold
            </button>
            {!isReady && (
              <Link href="/studio" className="qg-btn-primary px-4 py-2 text-sm">
                Check parts
              </Link>
            )}
            <button type="submit" className={`${isReady ? "qg-btn-signal" : "qg-btn-quiet"} px-4 py-2 text-sm`}>
              {isReady ? "Clear batch" : "Clear anyway"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

function explain({ verdict, inspected, defective, needed, remaining }: ReleaseCheck, batch: Batch): string {
  switch (verdict) {
    case "unknown_size":
      return "The number of parts in this batch is not on record, so the app cannot say how many to inspect.";
    case "sort_all":
      return `${defective} of ${inspected} inspected parts failed. A sample can no longer clear this batch. Inspect the other ${remaining.toLocaleString("en-IN")} parts one by one and take out the bad ones.`;
    case "inspect_more":
      return `${inspected === 0 ? "No parts" : `${inspected} parts`} inspected so far and none failed. Pick ${remaining} more at random. If all ${needed} pass, you can be ${CONFIDENCE_PCT}% sure that no more than ${DEFAULT_ALLOWED_PCT}% of the batch is bad.`;
    case "ready":
      return defective > 0
        ? `All ${batch.quantity_produced.toLocaleString("en-IN")} parts were inspected. Make sure the ${defective} bad ones were taken out.`
        : `${inspected} parts were inspected and none failed. ${needed} were needed.`;
  }
}
