"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Factory } from "@/engine/types";
import { listPlants, resetDemoPlants, subscribe } from "@/lib/plantStore";

export type FactoryInfo = Factory;

const FIRST_PLANT = "fac_precision_forge";
const LAST_PLANT_KEY = "qualitygraph.plant";

interface FactoryContextValue {
  factories: FactoryInfo[];
  factoryId: string;
  activeFactory: FactoryInfo | null;
  setFactoryId: (id: string) => void;
  loadingFactories: boolean;
  /** Goes up whenever a plant's records change. Pages reload their data on it. */
  refreshTick: number;
  resetDemoData: () => Promise<void>;
  demoTourOpen: boolean;
  setDemoTourOpen: (open: boolean) => void;
  currentDemoStep: number;
  setCurrentDemoStep: (step: number) => void;
}

const FactoryContext = createContext<FactoryContextValue | undefined>(undefined);

/** Storage can be blocked in private windows. Then the app opens on the first plant. */
function rememberPlant(id: string) {
  try {
    localStorage.setItem(LAST_PLANT_KEY, id);
  } catch {
    // Only a convenience.
  }
}

function lastPlant(): string | null {
  try {
    return localStorage.getItem(LAST_PLANT_KEY);
  } catch {
    return null;
  }
}

export function FactoryProvider({ children }: { children: React.ReactNode }) {
  const [factories, setFactories] = useState<FactoryInfo[]>([]);
  const [selectedId, setSelectedId] = useState(FIRST_PLANT);
  const [loadingFactories, setLoadingFactories] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [demoTourOpen, setDemoTourOpen] = useState(false);
  const [currentDemoStep, setCurrentDemoStep] = useState(1);

  useEffect(() => {
    // Read after the first render, so it matches the page built ahead of time.
    const last = lastPlant();
    if (last) setSelectedId(last);
    return subscribe(() => setRefreshTick((tick) => tick + 1));
  }, []);

  useEffect(() => {
    let stale = false;
    listPlants()
      .then((list) => {
        if (!stale) setFactories(list);
      })
      // Each page reports for itself that it could not load.
      .catch(() => undefined)
      .finally(() => {
        if (!stale) setLoadingFactories(false);
      });
    return () => {
      stale = true;
    };
  }, [refreshTick]);

  const setFactoryId = useCallback((id: string) => {
    setSelectedId(id);
    rememberPlant(id);
  }, []);

  // The remembered plant may have been deleted since.
  const isKnown = factories.length === 0 || factories.some((f) => f.id === selectedId);
  const factoryId = isKnown ? selectedId : factories[0].id;

  const resetDemoData = useCallback(async () => {
    await resetDemoPlants();
    setFactoryId(FIRST_PLANT);
  }, [setFactoryId]);

  const value = useMemo(
    () => ({
      factories,
      factoryId,
      activeFactory: factories.find((f) => f.id === factoryId) ?? null,
      setFactoryId,
      loadingFactories,
      refreshTick,
      resetDemoData,
      demoTourOpen,
      setDemoTourOpen,
      currentDemoStep,
      setCurrentDemoStep,
    }),
    [factories, factoryId, setFactoryId, loadingFactories, refreshTick, resetDemoData, demoTourOpen, currentDemoStep]
  );

  return <FactoryContext.Provider value={value}>{children}</FactoryContext.Provider>;
}

export function useFactory() {
  const ctx = useContext(FactoryContext);
  if (!ctx) throw new Error("useFactory must be used within FactoryProvider");
  return ctx;
}
