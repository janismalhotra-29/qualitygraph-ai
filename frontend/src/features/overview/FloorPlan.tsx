"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { flaggedParts } from "@/features/plant-walkthrough/flaggedParts";
import { worstFirst } from "./summary";
import type { MachineDefects } from "./types";

const PARTS_ON_BELT = 14;

/**
 * The plant from above, matching the walkthrough. Machines are buttons; parts on
 * the belt turn green or red at the camera in the plant's real proportion.
 */
export function FloorPlan({ machines, plantRatePct }: { machines: MachineDefects[]; plantRatePct: number }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const ranked = worstFirst(machines);
  const middle = Math.ceil(machines.length / 2);
  const selected = machines.find((m) => m.machine_id === selectedId) ?? ranked[0];

  return (
    <section aria-labelledby="floor-heading" className="qg-panel overflow-hidden lg:grid lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
      <div className="p-5">
        <h3 id="floor-heading" className="qg-display text-xl">
          Shop floor
        </h3>
        <p className="mt-1 text-xs text-muted">Select a machine to see how its parts are doing.</p>

        {selected ? (
          <div className="mt-4 space-y-4 rounded bg-steel-100 py-3 sm:py-4">
            {[machines.slice(0, middle), machines.slice(middle)].map((row, i) => (
              <Fragment key={i}>
                {i === 1 && <Belt ratePct={plantRatePct} />}
                {row.length > 0 && (
                  <ul
                    aria-label={`Machine defect rate breakdown${i === 1 ? ", other side of the belt" : ""}`}
                    className="grid grid-cols-2 gap-3 px-3 sm:gap-4 sm:px-4"
                  >
                    {row.map((m) => (
                      <li key={m.machine_id}>
                        <MachineTile
                          machine={m}
                          overAverage={m.defect_rate_pct > plantRatePct}
                          selected={m.machine_id === selected.machine_id}
                          onSelect={() => setSelectedId(m.machine_id)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </Fragment>
            ))}
          </div>
        ) : (
          <p className="py-8 text-sm text-muted">No machines registered. Import production data to see them here.</p>
        )}
      </div>

      {selected && <MachineDetail machine={selected} plantRatePct={plantRatePct} />}
    </section>
  );
}

interface MachineTileProps {
  machine: MachineDefects;
  overAverage: boolean;
  selected: boolean;
  onSelect: () => void;
}

function MachineTile({ machine, overAverage, selected, onSelect }: MachineTileProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`flex h-full w-full cursor-pointer flex-col justify-between gap-1 rounded border-2 bg-white p-3 sm:flex-row sm:items-center sm:gap-2 text-left transition-colors ${
        selected ? "border-ink" : "border-transparent hover:border-line-strong"
      }`}
    >
      <span className="min-w-0">
        <span className="flex items-center gap-2 text-xs font-medium sm:text-sm">
          <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${machine.total === 0 ? "bg-line-strong" : overAverage ? "qg-lamp-alert bg-fault" : "bg-ok"}`} />
          <span className="truncate">{machine.machine_code}</span>
        </span>
        <span className="mt-0.5 block text-2xs text-muted">
          {machine.total === 0 ? "No parts inspected yet" : overAverage ? "Above plant average" : "Within plant average"}
        </span>
      </span>
      <span className={`font-data text-lg font-semibold sm:text-2xl ${overAverage ? "text-fault" : ""}`}>
        {machine.defect_rate_pct}%
      </span>
    </button>
  );
}

/** The conveyor between the two rows of machines. Decoration, so hidden from screen readers. */
function Belt({ ratePct }: { ratePct: number }) {
  return (
    <div
      aria-hidden="true"
      className="relative h-8 overflow-hidden border-y-2 border-signal-line bg-steel-200"
    >
      {flaggedParts(PARTS_ON_BELT, ratePct).map((flagged, i) => (
        <span
          key={i}
          className={flagged ? "qg-belt-part qg-belt-part-flagged" : "qg-belt-part"}
          style={{ animationDelay: `${(-i * 28) / PARTS_ON_BELT}s` }}
        />
      ))}
      <span className="absolute inset-y-0 left-1/2 w-1 bg-link" />
    </div>
  );
}

function MachineDetail({ machine, plantRatePct }: { machine: MachineDefects; plantRatePct: number }) {
  const scale = Math.max(machine.defect_rate_pct, plantRatePct, 1);
  const ratio = plantRatePct > 0 ? machine.defect_rate_pct / plantRatePct : 0;
  const bars = [
    { label: "This machine", pct: machine.defect_rate_pct, color: ratio > 1 ? "bg-fault" : "bg-ok" },
    { label: "Plant average", pct: plantRatePct, color: "bg-line-strong" },
  ];
  return (
    <div aria-live="polite" className="flex flex-col border-t border-line bg-surface p-5 lg:border-l lg:border-t-0">
      <h4 className="text-base font-semibold">{machine.machine_name}</h4>
      <p className="font-data text-xs text-muted">{machine.machine_code}</p>
      <ul className="mt-5 space-y-3">
        {bars.map((bar) => (
          <li key={bar.label}>
            <div className="flex justify-between text-sm">
              <span>{bar.label}</span>
              <span className="font-data font-semibold">{bar.pct}%</span>
            </div>
            <div className="mt-1 h-2.5 bg-line" aria-hidden="true">
              <div className={`h-full transition-[width] duration-300 ${bar.color}`} style={{ width: `${(bar.pct / scale) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm leading-relaxed">
        {machine.total === 0
          ? "No parts from this machine have been inspected yet."
          : `${machine.defective} of ${machine.total} inspected parts were defective, ${
              ratio > 1 ? `${ratio.toFixed(1)} times` : "within"
            } the plant average.`}
      </p>
      <Link href="/machines?view=performance" className="mt-auto pt-4 text-sm font-medium text-link hover:underline">
        Open machine performance
      </Link>
    </div>
  );
}
