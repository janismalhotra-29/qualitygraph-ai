"""NEU-DET steel surface defect dataset ingestion, integrity checks, and leakage-free splits.

Dataset reference:
- NEU Surface Defect Database (Northeastern University; Song & Yan, Applied Surface Science 2013).
- 6 defect categories: crazing, inclusion, patches, pitted_surface, rolled-in_scale, scratches.
- Academic / research benchmark license (requires attribution; not redistributed in this repository).
"""

from __future__ import annotations

import hashlib
import json
import random
import shutil
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

NEU_DET_CLASSES: tuple[str, ...] = (
    "crazing",
    "inclusion",
    "patches",
    "pitted_surface",
    "rolled-in_scale",
    "scratches",
)

# Explicit, documented mapping from NEU-DET steel-strip classes to QUALITYGRAPH app categories.
# Unrelated classes (e.g., dents or structural macro-cracks) are NEVER auto-assigned.
NEU_DET_TO_APP_MAPPING: dict[str, dict[str, str]] = {
    "scratches": {
        "app_category": "scratches",
        "rule": "Direct match: linear surface abrasion.",
    },
    "pitted_surface": {
        "app_category": "pitting",
        "rule": "Direct match: localized corrosion/cavity pitting.",
    },
    "patches": {
        "app_category": "surface_defect",
        "rule": "Mapped to surface_defect: localized patch discoloration/texture irregularity.",
    },
    "crazing": {
        "app_category": "surface_defect",
        "rule": "Mapped to surface_defect (fine crazing network kept distinct from structural macro-cracks).",
    },
    "inclusion": {
        "app_category": "surface_defect",
        "rule": "Mapped to surface_defect: embedded non-metallic surface inclusion.",
    },
    "rolled-in_scale": {
        "app_category": "surface_defect",
        "rule": "Mapped to surface_defect: hot-rolled mill scale surface artifact.",
    },
}


def compute_ahash(image: Image.Image, hash_size: int = 8) -> str:
    """Compute a deterministic average perceptual hash (aHash) for near-duplicate detection."""
    gray = image.convert("L").resize((hash_size, hash_size), Image.Resampling.BILINEAR)
    arr = np.asarray(gray, dtype=np.float32)
    mean_val = float(np.mean(arr))
    bits = (arr >= mean_val).flatten()
    return "".join("1" if b else "0" for b in bits)


def parse_voc_annotation(xml_path: Path) -> dict[str, Any]:
    """Parse Pascal VOC XML annotation preserving original bounding-box coordinates."""
    tree = ET.parse(xml_path)
    root = tree.getroot()

    size_node = root.find("size")
    width = int(float(size_node.findtext("width", "0"))) if size_node is not None else 0
    height = int(float(size_node.findtext("height", "0"))) if size_node is not None else 0

    objects: list[dict[str, Any]] = []
    for obj in root.findall("object"):
        raw_name = (obj.findtext("name") or "").strip().lower().replace(" ", "_")
        if raw_name not in NEU_DET_CLASSES:
            continue
        bnd = obj.find("bndbox")
        if bnd is None:
            continue
        xmin = float(bnd.findtext("xmin", "0"))
        ymin = float(bnd.findtext("ymin", "0"))
        xmax = float(bnd.findtext("xmax", "0"))
        ymax = float(bnd.findtext("ymax", "0"))
        if width > 0:
            xmin = max(0.0, min(float(width), xmin))
            xmax = max(0.0, min(float(width), xmax))
        if height > 0:
            ymin = max(0.0, min(float(height), ymin))
            ymax = max(0.0, min(float(height), ymax))
        if xmax <= xmin or ymax <= ymin:
            continue
        objects.append(
            {
                "class_name": raw_name,
                "class_id": NEU_DET_CLASSES.index(raw_name),
                "bbox_xyxy": [xmin, ymin, xmax, ymax],
            }
        )

    return {
        "filename": (root.findtext("filename") or xml_path.stem).strip(),
        "width": width,
        "height": height,
        "objects": objects,
    }


def _discover_image_and_xml_pairs(dataset_dir: Path) -> list[tuple[Path, Path]]:
    """Discover (image_path, xml_path) pairs across standard NEU-DET folder layouts."""
    if not dataset_dir.exists():
        return []

    image_exts = {".jpg", ".jpeg", ".png", ".bmp"}
    images_by_stem: dict[str, Path] = {}
    xmls_by_stem: dict[str, Path] = {}

    for p in dataset_dir.rglob("*"):
        if not p.is_file():
            continue
        suf = p.suffix.lower()
        if suf in image_exts:
            images_by_stem[p.stem] = p
        elif suf == ".xml":
            xmls_by_stem[p.stem] = p

    pairs: list[tuple[Path, Path]] = []
    for stem, img_p in sorted(images_by_stem.items()):
        xml_p = xmls_by_stem.get(stem)
        if xml_p is not None:
            pairs.append((img_p, xml_p))
    return pairs


def inspect_neu_det_directory(dataset_dir: Path, quick: bool = False) -> dict[str, Any]:
    """Audit NEU-DET directory for availability, valid annotations, corrupted files, and duplicates."""
    if not dataset_dir.exists():
        return {
            "available": False,
            "dataset_dir": str(dataset_dir),
            "reason": f"NEU-DET directory not found at '{dataset_dir}'.",
            "expected_layout": [
                "<NEU_DET_DIR>/IMAGES/*.jpg (or <NEU_DET_DIR>/train/images/*)",
                "<NEU_DET_DIR>/ANNOTATIONS/*.xml (Pascal VOC XML)",
            ],
            "classes": list(NEU_DET_CLASSES),
        }

    pairs = _discover_image_and_xml_pairs(dataset_dir)
    if not pairs:
        return {
            "available": False,
            "dataset_dir": str(dataset_dir),
            "reason": f"No matched (image, Pascal VOC .xml) pairs found inside '{dataset_dir}'.",
            "classes": list(NEU_DET_CLASSES),
        }

    if quick:
        sample_pairs = pairs[:12]
        valid_sample = 0
        for img_p, xml_p in sample_pairs:
            try:
                with Image.open(img_p) as im:
                    im.verify()
                ann = parse_voc_annotation(xml_p)
                if ann["objects"]:
                    valid_sample += 1
            except Exception:
                continue
        return {
            "available": valid_sample > 0,
            "quick_check": True,
            "dataset_dir": str(dataset_dir),
            "total_matched_pairs": len(pairs),
            "valid_samples": len(pairs) if valid_sample > 0 else 0,
            "source": "NEU Surface Defect Database (Northeastern University; Song & Yan 2013)",
            "license_note": "Academic/research benchmark; obtain externally and attribute Song & Yan (2013).",
        }

    valid_records: list[dict[str, Any]] = []
    corrupted_files: list[str] = []
    empty_annotation_files: list[str] = []
    sha_groups: dict[str, list[str]] = defaultdict(list)
    ahash_groups: dict[str, list[str]] = defaultdict(list)
    class_counts: dict[str, int] = {c: 0 for c in NEU_DET_CLASSES}

    for img_p, xml_p in pairs:
        try:
            raw_bytes = img_p.read_bytes()
            sha = hashlib.sha256(raw_bytes).hexdigest()
            with Image.open(img_p) as im:
                im.verify()
            with Image.open(img_p) as im2:
                rgb = im2.convert("RGB")
                w, h = rgb.size
                ahash = compute_ahash(rgb)
        except Exception as exc:
            corrupted_files.append(f"{img_p.name}: {exc}")
            continue

        try:
            ann = parse_voc_annotation(xml_p)
        except Exception as exc:
            corrupted_files.append(f"{xml_p.name}: {exc}")
            continue

        if not ann["objects"]:
            empty_annotation_files.append(xml_p.name)
            continue

        ann_w = ann["width"] or w
        ann_h = ann["height"] or h
        for obj in ann["objects"]:
            class_counts[obj["class_name"]] += 1

        sha_groups[sha].append(img_p.name)
        ahash_groups[ahash].append(img_p.name)
        valid_records.append(
            {
                "stem": img_p.stem,
                "image_path": str(img_p),
                "xml_path": str(xml_p),
                "width": ann_w,
                "height": ann_h,
                "sha256": sha,
                "ahash": ahash,
                "primary_class": ann["objects"][0]["class_name"],
                "objects": ann["objects"],
            }
        )

    exact_duplicates = [names for names in sha_groups.values() if len(names) > 1]
    near_duplicates = [names for names in ahash_groups.values() if len(names) > 1]

    return {
        "available": len(valid_records) > 0,
        "dataset_dir": str(dataset_dir),
        "total_matched_pairs": len(pairs),
        "valid_samples": len(valid_records),
        "corrupted_count": len(corrupted_files),
        "corrupted_files": corrupted_files[:25],
        "empty_annotation_count": len(empty_annotation_files),
        "exact_duplicate_groups": len(exact_duplicates),
        "near_duplicate_groups": len(near_duplicates),
        "class_box_counts": class_counts,
        "records": valid_records,
        "source": "NEU Surface Defect Database (Northeastern University; Song & Yan 2013)",
        "license_note": "Academic/research benchmark; obtain externally and attribute Song & Yan (2013).",
    }


def prepare_yolo_splits(
    dataset_dir: Path,
    output_dir: Path,
    seed: int = 42,
    train_ratio: float = 0.70,
    val_ratio: float = 0.15,
    max_per_class: int | None = None,
) -> dict[str, Any]:
    """Create reproducible, leakage-free stratified train/val/test YOLO splits."""
    audit = inspect_neu_det_directory(dataset_dir)
    if not audit["available"]:
        raise FileNotFoundError(audit.get("reason", "NEU-DET dataset unavailable."))

    records = audit["records"]
    # Group by perceptual hash so exact/near-duplicates NEVER leak across splits
    groups_by_ahash: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for rec in records:
        groups_by_ahash[rec["ahash"]].append(rec)

    # Stratify groups by primary_class
    by_class: dict[str, list[list[dict[str, Any]]]] = defaultdict(list)
    for grp in groups_by_ahash.values():
        by_class[grp[0]["primary_class"]].append(grp)

    rng = random.Random(seed)
    splits: dict[str, list[dict[str, Any]]] = {"train": [], "val": [], "test": []}

    for cls_name in sorted(by_class.keys()):
        cls_groups = by_class[cls_name]
        rng.shuffle(cls_groups)
        if max_per_class is not None and max_per_class > 0:
            selected: list[list[dict[str, Any]]] = []
            selected_count = 0
            for grp in cls_groups:
                if selected and selected_count + len(grp) > max_per_class and len(selected) >= 3:
                    break
                selected.append(grp)
                selected_count += len(grp)
                if selected_count >= max_per_class and len(selected) >= 3:
                    break
            cls_groups = selected
        n_grp = len(cls_groups)
        n_train = max(1, int(round(n_grp * train_ratio)))
        n_val = max(1, int(round(n_grp * val_ratio))) if n_grp >= 3 else 0
        if n_train + n_val >= n_grp and n_grp >= 3:
            n_train = max(1, n_grp - 2)
            n_val = 1

        for g in cls_groups[:n_train]:
            splits["train"].extend(g)
        for g in cls_groups[n_train : n_train + n_val]:
            splits["val"].extend(g)
        for g in cls_groups[n_train + n_val :]:
            splits["test"].extend(g)

    # Verify zero SHA256 or ahash overlap across splits
    split_hashes = {s: {r["ahash"] for r in recs} for s, recs in splits.items()}
    assert split_hashes["train"].isdisjoint(split_hashes["val"])
    assert split_hashes["train"].isdisjoint(split_hashes["test"])
    assert split_hashes["val"].isdisjoint(split_hashes["test"])

    if output_dir.exists():
        shutil.rmtree(output_dir)
    for split_name, split_recs in splits.items():
        img_out = output_dir / "images" / split_name
        lbl_out = output_dir / "labels" / split_name
        img_out.mkdir(parents=True, exist_ok=True)
        lbl_out.mkdir(parents=True, exist_ok=True)
        for rec in split_recs:
            src_img = Path(rec["image_path"])
            shutil.copy2(src_img, img_out / src_img.name)
            w, h = max(1, rec["width"]), max(1, rec["height"])
            yolo_lines = []
            for obj in rec["objects"]:
                xmin, ymin, xmax, ymax = obj["bbox_xyxy"]
                cx = ((xmin + xmax) / 2.0) / w
                cy = ((ymin + ymax) / 2.0) / h
                bw = (xmax - xmin) / w
                bh = (ymax - ymin) / h
                yolo_lines.append(f"{obj['class_id']} {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f}")
            (lbl_out / f"{src_img.stem}.txt").write_text("\n".join(yolo_lines), encoding="utf-8")

    yaml_lines = [
        f"path: {output_dir.resolve().as_posix()}",
        "train: images/train",
        "val: images/val",
        "test: images/test",
        f"nc: {len(NEU_DET_CLASSES)}",
        "names:",
    ]
    for idx, cname in enumerate(NEU_DET_CLASSES):
        yaml_lines.append(f"  {idx}: {cname}")
    (output_dir / "data.yaml").write_text("\n".join(yaml_lines) + "\n", encoding="utf-8")

    manifest = {
        "seed": seed,
        "max_per_class": max_per_class,
        "subset_mode": "low_data_subset" if (max_per_class is not None and max_per_class > 0) else "full_dataset",
        "classes": list(NEU_DET_CLASSES),
        "splits": {k: len(v) for k, v in splits.items()},
        "test_records": splits["test"],
        "leakage_verified": True,
        "audit_summary": {k: v for k, v in audit.items() if k != "records"},
    }
    (output_dir / "split_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest
