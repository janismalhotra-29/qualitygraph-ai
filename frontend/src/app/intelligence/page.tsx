"use client";

import React, { useState } from "react";
import { Fingerprint, Network, Radar, Sliders } from "lucide-react";
import { DefectDnaTab } from "@/components/intelligence/DefectDnaTab";
import { BlastRadiusTab } from "@/components/intelligence/BlastRadiusTab";
import { WhatIfSimulatorTab } from "@/components/intelligence/WhatIfSimulatorTab";

type TabId = "dna" | "blast" | "simulator";

const TABS: Array<{ id: TabId; label: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "dna", label: "Defect DNA", subtitle: "Morphological Fingerprints & Visual Matches", icon: Fingerprint },
  { id: "blast", label: "Blast Radius", subtitle: "Multi-Hop Lineage & Uncertainty Trace", icon: Network },
  { id: "simulator", label: "What-if Simulator", subtitle: "Deterministic Intervention & Workload Modeling", icon: Sliders },
];

export default function DefectIntelligencePage() {
  const [activeTab, setActiveTab] = useState<TabId>("dna");

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#dde2e8] px-5 py-4 rounded-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight flex items-center gap-2">
            <Radar className="w-5 h-5 text-[#0e6ba8]" /> Defect Intelligence Workspace
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Inspect visual Defect DNA signatures, trace downstream production Blast Radius, and simulate deterministic containment actions.
          </p>
        </div>
      </div>

      {/* Industrial Tab Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`text-left px-4 py-3 rounded-sm border transition-colors flex items-start gap-3 ${
                active
                  ? "bg-[#161b22] text-white border-[#161b22]"
                  : "bg-white text-slate-800 border-[#dde2e8] hover:border-slate-400"
              }`}
            >
              <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${active ? "text-[#38bdf8]" : "text-[#0e6ba8]"}`} />
              <div>
                <div className="text-xs font-semibold">{tab.label}</div>
                <div className={`text-[11px] mt-0.5 ${active ? "text-slate-300" : "text-slate-500"}`}>
                  {tab.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {activeTab === "dna" && <DefectDnaTab />}
      {activeTab === "blast" && <BlastRadiusTab />}
      {activeTab === "simulator" && <WhatIfSimulatorTab />}
    </div>
  );
}
