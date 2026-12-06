"""AI Experiment Planner: generates controlled verification tests and updates evidence from outcomes."""

from __future__ import annotations

import json
import logging
import uuid
from typing import Any

import httpx
from scipy.stats import fisher_exact
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models import ExperimentPlan, Investigation, Machine, MaterialLot, utc_now

logger = logging.getLogger(__name__)


def _optional_gemini_enrichment(context_prompt: str) -> str | None:
    """Optionally enrich experiment rationale via Gemini API when GEMINI_API_KEY is configured."""
    if not settings.GEMINI_API_KEY:
        return None
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.GEMINI_MODEL}:generateContent"
    )
    headers = {"x-goog-api-key": settings.GEMINI_API_KEY}
    payload = {
        "contents": [{"parts": [{"text": context_prompt[:4000]}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 320},
    }
    try:
        resp = httpx.post(url, headers=headers, json=payload, timeout=8.0)
        if resp.status_code == 200:
            data = resp.json()
            return data["candidates"][0]["content"]["parts"][0]["text"].strip()
        logger.warning("Gemini enrichment returned status %s", resp.status_code)
    except Exception as exc:
        logger.warning("Gemini enrichment failed: %s", type(exc).__name__)
    return None


def generate_experiment_plan(
    db: Session,
    factory_id: str,
    investigation_id: str | None = None,
    hypothesis_a: str | None = None,
    hypothesis_b: str | None = None,
    focus_lot_id: str | None = None,
    focus_machine_id: str | None = None,
) -> ExperimentPlan:
    inv = (
        db.query(Investigation)
        .filter(Investigation.id == investigation_id, Investigation.factory_id == factory_id)
        .first()
        if investigation_id
        else db.query(Investigation)
        .filter(Investigation.factory_id == factory_id)
        .order_by(Investigation.created_at.desc())
        .first()
    )
    if not inv:
        raise ValueError("No investigation found to attach an experiment plan.")

    lots = db.query(MaterialLot).filter(MaterialLot.factory_id == factory_id).all()
    machines = db.query(Machine).filter(Machine.factory_id == factory_id).all()

    suspected_lot = next((l for l in lots if l.id == (focus_lot_id or inv.suspected_factor_id)), lots[0] if lots else None)
    control_lot = next((l for l in lots if suspected_lot and l.id != suspected_lot.id), suspected_lot)
    suspected_mch = next((m for m in machines if m.id == (focus_machine_id or inv.suspected_factor_id)), None)
    if not suspected_mch:
        suspected_mch = next((m for m in machines if m.status != "Operational"), machines[0] if machines else None)
    control_mch = next((m for m in machines if suspected_mch and m.id != suspected_mch.id), suspected_mch)

    lot_code = suspected_lot.lot_code if suspected_lot else "Suspected Lot"
    ctrl_lot_code = control_lot.lot_code if control_lot else "Control Lot"
    mch_code = suspected_mch.machine_code if suspected_mch else "Suspected Machine"
    ctrl_mch_code = control_mch.machine_code if control_mch else "Control Machine"

    hyp_a = hypothesis_a or (
        f"Material Lot Hypothesis: Raw stock in {lot_code} contains microstructural inclusions or hardness variance causing defects across machines."
    )
    hyp_b = hypothesis_b or (
        f"Equipment Hypothesis: {mch_code} spindle runout, fixture clamping, or Night-shift coolant drop causes defects even with verified material."
    )

    steps = [
        f"1. Prepare Group A (Material Isolation): Machine 15 parts from suspected {lot_code} on healthy control machine {ctrl_mch_code} using standard tooling.",
        f"2. Prepare Group B (Machine Isolation): Machine 15 parts from verified control lot {ctrl_lot_code} on suspected machine {mch_code} under identical shift conditions.",
        "3. Inspect all 30 controlled test samples in the Defect Detection Studio (or optical bench) without altering feeds/speeds.",
        "4. Record Group A and Group B defect counts below to compute statistical separation and update the investigation record.",
    ]

    purpose = (
        f"Decouple confounding between {lot_code} and {mch_code} before authorizing a full supplier return or major machine teardown."
    )
    resources = (
        f"15 blanks from {lot_code}, 15 blanks from {ctrl_lot_code}, ~90 min runtime split across {ctrl_mch_code} & {mch_code}, 1 QC inspector."
    )
    expected = (
        f"If Group A ({lot_code} on {ctrl_mch_code}) exhibits elevated defects while Group B passes, material lot quality is implicated. "
        f"If Group B ({ctrl_lot_code} on {mch_code}) exhibits elevated defects while Group A passes, machine tooling/calibration is implicated. "
        "If neither shows elevation independently, schedule a combined Night-shift coolant + fixture interaction test."
    )

    ai_note = _optional_gemini_enrichment(
        f"In 2 crisp industrial engineering sentences, explain why comparing {lot_code} on {ctrl_mch_code} vs {ctrl_lot_code} on {mch_code} "
        f"resolves confounding for defect investigation '{inv.title}'. Do not invent data."
    )
    if ai_note:
        purpose = f"{purpose} {ai_note}"

    plan = ExperimentPlan(
        id=f"exp_{uuid.uuid4().hex[:8]}",
        investigation_id=inv.id,
        factory_id=factory_id,
        title=f"Controlled Cross-Test: {lot_code} vs {mch_code}",
        hypothesis_a=hyp_a,
        hypothesis_b=hyp_b,
        test_protocol_json=json.dumps(steps),
        purpose=purpose,
        required_resources=resources,
        expected_observation=expected,
        status="proposed",
    )
    db.add(plan)
    inv.status = "experiment_pending"
    inv.updated_at = utc_now()
    db.commit()
    db.refresh(plan)
    return plan


def record_experiment_outcome(
    db: Session,
    experiment_id: str,
    group_a_tested: int,
    group_a_defects: int,
    group_b_tested: int,
    group_b_defects: int,
    outcome_notes: str,
) -> dict[str, Any]:
    plan = db.query(ExperimentPlan).filter(ExperimentPlan.id == experiment_id).first()
    if not plan:
        raise ValueError(f"Experiment '{experiment_id}' not found.")
    if group_a_tested <= 0 or group_b_tested <= 0:
        raise ValueError("Tested sample count must be at least 1 for both groups.")
    if group_a_defects < 0 or group_b_defects < 0:
        raise ValueError("Defect count cannot be negative.")
    if group_a_defects > group_a_tested or group_b_defects > group_b_tested:
        raise ValueError("Defect count cannot exceed tested sample count.")

    rate_a = group_a_defects / group_a_tested
    rate_b = group_b_defects / group_b_tested
    table = [
        [group_a_defects, group_a_tested - group_a_defects],
        [group_b_defects, group_b_tested - group_b_defects],
    ]
    _, p_val = fisher_exact(table, alternative="two-sided")

    if rate_a >= 0.15 and rate_a > rate_b * 1.8 and p_val < 0.05:
        conclusion = (
            f"Statistically significant evidence supports Hypothesis A (Material Lot): Group A defect rate {rate_a*100:.1f}% vs Group B {rate_b*100:.1f}% (Fisher p={p_val:.4f}). "
            "Quarantine remaining stock from the suspected material lot and initiate Supplier Corrective Action."
        )
    elif rate_a >= 0.15 and rate_a > rate_b * 1.8 and p_val < 0.25:
        conclusion = (
            f"Directional evidence favors Hypothesis A (Material Lot): Group A {rate_a*100:.1f}% vs Group B {rate_b*100:.1f}% (Fisher p={p_val:.4f}). "
            "Hold suspected material lot and expand sample size if additional confirmation is needed."
        )
    elif rate_b >= 0.15 and rate_b > rate_a * 1.8 and p_val < 0.05:
        conclusion = (
            f"Statistically significant evidence supports Hypothesis B (Machine/Process): Group B defect rate {rate_b*100:.1f}% vs Group A {rate_a*100:.1f}% (Fisher p={p_val:.4f}). "
            "Place suspected machine on maintenance hold for spindle/coolant calibration and release unmachined material lot."
        )
    elif rate_b >= 0.15 and rate_b > rate_a * 1.8 and p_val < 0.25:
        conclusion = (
            f"Directional evidence favors Hypothesis B (Machine/Process): Group B {rate_b*100:.1f}% vs Group A {rate_a*100:.1f}% (Fisher p={p_val:.4f}). "
            "Inspect machine spindle/coolant before resuming production."
        )
    elif rate_a >= 0.15 and rate_b >= 0.15:
        conclusion = (
            f"Both controlled arms showed elevated defects (Group A: {rate_a*100:.1f}%, Group B: {rate_b*100:.1f}%). "
            "Both material sensitivity and machine condition require parallel containment."
        )
    else:
        conclusion = (
            f"Inconclusive / Low defect rates in controlled run (Group A: {rate_a*100:.1f}%, Group B: {rate_b*100:.1f}%, p={p_val:.4f}). "
            "Investigate shift-specific coolant temperature or fixture wear during full production speed."
        )

    plan.group_a_tested = group_a_tested
    plan.group_a_defects = group_a_defects
    plan.group_b_tested = group_b_tested
    plan.group_b_defects = group_b_defects
    plan.outcome_notes = outcome_notes
    plan.conclusion = conclusion
    plan.status = "completed"
    plan.completed_at = utc_now()

    inv = db.query(Investigation).filter(Investigation.id == plan.investigation_id).first()
    if inv:
        inv.summary = f"{inv.summary}\n\n[Controlled Test Result — {plan.title}]: {conclusion}"
        inv.status = "investigating"
        inv.updated_at = utc_now()

    db.commit()
    db.refresh(plan)
    return serialize_experiment(plan)


def serialize_experiment(plan: ExperimentPlan) -> dict[str, Any]:
    return {
        "id": plan.id,
        "investigation_id": plan.investigation_id,
        "factory_id": plan.factory_id,
        "title": plan.title,
        "hypothesis_a": plan.hypothesis_a,
        "hypothesis_b": plan.hypothesis_b,
        "test_protocol": json.loads(plan.test_protocol_json),
        "purpose": plan.purpose,
        "required_resources": plan.required_resources,
        "expected_observation": plan.expected_observation,
        "status": plan.status,
        "is_verified_evidence": plan.status == "completed",
        "outcome_notes": plan.outcome_notes,
        "group_a_tested": plan.group_a_tested,
        "group_a_defects": plan.group_a_defects,
        "group_b_tested": plan.group_b_tested,
        "group_b_defects": plan.group_b_defects,
        "conclusion": plan.conclusion,
        "created_at": plan.created_at.isoformat() if plan.created_at else None,
        "completed_at": plan.completed_at.isoformat() if plan.completed_at else None,
    }
