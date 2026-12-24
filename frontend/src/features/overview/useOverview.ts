import { useCallback, useEffect, useState } from "react";
import { useFactory } from "@/context/FactoryContext";
import { apiFetch } from "@/lib/api";
import type { Overview, RiskFactor } from "./types";

const NEXT_STATUS: Record<string, string> = {
  pending: "in_progress",
  in_progress: "verified",
  verified: "pending",
};

const messageOf = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** Loads everything the home page shows for the selected plant. */
export function useOverview() {
  const { factoryId, refreshTick, triggerRefresh } = useFactory();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [factors, setFactors] = useState<RiskFactor[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [updatingActionId, setUpdatingActionId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stale = false;
    const plant = encodeURIComponent(factoryId);
    setError(null);

    Promise.all([
      apiFetch<Overview>(`/api/dashboard/overview?factory_id=${plant}`),
      // The dashboard is still useful without the risk ranking.
      apiFetch<{ ranked_factors?: RiskFactor[] }>(
        `/api/analytics/root-cause?factory_id=${plant}&defect_category=all`
      ).catch(() => null),
    ])
      .then(([nextOverview, ranking]) => {
        // Ignore a slow answer for a plant the visitor has already left.
        if (stale) return;
        setOverview(nextOverview);
        setFactors(ranking?.ranked_factors ?? []);
      })
      .catch((err) => {
        if (!stale) setError(messageOf(err, "The dashboard could not be loaded."));
      });

    return () => {
      stale = true;
    };
  }, [factoryId, refreshTick, attempt]);

  const advanceAction = useCallback(
    async (actionId: string, status: string) => {
      setUpdatingActionId(actionId);
      try {
        await apiFetch(`/api/actions/${actionId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ factory_id: factoryId, status: NEXT_STATUS[status] ?? "pending" }),
        });
        triggerRefresh();
      } catch (err) {
        setError(messageOf(err, "The action status could not be updated."));
      } finally {
        setUpdatingActionId(null);
      }
    },
    [factoryId, triggerRefresh]
  );

  return {
    overview,
    factors,
    error,
    updatingActionId,
    advanceAction,
    retry: () => setAttempt((n) => n + 1),
  };
}
