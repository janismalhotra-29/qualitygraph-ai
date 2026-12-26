import React, { useState } from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/batches",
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

import { RecordDetailDrawer } from "@/components/RecordDetailDrawer";
import { RecordTable } from "@/components/RecordTable";
import { TablePagination } from "@/components/TablePagination";
import StudioPage from "@/app/studio/page";
import ExperimentsPage from "@/app/experiments/page";
import { FactoryProvider } from "@/context/FactoryContext";
import { getPlant } from "@/lib/plantStore";
import { servePublicFiles } from "./publicFiles";

beforeEach(servePublicFiles);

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

  it("RecordTable searches, filters, sorts by numbers and shows changes in the open row", () => {
    type Lot = { id: string; code: string; rate: number; supplier: string };
    const table = (rows: Lot[]) => (
      <RecordTable
        title="Lots"
        description="Lots"
        noun={["lot", "lots"]}
        rows={rows}
        rowId={(l) => l.id}
        columns={[
          { id: "code", label: "Lot", value: (l) => l.code },
          { id: "rate", label: "Rate", value: (l) => l.rate },
        ]}
        filters={[{ id: "supplier", allLabel: "All suppliers", value: (l) => l.supplier }]}
        sort={{ column: "rate", descending: true }}
        emptyText="None"
        details={(l) => ({ title: l.code, content: <p>Now at {l.rate}</p> })}
      />
    );
    const lots: Lot[] = [
      { id: "a", code: "LOT-A", rate: 9, supplier: "Asha" },
      { id: "b", code: "LOT-B", rate: 30, supplier: "Gupta" },
      { id: "c", code: "LOT-C", rate: 4, supplier: "Asha" },
    ];
    const { rerender } = render(table(lots));
    const order = () => screen.queryAllByRole("button", { name: /^LOT-/ }).map((b) => b.textContent);

    // As numbers: 30 before 9. As text, 9 would come first.
    expect(order()).toEqual(["LOT-B", "LOT-A", "LOT-C"]);
    fireEvent.click(screen.getByRole("button", { name: "Rate" }));
    expect(order()).toEqual(["LOT-C", "LOT-A", "LOT-B"]);
    expect(screen.getByRole("columnheader", { name: "Rate" }).getAttribute("aria-sort")).toBe("ascending");

    fireEvent.change(screen.getByLabelText("All suppliers"), { target: { value: "Asha" } });
    expect(order()).toEqual(["LOT-C", "LOT-A"]);
    fireEvent.change(screen.getByLabelText("Search lots"), { target: { value: "lot-b" } });
    expect(order()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(order()).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "LOT-A" }));
    expect(screen.getByRole("dialog").textContent).toContain("Now at 9");
    rerender(table(lots.map((l) => (l.id === "a" ? { ...l, rate: 10 } : l))));
    expect(screen.getByRole("dialog").textContent).toContain("Now at 10");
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

  it("StudioPage rejects invalid file type and oversized files with accessible alert", () => {
    const { container } = render(<StudioPage />, { wrapper: FactoryProvider });
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;

    const badFile = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(screen.getByRole("alert").textContent).toContain("Unsupported file type");

    const hugeFile = new File(["x"], "huge.png", { type: "image/png" });
    Object.defineProperty(hugeFile, "size", { value: 11 * 1024 * 1024 });
    fireEvent.change(fileInput, { target: { files: [hugeFile] } });
    expect(screen.getByRole("alert").textContent).toContain("10 MB");
  });

  it("ExperimentsPage plans a test, asks for complete results, then concludes", async () => {
    render(<ExperimentsPage />, { wrapper: FactoryProvider });
    await screen.findByRole("heading", { name: /Is it LOT-EN8-09B or MCH-CNC-02/ });

    fireEvent.click(screen.getByRole("button", { name: "Save the results" }));
    expect((await screen.findByRole("alert")).textContent).toContain("for both groups");

    for (const [label, value] of [["A, parts tested", "15"], ["A, parts failed", "6"], ["B, parts tested", "15"], ["B, parts failed", "0"]]) {
      fireEvent.change(screen.getByLabelText(`Group ${label}`), { target: { value } });
    }
    fireEvent.click(screen.getByRole("button", { name: "Save the results" }));
    await screen.findByText(/The material is the likely cause/);

    const before = (await getPlant("fac_precision_forge")).experiments.length;
    fireEvent.click(screen.getByRole("button", { name: "Plan the test" }));
    await waitFor(async () => expect((await getPlant("fac_precision_forge")).experiments).toHaveLength(before + 1));
  });
});
