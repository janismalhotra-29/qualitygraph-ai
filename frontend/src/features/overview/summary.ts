import type { PlantFacts } from "@/features/plant-walkthrough/copy";
import { groupBy } from "@/engine/plantIndex";
import { percent, sum } from "@/engine/stats";
import { findSuspect } from "@/engine/suspect";
import type { MachineDefects, Overview, RiskFactor, TrendPoint } from "./types";

export type DateWindow = "7d" | "14d" | "all";

const WINDOW_DAYS: Record<DateWindow, number> = { "7d": 7, "14d": 14, all: Infinity };

export const readable = (value: string) => value.replace(/_x_/g, " × ").replace(/_/g, " ");

/** The last N production days on record. Days without production are not in the data. */
export const trendInWindow = (trend: TrendPoint[], window: DateWindow) =>
  Number.isFinite(WINDOW_DAYS[window]) ? trend.slice(-WINDOW_DAYS[window]) : trend;

const MAX_DAILY_POINTS = 60;

/** Adds up long histories by month. A line through hundreds of days with a part or two each shows only noise. */
export function byMonth(trend: TrendPoint[]): { points: TrendPoint[]; isMonthly: boolean } {
  if (trend.length <= MAX_DAILY_POINTS) return { points: trend, isMonthly: false };
  const points = [...groupBy(trend, (p) => p.date.slice(0, 7))].map(([month, days]) => {
    const total_inspected = sum(days, (d) => d.total_inspected);
    const defective = sum(days, (d) => d.defective);
    return { ...days[0], date: `${month}-01`, total_inspected, defective, defect_rate_pct: percent(defective, total_inspected) };
  });
  return { points, isMonthly: true };
}

export const partCount = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "part" : "parts"}`;

export const worstFirst = (machines: MachineDefects[]) =>
  [...machines].sort((a, b) => b.defect_rate_pct - a.defect_rate_pct);

/** Picks the real suspects of the selected plant for the trace scene. */
export function plantFacts(overview: Overview | null, factors: RiskFactor[]): PlantFacts {
  if (!overview) return { machines: [] };
  const strongest = (dimension: string) => factors.find((f) => f.dimension === dimension);
  const lot = strongest("material_lot");
  const supplier = strongest("supplier");
  const topDefect = overview.defect_distribution.at(0)?.category;
  return {
    inspected: overview.kpis.total_inspected,
    defective: overview.kpis.defective_products,
    topDefect: topDefect && readable(topDefect),
    defectRatePct: overview.kpis.defect_rate_pct,
    machines: worstFirst(overview.defects_by_machine).map((m) => ({ label: m.machine_code, ratePct: m.defect_rate_pct })),
    lot: lot && {
      label: shortLabel(lot.factor_label),
      ratePct: lot.defect_rate_pct,
      relativeRisk: lot.relative_risk,
    },
    supplier: supplier && { label: shortLabel(supplier.factor_label), ratePct: supplier.defect_rate_pct },
  };
}

/** "SUP-MET-03 (MetroCast Foundry)" becomes "SUP-MET-03". */
export const shortLabel = (label: string) => label.replace(/\s*\(.*\)$/, "");

export interface Verdict {
  title: string;
  reason: string;
}

/**
 * The one thing to look at first, in plain words. Names a suspect only when the
 * statistics support it, and never calls it a cause.
 */
export function verdictFor(overview: Overview, factors: RiskFactor[]): Verdict {
  const suspect = findSuspect(factors);
  if (suspect) {
    return {
      title: `Check ${readable(suspect.dimension)} ${shortLabel(suspect.factor_label)} first`,
      reason: `${suspect.defective_count} of its ${suspect.sample_size} inspected parts were defective, ${suspect.relative_risk.toFixed(1)} times the rate of everything else. This is a strong link, not proof of cause.`,
    };
  }
  if (overview.kpis.total_inspected === 0) {
    return { title: "No parts inspected yet", reason: "Check a part or import your inspection log to get started." };
  }
  if (overview.kpis.defective_products === 0) {
    return { title: "No defects recorded", reason: `All ${overview.kpis.total_inspected} inspected parts passed.` };
  }
  return {
    title: "No single suspect stands out",
    reason: "The numbers do not point at one lot, machine or supplier yet. Inspecting more parts will sharpen the picture.",
  };
}
