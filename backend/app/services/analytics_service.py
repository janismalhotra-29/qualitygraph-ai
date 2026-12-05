"""Dashboard metrics and statistical Root-Cause Investigation Lab engine."""

from __future__ import annotations

import math
from collections import defaultdict
from typing import Any

from scipy.stats import fisher_exact
from sqlalchemy.orm import Session

from app.db.models import (
    CorrectiveAction,
    Factory,
    InspectionRecord,
    Investigation,
    Machine,
    MaintenanceRecord,
    MaterialLot,
    ProductionBatch,
    Supplier,
)


def _wilson_ci(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    if n <= 0:
        return (0.0, 0.0)
    p = k / n
    denom = 1.0 + (z * z) / n
    center = (p + (z * z) / (2 * n)) / denom
    margin = (z * math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / denom
    return (round(max(0.0, center - margin) * 100.0, 1), round(min(1.0, center + margin) * 100.0, 1))


def get_dashboard_overview(db: Session, factory_id: str) -> dict[str, Any]:
    factory = db.query(Factory).filter(Factory.id == factory_id).first()
    if not factory:
        raise ValueError(f"Factory '{factory_id}' not found.")

    inspections = db.query(InspectionRecord).filter(InspectionRecord.factory_id == factory_id).all()
    batches = db.query(ProductionBatch).filter(ProductionBatch.factory_id == factory_id).all()
    machines = {m.id: m for m in db.query(Machine).filter(Machine.factory_id == factory_id).all()}
    lots = {l.id: l for l in db.query(MaterialLot).filter(MaterialLot.factory_id == factory_id).all()}
    suppliers = {s.id: s for s in db.query(Supplier).filter(Supplier.factory_id == factory_id).all()}
    investigations = (
        db.query(Investigation)
        .filter(Investigation.factory_id == factory_id)
        .order_by(Investigation.created_at.desc())
        .all()
    )
    actions = db.query(CorrectiveAction).filter(CorrectiveAction.factory_id == factory_id).all()

    batch_map = {b.id: b for b in batches}

    total_inspected = len(inspections)
    defective_count = sum(1 for i in inspections if i.is_defective)
    defect_rate_pct = round((defective_count / total_inspected * 100.0), 1) if total_inspected else 0.0

    flagged_statuses = {"under_investigation", "needs_inspection", "potentially_affected", "verified_defect"}
    flagged_batches = [b for b in batches if b.investigation_status in flagged_statuses]
    potentially_affected_inventory = sum(b.quantity_produced for b in flagged_batches)

    # Estimate scrap/rework cost conservatively from defective proportion of flagged/quarantined batches + inspected rejects
    est_cost = 0.0
    for b in batches:
        b_insp = [i for i in inspections if i.batch_id == b.id]
        if b_insp:
            b_rate = sum(1 for i in b_insp if i.is_defective) / len(b_insp)
            est_cost += b.quantity_produced * b_rate * b.unit_cost_usd
    high_priority_alerts = sum(1 for inv in investigations if inv.priority in ("critical", "high") and inv.status != "resolved")

    # 1. Defect-rate trend chart by date
    by_date: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "defective": 0})
    for i in inspections:
        by_date[i.inspection_date]["total"] += 1
        if i.is_defective:
            by_date[i.inspection_date]["defective"] += 1
    defect_trend = []
    for dt in sorted(by_date.keys()):
        tot = by_date[dt]["total"]
        dfd = by_date[dt]["defective"]
        defect_trend.append(
            {
                "date": dt,
                "total_inspected": tot,
                "defective": dfd,
                "defect_rate_pct": round((dfd / tot * 100.0), 1) if tot else 0.0,
            }
        )

    # 2. Defects by machine
    mch_stats: dict[str, dict[str, Any]] = defaultdict(lambda: {"total": 0, "defective": 0, "name": "", "code": ""})
    for i in inspections:
        b = batch_map.get(i.batch_id)
        if not b:
            continue
        m = machines.get(b.machine_id)
        if not m:
            continue
        mch_stats[m.id]["name"] = m.name
        mch_stats[m.id]["code"] = m.machine_code
        mch_stats[m.id]["total"] += 1
        if i.is_defective:
            mch_stats[m.id]["defective"] += 1
    defects_by_machine = [
        {
            "machine_id": mid,
            "machine_code": d["code"],
            "machine_name": d["name"],
            "total": d["total"],
            "defective": d["defective"],
            "defect_rate_pct": round((d["defective"] / d["total"] * 100.0), 1) if d["total"] else 0.0,
        }
        for mid, d in mch_stats.items()
    ]
    defects_by_machine.sort(key=lambda x: x["defect_rate_pct"], reverse=True)

    # 3. Defects by supplier
    sup_stats: dict[str, dict[str, Any]] = defaultdict(lambda: {"total": 0, "defective": 0, "name": "", "code": ""})
    for i in inspections:
        b = batch_map.get(i.batch_id)
        if not b:
            continue
        lot = lots.get(b.material_lot_id)
        if not lot:
            continue
        sup = suppliers.get(lot.supplier_id)
        if not sup:
            continue
        sup_stats[sup.id]["name"] = sup.name
        sup_stats[sup.id]["code"] = sup.supplier_code
        sup_stats[sup.id]["total"] += 1
        if i.is_defective:
            sup_stats[sup.id]["defective"] += 1
    defects_by_supplier = [
        {
            "supplier_id": sid,
            "supplier_code": d["code"],
            "supplier_name": d["name"],
            "total": d["total"],
            "defective": d["defective"],
            "defect_rate_pct": round((d["defective"] / d["total"] * 100.0), 1) if d["total"] else 0.0,
        }
        for sid, d in sup_stats.items()
    ]
    defects_by_supplier.sort(key=lambda x: x["defect_rate_pct"], reverse=True)

    # 4. Defects by shift
    shift_stats: dict[str, dict[str, int]] = defaultdict(lambda: {"total": 0, "defective": 0})
    for i in inspections:
        b = batch_map.get(i.batch_id)
        if not b:
            continue
        shift_stats[b.shift]["total"] += 1
        if i.is_defective:
            shift_stats[b.shift]["defective"] += 1
    defects_by_shift = [
        {
            "shift": sh,
            "total": d["total"],
            "defective": d["defective"],
            "defect_rate_pct": round((d["defective"] / d["total"] * 100.0), 1) if d["total"] else 0.0,
        }
        for sh, d in shift_stats.items()
    ]
    defects_by_shift.sort(key=lambda x: x["defect_rate_pct"], reverse=True)

    # 5. Recent inspections (defective prioritized at top or latest sorted by date)
    sorted_insp = sorted(inspections, key=lambda x: (x.inspection_date, x.is_defective), reverse=True)[:12]
    recent_inspections = []
    for i in sorted_insp:
        b = batch_map.get(i.batch_id)
        recent_inspections.append(
            {
                "id": i.id,
                "product_code": i.product_code,
                "batch_id": i.batch_id,
                "batch_code": b.batch_code if b else "Unknown",
                "product_category": i.product_category,
                "inspection_date": i.inspection_date,
                "is_defective": i.is_defective,
                "defect_category": i.defect_category,
                "confidence": i.confidence,
                "prediction_source": i.prediction_source,
                "image_path": i.image_path,
                "overlay_path": i.overlay_path,
            }
        )

    active_investigations = [
        {
            "id": inv.id,
            "title": inv.title,
            "status": inv.status,
            "priority": inv.priority,
            "suspected_factor_type": inv.suspected_factor_type,
            "suspected_factor_id": inv.suspected_factor_id,
            "summary": inv.summary,
        }
        for inv in investigations
    ]

    priority_actions = [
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

    # 6. Defect distribution across actual defective records
    cat_counts: dict[str, int] = defaultdict(int)
    for i in inspections:
        if i.is_defective:
            cat_counts[i.defect_category or "unknown"] += 1
    defect_distribution = [
        {
            "category": cat,
            "count": cnt,
            "pct": round((cnt / defective_count * 100.0), 1) if defective_count else 0.0,
        }
        for cat, cnt in sorted(cat_counts.items(), key=lambda x: x[1], reverse=True)
    ]

    # 7. Factory health & production overview from live machines/batches/inspections
    machines_list = list(machines.values())
    machines_operational = sum(1 for m in machines_list if m.status.lower() == "operational")
    batches_dispatched = sum(1 for b in batches if b.dispatch_status == "dispatched")
    batches_cleared = sum(1 for b in batches if b.investigation_status == "cleared_after_inspection")
    latest_insp_date = max((i.inspection_date for i in inspections), default="")

    return {
        "factory": {
            "id": factory.id,
            "name": factory.name,
            "industry": factory.industry,
            "location": factory.location,
            "is_demo": factory.is_demo,
        },
        "is_demo_data": factory.is_demo,
        "demo_banner": (
            "Synthetic Demonstration Dataset — All metrics are computed live from seeded plant records."
            if factory.is_demo
            else "Live Plant Dataset"
        ),
        "kpis": {
            "total_inspected": total_inspected,
            "defective_products": defective_count,
            "defect_rate_pct": defect_rate_pct,
            "batches_under_investigation": len(flagged_batches),
            "potentially_affected_inventory": potentially_affected_inventory,
            "estimated_scrap_rework_cost_usd": round(est_cost, 2),
            "high_priority_alerts": high_priority_alerts,
        },
        "factory_health": {
            "machines_total": len(machines_list),
            "machines_operational": machines_operational,
            "batches_total": len(batches),
            "batches_cleared": batches_cleared,
            "batches_flagged": len(flagged_batches),
            "batches_dispatched": batches_dispatched,
            "latest_inspection_date": latest_insp_date,
        },
        "defect_distribution": defect_distribution,
        "defect_trend": defect_trend,
        "defects_by_machine": defects_by_machine,
        "defects_by_supplier": defects_by_supplier,
        "defects_by_shift": defects_by_shift,
        "recent_inspections": recent_inspections,
        "active_investigations": active_investigations,
        "priority_actions": priority_actions,
    }


def run_root_cause_analysis(
    db: Session,
    factory_id: str,
    defect_category_filter: str | None = None,
) -> dict[str, Any]:
    """Run Fisher exact tests and relative risk analysis across all production factors."""
    inspections = db.query(InspectionRecord).filter(InspectionRecord.factory_id == factory_id).all()
    if defect_category_filter and defect_category_filter != "all":
        inspections = [i for i in inspections if (not i.is_defective) or i.defect_category == defect_category_filter]

    batches = {b.id: b for b in db.query(ProductionBatch).filter(ProductionBatch.factory_id == factory_id).all()}
    machines = {m.id: m for m in db.query(Machine).filter(Machine.factory_id == factory_id).all()}
    lots = {l.id: l for l in db.query(MaterialLot).filter(MaterialLot.factory_id == factory_id).all()}
    suppliers = {s.id: s for s in db.query(Supplier).filter(Supplier.factory_id == factory_id).all()}
    maint = db.query(MaintenanceRecord).filter(MaintenanceRecord.factory_id == factory_id).all()

    linked_inspections = [i for i in inspections if i.batch_id in batches]
    total_n = len(linked_inspections)
    total_def = sum(1 for i in linked_inspections if i.is_defective)
    baseline_rate = (total_def / total_n) if total_n else 0.0

    # Group buckets across 6 dimensions + interaction
    buckets: dict[tuple[str, str, str], dict[str, Any]] = {}

    def add_obs(
        dim: str,
        key: str,
        label: str,
        is_def: bool,
        defect_cat: str,
        batch_code: str,
        mch_code: str,
        lot_code: str,
        shift_name: str,
    ) -> None:
        bkey = (dim, key, label)
        if bkey not in buckets:
            buckets[bkey] = {
                "total": 0,
                "defective": 0,
                "cats": defaultdict(int),
                "batches": set(),
                "machines": defaultdict(int),
                "lots": defaultdict(int),
                "shifts": defaultdict(int),
            }
        buckets[bkey]["total"] += 1
        if is_def:
            buckets[bkey]["defective"] += 1
            buckets[bkey]["cats"][defect_cat] += 1
        buckets[bkey]["batches"].add(batch_code)
        if mch_code:
            buckets[bkey]["machines"][mch_code] += 1
        if lot_code:
            buckets[bkey]["lots"][lot_code] += 1
        if shift_name:
            buckets[bkey]["shifts"][shift_name] += 1

    dates = sorted({i.inspection_date for i in linked_inspections})
    mid_date = dates[len(dates) // 2] if dates else ""

    for insp in linked_inspections:
        b = batches[insp.batch_id]
        lot = lots.get(b.material_lot_id)
        sup = suppliers.get(lot.supplier_id) if lot else None
        mch = machines.get(b.machine_id)
        m_code = mch.machine_code if mch else ""
        l_code = lot.lot_code if lot else ""

        if sup:
            add_obs("supplier", sup.id, f"{sup.supplier_code} ({sup.name})", insp.is_defective, insp.defect_category, b.batch_code, m_code, l_code, b.shift)
        if lot:
            add_obs("material_lot", lot.id, f"{lot.lot_code} ({lot.grade})", insp.is_defective, insp.defect_category, b.batch_code, m_code, l_code, b.shift)
        if mch:
            add_obs("machine", mch.id, f"{mch.machine_code} ({mch.name})", insp.is_defective, insp.defect_category, b.batch_code, m_code, l_code, b.shift)
        add_obs("shift", b.shift, f"{b.shift} Shift", insp.is_defective, insp.defect_category, b.batch_code, m_code, l_code, b.shift)
        add_obs("product_category", b.product_category, b.product_category, insp.is_defective, insp.defect_category, b.batch_code, m_code, l_code, b.shift)
        if mid_date:
            period_label = f"Recent Window (>= {mid_date})" if insp.inspection_date >= mid_date else f"Earlier Window (< {mid_date})"
            period_key = "recent" if insp.inspection_date >= mid_date else "early"
            add_obs("time_period", period_key, period_label, insp.is_defective, insp.defect_category, b.batch_code, m_code, l_code, b.shift)
        if lot and mch:
            add_obs(
                "machine_x_lot",
                f"{mch.id}__{lot.id}",
                f"{mch.machine_code} x {lot.lot_code}",
                insp.is_defective,
                insp.defect_category,
                b.batch_code,
                m_code,
                l_code,
                b.shift,
            )

    findings: list[dict[str, Any]] = []
    low_sample_factors: list[dict[str, Any]] = []
    for (dim, key, label), data in buckets.items():
        n_grp = data["total"]
        k_grp = data["defective"]
        grp_rate = (k_grp / n_grp) if n_grp else 0.0
        ci_low, ci_high = _wilson_ci(k_grp, n_grp)
        if n_grp < 5:
            low_sample_factors.append(
                {
                    "dimension": dim,
                    "factor_id": key,
                    "factor_label": label,
                    "sample_size": n_grp,
                    "defective_count": k_grp,
                    "defect_rate_pct": round(grp_rate * 100.0, 1),
                    "confidence_interval_pct": [ci_low, ci_high],
                    "note": "Insufficient sample size (n < 5) for Fisher significance ranking.",
                }
            )
            continue

        n_rest = total_n - n_grp
        k_rest = total_def - k_grp
        rest_rate = (k_rest / n_rest) if n_rest > 0 else 0.0

        if n_rest <= 0:
            odds_ratio, p_val, rel_risk, haldane = 1.0, 1.0, 1.0, False
        else:
            a, b_ok = k_grp, max(0, n_grp - k_grp)
            c, d_ok = max(0, k_rest), max(0, n_rest - k_rest)
            _, p_val = fisher_exact([[a, b_ok], [c, d_ok]], alternative="greater")
            # Haldane-Anscombe 0.5 correction only when a zero cell would cause infinite OR/RR
            haldane = (a == 0 or b_ok == 0 or c == 0 or d_ok == 0)
            if haldane:
                odds_ratio = ((a + 0.5) * (d_ok + 0.5)) / ((b_ok + 0.5) * (c + 0.5))
                rel_risk = ((a + 0.5) / (n_grp + 1.0)) / ((c + 0.5) / (n_rest + 1.0))
            else:
                odds_ratio = (a * d_ok) / (b_ok * c)
                rel_risk = grp_rate / rest_rate

        # Statistical strength based on p-value & effect lift (only elevate if higher than rest)
        if p_val < 0.001 and grp_rate > rest_rate * 1.8:
            strength = "Strong Statistical Association"
            strength_score = 92
        elif p_val < 0.01 and grp_rate > rest_rate * 1.4:
            strength = "Significant Association"
            strength_score = 78
        elif p_val < 0.05 and grp_rate > rest_rate * 1.2:
            strength = "Moderate Association"
            strength_score = 62
        else:
            strength = "Baseline / Non-Significant"
            strength_score = 25

        top_defects = sorted(data["cats"].items(), key=lambda x: x[1], reverse=True)
        top_defect_str = ", ".join(f"{k} ({v})" for k, v in top_defects[:3]) if top_defects else "None"

        # Contextualize alternative explanations & data-driven confounder overlap
        alt_explanations = []
        verification_steps = []
        if data["machines"] and dim in ("material_lot", "supplier"):
            top_m, top_m_cnt = max(data["machines"].items(), key=lambda x: x[1])
            alt_explanations.append(
                f"Confounder check: {round(top_m_cnt / n_grp * 100)}% of inspected units ({top_m_cnt}/{n_grp}) ran on {top_m}."
            )
            verification_steps.append(
                f"Inspect parts from {label} produced across two different machines to isolate material variance."
            )
            verification_steps.append("Perform incoming hardness/microstructure assay on unmachined raw stock.")
        elif dim == "machine":
            if data["lots"]:
                top_l, top_l_cnt = max(data["lots"].items(), key=lambda x: x[1])
                alt_explanations.append(
                    f"Confounder check: {round(top_l_cnt / n_grp * 100)}% of inspected units ({top_l_cnt}/{n_grp}) used {top_l}."
                )
            m_maint = [m for m in maint if m.machine_id == key]
            if m_maint:
                latest_m = sorted(m_maint, key=lambda x: x.maintenance_date)[-1]
                alt_explanations.append(
                    f"Latest maintenance note ({latest_m.maintenance_date}): {latest_m.notes}"
                )
            verification_steps.append(f"Run a verified control material lot on {label} and measure spindle runout.")
        elif dim == "shift":
            if data["machines"]:
                top_m, top_m_cnt = max(data["machines"].items(), key=lambda x: x[1])
                alt_explanations.append(
                    f"Confounder check: {round(top_m_cnt / n_grp * 100)}% of {label} units ran on {top_m}."
                )
            alt_explanations.append(
                "Shift concentration can reflect ambient shop-floor temperature, coolant degradation, or batch scheduling bias."
            )
            verification_steps.append("Compare tooling settings and coolant pressure logs across Day vs Night shifts.")
        elif dim == "machine_x_lot":
            alt_explanations.append(
                "Interaction spikes can arise either from additive material+machine stress or uncalibrated fixture clamping."
            )
            verification_steps.append("Use the AI Experiment Planner to run a 2x2 controlled cross-lot test.")
        else:
            alt_explanations.append("Differences across product families may reflect geometry complexity or tighter tolerances.")
            verification_steps.append("Review tolerance stack-up and fixture alignment for this product category.")

        findings.append(
            {
                "dimension": dim,
                "factor_id": key,
                "factor_label": label,
                "sample_size": n_grp,
                "defective_count": k_grp,
                "defect_rate_pct": round(grp_rate * 100.0, 1),
                "rest_of_plant_rate_pct": round(rest_rate * 100.0, 1),
                "baseline_rate_pct": round(baseline_rate * 100.0, 1),
                "confidence_interval_pct": [ci_low, ci_high],
                "relative_risk": round(float(rel_risk), 2),
                "odds_ratio": round(float(odds_ratio), 2),
                "haldane_corrected": haldane,
                "p_value": round(float(p_val), 6),
                "statistical_strength": strength,
                "strength_score": strength_score,
                "dominant_defect_modes": top_defect_str,
                "linked_batches": sorted(data["batches"]),
                "evidence_summary": (
                    f"{k_grp} of {n_grp} inspected parts defective ({grp_rate*100:.1f}%, 95% CI [{ci_low}%, {ci_high}%]) "
                    f"vs {rest_rate*100:.1f}% across the rest of the plant (RR {rel_risk:.2f}x, Fisher p={p_val:.4g})."
                ),
                "alternative_explanations": alt_explanations,
                "suggested_verification_steps": verification_steps,
            }
        )

    # Sort by statistical strength & p-value & defect rate
    findings.sort(key=lambda f: (f["strength_score"], -f["p_value"], f["defect_rate_pct"]), reverse=True)

    return {
        "factory_id": factory_id,
        "total_inspections_analyzed": total_n,
        "total_defects": total_def,
        "plant_baseline_defect_rate_pct": round(baseline_rate * 100.0, 1),
        "causation_notice": (
            "Statistical association highlights unusual defect concentrations and does NOT prove causation. "
            "Overlapping batches, machines, and shifts may act as confounders until tested via controlled inspection."
        ),
        "ranked_factors": findings,
        "low_sample_factors": low_sample_factors,
    }
