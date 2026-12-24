import { describe, expect, it } from "vitest";
import { focusGraph, queryInspections, type SavedGraph } from "@/lib/savedData";

const record = (n: number, defect: string) => ({
  product_code: `PRD-${n}`,
  batch_code: `BTH-${n % 2}`,
  product_category: "Valve Housing",
  defect_category: defect,
  inspector_name: "M. Patil",
  inspection_date: `2026-12-0${n}`,
  is_defective: defect !== "normal",
  confidence: n / 10,
});
const all = [record(1, "normal"), record(2, "cracks"), record(3, "normal"), record(4, "pitting"), record(5, "cracks")];
const codes = (query: string) => queryInspections(all, new URLSearchParams(query)).items.map((r) => r.product_code);

describe("saved inspections", () => {
  it("filters, searches and sorts like the API", () => {
    expect(codes("")).toEqual(["PRD-5", "PRD-4", "PRD-3", "PRD-2", "PRD-1"]);
    expect(codes("defect_category=cracks&sort_dir=asc")).toEqual(["PRD-2", "PRD-5"]);
    expect(codes("status=normal&sort_by=confidence")).toEqual(["PRD-3", "PRD-1"]);
    expect(codes("search=bth-0")).toEqual(["PRD-4", "PRD-2"]);
  });

  it("pages, and clamps a page past the end", () => {
    const last = queryInspections(all, new URLSearchParams("page_size=2&page=9"));
    expect(last).toMatchObject({ page: 3, total: 5, total_pages: 3 });
    expect(last.items).toHaveLength(1);
  });
});

describe("saved graph focus", () => {
  it("highlights ancestors and descendants but not siblings", () => {
    const node = (id: string) => ({ id, data: {} });
    const edge = (source: string, target: string) => ({ id: source + target, source, target });
    const graph: SavedGraph = {
      nodes: ["supplier", "lot", "sibling", "batch"].map(node),
      edges: [edge("supplier", "lot"), edge("supplier", "sibling"), edge("lot", "batch")],
    };
    const dimmed = focusGraph(graph, "lot").nodes.filter((n) => n.data.dimmed).map((n) => n.id);
    expect(dimmed).toEqual(["sibling"]);
  });
});
