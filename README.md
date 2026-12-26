# QualityGraph AI

[![Tests](https://github.com/janismalhotra-29/qualitygraph-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/janismalhotra-29/qualitygraph-ai/actions/workflows/ci.yml)

**Helps small factories find why parts go bad, and stop them before they ship.**

A factory finds a bad part. Was it the metal, the machine or the shift? While people argue, more bad parts are made. QualityGraph AI compares every inspected part, names the one source to check first, lists every batch made from it, and helps stop, prove and report it. It runs entirely in the browser, offline, on a basic laptop.

**[Open the live app](https://qualitygraph-ai.vercel.app/)**. Nothing to install.

![The opening: an engineer in front of the plant](docs/opening.jpg)

![Dashboard naming the material lot to check first](docs/dashboard.png)

## What it does

| Step | Feature |
|---|---|
| **Detect** | Checks steel photos for six surface defects with a YOLOv8n model that runs on the device. An inspector makes the final decision |
| **Find the cause** | Compares lots, machines, suppliers and shifts with Fisher's exact test, relative risk and Wilson intervals |
| **Check the settings** | Compares speed, temperature and other measurements between good and bad parts from the same machine |
| **Warn early** | Replays the records day by day to show when the problem first stood out, and what was made afterwards |
| **Contain** | Lists affected batches and puts them on hold in one click. From the dashboard, a held batch leaves only after enough parts were inspected, or with a reason on record |
| **Prove** | Plans a swap test that separates the material from the machine, and evaluates the result |
| **Count the cost** | Turns the factory's own numbers into rupees lost each month, and what an earlier warning might save |
| **Report** | Writes the supplier complaint, the daily summary and a printable report from the records |
| **Bring your data** | Imports the Excel or CSV log a factory already keeps, matches its columns and explains every rejected row |

| Photo check | Supplier letter |
|---|---|
| ![A photo with the defect marked](docs/photo-check.png) | ![A complaint written from the records](docs/supplier-letter.png) |

## Tested on a real factory

The demo plants are made up, so the app was also given records it was not designed around: 540 print jobs from a printing plant in Tennessee, 1990 to 1994 ([Cylinder Bands, UCI](https://doi.org/10.24432/C50C7B)). It is built in as "Printing plant, USA".

**What it found.** From the first 271 jobs it named press 815 (34 of 56 bad, against 53 of 215 elsewhere). In the next 203 jobs, which it had not seen, that press was again the worst: 14 of 23 bad, against 61 of 180. Slow press speed came out as a possible link only.

**What broke, and was fixed because of it:**

| Problem | Fix |
|---|---|
| No row could be imported: dates like `19910108`, blanks as `?`, results called `band` and `noband` | Reads them, and asks what unknown result words mean |
| A job that ran on two presses was counted on the first one | Each share is kept apart |
| With machines shuffled between jobs, 12% of the shuffles still accused one, because parts of a job share their fate | Counts are shrunk by how much batches vary. Now 4.5% |
| The last 66 rows hold only bad jobs, which made speed look like a clear link | The app warns when good parts stop being recorded, and that stretch is left out here |

This is one factory and one data set. It shows the method can work on real records, not that it always will.

## How it is built

```mermaid
flowchart LR
    Excel["Excel or CSV log"] --> Store
    Photo["Photo of a part"] --> Detector["Detector\n(ONNX in a web worker)"]
    Detector --> Person["Inspector decides"] --> Store
    Store[("Plant records\n(IndexedDB)")] --> Engine["Engine\n(pure TypeScript)"]
    Engine --> Pages["Pages\n(Next.js, React)"]
    Pages -->|"named change"| Store
```

**Next.js 15, React 19, TypeScript, Tailwind, Three.js, Recharts, React Flow, ONNX Runtime Web.** The model was trained with Python, PyTorch and Ultralytics.

Decisions worth explaining:

- **No server.** The first version used FastAPI. It slept on free hosting and slowed small laptops. The calculations moved to a pure TypeScript engine, and tests compare it with the Python answers on both demo plants.
- **One way to change records.** Every change is a named function that returns a new plant. The store saves it, compares before and after, and lists it, so every feature gets saving, history and undo for free.
- **One table for every list.** Batches, machines, lots, suppliers and the rest describe their columns, and one component does search, filters, sorting, pages and details. It replaced near-identical code on each page and made the project about 2,700 lines shorter.
- **Preview equals import.** The import preview runs the real import on a copy, so the two cannot disagree.
- **Few false alarms.** Compare enough lots and machines, and one looks bad by luck. The app asks for stronger evidence the more it compares (Bonferroni). In 1,000 simulated healthy plants, replayed day by day, wrong accusations fell from 31% to 3%, while a bad lot was still found 97% of the time.
- **A link is not a cause.** The app says what bad parts share, and offers a test to prove it. It never calls a photo without a marked defect a pass.
- **Privacy.** Records and photos stay on the device.

## Detector results

YOLOv8n, fine-tuned for 45 epochs on NEU-DET (1,440 training and 360 validation images). Measured on the validation images; there was no separate test set.

| mAP@0.5 | mAP@0.5:0.95 | Precision | Recall |
|---|---|---|---|
| 0.723 | 0.401 | 0.746 | 0.604 |

Best on patches (0.93) and scratches (0.85), weakest on crazing (0.45) and rolled-in scale (0.51). Recall of 0.60 means it misses defects, which is why a person decides.

## Run it

Needs [Node.js](https://nodejs.org) 20 or newer. On Windows, double-click `Start QualityGraph.bat`. Otherwise:

```bash
cd frontend
npm install
npm run build:site
npm run serve        # http://localhost:3000
```

`npm run dev` is for changing code and needs far more memory.

## Tests

```bash
cd frontend
npm test             # calculations, storage, import, pages
npm run build:site && npm run serve
npm run test:e2e     # in Chrome, in a second terminal; includes WCAG 2.2 AA checks with axe
```

GitHub runs these and the Python tests on every push.

## Where things are

| Path | What lives there |
|---|---|
| `frontend/src/engine/` | All calculations and changes to records, without React or browser code |
| `frontend/src/lib/` | Saving on the device, reading spreadsheets, answering page requests |
| `frontend/src/features/` | Dashboard, photo check and 3D entrance |
| `frontend/src/app/` | One folder per page |
| `frontend/public/detector/` | The trained model and its worker |
| `backend/` | The original Python service and the training pipeline ([details](backend/README.md)) |

## Limits

- Two of the three built-in plants are made-up data. Their dates move forward, so the last inspection is always yesterday until you change something.
- The detector knows six steel surface defects. It does not know cracks, dents or other materials.
- Records live in one browser. **Fix and report → History and backup** saves them to a file. Several people working together would need a shared server and sign-in.
- It was tested on published records of a real factory, but nobody has used it at work yet.

## Credits

Real factory records: Bob Evans, RR Donnelley & Sons, *Cylinder Bands*, UCI Machine Learning Repository, CC BY 4.0. Customer and cylinder names were left out. Photos: NEU Surface Defect Database, K. Song and Y. Yan, *Applied Surface Science*, 2013. The detector is based on [Ultralytics YOLOv8](https://github.com/ultralytics/ultralytics), which is AGPL-3.0; a closed-source product would need their commercial license.
