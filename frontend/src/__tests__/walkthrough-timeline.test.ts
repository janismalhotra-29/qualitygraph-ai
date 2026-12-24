import { describe, expect, it } from "vitest";
import {
  cameraAt,
  doorOpeningAt,
  engineerPoseAt,
  sampleTrack,
  stageIndexAt,
  STAGES,
  STATION_Z,
} from "@/features/plant-walkthrough/timeline";

const steps = Array.from({ length: 401 }, (_, i) => i / 400);

describe("plant walkthrough timeline", () => {
  it("never overshoots a keyframe", () => {
    const track = [[0, 0], [0.2, 10], [0.4, 10], [1, 0]] as const;
    for (const p of steps) {
      expect(sampleTrack(track, p)).toBeGreaterThanOrEqual(0);
      expect(sampleTrack(track, p)).toBeLessThanOrEqual(10);
    }
    expect(sampleTrack(track, 0.3)).toBe(10);
  });

  it("walks the engineer forwards only, and stops short of the conveyor", () => {
    let previous = Infinity;
    for (const p of steps) {
      const { z } = engineerPoseAt(p);
      expect(z).toBeLessThanOrEqual(previous + 1e-9);
      previous = z;
    }
    expect(previous).toBeGreaterThan(STATION_Z + 0.6);
  });

  it("has the doors open before the engineer or the camera reaches them", () => {
    for (const p of steps) {
      const nearDoor = engineerPoseAt(p).z < 2 || cameraAt(p).position[2] < 1;
      if (nearDoor) expect(doorOpeningAt(p)).toBeGreaterThan(0.95);
    }
  });

  it("keeps the camera clear of the engineer while following", () => {
    for (const p of steps.filter((s) => s < 0.8)) {
      const { x, z } = engineerPoseAt(p);
      const [cx, , cz] = cameraAt(p).position;
      expect(Math.hypot(cx - x, cz - z)).toBeGreaterThan(2);
    }
  });

  it("maps every stage button to its own stage", () => {
    STAGES.forEach((stage, i) => expect(stageIndexAt(stage.focus)).toBe(i));
  });
});
