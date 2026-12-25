import { groupBy, indexPlant, tally, type Tally } from "./plantIndex";
import { percent, sum } from "./stats";
import type { Batch, Plant } from "./types";

type Risk = "high" | "elevated" | "normal";

interface GraphNode {
  id: string;
  type: "productionNode";
  position: { x: number; y: number };
  data: {
    id: string;
    nodeType: string;
    code: string;
    label: string;
    subtitle: string;
    risk: Risk;
    defectRatePct: number;
    inspected: number;
    defective: number;
    meta: Record<string, unknown>;
    highlighted?: boolean;
    dimmed?: boolean;
  };
}

interface GraphEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  animated: boolean;
  data: { risk: Risk; highlighted?: boolean };
}

/** From this many defects of one type, the type itself is marked high risk. */
const MANY_DEFECTS = 8;

const riskOf = (ratePct: number): Risk => (ratePct >= 18 ? "high" : ratePct >= 8 ? "elevated" : "normal");

export const titleCase = (text: string) =>
  text.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

/** The plant as a network: supplier, lot, batch, machine and shift, defect type. */
export function buildGraph(plant: Plant, { focusId, onlySuspicious = false }: { focusId?: string; onlySuspicious?: boolean }) {
  const index = indexPlant(plant);
  let nodes: GraphNode[] = [];
  let edges: GraphEdge[] = [];

  const tallyOf = (batches: Batch[]): Tally => {
    const tallies = batches.map((b) => tally(index.inspectionsOf(b)));
    return { total: sum(tallies, (t) => t.total), defective: sum(tallies, (t) => t.defective) };
  };
  const addNode = (
    id: string,
    [x, y]: [number, number],
    { total, defective }: Tally,
    data: Pick<GraphNode["data"], "id" | "nodeType" | "code" | "label" | "subtitle" | "meta"> & { risk?: Risk }
  ) => {
    const rate = percent(defective, total);
    const risk = data.risk ?? riskOf(total ? (defective / total) * 100 : 0);
    nodes.push({
      id,
      type: "productionNode",
      position: { x, y },
      data: { ...data, risk, defectRatePct: rate, inspected: total, defective },
    });
    return risk;
  };
  const addEdge = (id: string, source: string, target: string, label: string, risk: Risk, animated = risk === "high") =>
    edges.push({ id, source, target, label, animated, data: { risk } });

  plant.suppliers.forEach((s, i) => {
    const made = plant.batches.filter((b) => index.originOf(b).supplier?.id === s.id);
    addNode(`sup:${s.id}`, [40, 60 + i * 145], tallyOf(made), {
      id: s.id,
      nodeType: "supplier",
      code: s.supplier_code,
      label: s.name,
      subtitle: s.material_specialty,
      meta: { region: s.region, tier: s.quality_tier },
    });
  });

  plant.lots.forEach((l, i) => {
    const risk = addNode(`lot:${l.id}`, [320, 40 + i * 125], tallyOf(plant.batches.filter((b) => b.material_lot_id === l.id)), {
      id: l.id,
      nodeType: "material_lot",
      code: l.lot_code,
      label: l.lot_code,
      subtitle: `${l.grade} • ${l.quantity_kg.toFixed(0)} kg`,
      meta: { received_date: l.received_date, certificate: l.certificate_status },
    });
    addEdge(`e_sup_${l.supplier_id}_${l.id}`, `sup:${l.supplier_id}`, `lot:${l.id}`, "supplied lot", risk);
  });

  [...plant.batches]
    .sort((a, b) => a.production_date.localeCompare(b.production_date))
    .forEach((b, i) => {
      const counts = tallyOf([b]);
      const byRate = riskOf(counts.total ? (counts.defective / counts.total) * 100 : 0);
      const suspected = b.investigation_status === "under_investigation" || b.investigation_status === "verified_defect";
      const risk = addNode(`batch:${b.id}`, [620, 20 + i * 96], counts, {
        id: b.id,
        nodeType: "batch",
        code: b.batch_code,
        label: b.batch_code,
        subtitle: `${b.product_category} (${b.quantity_produced} units)`,
        risk: suspected && byRate === "normal" ? "elevated" : byRate,
        meta: {
          shift: b.shift,
          date: b.production_date,
          dispatch_status: b.dispatch_status,
          investigation_status: b.investigation_status,
        },
      });
      addEdge(`e_lot_${b.material_lot_id}_${b.id}`, `lot:${b.material_lot_id}`, `batch:${b.id}`, "used material", risk);
      addEdge(`e_mch_${b.id}_${b.machine_id}`, `batch:${b.id}`, `machine:${b.machine_id}`, `${b.shift} shift`, risk);
      addEdge(`e_shf_${b.id}_${b.shift}`, `batch:${b.id}`, `shift:${b.shift}`, "shift", risk, false);
    });

  plant.machines.forEach((m, i) => {
    addNode(`machine:${m.id}`, [940, 40 + i * 140], tallyOf(plant.batches.filter((b) => b.machine_id === m.id)), {
      id: m.id,
      nodeType: "machine",
      code: m.machine_code,
      label: m.name,
      subtitle: `${m.line_name} • Cal: ${m.last_calibrated_at}`,
      meta: { status: m.status, machine_type: m.machine_type },
    });
  });

  [...groupBy(plant.batches, (b) => b.shift)]
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([shift, batches], i) => {
      addNode(`shift:${shift}`, [940, 640 + i * 110], tallyOf(batches), {
        id: shift,
        nodeType: "shift",
        code: `SHIFT-${shift.toUpperCase()}`,
        label: `${shift} Shift`,
        subtitle: "Production Crew Window",
        meta: {},
      });
    });

  const defects = plant.batches.flatMap((batch) =>
    index
      .inspectionsOf(batch)
      .filter((i) => i.is_defective)
      .map((i) => ({ type: i.defect_category, batch }))
  );
  [...groupBy(defects, (d) => d.type)]
    .sort((a, b) => b[1].length - a[1].length)
    .forEach(([type, found], i) => {
      const risk: Risk = found.length >= MANY_DEFECTS ? "high" : "elevated";
      const batches = [...new Set(found.map((d) => d.batch.batch_code))].sort();
      addNode(`defect:${type}`, [1250, 80 + i * 140], { total: found.length, defective: found.length }, {
        id: type,
        nodeType: "defect",
        code: type.toUpperCase(),
        label: `${titleCase(type)} Cluster`,
        subtitle: `${found.length} defective parts across ${batches.length} batches`,
        risk,
        meta: { batches },
      });
      for (const machineId of new Set(found.map((d) => d.batch.machine_id))) {
        addEdge(`e_mch_def_${machineId}_${type}`, `machine:${machineId}`, `defect:${type}`, "observed defect", risk);
      }
    });

  // Imported records can point to things that were never registered.
  const known = new Set(nodes.map((n) => n.id));
  edges = edges.filter((e) => known.has(e.source) && known.has(e.target));

  if (onlySuspicious) {
    const suspicious = new Set(nodes.filter((n) => n.data.risk !== "normal").map((n) => n.id));
    const keep = new Set(suspicious);
    for (const { source, target } of edges) {
      if (suspicious.has(source)) keep.add(target);
      if (suspicious.has(target)) keep.add(source);
    }
    nodes = nodes.filter((n) => keep.has(n.id));
    edges = edges.filter((e) => keep.has(e.source) && keep.has(e.target));
  }

  if (focusId && known.has(focusId)) {
    const related = new Set([...reach(edges, focusId, "source", "target"), ...reach(edges, focusId, "target", "source")]);
    for (const n of nodes) {
      n.data.highlighted = related.has(n.id);
      n.data.dimmed = !related.has(n.id);
    }
    for (const e of edges) e.data.highlighted = related.has(e.source) && related.has(e.target);
  }

  return { factory_id: plant.factory.id, node_count: nodes.length, edge_count: edges.length, nodes, edges };
}

/** Every node reachable from `start` by following edges in one direction, itself included. */
function reach(edges: GraphEdge[], start: string, from: "source" | "target", to: "source" | "target") {
  const found = new Set([start]);
  const queue = [start];
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    for (const edge of edges) {
      if (edge[from] !== id || found.has(edge[to])) continue;
      found.add(edge[to]);
      queue.push(edge[to]);
    }
  }
  return found;
}
