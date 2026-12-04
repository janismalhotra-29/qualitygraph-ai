"""FastAPI REST endpoints for QUALITYGRAPH AI."""

from __future__ import annotations

import io
import json
import uuid
from datetime import datetime
from pathlib import Path
from typing import Optional

import pandas as pd
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, Response, StreamingResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.database import get_db
from app.db.models import (
    CorrectiveAction,
    ExperimentPlan,
    Factory,
    InspectionRecord,
    Investigation,
    Machine,
    MaintenanceRecord,
    MaterialLot,
    ProductionBatch,
    Supplier,
)
from app.models.schemas import (
    BatchStatusUpdateRequest,
    CorrectiveActionCreateRequest,
    CorrectiveActionUpdateRequest,
    DefectFingerprintGenerateRequest,
    ExperimentGenerateRequest,
    ExperimentOutcomeRequest,
    ImportCommitRequest,
    InvestigationCreateRequest,
    ScenarioRunRequest,
)
from app.services.analytics_service import get_dashboard_overview, run_root_cause_analysis
from app.services.blast_radius_service import trace_blast_radius
from app.services.defect_dna_service import (
    ensure_factory_fingerprints,
    find_similar_defects,
    generate_or_get_fingerprint,
    list_factory_defect_dna,
)
from app.services.demo_data import reset_and_seed_demo_data
from app.services.experiment_service import (
    generate_experiment_plan,
    record_experiment_outcome,
    serialize_experiment,
)
from app.services.graph_service import build_production_graph
from app.services.impact_service import analyze_affected_batches
from app.services.ingestion_service import (
    SAMPLE_DATASETS,
    commit_import,
    parse_tabular_file,
    validate_and_preview,
)
from app.services.report_service import (
    build_investigation_report,
    export_report_csv,
    export_report_pdf,
)
from app.services.simulator_service import (
    export_scenarios_csv,
    export_scenarios_pdf,
    list_factory_scenarios,
    run_what_if_scenario,
)
from app.services.vision_service import vision_service

router = APIRouter(prefix="/api")


@router.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "vision_model": vision_service.model_version,
        "vision_cv_accuracy_synthetic": vision_service.cv_accuracy,
        "active_vision_provenance": (
            "neu_det_real_onnx" if vision_service.onnx_session is not None else "synthetic_demo_fallback"
        ),
        "neu_det_ready": vision_service.onnx_session is not None,
        "gemini_configured": bool(settings.GEMINI_API_KEY),
    }


@router.get("/vision/model-status")
def vision_model_status():
    return vision_service.get_model_status()


@router.get("/factories")
def list_factories(db: Session = Depends(get_db)):
    factories = db.query(Factory).all()
    return [
        {
            "id": f.id,
            "name": f.name,
            "industry": f.industry,
            "location": f.location,
            "is_demo": f.is_demo,
        }
        for f in factories
    ]


@router.post("/demo/reset")
def reset_demo(db: Session = Depends(get_db)):
    result = reset_and_seed_demo_data(db)
    return result


@router.get("/dashboard/overview")
def dashboard_overview(factory_id: str = Query(...), db: Session = Depends(get_db)):
    try:
        return get_dashboard_overview(db, factory_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.get("/factory/{factory_id}/context")
def factory_context(factory_id: str, db: Session = Depends(get_db)):
    """Return batches, machines, lots, suppliers, and inspections for selectors."""
    batches = db.query(ProductionBatch).filter(ProductionBatch.factory_id == factory_id).all()
    lots = {l.id: l for l in db.query(MaterialLot).filter(MaterialLot.factory_id == factory_id).all()}
    suppliers = {s.id: s for s in db.query(Supplier).filter(Supplier.factory_id == factory_id).all()}
    machines = {m.id: m for m in db.query(Machine).filter(Machine.factory_id == factory_id).all()}
    inspections = (
        db.query(InspectionRecord)
        .filter(InspectionRecord.factory_id == factory_id)
        .order_by(InspectionRecord.inspection_date.desc())
        .limit(40)
        .all()
    )
    maint = db.query(MaintenanceRecord).filter(MaintenanceRecord.factory_id == factory_id).all()

    return {
        "batches": [
            {
                "id": b.id,
                "batch_code": b.batch_code,
                "product_category": b.product_category,
                "product_name": b.product_name,
                "production_date": b.production_date,
                "shift": b.shift,
                "quantity_produced": b.quantity_produced,
                "dispatch_status": b.dispatch_status,
                "investigation_status": b.investigation_status,
                "material_lot_id": b.material_lot_id,
                "material_lot_code": lots[b.material_lot_id].lot_code if b.material_lot_id in lots else "",
                "supplier_name": suppliers[lots[b.material_lot_id].supplier_id].name
                if b.material_lot_id in lots and lots[b.material_lot_id].supplier_id in suppliers
                else "",
                "machine_id": b.machine_id,
                "machine_code": machines[b.machine_id].machine_code if b.machine_id in machines else "",
                "machine_name": machines[b.machine_id].name if b.machine_id in machines else "",
            }
            for b in batches
        ],
        "machines": [
            {
                "id": m.id,
                "machine_code": m.machine_code,
                "name": m.name,
                "line_name": m.line_name,
                "status": m.status,
                "last_calibrated_at": m.last_calibrated_at,
            }
            for m in machines.values()
        ],
        "material_lots": [
            {
                "id": l.id,
                "lot_code": l.lot_code,
                "grade": l.grade,
                "supplier_id": l.supplier_id,
                "supplier_name": suppliers[l.supplier_id].name if l.supplier_id in suppliers else "",
                "received_date": l.received_date,
            }
            for l in lots.values()
        ],
        "suppliers": [
            {"id": s.id, "supplier_code": s.supplier_code, "name": s.name, "quality_tier": s.quality_tier}
            for s in suppliers.values()
        ],
        "inspections": [
            {
                "id": i.id,
                "product_code": i.product_code,
                "batch_id": i.batch_id,
                "product_category": i.product_category,
                "inspection_type": i.inspection_type,
                "inspection_date": i.inspection_date,
                "is_defective": i.is_defective,
                "defect_category": i.defect_category,
                "confidence": i.confidence,
                "prediction_source": i.prediction_source,
                "model_version": i.model_version,
                "image_path": i.image_path,
                "overlay_path": i.overlay_path,
                "notes": i.notes,
            }
            for i in inspections
        ],
        "maintenance_records": [
            {
                "id": mr.id,
                "machine_id": mr.machine_id,
                "machine_code": machines[mr.machine_id].machine_code if mr.machine_id in machines else "",
                "maintenance_date": mr.maintenance_date,
                "maintenance_type": mr.maintenance_type,
                "technician": mr.technician,
                "notes": mr.notes,
            }
            for mr in maint
        ],
    }


@router.get("/vision/samples")
def list_demo_samples():
    """Return built-in sample metal surface photographs for quick studio testing."""
    samples = [
        {"key": "cracks", "label": "Valve Housing — Bore Crack Sample", "filename": "sample_crack_flange.png", "suggested_category": "Valve Housing"},
        {"key": "pitting", "label": "Valve Housing — Surface Pitting Sample", "filename": "sample_pitting_housing.png", "suggested_category": "Valve Housing"},
        {"key": "scratches", "label": "Stamped Bracket — Linear Scratch Sample", "filename": "sample_scratch_bracket.png", "suggested_category": "Mounting Bracket"},
        {"key": "dents", "label": "Cast Cover — Impact Dent Sample", "filename": "sample_dent_cover.png", "suggested_category": "Gearbox Cover"},
        {"key": "surface_defect", "label": "Flange Plate — Oxidation Stain Sample", "filename": "sample_surface_plate.png", "suggested_category": "Hydraulic Flange"},
        {"key": "normal", "label": "Control Part — Defect-Free Reference", "filename": "sample_normal_flange.png", "suggested_category": "Hydraulic Flange"},
    ]
    for s in samples:
        s["image_url"] = f"/api/media/demo/{s['filename']}"
    return samples


@router.post("/vision/analyze")
def analyze_product_image(
    factory_id: str = Form(...),
    product_code: str = Form(...),
    product_category: str = Form(...),
    inspection_type: str = Form("Automated Optical + CV Inspection"),
    batch_id: Optional[str] = Form(None),
    sample_filename: Optional[str] = Form(None),
    file: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
):
    """Run modular CV model on uploaded image (or selected sample image) and store inspection record."""
    if file is not None:
        raw = file.file.read(settings.MAX_UPLOAD_BYTES + 1)
        if len(raw) > settings.MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=400, detail="Image exceeds 10 MB upload limit.")
        fname = file.filename or "upload.png"
    elif sample_filename:
        safe_name = Path(sample_filename).name
        sample_path = settings.DEMO_IMG_DIR / safe_name
        if not sample_path.exists():
            raise HTTPException(status_code=404, detail="Sample image not found.")
        raw = sample_path.read_bytes()
        fname = safe_name
    else:
        raise HTTPException(status_code=400, detail="Provide either an uploaded image file or a sample image.")

    try:
        pil_img = vision_service.validate_image_bytes(raw, fname)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    result = vision_service.analyze_image(pil_img)

    batch = db.query(ProductionBatch).filter(ProductionBatch.id == batch_id, ProductionBatch.factory_id == factory_id).first() if batch_id else None
    if not batch:
        batch = db.query(ProductionBatch).filter(ProductionBatch.factory_id == factory_id).order_by(ProductionBatch.production_date.desc()).first()

    insp_id = f"insp_{uuid.uuid4().hex[:10]}"
    insp = InspectionRecord(
        id=insp_id,
        factory_id=factory_id,
        product_code=product_code.strip() or f"PRD-{uuid.uuid4().hex[:6].upper()}",
        batch_id=batch.id if batch else "unlinked",
        product_category=product_category,
        inspection_type=inspection_type,
        inspection_date=datetime.utcnow().strftime("%Y-%m-%d"),
        is_defective=result["is_defective"],
        defect_category=result["predicted_defect_category"],
        confidence=result["confidence"],
        prediction_source=result["prediction_source"],
        model_version=result["model_version"],
        bbox_json=json.dumps(result["highlighted_regions"]),
        image_path=result["original_image_url"],
        overlay_path=result["overlay_image_url"],
        notes=f"CV inspection via {result['model_version']}.",
        inspector_name="Defect Detection Studio",
    )
    if batch:
        db.add(insp)
        if result["is_defective"] and batch.investigation_status == "cleared_after_inspection":
            batch.investigation_status = "under_investigation"
        db.commit()
        if result["is_defective"]:
            generate_or_get_fingerprint(db, insp)

    linked_ctx = None
    if batch:
        lot = db.query(MaterialLot).filter(MaterialLot.id == batch.material_lot_id).first()
        sup = db.query(Supplier).filter(Supplier.id == lot.supplier_id).first() if lot else None
        mch = db.query(Machine).filter(Machine.id == batch.machine_id).first()
        batch_inspections = db.query(InspectionRecord).filter(InspectionRecord.batch_id == batch.id).all()
        b_tot = len(batch_inspections)
        b_def = sum(1 for bi in batch_inspections if bi.is_defective)
        latest_maint = (
            db.query(MaintenanceRecord)
            .filter(MaintenanceRecord.machine_id == batch.machine_id)
            .order_by(MaintenanceRecord.maintenance_date.desc())
            .first()
        )
        linked_ctx = {
            "batch_id": batch.id,
            "batch_code": batch.batch_code,
            "production_date": batch.production_date,
            "shift": batch.shift,
            "quantity_produced": batch.quantity_produced,
            "dispatch_status": batch.dispatch_status,
            "investigation_status": batch.investigation_status,
            "batch_total_inspections": b_tot,
            "batch_defective_count": b_def,
            "batch_defect_rate_pct": round((b_def / b_tot * 100.0), 1) if b_tot else 0.0,
            "material_lot_code": lot.lot_code if lot else "",
            "supplier_name": sup.name if sup else "",
            "machine_code": mch.machine_code if mch else "",
            "machine_name": mch.name if mch else "",
            "latest_maintenance_note": (
                f"{latest_maint.maintenance_date} ({latest_maint.maintenance_type}): {latest_maint.notes}"
                if latest_maint
                else None
            ),
        }

    return {
        "inspection_id": insp_id,
        "product_code": insp.product_code,
        "batch_id": batch.id if batch else None,
        "batch_code": batch.batch_code if batch else None,
        "product_category": product_category,
        "inspection_type": inspection_type,
        "linked_batch_context": linked_ctx,
        **result,
    }


@router.get("/media/{folder}/{filename}")
def serve_media(folder: str, filename: str):
    safe_name = Path(filename).name
    if folder == "demo":
        target = settings.DEMO_IMG_DIR / safe_name
    elif folder == "uploads":
        target = settings.UPLOAD_DIR / safe_name
    else:
        raise HTTPException(status_code=404, detail="Invalid media folder.")
    if not target.exists():
        raise HTTPException(status_code=404, detail="Media file not found.")
    return FileResponse(target)


@router.post("/import/preview")
def import_preview(
    factory_id: str = Form(...),
    dataset_type: str = Form(...),
    custom_mapping_json: Optional[str] = Form(None),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    content = file.file.read(settings.MAX_TABULAR_UPLOAD_BYTES + 1)
    if len(content) > settings.MAX_TABULAR_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="Tabular file exceeds 15 MB upload limit.")
    try:
        df = parse_tabular_file(content, file.filename or "upload.csv")
        custom_map = json.loads(custom_mapping_json) if custom_mapping_json else None
        return validate_and_preview(db, factory_id, dataset_type, df, custom_map)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid custom_mapping_json: {exc}")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/import/commit")
def import_commit(payload: ImportCommitRequest, db: Session = Depends(get_db)):
    try:
        return commit_import(db, payload.factory_id, payload.dataset_type, payload.column_mapping, payload.rows)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/import/sample/{dataset_type}")
def download_sample_file(dataset_type: str, fmt: str = Query("csv")):
    rows = SAMPLE_DATASETS.get(dataset_type)
    if not rows:
        raise HTTPException(status_code=404, detail=f"No sample template for '{dataset_type}'.")
    df = pd.DataFrame(rows)
    if fmt == "xlsx":
        buf = io.BytesIO()
        df.to_excel(buf, index=False)
        buf.seek(0)
        return StreamingResponse(
            buf,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f"attachment; filename=sample_{dataset_type}.xlsx"},
        )
    csv_bytes = df.to_csv(index=False).encode("utf-8")
    return Response(
        content=csv_bytes,
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=sample_{dataset_type}.csv"},
    )


@router.get("/analytics/root-cause")
def get_root_cause(
    factory_id: str = Query(...),
    defect_category: str = Query("all"),
    db: Session = Depends(get_db),
):
    return run_root_cause_analysis(db, factory_id, defect_category)


@router.get("/graph/production")
def get_production_graph(
    factory_id: str = Query(...),
    focus_node_id: Optional[str] = Query(None),
    only_suspicious: bool = Query(False),
    db: Session = Depends(get_db),
):
    return build_production_graph(db, factory_id, focus_node_id, only_suspicious)


@router.get("/impact/batches")
def get_affected_batches(
    factory_id: str = Query(...),
    lot_id: Optional[str] = Query(None),
    machine_id: Optional[str] = Query(None),
    supplier_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    return analyze_affected_batches(db, factory_id, lot_id, machine_id, supplier_id)


@router.patch("/batches/{batch_id}/status")
def update_batch_status(batch_id: str, payload: BatchStatusUpdateRequest, db: Session = Depends(get_db)):
    batch = db.query(ProductionBatch).filter(ProductionBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found.")
    batch.investigation_status = payload.investigation_status
    if payload.investigation_status == "verified_defect":
        batch.dispatch_status = "quarantined"
    db.commit()
    return {"batch_id": batch.id, "investigation_status": batch.investigation_status, "dispatch_status": batch.dispatch_status}


@router.get("/investigations")
def list_investigations(factory_id: str = Query(...), db: Session = Depends(get_db)):
    invs = (
        db.query(Investigation).filter(Investigation.factory_id == factory_id).order_by(Investigation.created_at.desc()).all()
    )
    prio_rank = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    invs.sort(key=lambda x: prio_rank.get(x.priority, 9))
    return [
        {
            "id": i.id,
            "factory_id": i.factory_id,
            "title": i.title,
            "status": i.status,
            "priority": i.priority,
            "suspected_factor_type": i.suspected_factor_type,
            "suspected_factor_id": i.suspected_factor_id,
            "summary": i.summary,
            "created_at": i.created_at.isoformat(),
        }
        for i in invs
    ]


@router.post("/investigations")
def create_investigation(payload: InvestigationCreateRequest, db: Session = Depends(get_db)):
    inv = Investigation(
        id=f"inv_{uuid.uuid4().hex[:8]}",
        factory_id=payload.factory_id,
        title=payload.title,
        status="investigating",
        priority=payload.priority,
        trigger_inspection_id=payload.trigger_inspection_id,
        suspected_factor_type=payload.suspected_factor_type,
        suspected_factor_id=payload.suspected_factor_id,
        summary=payload.summary,
    )
    db.add(inv)
    db.commit()
    return {"id": inv.id, "title": inv.title, "status": inv.status}


@router.get("/experiments")
def list_experiments(factory_id: str = Query(...), db: Session = Depends(get_db)):
    plans = (
        db.query(ExperimentPlan).filter(ExperimentPlan.factory_id == factory_id).order_by(ExperimentPlan.created_at.desc()).all()
    )
    return [serialize_experiment(p) for p in plans]


@router.post("/experiments/generate")
def create_experiment_plan(payload: ExperimentGenerateRequest, db: Session = Depends(get_db)):
    try:
        plan = generate_experiment_plan(
            db,
            factory_id=payload.factory_id,
            investigation_id=payload.investigation_id,
            hypothesis_a=payload.hypothesis_a,
            hypothesis_b=payload.hypothesis_b,
            focus_lot_id=payload.focus_lot_id,
            focus_machine_id=payload.focus_machine_id,
        )
        return serialize_experiment(plan)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/experiments/{experiment_id}/outcome")
def submit_experiment_outcome(
    experiment_id: str,
    payload: ExperimentOutcomeRequest,
    db: Session = Depends(get_db),
):
    try:
        return record_experiment_outcome(
            db,
            experiment_id=experiment_id,
            group_a_tested=payload.group_a_tested,
            group_a_defects=payload.group_a_defects,
            group_b_tested=payload.group_b_tested,
            group_b_defects=payload.group_b_defects,
            outcome_notes=payload.outcome_notes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/actions")
def list_actions(factory_id: str = Query(...), db: Session = Depends(get_db)):
    actions = db.query(CorrectiveAction).filter(CorrectiveAction.factory_id == factory_id).all()
    return [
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
    ]


@router.post("/actions")
def create_action(payload: CorrectiveActionCreateRequest, db: Session = Depends(get_db)):
    act = CorrectiveAction(
        id=f"act_{uuid.uuid4().hex[:8]}",
        investigation_id=payload.investigation_id,
        factory_id=payload.factory_id,
        title=payload.title,
        owner=payload.owner,
        due_date=payload.due_date,
        status="pending",
        action_type=payload.action_type,
        notes=payload.notes,
    )
    db.add(act)
    db.commit()
    return {"id": act.id, "status": act.status}


@router.patch("/actions/{action_id}")
def update_action(action_id: str, payload: CorrectiveActionUpdateRequest, db: Session = Depends(get_db)):
    act = db.query(CorrectiveAction).filter(CorrectiveAction.id == action_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Action not found.")
    act.status = payload.status
    if payload.notes:
        act.notes = payload.notes
    db.commit()
    return {"id": act.id, "status": act.status}


@router.get("/reports/investigation")
def get_report(
    factory_id: str = Query(...),
    investigation_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    try:
        return build_investigation_report(db, factory_id, investigation_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.get("/reports/export/csv")
def download_report_csv(
    factory_id: str = Query(...),
    investigation_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    report = build_investigation_report(db, factory_id, investigation_id)
    csv_bytes = export_report_csv(report)
    return Response(
        content=csv_bytes,
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=qualitygraph_report_{factory_id}.csv"},
    )


@router.get("/reports/export/pdf")
def download_report_pdf(
    factory_id: str = Query(...),
    investigation_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    report = build_investigation_report(db, factory_id, investigation_id)
    pdf_bytes = export_report_pdf(report)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=qualitygraph_report_{factory_id}.pdf"},
    )


# ----------------------------------------------------------------------
# PHASE 5: Defect DNA, Blast Radius Intelligence & What-If Simulator
# ----------------------------------------------------------------------


@router.get("/defect-dna")
def get_factory_defect_dna(factory_id: str = Query(...), db: Session = Depends(get_db)):
    return list_factory_defect_dna(db, factory_id)


@router.post("/defect-dna/generate")
def generate_defect_dna(payload: DefectFingerprintGenerateRequest, db: Session = Depends(get_db)):
    if payload.inspection_id:
        insp = (
            db.query(InspectionRecord)
            .filter(
                InspectionRecord.id == payload.inspection_id,
                InspectionRecord.factory_id == payload.factory_id,
            )
            .first()
        )
        if not insp:
            raise HTTPException(status_code=404, detail="Inspection record not found.")
        fp = generate_or_get_fingerprint(db, insp)
        return {"fingerprint_id": fp.id, "inspection_id": fp.inspection_id, "defect_category": fp.defect_category}
    fps = ensure_factory_fingerprints(db, payload.factory_id)
    return {"factory_id": payload.factory_id, "fingerprints_count": len(fps)}


@router.get("/defect-dna/{inspection_id}/similar")
def get_similar_defects(
    inspection_id: str,
    factory_id: str = Query(...),
    top_k: int = Query(8, ge=1, le=25),
    db: Session = Depends(get_db),
):
    try:
        return find_similar_defects(db, factory_id, inspection_id, top_k=top_k)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.get("/blast-radius")
def get_blast_radius(
    factory_id: str = Query(...),
    source_type: str = Query(...),
    source_id: str = Query(...),
    db: Session = Depends(get_db),
):
    try:
        return trace_blast_radius(db, factory_id, source_type, source_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/scenarios")
def get_scenarios(factory_id: str = Query(...), db: Session = Depends(get_db)):
    return list_factory_scenarios(db, factory_id)


@router.post("/scenarios/run")
def execute_what_if_scenario(payload: ScenarioRunRequest, db: Session = Depends(get_db)):
    try:
        return run_what_if_scenario(
            db,
            factory_id=payload.factory_id,
            action_type=payload.action_type,
            target_id=payload.target_id,
            name=payload.name,
            start_date=payload.start_date,
            end_date=payload.end_date,
            coverage_pct=payload.coverage_pct,
            minutes_per_unit_inspection=payload.minutes_per_unit_inspection,
            inspection_cost_per_unit_usd=payload.inspection_cost_per_unit_usd,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/scenarios/export/csv")
def download_scenarios_csv(factory_id: str = Query(...), db: Session = Depends(get_db)):
    data = export_scenarios_csv(db, factory_id)
    return Response(
        content=data,
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=qualitygraph_scenarios_{factory_id}.csv"},
    )


@router.get("/scenarios/export/pdf")
def download_scenarios_pdf(factory_id: str = Query(...), db: Session = Depends(get_db)):
    data = export_scenarios_pdf(db, factory_id)
    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=qualitygraph_scenarios_{factory_id}.pdf"},
    )
