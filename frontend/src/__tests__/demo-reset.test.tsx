import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
});

const { apiFetchMock } = vi.hoisted(() => ({
  apiFetchMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/batches",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/api", () => ({
  API_BASE_URL: "http://127.0.0.1:8000",
  apiFetch: apiFetchMock,
}));

import { FactoryProvider } from "@/context/FactoryContext";
import { AppShell } from "@/components/AppShell";

describe("Demo Reset Production 403 Handling", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("catches production 403 error without unhandled rejection and shows sanitized feedback", async () => {
    apiFetchMock.mockImplementation(async (path: string) => {
      if (path === "/api/factories") {
        return [
          {
            id: "fac_precision_forge",
            name: "PrecisionForge MSME — Plant A",
            industry: "Automotive",
            location: "Pune",
            is_demo: true,
          },
        ];
      }
      if (path === "/api/demo/reset") {
        throw new Error(
          "Demo reset is disabled in production unless DEMO_RESET_TOKEN is configured."
        );
      }
      return {};
    });

    render(
      <FactoryProvider>
        <AppShell>
          <h1>Production Batches</h1>
        </AppShell>
      </FactoryProvider>
    );

    const resetBtn = await screen.findByTitle("Reload demo dataset");
    fireEvent.click(resetBtn);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Demo dataset reset is disabled in production.");
    // Must never leak internal env var or token names
    expect(alert.textContent).not.toContain("DEMO_RESET_TOKEN");

    // Resetting state returns to normal (button re-enabled)
    await waitFor(() => expect((resetBtn as HTMLButtonElement).disabled).toBe(false));

    // Dismiss button clears alert
    fireEvent.click(screen.getByRole("button", { name: "Dismiss reset error" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
