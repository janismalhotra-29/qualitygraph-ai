import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const overviewPath = "/api/dashboard/overview?factory_id=plant_a";
const savedPlant = { responses: { [overviewPath]: { from: "saved" } }, inspections: [] };

/** Live server behaviour, swapped per test. Saved files always load. */
let server: () => Promise<Response>;
const liveCalls = vi.fn();

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  liveCalls.mockReset();
  vi.stubGlobal("fetch", (url: string) => {
    if (url === "/demo-data/plant_a.json") return Promise.resolve(reply(200, savedPlant));
    if (url.startsWith("/demo-data/")) return Promise.resolve(reply(404, {}));
    liveCalls(url);
    return server();
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const load = async () => ({ ...(await import("@/lib/api")), ...(await import("@/lib/serverStatus")) });
const offline = () => Promise.reject(new TypeError("Failed to fetch"));

describe("apiFetch", () => {
  it("uses live data when the server answers", async () => {
    server = async () => reply(200, { from: "live" });
    const { apiFetch, getServerStatus } = await load();
    expect(await apiFetch(overviewPath)).toEqual({ from: "live" });
    expect(getServerStatus()).toBe("live");
  });

  it("falls back to saved data when the server is offline or too slow", async () => {
    for (const failure of [offline, () => new Promise<Response>(() => {})]) {
      vi.resetModules();
      server = failure;
      const { apiFetch, getServerStatus } = await load();
      const result = apiFetch(overviewPath);
      await vi.advanceTimersByTimeAsync(4100);
      expect(await result).toEqual({ from: "saved" });
      expect(getServerStatus()).toBe("saved");
    }
  });

  it("returns to live data by itself once the server is back", async () => {
    server = offline;
    const { apiFetch, getServerStatus } = await load();
    await apiFetch(overviewPath);
    server = async () => reply(200, { from: "live" });
    await vi.advanceTimersByTimeAsync(12_500);
    expect(getServerStatus()).toBe("live");
    expect(await apiFetch(overviewPath)).toEqual({ from: "live" });
  });

  it("retries reads that have no saved copy", async () => {
    const answers = [offline, async () => reply(503, {}), async () => reply(200, { ok: true })];
    server = () => answers.shift()!();
    const { apiFetch } = await load();
    const result = apiFetch("/api/dashboard/overview?factory_id=my_plant");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toEqual({ ok: true });
  });

  it("never repeats or simulates a write", async () => {
    server = offline;
    const { apiFetch } = await load();
    await expect(apiFetch("/api/actions", { method: "POST" })).rejects.toThrow("cannot be reached");
    expect(liveCalls).toHaveBeenCalledTimes(1);
  });

  it("reports a real error instead of hiding it behind saved data", async () => {
    server = async () => reply(404, { detail: "Unknown factory" });
    const { apiFetch } = await load();
    await expect(apiFetch(overviewPath)).rejects.toThrow("Unknown factory");
  });
});
