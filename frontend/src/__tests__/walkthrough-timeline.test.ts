import { describe, expect, it } from "vitest";
import {
  cameraAt,
  doorOpeningAt,
  engineerPoseAt,
  headlineAimX,
  sampleTrack,
  scrollFor,
  stageIndexAt,
  STAGES,
  STATION_Z,
  storyAt,
  TOUR_SECONDS,
  tourAt,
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

  it("is through the doors two seconds after the click", () => {
    const zAt = (seconds: number) => engineerPoseAt(tourAt(seconds)).z;
    expect(doorOpeningAt(tourAt(0))).toBe(1);
    expect(zAt(1.6)).toBeLessThan(0);
  });

  it("converts between scroll and story both ways", () => {
    for (const p of steps) expect(storyAt(scrollFor(p))).toBeCloseTo(p, 6);
    expect(storyAt(-0.2)).toBe(0);
    expect(storyAt(1.4)).toBe(1);
  });

  it("shows every indoor stage in about eight seconds, without making the engineer run", () => {
    expect(TOUR_SECONDS).toBeLessThanOrEqual(8);
    expect(tourAt(TOUR_SECONDS)).toBeCloseTo(STAGES[3].focus);
    const times = Array.from({ length: 81 }, (_, i) => (i / 80) * TOUR_SECONDS);
    expect(new Set(times.map((t) => stageIndexAt(tourAt(t))))).toEqual(new Set([0, 1, 2, 3]));
    const zAt = (seconds: number) => engineerPoseAt(tourAt(seconds)).z;
    for (let s = 0; s < 2.3; s += 0.25) expect(zAt(s) - zAt(s + 1)).toBeLessThan(4.6);
  });

  it("keeps the camera clear of the engineer while following", () => {
    for (const p of steps.filter((s) => s < 0.8)) {
      const { x, z } = engineerPoseAt(p);
      const [cx, , cz] = cameraAt(p).position;
      expect(Math.hypot(cx - x, cz - z)).toBeGreaterThan(2);
    }
  });

  it("starts the building right of the headline at any window size", () => {
    const [cameraX, , cameraZ] = cameraAt(0).position;
    for (const { clearTo, tanHalfWidth } of [
      { clearTo: 0.42, tanHalfWidth: 0.675 },
      { clearTo: 0.38, tanHalfWidth: 0.81 },
      { clearTo: 0.33, tanHalfWidth: 0.68 },
    ]) {
      const turn = Math.atan2(headlineAimX(clearTo, tanHalfWidth) - cameraX, cameraZ);
      const edge = Math.atan2(-11.9 - cameraX, cameraZ) - turn;
      const edgeOnScreen = (Math.tan(edge) / tanHalfWidth + 1) / 2;
      expect(edgeOnScreen).toBeGreaterThan(clearTo);
    }
  });

  it("maps every stage button to its own stage", () => {
    STAGES.forEach((stage, i) => expect(stageIndexAt(stage.focus)).toBe(i));
  });
});
