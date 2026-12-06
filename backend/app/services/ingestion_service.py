"""Production CSV/Excel ingestion, intelligent column mapping, and relational validation service."""

from __future__ import annotations

import io
import re
import uuid
from typing import Any

import pandas as pd
from sqlalchemy.orm import Session

from app.db.models import (
    InspectionRecord,
    Machine,
    MaintenanceRecord,
    MaterialLot,
    ProductionBatch,
    Supplier,
)

TARGET_SCHEMAS: dict[str, dict[str, Any]] = {
    "inspections": {
        "required": ["product_code", "batch_code", "defect_status"],
        "optional": [
            "product_category",
            "inspection_type",
            "inspection_date",
            "defect_category",
            "notes",
            "inspector_name",
        ],
        "synonyms": {
            "product_code": ["product_id", "product_code", "part_id", "serial", "serial_no", "unit_id"],
            "batch_code": ["batch_id", "batch_code", "lot_batch", "work_order", "wo_id"],
            "defect_status": ["defect_status", "is_defective", "status", "qc_result", "pass_fail", "defective"],
            "defect_category": ["defect_category", "defect_type", "failure_mode", "defect"],
            "product_category": ["product_category", "category", "part_type", "component"],
            "inspection_type": ["inspection_type", "check_type", "method"],
            "inspection_date": ["inspection_date", "date", "checked_at", "timestamp"],
            "notes": ["notes", "remarks", "comments"],
            "inspector_name": ["inspector_name", "inspector", "operator"],
        },
    },
    "batches": {
        "required": ["batch_code", "material_lot_code", "machine_code", "shift", "production_date"],
        "optional": ["product_category", "product_name", "quantity_produced", "unit_cost_usd", "dispatch_status"],
        "synonyms": {
            "batch_code": ["batch_id", "batch_code", "work_order", "lot_run"],
            "material_lot_code": ["material_lot", "lot_id", "lot_code", "raw_material_lot", "material_lot_code"],
            "machine_code": ["machine_id", "machine_code", "equipment", "cell_id"],
            "shift": ["shift", "production_shift", "shift_name"],
            "production_date": ["production_date", "prod_date", "date", "mfg_date"],
            "product_category": ["product_category", "category", "part_family"],
            "product_name": ["product_name", "part_name", "sku_name"],
            "quantity_produced": ["quantity_produced", "qty", "quantity", "units"],
            "unit_cost_usd": ["unit_cost_usd", "unit_cost", "cost"],
            "dispatch_status": ["dispatch_status", "shipping_status", "inventory_state"],
        },
    },
    "material_lots": {
        "required": ["lot_code", "supplier_code", "material_type"],
        "optional": ["grade", "received_date", "quantity_kg", "certificate_status"],
        "synonyms": {
            "lot_code": ["material_lot", "lot_id", "lot_code", "heat_number"],
            "supplier_code": ["supplier_id", "supplier_code", "vendor_id", "vendor_code"],
            "material_type": ["material_type", "material", "alloy_type"],
            "grade": ["grade", "alloy_grade", "spec"],
            "received_date": ["received_date", "receipt_date", "date"],
            "quantity_kg": ["quantity_kg", "weight_kg", "qty_kg"],
            "certificate_status": ["certificate_status", "coa_status", "cert_status"],
        },
    },
    "suppliers": {
        "required": ["supplier_code", "name"],
        "optional": ["material_specialty", "region", "quality_tier"],
        "synonyms": {
            "supplier_code": ["supplier_id", "supplier_code", "vendor_id"],
            "name": ["name", "supplier_name", "vendor_name", "company"],
            "material_specialty": ["material_specialty", "specialty", "materials"],
            "region": ["region", "location", "state", "city"],
            "quality_tier": ["quality_tier", "tier", "rating"],
        },
    },
    "maintenance": {
        "required": ["machine_code", "maintenance_date", "maintenance_type"],
        "optional": ["technician", "notes", "downtime_hours"],
        "synonyms": {
            "machine_code": ["machine_id", "machine_code", "asset_id"],
            "maintenance_date": ["maintenance_date", "date", "service_date"],
            "maintenance_type": ["maintenance_type", "service_type", "work_type"],
            "technician": ["technician", "engineer", "tech"],
            "notes": ["notes", "findings", "remarks"],
            "downtime_hours": ["downtime_hours", "downtime", "hours"],
        },
    },
}


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", str(s).strip().lower()).strip("_")


def suggest_column_mapping(columns: list[str], dataset_type: str) -> dict[str, str]:
    schema = TARGET_SCHEMAS.get(dataset_type)
    if not schema:
        raise ValueError(f"Unsupported dataset type: {dataset_type}")

    norm_to_raw = {_norm(c): c for c in columns}
    mapping: dict[str, str] = {}
    used_raw: set[str] = set()

    for target_field, candidates in schema["synonyms"].items():
        for cand in candidates:
            if cand in norm_to_raw and norm_to_raw[cand] not in used_raw:
                mapping[target_field] = norm_to_raw[cand]
                used_raw.add(norm_to_raw[cand])
                break
        if target_field not in mapping:
            # Partial substring match fallback
            for n_col, raw_col in norm_to_raw.items():
                if raw_col in used_raw:
                    continue
                if any(cand in n_col or n_col in cand for cand in candidates):
                    mapping[target_field] = raw_col
                    used_raw.add(raw_col)
                    break
    return mapping


def parse_tabular_file(content: bytes, filename: str) -> pd.DataFrame:
    if not content:
        raise ValueError("Uploaded file is empty.")
    lower = filename.lower()
    try:
        if lower.endswith(".csv"):
            try:
                df = pd.read_csv(io.BytesIO(content))
            except UnicodeDecodeError:
                df = pd.read_csv(io.BytesIO(content), encoding="latin1")
        elif lower.endswith((".xlsx", ".xls")):
            df = pd.read_excel(io.BytesIO(content))
        else:
            raise ValueError("Unsupported file type. Upload a .csv or .xlsx production file.")
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"Could not parse tabular file: {exc}") from exc

    if df.empty or len(df.columns) == 0:
        raise ValueError("Uploaded file contains no data rows.")
    df = df.fillna("")
    return df


def _is_truthy_defect(val: Any) -> bool:
    s = str(val).strip().lower()
    if s in {"1", "true", "yes", "defective", "defect", "fail", "failed", "reject", "rejected", "ng"}:
        return True
    if s in {"0", "false", "no", "normal", "pass", "passed", "ok", "good", "clear"}:
        return False
    return False


def validate_and_preview(
    db: Session,
    factory_id: str,
    dataset_type: str,
    df: pd.DataFrame,
    custom_mapping: dict[str, str] | None = None,
) -> dict[str, Any]:
    if dataset_type not in TARGET_SCHEMAS:
        raise ValueError(f"Unsupported dataset type: {dataset_type}")

    columns = [str(c) for c in df.columns]
    suggested = suggest_column_mapping(columns, dataset_type)
    mapping = custom_mapping if custom_mapping is not None else suggested
    schema = TARGET_SCHEMAS[dataset_type]

    # Reference lookups for FK integrity
    existing_suppliers = {s.supplier_code: s.id for s in db.query(Supplier).filter(Supplier.factory_id == factory_id)}
    existing_lots = {l.lot_code: l.id for l in db.query(MaterialLot).filter(MaterialLot.factory_id == factory_id)}
    existing_machines = {m.machine_code: m.id for m in db.query(Machine).filter(Machine.factory_id == factory_id)}
    existing_batches = {b.batch_code: b.id for b in db.query(ProductionBatch).filter(ProductionBatch.factory_id == factory_id)}
    existing_inspections = {i.product_code for i in db.query(InspectionRecord).filter(InspectionRecord.factory_id == factory_id)}

    issues: list[dict[str, Any]] = []
    missing_required_cols = [req for req in schema["required"] if not mapping.get(req)]
    if missing_required_cols:
        issues.append(
            {
                "row": 0,
                "severity": "error",
                "field": ", ".join(missing_required_cols),
                "message": f"Required target columns are unmapped: {', '.join(missing_required_cols)}",
            }
        )

    seen_keys: set[str] = set()
    valid_row_count = 0
    error_row_count = 0
    rows_records = df.to_dict(orient="records")

    for idx, row in enumerate(rows_records, start=1):
        row_has_error = False

        def get_val(target_field: str) -> str:
            src = mapping.get(target_field, "")
            return str(row.get(src, "")).strip() if src else ""

        for req in schema["required"]:
            if mapping.get(req) and not get_val(req):
                issues.append(
                    {"row": idx, "severity": "error", "field": req, "message": f"Missing required value for '{req}'."}
                )
                row_has_error = True

        if dataset_type == "inspections":
            pcode = get_val("product_code")
            bcode = get_val("batch_code")
            if pcode:
                if pcode in seen_keys or pcode in existing_inspections:
                    issues.append(
                        {"row": idx, "severity": "warning", "field": "product_code", "message": f"Duplicate product_code '{pcode}'."}
                    )
                seen_keys.add(pcode)
            if bcode and bcode not in existing_batches:
                issues.append(
                    {"row": idx, "severity": "error", "field": "batch_code", "message": f"Unknown batch_code '{bcode}' (not in factory batches)."}
                )
                row_has_error = True

        elif dataset_type == "batches":
            bcode = get_val("batch_code")
            lcode = get_val("material_lot_code")
            mcode = get_val("machine_code")
            qty_raw = get_val("quantity_produced")
            cost_raw = get_val("unit_cost_usd")
            if qty_raw:
                try:
                    qty_val = float(qty_raw)
                    if not (qty_val > 0 and qty_val < float("inf")):
                        issues.append({"row": idx, "severity": "error", "field": "quantity_produced", "message": "Quantity must be a finite positive number."})
                        row_has_error = True
                except ValueError:
                    issues.append({"row": idx, "severity": "error", "field": "quantity_produced", "message": f"Invalid numeric quantity '{qty_raw}'."})
                    row_has_error = True
            if cost_raw:
                try:
                    cost_val = float(cost_raw)
                    if not (cost_val >= 0 and cost_val < float("inf")):
                        issues.append({"row": idx, "severity": "error", "field": "unit_cost_usd", "message": "Unit cost must be a finite non-negative number."})
                        row_has_error = True
                except ValueError:
                    issues.append({"row": idx, "severity": "error", "field": "unit_cost_usd", "message": f"Invalid numeric cost '{cost_raw}'."})
                    row_has_error = True
            if bcode:
                if bcode in seen_keys or bcode in existing_batches:
                    issues.append(
                        {"row": idx, "severity": "warning", "field": "batch_code", "message": f"Duplicate batch_code '{bcode}'."}
                    )
                seen_keys.add(bcode)
            if lcode and lcode not in existing_lots:
                issues.append(
                    {"row": idx, "severity": "error", "field": "material_lot_code", "message": f"Unknown material lot '{lcode}'."}
                )
                row_has_error = True
            if mcode and mcode not in existing_machines:
                issues.append(
                    {"row": idx, "severity": "error", "field": "machine_code", "message": f"Unknown machine '{mcode}'."}
                )
                row_has_error = True

        elif dataset_type == "material_lots":
            lcode = get_val("lot_code")
            scode = get_val("supplier_code")
            if lcode:
                if lcode in seen_keys or lcode in existing_lots:
                    issues.append(
                        {"row": idx, "severity": "warning", "field": "lot_code", "message": f"Duplicate lot_code '{lcode}'."}
                    )
                seen_keys.add(lcode)
            if scode and scode not in existing_suppliers:
                issues.append(
                    {"row": idx, "severity": "error", "field": "supplier_code", "message": f"Unknown supplier_code '{scode}'."}
                )
                row_has_error = True

        elif dataset_type == "suppliers":
            scode = get_val("supplier_code")
            if scode:
                if scode in seen_keys or scode in existing_suppliers:
                    issues.append(
                        {"row": idx, "severity": "warning", "field": "supplier_code", "message": f"Duplicate supplier_code '{scode}'."}
                    )
                seen_keys.add(scode)

        elif dataset_type == "maintenance":
            mcode = get_val("machine_code")
            if mcode and mcode not in existing_machines:
                issues.append(
                    {"row": idx, "severity": "error", "field": "machine_code", "message": f"Unknown machine '{mcode}'."}
                )
                row_has_error = True

        if row_has_error:
            error_row_count += 1
        else:
            valid_row_count += 1

    return {
        "dataset_type": dataset_type,
        "total_rows": len(rows_records),
        "valid_rows": valid_row_count,
        "error_rows": error_row_count,
        "source_columns": columns,
        "target_fields": schema["required"] + schema["optional"],
        "required_fields": schema["required"],
        "suggested_mapping": mapping,
        "issues": issues[:60],
        "preview_rows": rows_records[:15],
        "all_rows": rows_records,
    }


def commit_import(
    db: Session,
    factory_id: str,
    dataset_type: str,
    mapping: dict[str, str],
    rows: list[dict[str, Any]],
) -> dict[str, Any]:
    existing_suppliers = {s.supplier_code: s.id for s in db.query(Supplier).filter(Supplier.factory_id == factory_id)}
    existing_lots = {l.lot_code: l.id for l in db.query(MaterialLot).filter(MaterialLot.factory_id == factory_id)}
    existing_machines = {m.machine_code: m.id for m in db.query(Machine).filter(Machine.factory_id == factory_id)}
    existing_batches = {b.batch_code: b.id for b in db.query(ProductionBatch).filter(ProductionBatch.factory_id == factory_id)}

    inserted = 0
    skipped = 0

    for row in rows:
        def val(field: str, default: str = "") -> str:
            src = mapping.get(field, "")
            v = str(row.get(src, "")).strip() if src else ""
            return v or default

        if dataset_type == "suppliers":
            scode = val("supplier_code")
            name = val("name")
            if not scode or not name or scode in existing_suppliers:
                skipped += 1
                continue
            sup = Supplier(
                id=f"sup_{uuid.uuid4().hex[:8]}",
                factory_id=factory_id,
                supplier_code=scode,
                name=name,
                material_specialty=val("material_specialty", "Industrial Metals"),
                region=val("region", "India"),
                quality_tier=val("quality_tier", "Tier-1"),
            )
            db.add(sup)
            existing_suppliers[scode] = sup.id
            inserted += 1

        elif dataset_type == "material_lots":
            lcode = val("lot_code")
            scode = val("supplier_code")
            if not lcode or scode not in existing_suppliers or lcode in existing_lots:
                skipped += 1
                continue
            lot = MaterialLot(
                id=f"lot_{uuid.uuid4().hex[:8]}",
                factory_id=factory_id,
                lot_code=lcode,
                supplier_id=existing_suppliers[scode],
                material_type=val("material_type", "Metal Stock"),
                grade=val("grade", "Standard"),
                received_date=val("received_date", "2026-12-01"),
                quantity_kg=float(val("quantity_kg", "500") or 500),
                certificate_status=val("certificate_status", "Verified"),
            )
            db.add(lot)
            existing_lots[lcode] = lot.id
            inserted += 1

        elif dataset_type == "batches":
            bcode = val("batch_code")
            lcode = val("material_lot_code")
            mcode = val("machine_code")
            if not bcode or lcode not in existing_lots or mcode not in existing_machines or bcode in existing_batches:
                skipped += 1
                continue
            qty_str = val("quantity_produced", "100")
            cost_str = val("unit_cost_usd", "15.0")
            bth = ProductionBatch(
                id=f"bth_{uuid.uuid4().hex[:8]}",
                factory_id=factory_id,
                batch_code=bcode,
                product_category=val("product_category", "Machined Component"),
                product_name=val("product_name", bcode),
                material_lot_id=existing_lots[lcode],
                machine_id=existing_machines[mcode],
                shift=val("shift", "Day"),
                production_date=val("production_date", "2026-12-01"),
                quantity_produced=int(float(qty_str)),
                unit_cost_usd=float(cost_str),
                dispatch_status=val("dispatch_status", "in_qc"),
                investigation_status="needs_inspection",
            )
            db.add(bth)
            existing_batches[bcode] = bth.id
            inserted += 1

        elif dataset_type == "inspections":
            pcode = val("product_code")
            bcode = val("batch_code")
            if not pcode or bcode not in existing_batches:
                skipped += 1
                continue
            is_def = _is_truthy_defect(val("defect_status", "normal"))
            dcat = val("defect_category", "surface_defect" if is_def else "normal").lower().replace(" ", "_")
            if not is_def:
                dcat = "normal"
            db.add(
                InspectionRecord(
                    id=f"insp_{uuid.uuid4().hex[:8]}",
                    factory_id=factory_id,
                    product_code=pcode,
                    batch_id=existing_batches[bcode],
                    product_category=val("product_category", "Machined Component"),
                    inspection_type=val("inspection_type", "CSV/Excel Import"),
                    inspection_date=val("inspection_date", "2026-12-01"),
                    is_defective=is_def,
                    defect_category=dcat,
                    confidence=None,
                    prediction_source="manual_qc",
                    model_version="ImportedRecord",
                    notes=val("notes", "Imported from production register."),
                    inspector_name=val("inspector_name", "Imported Log"),
                )
            )
            inserted += 1

        elif dataset_type == "maintenance":
            mcode = val("machine_code")
            if mcode not in existing_machines:
                skipped += 1
                continue
            db.add(
                MaintenanceRecord(
                    id=f"mnt_{uuid.uuid4().hex[:8]}",
                    factory_id=factory_id,
                    machine_id=existing_machines[mcode],
                    maintenance_date=val("maintenance_date", "2026-12-01"),
                    maintenance_type=val("maintenance_type", "Scheduled Check"),
                    technician=val("technician", "Plant Maintenance"),
                    notes=val("notes", "Imported maintenance log."),
                    downtime_hours=float(val("downtime_hours", "1.0") or 1.0),
                )
            )
            inserted += 1

    db.commit()
    return {"inserted": inserted, "skipped": skipped, "dataset_type": dataset_type}


SAMPLE_DATASETS: dict[str, list[dict[str, Any]]] = {
    "inspections": [
        {
            "part_id": "PRD-2026-121-901",
            "batch_id": "BTH-2026-121",
            "category": "Valve Housing",
            "check_type": "Incoming Final QC",
            "date": "2026-12-02",
            "qc_result": "defective",
            "defect_type": "cracks",
            "inspector": "R. Verma",
            "remarks": "Hairline bore crack observed on housing collar.",
        },
        {
            "part_id": "PRD-2026-121-902",
            "batch_id": "BTH-2026-121",
            "category": "Valve Housing",
            "check_type": "Incoming Final QC",
            "date": "2026-12-02",
            "qc_result": "defective",
            "defect_type": "pitting",
            "inspector": "R. Verma",
            "remarks": "Micro-pitting near mounting lug.",
        },
        {
            "part_id": "PRD-2026-120-903",
            "batch_id": "BTH-2026-120",
            "category": "Hydraulic Flange",
            "check_type": "Incoming Final QC",
            "date": "2026-12-02",
            "qc_result": "pass",
            "defect_type": "normal",
            "inspector": "R. Verma",
            "remarks": "Surface finish within Ra 0.8um spec.",
        },
    ],
    "batches": [
        {
            "batch_id": "BTH-2026-125",
            "part_family": "Valve Housing",
            "part_name": "VH-72 CNC Housing",
            "material_lot": "LOT-AL7075-09B",
            "machine_id": "MCH-CNC-02",
            "shift": "Night",
            "prod_date": "2026-12-02",
            "qty": 120,
            "unit_cost": 24.0,
            "shipping_status": "awaiting_dispatch",
        },
        {
            "batch_id": "BTH-2026-126",
            "part_family": "Hydraulic Flange",
            "part_name": "HF-40 Aluminum Flange",
            "material_lot": "LOT-AL7075-09A",
            "machine_id": "MCH-CNC-01",
            "shift": "Day",
            "prod_date": "2026-12-02",
            "qty": 160,
            "unit_cost": 14.5,
            "shipping_status": "in_qc",
        },
    ],
    "maintenance": [
        {
            "machine_id": "MCH-CNC-02",
            "service_date": "2026-12-02",
            "work_type": "Coolant Pump Pressure Check",
            "technician": "S. Kulkarni",
            "downtime": 1.5,
            "remarks": "Pressure drop 18% recorded at Night-shift line peak.",
        }
    ],
}
