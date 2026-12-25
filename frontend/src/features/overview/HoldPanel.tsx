"use client";

import { useState } from "react";
import Link from "next/link";
import { canHold, holdBatches, releaseBatch } from "@/engine/changes";
import { roughRupees } from "@/engine/money";
import { unitsAndValue } from "@/engine/suspect";
import type { Batch, DispatchStatus, Plant } from "@/engine/types";

const WHERE: Record<DispatchStatus, string> = {
  awaiting_dispatch: "Ready to ship",
  in_qc: "In quality check",
  quarantined: "On hold",
  dispatched: "Shipped",
};
/** Most urgent first: what could leave the plant next. */
const ORDER: DispatchStatus[] = ["awaiting_dispatch", "in_qc", "quarantined", "dispatched"];

interface HoldPanelProps {
  /** Name of the suspect, or null when the list is every batch still marked for a check. */
  source: string | null;
  batches: Batch[];
  onChange: (edit: (plant: Plant) => Plant) => Promise<unknown>;
}

/** Stops suspect stock from shipping, in one click. */
export function HoldPanel({ source, batches, onChange }: HoldPanelProps) {
  const [undo, setUndo] = useState<{ text: string; before: Batch[] } | null>(null);
  const rows = [...batches].sort((a, b) => ORDER.indexOf(a.dispatch_status) - ORDER.indexOf(b.dispatch_status));
  const holdable = rows.filter(canHold);
  const shipped = unitsAndValue(rows.filter((b) => b.dispatch_status === "dispatched"));
  const stoppable = unitsAndValue(holdable);

  const apply = async (text: string, changed: Batch[], edit: (plant: Plant) => Plant) => {
    await onChange(edit);
    setUndo({ text, before: changed });
  };
  const hold = (chosen: Batch[]) => {
    const what = chosen.length === 1 ? chosen[0].batch_code : `${chosen.length} batches`;
    return apply(`${what} on hold.`, chosen, (plant) => holdBatches(plant, chosen.map((b) => b.id)));
  };
  const revert = async () => {
    if (!undo) return;
    const before = new Map(undo.before.map((b) => [b.id, b]));
    await onChange((plant) => ({ ...plant, batches: plant.batches.map((b) => before.get(b.id) ?? b) }));
    setUndo(null);
  };

  return (
    <section aria-labelledby="hold-heading" className="qg-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <h3 id="hold-heading" className="qg-display text-xl">
            {holdable.length > 0 ? "Stop these before they ship" : "Suspect stock"}
          </h3>
          <p className="mt-1 text-sm text-muted">
            {source ? `Every batch made from ${source}.` : "Every batch marked for a check."}
            {shipped.units > 0 && ` ${shipped.units.toLocaleString("en-IN")} parts already shipped, so tell those customers.`}
          </p>
        </div>
        {holdable.length > 1 && (
          <button type="button" onClick={() => void hold(holdable)} className="qg-btn-signal px-4 py-2 text-sm">
            Hold all {holdable.length} ({roughRupees(stoppable.value)})
          </button>
        )}
      </div>

      <div role="status">
        {undo && (
          <p className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded bg-ok-wash px-3 py-2 text-sm">
            {undo.text}
            <button type="button" onClick={() => void revert()} className="cursor-pointer font-semibold text-link hover:underline">
              Undo
            </button>
          </p>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="py-6 text-sm text-muted">No batch needs holding right now.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {rows.map((batch) => (
            <li key={batch.id} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{batch.batch_code}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {batch.product_name}, {batch.quantity_produced.toLocaleString("en-IN")} parts
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className={`text-xs font-medium ${batch.dispatch_status === "awaiting_dispatch" ? "text-fault" : ""}`}>
                  {WHERE[batch.dispatch_status]}
                </span>
                {canHold(batch) && (
                  <button
                    type="button"
                    onClick={() => void hold([batch])}
                    aria-label={`Hold ${batch.batch_code}`}
                    className="qg-btn-quiet w-20 py-1.5 text-xs"
                  >
                    Hold
                  </button>
                )}
                {batch.dispatch_status === "quarantined" && (
                  <button
                    type="button"
                    onClick={() =>
                      void apply(`${batch.batch_code} cleared and ready to ship.`, [batch], (plant) => releaseBatch(plant, batch.id))
                    }
                    aria-label={`Clear ${batch.batch_code} after inspection`}
                    className="qg-btn-quiet w-20 py-1.5 text-xs"
                  >
                    Clear
                  </button>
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
    </section>
  );
}
