"use client";

import { useState } from "react";
import Link from "next/link";
import { canHold, holdBatches, type Change } from "@/engine/changes";
import { roughRupees } from "@/engine/money";
import { unitsAndValue } from "@/engine/suspect";
import type { Batch, DispatchStatus, Plant } from "@/engine/types";
import { partCount } from "./summary";
import { ClearBatchDialog } from "./ClearBatchDialog";

const WHERE: Record<DispatchStatus, string> = {
  awaiting_dispatch: "Ready to ship",
  in_qc: "In quality check",
  quarantined: "On hold",
  dispatched: "Shipped",
};
/** Most urgent first: what could leave the plant next. */
const ORDER: DispatchStatus[] = ["awaiting_dispatch", "in_qc", "quarantined", "dispatched"];

const MAX_SHOWN = 8;

interface HoldPanelProps {
  /** Name of the suspect, or null when the list is every batch still marked for a check. */
  source: string | null;
  batches: Batch[];
  plant: Plant;
  onChange: (change: Change) => Promise<unknown>;
}

/** Stops suspect stock from shipping, in one click. */
export function HoldPanel({ source, batches, plant, onChange }: HoldPanelProps) {
  const [showAll, setShowAll] = useState(false);
  const rows = [...batches].sort((a, b) => ORDER.indexOf(a.dispatch_status) - ORDER.indexOf(b.dispatch_status));
  const holdable = rows.filter(canHold);
  const shipped = unitsAndValue(rows.filter((b) => b.dispatch_status === "dispatched"));
  const stoppable = unitsAndValue(holdable);

  const hold = (chosen: Batch[]) => void onChange(holdBatches(chosen.map((b) => b.id)));

  return (
    <section aria-labelledby="hold-heading" className="qg-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <h3 id="hold-heading" className="qg-display text-xl">
            {holdable.length > 0 ? "Stop these before they ship" : "Suspect stock"}
          </h3>
          <p className="mt-1 text-sm text-muted">
            {source ? `Every batch made from ${source}.` : "Every batch marked for a check."}
            {shipped.units > 0 && ` ${partCount(shipped.units)} already shipped, so tell those customers.`}
          </p>
        </div>
        {holdable.length > 1 && (
          <button type="button" onClick={() => hold(holdable)} className="qg-btn-signal px-4 py-2 text-sm">
            Hold all {holdable.length}
            {stoppable.value > 0 && ` (${roughRupees(stoppable.value)})`}
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="py-6 text-sm text-muted">No batch needs holding right now.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {(showAll ? rows : rows.slice(0, MAX_SHOWN)).map((batch) => (
            <li key={batch.id} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{batch.batch_code}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {batch.product_name}, {partCount(batch.quantity_produced)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className={`text-xs font-medium ${batch.dispatch_status === "awaiting_dispatch" ? "text-fault" : ""}`}>
                  {WHERE[batch.dispatch_status]}
                </span>
                {canHold(batch) && (
                  <button
                    type="button"
                    onClick={() => hold([batch])}
                    aria-label={`Hold ${batch.batch_code}`}
                    className="qg-btn-quiet w-20 py-1.5 text-xs"
                  >
                    Hold
                  </button>
                )}
                {batch.dispatch_status === "quarantined" && (
                  <ClearBatchDialog plant={plant} batch={batch} onChange={onChange} />
                )}
                {batch.dispatch_status === "dispatched" && (
                  <Link href="/impact" aria-label={`Trace ${batch.batch_code}`} className="w-20 text-center text-xs font-medium text-link hover:underline">
                    Trace
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {rows.length > MAX_SHOWN && (
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          className="mt-2 cursor-pointer text-sm font-medium text-link hover:underline"
        >
          {showAll ? "Show fewer" : `Show all ${rows.length} batches`}
        </button>
      )}
    </section>
  );
}
