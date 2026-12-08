import React, { useState } from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/batches",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("view=batches"),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const triggerRefreshMock = vi.fn();

vi.mock("@/context/FactoryContext", () => ({
  useFactory: () => ({
    factories: [{ id: "fac_precision_forge", name: "PrecisionForge MSME — Plant A", industry: "CNC", location: "Pune", is_demo: true }],
    factoryId: "fac_precision_forge",
    activeFactory: { id: "fac_precision_forge", name: "PrecisionForge MSME — Plant A", industry: "CNC", location: "Pune", is_demo: true },
    setFactoryId: vi.fn(),
    loadingFactories: false,
    resettingDemo: false,
    resetDemoData: vi.fn(),
    refreshTick: 0,
    triggerRefresh: triggerRefreshMock,
    demoTourOpen: false,
    setDemoTourOpen: vi.fn(),
    currentDemoStep: 1,
    setCurrentDemoStep: vi.fn(),
    introCompleted: true,
    setIntroCompleted: vi.fn(),
  }),
}));

const apiFetchMock = vi.fn();

vi.mock("@/lib/api", () => ({
  API_BASE_URL: "http://127.0.0.1:8000",
  mediaUrl: (p?: string | null) => p || "",
  apiFetch: (...args: unknown[]) => apiFetchMock(...args),
}));

import { RecordDetailDrawer } from "@/components/RecordDetailDrawer";
import { DataModuleLayout } from "@/components/DataModuleLayout";
import { TablePagination } from "@/components/TablePagination";
import StudioPage from "@/app/studio/page";
import BatchesPage from "@/app/batches/page";
import ExperimentsPage from "@/app/experiments/page";

beforeEach(() => {
  apiFetchMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("Critical Frontend User Workflows", () => {
  it("RecordDetailDrawer closes on Escape and switches tabs with aria-selected", () => {
    const onClose = vi.fn();
    render(
      <RecordDetailDrawer
        open={true}
        onClose={onClose}
        title="BTH-2026-118"
        tabs={[
          { id: "summary", label: "Summary", content: <div>Summary body</div> },
          { id: "lineage", label: "Lineage", content: <div>Lineage body</div> },
        ]}
      />
    );

    expect(screen.getByText("Summary body")).toBeTruthy();
    const lineageTab = screen.getByRole("tab", { name: "Lineage" });
    fireEvent.click(lineageTab);
    expect(lineageTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Lineage body")).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("DataModuleLayout filters rows on search input and renders error alerts", () => {
    function Harness() {
      const [q, setQ] = useState("");
      const rows = ["LOT-AL7075-09B", "LOT-SS304-02A"].filter((r) =>
        r.toLowerCase().includes(q.toLowerCase())
      );
      return (
        <DataModuleLayout
          title="Material Lots"
          description="Track lots"
          recordCountLabel={`${rows.length} Lots`}
          searchValue={q}
          onSearchChange={setQ}
          searchPlaceholder="Search lots..."
          error="Backend unavailable"
        >
          <ul>
            {rows.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </DataModuleLayout>
      );
    }

    render(<Harness />);
    expect(screen.getByRole("alert").textContent).toContain("Backend unavailable");
    expect(screen.getByText("LOT-AL7075-09B")).toBeTruthy();
    expect(screen.getByText("LOT-SS304-02A")).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("Search lots..."), { target: { value: "AL7075" } });
    expect(screen.getByText("LOT-AL7075-09B")).toBeTruthy();
    expect(screen.queryByText("LOT-SS304-02A")).toBeNull();
  });

  it("TablePagination navigates pages and disables boundary buttons", () => {
    const onPageChange = vi.fn();
    const { rerender } = render(
      <TablePagination page={1} total={25} pageSize={10} onPageChange={onPageChange} />
    );

    const prevBtn = screen.getByRole("button", { name: /Prev/i }) as HTMLButtonElement;
    const nextBtn = screen.getByRole("button", { name: /Next/i }) as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    fireEvent.click(nextBtn);
    expect(onPageChange).toHaveBeenCalledWith(2);

    rerender(
      <TablePagination page={3} total={25} pageSize={10} onPageChange={onPageChange} />
    );
    expect((screen.getByRole("button", { name: /Next/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("StudioPage rejects invalid file type and oversized files with accessible alert", async () => {
    apiFetchMock.mockImplementation(async (path: string) => {
      if (path.includes("/vision/samples")) return [];
      if (path.includes("/model-status")) return { neu_det_detector: { ready: true, classes: [] } };
      return { batches: [], inspections: [] };
    });

    const { container } = render(<StudioPage />);
    await waitFor(() => expect(apiFetchMock).toHaveBeenCalled());

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();

    const badFile = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(screen.getByRole("alert").textContent).toContain("Unsupported file type");

    const hugeFile = new File(["x"], "huge.png", { type: "image/png" });
    Object.defineProperty(hugeFile, "size", { value: 11 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [hugeFile] } });
    expect(screen.getByRole("alert").textContent).toContain("10 MB");
  });

  it("BatchesPage renders API error state and opens drawer via keyboard Enter", async () => {
    apiFetchMock.mockRejectedValue(new Error("Network timeout"));
    render(<BatchesPage />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Network timeout"));

    cleanup();
    apiFetchMock.mockResolvedValue({
      batches: [
        {
          id: "bth_118",
          batch_code: "BTH-2026-118",
          product_category: "Valve Housing",
          product_name: "High-Pressure Valve",
          production_date: "2026-12-01",
          shift: "Night",
          quantity_produced: 120,
          unit_cost_usd: 25,
          dispatch_status: "in_qc",
          investigation_status: "under_investigation",
          material_lot_id: "lot_1",
          material_lot_code: "LOT-AL7075-09B",
          supplier_name: "MetroCast",
          machine_id: "mch_1",
          machine_code: "MCH-CNC-02",
          machine_name: "CNC Spindle B",
        },
      ],
    });

    render(<BatchesPage />);
    const rowText = await screen.findByText("BTH-2026-118");
    const tr = rowText.closest("tr") as HTMLTableRowElement;
    fireEvent.keyDown(tr, { key: "Enter" });
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("ExperimentsPage submits experiment generation form", async () => {
    let generated: Record<string, unknown> | null = null;
    apiFetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path.includes("/experiments/generate") && init?.method === "POST") {
        generated = {
          id: "exp_new",
          title: "2x2 Verification",
          purpose: "Isolate lot vs machine",
          hypothesis_a: "Lot",
          hypothesis_b: "Machine",
          required_resources: "30 parts",
          expected_observation: "Group A higher",
          status: "proposed",
          is_verified_evidence: false,
          test_protocol: [],
          group_a_tested: null,
          group_a_defects: null,
          group_b_tested: null,
          group_b_defects: null,
          outcome_notes: null,
          conclusion: null,
        };
        return generated;
      }
      if (path.includes("/experiments")) {
        return generated ? [generated] : [];
      }
      if (path.includes("/context")) {
        return { material_lots: [{ id: "lot_1", lot_code: "LOT-1" }], machines: [{ id: "mch_1", machine_code: "MCH-1", name: "CNC-1" }] };
      }
      if (path.includes("/investigations")) {
        return [{ id: "inv_1", title: "Crack Investigation" }];
      }
      return [];
    });

    render(<ExperimentsPage />);
    await waitFor(() => expect(screen.getByText("Crack Investigation")).toBeTruthy());

    const submitBtn = screen.getByRole("button", { name: /Generate Controlled Experiment Plan/i });
    fireEvent.submit(submitBtn.closest("form")!);
    await waitFor(() =>
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/api/experiments/generate",
        expect.objectContaining({ method: "POST" })
      )
    );
    expect(triggerRefreshMock).toHaveBeenCalledTimes(1);
  });
});
