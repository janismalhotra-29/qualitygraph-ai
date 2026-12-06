"""SQLAlchemy ORM models representing the manufacturing quality knowledge graph."""

from __future__ import annotations

from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import relationship

from app.db.database import Base


def utc_now() -> datetime:
    """Return timezone-naive UTC timestamp without deprecated datetime.utcnow()."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Factory(Base):
    __tablename__ = "factories"

    id = Column(String(64), primary_key=True)
    name = Column(String(160), nullable=False)
    industry = Column(String(120), nullable=False)
    location = Column(String(120), nullable=False)
    is_demo = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False)


class Supplier(Base):
    __tablename__ = "suppliers"
    __table_args__ = (Index("ix_suppliers_factory_code", "factory_id", "supplier_code"),)

    id = Column(String(64), primary_key=True)
    factory_id = Column(String(64), ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True)
    supplier_code = Column(String(64), nullable=False, index=True)
    name = Column(String(160), nullable=False)
    material_specialty = Column(String(120), nullable=False)
    region = Column(String(100), nullable=False)
    quality_tier = Column(String(40), nullable=False, default="Tier-1")


class MaterialLot(Base):
    __tablename__ = "material_lots"
    __table_args__ = (Index("ix_material_lots_factory_code", "factory_id", "lot_code"),)

    id = Column(String(64), primary_key=True)
    factory_id = Column(String(64), ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True)
    lot_code = Column(String(64), nullable=False, index=True)
    supplier_id = Column(String(64), ForeignKey("suppliers.id", ondelete="CASCADE"), nullable=False, index=True)
    material_type = Column(String(120), nullable=False)
    grade = Column(String(64), nullable=False)
    received_date = Column(String(32), nullable=False)
    quantity_kg = Column(Float, nullable=False, default=500.0)
    certificate_status = Column(String(40), nullable=False, default="Verified")

    supplier = relationship("Supplier")


class Machine(Base):
    __tablename__ = "machines"
    __table_args__ = (Index("ix_machines_factory_code", "factory_id", "machine_code"),)

    id = Column(String(64), primary_key=True)
    factory_id = Column(String(64), ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True)
    machine_code = Column(String(64), nullable=False, index=True)
    name = Column(String(160), nullable=False)
    machine_type = Column(String(100), nullable=False)
    line_name = Column(String(100), nullable=False)
    status = Column(String(40), nullable=False, default="Operational")
    last_calibrated_at = Column(String(32), nullable=False)


class MaintenanceRecord(Base):
    __tablename__ = "maintenance_records"

    id = Column(String(64), primary_key=True)
    factory_id = Column(String(64), ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True)
    machine_id = Column(String(64), ForeignKey("machines.id", ondelete="CASCADE"), nullable=False, index=True)
    maintenance_date = Column(String(32), nullable=False)
    maintenance_type = Column(String(80), nullable=False)
    technician = Column(String(100), nullable=False)
    notes = Column(Text, nullable=False)
    downtime_hours = Column(Float, nullable=False, default=1.0)


class ProductionBatch(Base):
    __tablename__ = "production_batches"
    __table_args__ = (
        Index("ix_batches_factory_code", "factory_id", "batch_code"),
        Index("ix_batches_factory_status", "factory_id", "investigation_status"),
    )

    id = Column(String(64), primary_key=True)
    factory_id = Column(String(64), ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True)
    batch_code = Column(String(64), nullable=False, index=True)
    product_category = Column(String(100), nullable=False)
    product_name = Column(String(160), nullable=False)
    material_lot_id = Column(String(64), ForeignKey("material_lots.id", ondelete="CASCADE"), nullable=False, index=True)
    machine_id = Column(String(64), ForeignKey("machines.id", ondelete="CASCADE"), nullable=False, index=True)
    shift = Column(String(40), nullable=False)
    production_date = Column(String(32), nullable=False, index=True)
    quantity_produced = Column(Integer, nullable=False, default=100)
    unit_cost_usd = Column(Float, nullable=False, default=12.5)
    dispatch_status = Column(String(40), nullable=False, default="in_qc")
    investigation_status = Column(String(40), nullable=False, default="cleared_after_inspection")

    material_lot = relationship("MaterialLot")
    machine = relationship("Machine")


class InspectionRecord(Base):
    __tablename__ = "inspection_records"
    __table_args__ = (
        Index("ix_inspections_factory_date", "factory_id", "inspection_date"),
        Index("ix_inspections_factory_defective", "factory_id", "is_defective"),
        Index("ix_inspections_factory_product", "factory_id", "product_code"),
        Index("ix_inspections_batch_defective", "batch_id", "is_defective"),
    )

    id = Column(String(64), primary_key=True)
    factory_id = Column(String(64), ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True)
    product_code = Column(String(64), nullable=False, index=True)
    batch_id = Column(String(64), ForeignKey("production_batches.id", ondelete="CASCADE"), nullable=False, index=True)
    product_category = Column(String(100), nullable=False)
    inspection_type = Column(String(80), nullable=False, default="Visual Surface Check")
    inspection_date = Column(String(32), nullable=False, index=True)
    is_defective = Column(Boolean, nullable=False, default=False)
    defect_category = Column(String(64), nullable=False, default="normal")
    confidence = Column(Float, nullable=True)
    prediction_source = Column(String(40), nullable=False, default="trained_cv_model")
    model_version = Column(String(80), nullable=False, default="SurfaceRF-v1.0-synthetic")
    bbox_json = Column(Text, nullable=True)
    image_path = Column(String(255), nullable=True)
    overlay_path = Column(String(255), nullable=True)
    notes = Column(Text, nullable=True)
    inspector_name = Column(String(100), nullable=False, default="QC-Station")

    batch = relationship("ProductionBatch")


class Investigation(Base):
    __tablename__ = "investigations"
    __table_args__ = (Index("ix_investigations_factory_created", "factory_id", "created_at"),)

    id = Column(String(64), primary_key=True)
    factory_id = Column(String(64), ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    status = Column(String(40), nullable=False, default="investigating")
    priority = Column(String(32), nullable=False, default="high")
    trigger_inspection_id = Column(String(64), nullable=True)
    suspected_factor_type = Column(String(64), nullable=False)
    suspected_factor_id = Column(String(64), nullable=False)
    summary = Column(Text, nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False)
    updated_at = Column(DateTime, default=utc_now, nullable=False)


class ExperimentPlan(Base):
    __tablename__ = "experiment_plans"
    __table_args__ = (Index("ix_experiments_factory_created", "factory_id", "created_at"),)

    id = Column(String(64), primary_key=True)
    investigation_id = Column(String(64), ForeignKey("investigations.id", ondelete="CASCADE"), nullable=False, index=True)
    factory_id = Column(String(64), ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    hypothesis_a = Column(Text, nullable=False)
    hypothesis_b = Column(Text, nullable=False)
    test_protocol_json = Column(Text, nullable=False)
    purpose = Column(Text, nullable=False)
    required_resources = Column(Text, nullable=False)
    expected_observation = Column(Text, nullable=False)
    status = Column(String(40), nullable=False, default="proposed")
    outcome_notes = Column(Text, nullable=True)
    group_a_tested = Column(Integer, nullable=True)
    group_a_defects = Column(Integer, nullable=True)
    group_b_tested = Column(Integer, nullable=True)
    group_b_defects = Column(Integer, nullable=True)
    conclusion = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)
    completed_at = Column(DateTime, nullable=True)


class CorrectiveAction(Base):
    __tablename__ = "corrective_actions"

    id = Column(String(64), primary_key=True)
    investigation_id = Column(String(64), ForeignKey("investigations.id", ondelete="CASCADE"), nullable=False, index=True)
    factory_id = Column(String(64), ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(200), nullable=False)
    owner = Column(String(100), nullable=False)
    due_date = Column(String(32), nullable=False)
    status = Column(String(40), nullable=False, default="pending")
    action_type = Column(String(64), nullable=False, default="Containment & Inspection")
    notes = Column(Text, nullable=False)


class DefectFingerprint(Base):
    __tablename__ = "defect_fingerprints"
    __table_args__ = (Index("ix_fingerprints_factory_ts", "factory_id", "inspection_timestamp"),)

    id = Column(String(64), primary_key=True)
    factory_id = Column(String(64), ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True)
    inspection_id = Column(String(64), ForeignKey("inspection_records.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    product_code = Column(String(64), nullable=False, index=True)
    batch_id = Column(String(64), ForeignKey("production_batches.id", ondelete="CASCADE"), nullable=False, index=True)
    defect_category = Column(String(64), nullable=False, index=True)
    bbox_json = Column(Text, nullable=False, default="[]")
    location_x_pct = Column(Float, nullable=True)
    location_y_pct = Column(Float, nullable=True)
    defect_area_ratio = Column(Float, nullable=False, default=0.0)
    aspect_ratio = Column(Float, nullable=False, default=1.0)
    elongation = Column(Float, nullable=False, default=1.0)
    edge_sharpness = Column(Float, nullable=False, default=0.0)
    directional_anisotropy = Column(Float, nullable=False, default=0.0)
    chroma_spread = Column(Float, nullable=False, default=0.0)
    texture_descriptors_json = Column(Text, nullable=False, default="{}")
    feature_vector_json = Column(Text, nullable=False, default="[]")
    model_version = Column(String(80), nullable=False, default="SurfaceRF-v1.0-synthetic")
    inspection_timestamp = Column(String(64), nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    inspection = relationship("InspectionRecord")
    batch = relationship("ProductionBatch")


class InvestigationScenario(Base):
    __tablename__ = "investigation_scenarios"
    __table_args__ = (Index("ix_scenarios_factory_created", "factory_id", "created_at"),)

    id = Column(String(64), primary_key=True)
    factory_id = Column(String(64), ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(200), nullable=False)
    action_type = Column(String(64), nullable=False, index=True)
    target_type = Column(String(64), nullable=False)
    target_id = Column(String(64), nullable=False)
    target_label = Column(String(200), nullable=False)
    parameters_json = Column(Text, nullable=False, default="{}")
    created_at = Column(DateTime, default=utc_now, nullable=False)


class ScenarioResult(Base):
    __tablename__ = "scenario_results"

    id = Column(String(64), primary_key=True)
    scenario_id = Column(String(64), ForeignKey("investigation_scenarios.id", ondelete="CASCADE"), nullable=False, index=True)
    factory_id = Column(String(64), ForeignKey("factories.id", ondelete="CASCADE"), nullable=False, index=True)
    affected_batches_count = Column(Integer, nullable=False, default=0)
    connected_products_count = Column(Integer, nullable=False, default=0)
    units_requiring_inspection = Column(Integer, nullable=False, default=0)
    units_already_cleared = Column(Integer, nullable=False, default=0)
    inventory_awaiting_inspection = Column(Integer, nullable=False, default=0)
    products_already_dispatched = Column(Integer, nullable=False, default=0)
    confirmed_defects_count = Column(Integer, nullable=False, default=0)
    estimated_workload_hours = Column(Float, nullable=False, default=0.0)
    estimated_cost_usd = Column(Float, nullable=True)
    cost_data_complete = Column(Boolean, nullable=False, default=False)
    batch_breakdown_json = Column(Text, nullable=False, default="[]")
    assumptions_json = Column(Text, nullable=False, default="[]")
    methodology_note = Column(Text, nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    scenario = relationship("InvestigationScenario")
