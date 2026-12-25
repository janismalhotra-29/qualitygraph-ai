import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { traceBlastRadius, type SourceType } from "@/engine/blastRadius";
import { buildGraph } from "@/engine/graph";
import { findAffectedBatches } from "@/engine/impact";
import { buildOverview } from "@/engine/overview";
import { analyzeRootCause } from "@/engine/rootCause";
import type { Plant } from "@/engine/types";

/**
 * The same questions, answered earlier by the Python service (scipy, pandas, NetworkX).
 * Wording and names of money fields changed since, so only facts are compared.
 */
/** Demo costs were in dollars then. */
const RUPEES_PER_DOLLAR = 85;

const PRIORITIES: Record<string, string> = {
  "P1 - Immediate Containment": "1. Hold now",
  "P1 - Customer Trace / Notification Review": "1. Tell the customer",
  "P2 - Hold & Targeted Inspection": "2. Hold and inspect",
  "P3 - Sampling Audit": "3. Check a sample",
  Cleared: "Cleared",
};

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const pick = (row: Json, keys: string[]) => Object.fromEntries(keys.map((k) => [k, row[k]]));
const sortBy = (rows: Json[], keys: string[]) =>
  rows.map((r) => JSON.stringify(pick(r, keys))).sort();

describe.each(["fac_precision_forge", "fac_apex_castings"])("%s", (id) => {
  const plant: Plant = read(`public/plants/${id}.json`);
  const golden: Record<string, Json> = read(`src/__tests__/golden/${id}.json`);
  const answers = (prefix: string) =>
    Object.entries(golden)
      .filter(([url]) => url.startsWith(prefix))
      .map(([url, value]) => ({ query: new URL(url, "http://x").searchParams, value }));

  it("overview", () => {
    const [{ value: old }] = answers("/api/dashboard/overview");
    const mine = buildOverview(plant);
    const { estimated_scrap_rework_cost_usd: oldCost, ...oldKpis } = old.kpis;
    const { estimated_scrap_rework_cost: cost, ...kpis } = mine.kpis;
    expect(kpis).toEqual(expect.objectContaining(oldKpis));
    expect(cost / RUPEES_PER_DOLLAR).toBeCloseTo(oldCost, 1);
    expect(mine.factory_health).toEqual(old.factory_health);
    expect(mine.defect_trend).toEqual(old.defect_trend);
    expect(sortBy(mine.defect_distribution, ["category", "count", "pct"])).toEqual(
      sortBy(old.defect_distribution, ["category", "count", "pct"])
    );
    for (const key of ["defects_by_machine", "defects_by_supplier", "defects_by_shift"] as const) {
      const fields = Object.keys(mine[key][0]);
      expect(sortBy(mine[key], fields)).toEqual(sortBy(old[key], fields));
    }
  });

  it("root cause, for every defect type", () => {
    const cases = answers("/api/analytics/root-cause");
    expect(cases.length).toBeGreaterThan(0);
    for (const { query, value: old } of cases) {
      const mine = analyzeRootCause(plant, query.get("defect_category") ?? "all");
      const facts = [
        "dimension", "factor_id", "sample_size", "defective_count", "defect_rate_pct",
        "rest_of_plant_rate_pct", "relative_risk", "odds_ratio", "haldane_corrected", "p_value",
        "strength_score", "linked_batches",
      ];
      expect(mine.ranked_factors.map((f) => pick(f, facts))).toEqual(old.ranked_factors.map((f: Json) => pick(f, facts)));
      expect(mine.low_sample_factors).toHaveLength(old.low_sample_factors.length);
    }
  });

  it("affected batches, for every focus", () => {
    for (const { query, value: old } of answers("/api/impact/batches")) {
      const mine = findAffectedBatches(plant, {
        lotId: query.get("lot_id") ?? undefined,
        machineId: query.get("machine_id") ?? undefined,
        supplierId: query.get("supplier_id") ?? undefined,
      });
      const facts = ["batch_code", "risk_score", "recommended_priority", "defective_count"];
      const reworded = old.affected_batches.map((b: Json) => ({
        ...b,
        recommended_priority: PRIORITIES[b.recommended_priority],
      }));
      expect(sortBy(mine.affected_batches, facts)).toEqual(sortBy(reworded, facts));
      const { estimated_exposure, ...units } = mine.inventory_summary;
      expect(old.inventory_summary).toEqual(expect.objectContaining(units));
      expect(estimated_exposure / RUPEES_PER_DOLLAR).toBeCloseTo(old.inventory_summary.estimated_exposure_usd, 1);
    }
  });

  it("damage traced from every source", () => {
    const cases = answers("/api/blast-radius");
    expect(cases.length).toBeGreaterThan(0);
    for (const { query, value: old } of cases) {
      const mine = traceBlastRadius(plant, query.get("source_type") as SourceType, query.get("source_id")!);
      expect(mine.source).toEqual(expect.objectContaining(pick(old.source, ["source_type", "source_id"])));
      expect(mine.summary).toEqual(old.summary);
      const facts = ["batch_code", "explicit_status", "uninspected_quantity", "lineage_path"];
      expect(sortBy(mine.affected_batches, facts)).toEqual(sortBy(old.affected_batches, facts));
      expect(mine.graph.nodes.map((n) => n.id).sort()).toEqual(old.graph.nodes.map((n: Json) => n.id).sort());
      expect(mine.graph.edges.map((e) => e.id).sort()).toEqual(old.graph.edges.map((e: Json) => e.id).sort());
    }
  });

  it("production graph", () => {
    for (const { query, value: old } of answers("/api/graph/production")) {
      const mine = buildGraph(plant, {
        focusId: query.get("focus_node_id") ?? undefined,
        onlySuspicious: query.get("only_suspicious") === "true",
      });
      expect(mine.nodes.map((n) => `${n.id} ${n.data.risk} ${n.data.defectRatePct}`).sort()).toEqual(
        old.nodes.map((n: Json) => `${n.id} ${n.data.risk} ${n.data.defectRatePct}`).sort()
      );
      expect(mine.edges.map((e) => e.id).sort()).toEqual(old.edges.map((e: Json) => e.id).sort());
    }
  });
});
