"""Defect DNA Intelligence: structured visual fingerprinting and similarity matching."""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.models import (
    DefectFingerprint,
    InspectionRecord,
    Machine,
    MaterialLot,
    ProductionBatch,
    Supplier,
)
from app.services.vision_service import extract_surface_features


def _resolve_image_path(image_url: str | None) -> Path | None:
    if not image_url:
        return None
    name = Path(image_url).name
    if "/demo/" in image_url:
        p = settings.DEMO_IMG_DIR / name
        return p if p.exists() else None
    if "/uploads/" in image_url:
        p = settings.UPLOAD_DIR / name
        return p if p.exists() else None
    return None


def _build_lineage_map(db: Session, factory_id: str) -> dict[str, dict[str, Any]]:
    batches = {b.id: b for b in db.query(ProductionBatch).filter(ProductionBatch.factory_id == factory_id).all()}
    lots = {l.id: l for l in db.query(MaterialLot).filter(MaterialLot.factory_id == factory_id).all()}
    suppliers = {s.id: s for s in db.query(Supplier).filter(Supplier.factory_id == factory_id).all()}
    machines = {m.id: m for m in db.query(Machine).filter(Machine.factory_id == factory_id).all()}

    out: dict[str, dict[str, Any]] = {}
    for bid, b in batches.items():
        lot = lots.get(b.material_lot_id)
        sup = suppliers.get(lot.supplier_id) if lot else None
        mch = machines.get(b.machine_id)
        out[bid] = {
            "batch_id": b.id,
            "batch_code": b.batch_code,
            "product_name": b.product_name,
            "production_date": b.production_date,
            "shift": b.shift,
            "dispatch_status": b.dispatch_status,
            "investigation_status": b.investigation_status,
            "material_lot_id": lot.id if lot else None,
            "material_lot_code": lot.lot_code if lot else "Unknown",
            "supplier_id": sup.id if sup else None,
            "supplier_name": sup.name if sup else "Unknown",
            "machine_id": mch.id if mch else None,
            "machine_code": mch.machine_code if mch else "Unknown",
            "machine_name": mch.name if mch else "Unknown",
        }
    return out


def generate_or_get_fingerprint(db: Session, inspection: InspectionRecord) -> DefectFingerprint:
    """Extract and store a structured DefectFingerprint from an InspectionRecord and its image."""
    existing = (
        db.query(DefectFingerprint)
        .filter(DefectFingerprint.inspection_id == inspection.id)
        .first()
    )
    if existing:
        return existing

    boxes = []
    if inspection.bbox_json:
        try:
            boxes = json.loads(inspection.bbox_json)
        except Exception:
            boxes = []

    img_path = _resolve_image_path(inspection.image_path)
    if img_path is not None:
        with Image.open(img_path) as raw_img:
            img = raw_img.convert("RGB")
            img_w, img_h = img.size
            feats, signals, _ = extract_surface_features(img)
        feat_vec = [round(float(v), 5) for v in feats.tolist()]
        defect_area_ratio = round(float(signals["surface_anomaly_area_pct"]) / 100.0, 4)
        elongation = float(signals["max_elongation_ratio"])
        edge_sharpness = float(signals["edge_sharpness_ratio"])
        anisotropy = float(signals["directional_anisotropy"])
        chroma_spread = round(float(feats[18]), 3)
        texture_desc = {
            "global_intensity_std": round(float(feats[0]), 3),
            "mean_residual_deviation": round(float(feats[1]), 3),
            "residual_p95": round(float(feats[2]), 3),
            "residual_p99": round(float(feats[3]), 3),
            "residual_skewness": round(float(feats[4]), 3),
            "peak_gradient_intensity": signals["peak_gradient_intensity"],
            "detected_cluster_count": signals["detected_cluster_count"],
            "spatial_peak_ratio": round(float(feats[19]), 3),
            "has_image_embedding": True,
        }
    else:
        img_w, img_h = 320, 240
        feat_vec = []
        defect_area_ratio = 0.0
        elongation = 1.0
        edge_sharpness = 0.0
        anisotropy = 0.0
        chroma_spread = 0.0
        texture_desc = {"has_image_embedding": False}

    # Bounding box geometry
    if boxes:
        primary = boxes[0]
        bw = max(1, int(primary.get("width", 1)))
        bh = max(1, int(primary.get("height", 1)))
        bx = int(primary.get("x", 0))
        by = int(primary.get("y", 0))
        loc_x = round(((bx + bw / 2.0) / max(img_w, 1)) * 100.0, 1)
        loc_y = round(((by + bh / 2.0) / max(img_h, 1)) * 100.0, 1)
        aspect_ratio = round(max(bw, bh) / max(min(bw, bh), 1), 2)
        if defect_area_ratio == 0.0:
            total_box_area = sum(max(1, int(b.get("width", 1))) * max(1, int(b.get("height", 1))) for b in boxes)
            defect_area_ratio = round(total_box_area / max(img_w * img_h, 1), 4)
    else:
        loc_x = None
        loc_y = None
        aspect_ratio = 1.0

    fp = DefectFingerprint(
        id=f"dna_{uuid.uuid4().hex[:10]}",
        factory_id=inspection.factory_id,
        inspection_id=inspection.id,
        product_code=inspection.product_code,
        batch_id=inspection.batch_id,
        defect_category=inspection.defect_category,
        bbox_json=json.dumps(boxes),
        location_x_pct=loc_x,
        location_y_pct=loc_y,
        defect_area_ratio=defect_area_ratio,
        aspect_ratio=aspect_ratio,
        elongation=round(elongation, 2),
        edge_sharpness=round(edge_sharpness, 2),
        directional_anisotropy=round(anisotropy, 3),
        chroma_spread=chroma_spread,
        texture_descriptors_json=json.dumps(texture_desc),
        feature_vector_json=json.dumps(feat_vec),
        model_version=inspection.model_version,
        inspection_timestamp=inspection.inspection_date,
    )
    db.add(fp)
    db.commit()
    db.refresh(fp)
    return fp


def ensure_factory_fingerprints(db: Session, factory_id: str) -> list[DefectFingerprint]:
    """Ensure every defective (and sampled) inspection in a factory has a DefectFingerprint."""
    inspections = (
        db.query(InspectionRecord)
        .filter(InspectionRecord.factory_id == factory_id, InspectionRecord.is_defective.is_(True))
        .all()
    )
    existing_ids = {
        row[0]
        for row in db.query(DefectFingerprint.inspection_id)
        .filter(DefectFingerprint.factory_id == factory_id)
        .all()
    }
    for insp in inspections:
        if insp.id not in existing_ids:
            generate_or_get_fingerprint(db, insp)
    return (
        db.query(DefectFingerprint)
        .filter(DefectFingerprint.factory_id == factory_id)
        .order_by(DefectFingerprint.inspection_timestamp.desc())
        .all()
    )


def serialize_fingerprint(
    fp: DefectFingerprint,
    insp: InspectionRecord | None,
    lineage: dict[str, Any] | None,
) -> dict[str, Any]:
    return {
        "id": fp.id,
        "factory_id": fp.factory_id,
        "inspection_id": fp.inspection_id,
        "product_code": fp.product_code,
        "batch_id": fp.batch_id,
        "defect_category": fp.defect_category,
        "bboxes": json.loads(fp.bbox_json or "[]"),
        "location_x_pct": fp.location_x_pct,
        "location_y_pct": fp.location_y_pct,
        "defect_area_pct": round(fp.defect_area_ratio * 100.0, 2),
        "aspect_ratio": fp.aspect_ratio,
        "elongation": fp.elongation,
        "edge_sharpness": fp.edge_sharpness,
        "directional_anisotropy": fp.directional_anisotropy,
        "chroma_spread": fp.chroma_spread,
        "texture_descriptors": json.loads(fp.texture_descriptors_json or "{}"),
        "embedding_dim": len(json.loads(fp.feature_vector_json or "[]")),
        "descriptor_type": "handcrafted_20d_morphological",
        "has_learned_embedding": False,
        "has_image_descriptors": len(json.loads(fp.feature_vector_json or "[]")) > 0,
        "model_version": fp.model_version,
        "inspection_timestamp": fp.inspection_timestamp,
        "confidence": insp.confidence if insp else None,
        "prediction_source": insp.prediction_source if insp else "unknown",
        "image_path": insp.image_path if insp else None,
        "overlay_path": insp.overlay_path if insp else None,
        "lineage": lineage,
    }


def list_factory_defect_dna(db: Session, factory_id: str) -> list[dict[str, Any]]:
    fps = ensure_factory_fingerprints(db, factory_id)
    insp_map = {
        i.id: i
        for i in db.query(InspectionRecord).filter(InspectionRecord.factory_id == factory_id).all()
    }
    lineage_map = _build_lineage_map(db, factory_id)
    return [serialize_fingerprint(fp, insp_map.get(fp.inspection_id), lineage_map.get(fp.batch_id)) for fp in fps]


def find_similar_defects(
    db: Session,
    factory_id: str,
    inspection_id: str,
    top_k: int = 8,
) -> dict[str, Any]:
    """Find visually similar defects within the same factory using standardized descriptor cosine similarity."""
    target_insp = (
        db.query(InspectionRecord)
        .filter(InspectionRecord.id == inspection_id, InspectionRecord.factory_id == factory_id)
        .first()
    )
    if not target_insp:
        raise ValueError(f"Inspection '{inspection_id}' not found in factory '{factory_id}'.")

    fps = ensure_factory_fingerprints(db, factory_id)
    target_fp = next((f for f in fps if f.inspection_id == inspection_id), None)
    if not target_fp:
        target_fp = generate_or_get_fingerprint(db, target_insp)
        fps.append(target_fp)

    insp_map = {
        i.id: i
        for i in db.query(InspectionRecord).filter(InspectionRecord.factory_id == factory_id).all()
    }
    lineage_map = _build_lineage_map(db, factory_id)

    # Build z-score normalization matrix across factory fingerprints with valid visual embeddings
    vectors: dict[str, np.ndarray] = {}
    for f in fps:
        raw_v = json.loads(f.feature_vector_json or "[]")
        if raw_v:
            vectors[f.inspection_id] = np.array(raw_v, dtype=np.float32)

    target_vec = vectors.get(target_fp.inspection_id)
    if target_vec is not None and len(vectors) >= 2:
        mat = np.vstack(list(vectors.values()))
        mean_v = np.mean(mat, axis=0)
        std_v = np.where(np.std(mat, axis=0) > 1e-5, np.std(mat, axis=0), 1.0)
        norm_vectors = {k: (v - mean_v) / std_v for k, v in vectors.items()}
    else:
        norm_vectors = vectors

    target_lineage = lineage_map.get(target_fp.batch_id, {})
    matches: list[dict[str, Any]] = []

    for f in fps:
        if f.inspection_id == target_fp.inspection_id:
            continue
        cand_vec = norm_vectors.get(f.inspection_id)
        if target_vec is None or cand_vec is None:
            continue

        t_norm = norm_vectors[target_fp.inspection_id]
        denom = float(np.linalg.norm(t_norm) * np.linalg.norm(cand_vec))
        cos_sim = float(np.dot(t_norm, cand_vec) / denom) if denom > 1e-8 else 0.0
        # Map cosine [-1, 1] -> [0, 1] and penalize extreme area/aspect divergence gently
        visual_score = max(0.0, min(1.0, (cos_sim + 1.0) / 2.0))
        area_diff = abs(target_fp.defect_area_ratio - f.defect_area_ratio)
        aspect_diff = abs(target_fp.aspect_ratio - f.aspect_ratio) / max(target_fp.aspect_ratio, f.aspect_ratio, 1.0)
        same_cat = f.defect_category == target_fp.defect_category
        raw_sim = (0.82 * visual_score + 0.10 * (1.0 - min(1.0, area_diff * 5.0)) + 0.08 * (1.0 - aspect_diff)) * 100.0
        # Prevent distinct defect categories from being treated as identical matches
        if not same_cat:
            raw_sim = min(raw_sim * 0.80, 79.9)
        similarity_pct = round(max(0.0, min(99.9, raw_sim)), 1)

        cand_lineage = lineage_map.get(f.batch_id, {})
        same_batch = f.batch_id == target_fp.batch_id
        same_lot = bool(target_lineage.get("material_lot_id") and target_lineage.get("material_lot_id") == cand_lineage.get("material_lot_id"))
        same_machine = bool(target_lineage.get("machine_id") and target_lineage.get("machine_id") == cand_lineage.get("machine_id"))

        matches.append(
            {
                "similarity_pct": similarity_pct,
                "same_defect_category": same_cat,
                "cross_category_warning": (
                    None
                    if same_cat
                    else f"Different defect categories ({target_fp.defect_category} vs {f.defect_category}) — similarity capped; not treated as identical."
                ),
                "same_batch": same_batch,
                "same_material_lot": same_lot,
                "same_machine": same_machine,
                "area_delta_pct": round((f.defect_area_ratio - target_fp.defect_area_ratio) * 100.0, 2),
                "aspect_ratio_delta": round(f.aspect_ratio - target_fp.aspect_ratio, 2),
                "fingerprint": serialize_fingerprint(f, insp_map.get(f.inspection_id), cand_lineage),
            }
        )

    # Prioritize category match + visual similarity, then distinct batches so cross-batch patterns stand out
    matches.sort(key=lambda m: (m["same_defect_category"], m["similarity_pct"], not m["same_batch"]), reverse=True)
    top_matches = matches[:top_k]
    other_batches_count = len({m["fingerprint"]["batch_id"] for m in top_matches if not m["same_batch"]})

    return {
        "factory_id": factory_id,
        "has_image_descriptors": target_vec is not None,
        "descriptor_type": "handcrafted_20d_morphological",
        "has_learned_embedding": False,
        "target": serialize_fingerprint(target_fp, target_insp, target_lineage),
        "similar_defects": top_matches,
        "other_batches_matched": other_batches_count,
        "epistemic_notice": (
            "Visual similarity compares handcrafted 20-D morphological, gradient, and texture descriptors (not deep learned embeddings). "
            "Matching visual patterns across batches does NOT prove a shared production root cause; "
            "confirm material lot, machine, and shift statistics in Root-Cause Lab."
        ),
    }
