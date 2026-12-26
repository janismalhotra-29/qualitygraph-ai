"use client";

import { useState } from "react";
import { roughRupees } from "@/engine/money";
import { estimateSavings, savingsFromRecords } from "@/engine/savings";
import type { Plant } from "@/engine/types";
import { usePlant } from "@/lib/usePlant";

type FieldId = "partsPerMonth" | "defectPct" | "costPerPart";

const FIELDS: Array<{ id: FieldId; label: string; max: number; step: number }> = [
  { id: "partsPerMonth", label: "Parts you make in a month", max: 10_000_000, step: 1 },
  { id: "defectPct", label: "Bad parts, out of every 100", max: 100, step: 0.1 },
  { id: "costPerPart", label: "What one part costs you (₹)", max: 10_000_000, step: 1 },
];
const AVOIDABLE = [10, 25, 50];

export default function SavingsPage() {
  const { plant, error } = usePlant();
  return (
    <div className="space-y-5">
      <div className="qg-page-header">
        <h1>What bad parts cost you</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Enter your own numbers. They start from the records of the selected plant, so change any that look wrong.
        </p>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-fault-line bg-fault-wash p-4 text-sm text-fault">
          {error}
        </p>
      )}
      {plant && <Calculator key={plant.factory.id} plant={plant} />}
    </div>
  );
}

function Calculator({ plant }: { plant: Plant }) {
  // Kept as typed, so a box can be empty while someone types a new number.
  const [typed, setTyped] = useState(() => {
    const { partsPerMonth, defectPct, costPerPart } = savingsFromRecords(plant);
    return { partsPerMonth: String(partsPerMonth), defectPct: String(defectPct), costPerPart: String(costPerPart) };
  });
  const [avoidablePct, setAvoidablePct] = useState(AVOIDABLE[1]);

  const isValid = FIELDS.every(({ id, max }) => typed[id].trim() !== "" && Number(typed[id]) >= 0 && Number(typed[id]) <= max);
  const result = estimateSavings({
    partsPerMonth: Number(typed.partsPerMonth),
    defectPct: Number(typed.defectPct),
    costPerPart: Number(typed.costPerPart),
    avoidablePct,
  });

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <section aria-label="Your numbers" className="qg-panel space-y-4 p-5">
        {FIELDS.map(({ id, label, max, step }) => (
          <label key={id} className="block text-sm font-medium">
            {label}
            <input
              type="number"
              min={0}
              max={max}
              step={step}
              value={typed[id]}
              onChange={(e) => setTyped({ ...typed, [id]: e.target.value })}
              className="qg-input mt-1 w-full px-3 py-2 text-sm"
            />
          </label>
        ))}
        <fieldset>
          <legend className="text-sm font-medium">How many could an earlier warning prevent?</legend>
          <div className="mt-2 flex gap-2">
            {AVOIDABLE.map((pct) => (
              <button
                key={pct}
                type="button"
                aria-pressed={avoidablePct === pct}
                onClick={() => setAvoidablePct(pct)}
                className={`flex-1 py-2 text-sm ${avoidablePct === pct ? "qg-btn-primary" : "qg-btn-quiet"}`}
              >
                {pct}%
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">This is your guess. No app can promise it.</p>
        </fieldset>
      </section>

      <section aria-live="polite" className="qg-graphite qg-on-dark p-6 lg:p-8">
        {isValid ? (
          <>
            <h2 className="qg-display text-3xl lg:text-4xl">You lose about {roughRupees(result.lostPerMonth)} a month</h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-steel-100">
              That is {result.badParts.toLocaleString("en-IN")} bad parts every month, and {roughRupees(result.lostPerYear)} a year.
              Returns, rework and unhappy customers come on top.
            </p>
            <div className="mt-8 border-t border-steel-700 pt-6">
              <p className="text-sm text-steel-200">If {avoidablePct}% of them were stopped in time, you would save</p>
              <p className="font-data mt-1 text-4xl font-semibold text-signal">{roughRupees(result.savedPerYear)} a year</p>
            </div>
            {plant.factory.is_demo && (
              <p className="mt-6 text-xs text-steel-200">The starting numbers come from demo data, not a real factory.</p>
            )}
          </>
        ) : (
          <p className="text-sm">Fill in all three numbers. Bad parts can be from 0 to 100.</p>
        )}
      </section>
    </div>
  );
}
