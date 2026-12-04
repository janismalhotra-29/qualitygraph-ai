"""Blast Radius Intelligence: multi-hop NetworkX downstream lineage and uncertainty tracing."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

import networkx as nx
from sqlalchemy.orm import Session

from app.db.models import (
    InspectionRecord,
    Machine,
    MaintenanceRecord,
    MaterialLot,
    ProductionBatch,
    Supplier,
)


def _derive_explicit_batch_status(
    batch: ProductionBatch,
    insp_total: int,
    confirmed_defects: int,
    uninspected_qty: int,
) -> str:
    """Assign an explicit, honest inspection/exposure status without falsely declaring linked products defective."""
    if batch.investigation_status == "cleared_after_inspection":
        return "Cleared"
    if batch.investigation_status == "verified_defect":
        return "Confirmed Defect"
    if batch.investigation_status == "under_investigation":
        return "Under Investigation"
    if batch.dispatch_status == "dispatched":
        return "Dispatched — Review Required"
    if batch.investigation_status == "needs_inspection" and uninspected_qty > 0:
        return "Awaiting Inspection"
    if batch.investigation_status == "potentially_affected":
        return "Potentially Exposed"
    if confirmed_defects > 0:
        return "Confirmed Defect"
    if uninspected_qty > 0 or insp_total == 0:
        return "Awaiting Inspection"
    return "Potentially Exposed"


def trace_blast_radius(
    db: Session,
    factory_id: str,
    source_type: str,
    source_id: str,
) -> dict[str, Any]:
    """Trace multi-hop downstream production blast radius from any suspected production entity."""
    valid_types = {"supplier", "material_lot", "production_batch", "machine", "shift"}
    if source_type not in valid_types:
        raise ValueError(f"Unsupported source_type '{source_type}'. Choose from {sorted(valid_types)}.")

    suppliers = {s.id: s for s in db.query(Supplier).filter(Supplier.factory_id == factory_id).all()}
    lots = {l.id: l for l in db.query(MaterialLot).filter(MaterialLot.factory_id == factory_id).all()}
    machines = {m.id: m for m in db.query(Machine).filter(Machine.factory_id == factory_id).all()}
    batches = {b.id: b for b in db.query(ProductionBatch).filter(ProductionBatch.factory_id == factory_id).all()}
    inspections = db.query(InspectionRecord).filter(InspectionRecord.factory_id == factory_id).all()
    maint = db.query(MaintenanceRecord).filter(MaintenanceRecord.factory_id == factory_id).all()

    insp_by_batch: dict[str, list[InspectionRecord]] = defaultdict(list)
    orphan_inspections: list[str] = []
    for i in inspections:
        if i.batch_id in batches:
            insp_by_batch[i.batch_id].append(i)
        else:
            orphan_inspections.append(i.product_code)

    maint_by_machine: dict[str, list[MaintenanceRecord]] = defaultdict(list)
    for mr in maint:
        maint_by_machine[mr.machine_id].append(mr)

    # Build strict NetworkX production graph:
    # Supplier -> Material Lot -> Production Batch -> Inventory State / Inspection Summary
    # Machine -> Production Batch; Shift -> Production Batch
    G = nx.DiGraph()
    for s in suppliers.values():
        G.add_node(f"supplier:{s.id}", kind="supplier", entity_id=s.id, label=s.name, code=s.supplier_code)
    for l in lots.values():
        G.add_node(f"material_lot:{l.id}", kind="material_lot", entity_id=l.id, label=l.lot_code, code=l.lot_code)
        if l.supplier_id in suppliers:
            G.add_edge(f"supplier:{l.supplier_id}", f"material_lot:{l.id}", relation="SUPPLIED_LOT")
    for m in machines.values():
        G.add_node(f"machine:{m.id}", kind="machine", entity_id=m.id, label=m.name, code=m.machine_code)

    shifts_seen = sorted({b.shift for b in batches.values()})
    for sh in shifts_seen:
        G.add_node(f"shift:{sh}", kind="shift", entity_id=sh, label=f"{sh} Shift", code=f"SHIFT-{sh.upper()}")

    missing_links: list[str] = []
    if orphan_inspections:
        missing_links.append(
            f"{len(orphan_inspections)} inspection record(s) reference missing production batches ({', '.join(orphan_inspections[:4])})."
        )

    for b in batches.values():
        bnid = f"production_batch:{b.id}"
        G.add_node(bnid, kind="production_batch", entity_id=b.id, label=b.batch_code, code=b.batch_code)
        if b.material_lot_id in lots:
            G.add_edge(f"material_lot:{b.material_lot_id}", bnid, relation="CONSUMED_LOT")
        else:
            missing_links.append(f"Batch {b.batch_code} has missing material_lot reference.")

        if b.machine_id in machines:
            G.add_edge(f"machine:{b.machine_id}", bnid, relation="PRODUCED_ON")
        else:
            missing_links.append(f"Batch {b.batch_code} has missing machine reference.")

        G.add_edge(f"shift:{b.shift}", bnid, relation="OPERATED_IN_SHIFT")

        # Downstream inventory / dispatch state node
        inv_nid = f"inventory:{b.id}"
        G.add_node(inv_nid, kind="inventory", entity_id=b.id, label=f"{b.dispatch_status.replace('_', ' ').title()}", code=b.batch_code)
        G.add_edge(bnid, inv_nid, relation="INVENTORY_STATE")

    root_nid = f"{source_type}:{source_id}"
    if root_nid not in G:
        raise ValueError(f"Suspected source '{source_type}:{source_id}' not found in factory '{factory_id}'.")

    # Downstream reachable batches via NetworkX
    reachable = nx.descendants(G, root_nid) | {root_nid}
    connected_batch_ids = [
        G.nodes[nid]["entity_id"]
        for nid in reachable
        if G.nodes[nid].get("kind") == "production_batch"
    ]

    root_label = G.nodes[root_nid]["label"]
    root_code = G.nodes[root_nid]["code"]

    affected_batches: list[dict[str, Any]] = []
    totals = {
        "affected_batches_count": 0,
        "linked_products_count": 0,
        "inspected_count": 0,
        "confirmed_defective_count": 0,
        "uninspected_quantity": 0,
        "inspected_and_cleared_quantity": 0,
        "dispatched_quantity": 0,
        "batches_with_zero_inspections": 0,
    }

    for bid in connected_batch_ids:
        b = batches[bid]
        lot = lots.get(b.material_lot_id)
        sup = suppliers.get(lot.supplier_id) if lot else None
        mch = machines.get(b.machine_id)
        bi = insp_by_batch.get(b.id, [])
        insp_tot = len(bi)
        conf_def = sum(1 for x in bi if x.is_defective)
        cleared_qty = max(0, insp_tot - conf_def)
        uninspected_qty = max(0, b.quantity_produced - insp_tot)
        dispatched_qty = b.quantity_produced if b.dispatch_status == "dispatched" else 0
        if insp_tot == 0:
            totals["batches_with_zero_inspections"] += 1

        explicit_status = _derive_explicit_batch_status(b, insp_tot, conf_def, uninspected_qty)

        # Shortest graph path from suspected source -> batch for transparent evidence
        bnid = f"production_batch:{b.id}"
        try:
            path_nodes = nx.shortest_path(G, root_nid, bnid)
            path_labels = [G.nodes[p]["code"] for p in path_nodes]
        except nx.NetworkXNoPath:
            path_labels = [root_code, b.batch_code]

        evidence_reasons = [f"NetworkX lineage path: {' → '.join(path_labels)}"]
        if lot:
            evidence_reasons.append(f"Consumed material lot {lot.lot_code} ({lot.grade}) from {sup.name if sup else 'Unknown supplier'}")
        if mch:
            evidence_reasons.append(f"Machined on {mch.machine_code} ({mch.name}) during {b.shift} shift on {b.production_date}")
        if insp_tot == 0:
            evidence_reasons.append("Uncertainty: 0 physical inspections recorded for this batch.")

        totals["affected_batches_count"] += 1
        totals["linked_products_count"] += b.quantity_produced
        totals["inspected_count"] += insp_tot
        totals["confirmed_defective_count"] += conf_def
        totals["uninspected_quantity"] += uninspected_qty
        totals["inspected_and_cleared_quantity"] += cleared_qty
        totals["dispatched_quantity"] += dispatched_qty

        affected_batches.append(
            {
                "batch_id": b.id,
                "batch_code": b.batch_code,
                "product_category": b.product_category,
                "product_name": b.product_name,
                "production_date": b.production_date,
                "shift": b.shift,
                "unit_cost_usd": b.unit_cost_usd,
                "connected_suspected_source": f"{root_code} ({root_label})",
                "material_lot_id": b.material_lot_id,
                "material_lot_code": lot.lot_code if lot else "Missing",
                "supplier_name": sup.name if sup else "Missing",
                "machine_id": b.machine_id,
                "machine_code": mch.machine_code if mch else "Missing",
                "linked_products_count": b.quantity_produced,
                "inspected_count": insp_tot,
                "confirmed_defective_product_count": conf_def,
                "uninspected_quantity": uninspected_qty,
                "inspected_and_cleared_quantity": cleared_qty,
                "dispatched_quantity": dispatched_qty,
                "dispatch_status": b.dispatch_status,
                "explicit_status": explicit_status,
                "lineage_path": path_labels,
                "evidence_reasons": evidence_reasons,
            }
        )

    affected_batches.sort(
        key=lambda r: (
            r["explicit_status"] != "Cleared",
            r["confirmed_defective_product_count"],
            r["uninspected_quantity"],
        ),
        reverse=True,
    )

    # Construct focused interactive React Flow graph for the Blast Radius view
    rf_nodes: list[dict[str, Any]] = []
    rf_edges: list[dict[str, Any]] = []
    seen_nodes: set[str] = set()

    # Collect unique upstream suppliers/lots/machines/shifts involved in the connected batches
    sup_ids = sorted({lots[batches[bid].material_lot_id].supplier_id for bid in connected_batch_ids if batches[bid].material_lot_id in lots and lots[batches[bid].material_lot_id].supplier_id in suppliers})
    lot_ids = sorted({batches[bid].material_lot_id for bid in connected_batch_ids if batches[bid].material_lot_id in lots})
    mch_ids = sorted({batches[bid].machine_id for bid in connected_batch_ids if batches[bid].machine_id in machines})
    sh_ids = sorted({batches[bid].shift for bid in connected_batch_ids})

    def add_rf_node(nid: str, x: int, y: int, kind: str, code: str, title: str, subtitle: str, status: str, record: dict[str, Any], evidence: str) -> None:
        if nid in seen_nodes:
            return
        seen_nodes.add(nid)
        rf_nodes.append(
            {
                "id": nid,
                "type": "blastNode",
                "position": {"x": x, "y": y},
                "data": {
                    "id": nid,
                    "kind": kind,
                    "code": code,
                    "title": title,
                    "subtitle": subtitle,
                    "status": status,
                    "isSource": nid == root_nid,
                    "record": record,
                    "evidence": evidence,
                },
            }
        )

    for idx, sid in enumerate(sup_ids):
        s = suppliers[sid]
        add_rf_node(
            f"supplier:{sid}", 20, 40 + idx * 140, "supplier", s.supplier_code, s.name, s.material_specialty,
            "Suspected Source" if f"supplier:{sid}" == root_nid else "Upstream Supplier",
            {"supplier_code": s.supplier_code, "name": s.name, "region": s.region, "tier": s.quality_tier, "specialty": s.material_specialty},
            f"Registered raw-material supplier ({s.quality_tier}, {s.region}).",
        )

    for idx, lid in enumerate(lot_ids):
        l = lots[lid]
        add_rf_node(
            f"material_lot:{lid}", 300, 40 + idx * 130, "material_lot", l.lot_code, l.lot_code, f"{l.grade} • {l.quantity_kg:.0f} kg",
            "Suspected Source" if f"material_lot:{lid}" == root_nid else "Material Lot",
            {"lot_code": l.lot_code, "material_type": l.material_type, "grade": l.grade, "received_date": l.received_date, "certificate_status": l.certificate_status},
            f"Lot received {l.received_date}; COA status: {l.certificate_status}.",
        )
        if l.supplier_id in suppliers and f"supplier:{l.supplier_id}" in seen_nodes:
            rf_edges.append({"id": f"e_s_{l.supplier_id}_{lid}", "source": f"supplier:{l.supplier_id}", "target": f"material_lot:{lid}", "label": "supplied lot", "animated": True})

    # If source is machine or shift, add them at x=300 below lots
    if source_type == "machine" or mch_ids:
        base_y = max(40 + len(lot_ids) * 130, 40)
        for idx, mid in enumerate(mch_ids):
            m = machines[mid]
            m_maint = maint_by_machine.get(mid, [])
            add_rf_node(
                f"machine:{mid}", 300, base_y + idx * 125, "machine", m.machine_code, m.name, f"{m.line_name} • {m.status}",
                "Suspected Source" if f"machine:{mid}" == root_nid else "Production Machine",
                {"machine_code": m.machine_code, "name": m.name, "machine_type": m.machine_type, "last_calibrated_at": m.last_calibrated_at, "maintenance_events": len(m_maint)},
                f"Last calibrated {m.last_calibrated_at}; {len(m_maint)} maintenance log(s) linked.",
            )

    if source_type == "shift":
        for idx, sh in enumerate(sh_ids):
            add_rf_node(
                f"shift:{sh}", 300, 40 + (len(lot_ids) + len(mch_ids) + idx) * 120, "shift", f"SHIFT-{sh.upper()}", f"{sh} Shift", "Production Crew Window",
                "Suspected Source",
                {"shift": sh},
                f"Production runs operated during {sh} shift.",
            )

    for idx, b_row in enumerate(affected_batches):
        bid = b_row["batch_id"]
        bnid = f"production_batch:{bid}"
        add_rf_node(
            bnid, 620, 20 + idx * 120, "production_batch", b_row["batch_code"], b_row["batch_code"],
            f"{b_row['linked_products_count']} units • {b_row['confirmed_defective_product_count']} defects",
            b_row["explicit_status"],
            b_row,
            " | ".join(b_row["evidence_reasons"]),
        )
        lid = b_row["material_lot_id"]
        if f"material_lot:{lid}" in seen_nodes:
            rf_edges.append({"id": f"e_l_{lid}_{bid}", "source": f"material_lot:{lid}", "target": bnid, "label": "consumed lot", "animated": b_row["explicit_status"] != "Cleared"})
        mid = b_row["machine_id"]
        if f"machine:{mid}" in seen_nodes:
            rf_edges.append({"id": f"e_m_{mid}_{bid}", "source": f"machine:{mid}", "target": bnid, "label": f"{b_row['shift']} shift", "animated": False})
        if f"shift:{b_row['shift']}" in seen_nodes:
            rf_edges.append({"id": f"e_sh_{b_row['shift']}_{bid}", "source": f"shift:{b_row['shift']}", "target": bnid, "label": "shift", "animated": True})

        # Layer 3: Downstream Inspection & Inventory/Dispatch node
        inv_nid = f"inventory:{bid}"
        add_rf_node(
            inv_nid, 950, 20 + idx * 120, "inventory", b_row["dispatch_status"].upper(),
            f"{b_row['dispatch_status'].replace('_', ' ').title()} ({b_row['linked_products_count']} u)",
            f"Cleared: {b_row['inspected_and_cleared_quantity']} | Uninspected: {b_row['uninspected_quantity']}",
            b_row["explicit_status"],
            {
                "batch_code": b_row["batch_code"],
                "dispatch_status": b_row["dispatch_status"],
                "explicit_status": b_row["explicit_status"],
                "confirmed_defective": b_row["confirmed_defective_product_count"],
                "inspected_and_cleared": b_row["inspected_and_cleared_quantity"],
                "uninspected_quantity": b_row["uninspected_quantity"],
                "dispatched_quantity": b_row["dispatched_quantity"],
            },
            f"Derived from {b_row['inspected_count']} inspection(s) and batch dispatch status '{b_row['dispatch_status']}'.",
        )
        rf_edges.append({"id": f"e_inv_{bid}", "source": bnid, "target": inv_nid, "label": "inventory state", "animated": b_row["dispatch_status"] == "dispatched"})

    return {
        "factory_id": factory_id,
        "source": {"source_type": source_type, "source_id": source_id, "code": root_code, "label": root_label},
        "summary": totals,
        "uncertainty_report": {
            "has_uncertainty": bool(missing_links or totals["uninspected_quantity"] > 0),
            "uninspected_units_total": totals["uninspected_quantity"],
            "batches_with_zero_inspections": totals["batches_with_zero_inspections"],
            "missing_links": missing_links,
            "note": (
                "Connected uninspected units are marked 'Awaiting Inspection' or 'Potentially Exposed' — "
                "never automatically classified as defective without physical QC inspection."
            ),
        },
        "affected_batches": affected_batches,
        "graph": {"nodes": rf_nodes, "edges": rf_edges},
    }
