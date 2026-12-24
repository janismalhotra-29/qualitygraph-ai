import { describe, expect, it } from "vitest";
import { QualityController } from "@/features/plant-walkthrough/quality";

/** Feeds samples whose cost depends on the current level. */
function settle(costAt: (level: number, sample: number) => number) {
  const quality = new QualityController(4);
  let last = "steady";
  let samples = 0;
  while (samples < 60 && last !== "unusable") last = quality.record(costAt(quality.level, samples++));
  return { level: quality.level, last, samples };
}

describe("walkthrough quality", () => {
  it("keeps full detail on a capable device", () => {
    expect(settle(() => 9).level).toBe(0);
  });
  it("ignores a single hitch", () => {
    expect(settle((_, sample) => (sample % 3 === 0 ? 150 : 9)).level).toBe(0);
  });
  it("drops only as far as needed", () => {
    expect(settle((level) => [50, 34, 20, 12][level]).level).toBe(2);
  });
  it("keeps drawing at the lowest level when that is merely slow", () => {
    expect(settle(() => 60)).toMatchObject({ level: 3, last: "steady" });
  });
  it("gives up quickly on a device that cannot draw the scene", () => {
    expect(settle(() => 400)).toMatchObject({ last: "unusable", samples: 6 });
  });
});
