"""Automated test suite for QUALITYGRAPH AI backend services and FastAPI route handlers."""

from __future__ import annotations

import io
import os
import sys
from pathlib import Path

import pytest
from fastapi import HTTPException, UploadFile
from starlette.datastructures import Headers

# Ensure backend package is importable and use an isolated test DB
BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))
os.environ["DATABASE_URL"] = f"sqlite:///{(BACKEND_DIR / 'data' / 'test_qualitygraph.db').as_posix()}"

from app.api import routes  # noqa: E402
from app.db.database import Base, SessionLocal, engine  # noqa: E402
from app.db.models import InspectionRecord, ProductionBatch  # noqa: E402
from app.models.schemas import (  # noqa: E402
    BatchStatusUpdateRequest,
    DefectFingerprintGenerateRequest,
    ExperimentGenerateRequest,
    ExperimentOutcomeRequest,
    ImportCommitRequest,
    ScenarioRunRequest,
)
from app.services.demo_data import reset_and_seed_demo_data  # noqa: E402
from app.services.vision_service import generate_synthetic_metal_image  # noqa: E402


@pytest.fixture(scope="module")
def db_session():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        reset_and_seed_demo_data(db)
        yield db
    finally:
        db.close()


def test_health_and_demo_factories(db_session):
    health = routes.health_check()
    assert health["status"] == "ok"
    assert "SurfaceRF" in health["vision_model"]

    factories = routes.list_factories(db=db_session)
    assert len(factories) >= 2
    assert any(f["id"] == "fac_precision_forge" for f in factories)


def test_executive_dashboard_metrics_from_dataset(db_session):
    data = routes.dashboard_overview(factory_id="fac_precision_forge", db=db_session)
    assert data["is_demo_data"] is True
    assert data["kpis"]["total_inspected"] >= 160
    assert data["kpis"]["defective_products"] > 0
    assert len(data["defect_trend"]) > 5
    assert len(data["defects_by_machine"]) == 4
    assert len(data["defects_by_supplier"]) == 4


def test_vision_defect_detection_and_validation(db_session):
    bad_upload = UploadFile(
        file=io.BytesIO(b"not-an-image"),
        filename="bad.txt",
        headers=Headers({"content-type": "text/plain"}),
    )
    with pytest.raises(HTTPException) as exc_info:
        routes.analyze_product_image(
            factory_id="fac_precision_forge",
            product_code="TST-BAD-1",
            product_category="Valve Housing",
            inspection_type="Automated Optical + CV Inspection",
            batch_id=None,
            sample_filename=None,
            file=bad_upload,
            db=db_session,
        )
    assert exc_info.value.status_code == 400

    img = generate_synthetic_metal_image("cracks", seed=991)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    good_upload = UploadFile(
        file=buf,
        filename="crack_test.png",
        headers=Headers({"content-type": "image/png"}),
    )
    res = routes.analyze_product_image(
        factory_id="fac_precision_forge",
        product_code="TST-CRK-01",
        product_category="Valve Housing",
        inspection_type="Automated Optical + CV Inspection",
        batch_id="bth_118",
        sample_filename=None,
        file=good_upload,
        db=db_session,
    )

    assert res["prediction_source"] in {"neu_det_onnx_detector", "trained_cv_model"}
    assert res["confidence"] is not None
    if res["prediction_source"] == "trained_cv_model":
        assert sum(res["class_probabilities"].values()) == pytest.approx(1.0, abs=0.02)
    else:
        assert res["model_provenance"] == "neu_det_real_onnx"
    assert res["overlay_image_url"].startswith("/api/media/uploads/")
    assert res["linked_batch_context"]["batch_total_inspections"] >= 1
    assert res["linked_batch_context"]["latest_maintenance_note"] is not None


def test_csv_ingestion_mapping_validation_and_commit(db_session):
    csv_payload = (
        "part_id,batch_id,category,qc_result,defect_type\n"
        "IMP-PART-01,BTH-2026-121,Valve Housing,defective,cracks\n"
        "IMP-PART-02,UNKNOWN-BATCH,Valve Housing,pass,normal\n"
    ).encode("utf-8")

    upload = UploadFile(
        file=io.BytesIO(csv_payload),
        filename="insp.csv",
        headers=Headers({"content-type": "text/csv"}),
    )
    p = routes.import_preview(
        factory_id="fac_precision_forge",
        dataset_type="inspections",
        custom_mapping_json=None,
        file=upload,
        db=db_session,
    )

    assert p["suggested_mapping"]["product_code"] == "part_id"
    assert p["suggested_mapping"]["batch_code"] == "batch_id"
    assert p["valid_rows"] == 1
    assert p["error_rows"] == 1

    commit = routes.import_commit(
        ImportCommitRequest(
            factory_id="fac_precision_forge",
            dataset_type="inspections",
            column_mapping=p["suggested_mapping"],
            rows=p["all_rows"],
        ),
        db=db_session,
    )
    assert commit["inserted"] == 1
    assert commit["skipped"] == 1


def test_root_cause_graph_impact_experiment_and_exports(db_session):
    rca = routes.get_root_cause(factory_id="fac_precision_forge", defect_category="all", db=db_session)
    factors = rca["ranked_factors"]
    assert len(factors) > 5
    top_ids = [f["factor_id"] for f in factors[:5]]
    assert any("lot_al_09b" in fid or "mch_cnc_b" in fid for fid in top_ids)

    graph = routes.get_production_graph(factory_id="fac_precision_forge", db=db_session)
    assert graph["node_count"] > 10
    assert graph["edge_count"] > 15

    impact = routes.get_affected_batches(factory_id="fac_precision_forge", lot_id="lot_al_09b", db=db_session)
    assert len(impact["affected_batches"]) >= 3

    upd = routes.update_batch_status(
        "bth_116",
        BatchStatusUpdateRequest(factory_id="fac_precision_forge", investigation_status="under_investigation"),
        db=db_session,
    )
    assert upd["investigation_status"] == "under_investigation"

    exp = routes.create_experiment_plan(
        ExperimentGenerateRequest(factory_id="fac_precision_forge", investigation_id="inv_f1_01"),
        db=db_session,
    )
    assert exp["is_verified_evidence"] is False

    out = routes.submit_experiment_outcome(
        exp["id"],
        ExperimentOutcomeRequest(
            factory_id="fac_precision_forge",
            group_a_tested=15,
            group_a_defects=5,
            group_b_tested=15,
            group_b_defects=0,
            outcome_notes="LOT-AL7075-09B exhibited cracks even on healthy control machine MCH-CNC-01.",
        ),
        db=db_session,
    )
    assert out["is_verified_evidence"] is True
    assert "Hypothesis A" in out["conclusion"]

    csv_exp = routes.download_report_csv(factory_id="fac_precision_forge", db=db_session)
    assert b"QUALITYGRAPH AI" in csv_exp.body

    pdf_exp = routes.download_report_pdf(factory_id="fac_precision_forge", db=db_session)
    assert pdf_exp.body.startswith(b"%PDF")


def test_defect_dna_similarity_and_cross_factory_isolation(db_session):
    dna_list = routes.get_factory_defect_dna(factory_id="fac_precision_forge", db=db_session)
    assert len(dna_list) >= 10
    first = dna_list[0]
    assert first["embedding_dim"] == 20
    assert first["defect_area_pct"] >= 0

    sim = routes.get_similar_defects(
        inspection_id=first["inspection_id"],
        factory_id="fac_precision_forge",
        top_k=6,
        db=db_session,
    )
    assert sim["target"]["inspection_id"] == first["inspection_id"]
    assert len(sim["similar_defects"]) >= 3
    assert "Visual similarity" in sim["epistemic_notice"]
    assert all(m["fingerprint"]["factory_id"] == "fac_precision_forge" for m in sim["similar_defects"])

    # Cross-factory isolation: Plant A inspection must 404 when queried under Plant B
    with pytest.raises(HTTPException) as exc:
        routes.get_similar_defects(
            inspection_id=first["inspection_id"],
            factory_id="fac_apex_castings",
            top_k=5,
            db=db_session,
        )
    assert exc.value.status_code == 404

    gen = routes.generate_defect_dna(
        DefectFingerprintGenerateRequest(factory_id="fac_apex_castings"),
        db=db_session,
    )
    assert gen["fingerprints_count"] >= 1


def test_blast_radius_uncertainty_and_inventory_consistency(db_session):
    # Multi-hop from Supplier -> Material Lots -> Batches -> Inventory
    br_sup = routes.get_blast_radius(
        factory_id="fac_precision_forge",
        source_type="supplier",
        source_id="sup_metrocast",
        db=db_session,
    )
    assert br_sup["summary"]["affected_batches_count"] >= 4
    assert len(br_sup["graph"]["nodes"]) >= 6
    assert len(br_sup["graph"]["edges"]) >= 6

    for b in br_sup["affected_batches"]:
        assert (
            b["inspected_and_cleared_quantity"]
            + b["confirmed_defective_product_count"]
            + b["uninspected_quantity"]
        ) >= b["linked_products_count"]
        assert b["explicit_status"] in {
            "Confirmed Defect",
            "Potentially Exposed",
            "Awaiting Inspection",
            "Under Investigation",
            "Cleared",
            "Dispatched — Review Required",
        }

    # Missing/incomplete production lineage test: add a 0-inspection batch and an orphan inspection
    db_session.add(
        ProductionBatch(
            id="bth_zero_insp",
            factory_id="fac_precision_forge",
            batch_code="BTH-ZERO-01",
            product_category="Valve Housing",
            product_name="VH-72 CNC Housing",
            material_lot_id="lot_al_09b",
            machine_id="mch_cnc_b",
            shift="Night",
            production_date="2026-12-02",
            quantity_produced=50,
            unit_cost_usd=0.0,
            dispatch_status="in_qc",
            investigation_status="needs_inspection",
        )
    )
    db_session.add(
        InspectionRecord(
            id="insp_orphan_test",
            factory_id="fac_precision_forge",
            product_code="ORPHAN-999",
            # Valid FK in another factory triggers Blast Radius missing-batch uncertainty under PRAGMA foreign_keys=ON
            batch_id="bth_f2_01",
            product_category="Valve Housing",
            inspection_type="Visual Check",
            inspection_date="2026-12-02",
            is_defective=False,
            defect_category="normal",
        )
    )
    db_session.commit()

    br_lot = routes.get_blast_radius(
        factory_id="fac_precision_forge",
        source_type="material_lot",
        source_id="lot_al_09b",
        db=db_session,
    )
    assert br_lot["uncertainty_report"]["has_uncertainty"] is True
    assert br_lot["uncertainty_report"]["batches_with_zero_inspections"] >= 1
    assert any("missing production batches" in msg for msg in br_lot["uncertainty_report"]["missing_links"])


def test_what_if_scenarios_cost_honesty_and_exports(db_session):
    # Action A: Quarantine material lot (note bth_zero_insp has unit_cost_usd=0.0 -> estimated_cost_usd must be None when no inspection cost passed!)
    scen_a = routes.execute_what_if_scenario(
        ScenarioRunRequest(
            factory_id="fac_precision_forge",
            action_type="quarantine_lot",
            target_id="lot_al_09b",
            minutes_per_unit_inspection=3.0,
        ),
        db=db_session,
    )
    assert scen_a["metrics"]["affected_batches_count"] >= 4
    assert scen_a["metrics"]["units_requiring_inspection"] > 0
    assert scen_a["metrics"]["estimated_cost_usd"] is None
    assert scen_a["metrics"]["cost_data_complete"] is False

    # Action B: Machine outage with date filter & valid inspection cost
    scen_b = routes.execute_what_if_scenario(
        ScenarioRunRequest(
            factory_id="fac_precision_forge",
            action_type="machine_outage",
            target_id="mch_cnc_b",
            start_date="2026-11-27",
            end_date="2026-12-01",
            coverage_pct=100.0,
            minutes_per_unit_inspection=2.0,
            inspection_cost_per_unit_usd=1.5,
        ),
        db=db_session,
    )
    assert scen_b["metrics"]["affected_batches_count"] >= 1
    assert scen_b["metrics"]["estimated_cost_usd"] is not None

    # Action C & D + cross-factory isolation on target lookup
    scen_c = routes.execute_what_if_scenario(
        ScenarioRunRequest(
            factory_id="fac_precision_forge",
            action_type="increase_inspection",
            target_id="bth_116",
            coverage_pct=50.0,
        ),
        db=db_session,
    )
    assert scen_c["metrics"]["units_requiring_inspection"] > 0

    scen_d = routes.execute_what_if_scenario(
        ScenarioRunRequest(
            factory_id="fac_precision_forge",
            action_type="hold_dispatch",
            target_id="sup_metrocast",
        ),
        db=db_session,
    )
    assert scen_d["metrics"]["affected_batches_count"] >= 1

    with pytest.raises(HTTPException) as exc:
        routes.execute_what_if_scenario(
            ScenarioRunRequest(
                factory_id="fac_apex_castings",
                action_type="quarantine_lot",
                target_id="lot_al_09b",
            ),
            db=db_session,
        )
    assert exc.value.status_code == 400

    scens = routes.get_scenarios(factory_id="fac_precision_forge", db=db_session)
    assert len(scens) >= 4
    csv_s = routes.download_scenarios_csv(factory_id="fac_precision_forge", db=db_session)
    assert b"WHAT-IF SCENARIO COMPARISON" in csv_s.body
    pdf_s = routes.download_scenarios_pdf(factory_id="fac_precision_forge", db=db_session)
    assert pdf_s.body.startswith(b"%PDF")


def test_neu_det_dataset_pipeline_dedup_and_map50_evaluator(tmp_path: Path):
    from PIL import Image
    from app.ml.neu_det_dataset import NEU_DET_CLASSES, inspect_neu_det_directory, prepare_yolo_splits
    from app.ml.neu_det_evaluator import compute_iou, evaluate_detections
    from app.ml.neu_det_trainer import check_training_readiness

    # 1. Missing directory reports honest blocker
    missing_audit = inspect_neu_det_directory(tmp_path / "does_not_exist")
    assert missing_audit["available"] is False
    readiness = check_training_readiness(tmp_path / "does_not_exist")
    assert readiness["ready_to_train"] is False
    assert len(readiness["blockers"]) >= 1

    # 2. Build tiny valid Pascal VOC fixture in tmp_path (including 1 corrupted image + 1 exact duplicate)
    imgs_dir = tmp_path / "IMAGES"
    ann_dir = tmp_path / "ANNOTATIONS"
    imgs_dir.mkdir()
    ann_dir.mkdir()

    for idx, cls_name in enumerate(["scratches", "pitted_surface", "patches", "crazing"]):
        for copy_i in range(3):
            stem = f"{cls_name}_{copy_i}"
            im = Image.new("RGB", (200, 200), color=(140 + idx * 10, 140 + copy_i * 15, 150))
            im.save(imgs_dir / f"{stem}.jpg")
            xml = (
                f"<annotation><filename>{stem}.jpg</filename>"
                f"<size><width>200</width><height>200</height><depth>3</depth></size>"
                f"<object><name>{cls_name}</name><bndbox><xmin>20</xmin><ymin>30</ymin><xmax>110</xmax><ymax>130</ymax></bndbox></object>"
                f"</annotation>"
            )
            (ann_dir / f"{stem}.xml").write_text(xml, encoding="utf-8")

    # Corrupted image file
    (imgs_dir / "corrupt_0.jpg").write_bytes(b"not-a-valid-jpeg")
    (ann_dir / "corrupt_0.xml").write_text(
        "<annotation><object><name>scratches</name><bndbox><xmin>10</xmin><ymin>10</ymin><xmax>50</xmax><ymax>50</ymax></bndbox></object></annotation>",
        encoding="utf-8",
    )

    audit = inspect_neu_det_directory(tmp_path)
    assert audit["available"] is True
    assert audit["corrupted_count"] == 1
    assert audit["valid_samples"] == 12
    assert audit["near_duplicate_groups"] >= 1

    splits = prepare_yolo_splits(tmp_path, tmp_path / "yolo_out", seed=42)
    assert splits["leakage_verified"] is True
    assert (tmp_path / "yolo_out" / "data.yaml").exists()

    # Low-data stratified subset mode caps per-class count while keeping leakage isolation
    low_splits = prepare_yolo_splits(tmp_path, tmp_path / "yolo_low_out", seed=42, max_per_class=2)
    assert low_splits["leakage_verified"] is True
    assert low_splits["subset_mode"] == "low_data_subset"
    assert sum(low_splits["splits"].values()) <= 12

    quick_audit = inspect_neu_det_directory(tmp_path, quick=True)
    assert quick_audit["available"] is True
    assert quick_audit["quick_check"] is True

    # 3. Evaluator IoU, Precision, Recall, mAP@0.5, Confusion Matrix
    assert compute_iou([0, 0, 10, 10], [0, 0, 10, 10]) == pytest.approx(1.0)
    assert compute_iou([0, 0, 10, 10], [20, 20, 30, 30]) == pytest.approx(0.0)

    gt = [
        {"image_id": "img1", "boxes": [{"class_id": NEU_DET_CLASSES.index("scratches"), "bbox_xyxy": [20, 30, 110, 130]}]},
        {"image_id": "img2", "boxes": [{"class_id": NEU_DET_CLASSES.index("pitted_surface"), "bbox_xyxy": [10, 10, 60, 60]}]},
    ]
    pred = [
        {"image_id": "img1", "boxes": [{"class_id": NEU_DET_CLASSES.index("scratches"), "confidence": 0.9, "bbox_xyxy": [22, 30, 110, 128]}]},
        {"image_id": "img2", "boxes": [{"class_id": NEU_DET_CLASSES.index("patches"), "confidence": 0.7, "bbox_xyxy": [12, 12, 58, 58]}]},
    ]
    ev = evaluate_detections(gt, pred, classes=NEU_DET_CLASSES, iou_threshold=0.5)
    assert ev["overall_precision"] == pytest.approx(0.5)
    assert ev["overall_recall"] == pytest.approx(0.5)
    assert ev["map_50"] == pytest.approx(0.5)
    assert len(ev["confusion_matrix"]) == len(NEU_DET_CLASSES) + 1


def test_defect_dna_determinism_and_category_guard(db_session):
    from app.services.defect_dna_service import find_similar_defects, generate_or_get_fingerprint

    # Re-seed clean state so orphan test data from previous test doesn't interfere
    reset_and_seed_demo_data(db_session)
    dna_list = routes.get_factory_defect_dna(factory_id="fac_precision_forge", db=db_session)

    # Pick a cracks inspection and verify cross-category matches are never treated as identical
    crack_item = next(d for d in dna_list if d["defect_category"] == "cracks")
    sim = find_similar_defects(db_session, "fac_precision_forge", crack_item["inspection_id"], top_k=20)
    assert sim["has_image_descriptors"] is True
    assert sim["descriptor_type"] == "handcrafted_20d_morphological"
    assert sim["has_learned_embedding"] is False

    # Check deterministic re-extraction on same inspection returns same vector/values
    insp_obj = db_session.query(InspectionRecord).filter(InspectionRecord.id == crack_item["inspection_id"]).first()
    fp_again = generate_or_get_fingerprint(db_session, insp_obj)
    assert fp_again.id == crack_item["id"]

    for m in sim["similar_defects"]:
        if not m["same_defect_category"]:
            assert m["similarity_pct"] < 80.0
            assert m["cross_category_warning"] is not None

    # Image-less inspection edge case
    db_session.add(
        InspectionRecord(
            id="insp_no_image_test",
            factory_id="fac_precision_forge",
            product_code="NOIMG-001",
            batch_id="bth_118",
            product_category="Valve Housing",
            inspection_type="Manual Register",
            inspection_date="2026-12-03",
            is_defective=True,
            defect_category="cracks",
            image_path=None,
        )
    )
    db_session.commit()
    no_img_sim = find_similar_defects(db_session, "fac_precision_forge", "insp_no_image_test")
    assert no_img_sim["has_image_descriptors"] is False
    assert no_img_sim["similar_defects"] == []


def test_root_cause_statistics_simulator_reproducibility_and_hardening(db_session):
    from scipy.stats import fisher_exact

    # 1. Model status endpoint + fail-loudly guard when real model errors
    mstatus = routes.vision_model_status()
    assert mstatus["active_provenance"] in {"synthetic_demo_fallback", "neu_det_real_onnx"}
    assert "neu_det_detector" in mstatus

    from app.services.vision_service import vision_service
    orig_err = vision_service.neu_det_load_error
    try:
        vision_service.neu_det_load_error = "simulated_corrupt_onnx"
        with pytest.raises(RuntimeError, match="refusing to silently fall back"):
            vision_service.analyze_image(generate_synthetic_metal_image("scratches", seed=1))
    finally:
        vision_service.neu_det_load_error = orig_err

    # 2. Exact Fisher verification on top RCA factor
    rca = routes.get_root_cause(factory_id="fac_precision_forge", defect_category="all", db=db_session)
    assert "low_sample_factors" in rca
    top = rca["ranked_factors"][0]
    a = top["defective_count"]
    b = top["sample_size"] - a
    c = rca["total_defects"] - a
    d = (rca["total_inspections_analyzed"] - top["sample_size"]) - c
    _, expected_p = fisher_exact([[a, b], [c, d]], alternative="greater")
    assert top["p_value"] == pytest.approx(round(float(expected_p), 6), abs=1e-5)
    assert top["confidence_interval_pct"][0] <= top["defect_rate_pct"] <= top["confidence_interval_pct"][1]
    assert "NOT prove causation" in rca["causation_notice"]

    # 3. Blast radius across all 5 source types
    for stype, sid in [
        ("supplier", "sup_metrocast"),
        ("material_lot", "lot_al_09b"),
        ("production_batch", "bth_118"),
        ("machine", "mch_cnc_b"),
        ("shift", "Night"),
    ]:
        br = routes.get_blast_radius(factory_id="fac_precision_forge", source_type=stype, source_id=sid, db=db_session)
        assert br["summary"]["affected_batches_count"] >= 1

    # 4. Simulator reproducibility & inverted date guard
    s1 = routes.execute_what_if_scenario(
        ScenarioRunRequest(
            factory_id="fac_precision_forge",
            action_type="quarantine_lot",
            target_id="lot_al_09b",
            minutes_per_unit_inspection=2.5,
            inspection_cost_per_unit_usd=1.5,
        ),
        db=db_session,
    )
    s2 = routes.execute_what_if_scenario(
        ScenarioRunRequest(
            factory_id="fac_precision_forge",
            action_type="quarantine_lot",
            target_id="lot_al_09b",
            minutes_per_unit_inspection=2.5,
            inspection_cost_per_unit_usd=1.5,
        ),
        db=db_session,
    )
    assert s1["metrics"] == s2["metrics"]

    with pytest.raises(HTTPException) as exc:
        routes.execute_what_if_scenario(
            ScenarioRunRequest(
                factory_id="fac_precision_forge",
                action_type="machine_outage",
                target_id="mch_cnc_b",
                start_date="2026-12-05",
                end_date="2026-11-01",
            ),
            db=db_session,
        )
    assert exc.value.status_code == 400

    # 5. Hardening: oversized image (>10MB) & malformed custom_mapping_json
    huge_upload = UploadFile(
        file=io.BytesIO(b"\x89PNG\r\n\x1a\n" + b"0" * (10 * 1024 * 1024 + 50)),
        filename="huge.png",
        headers=Headers({"content-type": "image/png"}),
    )
    with pytest.raises(HTTPException) as exc_huge:
        routes.analyze_product_image(
            factory_id="fac_precision_forge",
            product_code="BIG-1",
            product_category="Valve Housing",
            inspection_type="Optical",
            batch_id=None,
            sample_filename=None,
            file=huge_upload,
            db=db_session,
        )
    assert exc_huge.value.status_code == 400

    bad_map_upload = UploadFile(
        file=io.BytesIO(b"part_id,batch_id,qc_result\nP1,BTH-2026-121,pass\n"),
        filename="ok.csv",
        headers=Headers({"content-type": "text/csv"}),
    )
    with pytest.raises(HTTPException) as exc_map:
        routes.import_preview(
            factory_id="fac_precision_forge",
            dataset_type="inspections",
            custom_mapping_json="{bad-json",
            file=bad_map_upload,
            db=db_session,
        )
    assert exc_map.value.status_code == 400

    # 6. Paginated /api/inspections batch-code search & CRUD FK guard
    insp_res = routes.list_inspections(
        factory_id="fac_precision_forge",
        search="BTH-2026-118",
        defect_category="all",
        status="all",
        page=1,
        page_size=8,
        db=db_session,
    )
    assert insp_res["total"] >= 1
    assert all(item["batch_code"] == "BTH-2026-118" for item in insp_res["items"])

    with pytest.raises(HTTPException) as exc_fk:
        from app.models.schemas import CorrectiveActionCreateRequest
        routes.create_action(
            CorrectiveActionCreateRequest(
                investigation_id="nonexistent_inv_id",
                factory_id="fac_precision_forge",
                title="Test FK Guard",
                owner="QA Lead",
                due_date="2026-12-10",
                action_type="Containment & Inspection",
                notes="Should reject unknown investigation_id.",
            ),
            db=db_session,
        )
    assert exc_fk.value.status_code == 404


def test_neu_det_onnx_real_inference_and_rf_separation(db_session):
    from app.ml.neu_det_dataset import NEU_DET_CLASSES
    from app.services.vision_service import DEFECT_CLASSES, vision_service

    mstatus = routes.vision_model_status()
    assert mstatus["active_provenance"] == "neu_det_real_onnx"
    assert mstatus["neu_det_detector"]["ready"] is True
    assert mstatus["neu_det_detector"]["contains_normal_class"] is False
    assert mstatus["synthetic_fallback_model"]["model_version"] == "SurfaceRF-v1.0-synthetic"
    assert vision_service.model is not None

    # 1. Verify NEU-DET ONNX detector on real NEU-DET steel validation sample
    sample_path = Path(routes.settings.DEMO_IMG_DIR) / "neu_det_val_scratches.jpg"
    assert sample_path.exists()
    with sample_path.open("rb") as f:
        upload = UploadFile(
            file=io.BytesIO(f.read()),
            filename="neu_det_val_scratches.jpg",
            headers=Headers({"content-type": "image/jpeg"}),
        )
    onnx_res = routes.analyze_product_image(
        factory_id="fac_precision_forge",
        product_code="TST-NEU-ONNX-1",
        product_category="Hydraulic Flange",
        inspection_type="Automated Optical + CV Inspection",
        batch_id="bth_118",
        sample_filename=None,
        file=upload,
        db=db_session,
        detector="neu_det_onnx",
    )
    assert onnx_res["prediction_source"] == "neu_det_onnx_detector"
    assert onnx_res["model_provenance"] == "neu_det_real_onnx"
    assert onnx_res["contains_normal_class"] is False
    assert set(onnx_res["class_probabilities"].keys()) == set(NEU_DET_CLASSES)
    assert "normal" not in onnx_res["class_probabilities"]
    assert len(onnx_res["highlighted_regions"]) >= 1
    assert onnx_res["dataset_label"] in set(NEU_DET_CLASSES)
    assert onnx_res["confidence"] >= 0.25

    # 2. Verify preserved SurfaceRF-v1.0-synthetic RandomForest classes stay cleanly separate
    rf_res = routes.analyze_product_image(
        factory_id="fac_precision_forge",
        product_code="TST-RF-FALLBACK-1",
        product_category="Hydraulic Flange",
        inspection_type="Automated Optical + CV Inspection",
        batch_id="bth_118",
        sample_filename="sample_normal_flange.png",
        file=None,
        db=db_session,
        detector="synthetic_rf",
    )
    assert rf_res["prediction_source"] == "trained_cv_model"
    assert rf_res["model_provenance"] == "synthetic_demo_fallback"
    assert set(rf_res["class_probabilities"].keys()) == set(DEFECT_CLASSES)


def test_bulk_zip_upload_validation_and_safety():
    import zipfile

    # 1. Valid ZIP with JPG + PNG, optional class folder, unsupported .txt, and corrupted .jpg
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        img_bytes = (Path(routes.settings.DEMO_IMG_DIR) / "neu_det_val_scratches.jpg").read_bytes()
        zf.writestr("scratches/sample_1.jpg", img_bytes)
        png_buf = io.BytesIO()
        generate_synthetic_metal_image("patches", seed=7).save(png_buf, format="PNG")
        zf.writestr("unlabeled/plate_2.png", png_buf.getvalue())
        zf.writestr("notes.txt", b"ignored text file")
        zf.writestr("broken.jpg", b"not-a-valid-jpeg")
    buf.seek(0)

    res = routes.validate_bulk_zip_upload(
        file=UploadFile(file=buf, filename="batch.zip", headers=Headers({"content-type": "application/zip"}))
    )
    assert res["valid_image_count"] == 2
    assert res["skipped_count"] == 2
    assert res["images"][0]["ground_truth"] == "scratches"
    assert res["images"][1]["ground_truth"] is None

    # 2. Path traversal attempt rejected
    bad_trav = io.BytesIO()
    with zipfile.ZipFile(bad_trav, "w") as zf:
        zf.writestr("../evil.png", b"123")
    bad_trav.seek(0)
    with pytest.raises(HTTPException) as exc_trav:
        routes.validate_bulk_zip_upload(
            file=UploadFile(file=bad_trav, filename="trav.zip", headers=Headers({"content-type": "application/zip"}))
        )
    assert exc_trav.value.status_code == 400
    assert "Unsafe ZIP entry" in exc_trav.value.detail

    # 3. Invalid ZIP & empty ZIP rejected
    with pytest.raises(HTTPException) as exc_bad:
        routes.validate_bulk_zip_upload(
            file=UploadFile(file=io.BytesIO(b"not-a-zip"), filename="bad.zip", headers=Headers({"content-type": "application/zip"}))
        )
    assert exc_bad.value.status_code == 400

    empty_buf = io.BytesIO()
    with zipfile.ZipFile(empty_buf, "w"):
        pass
    empty_buf.seek(0)
    with pytest.raises(HTTPException) as exc_empty:
        routes.validate_bulk_zip_upload(
            file=UploadFile(file=empty_buf, filename="empty.zip", headers=Headers({"content-type": "application/zip"}))
        )
    assert exc_empty.value.status_code == 400


def test_bulk_onnx_inference_and_no_detection():
    import zipfile

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        sc_bytes = (Path(routes.settings.DEMO_IMG_DIR) / "neu_det_val_scratches.jpg").read_bytes()
        pa_bytes = (Path(routes.settings.DEMO_IMG_DIR) / "neu_det_val_patches.jpg").read_bytes()
        zf.writestr("scratches/scratches_241.jpg", sc_bytes)
        zf.writestr("unlabeled/patches_241.jpg", pa_bytes)
        clean_buf = io.BytesIO()
        generate_synthetic_metal_image("normal", seed=123).save(clean_buf, format="PNG")
        zf.writestr("plate_clean.png", clean_buf.getvalue())
    buf.seek(0)

    res = routes.analyze_bulk_zip_images(
        file=UploadFile(file=buf, filename="bulk_test.zip", headers=Headers({"content-type": "application/zip"}))
    )
    assert res["processed_count"] == 3
    assert res["contains_normal_class"] is False
    assert res["summary"]["total_images"] == 3
    assert res["summary"]["ground_truth_available_count"] == 1
    assert res["summary"]["no_detection_count"] >= 1

    r0, r1, r2 = res["results"]
    assert r0["predicted_class"] == "scratches"
    assert r0["ground_truth"] == "scratches"
    assert r0["evaluation_status"] == "match"
    assert r0["detection_count"] >= 1
    assert r1["ground_truth"] is None
    assert r1["evaluation_status"] is None
    assert r2["predicted_class"] == "no_defect_detected"
    assert r2["detection_count"] == 0
    assert r2["bounding_boxes"] == []


def test_bulk_csv_report_generation():
    import csv

    sample_results = [
        {
            "filename": "scratches_241.jpg",
            "ground_truth": "scratches",
            "predicted_class": "scratches",
            "confidence": 0.8363,
            "detection_count": 1,
            "bounding_boxes": [{"label": "scratches", "confidence": 0.8363, "x": 0, "y": 107, "width": 162, "height": 26}],
            "evaluation_status": "match",
        },
        {
            "filename": "plate_unlabeled.png",
            "ground_truth": None,
            "predicted_class": "no_defect_detected",
            "confidence": 0.0,
            "detection_count": 0,
            "bounding_boxes": [],
            "evaluation_status": None,
        },
    ]
    from app.services.bulk_vision_service import build_bulk_results_csv

    csv_str = build_bulk_results_csv(sample_results)
    rows = list(csv.reader(io.StringIO(csv_str)))
    assert rows[0] == [
        "image_filename",
        "ground_truth_class",
        "predicted_class",
        "confidence",
        "detection_count",
        "bounding_box_coordinates",
        "evaluation_status",
    ]
    assert rows[1][0] == "scratches_241.jpg"
    assert rows[1][1] == "scratches"
    assert rows[1][6] == "match"
    assert rows[2][0] == "plate_unlabeled.png"
    assert rows[2][1] == ""
    assert rows[2][6] == ""




