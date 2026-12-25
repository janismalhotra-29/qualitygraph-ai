# QUALITYGRAPH AI

**AI-Powered Manufacturing Quality Investigation, Production Lineage & Affected Batch Traceability Platform**

> *"QUALITYGRAPH AI doesn't just detect defective products. It helps small manufacturers reconstruct production evidence, investigate why defects may be happening, identify potentially affected inventory and decide what to inspect next."*

---

## Core Capabilities

1. **Plant Walkthrough and Overview Dashboard (`/`)**: A real-time 3D plant you walk into by scrolling, ending with a defect traced back to the selected plant's top-risk machine, material lot and supplier. Below it: Live KPIs, 14-day defect trend, and defect concentration across machines, suppliers, and shifts computed strictly from the application database, with a Demo Factory selector (`PrecisionForge MSME — Plant A` and `ApexAuto Castings — Plant B`).
2. **Defect Detection Studio (`/studio`)**: Upload metallic component images (`PNG`/`JPG`/`WEBP`, up to 10 MB) or run built-in metallic defect samples through the modular CV pipeline (`SurfaceRF-v1.0` RandomForest trained on morphological, Sobel gradient, Laplacian, and spatial residual features) with localized bounding overlays and linked production batch lineage.
3. **Production Data Import Centre (`/import`)**: Ingest scattered `.csv` and `.xlsx` factory registers (inspections, production batches, material lots, suppliers, maintenance logs) with automatic synonym column mapping, missing/duplicate/foreign-key validation, preview-before-commit, and downloadable sample templates.
4. **Root-Cause Investigation Lab (`/root-cause`)**: Statistical investigation engine using two-proportion Fisher exact tests, 95% Wilson confidence intervals, and relative risk across Suppliers, Material Lots, Machines, Shifts, Time Windows, Product Categories, and `Machine × Material Lot` interactions — with explicit confounders and *"correlation does not prove causation"* safeguards.
5. **Production Relationship Graph (`/graph`)**: Interactive multi-layer lineage visualization built with React Flow (`@xyflow/react`) and NetworkX connecting `Suppliers → Material Lots → Production Batches → Machines & Shifts → Defect Clusters`.
6. **Affected Batch Impact Analysis (`/impact`)**: Traces all inventory sharing suspected material lots, suppliers, or machines; splits exposure into `Awaiting Dispatch`, `Already Dispatched`, `In QC`, and `Quarantined`; explains inclusion reasons; and maintains disciplined status labels (`Needs inspection`, `Potentially affected`, `Under investigation`, `Verified defect`, `Cleared after inspection`).
7. **AI Experiment Planner (`/experiments`)**: Generates controlled 2×2 factorial verification protocols to decouple confounding hypotheses (e.g., Material Lot vs Machine Spindle), clearly separates proposed protocols from verified evidence, and updates investigation findings via Fisher exact testing when outcomes are logged.
8. **Corrective Actions & Reports (`/reports`)**: Print-ready investigation dossier with defect images, statistical evidence, affected batch inventory, experiment outcomes, corrective action tracking, and direct **PDF** and **CSV** exports.
9. **Defect Intelligence Workspace (`/intelligence`)**:
   - **Defect DNA**: Digital fingerprint per inspected defect (category, bbox, location %, relative area %, aspect ratio, elongation, edge sharpness, directional anisotropy, and 20-D visual descriptor embedding) with cross-batch visual similarity matching and side-by-side image/lineage comparison (explicitly distinguishing visual resemblance from root cause).
   - **Blast Radius Intelligence**: Multi-hop NetworkX downstream lineage trace from any `Supplier`, `Material Lot`, `Production Batch`, `Machine`, or `Shift` with explicit exposure statuses (`Confirmed Defect`, `Potentially Exposed`, `Awaiting Inspection`, `Under Investigation`, `Cleared`, `Dispatched — Review Required`), clickable node records, and missing-link uncertainty audits.
   - **What-If Simulator**: Deterministic containment modeling (`Quarantine Material Lot`, `Machine Outage Window`, `Increase Inspection Coverage`, `Hold Pre-Dispatch Inventory`) with side-by-side workload/cost comparison and PDF/CSV scenario report exports.

---

## How It Works

Everything runs in the browser. There is no server to start, wait for or pay for, and no factory data leaves the device.

```mermaid
flowchart LR
    Excel["Excel or CSV log"] --> Store
    Photo["Photo of a part"] --> Detector["Defect detector\n(YOLOv8n, ONNX, in a worker)"]
    Detector --> Person["Inspector decides"] --> Store
    Store[("Plant records\n(IndexedDB)")] --> Engine["Engine\n(plain TypeScript)"]
    Engine --> Pages["Dashboard, cause, affected batches,\nwhat-if, tests, report"]
    Pages -->|"hold, clear, assign"| Store
```

- **One set of records.** Every number on every page is computed from the same plant records, so pages cannot disagree. A saved photo check or an import shows up everywhere at once.
- **Same answers as the Python service.** `frontend/src/engine` replaces the calculations of the FastAPI service in `backend/`. `engineParity.test.ts` compares both on the demo plants, for every lot, machine, supplier, shift and defect type.
- **Early warning.** The dashboard replays the records day by day to find the first day from which they kept pointing at today's suspect, and counts what was made from it afterwards.
- **One way to change records.** Every change is a named function in `engine/changes.ts` that returns a new plant. `plantStore.changePlant` saves it, compares before and after, and adds it to the history, so every new feature gets saving, a history entry and undo for free.
- **Control chart.** A Shewhart p-chart with three-sigma limits. The normal rate comes from the days before the first warning.
- **Messages.** `engine/messages.ts` writes the daily summary and the supplier letter from the records. The app only opens WhatsApp or email; a person sends.
- **A link is not a cause.** The app names what bad parts share and offers a swap test to prove it.

Limits to know about: records live in one browser on one device (use "Download all records" as a backup), so several people cannot share them yet. That needs a shared server and sign-in. `lib/api.ts` is the one place to connect it, and `backend/` is a starting point. The website no longer calls `backend/`.

The two demo plants are made-up data. Their dates move forward so the last inspection is always yesterday, until you change something.

---

## Run It on a Laptop

Double-click `Start QualityGraph.bat`, or run `npm run build:site` once and then `npm run serve` in `frontend`. This serves ready-built files and uses far less memory than `npm run dev`, which is only needed while changing code. After a code change, run `npm run build:site` again.

**Check a part** (`/studio`) knows six steel surface defects only, so a photo without a marked defect is never reported as a pass, and a person always decides what goes on record.

**Import your records** (`/import`) reads one sheet with a row per inspected part. Only the batch and the result are needed. Lot, supplier, machine, shift and date let the app find what bad parts share.

---

## Frontend Structure

| Path (under `frontend/src`) | What lives there |
|---|---|
| `engine/` | All calculations and changes to records, as pure functions without React or browser code |
| `lib/plantStore.ts` | Loads and saves plants on the device |
| `lib/api.ts` | Connects the pages to the engine |
| `features/overview/` | Dashboard |
| `features/part-check/` | Photo checking and saving the result |
| `features/plant-walkthrough/` | The 3D entrance. `timeline.ts` holds the whole choreography, `scene/` one file per area of the plant |
| `components/shell/` | Navigation, footer and guided tour |
| `app/globals.css` | Design tokens. Components use token classes such as `bg-ink` or `text-fault`, never raw hex values |

The walkthrough lowers its own quality on slow devices, and falls back to the stills in `public/walkthrough` when WebGL is missing, the device is too slow, or the visitor prefers reduced motion. After changing the scene, open `/?quality=high` to hold full quality and capture new stills.

---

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
  1. [neu_det_dataset.py](backend/app/ml/neu_det_dataset.py): Parses Pascal VOC XML bounding boxes, validates images (`Image.verify()`), detects exact (`SHA-256`) and near-duplicate (`8x8 aHash`) images, and builds reproducible (`seed=42`) stratified `70/15/15` train/val/test YOLO splits with zero perceptual-hash leakage across splits.
  2. [neu_det_trainer.py](backend/app/ml/neu_det_trainer.py): Trains/fine-tunes a lightweight `YOLOv8n` detector (requires `torch` + `ultralytics` in an isolated training venv), exports `backend/data/neu_det_yolov8n.onnx` for CPU inference via `onnxruntime`, and writes provenance to `backend/data/neu_det_model_meta.json`.
  3. [neu_det_evaluator.py](backend/app/ml/neu_det_evaluator.py): Evaluates held-out test detections using greedy IoU (`>= 0.5`) matching to compute **Precision**, **Recall**, **F1**, **mAP@0.5** (all-point VOC interpolation), **mAP@0.5:0.95**, and a `(nc+1) x (nc+1)` **Confusion Matrix**.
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

## Python Service Endpoints (Reference)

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

## Local Setup & Execution

### 1. Backend (FastAPI)

```bash
cd backend
cp .env.example .env
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Run automated backend tests:
```bash
cd backend
python -m pytest -v
```

### 2. Frontend (Next.js)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`. The **Guided tour** (play) button in the top bar tells the whole story in seven steps.

---

## Google Cloud Run Deployment

Both `backend/Dockerfile` and `frontend/Dockerfile` are Cloud Run ready (`PORT` environment variable aware).

1. Deploy backend with `DATABASE_URL` pointing to Cloud SQL (PostgreSQL) or Supabase and optional `GEMINI_API_KEY`:
   ```bash
   gcloud run deploy qualitygraph-api --source ./backend --region us-central1 --allow-unauthenticated
   ```
2. Deploy frontend pointing `NEXT_PUBLIC_API_URL` to the deployed backend URL:
   ```bash
   gcloud run deploy qualitygraph-web --source ./frontend --region us-central1 --allow-unauthenticated
   ```
