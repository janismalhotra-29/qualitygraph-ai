"""Manufacturing What-If Simulator: deterministic scenario modeling on live production lineage."""

from __future__ import annotations

import csv
import io
import json
import math
import uuid
from typing import Any

import pymupdf as fitz
from sqlalchemy.orm import Session

from app.db.models import (
    Factory,
    InvestigationScenario,
    Machine,
    MaterialLot,
    ProductionBatch,
    ScenarioResult,
    Supplier,
)
from app.services.blast_radius_service import trace_blast_radius


def _resolve_target(
    db: Session, factory_id: str, action_type: str, target_id: str
) -> tuple[str, str, list[dict[str, Any]], dict[str, Any]]:
    """Resolve target entity and trace affected batches deterministically via blast_radius_service."""
    if action_type == "quarantine_lot":
        lot = db.query(MaterialLot).filter(MaterialLot.id == target_id, MaterialLot.factory_id == factory_id).first()
        if not lot:
            raise ValueError(f"Material lot '{target_id}' not found in factory '{factory_id}'.")
        br = trace_blast_radius(db, factory_id, "material_lot", target_id)
        return ("material_lot", f"{lot.lot_code} ({lot.grade})", br["affected_batches"], br)

    if action_type == "machine_outage":
        mch = db.query(Machine).filter(Machine.id == target_id, Machine.factory_id == factory_id).first()
        if not mch:
            raise ValueError(f"Machine '{target_id}' not found in factory '{factory_id}'.")
        br = trace_blast_radius(db, factory_id, "machine", target_id)
        return ("machine", f"{mch.machine_code} ({mch.name})", br["affected_batches"], br)

    if action_type == "increase_inspection":
        # Target can be a material_lot, machine, or production_batch
        lot = db.query(MaterialLot).filter(MaterialLot.id == target_id, MaterialLot.factory_id == factory_id).first()
        if lot:
            br = trace_blast_radius(db, factory_id, "material_lot", target_id)
            return ("material_lot", f"{lot.lot_code} ({lot.grade})", br["affected_batches"], br)
        mch = db.query(Machine).filter(Machine.id == target_id, Machine.factory_id == factory_id).first()
        if mch:
            br = trace_blast_radius(db, factory_id, "machine", target_id)
            return ("machine", f"{mch.machine_code} ({mch.name})", br["affected_batches"], br)
        batch = db.query(ProductionBatch).filter(ProductionBatch.id == target_id, ProductionBatch.factory_id == factory_id).first()
        if batch:
            br = trace_blast_radius(db, factory_id, "production_batch", target_id)
            return ("production_batch", f"{batch.batch_code} ({batch.product_name})", br["affected_batches"], br)
        raise ValueError(f"Inspection target '{target_id}' not found in factory '{factory_id}'.")

    if action_type == "hold_dispatch":
        # Target can be a supplier, material_lot, or machine
        sup = db.query(Supplier).filter(Supplier.id == target_id, Supplier.factory_id == factory_id).first()
        if sup:
            br = trace_blast_radius(db, factory_id, "supplier", target_id)
            return ("supplier", f"{sup.supplier_code} ({sup.name})", br["affected_batches"], br)
        lot = db.query(MaterialLot).filter(MaterialLot.id == target_id, MaterialLot.factory_id == factory_id).first()
        if lot:
            br = trace_blast_radius(db, factory_id, "material_lot", target_id)
            return ("material_lot", f"{lot.lot_code} ({lot.grade})", br["affected_batches"], br)
        mch = db.query(Machine).filter(Machine.id == target_id, Machine.factory_id == factory_id).first()
        if mch:
            br = trace_blast_radius(db, factory_id, "machine", target_id)
            return ("machine", f"{mch.machine_code} ({mch.name})", br["affected_batches"], br)
        raise ValueError(f"Hold-dispatch target '{target_id}' not found in factory '{factory_id}'.")

    raise ValueError(f"Unsupported scenario action_type '{action_type}'.")


def run_what_if_scenario(
    db: Session,
    factory_id: str,
    action_type: str,
    target_id: str,
    name: str | None = None,
    start_date: str | None = None,
    end_date: str | None = None,
    coverage_pct: float = 100.0,
    minutes_per_unit_inspection: float = 2.5,
    inspection_cost_per_unit_usd: float | None = None,
) -> dict[str, Any]:
    """Deterministically simulate operational & inspection impact of a candidate manufacturing intervention."""
    target_type, target_label, raw_batches, _ = _resolve_target(db, factory_id, action_type, target_id)

    if action_type == "machine_outage" and start_date and end_date and start_date > end_date:
        raise ValueError("Outage start_date cannot be after end_date.")

    batches = list(raw_batches)
    if action_type == "machine_outage" and (start_date or end_date):
        batches = [
            b
            for b in batches
            if (not start_date or b["production_date"] >= start_date)
            and (not end_date or b["production_date"] <= end_date)
        ]
    elif action_type == "hold_dispatch":
        # Focus specifically on batches not yet dispatched or flagged for dispatch review
        hold_candidates = [b for b in batches if b["dispatch_status"] in ("awaiting_dispatch", "in_qc", "quarantined")]
        if hold_candidates:
            batches = hold_candidates

    effective_cov = 100.0 if action_type == "quarantine_lot" else coverage_pct

    connected_products = 0
    units_requiring_inspection = 0
    units_already_cleared = 0
    inventory_awaiting_inspection = 0
    products_already_dispatched = 0
    confirmed_defects_count = 0
    cost_valid = len(batches) > 0
    inventory_exposure_usd = 0.0
    breakdown: list[dict[str, Any]] = []

    for b in batches:
        qty = int(b["linked_products_count"])
        cleared = int(b["inspected_and_cleared_quantity"])
        uninspected = int(b["uninspected_quantity"])
        dispatched = int(b["dispatched_quantity"])
        conf_def = int(b["confirmed_defective_product_count"])
        unit_cost = b.get("unit_cost_usd")

        if unit_cost is None or float(unit_cost) <= 0:
            cost_valid = False

        connected_products += qty
        units_already_cleared += cleared
        confirmed_defects_count += conf_def
        products_already_dispatched += dispatched

        # Only in-plant (non-dispatched) uninspected units can be physically inspected on-site
        in_plant_uninspected = uninspected if dispatched == 0 else 0
        if b["explicit_status"] != "Cleared":
            inventory_awaiting_inspection += in_plant_uninspected
            req_here = math.ceil(in_plant_uninspected * (effective_cov / 100.0))
        else:
            req_here = 0

        units_requiring_inspection += req_here
        if unit_cost is not None and float(unit_cost) > 0 and req_here > 0:
            inventory_exposure_usd += req_here * float(unit_cost)

        breakdown.append(
            {
                "batch_id": b["batch_id"],
                "batch_code": b["batch_code"],
                "production_date": b["production_date"],
                "dispatch_status": b["dispatch_status"],
                "explicit_status": b["explicit_status"],
                "linked_products": qty,
                "confirmed_defects": conf_def,
                "cleared_units": cleared,
                "uninspected_in_plant": in_plant_uninspected,
                "dispatched_units": dispatched,
                "units_to_inspect": req_here,
            }
        )

    workload_hours = round((units_requiring_inspection * minutes_per_unit_inspection) / 60.0, 2)

    # Cost calculation ONLY when valid unit_cost_usd exists or explicit inspection_cost_per_unit_usd provided
    estimated_cost: float | None = None
    if cost_valid:
        insp_cost = (
            units_requiring_inspection * float(inspection_cost_per_unit_usd)
            if inspection_cost_per_unit_usd is not None
            else 0.0
        )
        # Report held/inspected inventory value + optional inspection labor cost clearly
        estimated_cost = round(inventory_exposure_usd + insp_cost, 2)
    elif inspection_cost_per_unit_usd is not None and len(batches) > 0:
        estimated_cost = round(units_requiring_inspection * float(inspection_cost_per_unit_usd), 2)
        cost_valid = True

    action_titles = {
        "quarantine_lot": f"Quarantine Material Lot: {target_label}",
        "machine_outage": f"Machine Hold / Outage: {target_label}",
        "increase_inspection": f"Increase Inspection ({effective_cov:.0f}%): {target_label}",
        "hold_dispatch": f"Hold Pre-Dispatch Inventory: {target_label}",
    }
    scenario_name = (name or "").strip() or action_titles[action_type]

    assumptions = [
        f"Deterministic count across {len(batches)} connected batch(es) matching active lineage records.",
        f"Target inspection coverage applied to uninspected in-plant units: {effective_cov:.0f}%.",
        f"Inspection workload rate: {minutes_per_unit_inspection:.1f} min/unit (configurable operational parameter).",
        "Already dispatched units are excluded from in-plant inspection counts and flagged for customer trace.",
        (
            f"Estimated cost reflects unit_cost_usd valuation of units under hold/inspection"
            + (f" + ${inspection_cost_per_unit_usd:.2f}/unit inspection cost." if inspection_cost_per_unit_usd is not None else ".")
            if estimated_cost is not None
            else "Cost omitted because valid unit cost data was unavailable for one or more affected batches."
        ),
    ]
    methodology_note = (
        "Deterministic Production-Record Calculation: Quantifies exact batch exposure, inspection workload, and inventory "
        "containment from recorded production lineage. Does NOT project unverified percentage defect reductions."
    )

    scen = InvestigationScenario(
        id=f"scen_{uuid.uuid4().hex[:8]}",
        factory_id=factory_id,
        name=scenario_name,
        action_type=action_type,
        target_type=target_type,
        target_id=target_id,
        target_label=target_label,
        parameters_json=json.dumps(
            {
                "start_date": start_date,
                "end_date": end_date,
                "coverage_pct": effective_cov,
                "minutes_per_unit_inspection": minutes_per_unit_inspection,
                "inspection_cost_per_unit_usd": inspection_cost_per_unit_usd,
            }
        ),
    )
    db.add(scen)
    db.flush()

    res = ScenarioResult(
        id=f"sres_{uuid.uuid4().hex[:8]}",
        scenario_id=scen.id,
        factory_id=factory_id,
        affected_batches_count=len(batches),
        connected_products_count=connected_products,
        units_requiring_inspection=units_requiring_inspection,
        units_already_cleared=units_already_cleared,
        inventory_awaiting_inspection=inventory_awaiting_inspection,
        products_already_dispatched=products_already_dispatched,
        confirmed_defects_count=confirmed_defects_count,
        estimated_workload_hours=workload_hours,
        estimated_cost_usd=estimated_cost,
        cost_data_complete=cost_valid,
        batch_breakdown_json=json.dumps(breakdown),
        assumptions_json=json.dumps(assumptions),
        methodology_note=methodology_note,
    )
    db.add(res)
    db.commit()
    db.refresh(scen)
    db.refresh(res)
    return serialize_scenario(scen, res)


def serialize_scenario(scen: InvestigationScenario, res: ScenarioResult) -> dict[str, Any]:
    return {
        "scenario_id": scen.id,
        "result_id": res.id,
        "factory_id": scen.factory_id,
        "name": scen.name,
        "action_type": scen.action_type,
        "target_type": scen.target_type,
        "target_id": scen.target_id,
        "target_label": scen.target_label,
        "parameters": json.loads(scen.parameters_json or "{}"),
        "metrics": {
            "affected_batches_count": res.affected_batches_count,
            "connected_products_count": res.connected_products_count,
            "units_requiring_inspection": res.units_requiring_inspection,
            "units_already_cleared": res.units_already_cleared,
            "inventory_awaiting_inspection": res.inventory_awaiting_inspection,
            "products_already_dispatched": res.products_already_dispatched,
            "confirmed_defects_count": res.confirmed_defects_count,
            "estimated_workload_hours": res.estimated_workload_hours,
            "estimated_cost_usd": res.estimated_cost_usd,
            "cost_data_complete": res.cost_data_complete,
        },
        "batch_breakdown": json.loads(res.batch_breakdown_json or "[]"),
        "assumptions": json.loads(res.assumptions_json or "[]"),
        "methodology_note": res.methodology_note,
        "created_at": scen.created_at.isoformat(),
    }


def list_factory_scenarios(db: Session, factory_id: str) -> list[dict[str, Any]]:
    scenarios = (
        db.query(InvestigationScenario)
        .filter(InvestigationScenario.factory_id == factory_id)
        .order_by(InvestigationScenario.created_at.desc())
        .all()
    )
    results = {
        r.scenario_id: r
        for r in db.query(ScenarioResult).filter(ScenarioResult.factory_id == factory_id).all()
    }
    out = []
    for s in scenarios:
        r = results.get(s.id)
        if r:
            out.append(serialize_scenario(s, r))
    return out


def export_scenarios_csv(db: Session, factory_id: str) -> bytes:
    factory = db.query(Factory).filter(Factory.id == factory_id).first()
    scenarios = list_factory_scenarios(db, factory_id)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["QUALITYGRAPH AI — WHAT-IF SCENARIO COMPARISON REPORT"])
    w.writerow(["Factory", factory.name if factory else factory_id, "Synthetic Demo", str(factory.is_demo if factory else True)])
    w.writerow([])
    w.writerow([
        "Scenario Name", "Action Type", "Target", "Affected Batches", "Connected Units",
        "Units Requiring Inspection", "Already Cleared", "Awaiting Inspection", "Already Dispatched",
        "Confirmed Defects", "Est. Workload (hrs)", "Est. Cost (USD)", "Methodology"
    ])
    for s in scenarios:
        m = s["metrics"]
        w.writerow([
            s["name"], s["action_type"], s["target_label"], m["affected_batches_count"],
            m["connected_products_count"], m["units_requiring_inspection"], m["units_already_cleared"],
            m["inventory_awaiting_inspection"], m["products_already_dispatched"],
            m["confirmed_defects_count"], m["estimated_workload_hours"],
            m["estimated_cost_usd"] if m["estimated_cost_usd"] is not None else "N/A",
            s["methodology_note"],
        ])
    return buf.getvalue().encode("utf-8")


def export_scenarios_pdf(db: Session, factory_id: str) -> bytes:
    factory = db.query(Factory).filter(Factory.id == factory_id).first()
    scenarios = list_factory_scenarios(db, factory_id)
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    y = 48

    def add_line(text: str, size: float = 9.5, bold: bool = False, color=(0.12, 0.16, 0.22), gap: float = 14) -> None:
        nonlocal page, y
        if y > 785:
            page = doc.new_page(width=595, height=842)
            y = 48
        fontname = "hebo" if bold else "helv"
        max_chars = int(500 / (size * 0.52))
        words = text.split(" ")
        lines, curr = [], ""
        for word in words:
            if len(curr) + len(word) + 1 <= max_chars:
                curr = f"{curr} {word}".strip()
            else:
                lines.append(curr)
                curr = word
        if curr:
            lines.append(curr)
        for ln in lines:
            if y > 785:
                page = doc.new_page(width=595, height=842)
                y = 48
            page.insert_text((44, y), ln, fontsize=size, fontname=fontname, color=color)
            y += gap

    add_line("QUALITYGRAPH AI — WHAT-IF SCENARIO INVESTIGATION REPORT", size=14, bold=True, color=(0.06, 0.28, 0.44), gap=20)
    add_line(
        f"Facility: {factory.name if factory else factory_id} | {'SYNTHETIC DEMO' if (factory and factory.is_demo) else 'LIVE FACILITY'}",
        size=9,
        color=(0.35, 0.40, 0.48),
        gap=18,
    )

    if not scenarios:
        add_line("No scenarios have been executed yet for this facility.", size=10, gap=16)
    else:
        for idx, s in enumerate(scenarios, start=1):
            m = s["metrics"]
            add_line(f"{idx}. {s['name']} [{s['action_type'].upper()}]", size=11, bold=True, color=(0.06, 0.28, 0.44), gap=15)
            add_line(
                f"Target: {s['target_label']} | Batches: {m['affected_batches_count']} | Connected Products: {m['connected_products_count']} | "
                f"To Inspect: {m['units_requiring_inspection']} | Cleared: {m['units_already_cleared']} | Dispatched: {m['products_already_dispatched']}",
                size=9,
                gap=13,
            )
            cost_str = f"${m['estimated_cost_usd']:,.2f}" if m["estimated_cost_usd"] is not None else "Unavailable"
            add_line(
                f"Estimated Workload: {m['estimated_workload_hours']} hrs | Estimated Cost/Exposure: {cost_str} | Confirmed Defects: {m['confirmed_defects_count']}",
                size=9,
                gap=13,
            )
            add_line(s["methodology_note"], size=8.5, color=(0.35, 0.40, 0.48), gap=16)

    out = doc.tobytes()
    doc.close()
    return out
