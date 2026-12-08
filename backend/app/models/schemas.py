"""Pydantic schemas for request validation and typed API responses."""

from __future__ import annotations

from typing import Any, Optional
from pydantic import BaseModel, ConfigDict, Field


class FactoryOut(BaseModel):
    id: str
    name: str
    industry: str
    location: str
    is_demo: bool


class KPIBlock(BaseModel):
    total_inspected: int
    defective_products: int
    defect_rate_pct: float
    batches_under_investigation: int
    potentially_affected_inventory: int
    estimated_scrap_rework_cost_usd: float
    high_priority_alerts: int


class DashboardOverviewResponse(BaseModel):
    factory: FactoryOut
    is_demo_data: bool
    demo_banner: str
    kpis: KPIBlock
    factory_health: dict[str, Any] = Field(default_factory=dict)
    defect_distribution: list[dict[str, Any]] = Field(default_factory=list)
    defect_trend: list[dict[str, Any]]
    defects_by_machine: list[dict[str, Any]]
    defects_by_supplier: list[dict[str, Any]]
    defects_by_shift: list[dict[str, Any]]
    recent_inspections: list[dict[str, Any]]
    active_investigations: list[dict[str, Any]]
    priority_actions: list[dict[str, Any]]


class VisionAnalysisResponse(BaseModel):
    inspection_id: str
    product_code: str
    batch_id: Optional[str] = None
    batch_code: Optional[str] = None
    product_category: str
    inspection_type: str
    predicted_defect_category: str
    is_defective: bool
    confidence: Optional[float] = None
    class_probabilities: dict[str, float]
    prediction_source: str
    model_version: str
    model_disclaimer: str
    highlighted_regions: list[dict[str, Any]]
    original_image_url: str
    overlay_image_url: str
    image_dimensions: dict[str, int]
    feature_signals: dict[str, float]
    linked_batch_context: Optional[dict[str, Any]] = None


class MappingPreviewRequest(BaseModel):
    factory_id: str
    dataset_type: str = Field(..., description="inspections | batches | suppliers | material_lots | maintenance")


class ImportCommitRequest(BaseModel):
    factory_id: str
    dataset_type: str
    column_mapping: dict[str, str]
    rows: list[dict[str, Any]]


class InvestigationCreateRequest(BaseModel):
    factory_id: str
    title: str = Field(..., min_length=4, max_length=200)
    suspected_factor_type: str
    suspected_factor_id: str
    trigger_inspection_id: Optional[str] = None
    priority: str = "high"
    summary: str = Field(..., min_length=10)


class ExperimentGenerateRequest(BaseModel):
    factory_id: str
    investigation_id: Optional[str] = None
    hypothesis_a: Optional[str] = None
    hypothesis_b: Optional[str] = None
    focus_lot_id: Optional[str] = None
    focus_machine_id: Optional[str] = None


class ExperimentOutcomeRequest(BaseModel):
    factory_id: Optional[str] = None
    group_a_tested: int = Field(..., ge=1, le=100000)
    group_a_defects: int = Field(..., ge=0, le=100000)
    group_b_tested: int = Field(..., ge=1, le=100000)
    group_b_defects: int = Field(..., ge=0, le=100000)
    outcome_notes: str = Field(..., min_length=5)


class BatchStatusUpdateRequest(BaseModel):
    factory_id: Optional[str] = None
    investigation_status: str = Field(
        ...,
        pattern="^(cleared_after_inspection|needs_inspection|potentially_affected|under_investigation|verified_defect)$",
    )
    notes: Optional[str] = None


class CorrectiveActionUpdateRequest(BaseModel):
    factory_id: Optional[str] = None
    status: str = Field(..., pattern="^(pending|in_progress|verified)$")
    notes: Optional[str] = None


class BulkVisionResultItem(BaseModel):
    model_config = ConfigDict(extra="ignore")

    filename: str = Field(..., min_length=1, max_length=255)
    ground_truth: Optional[str] = None
    predicted_class: str = ""
    confidence: float = Field(0.0, ge=0.0, le=1.0)
    detection_count: int = Field(0, ge=0)
    bounding_boxes: list[dict[str, Any]] = Field(default_factory=list)
    evaluation_status: Optional[str] = None


class BulkVisionExportCsvRequest(BaseModel):
    archive_name: Optional[str] = Field(default="bulk_vision_results", max_length=150)
    results: list[BulkVisionResultItem] = Field(..., min_length=1, max_length=500)


class CorrectiveActionCreateRequest(BaseModel):
    factory_id: str
    investigation_id: str
    title: str = Field(..., min_length=4, max_length=200)
    owner: str = Field(..., min_length=2, max_length=100)
    due_date: str
    action_type: str = "Containment & Inspection"
    notes: str = Field(..., min_length=5)


class DefectFingerprintGenerateRequest(BaseModel):
    factory_id: str
    inspection_id: Optional[str] = None


class ScenarioRunRequest(BaseModel):
    factory_id: str
    name: Optional[str] = None
    action_type: str = Field(
        ...,
        pattern="^(quarantine_lot|machine_outage|increase_inspection|hold_dispatch)$",
    )
    target_id: str = Field(..., min_length=1)
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    coverage_pct: float = Field(100.0, ge=5.0, le=100.0)
    minutes_per_unit_inspection: float = Field(2.5, ge=0.2, le=120.0)
    inspection_cost_per_unit_usd: Optional[float] = Field(None, ge=0.0, le=1000.0)
