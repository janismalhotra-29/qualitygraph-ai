"""Affected Batch Impact Analysis service for cross-batch inventory traceability."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from sqlalchemy.orm import Session

from app.db.models import (
    InspectionRecord,
    Investigation,
    Machine,
    MaterialLot,
    ProductionBatch,
    Supplier,
)
from app.services.utils import load_factory_entities

STATUS_LABELS = {
    "needs_inspection": "Needs inspection",
    "potentially_affected": "Potentially affected",
    "under_investigation": "Under investigation",
    "verified_defect": "Verified defect",
    "cleared_after_inspection": "Cleared after inspection",
}


def analyze_affected_batches(
    db: Session,
    factory_id: str,
    lot_id: str | None = None,
    machine_id: str | None = None,
    supplier_id: str | None = None,
    preloaded: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Trace all batches sharing suspected material lots, suppliers, or machines without falsely declaring defects."""
    if preloaded is not None:
        batch_map = preloaded["batches"]
        lots = preloaded["lots"]
        suppliers = preloaded["suppliers"]
        machines = preloaded["machines"]
        inspections = preloaded["inspections"]
        investigations = preloaded.get("investigations")
    else:
        batch_map, lots, suppliers, machines = load_factory_entities(db, factory_id)
        inspections = db.query(InspectionRecord).filter(InspectionRecord.factory_id == factory_id).all()
        investigations = None

    batches = list(batch_map.values())
    if investigations is None:
        investigations = db.query(Investigation).filter(Investigation.factory_id == factory_id).all()

    # Auto-infer focus from active critical/high investigation if not explicitly provided
    if not lot_id and not machine_id and not supplier_id:
        active = sorted(investigations, key=lambda x: (x.priority == "critical", x.priority == "high"), reverse=True)
        if active:
            top = active[0]
            if top.suspected_factor_type == "material_lot":
                lot_id = top.suspected_factor_id
            elif top.suspected_factor_type == "machine":
                machine_id = top.suspected_factor_id
            elif top.suspected_factor_type == "supplier":
                supplier_id = top.suspected_factor_id

    # If lot_id is specified, also look up its supplier so sibling lots can be flagged for lower-priority check
    focus_lot = lots.get(lot_id) if lot_id else None
    if focus_lot and not supplier_id:
        supplier_id = focus_lot.supplier_id

    # Infer secondary co-occurring machine from highest-defect batch on focus lot if machine_id omitted
    insp_by_batch: dict[str, list[InspectionRecord]] = defaultdict(list)
    for i in inspections:
        insp_by_batch[i.batch_id].append(i)

    if focus_lot and not machine_id:
        lot_batches = [b for b in batches if b.material_lot_id == focus_lot.id]
        if lot_batches:
            worst = max(
                lot_batches,
                key=lambda b: sum(1 for x in insp_by_batch[b.id] if x.is_defective),
            )
            machine_id = worst.machine_id

    affected_rows: list[dict[str, Any]] = []
    inventory_summary = {
        "total_affected_units": 0,
        "awaiting_dispatch_units": 0,
        "dispatched_units": 0,
        "in_qc_units": 0,
        "quarantined_units": 0,
        "estimated_exposure_usd": 0.0,
    }

    for b in sorted(batches, key=lambda x: x.production_date, reverse=True):
        lot = lots.get(b.material_lot_id)
        sup = suppliers.get(lot.supplier_id) if lot else None
        mch = machines.get(b.machine_id)
        bi = insp_by_batch.get(b.id, [])
        insp_tot = len(bi)
        insp_def = sum(1 for x in bi if x.is_defective)
        def_rate = round((insp_def / insp_tot * 100.0), 1) if insp_tot else 0.0

        reasons: list[str] = []
        score = 0
        if lot_id and b.material_lot_id == lot_id:
            reasons.append(f"Consumed suspected material lot {lot.lot_code if lot else lot_id}")
            score += 50
        if machine_id and b.machine_id == machine_id:
            reasons.append(f"Machined on {mch.machine_code if mch else machine_id} during investigation window")
            score += 35
        if supplier_id and lot and lot.supplier_id == supplier_id and b.material_lot_id != lot_id:
            reasons.append(f"Supplied by {sup.name if sup else supplier_id} (sibling material lot {lot.lot_code})")
            score += 20
        if b.investigation_status in ("under_investigation", "verified_defect", "needs_inspection", "potentially_affected") and not reasons:
            reasons.append(f"Batch manually marked '{STATUS_LABELS.get(b.investigation_status, b.investigation_status)}'")
            score += 25

        if not reasons:
            continue

        # Recommended inspection priority
        if b.investigation_status == "cleared_after_inspection":
            priority = "Cleared"
        elif b.investigation_status == "verified_defect" or (score >= 70 and b.dispatch_status in ("awaiting_dispatch", "quarantined")):
            priority = "P1 - Immediate Containment"
        elif b.dispatch_status == "dispatched" and score >= 45:
            priority = "P1 - Customer Trace / Notification Review"
        elif score >= 45 or b.dispatch_status == "awaiting_dispatch":
            priority = "P2 - Hold & Targeted Inspection"
        else:
            priority = "P3 - Sampling Audit"

        if b.investigation_status != "cleared_after_inspection":
            inventory_summary["total_affected_units"] += b.quantity_produced
            inventory_summary["estimated_exposure_usd"] += b.quantity_produced * b.unit_cost_usd
            if b.dispatch_status == "awaiting_dispatch":
                inventory_summary["awaiting_dispatch_units"] += b.quantity_produced
            elif b.dispatch_status == "dispatched":
                inventory_summary["dispatched_units"] += b.quantity_produced
            elif b.dispatch_status == "quarantined":
                inventory_summary["quarantined_units"] += b.quantity_produced
            else:
                inventory_summary["in_qc_units"] += b.quantity_produced

        affected_rows.append(
            {
                "batch_id": b.id,
                "batch_code": b.batch_code,
                "product_category": b.product_category,
                "product_name": b.product_name,
                "production_date": b.production_date,
                "shift": b.shift,
                "quantity_produced": b.quantity_produced,
                "unit_cost_usd": b.unit_cost_usd,
                "exposure_value_usd": round(b.quantity_produced * b.unit_cost_usd, 2),
                "dispatch_status": b.dispatch_status,
                "investigation_status": b.investigation_status,
                "investigation_status_label": STATUS_LABELS.get(b.investigation_status, b.investigation_status),
                "material_lot_id": b.material_lot_id,
                "material_lot_code": lot.lot_code if lot else "Unknown",
                "supplier_name": sup.name if sup else "Unknown",
                "machine_id": b.machine_id,
                "machine_code": mch.machine_code if mch else "Unknown",
                "machine_name": mch.name if mch else "Unknown",
                "inspected_count": insp_tot,
                "defective_count": insp_def,
                "observed_defect_rate_pct": def_rate,
                "inclusion_reasons": reasons,
                "recommended_priority": priority,
                "risk_score": score,
            }
        )

    affected_rows.sort(key=lambda r: (r["investigation_status"] != "cleared_after_inspection", r["risk_score"], r["observed_defect_rate_pct"]), reverse=True)
    inventory_summary["estimated_exposure_usd"] = round(inventory_summary["estimated_exposure_usd"], 2)

    return {
        "factory_id": factory_id,
        "trace_criteria": {
            "focus_lot_id": lot_id,
            "focus_lot_code": focus_lot.lot_code if focus_lot else None,
            "focus_machine_id": machine_id,
            "focus_machine_code": machines[machine_id].machine_code if machine_id and machine_id in machines else None,
            "focus_supplier_id": supplier_id,
            "focus_supplier_name": suppliers[supplier_id].name if supplier_id and supplier_id in suppliers else None,
        },
        "policy_notice": (
            "Shared production lineage flags batches for targeted inspection ONLY. "
            "Do not treat potentially affected inventory as confirmed defective until physical QC verification."
        ),
        "inventory_summary": inventory_summary,
        "affected_batches": affected_rows,
    }
