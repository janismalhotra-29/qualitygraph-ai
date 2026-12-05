"""CPU-safe training and evaluation pipeline for the separately versioned NEU-DET object detector."""

from __future__ import annotations

import argparse
import gc
import importlib.util
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import psutil
from PIL import Image, ImageDraw

from app.core.config import settings
from app.ml.neu_det_dataset import (
    NEU_DET_CLASSES,
    NEU_DET_TO_APP_MAPPING,
    inspect_neu_det_directory,
    prepare_yolo_splits,
)
from app.ml.neu_det_evaluator import evaluate_detections


def check_training_readiness(dataset_dir: Path | None = None, quick: bool = False) -> dict[str, Any]:
    """Check whether NEU-DET training is enabled and local prerequisites are available."""
    target_dir = dataset_dir or settings.NEU_DET_DIR
    vm = psutil.virtual_memory()
    hardware = {
        "cpu_cores": os.cpu_count(),
        "total_ram_gb": round(vm.total / (1024**3), 2),
        "available_ram_gb": round(vm.available / (1024**3), 2),
    }

    if settings.LAPTOP_SAFE_MODE or not settings.TRAINING_ENABLED:
        return {
            "laptop_safe_mode": settings.LAPTOP_SAFE_MODE,
            "training_enabled": settings.TRAINING_ENABLED,
            "training_disabled": True,
            "dataset_available": False,
            "dataset_dir": str(target_dir),
            "dataset_summary": {
                "available": False,
                "dataset_dir": str(target_dir),
                "reason": "Model training is disabled in Laptop Safe Mode (LAPTOP_SAFE_MODE=true, TRAINING_ENABLED=false).",
                "classes": list(NEU_DET_CLASSES),
            },
            "missing_training_packages": [],
            "hardware": hardware,
            "onnx_model_ready": False,
            "onnx_model_path": str(settings.NEU_DET_ONNX_PATH),
            "ready_to_train": False,
            "blockers": [
                "All model training is disabled in Laptop Safe Mode (LAPTOP_SAFE_MODE=true, TRAINING_ENABLED=false)."
            ],
        }

    audit = inspect_neu_det_directory(target_dir, quick=quick)

    missing_packages = []
    for pkg in ("torch", "ultralytics"):
        if importlib.util.find_spec(pkg) is None:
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
        "laptop_safe_mode": settings.LAPTOP_SAFE_MODE,
        "training_enabled": settings.TRAINING_ENABLED,
        "training_disabled": False,
        "dataset_available": audit["available"],
        "dataset_dir": str(target_dir),
        "dataset_summary": {k: v for k, v in audit.items() if k != "records"},
        "missing_training_packages": missing_packages,
        "hardware": hardware,
        "onnx_model_ready": onnx_ready,
        "onnx_model_path": str(settings.NEU_DET_ONNX_PATH),
        "ready_to_train": len(blockers) == 0,
        "blockers": blockers,
    }


def _save_eval_sample_previews(
    ground_truths: list[dict[str, Any]],
    predictions: list[dict[str, Any]],
    image_map: dict[str, str],
    out_dir: Path,
    limit: int = 8,
) -> list[str]:
    """Save held-out test sample images showing GT (green) vs Predicted (red) bounding boxes."""
    out_dir.mkdir(parents=True, exist_ok=True)
    gt_map = {g["image_id"]: g["boxes"] for g in ground_truths}
    pred_map = {p["image_id"]: p["boxes"] for p in predictions}
    saved: list[str] = []

    for img_id in list(image_map.keys())[:limit]:
        img_path = Path(image_map[img_id])
        if not img_path.exists():
            continue
        im = Image.open(img_path).convert("RGB")
        draw = ImageDraw.Draw(im)
        for g in gt_map.get(img_id, []):
            x1, y1, x2, y2 = g["bbox_xyxy"]
            draw.rectangle([x1, y1, x2, y2], outline=(34, 197, 94), width=2)
        for p in pred_map.get(img_id, []):
            x1, y1, x2, y2 = p["bbox_xyxy"]
            lbl = f"{NEU_DET_CLASSES[p['class_id']]} {p['confidence']:.2f}"
            draw.rectangle([x1, y1, x2, y2], outline=(239, 68, 68), width=2)
            draw.text((max(2, x1), max(2, y1 - 11)), lbl, fill=(239, 68, 68))
        out_p = out_dir / f"eval_{img_path.stem}.png"
        im.save(out_p, format="PNG")
        saved.append(str(out_p))
    return saved


def train_neu_det_detector(
    dataset_dir: Path,
    output_dir: Path,
    epochs: int = 10,
    imgsz: int = 224,
    batch: int = 2,
    workers: int = 0,
    patience: int = 4,
    seed: int = 42,
    device: str = "cpu",
    cache: bool = False,
    resume: bool = False,
    smoke_test: bool = False,
    run_name: str = "neu_det_yolov8n",
    max_per_class: int | None = 30,
    threads: int = 2,
) -> dict[str, Any]:
    """Train YOLOv8n gently on low-data subsets for CPU laptops without hanging the OS."""
    if settings.LAPTOP_SAFE_MODE or not settings.TRAINING_ENABLED:
        raise RuntimeError(
            "Model training is disabled in Laptop Safe Mode (LAPTOP_SAFE_MODE=true, TRAINING_ENABLED=false). "
            "PyTorch/Ultralytics training will not execute."
        )
    readiness = check_training_readiness(dataset_dir)
    if not readiness["ready_to_train"]:
        raise RuntimeError("Cannot train NEU-DET detector: " + " | ".join(readiness["blockers"]))

    # Cap BLAS/OpenMP/PyTorch threads BEFORE importing torch/ultralytics so 12-core laptops stay responsive
    safe_threads = max(1, min(threads, os.cpu_count() or 2))
    for env_var in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS", "NUMEXPR_NUM_THREADS"):
        os.environ[env_var] = str(safe_threads)
    yolo_cfg_dir = output_dir / ".ultralytics"
    yolo_cfg_dir.mkdir(parents=True, exist_ok=True)
    os.environ.setdefault("YOLO_CONFIG_DIR", str(yolo_cfg_dir.resolve()))

    proc = psutil.Process(os.getpid())
    if os.name == "nt" and hasattr(psutil, "BELOW_NORMAL_PRIORITY_CLASS"):
        try:
            proc.nice(psutil.BELOW_NORMAL_PRIORITY_CLASS)
        except Exception:
            pass

    from ultralytics import YOLO  # type: ignore
    import torch  # type: ignore

    torch.set_num_threads(safe_threads)
    try:
        torch.set_num_interop_threads(1)
    except RuntimeError:
        pass

    eff_max_per_class = max_per_class if (max_per_class is not None and max_per_class > 0) else None
    splits_dir = output_dir / "neu_det_yolo_splits"
    manifest_path = splits_dir / "split_manifest.json"
    if resume and manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        manifest = prepare_yolo_splits(dataset_dir, splits_dir, seed=seed, max_per_class=eff_max_per_class)

    effective_epochs = 2 if smoke_test else epochs
    run_dir = output_dir / "runs" / run_name
    last_ckpt = run_dir / "weights" / "last.pt"

    if resume and last_ckpt.exists():
        model = YOLO(str(last_ckpt))
    else:
        model = YOLO("yolov8n.pt")

    t0 = time.perf_counter()
    ram_before_mb = round(proc.memory_info().rss / (1024**2), 1)

    model.train(
        data=str(splits_dir / "data.yaml"),
        epochs=effective_epochs,
        imgsz=imgsz,
        batch=batch,
        workers=workers,
        cache=cache,
        patience=patience,
        device=device,
        seed=seed,
        deterministic=True,
        save_period=5,
        resume=bool(resume and last_ckpt.exists()),
        project=str(output_dir / "runs"),
        name=run_name,
        exist_ok=True,
        amp=False,
        plots=False,
    )
    gc.collect()

    duration_sec = round(time.perf_counter() - t0, 2)
    ram_after_mb = round(proc.memory_info().rss / (1024**2), 1)
    sys_avail_gb = round(psutil.virtual_memory().available / (1024**3), 2)

    if smoke_test:
        return {
            "mode": "smoke_test",
            "epochs_completed": effective_epochs,
            "duration_seconds": duration_sec,
            "device": device,
            "batch": batch,
            "imgsz": imgsz,
            "workers": workers,
            "threads": safe_threads,
            "max_per_class": eff_max_per_class,
            "cache": cache,
            "process_rss_before_mb": ram_before_mb,
            "process_rss_after_mb": ram_after_mb,
            "system_available_ram_gb": sys_avail_gb,
            "last_checkpoint": str(last_ckpt),
            "splits": manifest["splits"],
        }

    best_pt = run_dir / "weights" / "best.pt"
    if not best_pt.exists():
        best_pt = last_ckpt
    best_model = YOLO(str(best_pt))
    onnx_exported = best_model.export(format="onnx", imgsz=imgsz, simplify=True, device="cpu")

    settings.NEU_DET_ONNX_PATH.parent.mkdir(parents=True, exist_ok=True)
    Path(onnx_exported).replace(settings.NEU_DET_ONNX_PATH)

    # Held-out test evaluation using deterministic IoU/mAP evaluator
    ground_truths = []
    predictions = []
    image_map: dict[str, str] = {}
    for rec in manifest["test_records"]:
        img_path = Path(rec["image_path"])
        image_map[img_path.stem] = str(img_path)
        ground_truths.append({"image_id": img_path.stem, "boxes": rec["objects"]})
        preds_out = best_model.predict(str(img_path), imgsz=imgsz, conf=0.25, iou=0.5, device="cpu", verbose=False)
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
    eval_previews = _save_eval_sample_previews(
        ground_truths,
        predictions,
        image_map,
        output_dir / "eval_previews",
        limit=10,
    )

    backend_root = settings.DATA_DIR.parent

    def _rel_path(p: Path | str) -> str:
        pp = Path(p)
        try:
            return pp.resolve().relative_to(backend_root.resolve()).as_posix()
        except ValueError:
            return pp.name

    provenance = {
        "model_version": "NEU-DET-YOLOv8n-ONNX-v1.0",
        "architecture": "YOLOv8n (Ultralytics pretrained yolov8n.pt -> ONNX Runtime)",
        "pretrained_weights_source": "Ultralytics official YOLOv8n COCO pretrained checkpoint (yolov8n.pt)",
        "dataset": "NEU Surface Defect Database (Song & Yan 2013)",
        "classes": list(NEU_DET_CLASSES),
        "documented_app_mapping": NEU_DET_TO_APP_MAPPING,
        "training_config": {
            "epochs": epochs,
            "imgsz": imgsz,
            "batch": batch,
            "workers": workers,
            "threads": safe_threads,
            "max_per_class": eff_max_per_class,
            "cache": cache,
            "patience": patience,
            "device": device,
            "seed": seed,
            "deterministic": True,
        },
        "training_duration_seconds": duration_sec,
        "process_rss_after_mb": ram_after_mb,
        "splits": manifest["splits"],
        "evaluation_test_split": eval_report,
        "eval_preview_images": [_rel_path(p) for p in eval_previews],
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "onnx_path": _rel_path(settings.NEU_DET_ONNX_PATH),
    }
    settings.NEU_DET_META_PATH.write_text(json.dumps(provenance, indent=2) + "\n", encoding="utf-8")
    return provenance


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train and evaluate QUALITYGRAPH AI NEU-DET detector")
    parser.add_argument("--data-dir", type=Path, default=settings.NEU_DET_DIR)
    parser.add_argument("--out-dir", type=Path, default=settings.DATA_DIR / "neu_det_artifacts")
    parser.add_argument("--epochs", type=int, default=10)
    parser.add_argument("--imgsz", type=int, default=224)
    parser.add_argument("--batch", type=int, default=2)
    parser.add_argument("--workers", type=int, default=0)
    parser.add_argument("--threads", type=int, default=2)
    parser.add_argument("--patience", type=int, default=4)
    parser.add_argument("--max-per-class", type=int, default=30, help="Max samples per class (0 = full dataset)")
    parser.add_argument("--full-dataset", action="store_true", help="Override --max-per-class to train on full dataset")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--device", type=str, default="cpu")
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--smoke-test", action="store_true")
    args = parser.parse_args()

    if settings.LAPTOP_SAFE_MODE or not settings.TRAINING_ENABLED:
        print(
            json.dumps(
                {
                    "status": "disabled",
                    "laptop_safe_mode": settings.LAPTOP_SAFE_MODE,
                    "training_enabled": settings.TRAINING_ENABLED,
                    "message": "Model training is disabled in Laptop Safe Mode. Use pre-saved synthetic inference only.",
                },
                indent=2,
            )
        )
        raise SystemExit(1)

    status = check_training_readiness(args.data_dir, quick=True)
    if not status["ready_to_train"]:
        print(json.dumps(status, indent=2))
        raise SystemExit(1)

    max_pc = None if (args.full_dataset or args.max_per_class <= 0) else args.max_per_class
    result = train_neu_det_detector(
        args.data_dir,
        args.out_dir,
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        workers=args.workers,
        patience=args.patience,
        seed=args.seed,
        device=args.device,
        cache=False,
        resume=args.resume,
        smoke_test=args.smoke_test,
        max_per_class=max_pc,
        threads=args.threads,
    )
    print(json.dumps(result, indent=2))
