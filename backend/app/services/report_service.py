"""Investigation Report synthesis and PDF / CSV export service."""

from __future__ import annotations

import csv
import io
from collections import Counter
from typing import Any

import pymupdf as fitz
from sqlalchemy.orm import Session

from app.db.models import (
    CorrectiveAction,
    ExperimentPlan,
    Factory,
    InspectionRecord,
    Investigation,
    Machine,
    MaterialLot,
    ProductionBatch,
    Supplier,
)
from app.services.analytics_service import run_root_cause_analysis
from app.services.experiment_service import serialize_experiment
from app.services.impact_service import analyze_affected_batches


def build_investigation_report(db: Session, factory_id: str, investigation_id: str | None = None) -> dict[str, Any]:
    factory = db.query(Factory).filter(Factory.id == factory_id).first()
    if not factory:
        raise ValueError(f"Factory '{factory_id}' not found.")

    investigations = (
        db.query(Investigation).filter(Investigation.factory_id == factory_id).order_by(Investigation.created_at.desc()).all()
    )
    prio_rank = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    investigations.sort(key=lambda x: prio_rank.get(x.priority, 9))
    inv = next((x for x in investigations if x.id == investigation_id), investigations[0] if investigations else None)

    inspections = db.query(InspectionRecord).filter(InspectionRecord.factory_id == factory_id).all()
    batches = {b.id: b for b in db.query(ProductionBatch).filter(ProductionBatch.factory_id == factory_id).all()}
    machines = {m.id: m for m in db.query(Machine).filter(Machine.factory_id == factory_id).all()}
    lots = {l.id: l for l in db.query(MaterialLot).filter(MaterialLot.factory_id == factory_id).all()}
    suppliers = {s.id: s for s in db.query(Supplier).filter(Supplier.factory_id == factory_id).all()}

    rca = run_root_cause_analysis(db, factory_id)
    impact = analyze_affected_batches(
        db,
        factory_id,
        lot_id=inv.suspected_factor_id if inv and inv.suspected_factor_type == "material_lot" else None,
        machine_id=inv.suspected_factor_id if inv and inv.suspected_factor_type == "machine" else None,
        supplier_id=inv.suspected_factor_id if inv and inv.suspected_factor_type == "supplier" else None,
    )

    defective_inspections = [i for i in inspections if i.is_defective]
    dist_counts = Counter(i.defect_category for i in defective_inspections)
    defect_distribution = [{"category": k, "count": v} for k, v in dist_counts.most_common()]

    defect_gallery = []
    seen_cats = set()
    for i in sorted(defective_inspections, key=lambda x: x.inspection_date, reverse=True):
        if i.image_path and (i.defect_category not in seen_cats or len(defect_gallery) < 4):
            seen_cats.add(i.defect_category)
            b = batches.get(i.batch_id)
            defect_gallery.append(
                {
                    "inspection_id": i.id,
                    "product_code": i.product_code,
                    "batch_code": b.batch_code if b else "Unknown",
                    "defect_category": i.defect_category,
                    "confidence": i.confidence,
                    "prediction_source": i.prediction_source,
                    "inspection_date": i.inspection_date,
                    "image_path": i.image_path,
                    "overlay_path": i.overlay_path,
                }
            )
        if len(defect_gallery) >= 6:
            break

    experiments = (
        db.query(ExperimentPlan)
        .filter(ExperimentPlan.factory_id == factory_id)
        .order_by(ExperimentPlan.created_at.desc())
        .all()
    )
    actions = db.query(CorrectiveAction).filter(CorrectiveAction.factory_id == factory_id).all()

    related_records = []
    for b in list(batches.values())[:10]:
        lot = lots.get(b.material_lot_id)
        sup = suppliers.get(lot.supplier_id) if lot else None
        mch = machines.get(b.machine_id)
        related_records.append(
            {
                "batch_code": b.batch_code,
                "production_date": b.production_date,
                "product_category": b.product_category,
                "supplier": sup.name if sup else "Unknown",
                "material_lot": lot.lot_code if lot else "Unknown",
                "machine": mch.machine_code if mch else "Unknown",
                "shift": b.shift,
                "quantity_produced": b.quantity_produced,
                "dispatch_status": b.dispatch_status,
                "investigation_status": b.investigation_status,
            }
        )

    return {
        "factory": {
            "id": factory.id,
            "name": factory.name,
            "industry": factory.industry,
            "location": factory.location,
            "is_demo": factory.is_demo,
        },
        "investigation": {
            "id": inv.id if inv else "N/A",
            "title": inv.title if inv else "Plant Quality Assessment Report",
            "status": inv.status if inv else "open",
            "priority": inv.priority if inv else "medium",
            "summary": inv.summary if inv else "Automated quality telemetry summary.",
            "suspected_factor_type": inv.suspected_factor_type if inv else "none",
            "suspected_factor_id": inv.suspected_factor_id if inv else "none",
        },
        "metrics_summary": {
            "total_inspected": rca["total_inspections_analyzed"],
            "total_defects": rca["total_defects"],
            "baseline_defect_rate_pct": rca["plant_baseline_defect_rate_pct"],
            "potentially_affected_units": impact["inventory_summary"]["total_affected_units"],
            "estimated_exposure_usd": impact["inventory_summary"]["estimated_exposure_usd"],
        },
        "defect_distribution": defect_distribution,
        "defect_images": defect_gallery,
        "suspected_factors": rca["ranked_factors"][:6],
        "affected_batches": impact["affected_batches"],
        "related_production_records": related_records,
        "experiments": [serialize_experiment(e) for e in experiments],
        "corrective_actions": [
            {
                "id": a.id,
                "investigation_id": a.investigation_id,
                "title": a.title,
                "owner": a.owner,
                "due_date": a.due_date,
                "status": a.status,
                "action_type": a.action_type,
                "notes": a.notes,
            }
            for a in actions
        ],
    }


def export_report_csv(report: dict[str, Any]) -> bytes:
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["QUALITYGRAPH AI — INVESTIGATION & BATCH TRACEABILITY REPORT"])
    writer.writerow(["Factory", report["factory"]["name"], "Demo Data", str(report["factory"]["is_demo"])])
    writer.writerow(["Investigation", report["investigation"]["title"], "Status", report["investigation"]["status"]])
    writer.writerow(["Priority", report["investigation"]["priority"], "Baseline Defect Rate %", report["metrics_summary"]["baseline_defect_rate_pct"]])
    writer.writerow([])

    writer.writerow(["SUSPECTED CONTRIBUTING FACTORS (STATISTICAL ASSOCIATION ONLY)"])
    writer.writerow(["Dimension", "Factor", "Defects", "Sample Size", "Defect Rate %", "Relative Risk", "Fisher p-value", "Strength"])
    for f in report["suspected_factors"]:
        writer.writerow([
            f["dimension"],
            f["factor_label"],
            f["defective_count"],
            f["sample_size"],
            f["defect_rate_pct"],
            f["relative_risk"],
            f["p_value"],
            f["statistical_strength"],
        ])
    writer.writerow([])

    writer.writerow(["AFFECTED BATCHES & RECOMMENDED INSPECTION PRIORITY"])
    writer.writerow(["Batch Code", "Product", "Date", "Material Lot", "Machine", "Qty", "Dispatch Status", "Investigation Status", "Recommended Priority", "Inclusion Reason"])
    for b in report["affected_batches"]:
        writer.writerow([
            b["batch_code"],
            b["product_name"],
            b["production_date"],
            b["material_lot_code"],
            b["machine_code"],
            b["quantity_produced"],
            b["dispatch_status"],
            b["investigation_status_label"],
            b["recommended_priority"],
            " | ".join(b["inclusion_reasons"]),
        ])
    writer.writerow([])

    writer.writerow(["CORRECTIVE ACTIONS"])
    writer.writerow(["Title", "Type", "Owner", "Due Date", "Status", "Notes"])
    for a in report["corrective_actions"]:
        writer.writerow([a["title"], a["action_type"], a["owner"], a["due_date"], a["status"], a["notes"]])

    return output.getvalue().encode("utf-8")


def export_report_pdf(report: dict[str, Any]) -> bytes:
    """Render clean print-ready PDF using PyMuPDF."""
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)  # A4
    y = 48

    def add_line(text: str, fontsize: float = 10, bold: bool = False, color: tuple[float, float, float] = (0.12, 0.16, 0.22), gap: float = 15) -> None:
        nonlocal page, y
        if y > 785:
            page = doc.new_page(width=595, height=842)
            y = 48
        fontname = "helv" if not bold else "hebo"
        # Wrap long lines cleanly
        max_chars = int(500 / (fontsize * 0.52))
        words = text.split(" ")
        lines = []
        curr = ""
        for w in words:
            if len(curr) + len(w) + 1 <= max_chars:
                curr = f"{curr} {w}".strip()
            else:
                lines.append(curr)
                curr = w
        if curr:
            lines.append(curr)
        for ln in lines:
            if y > 785:
                page = doc.new_page(width=595, height=842)
                y = 48
            page.insert_text((44, y), ln, fontsize=fontsize, fontname=fontname, color=color)
            y += gap

    add_line("QUALITYGRAPH AI — MANUFACTURING QUALITY INVESTIGATION REPORT", fontsize=14, bold=True, color=(0.06, 0.28, 0.44), gap=20)
    add_line(
        f"Facility: {report['factory']['name']} | {report['factory']['location']} | Dataset: {'SYNTHETIC DEMO' if report['factory']['is_demo'] else 'LIVE PLANT'}",
        fontsize=9,
        color=(0.35, 0.40, 0.48),
        gap=16,
    )
    add_line(f"Investigation: {report['investigation']['title']}", fontsize=11, bold=True, gap=16)
    add_line(f"Status: {report['investigation']['status'].upper()} | Priority: {report['investigation']['priority'].upper()}", fontsize=9.5, bold=True, gap=14)
    add_line(report["investigation"]["summary"], fontsize=9.5, gap=14)
    y += 6

    ms = report["metrics_summary"]
    add_line("1. EXECUTIVE QUALITY METRICS", fontsize=11, bold=True, color=(0.06, 0.28, 0.44), gap=16)
    add_line(
        f"Total Inspected: {ms['total_inspected']} | Defective: {ms['total_defects']} ({ms['baseline_defect_rate_pct']}%) | "
        f"Potentially Affected Inventory: {ms['potentially_affected_units']} units (${ms['estimated_exposure_usd']:,.2f} exposure)",
        fontsize=9.5,
        gap=16,
    )

    add_line("2. RANKED SUSPECTED CONTRIBUTING FACTORS (Correlation != Causation)", fontsize=11, bold=True, color=(0.06, 0.28, 0.44), gap=16)
    for idx, f in enumerate(report["suspected_factors"][:5], start=1):
        add_line(
            f"{idx}. [{f['dimension']}] {f['factor_label']}: {f['defect_rate_pct']}% ({f['defective_count']}/{f['sample_size']}) | "
            f"RR={f['relative_risk']}x | p={f['p_value']} | {f['statistical_strength']}",
            fontsize=9,
            gap=13,
        )
    y += 6

    add_line("3. AFFECTED BATCH IMPACT TRACEABILITY", fontsize=11, bold=True, color=(0.06, 0.28, 0.44), gap=16)
    for b in report["affected_batches"][:10]:
        add_line(
            f"- {b['batch_code']} ({b['product_name']}, {b['quantity_produced']} units) | Lot: {b['material_lot_code']} | "
            f"Machine: {b['machine_code']} | Status: {b['investigation_status_label']} | Priority: {b['recommended_priority']}",
            fontsize=8.8,
            gap=13,
        )
    y += 6

    add_line("4. CONTROLLED EXPERIMENTS & CORRECTIVE ACTIONS", fontsize=11, bold=True, color=(0.06, 0.28, 0.44), gap=16)
    for e in report["experiments"][:3]:
        add_line(f"Experiment: {e['title']} [{e['status'].upper()}]", fontsize=9.2, bold=True, gap=13)
        if e.get("conclusion"):
            add_line(f"Verified Outcome: {e['conclusion']}", fontsize=8.8, gap=13)
        else:
            add_line("Pending execution — unperformed experiment is NOT treated as verified evidence.", fontsize=8.8, gap=13)

    for a in report["corrective_actions"]:
        add_line(f"[{a['status'].upper()}] {a['title']} (Owner: {a['owner']}, Due: {a['due_date']})", fontsize=9, gap=13)

    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes
