import { describe, expect, it } from "vitest";
import { decode, STEEL_CLASSES } from "@/features/part-check/decode";

type Anchor = { box: [cx: number, cy: number, w: number, h: number]; label: (typeof STEEL_CLASSES)[number]; score: number };

/** Builds raw model output, laid out as [4 + classes][anchors]. */
function rawOutput(anchors: Anchor[]) {
  const output = new Float32Array((4 + STEEL_CLASSES.length) * anchors.length);
  anchors.forEach(({ box, label, score }, a) => {
    box.forEach((value, row) => (output[row * anchors.length + a] = value));
    output[(4 + STEEL_CLASSES.indexOf(label)) * anchors.length + a] = score;
  });
  return output;
}
const run = (anchors: Anchor[], width = 640, height = 160) => decode(rawOutput(anchors), anchors.length, width, height);

describe("defect decoding", () => {
  it("scales boxes to the photo and ignores weak ones", () => {
    const found = run([
      { box: [160, 160, 80, 40], label: "scratches", score: 0.8 },
      { box: [50, 50, 20, 20], label: "patches", score: 0.2 },
    ]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ label: "scratches", x: 240, y: 70, width: 160, height: 20 });
  });

  it("merges overlapping boxes of one type, but keeps different types", () => {
    const found = run([
      { box: [100, 100, 50, 50], label: "scratches", score: 0.7 },
      { box: [102, 101, 50, 50], label: "scratches", score: 0.9 },
      { box: [101, 100, 50, 50], label: "inclusion", score: 0.5 },
    ]);
    expect(found.map((d) => [d.label, Math.round(d.confidence * 10)])).toEqual([["scratches", 9], ["inclusion", 5]]);
  });

  it("keeps boxes inside the photo", () => {
    const [box] = run([{ box: [2, 2, 40, 40], label: "patches", score: 0.9 }], 320, 320);
    expect(box).toMatchObject({ x: 0, y: 0, width: 22, height: 22 });
  });
});
