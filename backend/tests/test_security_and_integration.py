"""API integration, security regression, and 6-class NEU-DET ONNX verification tests."""

from __future__ import annotations

import io
import os
import sys
import zipfile
from pathlib import Path

import pandas as pd
import pytest
from fastapi import HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image
from starlette.datastructures import Headers

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))
os.environ["DATABASE_URL"] = f"sqlite:///{(BACKEND_DIR / 'data' / 'test_qualitygraph.db').as_posix()}"

from app.api import routes  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.db.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.ml.neu_det_dataset import NEU_DET_CLASSES, NEU_DET_TO_APP_MAPPING  # noqa: E402
from app.models.schemas import CorrectiveActionCreateRequest, CorrectiveActionUpdateRequest  # noqa: E402
from app.services.bulk_vision_service import build_bulk_results_csv, extract_validated_zip_images  # noqa: E402
from app.services.demo_data import reset_and_seed_demo_data  # noqa: E402
from app.services.experiment_service import generate_experiment_plan  # noqa: E402
from app.services.ingestion_service import validate_and_preview  # noqa: E402
from app.services.report_service import export_report_csv  # noqa: E402
from app.services.utils import sanitize_csv_cell, sanitize_file_stem  # noqa: E402
from app.services.vision_service import generate_synthetic_metal_image, vision_service  # noqa: E402


@pytest.fixture(scope="module")
def db_session():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        reset_and_seed_demo_data(db)
        yield db
    finally:
        db.close()


def test_api_health_model_status_cors_and_factories(db_session):
    health = routes.health_check()
    assert health["status"] == "ok"
    assert health["neu_det_ready"] is True
    assert health["active_vision_provenance"] == "neu_det_real_onnx"

    status = routes.vision_model_status()
    assert status["neu_det_detector"]["ready"] is True
    assert status["neu_det_detector"]["classes"] == list(NEU_DET_CLASSES)
    assert status["neu_det_detector"]["load_error"] is None

    factories = routes.list_factories(db=db_session)
    assert any(f["id"] == "fac_precision_forge" for f in factories)

    cors_mw = [m for m in app.user_middleware if m.cls is CORSMiddleware]
    assert len(cors_mw) == 1
    assert "https://qualitygraph-ai.vercel.app" in settings.CORS_ORIGINS


def test_api_dashboard_inspections_actions_and_exports(db_session):
    with pytest.raises(HTTPException) as exc_404:
        routes.dashboard_overview(factory_id="nonexistent", db=db_session)
    assert exc_404.value.status_code == 404

    dash = routes.dashboard_overview(factory_id="fac_precision_forge", db=db_session)
    assert dash["kpis"]["total_inspected"] >= 160

    insp_page = routes.list_inspections(
        factory_id="fac_precision_forge",
        search=None,
        defect_category="all",
        status="all",
        sort_by="inspection_date",
        sort_dir="desc",
        page=1,
        page_size=5,
        db=db_session,
    )
    assert len(insp_page["items"]) <= 5

    # Cross-factory corrective action guard
    with pytest.raises(HTTPException) as exc_bad_act:
        routes.create_action(
            CorrectiveActionCreateRequest(
                factory_id="fac_apex_castings",
                investigation_id="inv_f1_01",
                title="Cross factory attempt",
                owner="QA Lead",
                due_date="2026-12-30",
                action_type="Containment & Inspection",
                notes="Should be rejected.",
            ),
            db=db_session,
        )
    assert exc_bad_act.value.status_code == 400

    act = routes.create_action(
        CorrectiveActionCreateRequest(
            factory_id="fac_precision_forge",
            investigation_id="inv_f1_01",
            title="Verify Lot AL7075 hardness",
            owner="QA Lead",
            due_date="2026-12-30",
            action_type="Containment & Inspection",
            notes="Check Rockwell hardness on 10 samples.",
        ),
        db=db_session,
    )
    assert act["status"] == "pending"

    upd = routes.update_action(
        act["id"],
        CorrectiveActionUpdateRequest(status="verified", notes="Completed."),
        db=db_session,
    )
    assert upd["status"] == "verified"

    csv_resp = routes.download_report_csv(factory_id="fac_precision_forge", db=db_session)
    assert csv_resp.media_type == "text/csv"
    assert b"QUALITYGRAPH AI" in csv_resp.body

    pdf_resp = routes.download_report_pdf(factory_id="fac_precision_forge", db=db_session)
    assert pdf_resp.media_type == "application/pdf"
    assert pdf_resp.body.startswith(b"%PDF")


def test_api_vision_analyze_and_media_security(db_session):
    img = generate_synthetic_metal_image("scratches", seed=77)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)

    good_upload = UploadFile(
        file=buf,
        filename="scratch.png",
        headers=Headers({"content-type": "image/png"}),
    )
    res = routes.analyze_product_image(
        factory_id="fac_precision_forge",
        product_code="HTTP-TST-01",
        product_category="Hydraulic Flange",
        inspection_type="Automated Optical + CV Inspection",
        batch_id=None,
        sample_filename=None,
        file=good_upload,
        db=db_session,
        detector="neu_det_onnx",
    )
    assert res["model_provenance"] == "neu_det_real_onnx"
    assert res["overlay_image_url"].startswith("/api/media/uploads/")

    bad_upload = UploadFile(
        file=io.BytesIO(b"not an image"),
        filename="evil.txt",
        headers=Headers({"content-type": "text/plain"}),
    )
    with pytest.raises(HTTPException) as exc_bad:
        routes.analyze_product_image(
            factory_id="fac_precision_forge",
            product_code="HTTP-BAD-01",
            product_category="Hydraulic Flange",
            inspection_type="Automated Optical + CV Inspection",
            batch_id=None,
            sample_filename=None,
            file=bad_upload,
            db=db_session,
        )
    assert exc_bad.value.status_code == 400

    with pytest.raises(HTTPException) as exc_folder:
        routes.serve_media("invalid_folder", "test.png")
    assert exc_folder.value.status_code == 404

    with pytest.raises(HTTPException) as exc_missing:
        routes.serve_media("uploads", "../../etc/passwd")
    assert exc_missing.value.status_code == 404


def test_security_path_traversal_csv_injection_and_idor(db_session):
    safe = sanitize_file_stem("../../etc/passwd")
    assert "/" not in safe and "\\" not in safe and ".." not in safe

    img = generate_synthetic_metal_image("pitting", seed=12)
    res = vision_service.analyze_image(img, save_stem="../../escape_attempt", detector="neu_det_onnx")
    assert res["original_image_url"].startswith("/api/media/uploads/")
    saved_name = Path(res["original_image_url"]).name
    assert (settings.UPLOAD_DIR / saved_name).resolve().is_relative_to(settings.UPLOAD_DIR.resolve())

    for payload in ("=CMD('calc')", "+1+1", "-2+3", "@SUM(A1:A2)", "\tcmd", "\rcmd"):
        assert sanitize_csv_cell(payload).startswith("'")

    csv_text = build_bulk_results_csv(
        [
            {
                "filename": "=HYPERLINK(\"http://evil\",\"click\")",
                "ground_truth": "scratches",
                "predicted_class": "scratches",
                "confidence": 0.91,
                "detection_count": 1,
                "bounding_boxes": [],
                "evaluation_status": "match",
            }
        ]
    )
    assert "'=HYPERLINK" in csv_text

    rep_csv = export_report_csv(
        {
            "factory": {"name": "=1+1", "is_demo": True},
            "investigation": {"title": "@EVIL", "status": "open", "priority": "high"},
            "metrics_summary": {"baseline_defect_rate_pct": 12.5},
            "suspected_factors": [],
            "affected_batches": [],
            "corrective_actions": [],
        }
    ).decode("utf-8")
    assert "'=1+1" in rep_csv
    assert "'@EVIL" in rep_csv

    with pytest.raises(ValueError):
        generate_experiment_plan(
            db_session,
            factory_id="fac_apex_castings",
            investigation_id="inv_f1_01",
        )


def test_security_zip_uncompressed_limit_and_ingestion_nan(db_session):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("../traversal.png", b"\x89PNG\r\n\x1a\n")

    with pytest.raises(ValueError, match="Unsafe ZIP"):
        extract_validated_zip_images(buf.getvalue(), "bad.zip")

    df = pd.DataFrame(
        [
            {
                "batch_code": "BTH-NAN-1",
                "material_lot_code": "LOT-AL7075-09B",
                "machine_code": "MCH-CNC-01",
                "quantity_produced": "nan",
                "unit_cost_usd": "inf",
            }
        ]
    )
    preview = validate_and_preview(db_session, "fac_precision_forge", "batches", df)
    assert preview["error_rows"] == 1


def test_neu_det_six_classes_mapping_and_onnx_inference():
    expected_classes = {"crazing", "inclusion", "patches", "pitted_surface", "rolled-in_scale", "scratches"}
    assert set(NEU_DET_CLASSES) == expected_classes
    assert set(NEU_DET_TO_APP_MAPPING.keys()) == expected_classes

    val_images = sorted((settings.DEMO_IMG_DIR).glob("neu_det_val_*.jpg"))
    for img_path in val_images:
        with Image.open(img_path) as raw:
            res = vision_service.analyze_image(raw.convert("RGB"), detector="neu_det_onnx")
        assert res["model_provenance"] == "neu_det_real_onnx"
        assert res["contains_normal_class"] is False
        if res["dataset_label"] is not None:
            assert res["dataset_label"] in expected_classes
            assert res["predicted_defect_category"] == NEU_DET_TO_APP_MAPPING[res["dataset_label"]]["app_category"]
