export interface TrendPoint {
  date: string;
  total_inspected: number;
  defective: number;
  defect_rate_pct: number;
}

export interface MachineDefects {
  machine_id: string;
  machine_code: string;
  machine_name: string;
  total: number;
  defective: number;
  defect_rate_pct: number;
}

export interface PriorityAction {
  id: string;
  title: string;
  owner: string;
  due_date: string;
  status: string;
  action_type: string;
}

export interface Overview {
  factory: { id: string; name: string; industry: string; location: string; is_demo: boolean };
  is_demo_data: boolean;
  kpis: {
    total_inspected: number;
    defective_products: number;
    defect_rate_pct: number;
    batches_under_investigation: number;
    potentially_affected_inventory: number;
    estimated_scrap_rework_cost_usd: number;
    high_priority_alerts: number;
  };
  defect_trend: TrendPoint[];
  defects_by_machine: MachineDefects[];
  defect_distribution?: Array<{ category: string; count: number; pct: number }>;
  factory_health?: {
    machines_total: number;
    machines_operational: number;
    batches_total: number;
    batches_cleared: number;
    batches_flagged?: number;
    latest_inspection_date: string;
  };
  priority_actions: PriorityAction[];
}

export interface RiskFactor {
  dimension: string;
  factor_id: string;
  factor_label: string;
  defect_rate_pct: number;
  defective_count: number;
  sample_size: number;
  relative_risk: number;
  p_value: number;
  statistical_strength: string;
}
