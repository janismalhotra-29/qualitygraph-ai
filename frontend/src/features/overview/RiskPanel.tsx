"use client";

import { useState } from "react";
import Link from "next/link";
import { SegmentedControl } from "./SegmentedControl";
import { readable } from "./summary";
import type { RiskFactor } from "./types";

type Focus = "all" | "material" | "machine";

const FOCUS: ReadonlyArray<{ id: Focus; label: string; dimensions?: string[] }> = [
  { id: "all", label: "Strongest" },
  { id: "material", label: "Materials", dimensions: ["material_lot", "supplier"] },
  { id: "machine", label: "Machines", dimensions: ["machine"] },
];
const ROWS = 5;

export function RiskPanel({ factors }: { factors: RiskFactor[] }) {
  const [focusId, setFocusId] = useState<Focus>("all");
  const { dimensions } = FOCUS.find((f) => f.id === focusId) ?? FOCUS[0];
  const rows = factors.filter((f) => !dimensions || dimensions.includes(f.dimension)).slice(0, ROWS);

  return (
    <section aria-labelledby="risk-heading" className="qg-panel flex flex-col p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="risk-heading" className="qg-display text-xl">
          What the bad parts share
        </h3>
        <SegmentedControl label="Risk factor type" value={focusId} options={FOCUS} onChange={setFocusId} />
      </div>
      <p className="mt-1 text-xs text-muted">
        How much more often parts fail with each factor than without it. A link is not proof of cause.
      </p>

      {rows.length === 0 ? (
        <p className="py-8 text-sm text-muted">No factor stands out in this group yet.</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[26rem] text-left text-sm">
            <thead className="text-xs text-muted">
              <tr className="border-b border-line">
                <th scope="col" className="py-2 pr-3 font-medium">Factor</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Defect rate</th>
                <th scope="col" className="py-2 text-right font-medium">Relative risk</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <tr key={`${f.dimension}-${f.factor_id}`} className="border-b border-line last:border-0">
                  <td className="py-2.5 pr-3">
                    <span className="block font-medium">{f.factor_label}</span>
                    <span className="block text-xs text-muted first-letter:uppercase">{readable(f.dimension)}</span>
                  </td>
                  <td className="font-data py-2.5 pr-3 text-right align-top">
                    {f.defect_rate_pct}%
                    <span className="block text-xs text-muted">
                      {f.defective_count} of {f.sample_size}
                    </span>
                  </td>
                  <td className="font-data py-2.5 text-right align-top font-semibold text-fault">{f.relative_risk}×</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Link href="/root-cause" className="mt-auto self-start pt-4 text-sm font-medium text-link hover:underline">
        Open root-cause investigation
      </Link>
    </section>
  );
}
