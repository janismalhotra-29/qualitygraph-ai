"""Training and evaluation pipeline for the separately versioned NEU-DET object detector."""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core.config import settings
from app.ml.neu_det_dataset import (
    NEU_DET_CLASSES,
    NEU_DET_TO_APP_MAPPING,
    inspect_neu_det_directory,
    prepare_yolo_splits,
)
from app.ml.neu_det_evaluator import evaluate_detections


def check_training_readiness(dataset_dir: Path | None = None) -> dict[str, Any]:
    """Check whether NEU-DET images/annotations and PyTorch/Ultralytics runtime are available."""
    target_dir = dataset_dir or settings.NEU_DET_DIR
    audit = inspect_neu_det_directory(target_dir)

    missing_packages = []
    for pkg in ("torch", "ultralytics"):
        try:
            __import__(pkg)
        except ImportError:
            missing_packages.append(pkg)

    blockers = []
    if not audit["available"]:
        blockers.append(audit.get("reason", "NEU-DET dataset is not present locally."))
    if missing_packages:
        blockers.append(
            f"Training dependencies not installed in environment: {', '.join(missing_packages)}."
        )

    onnx_ready = settings.NEU_DET_ONNX_PATH.exists() and settings.NEU_DET_META_PATH.exists()
    return {
        "dataset_available": audit["available"],
        "dataset_dir": str(target_dir),
        "dataset_summary": {k: v for k, v in audit.items() if k != "records"},
        "missing_training_packages": missing_packages,
        "onnx_model_ready": onnx_ready,
        "onnx_model_path": str(settings.NEU_DET_ONNX_PATH),
        "ready_to_train": len(blockers) == 0,
        "blockers": blockers,
    }


def train_neu_det_detector(
    dataset_dir: Path,
    output_dir: Path,
    epochs: int = 40,
    imgsz: int = 320,
    batch: int = 16,
    seed: int = 42,
) -> dict[str, Any]:
    """Train YOLOv8n on NEU-DET, export ONNX, evaluate on held-out test set, and save provenance."""
    readiness = check_training_readiness(dataset_dir)
    if not readiness["ready_to_train"]:
        raise RuntimeError("Cannot train NEU-DET detector: " + " | ".join(readiness["blockers"]))

    from ultralytics import YOLO  # type: ignore

    splits_dir = output_dir / "neu_det_yolo_splits"
    manifest = prepare_yolo_splits(dataset_dir, splits_dir, seed=seed)

    model = YOLO("yolov8n.pt")
    model.train(
        data=str(splits_dir / "data.yaml"),
        epochs=epochs,
        imgsz=imgsz,
        batch=batch,
        seed=seed,
        deterministic=True,
        project=str(output_dir / "runs"),
        name="neu_det_yolov8n",
        exist_ok=True,
    )

    best_pt = output_dir / "runs" / "neu_det_yolov8n" / "weights" / "best.pt"
    best_model = YOLO(str(best_pt))
    onnx_exported = best_model.export(format="onnx", imgsz=imgsz, simplify=True)

    # Copy exported ONNX to configured settings.NEU_DET_ONNX_PATH
    settings.NEU_DET_ONNX_PATH.parent.mkdir(parents=True, exist_ok=True)
    Path(onnx_exported).replace(settings.NEU_DET_ONNX_PATH)

    # Held-out test evaluation using our deterministic evaluator
    ground_truths = []
    predictions = []
    for rec in manifest["test_records"]:
        img_path = Path(rec["image_path"])
        ground_truths.append({"image_id": img_path.stem, "boxes": rec["objects"]})
        preds_out = best_model.predict(str(img_path), imgsz=imgsz, conf=0.25, iou=0.5, verbose=False)
        boxes_pred = []
        if preds_out and preds_out[0].boxes is not None:
            for b in preds_out[0].boxes:
                boxes_pred.append(
                    {
                        "class_id": int(b.cls.item()),
                        "confidence": float(b.conf.item()),
                        "bbox_xyxy": [float(v) for v in b.xyxy[0].tolist()],
                    }
                )
        predictions.append({"image_id": img_path.stem, "boxes": boxes_pred})

    eval_report = evaluate_detections(ground_truths, predictions, classes=NEU_DET_CLASSES, iou_threshold=0.5)
    provenance = {
        "model_version": "NEU-DET-YOLOv8n-ONNX-v1.0",
        "architecture": "YOLOv8n (Ultralytics -> ONNX Runtime)",
        "dataset": "NEU Surface Defect Database (Song & Yan 2013)",
        "classes": list(NEU_DET_CLASSES),
        "documented_app_mapping": NEU_DET_TO_APP_MAPPING,
        "training_config": {"epochs": epochs, "imgsz": imgsz, "batch": batch, "seed": seed, "deterministic": True},
        "splits": manifest["splits"],
        "evaluation_test_split": eval_report,
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "onnx_path": str(settings.NEU_DET_ONNX_PATH),
    }
    settings.NEU_DET_META_PATH.write_text(json.dumps(provenance, indent=2), encoding="utf-8")
    return provenance


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train and evaluate QUALITYGRAPH AI NEU-DET detector")
    parser.add_argument("--data-dir", type=Path, default=settings.NEU_DET_DIR)
    parser.add_argument("--out-dir", type=Path, default=settings.DATA_DIR / "neu_det_artifacts")
    parser.add_argument("--epochs", type=int, default=40)
    parser.add_argument("--imgsz", type=int, default=320)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    status = check_training_readiness(args.data_dir)
    if not status["ready_to_train"]:
        print(json.dumps(status, indent=2))
        raise SystemExit(1)
    result = train_neu_det_detector(args.data_dir, args.out_dir, epochs=args.epochs, imgsz=args.imgsz, seed=args.seed)
    print(json.dumps(result, indent=2))
