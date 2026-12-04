"""Interactive Production Relationship Graph builder backed by NetworkX."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

import networkx as nx
from sqlalchemy.orm import Session

from app.db.models import (
    InspectionRecord,
    Machine,
    MaterialLot,
    ProductionBatch,
    Supplier,
)


def build_production_graph(
    db: Session,
    factory_id: str,
    focus_node_id: str | None = None,
    only_suspicious: bool = False,
) -> dict[str, Any]:
    """Construct layered React Flow graph from Suppliers -> Lots -> Batches -> Machines/Shifts -> Defects."""
    suppliers = db.query(Supplier).filter(Supplier.factory_id == factory_id).all()
    lots = db.query(MaterialLot).filter(MaterialLot.factory_id == factory_id).all()
    machines = db.query(Machine).filter(Machine.factory_id == factory_id).all()
    batches = db.query(ProductionBatch).filter(ProductionBatch.factory_id == factory_id).all()
    inspections = db.query(InspectionRecord).filter(InspectionRecord.factory_id == factory_id).all()

    G = nx.DiGraph()

    insp_by_batch: dict[str, list[InspectionRecord]] = defaultdict(list)
    for i in inspections:
        insp_by_batch[i.batch_id].append(i)

    # Compute defect rate per entity for risk coloring
    lot_stats = defaultdict(lambda: [0, 0])
    mch_stats = defaultdict(lambda: [0, 0])
    sup_stats = defaultdict(lambda: [0, 0])
    shift_stats = defaultdict(lambda: [0, 0])

    lot_map = {l.id: l for l in lots}
    for b in batches:
        bi = insp_by_batch.get(b.id, [])
        tot = len(bi)
        dfd = sum(1 for x in bi if x.is_defective)
        lot_stats[b.material_lot_id][0] += tot
        lot_stats[b.material_lot_id][1] += dfd
        mch_stats[b.machine_id][0] += tot
        mch_stats[b.machine_id][1] += dfd
        shift_stats[b.shift][0] += tot
        shift_stats[b.shift][1] += dfd
        lot = lot_map.get(b.material_lot_id)
        if lot:
            sup_stats[lot.supplier_id][0] += tot
            sup_stats[lot.supplier_id][1] += dfd

    def risk_level(defects: int, total: int) -> tuple[str, float]:
        rate = (defects / total * 100.0) if total else 0.0
        if rate >= 18.0:
            return ("high", round(rate, 1))
        if rate >= 8.0:
            return ("elevated", round(rate, 1))
        return ("normal", round(rate, 1))

    # Add nodes with layered positions
    nodes_out: list[dict[str, Any]] = []
    edges_out: list[dict[str, Any]] = []

    # Layer 0: Suppliers (x=40)
    for idx, s in enumerate(suppliers):
        tot, dfd = sup_stats[s.id]
        rl, rate = risk_level(dfd, tot)
        nid = f"sup:{s.id}"
        G.add_node(nid, node_type="supplier", risk=rl)
        nodes_out.append(
            {
                "id": nid,
                "type": "productionNode",
                "position": {"x": 40, "y": 60 + idx * 145},
                "data": {
                    "id": s.id,
                    "nodeType": "supplier",
                    "code": s.supplier_code,
                    "label": s.name,
                    "subtitle": s.material_specialty,
                    "risk": rl,
                    "defectRatePct": rate,
                    "inspected": tot,
                    "defective": dfd,
                    "meta": {"region": s.region, "tier": s.quality_tier},
                },
            }
        )

    # Layer 1: Material Lots (x=320)
    for idx, l in enumerate(lots):
        tot, dfd = lot_stats[l.id]
        rl, rate = risk_level(dfd, tot)
        nid = f"lot:{l.id}"
        G.add_node(nid, node_type="material_lot", risk=rl)
        nodes_out.append(
            {
                "id": nid,
                "type": "productionNode",
                "position": {"x": 320, "y": 40 + idx * 125},
                "data": {
                    "id": l.id,
                    "nodeType": "material_lot",
                    "code": l.lot_code,
                    "label": l.lot_code,
                    "subtitle": f"{l.grade} • {l.quantity_kg:.0f} kg",
                    "risk": rl,
                    "defectRatePct": rate,
                    "inspected": tot,
                    "defective": dfd,
                    "meta": {"received_date": l.received_date, "certificate": l.certificate_status},
                },
            }
        )
        edges_out.append(
            {
                "id": f"e_sup_{l.supplier_id}_{l.id}",
                "source": f"sup:{l.supplier_id}",
                "target": nid,
                "label": "supplied lot",
                "animated": rl == "high",
                "data": {"risk": rl},
            }
        )
        G.add_edge(f"sup:{l.supplier_id}", nid)

    # Layer 2: Production Batches (x=620)
    sorted_batches = sorted(batches, key=lambda b: b.production_date)
    for idx, b in enumerate(sorted_batches):
        bi = insp_by_batch.get(b.id, [])
        tot = len(bi)
        dfd = sum(1 for x in bi if x.is_defective)
        rl, rate = risk_level(dfd, tot)
        if b.investigation_status in ("under_investigation", "verified_defect") and rl == "normal":
            rl = "elevated"
        nid = f"batch:{b.id}"
        G.add_node(nid, node_type="batch", risk=rl)
        nodes_out.append(
            {
                "id": nid,
                "type": "productionNode",
                "position": {"x": 620, "y": 20 + idx * 96},
                "data": {
                    "id": b.id,
                    "nodeType": "batch",
                    "code": b.batch_code,
                    "label": b.batch_code,
                    "subtitle": f"{b.product_category} ({b.quantity_produced} units)",
                    "risk": rl,
                    "defectRatePct": rate,
                    "inspected": tot,
                    "defective": dfd,
                    "meta": {
                        "shift": b.shift,
                        "date": b.production_date,
                        "dispatch_status": b.dispatch_status,
                        "investigation_status": b.investigation_status,
                    },
                },
            }
        )
        edges_out.append(
            {
                "id": f"e_lot_{b.material_lot_id}_{b.id}",
                "source": f"lot:{b.material_lot_id}",
                "target": nid,
                "label": "used material",
                "animated": rl == "high",
                "data": {"risk": rl},
            }
        )
        G.add_edge(f"lot:{b.material_lot_id}", nid)

        edges_out.append(
            {
                "id": f"e_mch_{b.id}_{b.machine_id}",
                "source": nid,
                "target": f"machine:{b.machine_id}",
                "label": f"{b.shift} shift",
                "animated": rl == "high",
                "data": {"risk": rl},
            }
        )
        G.add_edge(nid, f"machine:{b.machine_id}")

        edges_out.append(
            {
                "id": f"e_shf_{b.id}_{b.shift}",
                "source": nid,
                "target": f"shift:{b.shift}",
                "label": "shift",
                "animated": False,
                "data": {"risk": rl},
            }
        )
        G.add_edge(nid, f"shift:{b.shift}")

    # Layer 3: Machines & Shifts (x=940)
    for idx, m in enumerate(machines):
        tot, dfd = mch_stats[m.id]
        rl, rate = risk_level(dfd, tot)
        nid = f"machine:{m.id}"
        G.add_node(nid, node_type="machine", risk=rl)
        nodes_out.append(
            {
                "id": nid,
                "type": "productionNode",
                "position": {"x": 940, "y": 40 + idx * 140},
                "data": {
                    "id": m.id,
                    "nodeType": "machine",
                    "code": m.machine_code,
                    "label": m.name,
                    "subtitle": f"{m.line_name} • Cal: {m.last_calibrated_at}",
                    "risk": rl,
                    "defectRatePct": rate,
                    "inspected": tot,
                    "defective": dfd,
                    "meta": {"status": m.status, "machine_type": m.machine_type},
                },
            }
        )

    shift_list = sorted(shift_stats.keys())
    for idx, sh in enumerate(shift_list):
        tot, dfd = shift_stats[sh]
        rl, rate = risk_level(dfd, tot)
        nid = f"shift:{sh}"
        G.add_node(nid, node_type="shift", risk=rl)
        nodes_out.append(
            {
                "id": nid,
                "type": "productionNode",
                "position": {"x": 940, "y": 640 + idx * 110},
                "data": {
                    "id": sh,
                    "nodeType": "shift",
                    "code": f"SHIFT-{sh.upper()}",
                    "label": f"{sh} Shift",
                    "subtitle": "Production Crew Window",
                    "risk": rl,
                    "defectRatePct": rate,
                    "inspected": tot,
                    "defective": dfd,
                    "meta": {},
                },
            }
        )

    # Layer 4: Defect Mode Summary Nodes (x=1250) connected from machines with defects
    defect_clusters: dict[str, dict[str, Any]] = defaultdict(lambda: {"count": 0, "batches": set(), "machines": set()})
    for b in batches:
        for i in insp_by_batch.get(b.id, []):
            if i.is_defective:
                dc = i.defect_category
                defect_clusters[dc]["count"] += 1
                defect_clusters[dc]["batches"].add(b.batch_code)
                defect_clusters[dc]["machines"].add(b.machine_id)

    for idx, (dc, info) in enumerate(sorted(defect_clusters.items(), key=lambda x: x[1]["count"], reverse=True)):
        nid = f"defect:{dc}"
        G.add_node(nid, node_type="defect", risk="high" if info["count"] >= 8 else "elevated")
        nodes_out.append(
            {
                "id": nid,
                "type": "productionNode",
                "position": {"x": 1250, "y": 80 + idx * 140},
                "data": {
                    "id": dc,
                    "nodeType": "defect",
                    "code": dc.upper(),
                    "label": f"{dc.replace('_', ' ').title()} Cluster",
                    "subtitle": f"{info['count']} defective parts across {len(info['batches'])} batches",
                    "risk": "high" if info["count"] >= 8 else "elevated",
                    "defectRatePct": 100.0,
                    "inspected": info["count"],
                    "defective": info["count"],
                    "meta": {"batches": sorted(info["batches"])},
                },
            }
        )
        for mid in info["machines"]:
            edges_out.append(
                {
                    "id": f"e_mch_def_{mid}_{dc}",
                    "source": f"machine:{mid}",
                    "target": nid,
                    "label": "observed defect",
                    "animated": info["count"] >= 8,
                    "data": {"risk": "high" if info["count"] >= 8 else "elevated"},
                }
            )
            G.add_edge(f"machine:{mid}", nid)

    if only_suspicious:
        keep_ids = {n["id"] for n in nodes_out if n["data"]["risk"] in ("high", "elevated")}
        # Expand one hop upstream/downstream from high-risk nodes so context remains connected
        expanded = set(keep_ids)
        for nid in list(keep_ids):
            if nid in G:
                expanded.update(G.predecessors(nid))
                expanded.update(G.successors(nid))
        nodes_out = [n for n in nodes_out if n["id"] in expanded]
        edges_out = [e for e in edges_out if e["source"] in expanded and e["target"] in expanded]

    if focus_node_id and focus_node_id in G:
        anc = nx.ancestors(G, focus_node_id)
        desc = nx.descendants(G, focus_node_id)
        rel = anc | desc | {focus_node_id}
        for n in nodes_out:
            n["data"]["highlighted"] = n["id"] in rel
            n["data"]["dimmed"] = n["id"] not in rel
        for e in edges_out:
            e["data"]["highlighted"] = e["source"] in rel and e["target"] in rel

    return {
        "factory_id": factory_id,
        "node_count": len(nodes_out),
        "edge_count": len(edges_out),
        "nodes": nodes_out,
        "edges": edges_out,
    }
