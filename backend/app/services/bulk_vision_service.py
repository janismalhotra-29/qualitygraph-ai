"""Safe ZIP upload extraction and validation for Bulk External Testing."""

from __future__ import annotations

import csv
import io
import json
import stat
import time
import uuid
import zipfile
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import Any

from PIL import Image

from app.core.config import settings
from app.ml.neu_det_dataset import NEU_DET_CLASSES
from app.services.utils import sanitize_csv_cell
from app.services.vision_service import vision_service

ALLOWED_BULK_EXTENSIONS = {".jpg", ".jpeg", ".png"}
MAX_BULK_ZIP_BYTES = 50 * 1024 * 1024  # 50 MB
MAX_BULK_UNCOMPRESSED_BYTES = 150 * 1024 * 1024  # 150 MB
MAX_BULK_FILES = 500


@dataclass
class ValidatedBulkImage:
    """In-memory validated image extracted safely from an uploaded ZIP archive."""

    filename: str
    relative_path: str
    width: int
    height: int
    ground_truth: str | None
    image: Image.Image


def _is_unsafe_zip_member(raw_name: str, external_attr: int) -> bool:
    """Reject path traversal, absolute paths, drive letters, null bytes, and symlinks."""
    if not raw_name or "\x00" in raw_name:
        return True
    normalized = raw_name.replace("\\", "/")
    if normalized.startswith("/") or (len(normalized) >= 2 and normalized[1] == ":"):
        return True
    parts = PurePosixPath(normalized).parts
    if ".." in parts:
        return True
    mode = (external_attr >> 16) & 0o170000
    if mode == stat.S_IFLNK:
        return True
    return False


def _read_zip_member_bounded(zf: zipfile.ZipFile, info: zipfile.ZipInfo, remaining_budget: int) -> bytes:
    """Read a ZIP entry in chunks while enforcing actual decompressed byte limits."""
    chunks: list[bytes] = []
    read_total = 0
    with zf.open(info, "r") as member_fp:
        while True:
            chunk = member_fp.read(65536)
            if not chunk:
                break
            read_total += len(chunk)
            if read_total > remaining_budget:
                raise ValueError("ZIP uncompressed contents exceed 150 MB safety limit.")
            chunks.append(chunk)
    return b"".join(chunks)


def _infer_optional_ground_truth(rel_path: str) -> str | None:
    """Extract ground-truth class only if a parent folder explicitly matches a NEU-DET class."""
    parts = PurePosixPath(rel_path).parts[:-1]
    known = set(NEU_DET_CLASSES)
    for part in reversed(parts):
        candidate = part.strip().lower().replace(" ", "_")
        if candidate in known:
            return candidate
    return None


def extract_validated_zip_images(zip_bytes: bytes, archive_name: str = "upload.zip") -> dict[str, Any]:
    """Safely validate and extract JPG/JPEG/PNG images from a ZIP archive in memory."""
    if not zip_bytes:
        raise ValueError("Uploaded ZIP file is empty.")
    if len(zip_bytes) > MAX_BULK_ZIP_BYTES:
        raise ValueError(f"ZIP archive exceeds {MAX_BULK_ZIP_BYTES // (1024 * 1024)} MB limit.")

    try:
        zf = zipfile.ZipFile(io.BytesIO(zip_bytes), "r")
    except zipfile.BadZipFile as exc:
        raise ValueError("Invalid or corrupted ZIP archive.") from exc

    valid_images: list[ValidatedBulkImage] = []
    skipped_files: list[dict[str, str]] = []
    total_uncompressed = 0
    total_entries_scanned = 0

    with zf:
        for info in zf.infolist():
            if info.is_dir():
                continue

            raw_name = info.filename
            norm_name = raw_name.replace("\\", "/")
            if norm_name.startswith("__MACOSX/") or Path(norm_name).name.startswith("._") or Path(norm_name).name == ".DS_Store":
                continue

            if _is_unsafe_zip_member(raw_name, info.external_attr):
                raise ValueError(f"Unsafe ZIP entry path rejected: '{raw_name}'.")

            total_entries_scanned += 1
            if info.file_size > MAX_BULK_UNCOMPRESSED_BYTES - total_uncompressed:
                raise ValueError("ZIP uncompressed contents exceed 150 MB safety limit.")

            if len(valid_images) >= MAX_BULK_FILES:
                skipped_files.append({"filename": norm_name, "reason": f"max_file_limit_exceeded ({MAX_BULK_FILES})"})
                continue

            ext = Path(norm_name).suffix.lower()
            if ext not in ALLOWED_BULK_EXTENSIONS:
                skipped_files.append({"filename": norm_name, "reason": f"unsupported_format ({ext or 'none'})"})
                continue

            raw_img = _read_zip_member_bounded(zf, info, MAX_BULK_UNCOMPRESSED_BYTES - total_uncompressed)
            total_uncompressed += len(raw_img)
            try:
                pil_img = vision_service.validate_image_bytes(raw_img, Path(norm_name).name)
            except ValueError as exc:
                skipped_files.append({"filename": norm_name, "reason": f"corrupted_or_invalid_image: {exc}"})
                continue

            valid_images.append(
                ValidatedBulkImage(
                    filename=Path(norm_name).name,
                    relative_path=norm_name,
                    width=pil_img.width,
                    height=pil_img.height,
                    ground_truth=_infer_optional_ground_truth(norm_name),
                    image=pil_img,
                )
            )

    if not valid_images:
        raise ValueError("ZIP archive contains no valid JPG, JPEG, or PNG images.")

    return {
        "archive_name": Path(archive_name).name,
        "total_entries_scanned": total_entries_scanned,
        "valid_image_count": len(valid_images),
        "skipped_count": len(skipped_files),
        "skipped_files": skipped_files,
        "valid_images": valid_images,
    }


def _cleanup_stale_bulk_temp_images(
    max_age_seconds: int = 3600, max_bulk_files: int = 1000
) -> None:
    """Prune expired bulk_* temporary PNGs in UPLOAD_DIR without touching active-request or studio files."""
    upload_dir = settings.UPLOAD_DIR
    if not upload_dir.exists():
        return
    now = time.time()
    bulk_files = sorted(
        upload_dir.glob("bulk_*.png"),
        key=lambda p: p.stat().st_mtime,
    )
    remaining: list[Path] = []
    for fp in bulk_files:
        try:
            age = now - fp.stat().st_mtime
            if age > max_age_seconds:
                fp.unlink(missing_ok=True)
            else:
                remaining.append(fp)
        except OSError:
            continue
    if len(remaining) > max_bulk_files:
        for fp in remaining[: len(remaining) - max_bulk_files]:
            try:
                fp.unlink(missing_ok=True)
            except OSError:
                continue


def run_bulk_onnx_inference(zip_bytes: bytes, archive_name: str = "upload.zip") -> dict[str, Any]:
    """Run sequential NEU-DET YOLOv8n ONNX inference across validated ZIP images."""
    if vision_service.onnx_session is None:
        raise RuntimeError("NEU-DET ONNX detector is not loaded.")

    _cleanup_stale_bulk_temp_images()
    parsed = extract_validated_zip_images(zip_bytes, archive_name=archive_name)
    results: list[dict[str, Any]] = []
    class_counts: dict[str, int] = {}
    total_detections = 0
    no_detection_count = 0
    ground_truth_count = 0
    exact_matches = 0

    for item in parsed["valid_images"]:
        try:
            pred = vision_service.analyze_image(
                item.image,
                save_stem=f"bulk_{uuid.uuid4().hex[:10]}",
                detector="neu_det_onnx",
                include_surface_signals=False,
            )
        finally:
            item.image.close()
        boxes = pred.get("highlighted_regions", [])
        det_count = len(boxes)
        total_detections += det_count
        predicted_class = pred.get("dataset_label") or "no_defect_detected"

        if det_count == 0:
            no_detection_count += 1
        class_counts[predicted_class] = class_counts.get(predicted_class, 0) + 1

        eval_status: str | None = None
        if item.ground_truth is not None:
            ground_truth_count += 1
            if predicted_class == item.ground_truth:
                eval_status = "match"
                exact_matches += 1
            else:
                eval_status = "mismatch"

        results.append(
            {
                "filename": item.filename,
                "relative_path": item.relative_path,
                "width": item.width,
                "height": item.height,
                "ground_truth": item.ground_truth,
                "predicted_class": predicted_class,
                "app_category": pred.get("predicted_defect_category"),
                "confidence": pred.get("confidence", 0.0),
                "detection_count": det_count,
                "bounding_boxes": boxes,
                "evaluation_status": eval_status,
                "original_image_url": pred.get("original_image_url"),
                "overlay_image_url": pred.get("overlay_image_url"),
            }
        )

    accuracy_pct = (
        round((exact_matches / ground_truth_count) * 100.0, 2) if ground_truth_count > 0 else None
    )

    return {
        "archive_name": parsed["archive_name"],
        "model_version": (vision_service.neu_det_meta or {}).get("model_version", "NEU-DET-YOLOv8n-ONNX-v1.0"),
        "contains_normal_class": False,
        "total_entries_scanned": parsed["total_entries_scanned"],
        "processed_count": len(results),
        "skipped_count": parsed["skipped_count"],
        "skipped_files": parsed["skipped_files"],
        "summary": {
            "total_images": len(results),
            "total_detections": total_detections,
            "images_with_detections": len(results) - no_detection_count,
            "no_detection_count": no_detection_count,
            "class_distribution": class_counts,
            "ground_truth_available_count": ground_truth_count,
            "accuracy_pct": accuracy_pct,
        },
        "results": results,
    }


def build_bulk_results_csv(results: list[dict[str, Any]]) -> str:
    """Serialize bulk ONNX inference results to CSV without fabricating ground truth or accuracy."""
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "image_filename",
            "ground_truth_class",
            "predicted_class",
            "confidence",
            "detection_count",
            "bounding_box_coordinates",
            "evaluation_status",
        ]
    )
    for row in results:
        gt = row.get("ground_truth")
        eval_status = row.get("evaluation_status") if gt else ""
        boxes = row.get("bounding_boxes") or []
        coords = json.dumps(
            [
                {
                    "label": b.get("label"),
                    "confidence": b.get("confidence", b.get("severity_score")),
                    "x": b.get("x"),
                    "y": b.get("y"),
                    "width": b.get("width"),
                    "height": b.get("height"),
                }
                for b in boxes
            ]
        )
        writer.writerow(
            [
                sanitize_csv_cell(row.get("filename", "")),
                sanitize_csv_cell(gt or ""),
                sanitize_csv_cell(row.get("predicted_class", "")),
                row.get("confidence", 0.0),
                row.get("detection_count", 0),
                coords,
                sanitize_csv_cell(eval_status or ""),
            ]
        )
    return output.getvalue()
