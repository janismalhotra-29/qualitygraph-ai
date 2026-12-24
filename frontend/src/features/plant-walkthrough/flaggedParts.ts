/** Spreads a plant's real defect rate evenly over a number of parts. */
export function flaggedParts(count: number, defectRatePct: number): boolean[] {
  const rate = defectRatePct / 100;
  return Array.from({ length: count }, (_, i) => Math.floor((i + 1) * rate + 0.5) > Math.floor(i * rate + 0.5));
}
