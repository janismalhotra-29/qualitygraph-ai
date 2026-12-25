# Python service and model training

The original FastAPI service and the training pipeline of the defect detector. The website does not call this service: its calculations were moved to `frontend/src/engine`, and `engineParity.test.ts` checks both give the same answers. It stays here as the reference, and as a starting point for a shared company server.

```bash
pip install -r requirements-dev.txt
python -m pytest
uvicorn app.main:app --reload --port 8000
```

## Real Industrial Dataset & CV Model Architecture (NEU-DET + Demo Fallback)

### Dataset Source, Licensing & Directory Layout (Externalized from Git)
- **Benchmark Dataset:** NEU Surface Defect Database (Northeastern University; Song & Yan, *Applied Surface Science*, 2013) covering **6 hot-rolled steel surface classes**: `crazing`, `inclusion`, `patches`, `pitted_surface`, `rolled-in_scale`, `scratches`.
- **Dataset & Pretrained Model Licensing:**
  - *NEU-DET Dataset:* Academic/research benchmark requiring attribution to Song & Yan (2013); obtain externally from the university source and do not redistribute raw images/XMLs in this repo.
  - *Pretrained Backbone (`yolov8n.pt` / Ultralytics):* Uses Ultralytics YOLOv8 (`AGPL-3.0` open-source license; commercial enterprise license required for closed-source proprietary distribution). Runtime inference uses `onnxruntime` (`MIT` license) on the exported ONNX graph.
  - *Repository Size Discipline:* Raw datasets (`backend/data/neu_det/`), training artifacts (`backend/data/neu_det_artifacts/`), `.venv_train/`, and model binaries (`*.onnx`, `*.pt`, `*.joblib`) are excluded via `.gitignore`.
- **Expected External Directory Structure:**
  ```text
  backend/data/neu_det/
  ├── IMAGES/        # *.jpg / *.png steel surface images
  └── ANNOTATIONS/   # *.xml Pascal VOC bounding-box annotations
  ```

### Training, Leakage Prevention & Evaluation Methodology
- **Pipeline (`backend/app/ml/`):**
  1. [neu_det_dataset.py](app/ml/neu_det_dataset.py): Parses Pascal VOC XML bounding boxes, validates images (`Image.verify()`), detects exact (`SHA-256`) and near-duplicate (`8x8 aHash`) images, and builds reproducible (`seed=42`) stratified `70/15/15` train/val/test YOLO splits with zero perceptual-hash leakage across splits.
  2. [neu_det_trainer.py](app/ml/neu_det_trainer.py): Trains/fine-tunes a lightweight `YOLOv8n` detector (requires `torch` + `ultralytics` in an isolated training venv), exports `backend/data/neu_det_yolov8n.onnx` for CPU inference via `onnxruntime`, and writes provenance to `backend/data/neu_det_model_meta.json`.
  3. [neu_det_evaluator.py](app/ml/neu_det_evaluator.py): Evaluates held-out test detections using greedy IoU (`>= 0.5`) matching to compute **Precision**, **Recall**, **F1**, **mAP@0.5** (all-point VOC interpolation), **mAP@0.5:0.95**, and a `(nc+1) x (nc+1)` **Confusion Matrix**.
- **Training Commands:**
  - *Laptop-Safe Low-Data Default (~180 images, 2 threads, single-process DataLoader):*
    ```bash
    cd backend
    python -m app.ml.neu_det_trainer --data-dir ./data/neu_det --max-per-class 30 --epochs 10 --imgsz 224 --batch 2 --workers 0 --threads 2 --seed 42
    ```
  - *Full Dataset (server/workstation):*
    ```bash
    cd backend
    python -m app.ml.neu_det_trainer --data-dir ./data/neu_det --full-dataset --epochs 40 --imgsz 320 --seed 42
    ```

### Model Provenance, Documented Label Mapping & Limitations
- **Laptop Safe Mode (Default Local Development):** By default (`LAPTOP_SAFE_MODE=true`, `TRAINING_ENABLED=false`, `MAX_CPU_THREADS=2`), **all real-world and synthetic model training is disabled**. Local development loads the pre-saved `SurfaceRF-v1.0-synthetic` RandomForest artifact (`backend/data/surface_defect_rf.joblib`) with zero PyTorch/Ultralytics or background training jobs required.
- **Active Model Status (`GET /api/vision/model-status`):** When `LAPTOP_SAFE_MODE=false` and `neu_det_yolov8n.onnx` + `neu_det_model_meta.json` exist, `SurfaceVisionService` uses the real ONNX detector (`model_provenance: "neu_det_real_onnx"`). In default Laptop Safe Mode (or when ONNX weights are absent), it runs `SurfaceRF-v1.0-synthetic` (`model_provenance: "synthetic_demo_fallback"`, 4-fold synthetic validation accuracy `98.8%` on generated metallic surface patches) and explicitly labels outputs as synthetic demo predictions.
- **Documented Dataset-to-App Mapping:** Raw NEU-DET labels are preserved in `dataset_label` alongside explicit `mapping_rule` metadata (`scratches → scratches`, `pitted_surface → pitting`, `patches/crazing/inclusion/rolled-in_scale → surface_defect`). NEU-DET classes are **never** silently mapped to unrelated classes such as `dents` or structural macro-`cracks`.
- **Defect DNA Descriptor Distinction:** `defect_dna_service.py` extracts a deterministic **handcrafted 20-D morphological/gradient/texture descriptor vector** (`descriptor_type: "handcrafted_20d_morphological"`, `has_learned_embedding: False`) and enforces cross-category caps so different defect types are not treated as identical.
- **No Unverified Claims:** Unperformed experiments remain `Proposed (Unverified)`; statistical associations explicitly note confounders and `correlation ≠ causation`; What-If simulations use deterministic production-record calculations only.

---

## Endpoints

- `GET /api/health` & `GET /api/vision/model-status` — Service health, active CV provenance, and NEU-DET readiness/blocker diagnostics.
- `GET /api/factories`, `POST /api/demo/reset`, `GET /api/dashboard/overview`, `GET /api/factory/{factory_id}/context` — Factory management and live executive KPIs.
- `POST /api/vision/analyze`, `GET /api/vision/samples` — Bounded image validation (`<= 10 MB`, `<= 25 MP`) and CV inference.
- `POST /api/import/preview`, `POST /api/import/commit`, `GET /api/import/sample/{dataset_type}` — CSV/Excel ingestion (`<= 15 MB`) with mapping & FK validation.
- `GET /api/analytics/root-cause`, `GET /api/graph/production`, `GET /api/impact/batches`, `PATCH /api/batches/{batch_id}/status` — Statistical root-cause, graph, and batch impact endpoints.
- `GET /api/defect-dna`, `POST /api/defect-dna/generate`, `GET /api/defect-dna/{inspection_id}/similar` — Defect DNA fingerprints and cross-batch similarity.
- `GET /api/blast-radius` — Multi-hop NetworkX lineage trace + uncertainty/missing-link audit.
- `GET /api/scenarios`, `POST /api/scenarios/run`, `GET /api/scenarios/export/csv`, `GET /api/scenarios/export/pdf` — Deterministic What-If simulations and exports.
- `GET/POST /api/investigations`, `GET/POST /api/experiments*`, `GET/POST/PATCH /api/actions*`, `GET /api/reports/investigation`, `GET /api/reports/export/csv`, `GET /api/reports/export/pdf` — Investigation workflows and reports.

---

