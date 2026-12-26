"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Camera, FileSpreadsheet } from "lucide-react";
import { updateAction, type Change } from "@/engine/changes";
import { shortDate } from "@/engine/dates";
import { buildOverview } from "@/engine/overview";
import { findOneSidedRecords } from "@/engine/recordCheck";
import { analyzeRootCause } from "@/engine/rootCause";
import { batchesFrom, findEarlyWarning, findSuspect, plantOn, productionDays, replaySteps, unitsAndValue } from "@/engine/suspect";
import type { Plant } from "@/engine/types";
import { ActionList } from "./ActionList";
import { FloorPlan } from "./FloorPlan";
import { HoldPanel } from "./HoldPanel";
import { LookCloser } from "./LookCloser";
import { ReplayStrip } from "./ReplayStrip";
import { ShareSummary } from "./ShareSummary";
import { shortLabel } from "./summary";
import type { MachineDefects, Overview } from "./types";
import { useReplay } from "./useReplay";
import { VerdictBand } from "./VerdictBand";
import { WordsExplained } from "./WordsExplained";

const NEXT_STATUS: Record<string, string> = {
  pending: "in_progress",
  in_progress: "verified",
  verified: "pending",
};

/** More would not fit the floor plan. The worst ones are shown. */
const MAX_MACHINES = 8;

interface DashboardProps {
  plant: Plant;
  onChange: (change: Change) => Promise<unknown>;
}

/** Reads top to bottom: what to check first, since when, what to stop, who does what, and the detail. */
export function Dashboard({ plant, onChange }: DashboardProps) {
  const { factory } = plant;
  const today = useMemo(() => summarize(plant), [plant]);
  const warning = useMemo(() => findEarlyWarning(plant), [plant]);
  const oneSided = useMemo(() => findOneSidedRecords(plant), [plant]);
  const days = useMemo(() => replaySteps(productionDays(plant), warning?.day), [plant, warning]);
  const replay = useReplay(days, warning?.day);
  const shown = useMemo(() => (replay.day ? summarize(plantOn(plant, replay.day)) : today), [plant, replay.day, today]);
  const { factory_health: health, kpis } = today.overview;

  if (plant.batches.length === 0) return <EmptyPlant name={factory.name} />;

  const toCheck = plant.batches.filter((b) => b.investigation_status !== "cleared_after_inspection");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-1">
        <div>
          <h2 className="qg-display text-2xl">{factory.name}</h2>
          <p className="mt-0.5 text-sm text-muted">
            {factory.location}. {health.machines_operational} of {health.machines_total} machines running
            {health.latest_inspection_date && `, last inspection ${shortDate(health.latest_inspection_date)}`}
            {factory.is_demo && ". Demo data"}
          </p>
          {factory.source && (
            <p className="mt-1 max-w-3xl text-sm">
              <strong className="font-semibold">Real records, {factory.source.period}.</strong>{" "}
              <a href={factory.source.url} target="_blank" rel="noreferrer" className="text-link underline">
                {factory.source.credit}
              </a>
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          <ShareSummary plant={plant} />
          <Link href="/import" className="qg-btn-quiet inline-flex items-center gap-2 px-4 py-2 text-sm">
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            Import from Excel
          </Link>
          <Link href="/studio" className="qg-btn-signal inline-flex items-center gap-2 px-4 py-2 text-sm">
            <Camera className="h-4 w-4" aria-hidden="true" />
            Check a part
          </Link>
        </div>
      </div>

      {oneSided && (
        <div role="note" className="rounded-md border border-warn-line bg-warn-wash p-4 text-sm">
          <p className="font-semibold text-warn">Were good parts still written down after {shortDate(oneSided.lastGood)}?</p>
          <p className="mt-1 max-w-3xl">
            All {oneSided.parts} parts recorded since then are bad. If good ones were left out, the numbers below are too high.
            Remove those rows from your sheet and import it again.
          </p>
        </div>
      )}
      <VerdictBand
        overview={shown.overview}
        factors={shown.factors}
        madeFromSuspect={shown.suspect ? unitsAndValue(shown.stock) : null}
        onHold={plant.batches.filter((b) => b.dispatch_status === "quarantined").length}
        asOf={replay.day}
      />
      {days.length > 1 && <ReplayStrip days={days} trend={today.overview.defect_trend} warning={warning} replay={replay} />}
      <FloorPlan machines={onTheFloor(plant, shown.overview, today.overview)} plantRatePct={shown.overview.kpis.defect_rate_pct} />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <HoldPanel
          source={today.suspect ? shortLabel(today.suspect.factor_label) : null}
          plant={plant}
          batches={today.suspect ? today.stock : toCheck}
          onChange={onChange}
        />
        <ActionList
          actions={plant.actions}
          onAdvance={(id, status) => void onChange(updateAction(id, { status: NEXT_STATUS[status] ?? "pending" }))}
        />
      </div>
      {kpis.total_inspected > 0 && <LookCloser overview={shown.overview} factors={shown.factors} />}
      <WordsExplained />
    </div>
  );
}

function summarize(plant: Plant) {
  const factors = analyzeRootCause(plant).ranked_factors;
  const suspect = findSuspect(factors);
  return {
    overview: buildOverview(plant),
    factors,
    suspect,
    stock: suspect ? batchesFrom(plant, suspect) : [],
  };
}

/** A fixed set of machines in a fixed order, so nothing jumps around during a replay. */
function onTheFloor(plant: Plant, shown: Overview, today: Overview): MachineDefects[] {
  const worst = new Set(today.defects_by_machine.slice(0, MAX_MACHINES).map((m) => m.machine_id));
  const known = new Map(shown.defects_by_machine.map((m) => [m.machine_id, m]));
  return plant.machines
    .filter((m) => worst.has(m.id))
    .map(
      ({ id, machine_code, name }) =>
        known.get(id) ?? { machine_id: id, machine_code, machine_name: name, total: 0, defective: 0, defect_rate_pct: 0 }
    );
}

function EmptyPlant({ name }: { name: string }) {
  return (
    <section className="qg-panel p-8 lg:p-12">
      <h2 className="qg-display text-3xl">{name} has no records yet</h2>
      <p className="mt-3 max-w-xl text-base leading-relaxed text-muted">
        Bring in the inspection log you already keep in Excel. One row for each part is enough: its batch, and whether it
        passed. Add the material lot and machine, and the app can start finding what bad parts share.
      </p>
      <Link href="/import" className="qg-btn-signal mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm">
        <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
        Import from Excel
      </Link>
    </section>
  );
}
