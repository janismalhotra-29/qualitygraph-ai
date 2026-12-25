import React from "react";
import { render as renderPlain, cleanup, act, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  servePublicFiles();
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
    ReferenceLine: () => null,
    Tooltip: () => null,
    Legend: () => null,
  };
});

import { RecordDetailDrawer } from "@/components/RecordDetailDrawer";
import { DataModuleLayout } from "@/components/DataModuleLayout";
import { FactoryProvider } from "@/context/FactoryContext";
import { servePublicFiles } from "./publicFiles";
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

/** Pages need the selected plant around them. */
const render = (page: React.ReactElement) => renderPlain(page, { wrapper: FactoryProvider });

async function runAxe(container: HTMLElement) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 60));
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
    expect(machineSummary?.textContent).toContain("MCH-CNC-01");
  });
});
