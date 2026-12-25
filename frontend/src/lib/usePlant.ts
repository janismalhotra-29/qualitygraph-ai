import { useCallback, useEffect, useState } from "react";
import { useFactory } from "@/context/FactoryContext";
import type { Plant } from "@/engine/types";
import { changePlant, getPlant } from "./plantStore";

/** The selected plant's records, kept current, and a way to change them. */
export function usePlant() {
  const { factoryId, refreshTick } = useFactory();
  const [plant, setPlant] = useState<Plant | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stale = false;
    getPlant(factoryId)
      .then((next) => {
        if (stale) return;
        setPlant(next);
        setError(null);
      })
      .catch((err: Error) => {
        if (!stale) setError(err.message);
      });
    return () => {
      stale = true;
    };
  }, [factoryId, refreshTick, attempt]);

  return {
    plant: plant?.factory.id === factoryId ? plant : null,
    error,
    retry: () => setAttempt((n) => n + 1),
    change: useCallback((edit: (plant: Plant) => Plant) => changePlant(factoryId, edit), [factoryId]),
  };
}
