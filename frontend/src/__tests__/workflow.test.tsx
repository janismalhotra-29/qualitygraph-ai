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

import { RecordDetailDrawer } from "@/components/RecordDetailDrawer";
import { DataModuleLayout } from "@/components/DataModuleLayout";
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
    await screen.findByRole("heading", { name: /Is it LOT-AL7075-09B or MCH-CNC-02/ });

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
