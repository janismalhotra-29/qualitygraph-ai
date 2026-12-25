import { decode, MODEL_SIZE, type Detection } from "./decode";

export interface PhotoCheck {
  detections: Detection[];
  width: number;
  height: number;
  /** Time the model itself took, in milliseconds. */
  tookMs: number;
}

interface WorkerAnswer {
  id: number;
  output?: Float32Array;
  dims?: number[];
  error?: string;
}

let worker: Worker | null = null;
let lastId = 0;

/** Checks a photo on this device. Nothing is uploaded. The first call also loads the model. */
export async function checkPhoto(source: Blob): Promise<PhotoCheck> {
  const image = await createImageBitmap(source).catch(() => {
    throw new Error("This photo could not be read. Try another PNG, JPG or WEBP image.");
  });
  const { width, height } = image;
  const pixels = toModelInput(image);
  image.close();

  const started = performance.now();
  const { output, dims } = await runModel(pixels);
  return { detections: decode(output, dims[2], width, height), width, height, tookMs: performance.now() - started };
}

/** Resizes to the model's input and splits it into red, green and blue planes from 0 to 1. */
function toModelInput(image: ImageBitmap): Float32Array {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = MODEL_SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser cannot process images.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, MODEL_SIZE, MODEL_SIZE);
  const { data } = ctx.getImageData(0, 0, MODEL_SIZE, MODEL_SIZE);
  const plane = MODEL_SIZE * MODEL_SIZE;
  const pixels = new Float32Array(plane * 3);
  for (let i = 0; i < plane; i++) {
    for (let channel = 0; channel < 3; channel++) pixels[channel * plane + i] = data[i * 4 + channel] / 255;
  }
  return pixels;
}

function runModel(pixels: Float32Array): Promise<{ output: Float32Array; dims: number[] }> {
  worker ??= new Worker("/detector/worker.mjs", { type: "module" });
  const current = worker;
  const id = ++lastId;
  return new Promise((resolve, reject) => {
    const finish = () => {
      current.removeEventListener("message", onMessage);
      current.removeEventListener("error", onError);
    };
    const onMessage = ({ data }: MessageEvent<WorkerAnswer>) => {
      if (data.id !== id) return;
      finish();
      if (data.output && data.dims) resolve({ output: data.output, dims: data.dims });
      else reject(new Error(`The detector could not check this photo. ${data.error ?? ""}`.trim()));
    };
    const onError = () => {
      finish();
      worker = null;
      reject(new Error("The detector could not start. Check your connection and try again."));
    };
    current.addEventListener("message", onMessage);
    current.addEventListener("error", onError);
    current.postMessage({ id, pixels }, [pixels.buffer]);
  });
}
