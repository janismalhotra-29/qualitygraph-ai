/** Puts the ONNX runtime next to the detector worker, so it is served by our own site. Runs before dev and build. */
import { copyFile, mkdir } from "node:fs/promises";

const from = new URL("../node_modules/onnxruntime-web/dist/", import.meta.url);
const to = new URL("../public/detector/runtime/", import.meta.url);

await mkdir(to, { recursive: true });
for (const file of ["ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) {
  await copyFile(new URL(file, from), new URL(file, to));
}
