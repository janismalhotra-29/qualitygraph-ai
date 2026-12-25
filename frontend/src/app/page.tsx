"use client";

import { useMemo } from "react";
import { useFactory } from "@/context/FactoryContext";
import { buildOverview } from "@/engine/overview";
import { analyzeRootCause } from "@/engine/rootCause";
import { Dashboard } from "@/features/overview/Dashboard";
import { plantFacts } from "@/features/overview/summary";
import { PlantWalkthrough } from "@/features/plant-walkthrough/PlantWalkthrough";
import { usePlant } from "@/lib/usePlant";

const DASHBOARD_ID = "dashboard";
const DEFAULT_PLANT = "PrecisionForge, Plant A";

export default function HomePage() {
  const { activeFactory } = useFactory();
  const { plant, error, retry, change } = usePlant();

  const facts = useMemo(
    () => (plant ? plantFacts(buildOverview(plant), analyzeRootCause(plant).ranked_factors) : plantFacts(null, [])),
    [plant]
  );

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
            <h2 className="font-semibold text-fault">The plant records could not be opened</h2>
            <p className="mt-1">{error}</p>
            <button type="button" onClick={retry} className="qg-btn-quiet mt-3 px-4 py-2 text-xs">
              Try again
            </button>
          </div>
        )}
        {plant ? (
          // Remounts per plant, so a replay or selection never carries over to another one.
          <Dashboard key={plant.factory.id} plant={plant} onChange={change} />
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
