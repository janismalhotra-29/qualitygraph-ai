import type { PhotoCheck } from "./detector";

const MAX_SIDE = 480;
const BOX_COLOR = "#ff5a26";

/** Small copies of a photo to keep with its inspection record: as taken, and with the defects marked. */
export async function toSavedPhotos(source: Blob, check: PhotoCheck): Promise<{ image: string; overlay: string }> {
  const bitmap = await createImageBitmap(source);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot process images.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const image = canvas.toDataURL("image/jpeg", 0.8);

  ctx.strokeStyle = BOX_COLOR;
  ctx.lineWidth = Math.max(2, canvas.width / 120);
  for (const { x, y, width, height } of check.detections) {
    ctx.strokeRect(x * scale, y * scale, width * scale, height * scale);
  }
  return { image, overlay: canvas.toDataURL("image/jpeg", 0.8) };
}
