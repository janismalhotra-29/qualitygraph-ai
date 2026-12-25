/**
 * Serves the ready-built site from out/. It only hands over files, so it needs a
 * fraction of the memory of the development server. Usage: node scripts/serve.mjs [port]
 */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../out", import.meta.url));
const port = Number(process.argv[2] ?? 3000);
const TYPES = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".js": "text/javascript",
  ".json": "application/json",
  ".mjs": "text/javascript",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

/** Finds the file for an address: exact match first, then the page of that name. */
async function resolve(pathname) {
  const target = normalize(join(root, decodeURIComponent(pathname)));
  if (target !== root && !target.startsWith(root + sep)) return null;
  for (const candidate of [target, `${target}.html`, join(target, "index.html")]) {
    const info = await stat(candidate).catch(() => null);
    if (info?.isFile()) return candidate;
  }
  return null;
}

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  const file = await resolve(pathname).catch(() => null);
  const served = file ?? join(root, "404.html");
  res.writeHead(file ? 200 : 404, {
    "Content-Type": TYPES[extname(served)] ?? "application/octet-stream",
    // Hashed files never change; everything else is checked again each time.
    "Cache-Control": pathname.startsWith("/_next/static/") ? "public, max-age=31536000, immutable" : "no-cache",
  });
  createReadStream(served).on("error", () => res.end()).pipe(res);
})
  .on("error", (err) => {
    console.error(err.code === "EADDRINUSE" ? `Port ${port} is already in use. The site may already be running.` : err.message);
    process.exit(1);
  })
  .listen(port, "127.0.0.1", () => console.log(`QualityGraph AI is ready at http://localhost:${port}`));
