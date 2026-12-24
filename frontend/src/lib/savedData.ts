/**
 * Answers API reads from the saved copy in public/demo-data (see
 * scripts/capture-demo-data.mjs). Only the demo plants are covered.
 */

interface SavedInspection {
  product_code: string;
  batch_code: string;
  product_category: string;
  defect_category: string;
  inspector_name: string;
  inspection_date: string;
  is_defective: boolean;
  confidence: number;
}

interface SavedPlant {
  responses: Record<string, unknown>;
  inspections: SavedInspection[];
}

export interface SavedGraph {
  nodes: Array<{ id: string; data: Record<string, unknown> }>;
  edges: Array<{ id: string; source: string; target: string; data?: Record<string, unknown> }>;
}

const files = new Map<string, Promise<unknown>>();

function loadFile<T>(name: string): Promise<T | undefined> {
  let file = files.get(name);
  if (!file) {
    file = fetch(`/demo-data/${encodeURIComponent(name)}.json`)
      .then((res) => (res.ok ? res.json() : undefined))
      .catch(() => {
        files.delete(name);
        return undefined;
      });
    files.set(name, file);
  }
  return file as Promise<T | undefined>;
}

export async function readSaved(path: string): Promise<unknown> {
  const url = new URL(path, "http://saved");
  const plantId = url.searchParams.get("factory_id") ?? url.pathname.match(/^\/api\/factory\/([^/]+)/)?.[1];
  if (!plantId) return (await loadFile<Record<string, unknown>>("shared"))?.[url.pathname];

  const plant = await loadFile<SavedPlant>(decodeURIComponent(plantId));
  if (!plant) return undefined;
  if (url.pathname === "/api/inspections") return queryInspections(plant.inspections, url.searchParams);

  const focus = url.searchParams.get("focus_node_id");
  url.searchParams.delete("focus_node_id");
  const query = url.searchParams.toString();
  const saved = plant.responses[url.pathname + (query && `?${query}`)];
  return saved && focus ? focusGraph(saved as SavedGraph, focus) : saved;
}

/** Same filters, order and paging as GET /api/inspections. */
export function queryInspections(all: SavedInspection[], params: URLSearchParams) {
  const category = params.get("defect_category") ?? "all";
  const status = params.get("status") ?? "all";
  const search = params.get("search")?.trim().toLowerCase();
  const sortBy = params.get("sort_by") ?? "inspection_date";
  const direction = params.get("sort_dir") === "asc" ? 1 : -1;
  const pageSize = Number(params.get("page_size") ?? 12);

  const matches = all.filter(
    (r) =>
      (category === "all" || r.defect_category === category) &&
      (status === "all" || r.is_defective === (status === "defective")) &&
      (!search ||
        [r.product_code, r.batch_code, r.product_category, r.defect_category, r.inspector_name].some((text) =>
          text?.toLowerCase().includes(search)
        ))
  );
  const sortKey = (r: SavedInspection) =>
    sortBy === "status" ? Number(r.is_defective) : (r[sortBy as keyof SavedInspection] ?? "");
  matches.sort((a, b) => {
    const x = sortKey(a);
    const y = sortKey(b);
    return (x < y ? -1 : x > y ? 1 : 0) * direction || Number(b.is_defective) - Number(a.is_defective);
  });

  const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.min(Number(params.get("page") ?? 1), totalPages);
  return {
    items: matches.slice((page - 1) * pageSize, page * pageSize),
    total: matches.length,
    page,
    page_size: pageSize,
    total_pages: totalPages,
  };
}

/** Marks everything upstream and downstream of a node, as the server does for `focus_node_id`. */
export function focusGraph(graph: SavedGraph, focusId: string): SavedGraph {
  if (!graph.nodes.some((n) => n.id === focusId)) return graph;
  const related = new Set([focusId]);
  const walk = (from: "source" | "target", to: "source" | "target") => {
    const queue = [focusId];
    for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
      for (const edge of graph.edges) {
        if (edge[from] !== id || related.has(edge[to])) continue;
        related.add(edge[to]);
        queue.push(edge[to]);
      }
    }
  };
  walk("source", "target");
  walk("target", "source");
  return {
    ...graph,
    nodes: graph.nodes.map((n) => ({
      ...n,
      data: { ...n.data, highlighted: related.has(n.id), dimmed: !related.has(n.id) },
    })),
    edges: graph.edges.map((e) => ({
      ...e,
      data: { ...e.data, highlighted: related.has(e.source) && related.has(e.target) },
    })),
  };
}
