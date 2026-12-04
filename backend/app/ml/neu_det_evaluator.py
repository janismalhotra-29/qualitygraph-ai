"""Object detection evaluation engine: IoU matching, Precision, Recall, mAP@0.5, and Confusion Matrix."""

from __future__ import annotations

from typing import Any

import numpy as np

from app.ml.neu_det_dataset import NEU_DET_CLASSES


def compute_iou(box_a: list[float], box_b: list[float]) -> float:
    """Compute Intersection-over-Union for [xmin, ymin, xmax, ymax] boxes."""
    ax1, ay1, ax2, ay2 = box_a
    bx1, by1, bx2, by2 = box_b
    ix1 = max(ax1, bx1)
    iy1 = max(ay1, by1)
    ix2 = min(ax2, bx2)
    iy2 = min(ay2, by2)
    iw = max(0.0, ix2 - ix1)
    ih = max(0.0, iy2 - iy1)
    inter = iw * ih
    if inter <= 0.0:
        return 0.0
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - inter
    return float(inter / union) if union > 0.0 else 0.0


def _compute_ap_voc(recalls: np.ndarray, precisions: np.ndarray) -> float:
    """All-point interpolated Average Precision (VOC 2010+ standard)."""
    if len(recalls) == 0:
        return 0.0
    mrec = np.concatenate(([0.0], recalls, [1.0]))
    mpre = np.concatenate(([0.0], precisions, [0.0]))
    for i in range(len(mpre) - 2, -1, -1):
        mpre[i] = max(mpre[i], mpre[i + 1])
    idx = np.where(mrec[1:] != mrec[:-1])[0]
    return float(np.sum((mrec[idx + 1] - mrec[idx]) * mpre[idx + 1]))


def evaluate_detections(
    ground_truths: list[dict[str, Any]],
    predictions: list[dict[str, Any]],
    classes: tuple[str, ...] = NEU_DET_CLASSES,
    iou_threshold: float = 0.5,
) -> dict[str, Any]:
    """Evaluate object detections against ground-truth bounding boxes.

    Each item in ground_truths: {"image_id": str, "boxes": [{"class_id": int, "bbox_xyxy": [x1,y1,x2,y2]}]}
    Each item in predictions:   {"image_id": str, "boxes": [{"class_id": int, "confidence": float, "bbox_xyxy": [x1,y1,x2,y2]}]}
    """
    nc = len(classes)
    # Confusion matrix: rows = GT class (+1 for background FP), cols = Pred class (+1 for missed FN)
    cm = np.zeros((nc + 1, nc + 1), dtype=int)

    gt_by_img = {g["image_id"]: g["boxes"] for g in ground_truths}
    pred_by_img = {p["image_id"]: p["boxes"] for p in predictions}
    all_img_ids = sorted(set(gt_by_img.keys()) | set(pred_by_img.keys()))

    # Collect per-class detections across all images for AP@0.5
    per_class_preds: dict[int, list[tuple[str, float, list[float]]]] = {c: [] for c in range(nc)}
    per_class_gt_count: dict[int, int] = {c: 0 for c in range(nc)}
    gt_matched_flags: dict[tuple[str, int], list[bool]] = {}

    for img_id in all_img_ids:
        gts = gt_by_img.get(img_id, [])
        preds = sorted(pred_by_img.get(img_id, []), key=lambda b: b["confidence"], reverse=True)

        # Track per-class GT boxes for AP
        by_cls_gt: dict[int, list[list[float]]] = {c: [] for c in range(nc)}
        for g in gts:
            cid = int(g["class_id"])
            if 0 <= cid < nc:
                by_cls_gt[cid].append(g["bbox_xyxy"])
                per_class_gt_count[cid] += 1
        for cid, blist in by_cls_gt.items():
            gt_matched_flags[(img_id, cid)] = [False] * len(blist)

        for p in preds:
            pcid = int(p["class_id"])
            if 0 <= pcid < nc:
                per_class_preds[pcid].append((img_id, float(p["confidence"]), p["bbox_xyxy"]))

        # Image-level class-agnostic IoU matching for Confusion Matrix
        used_gt = [False] * len(gts)
        for p in preds:
            pcid = int(p["class_id"])
            best_iou = 0.0
            best_gi = -1
            for gi, g in enumerate(gts):
                if used_gt[gi]:
                    continue
                iou = compute_iou(p["bbox_xyxy"], g["bbox_xyxy"])
                if iou > best_iou:
                    best_iou = iou
                    best_gi = gi
            if best_gi >= 0 and best_iou >= iou_threshold:
                used_gt[best_gi] = True
                gcid = int(gts[best_gi]["class_id"])
                if 0 <= gcid < nc and 0 <= pcid < nc:
                    cm[gcid, pcid] += 1
            else:
                if 0 <= pcid < nc:
                    cm[nc, pcid] += 1  # Background FP

        for gi, g in enumerate(gts):
            if not used_gt[gi]:
                gcid = int(g["class_id"])
                if 0 <= gcid < nc:
                    cm[gcid, nc] += 1  # Missed FN

    per_class_metrics: dict[str, dict[str, Any]] = {}
    ap_values: list[float] = []
    total_tp = 0
    total_fp = 0
    total_fn = 0

    for cid, cname in enumerate(classes):
        preds_c = sorted(per_class_preds[cid], key=lambda x: x[1], reverse=True)
        n_gt = per_class_gt_count[cid]
        tp_arr = np.zeros(len(preds_c), dtype=np.float64)
        fp_arr = np.zeros(len(preds_c), dtype=np.float64)

        # Reset flags cleanly for exact per-class AP pass
        matched_map: dict[str, list[bool]] = {}
        for img_id in all_img_ids:
            matched_map[img_id] = [False] * sum(1 for g in gt_by_img.get(img_id, []) if int(g["class_id"]) == cid)

        for idx, (img_id, _conf, pbox) in enumerate(preds_c):
            gt_c_boxes = [g["bbox_xyxy"] for g in gt_by_img.get(img_id, []) if int(g["class_id"]) == cid]
            best_iou = 0.0
            best_j = -1
            for j, gbox in enumerate(gt_c_boxes):
                if matched_map[img_id][j]:
                    continue
                iou = compute_iou(pbox, gbox)
                if iou > best_iou:
                    best_iou = iou
                    best_j = j
            if best_j >= 0 and best_iou >= iou_threshold:
                matched_map[img_id][best_j] = True
                tp_arr[idx] = 1.0
            else:
                fp_arr[idx] = 1.0

        tp_cum = np.cumsum(tp_arr)
        fp_cum = np.cumsum(fp_arr)
        recalls = tp_cum / max(n_gt, 1)
        precisions = tp_cum / np.maximum(tp_cum + fp_cum, 1e-9)
        ap50 = _compute_ap_voc(recalls, precisions) if n_gt > 0 else 0.0
        if n_gt > 0:
            ap_values.append(ap50)

        cls_tp = int(np.sum(tp_arr))
        cls_fp = int(np.sum(fp_arr))
        cls_fn = max(0, n_gt - cls_tp)
        total_tp += cls_tp
        total_fp += cls_fp
        total_fn += cls_fn

        prec = cls_tp / max(cls_tp + cls_fp, 1)
        rec = cls_tp / max(n_gt, 1)
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
        per_class_metrics[cname] = {
            "support_boxes": n_gt,
            "tp": cls_tp,
            "fp": cls_fp,
            "fn": cls_fn,
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1": round(f1, 4),
            "ap50": round(ap50, 4),
        }

    overall_precision = total_tp / max(total_tp + total_fp, 1)
    overall_recall = total_tp / max(total_tp + total_fn, 1)
    overall_f1 = (
        (2 * overall_precision * overall_recall / (overall_precision + overall_recall))
        if (overall_precision + overall_recall) > 0
        else 0.0
    )
    map50 = float(np.mean(ap_values)) if ap_values else 0.0

    # Calculate mAP@0.5:0.95 across IoU thresholds 0.50..0.95 step 0.05 when evaluating at primary iou_threshold==0.5
    map_50_95 = None
    if abs(iou_threshold - 0.5) < 1e-6:
        iou_aps = [map50]
        for thr in np.arange(0.55, 0.96, 0.05):
            sub = evaluate_detections(ground_truths, predictions, classes=classes, iou_threshold=round(float(thr), 2))
            iou_aps.append(sub["map_50"])
        map_50_95 = round(float(np.mean(iou_aps)), 4)

    return {
        "iou_threshold": iou_threshold,
        "images_evaluated": len(all_img_ids),
        "overall_precision": round(overall_precision, 4),
        "overall_recall": round(overall_recall, 4),
        "overall_f1": round(overall_f1, 4),
        "map_50": round(map50, 4),
        "map_50_95": map_50_95,
        "per_class": per_class_metrics,
        "confusion_matrix_labels": list(classes) + ["background_or_missed"],
        "confusion_matrix": cm.tolist(),
    }
