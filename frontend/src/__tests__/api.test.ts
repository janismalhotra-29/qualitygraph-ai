import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api";

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const fetchMock = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock.mockReset());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("apiFetch", () => {
  it("retries reads while the server wakes up", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(reply(503, {}))
      .mockResolvedValueOnce(reply(200, { ok: true }));
    const result = apiFetch("/api/factories");
    await vi.runAllTimersAsync();
    expect(await result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("never repeats a write", async () => {
    fetchMock.mockResolvedValue(reply(503, { detail: "Starting" }));
    await expect(apiFetch("/api/actions", { method: "POST" })).rejects.toThrow("Starting");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry a real error, and reports its message", async () => {
    fetchMock.mockResolvedValue(reply(404, { detail: "Unknown factory" }));
    await expect(apiFetch("/api/factory/x")).rejects.toThrow("Unknown factory");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
