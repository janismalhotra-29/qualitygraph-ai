/** Builds the site as plain files in out/. Written in Node so it works the same on Windows. */
import { spawnSync } from "node:child_process";

const { status } = spawnSync("npm run build", {
  shell: true,
  stdio: "inherit",
  env: { ...process.env, SITE_EXPORT: "1" },
});
process.exit(status ?? 1);
