"use client";

import { useState } from "react";
import { chanceOfMissing, CONFIDENCE_PCT, DEFAULT_ALLOWED_PCT, partsToCheck } from "@/engine/releaseCheck";
import { usePlant } from "@/lib/usePlant";

const ALLOWED = [1, DEFAULT_ALLOWED_PCT, 5, 10];
const MAX_BATCH = 100_000;
/** What many small shops do today, for comparison. */
const HABIT = 5;

export default function HowManyPage() {
  const { plant } = usePlant();
  const [size, setSize] = useState("200");
  const [allowedPct, setAllowedPct] = useState(DEFAULT_ALLOWED_PCT);

  const batchSize = Number(size);
  const isValid = Number.isInteger(batchSize) && batchSize >= 1 && batchSize <= MAX_BATCH;
  const batches = [...(plant?.batches ?? [])]
    .filter((b) => b.quantity_produced > 0)
    .sort((a, b) => b.production_date.localeCompare(a.production_date));

  return (
    <div className="space-y-5">
      <div className="qg-page-header">
        <h1>How many to check</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Checking every part takes too long. Checking a few misses problems. This gives the smallest number you can rely on.
        </p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <section aria-label="Your batch" className="qg-panel space-y-4 p-5">
          <label className="block text-sm font-medium">
            Parts in the batch
            <input
              type="number"
              min={1}
              max={MAX_BATCH}
              step={1}
              value={size}
              onChange={(e) => setSize(e.target.value)}
              className="qg-input mt-1 w-full px-3 py-2 text-sm"
            />
          </label>
          {batches.length > 0 && (
            <label className="block text-sm font-medium">
              Or take one of your batches
              <select value="" onChange={(e) => setSize(e.target.value)} className="qg-input mt-1 w-full px-3 py-2 text-sm">
                <option value="">Choose a batch</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.quantity_produced}>
                    {b.batch_code}, {b.quantity_produced} parts
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block text-sm font-medium">
            Bad parts you can accept
            <select
              value={allowedPct}
              onChange={(e) => setAllowedPct(Number(e.target.value))}
              className="qg-input mt-1 w-full px-3 py-2 text-sm"
            >
              {ALLOWED.map((pct) => (
                <option key={pct} value={pct}>
                  Up to {pct}%
                </option>
              ))}
            </select>
          </label>
        </section>

        <section aria-live="polite" className="qg-graphite qg-on-dark p-6 lg:p-8">
          {isValid ? (
            <Answer batchSize={batchSize} allowedPct={allowedPct} />
          ) : (
            <p className="text-sm">Enter a whole number from 1 to {MAX_BATCH.toLocaleString("en-IN")}.</p>
          )}
        </section>
      </div>
    </div>
  );
}

function Answer({ batchSize, allowedPct }: { batchSize: number; allowedPct: number }) {
  const needed = partsToCheck(batchSize, allowedPct);
  const tooMany = Math.floor((batchSize * allowedPct) / 100) + 1;
  const missedByHabit = Math.round(chanceOfMissing(batchSize, tooMany, HABIT) * 100);
  return (
    <>
      <h2 className="qg-display text-3xl lg:text-4xl">
        {needed === batchSize ? `Check all ${batchSize.toLocaleString("en-IN")}` : `Check ${needed.toLocaleString("en-IN")} parts`}
      </h2>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-steel-100">
        Pick them at random from the whole batch, not from the top of the box. If none is bad, you can be {CONFIDENCE_PCT}% sure
        that no more than {allowedPct}% of the batch is bad.
      </p>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-steel-100">
        If even one is bad, do not ship. Check every part and take out the bad ones.
      </p>
      {needed > HABIT && (
        <p className="mt-6 max-w-xl border-t border-steel-700 pt-4 text-sm">
          Checking only {HABIT} would miss the problem {missedByHabit}% of the time when {tooMany} of the{" "}
          {batchSize.toLocaleString("en-IN")} parts are bad.
        </p>
      )}
    </>
  );
}
