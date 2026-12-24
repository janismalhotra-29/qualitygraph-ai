"use client";

import React, { Suspense, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Fingerprint, Network, Radar, Sliders } from "lucide-react";
import { DefectDnaTab } from "@/components/intelligence/DefectDnaTab";
import { FeatureBreadcrumb } from "@/components/FeatureHub";

const BlastRadiusTab = dynamic(
  () => import("@/components/intelligence/BlastRadiusTab").then((m) => m.BlastRadiusTab),
  { ssr: false, loading: () => <div className="qg-panel p-6 text-xs text-muted" role="status">Loading Blast Radius graph...</div> }
);

const WhatIfSimulatorTab = dynamic(
  () => import("@/components/intelligence/WhatIfSimulatorTab").then((m) => m.WhatIfSimulatorTab),
  { ssr: false, loading: () => <div className="qg-panel p-6 text-xs text-muted" role="status">Loading What-If Simulator...</div> }
);

type TabId = "dna" | "blast" | "simulator";

const TABS: Array<{ id: TabId; label: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "dna", label: "Defect DNA", subtitle: "Morphological Fingerprints & Visual Matches", icon: Fingerprint },
  { id: "blast", label: "Blast Radius", subtitle: "Multi-Hop Lineage & Uncertainty Trace", icon: Network },
  { id: "simulator", label: "What-if Simulator", subtitle: "Deterministic Intervention & Workload Modeling", icon: Sliders },
];

function IntelligenceTabsContent() {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<TabId>("dna");

  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam === "dna" || tabParam === "blast" || tabParam === "simulator") {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  return (
    <div className="space-y-5">
      <FeatureBreadcrumb
        sectionLabel="Investigation"
        sectionHref="/investigation"
        currentLabel={TABS.find((t) => t.id === activeTab)?.label || "Defect Intelligence"}
      />
      <div className="qg-page-header">
        <h1 className="text-ink flex items-center gap-2 mt-0.5">
          <Radar className="w-5 h-5 text-link" /> Defect Intelligence Workspace
        </h1>
        <p className="text-xs text-muted mt-0.5">
          Inspect visual Defect DNA signatures, trace downstream production Blast Radius, and simulate containment
          actions.
        </p>
      </div>

      <div role="tablist" aria-label="Defect Intelligence workspaces" className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`text-left px-4 py-3 rounded-lg border transition-colors flex items-start gap-3 cursor-pointer ${
                active
                  ? "bg-signal text-ink border-signal-line shadow-xs"
                  : "bg-white text-ink border-line hover:bg-wash/65"
              }`}
            >
              <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${active ? "text-link" : "text-muted"}`} />
              <div>
                <div className="text-xs font-semibold">{tab.label}</div>
                <div className={`text-2xs mt-0.5 ${active ? "text-ink" : "text-muted"}`}>
                  {tab.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div role="tabpanel">
        {activeTab === "dna" && <DefectDnaTab />}
        {activeTab === "blast" && <BlastRadiusTab />}
        {activeTab === "simulator" && <WhatIfSimulatorTab />}
      </div>
    </div>
  );
}

export default function DefectIntelligencePage() {
  return (
    <Suspense
      fallback={
        <div className="qg-panel p-8 text-xs font-data text-muted">
          Loading Defect Intelligence Workspace...
        </div>
      }
    >
      <IntelligenceTabsContent />
    </Suspense>
  );
}
