"use client";

import { useState } from "react";
import { findSuspect } from "@/engine/suspect";
import { ControlChartView } from "./ControlChartView";
import { RateBars } from "./RateBars";
import { SharedFactorsView } from "./SharedFactorsView";
import { readable } from "./summary";
import { TrendView } from "./TrendView";
import type { Overview, RiskFactor } from "./types";

type View = "trend" | "control" | "types" | "factors";

const VIEWS: ReadonlyArray<{ id: View; label: string }> = [
  { id: "trend", label: "Over time" },
  { id: "control", label: "Control chart" },
  { id: "types", label: "By defect type" },
  { id: "factors", label: "What bad parts share" },
];

interface LookCloserProps {
  overview: Overview;
  factors: RiskFactor[];
}

/** One chart at a time. Each tab answers a single question. */
export function LookCloser({ overview, factors }: LookCloserProps) {
  const [view, setView] = useState<View>("trend");
  const mix = overview.defect_distribution;

  const move = (step: number) => {
    const index = VIEWS.findIndex((v) => v.id === view);
    const next = VIEWS[(index + step + VIEWS.length) % VIEWS.length].id;
    setView(next);
    document.getElementById(`closer-${next}`)?.focus();
  };

  return (
    <section aria-label="Defect details" className="qg-panel">
      <div role="tablist" aria-label="Defect details" className="flex overflow-x-auto border-b border-line px-3">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            id={`closer-${v.id}`}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            aria-controls="closer-panel"
            tabIndex={view === v.id ? 0 : -1}
            onClick={() => setView(v.id)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") move(1);
              if (e.key === "ArrowLeft") move(-1);
            }}
            className={`cursor-pointer whitespace-nowrap border-b-[3px] px-3 py-3.5 text-sm font-semibold transition-colors ${
              view === v.id ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>
      <div id="closer-panel" role="tabpanel" aria-labelledby={`closer-${view}`} className="p-5">
        {view === "trend" && <TrendView trend={overview.defect_trend} />}
        {view === "control" && <ControlChartView days={overview.defect_trend} suspect={findSuspect(factors)} />}
        {view === "factors" && <SharedFactorsView factors={factors} />}
        {view === "types" &&
          (mix.length === 0 ? (
            <p className="py-6 text-sm text-muted">No defects recorded at this plant.</p>
          ) : (
            <>
              <p className="mb-3 text-xs text-muted">Select a type to see its inspections.</p>
              <RateBars
                label="Defects by type"
                bars={mix.map((item) => ({
                  id: item.category,
                  label: readable(item.category),
                  value: `${item.count} (${item.pct}%)`,
                  pct: item.pct,
                  href: `/inspections?view=categories&category=${encodeURIComponent(item.category)}`,
                }))}
              />
            </>
          ))}
      </div>
    </section>
  );
}
