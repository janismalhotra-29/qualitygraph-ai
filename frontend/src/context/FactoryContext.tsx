"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useServerStatus } from "@/lib/serverStatus";

export interface FactoryInfo {
  id: string;
  name: string;
  industry: string;
  location: string;
  is_demo: boolean;
}

export interface DemoStep {
  step: number;
  title: string;
  route: string;
  instruction: string;
}

export const HACKATHON_DEMO_STEPS: DemoStep[] = [
  {
    step: 1,
    title: "Executive Overview",
    route: "/",
    instruction: "Review live KPIs, defect trend, and machine/supplier breakdowns computed from the seeded plant dataset.",
  },
  {
    step: 2,
    title: "Demo Factory Dataset",
    route: "/",
    instruction: "Switch factories or click 'Load / Reset Demo Data' in the top bar to re-seed both plants cleanly.",
  },
  {
    step: 3,
    title: "Inspect Metal Component",
    route: "/studio",
    instruction: "Upload a metal component photo or pick the 'Valve Housing — Bore Crack Sample' and run CV analysis.",
  },
  {
    step: 4,
    title: "Review CV Prediction",
    route: "/studio",
    instruction: "Inspect the predicted defect class, model confidence, and localized anomaly bounding overlay.",
  },
  {
    step: 5,
    title: "Batch Production History",
    route: "/studio",
    instruction: "Review the linked batch lineage (material lot, supplier, machine, and shift) alongside the inspection result.",
  },
  {
    step: 6,
    title: "Root-Cause Investigation",
    route: "/root-cause",
    instruction: "Open the Root-Cause Lab to inspect Fisher exact tests across suppliers, material lots, machines, and shifts.",
  },
  {
    step: 7,
    title: "Discover Factor Association",
    route: "/root-cause",
    instruction: "Observe how LOT-AL7075-09B and MCH-CNC-02 show high relative risk without falsely claiming causation.",
  },
  {
    step: 8,
    title: "Production Relationship Graph",
    route: "/graph",
    instruction: "Select nodes in the interactive React Flow graph to trace Suppliers → Lots → Batches → Machines → Defects.",
  },
  {
    step: 9,
    title: "Affected Batch Analysis",
    route: "/impact",
    instruction: "Trace sibling batches sharing LOT-AL7075-09B or MCH-CNC-02, split by Awaiting Dispatch vs Dispatched.",
  },
  {
    step: 10,
    title: "Proposed Inspection Plan",
    route: "/experiments",
    instruction: "Generate a controlled 2x2 factorial verification test and record outcomes to resolve confounding.",
  },
  {
    step: 11,
    title: "Export Investigation Report",
    route: "/reports",
    instruction: "Review the full evidence package and export PDF or CSV for plant leadership or audit review.",
  },
];

interface FactoryContextValue {
  factories: FactoryInfo[];
  factoryId: string;
  activeFactory: FactoryInfo | null;
  setFactoryId: (id: string) => void;
  loadingFactories: boolean;
  resettingDemo: boolean;
  resetDemoError: string | null;
  clearResetDemoError: () => void;
  refreshTick: number;
  triggerRefresh: () => void;
  resetDemoData: () => Promise<void>;
  demoTourOpen: boolean;
  setDemoTourOpen: (open: boolean) => void;
  currentDemoStep: number;
  setCurrentDemoStep: (step: number) => void;
}

const FactoryContext = createContext<FactoryContextValue | undefined>(undefined);

export function FactoryProvider({ children }: { children: React.ReactNode }) {
  const [factories, setFactories] = useState<FactoryInfo[]>([]);
  const [factoryId, setFactoryId] = useState<string>("fac_precision_forge");
  const [loadingFactories, setLoadingFactories] = useState<boolean>(true);
  const [resettingDemo, setResettingDemo] = useState<boolean>(false);
  const [resetDemoError, setResetDemoError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const [demoTourOpen, setDemoTourOpen] = useState<boolean>(false);
  const [currentDemoStep, setCurrentDemoStep] = useState<number>(1);

  const loadFactories = useCallback(async () => {
    setLoadingFactories(true);
    try {
      const list = await apiFetch<FactoryInfo[]>("/api/factories");
      setFactories(list);
      if (list.length > 0) {
        setFactoryId((prev) => (list.some((f) => f.id === prev) ? prev : list[0].id));
      }
    } catch {
      // handled in page views
    } finally {
      setLoadingFactories(false);
    }
  }, []);

  useEffect(() => {
    void loadFactories();
  }, [loadFactories]);

  const triggerRefresh = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  // When the server comes back, replace the saved copy on screen with live data.
  const serverStatus = useServerStatus();
  const previousStatus = useRef(serverStatus);
  useEffect(() => {
    if (previousStatus.current === "saved" && serverStatus === "live") {
      void loadFactories();
      triggerRefresh();
    }
    previousStatus.current = serverStatus;
  }, [serverStatus, loadFactories, triggerRefresh]);

  const clearResetDemoError = useCallback(() => {
    setResetDemoError(null);
  }, []);

  const resetDemoData = useCallback(async () => {
    setResetDemoError(null);
    setResettingDemo(true);
    try {
      await apiFetch("/api/demo/reset", { method: "POST" });
      await loadFactories();
      setFactoryId("fac_precision_forge");
      setRefreshTick((t) => t + 1);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : "";
      const isProdBlocked = /403|disabled in production|DEMO_RESET_TOKEN/i.test(rawMsg);
      setResetDemoError(
        isProdBlocked
          ? "Demo dataset reset is disabled in production."
          : "Unable to reset demo dataset right now. Please try again."
      );
    } finally {
      setResettingDemo(false);
    }
  }, [loadFactories]);

  const activeFactory = factories.find((f) => f.id === factoryId) ?? null;

  return (
    <FactoryContext.Provider
      value={{
        factories,
        factoryId,
        activeFactory,
        setFactoryId,
        loadingFactories,
        resettingDemo,
        resetDemoError,
        clearResetDemoError,
        refreshTick,
        triggerRefresh,
        resetDemoData,
        demoTourOpen,
        setDemoTourOpen,
        currentDemoStep,
        setCurrentDemoStep,
      }}
    >
      {children}
    </FactoryContext.Provider>
  );
}

export function useFactory() {
  const ctx = useContext(FactoryContext);
  if (!ctx) {
    throw new Error("useFactory must be used within FactoryProvider");
  }
  return ctx;
}
