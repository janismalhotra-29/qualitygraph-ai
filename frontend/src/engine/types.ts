/** Records of one plant. Everything the app shows is computed from these. */

export interface Factory {
  id: string;
  name: string;
  industry: string;
  location: string;
  is_demo: boolean;
  /** Where published records come from, and when they were made. Their dates stay as they are. */
  source?: { credit: string; url: string; period: string };
}

export interface Supplier {
  id: string;
  supplier_code: string;
  name: string;
  material_specialty: string;
  region: string;
  quality_tier: string;
}

export interface MaterialLot {
  id: string;
  lot_code: string;
  supplier_id: string;
  material_type: string;
  grade: string;
  quantity_kg: number;
  certificate_status: string;
  received_date: string;
}

export interface Machine {
  id: string;
  machine_code: string;
  name: string;
  machine_type: string;
  line_name: string;
  status: string;
  last_calibrated_at: string;
}

export type DispatchStatus = "awaiting_dispatch" | "dispatched" | "in_qc" | "quarantined";
export type BatchStatus =
  | "needs_inspection"
  | "potentially_affected"
  | "under_investigation"
  | "verified_defect"
  | "cleared_after_inspection";

export interface Batch {
  id: string;
  batch_code: string;
  product_category: string;
  product_name: string;
  production_date: string;
  shift: string;
  quantity_produced: number;
  /** Cost of one part, in the plant's currency. */
  unit_cost: number;
  dispatch_status: DispatchStatus;
  investigation_status: BatchStatus;
  material_lot_id: string;
  machine_id: string;
  /** Only when the supplier is known but the lot is not. Otherwise the lot names the supplier. */
  supplier_id?: string;
}

export interface Inspection {
  id: string;
  product_code: string;
  batch_id: string;
  product_category: string;
  inspection_type: string;
  inspection_date: string;
  is_defective: boolean;
  defect_category: string;
  confidence: number | null;
  prediction_source: string;
  model_version: string;
  inspector_name: string;
  image_path: string | null;
  overlay_path: string | null;
  notes: string;
  /** Measurements taken when the part was made, such as speed or temperature. */
  readings?: Record<string, number>;
}

export interface Maintenance {
  id: string;
  machine_id: string;
  maintenance_date: string;
  maintenance_type: string;
  technician: string;
  downtime_hours: number;
  notes: string;
}

export interface Investigation {
  id: string;
  title: string;
  status: string;
  priority: string;
  suspected_factor_type: string | null;
  suspected_factor_id: string | null;
  summary: string;
  created_at: string;
}

export interface Experiment {
  id: string;
  investigation_id: string;
  title: string;
  hypothesis_a: string;
  hypothesis_b: string;
  test_protocol: string[];
  purpose: string;
  required_resources: string;
  expected_observation: string;
  status: "proposed" | "completed";
  is_verified_evidence: boolean;
  outcome_notes: string | null;
  group_a_tested: number | null;
  group_a_defects: number | null;
  group_b_tested: number | null;
  group_b_defects: number | null;
  conclusion: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface Action {
  id: string;
  investigation_id: string;
  title: string;
  owner: string;
  due_date: string;
  status: string;
  action_type: string;
  notes: string;
}

/** A saved what-if result. Its shape belongs to scenarios.ts. */
export type SavedScenario = { scenario_id: string } & Record<string, unknown>;

export interface Plant {
  factory: Factory;
  suppliers: Supplier[];
  lots: MaterialLot[];
  machines: Machine[];
  batches: Batch[];
  inspections: Inspection[];
  maintenance: Maintenance[];
  investigations: Investigation[];
  experiments: Experiment[];
  actions: Action[];
  scenarios: SavedScenario[];
}
