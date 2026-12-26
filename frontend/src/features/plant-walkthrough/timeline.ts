/**
 * Scroll timeline for the plant walkthrough.
 *
 * Everything here is a pure function of `progress` (0..1), so the choreography
 * can be tested without a browser and the 3D scene never holds hidden state.
 * Units are metres. The visitor walks towards -Z; the plant doors are at z = 0.
 */

export type Vec3 = readonly [number, number, number];
export type Track = ReadonlyArray<readonly [at: number, value: number]>;
type VecTrack = ReadonlyArray<readonly [at: number, value: Vec3]>;

export interface Stage {
  id: "approach" | "floor" | "inspection" | "trace";
  /** Name on the stage button. */
  label: string;
  title: string;
  /** Progress at which this stage starts. */
  from: number;
  /** Progress the stage button travels to: the most telling frame of the stage. */
  focus: number;
}

export const STAGES: readonly Stage[] = [
  { id: "approach", label: "Yard", title: "Outside the plant", from: 0, focus: 0 },
  { id: "floor", label: "Shop floor", title: "On the shop floor", from: 0.24, focus: 0.4 },
  { id: "inspection", label: "Inspection", title: "At the inspection cell", from: 0.6, focus: 0.76 },
  { id: "trace", label: "Trace", title: "Back to the source", from: 0.82, focus: 0.97 },
];

export const STATION_Z = -34;
export const HALL_LENGTH = 50;

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export const smoothstep = (from: number, to: number, v: number) => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** How scrolling is spent, as [scroll position, story progress]. */
const PACE: ReadonlyArray<readonly [scroll: number, story: number]> = [
  [0, 0],
  [0.2, 0.24],
  [0.64, 0.6],
  [0.86, 0.82],
  [1, 1],
];

function interpolate(points: ReadonlyArray<readonly [number, number]>, at: number): number {
  const i = Math.max(1, points.findIndex(([x]) => at <= x));
  const [x0, y0] = points[i - 1];
  const [x1, y1] = points[i];
  return y0 + ((clamp01(at) - x0) / (x1 - x0)) * (y1 - y0);
}

interface Shot {
  seconds: number;
  from: number;
  to: number;
}

/**
 * The hands-free tour is cut like a trailer: through the open doors and down the line, the crack,
 * the answer. Walking the whole way took too long.
 */
const SHOTS: readonly Shot[] = [
  { seconds: 3.4, from: 0.17, to: 0.34 },
  { seconds: 2, from: 0.69, to: 0.79 },
  { seconds: 2.6, from: 0.84, to: 0.97 },
];
export const TOUR_SECONDS = SHOTS.reduce((total, shot) => total + shot.seconds, 0);

function shotAt(seconds: number): { shot: Shot; elapsed: number } {
  let elapsed = Math.min(TOUR_SECONDS, Math.max(0, seconds));
  for (const shot of SHOTS) {
    if (elapsed < shot.seconds) return { shot, elapsed };
    elapsed -= shot.seconds;
  }
  const last = SHOTS[SHOTS.length - 1];
  return { shot: last, elapsed: last.seconds };
}

export function tourAt(seconds: number): number {
  const { shot, elapsed } = shotAt(seconds);
  return shot.from + (shot.to - shot.from) * (elapsed / shot.seconds);
}

const FADE_SECONDS = 0.22;
/** Darkness over the picture: each shot fades in, so a cut does not flash. */
export const tourVeilAt = (seconds: number) => 1 - clamp01(shotAt(seconds).elapsed / FADE_SECONDS);

export const storyAt = (scroll: number) => interpolate(PACE, clamp01(scroll));
export const scrollFor = (story: number) =>
  interpolate(
    PACE.map(([scroll, at]) => [at, scroll] as const),
    clamp01(story)
  );

export function stageIndexAt(progress: number): number {
  let index = 0;
  for (let i = 1; i < STAGES.length; i++) {
    if (progress >= STAGES[i].from) index = i;
  }
  return index;
}

/**
 * Monotone cubic interpolation (Fritsch–Carlson). Unlike a plain spline it never
 * overshoots a key, so the engineer can stand still without drifting.
 */
export function sampleTrack(track: Track, at: number): number {
  const last = track.length - 1;
  if (at <= track[0][0]) return track[0][1];
  if (at >= track[last][0]) return track[last][1];

  let i = 0;
  while (at > track[i + 1][0]) i++;

  const secant = (k: number) => (track[k + 1][1] - track[k][1]) / (track[k + 1][0] - track[k][0]);
  const tangent = (k: number) => {
    if (k === 0 || k === last) return 0;
    const a = secant(k - 1);
    const b = secant(k);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };

  const [t0, v0] = track[i];
  const [t1, v1] = track[i + 1];
  const span = t1 - t0;
  const t = (at - t0) / span;
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    (2 * t3 - 3 * t2 + 1) * v0 +
    (t3 - 2 * t2 + t) * span * tangent(i) +
    (-2 * t3 + 3 * t2) * v1 +
    (t3 - t2) * span * tangent(i + 1)
  );
}

const sampleVec = (track: VecTrack, at: number): Vec3 => [
  sampleTrack(track.map(([k, v]) => [k, v[0]] as const), at),
  sampleTrack(track.map(([k, v]) => [k, v[1]] as const), at),
  sampleTrack(track.map(([k, v]) => [k, v[2]] as const), at),
];

const ENGINEER_Z: Track = [
  [0, 9.5],
  [0.004, 9.5],
  // Walks straight in: the doors open on the way.
  [0.24, -1],
  [0.6, -30],
  [0.68, -32.35],
];
const ENGINEER_X: Track = [
  [0.52, 0],
  [0.68, -1.6],
];
/** Turn from walking down the aisle to facing the part. */
const ENGINEER_YAW: Track = [
  [0.5, 0],
  [0.58, 0.3],
  [0.68, -0.72],
];

const CAMERA_POSITION: VecTrack = [
  [0, [2.6, 2.1, 20.5]],
  [0.12, [1.5, 1.9, 11]],
  [0.24, [0.7, 1.95, 4.4]],
  [0.34, [-0.9, 2.1, -4.6]],
  [0.48, [1.1, 1.85, -15.5]],
  [0.6, [1.9, 1.85, -25.8]],
  [0.7, [2.2, 1.78, -30.3]],
  [0.8, [1.2, 1.62, -31.6]],
  [0.93, [4.2, 6.5, -44]],
  [1, [3.4, 6.7, -45.5]],
];
const CAMERA_TARGET: VecTrack = [
  [0, [-0.5, 3.1, 0]],
  [0.12, [-0.1, 2.2, -4]],
  [0.24, [0, 2, -12]],
  [0.34, [0.5, 2.1, -20]],
  [0.48, [-0.3, 1.8, -28]],
  [0.6, [-0.1, 1.5, STATION_Z]],
  [0.7, [-0.4, 1.3, STATION_Z]],
  [0.8, [-0.15, 1.2, STATION_Z]],
  [0.93, [0, 0.6, -20]],
  [1, [0, 0.8, -19]],
];

export interface EngineerPose {
  x: number;
  z: number;
  yaw: number;
  /** Metres walked so far. Drives the gait, so feet do not slide. */
  distance: number;
}

export function engineerPoseAt(progress: number): EngineerPose {
  const x = sampleTrack(ENGINEER_X, progress);
  const z = sampleTrack(ENGINEER_Z, progress);
  return { x, z, yaw: sampleTrack(ENGINEER_YAW, progress), distance: ENGINEER_Z[0][1] - z + Math.abs(x) };
}

export const cameraAt = (progress: number) => ({
  position: sampleVec(CAMERA_POSITION, progress),
  target: sampleVec(CAMERA_TARGET, progress),
});

/** How strongly the opening shot is framed around the headline: 1 at rest, 0 once walking. */
export const headlineFramingAt = (p: number) => 1 - smoothstep(0.02, 0.13, p);

/** Left end of the building as seen from the yard. Everything further left is sky. */
const BUILDING_EDGE_X = -11.9;
const MAX_TURN = 0.62;

/**
 * Where the camera must aim (x, at the doors' depth) so that the building starts
 * just right of the headline, whatever the window size.
 *
 * @param clearTo right end of the headline, as a fraction of the window width
 * @param tanHalfWidth tangent of half the camera's horizontal field of view
 */
export function headlineAimX(clearTo: number, tanHalfWidth: number): number {
  const [x, , z] = CAMERA_POSITION[0][1];
  const edge = Math.atan2(BUILDING_EDGE_X - x, z);
  const wanted = Math.atan((clearTo * 2 - 1 + 0.05) * tanHalfWidth);
  const turn = Math.min(0, Math.max(-MAX_TURN, edge - wanted));
  return x + Math.tan(turn) * z;
}

/** 0 = closed, 1 = fully open. */
export const doorOpeningAt = (p: number) => smoothstep(0.02, 0.12, p);
/** 0 = blue hour outside, 1 = under the hall lights. */
export const indoorsAt = (p: number) => smoothstep(0.17, 0.3, p);
/** Position of the scanning light across the part. */
export const scanAt = (p: number) => clamp01((p - 0.66) / 0.09);
/** How much of the crack has been revealed. */
export const crackAt = (p: number) => smoothstep(0.7, 0.76, p);
/** How far the trace lines have travelled back through the plant. */
export const traceAt = (p: number) => smoothstep(0.83, 0.95, p);
