import { existsSync, readFileSync } from "node:fs";
import { vi } from "vitest";

/** Lets code under test fetch the real files in public/, as the site does. */
export function servePublicFiles() {
  vi.stubGlobal("fetch", async (url: string) => {
    const path = `public${url}`;
    return existsSync(path) ? new Response(readFileSync(path)) : new Response(null, { status: 404 });
  });
}
