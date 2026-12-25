/**
 * Runs the defect detector away from the page, so the page never freezes.
 * Receives { id, pixels }, answers { id, output, dims } or { id, error }.
 */
import * as ort from "./runtime/ort.wasm.min.mjs";

ort.env.wasm.wasmPaths = new URL("./runtime/", import.meta.url).href;
// One thread: slower by a moment, but leaves the rest of the computer responsive.
ort.env.wasm.numThreads = 1;

let session;
const load = () => (session ??= ort.InferenceSession.create(new URL("./steel-defects.onnx", import.meta.url).href));

self.onmessage = async ({ data: { id, pixels } }) => {
  try {
    const model = await load();
    const input = new ort.Tensor("float32", pixels, [1, 3, 320, 320]);
    const { [model.outputNames[0]]: output } = await model.run({ [model.inputNames[0]]: input });
    self.postMessage({ id, output: output.data, dims: output.dims });
  } catch (err) {
    session = undefined;
    self.postMessage({ id, error: String(err?.message ?? err) });
  }
};
