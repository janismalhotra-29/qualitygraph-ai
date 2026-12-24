import { describe, expect, it } from "vitest";
import { changeOverPeriod, plantFacts, totals, trendInWindow, verdictFor } from "@/features/overview/summary";
import type { Overview, RiskFactor } from "@/features/overview/types";

const day = (date: string, total_inspected: number, defective: number) => ({
  date,
  total_inspected,
  defective,
  defect_rate_pct: (defective / total_inspected) * 100,
});
const trend = [day("2026-12-01", 10, 0), day("2026-12-02", 10, 1), day("2026-12-03", 10, 3), day("2026-12-04", 10, 4)];

describe("overview summary", () => {
  it("weights the defect rate by parts inspected", () => {
    expect(totals([day("a", 90, 0), day("b", 10, 10)]).ratePct).toBe(10);
    expect(totals([]).ratePct).toBe(0);
  });

  it("compares the two halves of the period, and only with enough data", () => {
    expect(changeOverPeriod(trend)).toEqual({ inspected: 0, defective: 6, ratePct: 30 });
    expect(changeOverPeriod(trend.slice(0, 3))).toBeNull();
  });

  it("limits the trend to the chosen window", () => {
    const long = Array.from({ length: 20 }, (_, i) => day(String(i), 1, 0));
    expect(trendInWindow(long, "7d")).toHaveLength(7);
    expect(trendInWindow(long, "all")).toHaveLength(20);
  });

  it("names the selected plant's own suspects", () => {
    const overview = {
      kpis: { total_inspected: 40, defective_products: 8 },
      defect_distribution: [{ category: "surface_defect", count: 5, pct: 62 }],
      defects_by_machine: [
        { machine_code: "B-1", defect_rate_pct: 4 },
        { machine_code: "B-2", defect_rate_pct: 21 },
      ],
    } as unknown as Overview;
    const factors = [
      { dimension: "material_lot", factor_label: "LOT-9 (Al 6061)", defect_rate_pct: 30, relative_risk: 6.5 },
    ] as RiskFactor[];

    const facts = plantFacts(overview, factors);
    expect(facts.machines.map((m) => m.label)).toEqual(["B-2", "B-1"]);
    expect(facts.lot).toEqual({ label: "LOT-9", ratePct: 30, relativeRisk: 6.5 });
    expect(facts.supplier).toBeUndefined();
    expect(facts.topDefect).toBe("surface defect");
    expect(plantFacts(null, factors)).toEqual({ machines: [] });
  });

  it("names a suspect only when the statistics support it", () => {
    const overview = { kpis: { total_inspected: 40, defective_products: 8 } } as unknown as Overview;
    const lot = {
      dimension: "material_lot",
      factor_label: "LOT-9 (Al 6061)",
      defective_count: 6,
      sample_size: 10,
      relative_risk: 5,
      p_value: 0.001,
    } as RiskFactor;
    expect(verdictFor(overview, [lot]).title).toBe("Check material lot LOT-9 first");
    expect(verdictFor(overview, [lot]).reason).toContain("not proof of cause");
    expect(verdictFor(overview, [{ ...lot, p_value: 0.4 }]).title).toBe("No single suspect stands out");
    expect(verdictFor(overview, []).title).toBe("No single suspect stands out");
  });
});
