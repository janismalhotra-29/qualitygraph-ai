import { ActionList } from "./ActionList";
import { FloorPlan } from "./FloorPlan";
import { LookCloser } from "./LookCloser";
import { StepPath } from "./StepPath";
import type { Overview, RiskFactor } from "./types";
import { VerdictBand } from "./VerdictBand";
import { WordsExplained } from "./WordsExplained";

interface DashboardProps {
  overview: Overview;
  factors: RiskFactor[];
  updatingActionId: string | null;
  onAdvanceAction: (id: string, status: string) => void;
}

/** Reads top to bottom: what to check first, where on the floor, the detail, and what to do. */
export function Dashboard({ overview, factors, updatingActionId, onAdvanceAction }: DashboardProps) {
  const { factory, factory_health: health } = overview;

  return (
    <div className="space-y-4">
      <div className="pb-1">
        <h2 className="qg-display text-2xl">{factory.name}</h2>
        <p className="mt-0.5 text-sm text-muted">
          {factory.location}
          {health &&
            `. ${health.machines_operational} of ${health.machines_total} machines running, last inspection ${health.latest_inspection_date}`}
        </p>
      </div>

      <VerdictBand overview={overview} factors={factors} />
      <StepPath />
      {/* Remounts per plant so a selected machine never carries over to another plant. */}
      <FloorPlan key={factory.id} machines={overview.defects_by_machine} plantRatePct={overview.kpis.defect_rate_pct} />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <LookCloser overview={overview} factors={factors} />
        <ActionList actions={overview.priority_actions} updatingId={updatingActionId} onAdvance={onAdvanceAction} />
      </div>
      <WordsExplained />
    </div>
  );
}
