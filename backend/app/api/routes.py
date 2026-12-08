"""FastAPI REST endpoints for QUALITYGRAPH AI."""

from __future__ import annotations

import hmac
import io
import json
import uuid
from pathlib import Path
from typing import Optional

import pandas as pd
from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, Response, StreamingResponse
from sqlalchemy import or_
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
    utc_now,
)
from app.models.schemas import (
    BatchStatusUpdateRequest,
    BulkVisionExportCsvRequest,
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
from app.services.bulk_vision_service import (
    MAX_BULK_ZIP_BYTES,
    build_bulk_results_csv,
    extract_validated_zip_images,
    run_bulk_onnx_inference,
)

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


def _verify_factory_scope(
    record_factory_id: str,
    query_factory_id: Optional[str],
    payload_factory_id: Optional[str],
    resource_label: str,
) -> None:
    """Enforce mandatory factory_id scoping on mutations without an auth session layer."""
    raw_query = query_factory_id.strip() if isinstance(query_factory_id, str) else ""
    raw_payload = payload_factory_id.strip() if isinstance(payload_factory_id, str) else ""
    if raw_query and raw_payload and raw_query != raw_payload:
        raise HTTPException(status_code=400, detail="Conflicting factory_id between query and payload.")
    expected_factory = raw_query or raw_payload
    if not expected_factory:
        raise HTTPException(status_code=400, detail="factory_id is required for factory-scoped mutations.")
    if record_factory_id != expected_factory:
        raise HTTPException(status_code=403, detail=f"{resource_label} does not belong to the specified factory.")


@router.post("/demo/reset")
def reset_demo(
    x_demo_reset_token: Optional[str] = Header(None, alias="X-Demo-Reset-Token"),
    db: Session = Depends(get_db),
):
    token_header = x_demo_reset_token.strip() if isinstance(x_demo_reset_token, str) else ""
    is_prod = settings.ENVIRONMENT.strip().lower() == "production"
    configured_token = settings.DEMO_RESET_TOKEN
    if is_prod or configured_token:
        if not configured_token:
            raise HTTPException(
                status_code=403,
                detail="Demo reset is disabled in production unless DEMO_RESET_TOKEN is configured.",
            )
        if not hmac.compare_digest(token_header, configured_token):
            raise HTTPException(status_code=403, detail="Invalid or missing X-Demo-Reset-Token.")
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

    batches_map = {b.id: b for b in batches}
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
                "unit_cost_usd": b.unit_cost_usd,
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
                "machine_type": m.machine_type,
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
                "material_type": l.material_type,
                "grade": l.grade,
                "quantity_kg": l.quantity_kg,
                "certificate_status": l.certificate_status,
                "supplier_id": l.supplier_id,
                "supplier_name": suppliers[l.supplier_id].name if l.supplier_id in suppliers else "",
                "received_date": l.received_date,
            }
            for l in lots.values()
        ],
        "suppliers": [
            {
                "id": s.id,
                "supplier_code": s.supplier_code,
                "name": s.name,
                "material_specialty": s.material_specialty,
                "region": s.region,
                "quality_tier": s.quality_tier,
            }
            for s in suppliers.values()
        ],
        "inspections": [
            {
                "id": i.id,
                "product_code": i.product_code,
                "batch_id": i.batch_id,
                "batch_code": batches_map[i.batch_id].batch_code if i.batch_id in batches_map else "",
                "product_category": i.product_category,
                "inspection_type": i.inspection_type,
                "inspection_date": i.inspection_date,
                "is_defective": i.is_defective,
                "defect_category": i.defect_category,
                "confidence": i.confidence,
                "prediction_source": i.prediction_source,
                "model_version": i.model_version,
                "inspector_name": i.inspector_name,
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
                "machine_name": machines[mr.machine_id].name if mr.machine_id in machines else "",
                "maintenance_date": mr.maintenance_date,
                "maintenance_type": mr.maintenance_type,
                "technician": mr.technician,
                "downtime_hours": mr.downtime_hours,
                "notes": mr.notes,
            }
            for mr in maint
        ],
    }


@router.get("/inspections")
def list_inspections(
    factory_id: str = Query(...),
    search: Optional[str] = Query(None),
    defect_category: str = Query("all"),
    status: str = Query("all"),
    sort_by: str = Query("inspection_date"),
    sort_dir: str = Query("desc"),
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """Paginated, searchable, filterable, sortable inspection records joined with human-readable batch codes."""
    q = db.query(InspectionRecord).filter(InspectionRecord.factory_id == factory_id)
    if defect_category != "all":
        q = q.filter(InspectionRecord.defect_category == defect_category)
    if status == "defective":
        q = q.filter(InspectionRecord.is_defective.is_(True))
    elif status == "normal":
        q = q.filter(InspectionRecord.is_defective.is_(False))
    batch_codes = {
        b.id: b.batch_code
        for b in db.query(ProductionBatch).filter(ProductionBatch.factory_id == factory_id).all()
    }
    if search and search.strip():
        needle = search.strip()
        term = f"%{needle}%"
        matching_batch_ids = [
            bid for bid, bcode in batch_codes.items() if needle.lower() in (bcode or "").lower()
        ]
        filters = [
            InspectionRecord.product_code.ilike(term),
            InspectionRecord.product_category.ilike(term),
            InspectionRecord.defect_category.ilike(term),
            InspectionRecord.inspector_name.ilike(term),
        ]
        if matching_batch_ids:
            filters.append(InspectionRecord.batch_id.in_(matching_batch_ids))
        q = q.filter(or_(*filters))

    sort_col_map = {
        "inspection_date": InspectionRecord.inspection_date,
        "product_code": InspectionRecord.product_code,
        "defect_category": InspectionRecord.defect_category,
        "confidence": InspectionRecord.confidence,
        "status": InspectionRecord.is_defective,
    }
    raw_sort_by = sort_by if isinstance(sort_by, str) else "inspection_date"
    raw_sort_dir = sort_dir if isinstance(sort_dir, str) else "desc"
    sort_col = sort_col_map.get(raw_sort_by, InspectionRecord.inspection_date)
    order_clause = sort_col.asc() if raw_sort_dir.lower() == "asc" else sort_col.desc()

    total = q.count()
    total_pages = max(1, (total + page_size - 1) // page_size)
    safe_page = min(page, total_pages)
    rows = (
        q.order_by(order_clause, InspectionRecord.is_defective.desc())
        .offset((safe_page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "product_code": r.product_code,
                "batch_code": batch_codes.get(r.batch_id, "Unlinked"),
                "product_category": r.product_category,
                "inspection_type": r.inspection_type,
                "inspection_date": r.inspection_date,
                "is_defective": r.is_defective,
                "defect_category": r.defect_category,
                "confidence": r.confidence,
                "prediction_source": r.prediction_source,
                "model_version": r.model_version,
                "inspector_name": r.inspector_name,
                "image_path": r.image_path,
                "overlay_path": r.overlay_path,
                "notes": r.notes,
            }
            for r in rows
        ],
        "total": total,
        "page": safe_page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


@router.get("/vision/samples")
def list_demo_samples():
    """Return built-in NEU-DET validation samples (when present) and synthetic metal surface demos."""
    samples = []
    neu_samples = [
        {"key": "neu_scratches", "label": "NEU-DET Steel — Scratches (Val)", "filename": "neu_det_val_scratches.jpg", "suggested_category": "Hydraulic Flange", "dataset": "neu_det"},
        {"key": "neu_patches", "label": "NEU-DET Steel — Patches (Val)", "filename": "neu_det_val_patches.jpg", "suggested_category": "Gearbox Cover", "dataset": "neu_det"},
        {"key": "neu_inclusion", "label": "NEU-DET Steel — Inclusion (Val)", "filename": "neu_det_val_inclusion.jpg", "suggested_category": "Valve Housing", "dataset": "neu_det"},
    ]
    for ns in neu_samples:
        if (settings.DEMO_IMG_DIR / ns["filename"]).exists():
            ns["image_url"] = f"/api/media/demo/{ns['filename']}"
            samples.append(ns)

    synthetic_samples = [
        {"key": "cracks", "label": "Valve Housing — Bore Crack Sample", "filename": "sample_crack_flange.png", "suggested_category": "Valve Housing", "dataset": "synthetic_demo"},
        {"key": "pitting", "label": "Valve Housing — Surface Pitting Sample", "filename": "sample_pitting_housing.png", "suggested_category": "Valve Housing", "dataset": "synthetic_demo"},
        {"key": "scratches", "label": "Stamped Bracket — Linear Scratch Sample", "filename": "sample_scratch_bracket.png", "suggested_category": "Mounting Bracket", "dataset": "synthetic_demo"},
        {"key": "dents", "label": "Cast Cover — Impact Dent Sample", "filename": "sample_dent_cover.png", "suggested_category": "Gearbox Cover", "dataset": "synthetic_demo"},
        {"key": "surface_defect", "label": "Flange Plate — Oxidation Stain Sample", "filename": "sample_surface_plate.png", "suggested_category": "Hydraulic Flange", "dataset": "synthetic_demo"},
        {"key": "normal", "label": "Control Part — Defect-Free Reference", "filename": "sample_normal_flange.png", "suggested_category": "Hydraulic Flange", "dataset": "synthetic_demo"},
    ]
    for s in synthetic_samples:
        s["image_url"] = f"/api/media/demo/{s['filename']}"
        samples.append(s)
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
    detector: Optional[str] = Form(None),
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

    detector_mode = detector.strip().lower() if isinstance(detector, str) and detector.strip() else "auto"
    if detector_mode not in {"auto", "neu_det_onnx", "synthetic_rf"}:
        raise HTTPException(status_code=400, detail="Invalid detector mode. Use auto, neu_det_onnx, or synthetic_rf.")

    try:
        pil_img = vision_service.validate_image_bytes(raw, fname)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    result = vision_service.analyze_image(pil_img, detector=detector_mode)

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
        inspection_date=utc_now().strftime("%Y-%m-%d"),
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


@router.post("/vision/bulk-validate")
def validate_bulk_zip_upload(
    file: UploadFile = File(...),
):
    """Safely validate a ZIP archive of JPG/JPEG/PNG inspection images without running inference."""
    fname = (file.filename or "upload.zip").strip()
    if not fname.lower().endswith(".zip"):
        raise HTTPException(status_code=400, detail="Unsupported file format. Upload a .zip archive.")

    raw_zip = file.file.read(MAX_BULK_ZIP_BYTES + 1)
    if len(raw_zip) > MAX_BULK_ZIP_BYTES:
        raise HTTPException(status_code=400, detail="ZIP archive exceeds 50 MB upload limit.")

    try:
        parsed = extract_validated_zip_images(raw_zip, archive_name=fname)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return {
        "archive_name": parsed["archive_name"],
        "total_entries_scanned": parsed["total_entries_scanned"],
        "valid_image_count": parsed["valid_image_count"],
        "skipped_count": parsed["skipped_count"],
        "skipped_files": parsed["skipped_files"],
        "images": [
            {
                "filename": item.filename,
                "relative_path": item.relative_path,
                "width": item.width,
                "height": item.height,
                "ground_truth": item.ground_truth,
            }
            for item in parsed["valid_images"]
        ],
    }


@router.post("/vision/bulk-analyze")
def analyze_bulk_zip_images(
    file: UploadFile = File(...),
):
    """Run sequential NEU-DET YOLOv8n ONNX inference on a validated ZIP archive of images."""
    fname = (file.filename or "upload.zip").strip()
    if not fname.lower().endswith(".zip"):
        raise HTTPException(status_code=400, detail="Unsupported file format. Upload a .zip archive.")

    raw_zip = file.file.read(MAX_BULK_ZIP_BYTES + 1)
    if len(raw_zip) > MAX_BULK_ZIP_BYTES:
        raise HTTPException(status_code=400, detail="ZIP archive exceeds 50 MB upload limit.")

    try:
        return run_bulk_onnx_inference(raw_zip, archive_name=fname)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@router.post("/vision/bulk-export-csv")
def export_bulk_vision_csv(payload: BulkVisionExportCsvRequest):
    """Export bulk ONNX inference results as a downloadable CSV report."""
    raw_name = str(payload.archive_name or "bulk_vision_results").replace(".zip", "")
    safe_stem = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in raw_name).strip("_") or "bulk_vision"
    csv_text = build_bulk_results_csv([item.model_dump() for item in payload.results])
    return StreamingResponse(
        io.BytesIO(csv_text.encode("utf-8")),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={safe_stem}_report.csv"},
    )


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
def update_batch_status(
    batch_id: str,
    payload: BatchStatusUpdateRequest,
    factory_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    batch = db.query(ProductionBatch).filter(ProductionBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found.")
    _verify_factory_scope(batch.factory_id, factory_id, payload.factory_id, "Batch")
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
    if not db.query(Factory).filter(Factory.id == payload.factory_id).first():
        raise HTTPException(status_code=404, detail="Factory not found.")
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
    factory_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    plan = db.query(ExperimentPlan).filter(ExperimentPlan.id == experiment_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    _verify_factory_scope(plan.factory_id, factory_id, payload.factory_id, "Experiment")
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
    if not db.query(Factory).filter(Factory.id == payload.factory_id).first():
        raise HTTPException(status_code=404, detail="Factory not found.")
    inv = db.query(Investigation).filter(Investigation.id == payload.investigation_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Investigation not found.")
    if inv.factory_id != payload.factory_id:
        raise HTTPException(status_code=400, detail="Investigation does not belong to the specified factory.")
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
def update_action(
    action_id: str,
    payload: CorrectiveActionUpdateRequest,
    factory_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    act = db.query(CorrectiveAction).filter(CorrectiveAction.id == action_id).first()
    if not act:
        raise HTTPException(status_code=404, detail="Action not found.")
    _verify_factory_scope(act.factory_id, factory_id, payload.factory_id, "Corrective action")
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
