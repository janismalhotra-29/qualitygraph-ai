"""Modular computer-vision defect detection service using NumPy/SciPy morphological features and Scikit-learn."""

from __future__ import annotations

import hashlib
import io
import json
import uuid
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
import joblib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import cross_val_score

from app.core.config import settings
from app.ml.neu_det_dataset import NEU_DET_CLASSES, NEU_DET_TO_APP_MAPPING
from app.ml.neu_det_evaluator import compute_iou
from app.services.utils import sanitize_file_stem

Image.MAX_IMAGE_PIXELS = settings.MAX_IMAGE_PIXELS

DEFECT_CLASSES = [
    "normal",
    "scratches",
    "cracks",
    "pitting",
    "surface_defect",
    "dents",
]

ALLOWED_MIME_PREFIXES = (b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff", b"RIFF")


def generate_synthetic_metal_image(
    defect_category: str,
    seed: int = 42,
    width: int = 320,
    height: int = 240,
) -> Image.Image:
    """Generate realistic brushed/machined metallic component surface images for training and demo."""
    rng = np.random.default_rng(seed)
    base_val = rng.uniform(138, 178)
    # Brushed steel/aluminum horizontal grain + gentle lighting gradient
    x = np.linspace(-1.0, 1.0, width)
    y = np.linspace(-1.0, 1.0, height)
    xx, yy = np.meshgrid(x, y)
    lighting = 12.0 * np.cos(xx * 1.4 + rng.uniform(-0.5, 0.5)) - 6.0 * yy
    row_grain = rng.normal(0, 4.5, size=(height, 1))
    fine_noise = rng.normal(0, 3.0, size=(height, width))
    arr = np.clip(base_val + lighting + row_grain + fine_noise, 40, 235)

    img = Image.fromarray(arr.astype(np.uint8), mode="L").convert("RGB")
    draw = ImageDraw.Draw(img, "RGBA")

    if defect_category == "scratches":
        num_scratches = int(rng.integers(1, 4))
        for _ in range(num_scratches):
            x0 = int(rng.integers(25, width - 90))
            y0 = int(rng.integers(25, height - 40))
            length = int(rng.integers(70, 180))
            angle = rng.uniform(-0.45, 0.45)
            x1 = int(np.clip(x0 + length * np.cos(angle), 10, width - 10))
            y1 = int(np.clip(y0 + length * np.sin(angle), 10, height - 10))
            w = int(rng.integers(2, 4))
            draw.line([(x0, y0), (x1, y1)], fill=(45, 48, 52, 230), width=w)
            draw.line([(x0, y0 + 2), (x1, y1 + 2)], fill=(235, 240, 245, 170), width=1)

    elif defect_category == "cracks":
        cx = int(rng.integers(60, width - 120))
        cy = int(rng.integers(50, height - 80))
        pts = [(cx, cy)]
        for _ in range(int(rng.integers(7, 13))):
            cx += int(rng.integers(8, 22))
            cy += int(rng.integers(-14, 15))
            pts.append((int(np.clip(cx, 10, width - 10)), int(np.clip(cy, 10, height - 10))))
        draw.line(pts, fill=(22, 24, 28, 245), width=3)
        # Branching micro-crack
        if len(pts) > 4:
            bx, by = pts[len(pts) // 2]
            bpts = [(bx, by), (bx + 18, by + int(rng.integers(-25, 26))), (bx + 32, by + int(rng.integers(-30, 30)))]
            draw.line(bpts, fill=(28, 30, 34, 220), width=2)

    elif defect_category == "pitting":
        num_pits = int(rng.integers(10, 24))
        cluster_x = int(rng.integers(70, width - 70))
        cluster_y = int(rng.integers(55, height - 55))
        for _ in range(num_pits):
            px = int(np.clip(cluster_x + rng.normal(0, 32), 15, width - 15))
            py = int(np.clip(cluster_y + rng.normal(0, 26), 15, height - 15))
            r = int(rng.integers(2, 6))
            draw.ellipse([px - r, py - r, px + r, py + r], fill=(35, 38, 42, 235))
            draw.arc([px - r - 1, py - r - 1, px + r + 1, py + r + 1], 200, 340, fill=(210, 215, 220, 140), width=1)

    elif defect_category == "surface_defect":
        # Oxidation / machining chatter / rough discoloration patch
        sx = int(rng.integers(50, width - 110))
        sy = int(rng.integers(40, height - 90))
        rw = int(rng.integers(55, 105))
        rh = int(rng.integers(38, 75))
        patch = np.array(img, dtype=np.float32)
        py_grid, px_grid = np.ogrid[:height, :width]
        mask = (((px_grid - (sx + rw / 2)) / (rw / 2)) ** 2 + ((py_grid - (sy + rh / 2)) / (rh / 2)) ** 2) <= 1.0
        stain = rng.normal(-38, 16, size=(height, width))
        for c, shift in enumerate((-6, -12, -22)):
            patch[:, :, c] = np.where(mask, np.clip(patch[:, :, c] + stain + shift, 25, 230), patch[:, :, c])
        img = Image.fromarray(patch.astype(np.uint8))

    elif defect_category == "dents":
        dx = int(rng.integers(80, width - 80))
        dy = int(rng.integers(65, height - 65))
        rad = int(rng.integers(20, 38))
        patch = np.array(img, dtype=np.float32)
        py_grid, px_grid = np.meshgrid(np.arange(height), np.arange(width), indexing="ij")
        dist = np.sqrt((px_grid - dx) ** 2 + (py_grid - dy) ** 2)
        inside = dist < rad
        # Smooth bowl shading: dark upper-left rim, bright lower-right rim
        norm_dx = (px_grid - dx) / max(rad, 1)
        norm_dy = (py_grid - dy) / max(rad, 1)
        profile = np.where(inside, -42.0 * (1.0 - (dist / rad) ** 2) + 28.0 * (norm_dx + norm_dy) * (dist / rad), 0.0)
        for c in range(3):
            patch[:, :, c] = np.clip(patch[:, :, c] + profile, 25, 240)
        img = Image.fromarray(patch.astype(np.uint8))

    # Slight optical blur to match camera inspection feed
    img = img.filter(ImageFilter.GaussianBlur(radius=0.5))
    return img


def extract_surface_features(image: Image.Image) -> tuple[np.ndarray, dict[str, float], np.ndarray]:
    """Extract morphological, gradient, texture, and anomaly-map features from a product image."""
    gray_img = image.convert("L").resize((256, 192), Image.Resampling.BILINEAR)
    arr = np.asarray(gray_img, dtype=np.float32)

    # Local background subtraction to isolate surface anomalies from global illumination
    local_bg = ndimage.gaussian_filter(arr, sigma=14.0)
    residual = arr - local_bg
    abs_res = np.abs(residual)

    # Gradients (Sobel) and Laplacian
    gx = ndimage.sobel(arr, axis=1)
    gy = ndimage.sobel(arr, axis=0)
    grad_mag = np.hypot(gx, gy)
    lap = np.abs(ndimage.laplace(arr))

    # Anomalous mask: pixels deviating significantly from local metallic background
    res_std = float(np.std(abs_res)) + 1e-5
    thresh = max(14.0, float(np.mean(abs_res)) + 2.4 * res_std)
    anom_mask = abs_res > thresh
    anom_mask = ndimage.binary_closing(anom_mask, structure=np.ones((3, 3)))

    labeled, num_comp = ndimage.label(anom_mask)
    areas = []
    aspect_ratios = []
    dark_ratios = []
    if num_comp > 0:
        slices = ndimage.find_objects(labeled)
        for idx, slc in enumerate(slices, start=1):
            if slc is None:
                continue
            comp_mask = labeled[slc] == idx
            area = int(np.sum(comp_mask))
            if area < 4:
                continue
            h = slc[0].stop - slc[0].start
            w = slc[1].stop - slc[1].start
            areas.append(area)
            aspect_ratios.append(max(h, w) / max(min(h, w), 1))
            dark_ratios.append(float(np.mean(residual[slc][comp_mask] < 0)))

    total_pixels = float(arr.size)
    anom_area_ratio = float(np.sum(anom_mask)) / total_pixels
    small_pit_count = sum(1 for a in areas if 4 <= a <= 65)
    large_region_count = sum(1 for a in areas if a > 120)
    max_area = float(max(areas)) if areas else 0.0
    mean_aspect = float(np.mean(aspect_ratios)) if aspect_ratios else 1.0
    max_aspect = float(max(aspect_ratios)) if aspect_ratios else 1.0
    dark_polarity = float(np.mean(dark_ratios)) if dark_ratios else 0.5

    # Directional anisotropy (distinguishes linear scratches vs isotropic pitting/dents)
    gx_energy = float(np.mean(np.abs(gx)))
    gy_energy = float(np.mean(np.abs(gy)))
    anisotropy = abs(gx_energy - gy_energy) / (gx_energy + gy_energy + 1e-5)

    # Smooth vs sharp anomaly ratio (dents & stains are smooth; cracks & scratches have sharp Laplacian peaks)
    sharp_ratio = float(np.percentile(lap, 99)) / (float(np.mean(lap)) + 1e-5)
    res_p99 = float(np.percentile(abs_res, 99))
    res_p95 = float(np.percentile(abs_res, 95))
    res_skew = float(np.mean((residual / (np.std(residual) + 1e-5)) ** 3))

    # Color variance (surface oxidation/stain shifts RGB chroma slightly)
    rgb = np.asarray(image.convert("RGB").resize((256, 192), Image.Resampling.BILINEAR), dtype=np.float32)
    chroma_spread = float(np.mean(np.std(rgb, axis=2)))

    # 4x4 spatial grid anomaly score for localization
    gh, gw = 4, 4
    ch, cw = 192 // gh, 256 // gw
    grid_scores = []
    for r in range(gh):
        for c in range(gw):
            patch = abs_res[r * ch : (r + 1) * ch, c * cw : (c + 1) * cw]
            grid_scores.append(float(np.percentile(patch, 95)))
    grid_max = max(grid_scores)
    grid_median = float(np.median(grid_scores))

    features = np.array(
        [
            float(np.std(arr)),
            float(np.mean(abs_res)),
            res_p95,
            res_p99,
            res_skew,
            float(np.mean(grad_mag)),
            float(np.percentile(grad_mag, 98)),
            anisotropy,
            float(np.mean(lap)),
            sharp_ratio,
            anom_area_ratio,
            float(len(areas)),
            float(small_pit_count),
            float(large_region_count),
            max_area / total_pixels,
            mean_aspect,
            max_aspect,
            dark_polarity,
            chroma_spread,
            grid_max / (grid_median + 1e-5),
        ],
        dtype=np.float32,
    )

    signals = {
        "surface_anomaly_area_pct": round(anom_area_ratio * 100.0, 2),
        "peak_gradient_intensity": round(float(np.percentile(grad_mag, 98)), 2),
        "edge_sharpness_ratio": round(sharp_ratio, 2),
        "directional_anisotropy": round(anisotropy, 3),
        "detected_cluster_count": float(len(areas)),
        "max_elongation_ratio": round(max_aspect, 2),
    }
    return features, signals, abs_res


class SurfaceVisionService:
    """Modular surface-defect vision service with real training + disk persistence."""

    def __init__(self) -> None:
        self.model: RandomForestClassifier | None = None
        self.cv_accuracy: float = 0.0
        self.model_version = "SurfaceRF-v1.0-synthetic"
        self.rf_load_error: str | None = None
        self.onnx_session: Any = None
        self._onnx_input_name: str = "images"
        self._onnx_imgsz: int = 320
        self.neu_det_meta: dict[str, Any] | None = None
        self.neu_det_load_error: str | None = None
        self._load_or_train()
        self._try_load_neu_det_onnx()

    def _ensure_neu_det_onnx_present(self) -> None:
        """Download the external NEU-DET ONNX model when configured via NEU_DET_ONNX_URL and verify SHA-256."""
        target = settings.NEU_DET_ONNX_PATH
        if target.exists():
            return
        url = settings.NEU_DET_ONNX_URL
        if not url:
            return

        parsed = urlparse(url)
        is_local_http = parsed.scheme == "http" and parsed.hostname in {"localhost", "127.0.0.1"}
        if parsed.scheme != "https" and not is_local_http:
            raise ValueError("NEU_DET_ONNX_URL must use https:// (or localhost http:// for local testing).")

        target.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = target.with_suffix(".onnx.part")
        max_model_bytes = 50 * 1024 * 1024  # 50 MB safety cap
        hasher = hashlib.sha256()
        total_bytes = 0

        try:
            with httpx.stream("GET", url, follow_redirects=True, timeout=60.0) as resp:
                resp.raise_for_status()
                with tmp_path.open("wb") as fh:
                    for chunk in resp.iter_bytes(chunk_size=65536):
                        if not chunk:
                            continue
                        total_bytes += len(chunk)
                        if total_bytes > max_model_bytes:
                            raise ValueError("Downloaded ONNX model exceeds 50 MB safety limit.")
                        hasher.update(chunk)
                        fh.write(chunk)

            expected_sha = settings.NEU_DET_ONNX_SHA256
            actual_sha = hasher.hexdigest().lower()
            if expected_sha and actual_sha != expected_sha:
                raise ValueError(
                    f"Downloaded ONNX model SHA-256 mismatch (expected {expected_sha[:12]}..., got {actual_sha[:12]}...)."
                )
            tmp_path.replace(target)
        except Exception:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
            raise

    def _try_load_neu_det_onnx(self) -> None:
        """Load pre-exported NEU-DET ONNX detector via lightweight CPU ONNX Runtime (no training)."""
        try:
            self._ensure_neu_det_onnx_present()
        except Exception as exc:
            self.onnx_session = None
            self.neu_det_meta = None
            self.neu_det_load_error = f"ONNX download/verification failed: {exc}"
            return

        if not (settings.NEU_DET_ONNX_PATH.exists() and settings.NEU_DET_META_PATH.exists()):
            return
        try:
            import onnxruntime as ort

            sess_opts = ort.SessionOptions()
            sess_opts.intra_op_num_threads = 2
            sess_opts.inter_op_num_threads = 1
            sess_opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL

            self.onnx_session = ort.InferenceSession(
                str(settings.NEU_DET_ONNX_PATH),
                sess_options=sess_opts,
                providers=["CPUExecutionProvider"],
            )
            meta = json.loads(settings.NEU_DET_META_PATH.read_text(encoding="utf-8"))
            meta_classes = meta.get("classes")
            if meta_classes and list(meta_classes) != list(NEU_DET_CLASSES):
                raise ValueError(f"ONNX metadata classes {meta_classes} do not match expected {list(NEU_DET_CLASSES)}.")
            input_meta = self.onnx_session.get_inputs()[0]
            self._onnx_input_name = input_meta.name
            self._onnx_imgsz = (
                int(input_meta.shape[2])
                if len(input_meta.shape) >= 4 and isinstance(input_meta.shape[2], int)
                else 320
            )
            self.neu_det_meta = meta
            self.neu_det_load_error = None
        except Exception as exc:
            self.onnx_session = None
            self.neu_det_meta = None
            self.neu_det_load_error = str(exc)

    def get_model_status(self) -> dict[str, Any]:
        """Expose transparent active model provenance and NEU-DET readiness."""
        from app.ml.neu_det_trainer import check_training_readiness

        readiness = check_training_readiness(quick=True)
        return {
            "laptop_safe_mode": settings.LAPTOP_SAFE_MODE,
            "training_enabled": settings.TRAINING_ENABLED,
            "active_detector": (
                self.neu_det_meta.get("model_version", "NEU-DET-YOLOv8n-ONNX-v1.0")
                if self.onnx_session is not None and self.neu_det_meta
                else self.model_version
            ),
            "active_provenance": (
                "neu_det_real_onnx" if self.onnx_session is not None else "synthetic_demo_fallback"
            ),
            "detector_modes": ["auto", "neu_det_onnx", "synthetic_rf"]
            if self.onnx_session is not None
            else ["auto", "synthetic_rf"],
            "synthetic_fallback_model": {
                "model_version": self.model_version,
                "classes": DEFECT_CLASSES,
                "cv_accuracy_synthetic": self.cv_accuracy,
                "note": "Trained on generated synthetic metallic surface benchmarks; kept intact separately from NEU-DET.",
            },
            "neu_det_detector": {
                "ready": self.onnx_session is not None,
                "onnx_download_configured": bool(settings.NEU_DET_ONNX_URL),
                "load_error": self.neu_det_load_error,
                "classes": list(NEU_DET_CLASSES),
                "contains_normal_class": False,
                "note_on_normal_class": "NEU-DET contains 6 steel defect categories only and zero normal/defect-free images.",
                "app_mapping": NEU_DET_TO_APP_MAPPING,
                "provenance": self.neu_det_meta,
                "training_readiness": readiness,
            },
        }

    def _load_or_train(self) -> None:
        candidate_paths = [
            settings.MODEL_PATH,
            Path(__file__).resolve().parent.parent.parent / "data" / "surface_defect_rf.joblib",
        ]
        for model_path in candidate_paths:
            if model_path.exists():
                try:
                    bundle = joblib.load(model_path)
                    self.model = bundle["model"]
                    self.cv_accuracy = float(bundle.get("cv_accuracy", 0.0))
                    return
                except Exception as exc:
                    if settings.LAPTOP_SAFE_MODE or not settings.TRAINING_ENABLED:
                        # Degrade gracefully so primary NEU-DET ONNX inference and API remain available.
                        self.model = None
                        self.rf_load_error = str(exc)
                        return
        if settings.LAPTOP_SAFE_MODE or not settings.TRAINING_ENABLED:
            self.model = None
            self.rf_load_error = f"Pre-saved synthetic model '{settings.MODEL_PATH}' not found."
            return
        self._train_model()

    def _train_model(self) -> None:
        if settings.LAPTOP_SAFE_MODE or not settings.TRAINING_ENABLED:
            raise RuntimeError(
                "Synthetic/mock model training is disabled in Laptop Safe Mode (LAPTOP_SAFE_MODE=true, TRAINING_ENABLED=false)."
            )
        X: list[np.ndarray] = []
        y: list[str] = []
        samples_per_class = 35
        for cls_idx, cls_name in enumerate(DEFECT_CLASSES):
            for s in range(samples_per_class):
                seed = 1000 * (cls_idx + 1) + s * 7
                img = generate_synthetic_metal_image(cls_name, seed=seed)
                feats, _, _ = extract_surface_features(img)
                X.append(feats)
                y.append(cls_name)

        X_arr = np.vstack(X)
        y_arr = np.array(y)
        clf = RandomForestClassifier(
            n_estimators=100,
            max_depth=12,
            min_samples_leaf=2,
            random_state=42,
            class_weight="balanced",
            n_jobs=1,
        )
        scores = cross_val_score(clf, X_arr, y_arr, cv=4)
        clf.fit(X_arr, y_arr)
        self.model = clf
        self.cv_accuracy = round(float(np.mean(scores)), 3)
        joblib.dump(
            {"model": clf, "cv_accuracy": self.cv_accuracy, "classes": DEFECT_CLASSES},
            settings.MODEL_PATH,
        )

    def validate_image_bytes(self, content: bytes, filename: str) -> Image.Image:
        if not content:
            raise ValueError("Uploaded file is empty.")
        if len(content) > settings.MAX_UPLOAD_BYTES:
            raise ValueError("Image exceeds 10 MB upload limit.")
        if not any(content.startswith(sig) for sig in ALLOWED_MIME_PREFIXES):
            # Still try PIL verification in case of BMP/TIFF, but enforce valid image format
            ext = Path(filename).suffix.lower()
            if ext not in {".png", ".jpg", ".jpeg", ".webp", ".bmp"}:
                raise ValueError("Unsupported file format. Upload a PNG, JPG, or WEBP inspection image.")
        try:
            img = Image.open(io.BytesIO(content))
            img.verify()
            img = Image.open(io.BytesIO(content)).convert("RGB")
        except Exception as exc:
            raise ValueError(f"Invalid or corrupted image file: {exc}") from exc
        if img.width < 32 or img.height < 32:
            raise ValueError("Image resolution too small (minimum 32x32 pixels).")
        if img.width * img.height > settings.MAX_IMAGE_PIXELS:
            raise ValueError("Image pixel dimensions exceed safe processing limit (25 megapixels).")
        if max(img.width, img.height) > 1600:
            img.thumbnail((1600, 1600), Image.Resampling.BILINEAR)
        return img

    def _localize_defects(
        self, original: Image.Image, abs_res: np.ndarray, predicted_class: str
    ) -> tuple[list[dict[str, Any]], Image.Image]:
        """Compute spatial anomaly bounding boxes and render visual overlay."""
        orig_w, orig_h = original.size
        res_h, res_w = abs_res.shape
        overlay = original.copy().convert("RGBA")
        heat_layer = Image.new("RGBA", original.size, (0, 0, 0, 0))
        draw = ImageDraw.Draw(heat_layer)

        boxes: list[dict[str, Any]] = []
        if predicted_class == "normal":
            return boxes, original.copy()

        # Threshold top residual regions
        thresh = max(12.0, float(np.percentile(abs_res, 93)))
        mask = abs_res > thresh
        mask = ndimage.binary_dilation(mask, structure=np.ones((5, 5)))
        labeled, num_features = ndimage.label(mask)

        candidates = []
        slices = ndimage.find_objects(labeled)
        for idx, slc in enumerate(slices, start=1):
            if slc is None:
                continue
            comp = labeled[slc] == idx
            area = int(np.sum(comp))
            if area < 18:
                continue
            peak = float(np.max(abs_res[slc][comp]))
            candidates.append((area * peak, slc, peak))

        candidates.sort(key=lambda item: item[0], reverse=True)
        for _, slc, peak in candidates[:3]:
            y1 = int(slc[0].start * orig_h / res_h)
            y2 = int(slc[0].stop * orig_h / res_h)
            x1 = int(slc[1].start * orig_w / res_w)
            x2 = int(slc[1].stop * orig_w / res_w)
            # Pad slightly for industrial reticle readability
            pad = 6
            x1 = max(2, x1 - pad)
            y1 = max(2, y1 - pad)
            x2 = min(orig_w - 2, x2 + pad)
            y2 = min(orig_h - 2, y2 + pad)
            boxes.append(
                {
                    "x": x1,
                    "y": y1,
                    "width": max(8, x2 - x1),
                    "height": max(8, y2 - y1),
                    "severity_score": round(min(1.0, peak / 60.0), 2),
                    "label": predicted_class,
                }
            )
            draw.rectangle([x1, y1, x2, y2], fill=(239, 68, 68, 42), outline=(239, 68, 68, 240), width=2)

        combined = Image.alpha_composite(overlay, heat_layer).convert("RGB")
        return boxes, combined

    def _save_inspection_images(
        self, image: Image.Image, overlay_img: Image.Image, save_stem: str | None
    ) -> tuple[str, str]:
        """Persist original and overlay PNGs safely inside UPLOAD_DIR."""
        stem = sanitize_file_stem(save_stem, prefix="insp")
        upload_root = settings.UPLOAD_DIR.resolve()
        orig_path = (upload_root / f"{stem}_orig.png").resolve()
        over_path = (upload_root / f"{stem}_overlay.png").resolve()
        if not (orig_path.is_relative_to(upload_root) and over_path.is_relative_to(upload_root)):
            raise ValueError("Unsafe inspection image output path rejected.")
        image.save(orig_path, format="PNG")
        overlay_img.save(over_path, format="PNG")
        return f"/api/media/uploads/{stem}_orig.png", f"/api/media/uploads/{stem}_overlay.png"

    def _analyze_with_neu_det_onnx(
        self,
        image: Image.Image,
        save_stem: str | None = None,
        include_surface_signals: bool = True,
    ) -> dict[str, Any]:
        """Run real NEU-DET YOLOv8 ONNX object detector when trained weights are present."""
        assert self.onnx_session is not None
        imgsz = self._onnx_imgsz

        resized = image.resize((imgsz, imgsz), Image.Resampling.BILINEAR)
        arr = np.asarray(resized, dtype=np.float32) / 255.0
        inp = np.transpose(arr, (2, 0, 1))[None, ...]
        raw_out = self.onnx_session.run(None, {self._onnx_input_name: inp})[0]
        # YOLOv8 ONNX output shape: [1, 4 + nc, num_anchors]
        preds = np.squeeze(raw_out, axis=0).T
        nc = len(NEU_DET_CLASSES)

        scores = preds[:, 4 : 4 + nc]
        best_cls = np.argmax(scores, axis=1)
        best_conf = scores[np.arange(len(preds)), best_cls]
        valid_idx = np.flatnonzero(best_conf >= 0.25)

        candidates: list[dict[str, Any]] = []
        scale_x = image.width / imgsz
        scale_y = image.height / imgsz
        for idx in valid_idx:
            row = preds[idx]
            cx, cy, bw, bh = float(row[0]), float(row[1]), float(row[2]), float(row[3])
            x1 = max(0.0, (cx - bw / 2.0) * scale_x)
            y1 = max(0.0, (cy - bh / 2.0) * scale_y)
            x2 = min(float(image.width), (cx + bw / 2.0) * scale_x)
            y2 = min(float(image.height), (cy + bh / 2.0) * scale_y)
            if x2 > x1 and y2 > y1:
                candidates.append(
                    {"class_id": int(best_cls[idx]), "confidence": float(best_conf[idx]), "bbox_xyxy": [x1, y1, x2, y2]}
                )

        # Non-Maximum Suppression
        candidates.sort(key=lambda d: d["confidence"], reverse=True)
        kept: list[dict[str, Any]] = []
        for cand in candidates:
            if all(
                cand["class_id"] != k["class_id"] or compute_iou(cand["bbox_xyxy"], k["bbox_xyxy"]) < 0.45
                for k in kept
            ):
                kept.append(cand)
            if len(kept) >= 5:
                break

        signals = extract_surface_features(image)[1] if include_surface_signals else {}
        overlay = image.copy().convert("RGBA")
        heat_layer = Image.new("RGBA", image.size, (0, 0, 0, 0))
        draw = ImageDraw.Draw(heat_layer)
        boxes: list[dict[str, Any]] = []
        for k in kept:
            x1, y1, x2, y2 = k["bbox_xyxy"]
            raw_label = NEU_DET_CLASSES[k["class_id"]]
            boxes.append(
                {
                    "x": int(x1),
                    "y": int(y1),
                    "width": max(4, int(x2 - x1)),
                    "height": max(4, int(y2 - y1)),
                    "severity_score": round(k["confidence"], 4),
                    "confidence": round(k["confidence"], 4),
                    "label": raw_label,
                }
            )
            draw.rectangle([x1, y1, x2, y2], fill=(239, 68, 68, 36), outline=(239, 68, 68, 240), width=2)
            label_text = f"{raw_label} {k['confidence']:.0%}"
            text_y = max(2, int(y1) - 12)
            draw.rectangle([int(x1), text_y, min(image.width - 1, int(x1) + len(label_text) * 6 + 6), text_y + 11], fill=(41, 52, 58, 220))
            draw.text((int(x1) + 3, text_y + 1), label_text, fill=(255, 229, 217, 255))
        overlay_img = Image.alpha_composite(overlay, heat_layer).convert("RGB")

        orig_rel, over_rel = self._save_inspection_images(image, overlay_img, save_stem)

        meta = self.neu_det_meta or {}
        mver = meta.get("model_version", "NEU-DET-YOLOv8n-ONNX-v1.0")
        if kept:
            top = kept[0]
            dataset_label = NEU_DET_CLASSES[top["class_id"]]
            mapping = NEU_DET_TO_APP_MAPPING[dataset_label]
            app_cat = mapping["app_category"]
            mapping_rule = mapping["rule"]
            top_conf = round(top["confidence"], 4)
            disclaimer = (
                f"Prediction generated by {mver} trained on NEU-DET (6 hot-rolled steel defect classes; no normal class). "
                f"Dataset label '{dataset_label}' mapped via rule: {mapping_rule}"
            )
        else:
            dataset_label = None
            app_cat = "no_defect_detected"
            mapping_rule = (
                "No NEU-DET defect detections exceeded confidence threshold (0.25). "
                "NEU-DET contains 6 defect classes only and has no defect-free/normal training class."
            )
            top_conf = 0.0
            disclaimer = (
                f"No NEU-DET defect detections >= 25% confidence ({mver}). "
                "Because NEU-DET contains no normal/defect-free images, absence of a box is not a verified 'normal' pass."
            )

        prob_map = {c: 0.0 for c in NEU_DET_CLASSES}
        for k in kept:
            cname = NEU_DET_CLASSES[k["class_id"]]
            prob_map[cname] = max(prob_map[cname], round(k["confidence"], 4))

        return {
            "predicted_defect_category": app_cat,
            "dataset_label": dataset_label,
            "mapping_rule": mapping_rule,
            "is_defective": len(kept) > 0,
            "confidence": top_conf,
            "class_probabilities": prob_map,
            "prediction_source": "neu_det_onnx_detector",
            "model_provenance": "neu_det_real_onnx",
            "model_version": mver,
            "contains_normal_class": False,
            "model_disclaimer": disclaimer,
            "highlighted_regions": boxes,
            "original_image_url": orig_rel,
            "overlay_image_url": over_rel,
            "image_dimensions": {"width": image.width, "height": image.height},
            "feature_signals": signals,
        }

    def analyze_image(
        self,
        image: Image.Image,
        save_stem: str | None = None,
        detector: str = "auto",
        include_surface_signals: bool = True,
    ) -> dict[str, Any]:
        """Run CV pipeline: NEU-DET ONNX (auto/neu_det_onnx) or preserved synthetic RF fallback."""
        mode = (detector or "auto").strip().lower()
        if mode != "synthetic_rf":
            if self.neu_det_load_error is not None:
                raise RuntimeError(
                    f"Real NEU-DET ONNX detector failed to load ({self.neu_det_load_error}); "
                    "refusing to silently fall back to synthetic predictions."
                )
            if self.onnx_session is not None:
                return self._analyze_with_neu_det_onnx(
                    image, save_stem=save_stem, include_surface_signals=include_surface_signals
                )
            if mode == "neu_det_onnx":
                raise RuntimeError("NEU-DET ONNX detector is not loaded in this environment.")

        if self.model is None:
            raise RuntimeError("Vision model is not initialized.")

        feats, signals, abs_res = extract_surface_features(image)
        probs = self.model.predict_proba(feats.reshape(1, -1))[0]
        classes = [str(c) for c in self.model.classes_]
        prob_map = {str(cls): round(float(p), 4) for cls, p in zip(classes, probs)}
        best_idx = int(np.argmax(probs))
        predicted_class = str(classes[best_idx])
        confidence = round(float(probs[best_idx]), 4)

        boxes, overlay_img = self._localize_defects(image, abs_res, predicted_class)
        orig_rel, over_rel = self._save_inspection_images(image, overlay_img, save_stem)

        return {
            "predicted_defect_category": predicted_class,
            "dataset_label": None,
            "mapping_rule": "Synthetic 6-class demo inference only (Laptop Safe Mode; not a real-world industrial model).",
            "is_defective": predicted_class != "normal",
            "confidence": confidence,
            "class_probabilities": prob_map,
            "prediction_source": "trained_cv_model",
            "model_provenance": "synthetic_demo_fallback",
            "model_version": self.model_version,
            "model_disclaimer": (
                f"Synthetic Demo Prediction Only ({self.model_version}, Laptop Safe Mode): Generated from pre-saved synthetic "
                f"morphological & gradient RandomForest weights (4-fold synthetic validation={self.cv_accuracy:.1%}). "
                "This is NOT a real-world industrial model prediction."
            ),
            "highlighted_regions": boxes,
            "original_image_url": orig_rel,
            "overlay_image_url": over_rel,
            "image_dimensions": {"width": image.width, "height": image.height},
            "feature_signals": signals,
        }


vision_service = SurfaceVisionService()
