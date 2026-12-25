/** Classes the detector was trained on, in output order (NEU-DET hot-rolled steel). */
export const STEEL_CLASSES = ["crazing", "inclusion", "patches", "pitted_surface", "rolled-in_scale", "scratches"] as const;
export type SteelClass = (typeof STEEL_CLASSES)[number];

export const MODEL_SIZE = 320;
const MIN_CONFIDENCE = 0.25;
const MAX_OVERLAP = 0.45;
const MAX_BOXES = 5;

export interface Detection {
  label: SteelClass;
  confidence: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Turns raw YOLOv8 output into boxes in image pixels. Same thresholds and
 * overlap rule as the backend, so both give the same answer.
 *
 * @param output values laid out as [4 + classes][anchors]
 */
export function decode(output: Float32Array, anchors: number, imageWidth: number, imageHeight: number): Detection[] {
  const scaleX = imageWidth / MODEL_SIZE;
  const scaleY = imageHeight / MODEL_SIZE;
  const at = (row: number, anchor: number) => output[row * anchors + anchor];

  const candidates: Detection[] = [];
  for (let a = 0; a < anchors; a++) {
    let best = 0;
    for (let c = 1; c < STEEL_CLASSES.length; c++) if (at(4 + c, a) > at(4 + best, a)) best = c;
    const confidence = at(4 + best, a);
    if (confidence < MIN_CONFIDENCE) continue;

    const left = Math.max(0, (at(0, a) - at(2, a) / 2) * scaleX);
    const top = Math.max(0, (at(1, a) - at(3, a) / 2) * scaleY);
    const right = Math.min(imageWidth, (at(0, a) + at(2, a) / 2) * scaleX);
    const bottom = Math.min(imageHeight, (at(1, a) + at(3, a) / 2) * scaleY);
    if (right <= left || bottom <= top) continue;
    candidates.push({ label: STEEL_CLASSES[best], confidence, x: left, y: top, width: right - left, height: bottom - top });
  }

  candidates.sort((a, b) => b.confidence - a.confidence);
  const kept: Detection[] = [];
  for (const candidate of candidates) {
    if (kept.length === MAX_BOXES) break;
    if (kept.every((k) => k.label !== candidate.label || overlap(k, candidate) < MAX_OVERLAP)) kept.push(candidate);
  }
  return kept;
}

function overlap(a: Detection, b: Detection): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const shared = w * h;
  return shared / (a.width * a.height + b.width * b.height - shared);
}
