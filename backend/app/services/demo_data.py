"""Synthetic demonstration factory dataset generator with realistic explainable defect patterns."""

from __future__ import annotations

import json
import random
from datetime import datetime, timedelta
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models import (
    CorrectiveAction,
    DefectFingerprint,
    ExperimentPlan,
    Factory,
    InspectionRecord,
    Investigation,
    InvestigationScenario,
    Machine,
    MaintenanceRecord,
    MaterialLot,
    ProductionBatch,
    ScenarioResult,
    Supplier,
)
from app.services.defect_dna_service import ensure_factory_fingerprints
from app.services.vision_service import generate_synthetic_metal_image, vision_service


def _ensure_demo_images() -> dict[str, tuple[str, str, list[dict]]]:
    """Generate and run CV on flagship sample surface images so demo records have real visual artifacts."""
    samples = {
        "cracks": ("sample_crack_flange.png", 101),
        "pitting": ("sample_pitting_housing.png", 202),
        "scratches": ("sample_scratch_bracket.png", 303),
        "dents": ("sample_dent_cover.png", 404),
        "surface_defect": ("sample_surface_plate.png", 505),
        "normal": ("sample_normal_flange.png", 606),
    }
    results: dict[str, tuple[str, str, list[dict]]] = {}
    for cat, (fname, seed) in samples.items():
        orig_path = settings.DEMO_IMG_DIR / fname
        over_path = settings.DEMO_IMG_DIR / f"overlay_{fname}"
        if not orig_path.exists() or not over_path.exists():
            img = generate_synthetic_metal_image(cat, seed=seed)
            img.save(orig_path, format="PNG")
            _, _, abs_res = __import__(
                "app.services.vision_service", fromlist=["extract_surface_features"]
            ).extract_surface_features(img)
            boxes, overlay = vision_service._localize_defects(img, abs_res, cat)
            overlay.save(over_path, format="PNG")
        else:
            img = __import__("PIL.Image", fromlist=["Image"]).open(orig_path).convert("RGB")
            _, _, abs_res = __import__(
                "app.services.vision_service", fromlist=["extract_surface_features"]
            ).extract_surface_features(img)
            boxes, _ = vision_service._localize_defects(img, abs_res, cat)
        results[cat] = (
            f"/api/media/demo/{fname}",
            f"/api/media/demo/overlay_{fname}",
            boxes,
        )
    return results


def reset_and_seed_demo_data(db: Session) -> dict[str, str]:
    """Clear existing database state and seed two realistic synthetic demo factories."""
    for model in (
        ScenarioResult,
        InvestigationScenario,
        DefectFingerprint,
        CorrectiveAction,
        ExperimentPlan,
        Investigation,
        InspectionRecord,
        ProductionBatch,
        MaintenanceRecord,
        Machine,
        MaterialLot,
        Supplier,
        Factory,
    ):
        db.query(model).delete()
    db.commit()

    media_map = _ensure_demo_images()
    rng = random.Random(202612)
    base_date = datetime(2026, 11, 20)

    # ------------------------------------------------------------------
    # Factory 1: PrecisionForge Components — Plant A (Primary Demo Story)
    # ------------------------------------------------------------------
    f1 = Factory(
        id="fac_precision_forge",
        name="PrecisionForge MSME — Plant A",
        industry="CNC Machined & Stamped Metal Components",
        location="Pune Industrial Corridor, IN",
        is_demo=True,
    )
    db.add(f1)
    db.flush()

    suppliers_f1 = [
        Supplier(
            id="sup_bharat",
            factory_id=f1.id,
            supplier_code="SUP-MET-01",
            name="Bharat Alloys Ltd",
            material_specialty="Aluminum 7075 Bar Stock",
            region="Maharashtra",
            quality_tier="Tier-1",
        ),
        Supplier(
            id="sup_kalyani",
            factory_id=f1.id,
            supplier_code="SUP-MET-02",
            name="Kalyani Precision Steel",
            material_specialty="SS-304 Cold-Rolled Sheet",
            region="Gujarat",
            quality_tier="Tier-1",
        ),
        Supplier(
            id="sup_metrocast",
            factory_id=f1.id,
            supplier_code="SUP-MET-03",
            name="MetroCast Foundry & Metals",
            material_specialty="Al-7075 Forged Blanks",
            region="Tamil Nadu",
            quality_tier="Tier-2",
        ),
        Supplier(
            id="sup_indotool",
            factory_id=f1.id,
            supplier_code="SUP-MET-04",
            name="IndoTool Steels",
            material_specialty="EN24 Alloy Shafts",
            region="Karnataka",
            quality_tier="Tier-1",
        ),
    ]
    db.add_all(suppliers_f1)
    db.flush()

    lots_f1 = [
        MaterialLot(
            id="lot_al_09a",
            factory_id=f1.id,
            lot_code="LOT-AL7075-09A",
            supplier_id="sup_bharat",
            material_type="Aluminum Billet",
            grade="Al-7075-T6",
            received_date="2026-11-12",
            quantity_kg=1450.0,
            certificate_status="Verified",
        ),
        MaterialLot(
            id="lot_al_09b",
            factory_id=f1.id,
            lot_code="LOT-AL7075-09B",
            supplier_id="sup_metrocast",
            material_type="Forged Aluminum Blank",
            grade="Al-7075-T6",
            received_date="2026-11-18",
            quantity_kg=1200.0,
            certificate_status="Pending Re-assay",
        ),
        MaterialLot(
            id="lot_ss_12c",
            factory_id=f1.id,
            lot_code="LOT-SS304-12C",
            supplier_id="sup_kalyani",
            material_type="Stainless Sheet",
            grade="SS-304",
            received_date="2026-11-14",
            quantity_kg=2100.0,
            certificate_status="Verified",
        ),
        MaterialLot(
            id="lot_en_04d",
            factory_id=f1.id,
            lot_code="LOT-EN24-04D",
            supplier_id="sup_indotool",
            material_type="Alloy Steel Rod",
            grade="EN24",
            received_date="2026-11-15",
            quantity_kg=980.0,
            certificate_status="Verified",
        ),
        MaterialLot(
            id="lot_al_10a",
            factory_id=f1.id,
            lot_code="LOT-AL7075-10A",
            supplier_id="sup_metrocast",
            material_type="Forged Aluminum Blank",
            grade="Al-7075-T6",
            received_date="2026-11-28",
            quantity_kg=1100.0,
            certificate_status="Verified",
        ),
    ]
    db.add_all(lots_f1)
    db.flush()

    machines_f1 = [
        Machine(
            id="mch_cnc_a",
            factory_id=f1.id,
            machine_code="MCH-CNC-01",
            name="Haas VF-2 CNC Mill A",
            machine_type="3-Axis CNC Milling",
            line_name="Line-1 Precision",
            status="Operational",
            last_calibrated_at="2026-11-19",
        ),
        Machine(
            id="mch_cnc_b",
            factory_id=f1.id,
            machine_code="MCH-CNC-02",
            name="Mazak VCN-530C CNC Mill B",
            machine_type="5-Axis CNC Milling",
            line_name="Line-1 Precision",
            status="Inspection Hold",
            last_calibrated_at="2026-10-08",
        ),
        Machine(
            id="mch_prs_c",
            factory_id=f1.id,
            machine_code="MCH-PRS-03",
            name="Amada 120T Stamping Press",
            machine_type="Hydraulic Stamping",
            line_name="Line-2 Forming",
            status="Operational",
            last_calibrated_at="2026-11-16",
        ),
        Machine(
            id="mch_lat_d",
            factory_id=f1.id,
            machine_code="MCH-LAT-04",
            name="Citizen L20 Swiss Lathe",
            machine_type="CNC Turning",
            line_name="Line-2 Forming",
            status="Operational",
            last_calibrated_at="2026-11-21",
        ),
    ]
    db.add_all(machines_f1)
    db.flush()

    maint_f1 = [
        MaintenanceRecord(
            id="mnt_01",
            factory_id=f1.id,
            machine_id="mch_cnc_a",
            maintenance_date="2026-11-19",
            maintenance_type="Preventive Calibration",
            technician="R. Deshmukh",
            notes="Spindle runout verified at 0.004 mm; coolant concentration nominal.",
            downtime_hours=1.5,
        ),
        MaintenanceRecord(
            id="mnt_02",
            factory_id=f1.id,
            machine_id="mch_cnc_b",
            maintenance_date="2026-10-08",
            maintenance_type="Tool Holder Replacement",
            technician="S. Kulkarni",
            notes="Coolant nozzle pressure fluctuated during Night shift; spindle bearing check deferred to next PM.",
            downtime_hours=2.0,
        ),
        MaintenanceRecord(
            id="mnt_03",
            factory_id=f1.id,
            machine_id="mch_prs_c",
            maintenance_date="2026-11-16",
            maintenance_type="Die Surface Polish",
            technician="A. Nair",
            notes="Removed minor scoring on lower forming die.",
            downtime_hours=1.0,
        ),
        MaintenanceRecord(
            id="mnt_04",
            factory_id=f1.id,
            machine_id="mch_lat_d",
            maintenance_date="2026-11-21",
            maintenance_type="Routine Lubrication",
            technician="R. Deshmukh",
            notes="Collet chuck cleaned and verified.",
            downtime_hours=0.8,
        ),
    ]
    db.add_all(maint_f1)

    # Batches: carefully structured so LOT-AL7075-09B + MCH-CNC-02 + Night shift creates a clear statistical concentration,
    # while LOT-AL7075-09B on MCH-CNC-01 has moderate elevation (suggesting material/machine interaction!),
    # and other batches show normal industrial background variation.
    batch_specs = [
        ("bth_108", "BTH-2026-108", "Hydraulic Flange", "HF-40 Aluminum Flange", "lot_al_09a", "mch_cnc_a", "Day", 0, 180, 14.5, "dispatched", "cleared_after_inspection", 0.02),
        ("bth_109", "BTH-2026-109", "Hydraulic Flange", "HF-40 Aluminum Flange", "lot_al_09a", "mch_cnc_b", "Day", 1, 160, 14.5, "dispatched", "cleared_after_inspection", 0.05),
        ("bth_110", "BTH-2026-110", "Mounting Bracket", "MB-12 Stamped Bracket", "lot_ss_12c", "mch_prs_c", "Day", 2, 320, 6.8, "dispatched", "cleared_after_inspection", 0.04),
        ("bth_111", "BTH-2026-111", "Drive Shaft", "DS-88 Precision Shaft", "lot_en_04d", "mch_lat_d", "Swing", 3, 210, 19.0, "dispatched", "cleared_after_inspection", 0.03),
        ("bth_112", "BTH-2026-112", "Hydraulic Flange", "HF-40 Aluminum Flange", "lot_al_09a", "mch_cnc_a", "Night", 4, 175, 14.5, "dispatched", "cleared_after_inspection", 0.03),
        ("bth_113", "BTH-2026-113", "Mounting Bracket", "MB-12 Stamped Bracket", "lot_ss_12c", "mch_prs_c", "Swing", 5, 290, 6.8, "dispatched", "cleared_after_inspection", 0.05),
        ("bth_114", "BTH-2026-114", "Valve Housing", "VH-72 CNC Housing", "lot_al_09b", "mch_cnc_b", "Night", 7, 150, 24.0, "dispatched", "potentially_affected", 0.34),
        ("bth_115", "BTH-2026-115", "Valve Housing", "VH-72 CNC Housing", "lot_al_09b", "mch_cnc_b", "Night", 8, 165, 24.0, "awaiting_dispatch", "under_investigation", 0.42),
        ("bth_116", "BTH-2026-116", "Hydraulic Flange", "HF-40 Aluminum Flange", "lot_al_09b", "mch_cnc_a", "Day", 9, 140, 14.5, "awaiting_dispatch", "needs_inspection", 0.14),
        ("bth_117", "BTH-2026-117", "Drive Shaft", "DS-88 Precision Shaft", "lot_en_04d", "mch_lat_d", "Day", 10, 220, 19.0, "dispatched", "cleared_after_inspection", 0.03),
        ("bth_118", "BTH-2026-118", "Valve Housing", "VH-72 CNC Housing", "lot_al_09b", "mch_cnc_b", "Night", 11, 180, 24.0, "quarantined", "verified_defect", 0.46),
        ("bth_119", "BTH-2026-119", "Valve Housing", "VH-72 CNC Housing", "lot_al_09b", "mch_cnc_b", "Swing", 12, 130, 24.0, "awaiting_dispatch", "potentially_affected", 0.25),
        ("bth_120", "BTH-2026-120", "Hydraulic Flange", "HF-40 Aluminum Flange", "lot_al_10a", "mch_cnc_a", "Day", 12, 190, 14.5, "in_qc", "cleared_after_inspection", 0.04),
        ("bth_121", "BTH-2026-121", "Valve Housing", "VH-72 CNC Housing", "lot_al_10a", "mch_cnc_b", "Night", 13, 160, 24.0, "in_qc", "needs_inspection", 0.15),
    ]

    batches_f1: list[ProductionBatch] = []
    inspections_f1: list[InspectionRecord] = []
    insp_counter = 1001

    for (
        bid,
        bcode,
        cat,
        pname,
        lot_id,
        mch_id,
        shift,
        day_offset,
        qty,
        cost,
        disp,
        inv_stat,
        defect_prob,
    ) in batch_specs:
        pdate = (base_date + timedelta(days=day_offset)).strftime("%Y-%m-%d")
        batches_f1.append(
            ProductionBatch(
                id=bid,
                factory_id=f1.id,
                batch_code=bcode,
                product_category=cat,
                product_name=pname,
                material_lot_id=lot_id,
                machine_id=mch_id,
                shift=shift,
                production_date=pdate,
                quantity_produced=qty,
                unit_cost_usd=cost,
                dispatch_status=disp,
                investigation_status=inv_stat,
            )
        )

        # Sample 12 inspections per batch (168 total inspections)
        n_insp = 12
        for i in range(n_insp):
            is_def = rng.random() < defect_prob
            if is_def:
                if lot_id == "lot_al_09b" or mch_id == "mch_cnc_b":
                    dcat = rng.choices(["cracks", "pitting", "surface_defect", "scratches"], weights=[0.46, 0.30, 0.14, 0.10])[0]
                elif mch_id == "mch_prs_c":
                    dcat = rng.choices(["scratches", "dents", "surface_defect"], weights=[0.55, 0.30, 0.15])[0]
                else:
                    dcat = rng.choices(["scratches", "surface_defect", "dents"], weights=[0.5, 0.3, 0.2])[0]
                conf = round(rng.uniform(0.81, 0.96), 4)
            else:
                dcat = "normal"
                conf = round(rng.uniform(0.88, 0.98), 4)

            orig_url, over_url, boxes = media_map[dcat]
            insp_id = f"insp_f1_{insp_counter}"
            insp_counter += 1
            inspections_f1.append(
                InspectionRecord(
                    id=insp_id,
                    factory_id=f1.id,
                    product_code=f"{bcode.replace('BTH', 'PRD')}-{i+1:03d}",
                    batch_id=bid,
                    product_category=cat,
                    inspection_type="Automated Optical + QC Check",
                    inspection_date=pdate,
                    is_defective=is_def,
                    defect_category=dcat,
                    confidence=conf,
                    prediction_source="demo_simulation",
                    model_version="DemoSeed-v1.0",
                    bbox_json=json.dumps(boxes if is_def else []),
                    image_path=orig_url,
                    overlay_path=over_url,
                    notes=(
                        "Flagged surface crack/pitting cluster along bore flange."
                        if is_def and dcat in ("cracks", "pitting")
                        else ("Minor linear scratch observed." if is_def else "Passed surface tolerance check.")
                    ),
                    inspector_name="Vision Cell 01" if i % 2 == 0 else "M. Patil (QC)",
                )
            )

    db.add_all(batches_f1)
    db.flush()
    db.add_all(inspections_f1)
    db.flush()

    # Flagship trigger inspection on BTH-2026-118
    trigger_insp = next(x for x in inspections_f1 if x.batch_id == "bth_118" and x.is_defective)

    inv1 = Investigation(
        id="inv_f1_01",
        factory_id=f1.id,
        title="Elevated Crack & Pitting Concentration on Valve Housings (LOT-AL7075-09B / MCH-CNC-02)",
        status="investigating",
        priority="critical",
        trigger_inspection_id=trigger_insp.id,
        suspected_factor_type="material_lot",
        suspected_factor_id="lot_al_09b",
        summary=(
            "Recurring crack and pitting rejections spiked in BTH-2026-115 and BTH-2026-118. "
            "Both LOT-AL7075-09B (MetroCast Foundry) and Machine MCH-CNC-02 (Mazak VCN-530C, overdue spindle PM) "
            "show strong statistical elevation during Night shift operations. Controlled cross-batch verification is required "
            "to separate raw-material blank embrittlement from CNC spindle vibration/coolant pressure."
        ),
    )
    inv2 = Investigation(
        id="inv_f1_02",
        factory_id=f1.id,
        title="Mild Die Scoring Watch — Amada 120T Stamping Press (MCH-PRS-03)",
        status="open",
        priority="medium",
        trigger_inspection_id=None,
        suspected_factor_type="machine",
        suspected_factor_id="mch_prs_c",
        summary=(
            "Low-grade linear scratches observed on 4–5% of stamped SS-304 brackets prior to die polish. "
            "Monitoring post-maintenance defect trend."
        ),
    )
    db.add_all([inv1, inv2])
    db.flush()

    exp1 = ExperimentPlan(
        id="exp_f1_01",
        investigation_id=inv1.id,
        factory_id=f1.id,
        title="2x2 Factorial Isolation: LOT-AL7075-09B vs MCH-CNC-02 Spindle Condition",
        hypothesis_a="Raw-material blanks in LOT-AL7075-09B (MetroCast) contain subsurface porosity/embrittlement causing cracks regardless of machine.",
        hypothesis_b="Machine MCH-CNC-02 spindle runout or Night-shift coolant pressure drop induces machining cracks regardless of material lot.",
        test_protocol_json=json.dumps(
            [
                "Step 1: Pull 20 unmachined blanks from suspected LOT-AL7075-09B and run 10 on MCH-CNC-02 and 10 on healthy MCH-CNC-01 under identical feeds/speeds.",
                "Step 2: Pull 20 verified blanks from control LOT-AL7075-09A (Bharat Alloys) and run 10 on MCH-CNC-02 and 10 on MCH-CNC-01.",
                "Step 3: Inspect all 40 test parts in Defect Detection Studio and log defect counts for Group A (Suspected Lot on Control Machine) vs Group B (Control Lot on Suspected Machine).",
                "Step 4: Submit test outcomes below to recompute Fisher exact test and update investigation evidence.",
            ]
        ),
        purpose="Isolate whether defect elevation is driven primarily by MetroCast material lot LOT-AL7075-09B, Mazak Mill MCH-CNC-02 tooling/spindle, or an interaction of both.",
        required_resources="20 blanks each from LOT-AL7075-09B & LOT-AL7075-09A, 2 hours machine time across MCH-CNC-01/02, 1 QC inspector + Vision Cell 01.",
        expected_observation=(
            "If Hypothesis A holds, LOT-AL7075-09B will exhibit >20% defects on BOTH MCH-CNC-01 and MCH-CNC-02. "
            "If Hypothesis B holds, MCH-CNC-02 will show elevated defects on control LOT-AL7075-09A while LOT-AL7075-09B passes on MCH-CNC-01."
        ),
        status="proposed",
    )
    db.add(exp1)

    actions_f1 = [
        CorrectiveAction(
            id="act_f1_01",
            investigation_id=inv1.id,
            factory_id=f1.id,
            title="Quarantine & 100% Visual/NDT Sort on Awaiting-Dispatch Batch BTH-2026-115",
            owner="M. Patil (QC Lead)",
            due_date="2026-12-04",
            status="in_progress",
            action_type="Containment & Inspection",
            notes="Hold shipment until factorial test confirms whether LOT-AL7075-09B blanks must be returned to MetroCast.",
        ),
        CorrectiveAction(
            id="act_f1_02",
            investigation_id=inv1.id,
            factory_id=f1.id,
            title="Execute Spindle Runout & Coolant Pressure Audit on MCH-CNC-02",
            owner="S. Kulkarni (Maintenance)",
            due_date="2026-12-05",
            status="pending",
            action_type="Machine Maintenance",
            notes="MCH-CNC-02 has not been calibrated since 2026-10-08; verify coolant pump stability during Night shift.",
        ),
        CorrectiveAction(
            id="act_f1_03",
            investigation_id=inv1.id,
            factory_id=f1.id,
            title="Notify MetroCast Foundry & Request Mill Hardness Re-Assay for LOT-AL7075-09B",
            owner="V. Joshi (Supplier Quality)",
            due_date="2026-12-06",
            status="pending",
            action_type="Supplier Corrective Action (SCAR)",
            notes="Include linked inspection images and cross-batch traceability table.",
        ),
    ]
    db.add_all(actions_f1)

    # ------------------------------------------------------------------
    # Factory 2: ApexAuto Castings — Plant B (For Demo Factory Selector)
    # ------------------------------------------------------------------
    f2 = Factory(
        id="fac_apex_castings",
        name="ApexAuto Castings — Plant B",
        industry="Die-Cast Automotive Brackets & Housings",
        location="Chakan Auto Hub, IN",
        is_demo=True,
    )
    db.add(f2)
    db.flush()

    s2_1 = Supplier(
        id="sup_f2_01",
        factory_id=f2.id,
        supplier_code="SUP-AC-01",
        name="Deccan Ingot Works",
        material_specialty="ADC12 Aluminum Ingots",
        region="Maharashtra",
        quality_tier="Tier-1",
    )
    s2_2 = Supplier(
        id="sup_f2_02",
        factory_id=f2.id,
        supplier_code="SUP-AC-02",
        name="Vanguard Smelters",
        material_specialty="A356 Casting Alloy",
        region="Gujarat",
        quality_tier="Tier-2",
    )
    db.add_all([s2_1, s2_2])
    db.flush()

    l2_1 = MaterialLot(
        id="lot_f2_01",
        factory_id=f2.id,
        lot_code="LOT-ADC12-22A",
        supplier_id=s2_1.id,
        material_type="Die-Cast Ingot",
        grade="ADC12",
        received_date="2026-11-20",
        quantity_kg=2500.0,
        certificate_status="Verified",
    )
    l2_2 = MaterialLot(
        id="lot_f2_02",
        factory_id=f2.id,
        lot_code="LOT-A356-07C",
        supplier_id=s2_2.id,
        material_type="Secondary Ingot",
        grade="A356",
        received_date="2026-11-24",
        quantity_kg=1800.0,
        certificate_status="Verified",
    )
    db.add_all([l2_1, l2_2])
    db.flush()

    m2_1 = Machine(
        id="mch_f2_01",
        factory_id=f2.id,
        machine_code="MCH-HPDC-01",
        name="Buhler 400T Die-Cast Cell 1",
        machine_type="High-Pressure Die Casting",
        line_name="Cast Line A",
        status="Operational",
        last_calibrated_at="2026-11-22",
    )
    m2_2 = Machine(
        id="mch_f2_02",
        factory_id=f2.id,
        machine_code="MCH-HPDC-02",
        name="Toshiba 350T Die-Cast Cell 2",
        machine_type="High-Pressure Die Casting",
        line_name="Cast Line B",
        status="Operational",
        last_calibrated_at="2026-11-10",
    )
    m2_3 = Machine(
        id="mch_f2_03",
        factory_id=f2.id,
        machine_code="MCH-TRIM-03",
        name="Fanuc Trim & Deburr Press",
        machine_type="CNC Trimming",
        line_name="Finish Line",
        status="Operational",
        last_calibrated_at="2026-11-25",
    )
    db.add_all([m2_1, m2_2, m2_3])
    db.flush()

    db.add(
        MaintenanceRecord(
            id="mnt_f2_01",
            factory_id=f2.id,
            machine_id=m2_2.id,
            maintenance_date="2026-11-10",
            maintenance_type="Plunger Tip Inspection",
            technician="K. Sharma",
            notes="Minor thermal fatigue noted on shot sleeve.",
            downtime_hours=1.2,
        )
    )

    f2_batch_specs = [
        ("bth_f2_01", "BTH-B-401", "Gearbox Cover", "GC-200 Die-Cast Cover", l2_1.id, m2_1.id, "Day", 4, 240, 16.0, "dispatched", "cleared_after_inspection", 0.03),
        ("bth_f2_02", "BTH-B-402", "Gearbox Cover", "GC-200 Die-Cast Cover", l2_1.id, m2_2.id, "Swing", 6, 200, 16.0, "awaiting_dispatch", "under_investigation", 0.28),
        ("bth_f2_03", "BTH-B-403", "Motor Bracket", "MB-55 Cast Bracket", l2_2.id, m2_2.id, "Swing", 8, 190, 11.5, "in_qc", "needs_inspection", 0.22),
        ("bth_f2_04", "BTH-B-404", "Motor Bracket", "MB-55 Cast Bracket", l2_2.id, m2_3.id, "Day", 10, 260, 11.5, "dispatched", "cleared_after_inspection", 0.04),
    ]
    for bid, bcode, cat, pname, lid, mid, sh, doff, qty, cost, disp, istat, dp in f2_batch_specs:
        pdate = (base_date + timedelta(days=doff)).strftime("%Y-%m-%d")
        db.add(
            ProductionBatch(
                id=bid,
                factory_id=f2.id,
                batch_code=bcode,
                product_category=cat,
                product_name=pname,
                material_lot_id=lid,
                machine_id=mid,
                shift=sh,
                production_date=pdate,
                quantity_produced=qty,
                unit_cost_usd=cost,
                dispatch_status=disp,
                investigation_status=istat,
            )
        )
        db.flush()
        for i in range(12):
            is_def = rng.random() < dp
            dcat = rng.choice(["pitting", "surface_defect", "dents"]) if is_def else "normal"
            orig_url, over_url, boxes = media_map[dcat]
            db.add(
                InspectionRecord(
                    id=f"insp_f2_{bid}_{i}",
                    factory_id=f2.id,
                    product_code=f"{bcode}-P{i+1:02d}",
                    batch_id=bid,
                    product_category=cat,
                    inspection_type="Automated Optical + QC Check",
                    inspection_date=pdate,
                    is_defective=is_def,
                    defect_category=dcat,
                    confidence=round(rng.uniform(0.83, 0.96), 4),
                    prediction_source="demo_simulation",
                    model_version="DemoSeed-v1.0",
                    bbox_json=json.dumps(boxes if is_def else []),
                    image_path=orig_url,
                    overlay_path=over_url,
                    notes="Surface porosity detected." if is_def else "Within casting specification.",
                    inspector_name="Vision Cell B",
                )
            )

    db.add(
        Investigation(
            id="inv_f2_01",
            factory_id=f2.id,
            title="Shot-Sleeve Porosity Spike on Toshiba 350T Cell 2 (MCH-HPDC-02)",
            status="investigating",
            priority="high",
            suspected_factor_type="machine",
            suspected_factor_id=m2_2.id,
            summary="Porosity and surface pitting elevated across two alloys on MCH-HPDC-02 during Swing shift.",
        )
    )
    db.flush()
    db.add(
        CorrectiveAction(
            id="act_f2_01",
            investigation_id="inv_f2_01",
            factory_id=f2.id,
            title="Inspect Vacuum Vent & Shot Sleeve Wear on MCH-HPDC-02",
            owner="K. Sharma",
            due_date="2026-12-06",
            status="pending",
            action_type="Machine Maintenance",
            notes="Verify shot pressure profile before releasing BTH-B-402.",
        )
    )

    db.commit()
    ensure_factory_fingerprints(db, f1.id)
    ensure_factory_fingerprints(db, f2.id)
    return {"status": "seeded", "default_factory_id": f1.id}
