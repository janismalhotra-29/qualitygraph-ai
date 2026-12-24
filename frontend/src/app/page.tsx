"use client";

import { useMemo } from "react";
import { useFactory } from "@/context/FactoryContext";
import { Dashboard } from "@/features/overview/Dashboard";
import { plantFacts } from "@/features/overview/summary";
import { useOverview } from "@/features/overview/useOverview";
import { PlantWalkthrough } from "@/features/plant-walkthrough/PlantWalkthrough";

const DASHBOARD_ID = "dashboard";
const DEFAULT_PLANT = "PrecisionForge MSME — Plant A";

export default function HomePage() {
  const { activeFactory } = useFactory();
  const { overview, factors, error, updatingActionId, advanceAction, retry } = useOverview();

  const facts = useMemo(() => plantFacts(overview, factors), [overview, factors]);

  return (
    <>
      <PlantWalkthrough
        plantName={activeFactory?.name ?? DEFAULT_PLANT}
        facts={facts}
        dashboardId={DASHBOARD_ID}
      />
      <div id={DASHBOARD_ID} className="mx-auto min-h-[70vh] max-w-[1440px] scroll-mt-(--header-height) px-4 py-10 lg:px-6">
        {error && (
          <div role="alert" className="mb-4 rounded-md border border-fault-line bg-fault-wash p-4 text-sm">
            <h2 className="font-semibold text-fault">The plant server did not respond</h2>
            <p className="mt-1">{error}</p>
            <button type="button" onClick={retry} className="qg-btn-quiet mt-3 px-4 py-2 text-xs">
              Try again
            </button>
          </div>
        )}
        {overview ? (
          <Dashboard
            overview={overview}
            factors={factors}
            updatingActionId={updatingActionId}
            onAdvanceAction={(id, status) => void advanceAction(id, status)}
          />
        ) : (
          !error && <DashboardSkeleton />
        )}
      </div>
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div aria-busy="true" className="space-y-4">
      <h2 className="qg-display text-3xl">Loading plant data</h2>
      <div className="h-32 animate-pulse rounded-md bg-line motion-reduce:animate-none" />
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="h-80 animate-pulse rounded-md bg-line motion-reduce:animate-none" />
        <div className="h-80 animate-pulse rounded-md bg-line motion-reduce:animate-none" />
      </div>
    </div>
  );
}
