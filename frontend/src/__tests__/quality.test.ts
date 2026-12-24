import { describe, expect, it } from "vitest";
import { QualityController } from "@/features/plant-walkthrough/quality";

/** Runs samples where the frame time depends on the current level. */
function settle(frameMsAt: (level: number) => number) {
  const quality = new QualityController(4);
  let last = "steady";
  for (let i = 0; i < 2000 && last !== "unusable"; i++) last = quality.record(frameMsAt(quality.level));
  return { level: quality.level, last };
}

describe("walkthrough quality", () => {
  it("keeps full detail on a fast device", () => {
    expect(settle(() => 16).level).toBe(0);
  });
  it("keeps full detail when the browser itself is capped at 30 fps", () => {
    expect(settle(() => 33).level).toBe(0);
  });
  it("drops only as far as it helps", () => {
    expect(settle((level) => [50, 34, 20, 12][level]).level).toBe(2);
  });
  it("keeps dropping on a truly slow device even when the first step helps little", () => {
    expect(settle((level) => [83, 80, 40, 24][level]).level).toBe(3);
  });
  it("gives up on a device that cannot draw the scene at all", () => {
    expect(settle(() => 400).last).toBe("unusable");
  });
});
