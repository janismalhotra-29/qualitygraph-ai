import { useCallback, useEffect, useState } from "react";
import { useFactory } from "@/context/FactoryContext";
import type { Change } from "@/engine/changes";
import type { HistoryEntry } from "@/engine/history";
import type { Plant } from "@/engine/types";
import { changePlant, getRecords } from "./plantStore";

/** The selected plant's records, kept current, and a way to change them. */
export function usePlant() {
  const { factoryId, refreshTick } = useFactory();
  const [records, setRecords] = useState<{ plant: Plant; history: HistoryEntry[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stale = false;
    getRecords(factoryId)
      .then((next) => {
        if (stale) return;
        setRecords(next);
        setError(null);
      })
      .catch((err: Error) => {
        if (!stale) setError(err.message);
      });
    return () => {
      stale = true;
    };
  }, [factoryId, refreshTick, attempt]);

  // Until the newly selected plant has loaded, the previous one must not show.
  const current = records?.plant.factory.id === factoryId ? records : null;
  return {
    plant: current?.plant ?? null,
    history: current?.history ?? [],
    error,
    retry: () => setAttempt((n) => n + 1),
    change: useCallback((change: Change) => changePlant(factoryId, change), [factoryId]),
  };
}
