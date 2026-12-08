import React from "react";
import { render, cleanup, act, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  globalThis.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/studio",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@xyflow/react", () => ({
  ReactFlow: ({ children }: { children?: React.ReactNode }) => <div data-testid="reactflow-mock">{children}</div>,
  Background: () => null,
  Controls: () => null,
  MiniMap: () => null,
  MarkerType: { ArrowClosed: "arrowclosed" },
}));

vi.mock("recharts", () => {
  const Box = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    ResponsiveContainer: Box,
    BarChart: Box,
    AreaChart: Box,
    PieChart: Box,
    Bar: () => null,
    Area: () => null,
    Pie: () => null,
    Cell: () => null,
    XAxis: () => null,
    YAxis: () => null,
    CartesianGrid: () => null,
    Tooltip: () => null,
    Legend: () => null,
  };
});

vi.mock("@/context/FactoryContext", () => ({
  HACKATHON_DEMO_STEPS: [
    { step: 1, title: "Overview", route: "/", instruction: "Inspect KPIs." },
  ],
  useFactory: () => ({
    factories: [{ id: "fac_precision_forge", name: "PrecisionForge MSME — Plant A", industry: "CNC", location: "Pune", is_demo: true }],
    factoryId: "fac_precision_forge",
    activeFactory: { id: "fac_precision_forge", name: "PrecisionForge MSME — Plant A", industry: "CNC", location: "Pune", is_demo: true },
    setFactoryId: vi.fn(),
    loadingFactories: false,
    resettingDemo: false,
    resetDemoData: vi.fn(),
    refreshTick: 0,
    triggerRefresh: vi.fn(),
    demoTourOpen: false,
    setDemoTourOpen: vi.fn(),
    currentDemoStep: 1,
    setCurrentDemoStep: vi.fn(),
    introCompleted: true,
    setIntroCompleted: vi.fn(),
  }),
}));

vi.mock("@/lib/api", () => ({
  API_BASE_URL: "http://127.0.0.1:8000",
  mediaUrl: (p?: string | null) => p || "",
  apiFetch: vi.fn(async (path: string) => {
    if (path.includes("/context")) {
      return {
        batches: [{ id: "bth_1", batch_code: "BTH-01", product_category: "Valve", product_name: "Valve", production_date: "2026-12-01", shift: "A", quantity_produced: 100, unit_cost_usd: 10, dispatch_status: "in_qc", investigation_status: "under_investigation", material_lot_id: "lot_1", material_lot_code: "LOT-1", supplier_name: "Sup A", machine_id: "mch_1", machine_code: "MCH-1", machine_name: "CNC-1" }],
        material_lots: [{ id: "lot_1", lot_code: "LOT-1", material_type: "Steel", grade: "304", quantity_kg: 500, certificate_status: "valid", supplier_id: "sup_1", supplier_name: "Sup A", received_date: "2026-11-20" }],
        suppliers: [{ id: "sup_1", supplier_code: "SUP-1", name: "Sup A", material_specialty: "Steel", region: "West", quality_tier: "Tier 1" }],
        machines: [{ id: "mch_1", machine_code: "MCH-1", name: "CNC-1", machine_type: "CNC", line_name: "Line 1", status: "Operational", last_calibrated_at: "2026-11-01" }],
        inspections: [],
        maintenance_records: [],
      };
    }
    if (path.includes("/blast-radius")) {
      return {
        source: { type: "material_lot", id: "lot_1", code: "LOT-1", label: "LOT-1" },
        summary: {
          affected_batches_count: 1,
          connected_products_count: 100,
          dispatched_units_count: 20,
          in_qc_units_count: 80,
          confirmed_defects_count: 2,
          potentially_exposed_units: 80,
          cleared_units: 0,
        },
        uncertainty_report: {
          note: "All links verified.",
          uninspected_units_total: 80,
          missing_lot_link_batches: 0,
          missing_machine_link_batches: 0,
          unverified_batches_count: 1,
          missing_links: [],
        },
        graph: { nodes: [], edges: [] },
        affected_batches: [],
      };
    }
    if (path.includes("/dashboard/overview")) {
      return {
        factory: { id: "fac_precision_forge", name: "PrecisionForge MSME — Plant A", industry: "CNC", location: "Pune", is_demo: true },
        is_demo_data: true,
        demo_banner: "Demo",
        kpis: { total_inspected: 168, defective_products: 23, defect_rate_pct: 13.7, batches_under_investigation: 6, potentially_affected_inventory: 240, estimated_scrap_rework_cost_usd: 12000, high_priority_alerts: 2 },
        factory_health: { machines_operational: 3, machines_total: 4, batches_cleared: 8, batches_total: 14, latest_inspection_date: "2026-12-03" },
        defect_distribution: [{ category: "cracks", count: 8, pct: 34.8 }],
        defect_trend: [{ date: "2026-12-01", total_inspected: 20, defective: 3, defect_rate_pct: 15 }],
        defects_by_machine: [{ machine_id: "mch_1", machine_code: "MCH-1", machine_name: "CNC-1", total: 40, defective: 6, defect_rate_pct: 15 }],
        defects_by_supplier: [{ supplier_id: "sup_1", supplier_name: "Sup A", total: 40, defective: 6, defect_rate_pct: 15 }],
        defects_by_shift: [],
        recent_inspections: [],
        active_investigations: [],
        priority_actions: [],
      };
    }
    if (path.includes("/inspections")) {
      return { items: [], total: 0, page: 1, page_size: 12, total_pages: 1 };
    }
    if (path.includes("/impact/batches")) {
      return {
        affected_batches: [],
        trace_criteria: {
          focus_lot_code: "LOT-1",
          focus_machine_code: "MCH-1",
          focus_supplier_name: "Sup A",
        },
        inventory_summary: {
          total_affected_batches: 0,
          total_affected_units: 0,
          awaiting_dispatch_units: 0,
          already_dispatched_units: 0,
          in_qc_units: 0,
          quarantined_units: 0,
          estimated_exposure_usd: 0,
          confirmed_defects: 0,
        },
      };
    }
    if (path.includes("/defect-dna")) {
      return [];
    }
    if (path.includes("/reports/investigation")) {
      return {
        factory: { id: "fac_precision_forge", name: "PrecisionForge MSME — Plant A", location: "Pune", is_demo: true },
        investigation: { id: "inv_1", title: "Porosity & Crack Investigation", status: "investigating", priority: "high", summary: "Summary" },
        metrics_summary: { total_inspected: 168, defective_count: 23, baseline_defect_rate_pct: 13.7, potentially_affected_batches: 6, potentially_affected_units: 240, estimated_exposure_usd: 12000 },
        defect_distribution: [],
        suspected_factors: [],
        affected_batches: [],
        defect_images: [],
        experiments: [],
        corrective_actions: [],
      };
    }
    if (path.includes("/graph/production")) {
      return { nodes: [], edges: [], node_count: 0, edge_count: 0 };
    }
    if (path.includes("/model-status")) {
      return {
        laptop_safe_mode: true,
        training_enabled: false,
        active_detector: "NEU-DET-YOLOv8n-ONNX-v1.0",
        active_provenance: "neu_det_real_onnx",
        detector_modes: ["auto", "neu_det_onnx", "synthetic_rf"],
        neu_det_detector: { ready: true, classes: ["crazing", "inclusion", "patches", "pitted_surface", "rolled-in_scale", "scratches"] },
      };
    }
    return [];
  }),
}));

import { RecordDetailDrawer } from "@/components/RecordDetailDrawer";
import { DataModuleLayout } from "@/components/DataModuleLayout";
import { BulkExternalTestingPanel } from "@/components/BulkExternalTestingPanel";
import { WhatIfSimulatorTab } from "@/components/intelligence/WhatIfSimulatorTab";
import { BlastRadiusTab } from "@/components/intelligence/BlastRadiusTab";
import ExperimentsPage from "@/app/experiments/page";
import StudioPage from "@/app/studio/page";
import ImportPage from "@/app/import/page";
import ActionsPage from "@/app/actions/page";
import BatchesPage from "@/app/batches/page";
import FactoriesPage from "@/app/factories/page";
import RootCausePage from "@/app/root-cause/page";
import GraphPage from "@/app/graph/page";
import ReportsPage from "@/app/reports/page";
import { AppShell } from "@/components/AppShell";
import { DefectDnaTab } from "@/components/intelligence/DefectDnaTab";
import HomePage from "@/app/page";
import InspectionsPage from "@/app/inspections/page";
import MachinesPage from "@/app/machines/page";
import MaterialsPage from "@/app/materials/page";
import SuppliersPage from "@/app/suppliers/page";
import ImpactPage from "@/app/impact/page";
import InvestigationPage from "@/app/investigation/page";
import IntelligencePage from "@/app/intelligence/page";

afterEach(() => {
  cleanup();
});

async function runAxe(container: HTMLElement) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  const results = await axe.run(container, {
    rules: {
      "color-contrast": { enabled: false },
    },
  });
  return results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    nodes: v.nodes.length,
    help: v.help,
  }));
}

describe("WCAG 2.2 AA Automated axe-core Audit", () => {
  it("RecordDetailDrawer has 0 axe violations", async () => {
    const { container } = render(
      <RecordDetailDrawer
        open={true}
        onClose={vi.fn()}
        title="INSP-001"
        subtitle="Inspection Detail"
        tabs={[
          { id: "overview", label: "Overview", content: <p>Details</p> },
          { id: "lineage", label: "Lineage", content: <p>Batch BTH-1</p> },
        ]}
      />
    );
    expect(await runAxe(container)).toEqual([]);
  });

  it("DataModuleLayout has 0 axe violations", async () => {
    const { container } = render(
      <DataModuleLayout
        title="Production Batches"
        description="Track production batches"
        recordCountLabel="14 Batches"
        searchValue=""
        onSearchChange={vi.fn()}
        searchPlaceholder="Search batches..."
      >
        <table aria-label="Batches table">
          <thead>
            <tr>
              <th>Batch</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>BTH-01</td>
            </tr>
          </tbody>
        </table>
      </DataModuleLayout>
    );
    expect(await runAxe(container)).toEqual([]);
  });

  it("BulkExternalTestingPanel has 0 axe violations", async () => {
    const { container } = render(<BulkExternalTestingPanel />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("WhatIfSimulatorTab has 0 axe violations", async () => {
    const { container } = render(<WhatIfSimulatorTab />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("BlastRadiusTab has 0 axe violations", async () => {
    const { container } = render(<BlastRadiusTab />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("ExperimentsPage has 0 axe violations", async () => {
    const { container } = render(<ExperimentsPage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("StudioPage has 0 axe violations", async () => {
    const { container } = render(<StudioPage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("ImportPage has 0 axe violations", async () => {
    const { container } = render(<ImportPage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("ActionsPage has 0 axe violations", async () => {
    const { container } = render(<ActionsPage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("BatchesPage has 0 axe violations", async () => {
    const { container } = render(<BatchesPage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("FactoriesPage has 0 axe violations", async () => {
    const { container } = render(<FactoriesPage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("RootCausePage has 0 axe violations", async () => {
    const { container } = render(<RootCausePage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("GraphPage has 0 axe violations", async () => {
    const { container } = render(<GraphPage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("ReportsPage has 0 axe violations", async () => {
    const { container } = render(<ReportsPage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("AppShell has 0 axe violations", async () => {
    const { container } = render(
      <AppShell>
        <h1>Workspace Heading</h1>
        <p>Content</p>
      </AppShell>
    );
    expect(await runAxe(container)).toEqual([]);
  });

  it("HomePage has 0 axe violations", async () => {
    const { container } = render(<HomePage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("InspectionsPage has 0 axe violations", async () => {
    const { container } = render(<InspectionsPage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("MachinesPage has 0 axe violations", async () => {
    const { container } = render(<MachinesPage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("MaterialsPage has 0 axe violations", async () => {
    const { container } = render(<MaterialsPage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("SuppliersPage has 0 axe violations", async () => {
    const { container } = render(<SuppliersPage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("ImpactPage has 0 axe violations", async () => {
    const { container } = render(<ImpactPage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("InvestigationPage has 0 axe violations", async () => {
    const { container } = render(<InvestigationPage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("DefectDnaTab has 0 axe violations", async () => {
    const { container } = render(<DefectDnaTab />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("IntelligencePage has 0 axe violations", async () => {
    const { container } = render(<IntelligencePage />);
    expect(await runAxe(container)).toEqual([]);
  });

  it("HomePage renders screen-reader summaries for trend and machine Pareto charts", async () => {
    const { container } = render(<HomePage />);
    await waitFor(() => {
      expect(container.querySelector('[aria-label^="Daily "]')).not.toBeNull();
    });
    const trendSummary = container.querySelector('[aria-label^="Daily "]');
    const machineSummary = container.querySelector('[aria-label="Machine defect rate breakdown"]');
    expect(machineSummary).not.toBeNull();
    expect(trendSummary?.textContent).toContain("defect rate");
    expect(machineSummary?.textContent).toContain("MCH-1");
  });
});
