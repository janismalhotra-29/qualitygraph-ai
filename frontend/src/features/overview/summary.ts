import type { PlantFacts } from "@/features/plant-walkthrough/copy";
import type { Overview, RiskFactor, TrendPoint } from "./types";

export type DateWindow = "7d" | "14d" | "all";

const WINDOW_DAYS: Record<DateWindow, number> = { "7d": 7, "14d": 14, all: Infinity };

export const readable = (value: string) => value.replace(/_x_/g, " × ").replace(/_/g, " ");

/** The last N production days on record. Days without production are not in the data. */
export const trendInWindow = (trend: TrendPoint[], window: DateWindow) =>
  Number.isFinite(WINDOW_DAYS[window]) ? trend.slice(-WINDOW_DAYS[window]) : trend;

export interface PeriodTotals {
  inspected: number;
  defective: number;
  ratePct: number;
}

export function totals(points: TrendPoint[]): PeriodTotals {
  const inspected = points.reduce((sum, p) => sum + p.total_inspected, 0);
  const defective = points.reduce((sum, p) => sum + p.defective, 0);
  return { inspected, defective, ratePct: inspected > 0 ? round1((defective / inspected) * 100) : 0 };
}

/** Later half of the period minus the earlier half. Null when there is too little data to compare. */
export function changeOverPeriod(points: TrendPoint[]): PeriodTotals | null {
  if (points.length < 4) return null;
  const middle = Math.floor(points.length / 2);
  const before = totals(points.slice(0, middle));
  const after = totals(points.slice(middle));
  return {
    inspected: after.inspected - before.inspected,
    defective: after.defective - before.defective,
    ratePct: round1(after.ratePct - before.ratePct),
  };
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** Picks the real suspects of the selected plant for the trace scene. */
export function plantFacts(overview: Overview | null, factors: RiskFactor[]): PlantFacts {
  if (!overview) return {};
  const strongest = (dimension: string) => factors.find((f) => f.dimension === dimension);
  const machine = [...overview.defects_by_machine].sort((a, b) => b.defect_rate_pct - a.defect_rate_pct)[0];
  const lot = strongest("material_lot");
  const supplier = strongest("supplier");
  const topDefect = overview.defect_distribution?.[0]?.category;
  return {
    inspected: overview.kpis.total_inspected,
    defective: overview.kpis.defective_products,
    topDefect: topDefect && readable(topDefect),
    machine: machine && { label: machine.machine_code, ratePct: machine.defect_rate_pct },
    lot: lot && {
      label: shortLabel(lot.factor_label),
      ratePct: lot.defect_rate_pct,
      relativeRisk: lot.relative_risk,
    },
    supplier: supplier && { label: shortLabel(supplier.factor_label), ratePct: supplier.defect_rate_pct },
  };
}

/** "SUP-MET-03 (MetroCast Foundry)" becomes "SUP-MET-03". */
const shortLabel = (label: string) => label.replace(/\s*\(.*\)$/, "");
