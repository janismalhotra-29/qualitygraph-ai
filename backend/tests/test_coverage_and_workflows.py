"""Additional unit, API route, ONNX fallback/error, and edge-case coverage tests."""

from __future__ import annotations

import hashlib
import io
import os
import sys
from pathlib import Path
from types import SimpleNamespace

import pandas as pd
import pytest
from fastapi import HTTPException
from PIL import Image

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))
os.environ["DATABASE_URL"] = f"sqlite:///{(BACKEND_DIR / 'data' / 'test_qualitygraph.db').as_posix()}"

from app.api import routes  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.db.database import Base, SessionLocal, engine  # noqa: E402
from app.models.schemas import InvestigationCreateRequest  # noqa: E402
from app.services import experiment_service  # noqa: E402
from app.services.blast_radius_service import trace_blast_radius  # noqa: E402
from app.services.demo_data import reset_and_seed_demo_data  # noqa: E402
from app.services.ingestion_service import commit_import, parse_tabular_file, validate_and_preview  # noqa: E402
from app.services.simulator_service import run_what_if_scenario  # noqa: E402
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


def test_image_validation_and_onnx_error_handling(tmp_path: Path, monkeypatch):
    with pytest.raises(ValueError, match="empty"):
        vision_service.validate_image_bytes(b"", "empty.png")

    with pytest.raises(ValueError, match="10 MB"):
        vision_service.validate_image_bytes(b"x" * (settings.MAX_UPLOAD_BYTES + 1), "huge.png")

    with pytest.raises(ValueError, match="Unsupported file format"):
        vision_service.validate_image_bytes(b"plain-text-not-image", "notes.txt")

    with pytest.raises(ValueError, match="Invalid or corrupted"):
        vision_service.validate_image_bytes(b"\x89PNG\r\n\x1a\nbroken", "broken.png")

    tiny = Image.new("RGB", (16, 16), (128, 128, 128))
    buf = io.BytesIO()
    tiny.save(buf, format="PNG")
    with pytest.raises(ValueError, match="too small"):
        vision_service.validate_image_bytes(buf.getvalue(), "tiny.png")

    # Missing / failed ONNX must never silently fall back to synthetic RF
    orig_session = vision_service.onnx_session
    orig_err = vision_service.neu_det_load_error
    sample = generate_synthetic_metal_image("surface_defect", seed=55)
    try:
        vision_service.onnx_session = None
        vision_service.neu_det_load_error = "Simulated ONNX failure"
        with pytest.raises(RuntimeError, match="refusing to silently fall back"):
            vision_service.analyze_image(sample, detector="auto")

        vision_service.neu_det_load_error = None
        with pytest.raises(RuntimeError, match="not loaded"):
            vision_service.analyze_image(sample, detector="neu_det_onnx")
    finally:
        vision_service.onnx_session = orig_session
        vision_service.neu_det_load_error = orig_err

    # External ONNX download URL validation & SHA-256 verification
    fake_onnx = tmp_path / "model.onnx"
    monkeypatch.setattr(settings, "NEU_DET_ONNX_PATH", fake_onnx)
    monkeypatch.setattr(settings, "NEU_DET_ONNX_URL", "http://insecure.example.com/model.onnx")
    with pytest.raises(ValueError, match="https://"):
        vision_service._ensure_neu_det_onnx_present()

    payload = b"onnx-binary-bytes"
    expected_sha = hashlib.sha256(payload).hexdigest()

    class _FakeResp:
        def __init__(self, data: bytes):
            self._data = data

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def raise_for_status(self):
            return None

        def iter_bytes(self, chunk_size: int = 65536):
            yield self._data

    monkeypatch.setattr(settings, "NEU_DET_ONNX_URL", "https://github.com/example/model.onnx")
    monkeypatch.setattr(settings, "NEU_DET_ONNX_SHA256", "0" * 64)
    monkeypatch.setattr("app.services.vision_service.httpx.stream", lambda *a, **kw: _FakeResp(payload))
    with pytest.raises(ValueError, match="SHA-256 mismatch"):
        vision_service._ensure_neu_det_onnx_present()
    assert not fake_onnx.exists()

    monkeypatch.setattr(settings, "NEU_DET_ONNX_SHA256", expected_sha)
    vision_service._ensure_neu_det_onnx_present()
    assert fake_onnx.read_bytes() == payload


def test_routes_context_samples_filters_investigations_and_media(db_session):
    ctx = routes.factory_context("fac_precision_forge", db=db_session)
    assert len(ctx["batches"]) >= 10
    assert len(ctx["machines"]) >= 4
    assert len(ctx["suppliers"]) >= 4

    samples = routes.list_demo_samples()
    assert len(samples) >= 6
    first_sample = samples[0]["filename"]

    media_resp = routes.serve_media("demo", first_sample)
    assert Path(media_resp.path).exists()

    analyzed = routes.analyze_product_image(
        factory_id="fac_precision_forge",
        product_code="SMP-01",
        product_category="Valve Housing",
        inspection_type="Automated Optical + CV Inspection",
        batch_id=None,
        sample_filename=first_sample,
        file=None,
        db=db_session,
        detector="synthetic_rf",
    )
    assert analyzed["prediction_source"] == "trained_cv_model"

    with pytest.raises(HTTPException) as exc_det:
        routes.analyze_product_image(
            factory_id="fac_precision_forge",
            product_code="BAD-DET",
            product_category="Valve Housing",
            inspection_type="Visual",
            batch_id=None,
            sample_filename=first_sample,
            file=None,
            db=db_session,
            detector="invalid_mode",
        )
    assert exc_det.value.status_code == 400

    with pytest.raises(HTTPException) as exc_none:
        routes.analyze_product_image(
            factory_id="fac_precision_forge",
            product_code="NO-IMG",
            product_category="Valve Housing",
            inspection_type="Visual",
            batch_id=None,
            sample_filename=None,
            file=None,
            db=db_session,
            detector="auto",
        )
    assert exc_none.value.status_code == 400

    filtered = routes.list_inspections(
        factory_id="fac_precision_forge",
        search="BTH",
        defect_category="cracks",
        status="defective",
        sort_by="confidence",
        sort_dir="asc",
        page=1,
        page_size=5,
        db=db_session,
    )
    assert "items" in filtered

    invs = routes.list_investigations("fac_precision_forge", db=db_session)
    assert len(invs) >= 1

    created_inv = routes.create_investigation(
        InvestigationCreateRequest(
            factory_id="fac_precision_forge",
            title="Spindle vibration spike on Line 2",
            suspected_factor_type="machine",
            suspected_factor_id="mch_cnc_b",
            priority="high",
            summary="Investigating elevated chatter marks on CNC-B.",
        ),
        db=db_session,
    )
    assert created_inv["status"] == "investigating"

    with pytest.raises(HTTPException) as exc_fac:
        routes.create_investigation(
            InvestigationCreateRequest(
                factory_id="missing_fac",
                title="Invalid factory",
                suspected_factor_type="machine",
                suspected_factor_id="mch_1",
                priority="low",
                summary="Should fail 404.",
            ),
            db=db_session,
        )
    assert exc_fac.value.status_code == 404

    assert len(routes.list_experiments("fac_precision_forge", db=db_session)) >= 1
    assert len(routes.list_actions("fac_precision_forge", db=db_session)) >= 1

    # Sample template CSV & XLSX downloads
    csv_tpl = routes.download_sample_file("inspections", fmt="csv")
    assert csv_tpl.media_type == "text/csv"
    xlsx_tpl = routes.download_sample_file("batches", fmt="xlsx")
    assert "spreadsheetml" in xlsx_tpl.media_type
    with pytest.raises(HTTPException) as exc_tpl:
        routes.download_sample_file("unknown_type", fmt="csv")
    assert exc_tpl.value.status_code == 404


def test_ingestion_all_dataset_types_and_xlsx(db_session):
    # Suppliers
    sup_df = pd.DataFrame([{"supplier_code": "SUP-TST-99", "name": "Apex Alloy Test", "material_specialty": "Steel", "region": "West", "quality_tier": "Tier 1"}])
    sup_prev = validate_and_preview(db_session, "fac_precision_forge", "suppliers", sup_df)
    assert sup_prev["valid_rows"] == 1
    sup_res = commit_import(db_session, "fac_precision_forge", "suppliers", sup_prev["suggested_mapping"], sup_prev["all_rows"])
    assert sup_res["inserted"] == 1

    # Material lots
    lot_df = pd.DataFrame([{"lot_code": "LOT-TST-99", "supplier_code": "SUP-TST-99", "material_type": "Steel", "grade": "4140", "quantity_kg": "250", "certificate_status": "valid"}])
    lot_prev = validate_and_preview(db_session, "fac_precision_forge", "material_lots", lot_df)
    assert lot_prev["valid_rows"] == 1
    lot_res = commit_import(db_session, "fac_precision_forge", "material_lots", lot_prev["suggested_mapping"], lot_prev["all_rows"])
    assert lot_res["inserted"] == 1

    # Batches via XLSX bytes
    bth_df = pd.DataFrame([{"batch_code": "BTH-TST-99", "material_lot_code": "LOT-TST-99", "machine_code": "MCH-CNC-01", "product_category": "Valve Housing", "product_name": "Valve", "quantity_produced": 50, "unit_cost_usd": 12.5}])
    xlsx_buf = io.BytesIO()
    bth_df.to_excel(xlsx_buf, index=False)
    parsed_bth = parse_tabular_file(xlsx_buf.getvalue(), "batches.xlsx")
    bth_prev = validate_and_preview(db_session, "fac_precision_forge", "batches", parsed_bth)
    assert bth_prev["valid_rows"] == 1
    bth_res = commit_import(db_session, "fac_precision_forge", "batches", bth_prev["suggested_mapping"], bth_prev["all_rows"])
    assert bth_res["inserted"] == 1

    # Maintenance
    mnt_df = pd.DataFrame([{"machine_code": "MCH-CNC-01", "maintenance_date": "2026-12-05", "maintenance_type": "Calibration", "technician": "R. Verma", "downtime_hours": "1.5", "notes": "Routine check"}])
    mnt_prev = validate_and_preview(db_session, "fac_precision_forge", "maintenance", mnt_df)
    assert mnt_prev["valid_rows"] == 1
    mnt_res = commit_import(db_session, "fac_precision_forge", "maintenance", mnt_prev["suggested_mapping"], mnt_prev["all_rows"])
    assert mnt_res["inserted"] == 1


def test_experiment_outcomes_blast_radius_and_simulator_branches(db_session, monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(
        "app.services.experiment_service.httpx.post",
        lambda *a, **kw: SimpleNamespace(
            status_code=200,
            json=lambda: {"candidates": [{"content": {"parts": [{"text": "Mocked Gemini rationale."}]}}]},
        ),
    )
    plan = experiment_service.generate_experiment_plan(db_session, factory_id="fac_precision_forge", investigation_id="inv_f1_01")
    assert "Mocked Gemini rationale" in plan.purpose

    # Hypothesis B outcome
    res_b = experiment_service.record_experiment_outcome(
        db_session,
        experiment_id=plan.id,
        group_a_tested=20,
        group_a_defects=0,
        group_b_tested=20,
        group_b_defects=8,
        outcome_notes="Machine B produced defects on control lot.",
    )
    assert "Hypothesis B" in res_b["conclusion"]

    # Inconclusive outcome
    plan2 = experiment_service.generate_experiment_plan(db_session, factory_id="fac_precision_forge", investigation_id="inv_f1_01")
    res_inc = experiment_service.record_experiment_outcome(
        db_session,
        experiment_id=plan2.id,
        group_a_tested=10,
        group_a_defects=1,
        group_b_tested=10,
        group_b_defects=1,
        outcome_notes="No difference observed.",
    )
    assert "Inconclusive" in res_inc["conclusion"]

    # Blast radius across machine, batch, shift, and invalid source_type
    for stype, sid in [("machine", "mch_cnc_b"), ("production_batch", "bth_118"), ("shift", "Night")]:
        br = trace_blast_radius(db_session, "fac_precision_forge", stype, sid)
        assert br["summary"]["affected_batches_count"] >= 1

    with pytest.raises(ValueError):
        trace_blast_radius(db_session, "fac_precision_forge", "unknown_type", "x")

    # Simulator branches
    s_outage = run_what_if_scenario(
        db_session,
        factory_id="fac_precision_forge",
        action_type="machine_outage",
        target_id="mch_cnc_b",
        start_date="2026-11-20",
        end_date="2026-12-05",
    )
    assert s_outage["metrics"]["affected_batches_count"] >= 1

    s_hold = run_what_if_scenario(
        db_session,
        factory_id="fac_precision_forge",
        action_type="hold_dispatch",
        target_id="sup_metrocast",
    )
    assert s_hold["metrics"]["affected_batches_count"] >= 1
