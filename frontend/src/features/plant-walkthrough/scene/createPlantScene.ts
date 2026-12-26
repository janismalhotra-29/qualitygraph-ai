import * as THREE from "three";
import {
  cameraAt,
  crackAt,
  doorOpeningAt,
  engineerPoseAt,
  headlineAimX,
  headlineFramingAt,
  indoorsAt,
  scanAt,
  STATION_Z,
  traceAt,
  type Vec3,
} from "../timeline";
import { QualityController } from "../quality";
import { createEngineer } from "./engineer";
import { createExterior } from "./exterior";
import { createHall } from "./hall";
import { createInspection } from "./inspection";
import { createMachinery } from "./machinery";
import { createMaterials } from "./materials";
import { createTrace, TRACE_ANCHORS } from "./trace";
import { createVision, MACHINE_TAGS } from "./vision";

export interface ScreenAnchor {
  x: number;
  y: number;
  /** Metres in front of the camera. Negative when behind it. */
  depth: number;
}

export type ScreenAnchors = ReadonlyMap<string, ScreenAnchor>;

/** Points in the plant that HTML labels can be pinned to. */
const ANCHORS = new Map<string, Vec3>([
  ...Object.entries(TRACE_ANCHORS),
  ...MACHINE_TAGS.map((at, i) => [`tag-${i}`, at] as const),
  ["crack", [0.34, 1.42, STATION_Z + 0.4]],
]);

export interface PlantSceneOptions {
  canvas: HTMLCanvasElement;
  /** Scroll progress the scene should ease towards. */
  getProgress: () => number;
  /** While true, the scene follows exactly instead of easing. */
  isTravelling: () => boolean;
  /** Right end of the headline in CSS pixels. The opening shot keeps the building clear of it. */
  getHeadlineRight: () => number;
  /** Called every frame with label positions in CSS pixels. */
  onAnchors: (anchors: ScreenAnchors, progress: number) => void;
  /** Called once, after the first frame is on screen. */
  onReady: () => void;
  /** Called when the device cannot keep up even at the lowest quality. */
  onTooSlow: () => void;
  /** Keep full quality regardless of frame time. Used to capture stills. */
  lockQuality?: boolean;
}

export interface PlantScene {
  /** Lettering over the plant doors. */
  setSign: (text: string) => void;
  /** Share of parts the vision gates flag, in percent. */
  setDefectRate: (pct: number) => void;
  setRunning: (running: boolean) => void;
  dispose: () => void;
}

/** Highest to lowest. The scene steps down when frames take too long. */
const QUALITY = [
  { scale: 1, shadows: true },
  { scale: 1, shadows: false },
  { scale: 0.75, shadows: false },
  { scale: 0.5, shadows: false },
] as const;
const MAX_PIXEL_RATIO = 1.5;
const WARM_UP_FRAMES = 12;
const SAMPLE_EVERY_MS = 400;
const THROTTLED_GAP_MS = 100;
/** While nobody is moving, half the frames look the same and keep the laptop cool. */
const RESTING_FRAME_MS = 30;
const RESTING_GAP = 0.0005;

const SHADOW_REACH = 30;

const MIN_TAN_HALF_WIDTH = 0.675;

/** Ease rate towards the scroll position, and the speed limit that keeps the walk believable. */
const FOLLOW_RATE = 5;
const MAX_PROGRESS_PER_SECOND = 0.16;
const JUMP_DISTANCE = 0.45;
/** Seconds one slow frame may make up for, so the walk takes as long on a slow laptop as on a fast one. */
const MAX_CATCH_UP = 0.5;
/** Moments of the walk that show something new: the open doors, the hall, the inspection cell, the trace. */
const PREPARE_AT = [0.12, 0.3, 0.36, 0.42, 0.46, 0.5, 0.58, 0.74, 0.97];

export function createPlantScene(options: PlantSceneOptions): PlantScene {
  const { canvas, getProgress, isTravelling, getHeadlineRight, onAnchors, onReady, onTooSlow, lockQuality = false } = options;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const duskFog = new THREE.Color("#4b5c6d");
  const hallFog = new THREE.Color("#7c8d99");
  const fog = new THREE.FogExp2(duskFog.getHex(), 0.012);
  scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);

  const { materials, falloff, dispose: disposeMaterials } = createMaterials(renderer);
  const exterior = createExterior(materials);
  const hall = createHall(materials);
  const machinery = createMachinery(materials);
  const vision = createVision(materials, machinery.parts);
  const inspection = createInspection(materials);
  const trace = createTrace();
  const engineer = createEngineer(materials);
  scene.add(exterior.group, hall.group, machinery.group, vision.group, inspection.group, trace.group, engineer.root);

  const key = new THREE.DirectionalLight("#ffffff", 1);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 5;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: SHADOW_REACH });
  scene.add(key, key.target);

  const quality = new QualityController(QUALITY.length);
  let width = 0;
  let height = 0;
  let aimX = 0;
  const applyQuality = () => {
    const { scale, shadows } = QUALITY[quality.level];
    // Switching shadows off properly would rebuild every shader and freeze the walk. A shadow camera
    // that sees nothing costs almost nothing and rebuilds nothing.
    key.shadow.camera.far = shadows ? SHADOW_REACH : key.shadow.camera.near + 0.01;
    key.shadow.camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO) * scale);
    renderer.setSize(width, height, false);
  };
  const resize = () => {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    camera.aspect = width / height;
    // Narrow windows get a wider lens, so the doors and the engineer stay in frame.
    const fov = 2 * THREE.MathUtils.radToDeg(Math.atan(MIN_TAN_HALF_WIDTH / camera.aspect));
    camera.fov = Math.min(60, Math.max(42, fov));
    camera.updateProjectionMatrix();
    aimX = headlineAimX(getHeadlineRight() / width, Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    applyQuality();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const anchors = new Map([...ANCHORS.keys()].map((name) => [name, { x: 0, y: 0, depth: 0 }]));
  const point = new THREE.Vector3();
  const reportAnchors = () => {
    for (const [name, at] of ANCHORS) {
      const anchor = anchors.get(name)!;
      point.set(...at).applyMatrix4(camera.matrixWorldInverse);
      anchor.depth = -point.z;
      point.applyMatrix4(camera.projectionMatrix);
      anchor.x = ((point.x + 1) / 2) * width;
      anchor.y = ((1 - point.y) / 2) * height;
    }
    onAnchors(anchors, progress);
  };

  let progress = getProgress();
  const follow = (delta: number) => {
    const gap = getProgress() - progress;
    if (isTravelling() || Math.abs(gap) > JUMP_DISTANCE) {
      progress += gap;
      return;
    }
    const limit = MAX_PROGRESS_PER_SECOND * delta;
    const eased = gap * (1 - Math.exp(-FOLLOW_RATE * delta));
    progress += Math.min(limit, Math.max(-limit, eased));
  };

  const pose = (time: number, delta: number) => {
    const indoors = indoorsAt(progress);
    const tracing = traceAt(progress);
    // The hall dims for the trace so the lines carry the picture.
    renderer.toneMappingExposure = 1.15 - indoors * 0.12 - tracing * 0.45;
    fog.color.lerpColors(duskFog, hallFog, indoors);
    fog.density = 0.006 + indoors * 0.006;
    const opening = doorOpeningAt(progress);
    exterior.openDoors(opening);
    // Skip whichever half of the plant cannot be seen from here.
    const hallVisible = opening > 0;
    for (const part of [hall, machinery, vision, inspection]) part.group.visible = hallVisible;
    exterior.group.visible = progress < 0.36 || tracing > 0;

    const person = engineerPoseAt(progress);
    engineer.update(person, delta, time);
    key.color.set(indoors > 0.5 ? "#f4f8ff" : "#a9c4e6");
    key.intensity = 0.9 + indoors * 1.3 - tracing * 1.2;
    key.position.set(person.x + 4 - indoors * 2.5, 12, person.z + 5 - indoors * 3);
    key.target.position.set(person.x, 0, person.z - 1.5);

    hall.update(time);
    machinery.update(time, delta);
    vision.update(time);
    exterior.update(time);
    inspection.update(scanAt(progress), crackAt(progress), time);
    trace.update(tracing, time);

    const { position, target } = cameraAt(progress);
    // A slight sway keeps the view hand-held while standing still.
    camera.position.set(
      position[0] + Math.sin(time * 0.5) * 0.02,
      position[1] + Math.sin(time * 0.8) * 0.012,
      position[2]
    );
    // Clear space for the headline: beside the doors on wide screens, above them on phones.
    const framing = headlineFramingAt(progress);
    if (camera.aspect > 1) camera.lookAt(target[0] + (aimX - target[0]) * framing, target[1], target[2]);
    else camera.lookAt(target[0], target[1] + 5.5 * framing, target[2]);
    camera.updateMatrixWorld();
  };

  let running = false;
  let frame = 0;
  let last = 0;
  let elapsed = 0;
  let ready = false;

  /** Draws a frame and waits for the graphics chip to finish it. Too costly to do every frame. */
  const gl = renderer.getContext();
  const pixel = new Uint8Array(4);
  const waitForGpu = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  const drawTimed = () => {
    waitForGpu();
    const started = performance.now();
    renderer.render(scene, camera);
    waitForGpu();
    return performance.now() - started;
  };

  /**
   * Everything indoors is hidden at first, and a graphics chip prepares things only when it first
   * draws them. That would freeze the picture just as the doors open. So each part of the walk is
   * prepared while the visitor still reads the headline: first the shaders, in the background, then
   * one tiny drawing per frame to load the shapes.
   */
  const unprepared = [...PREPARE_AT];
  let shadersReady = false;
  let disposed = false;
  const at = (moment: number, action: () => void) => {
    const current = progress;
    progress = moment;
    pose(elapsed, 0);
    action();
    progress = current;
    pose(elapsed, 0);
  };
  const prepareShaders = () => {
    const compiling: Promise<unknown>[] = [];
    for (const moment of PREPARE_AT) at(moment, () => compiling.push(renderer.compileAsync(scene, camera)));
    void Promise.all(compiling).then(() => {
      shadersReady = !disposed;
    });
  };
  const prepareNext = () => {
    const moment = unprepared.shift();
    if (moment === undefined) return;
    at(moment, () => {
      renderer.setViewport(0, 0, 1, 1);
      renderer.render(scene, camera);
      renderer.setViewport(0, 0, width, height);
    });
  };

  let frames = 0;
  let nextSample = 0;
  const draw = (now: number, sinceLastFrame: number) => {
    // The first frames compile shaders and upload textures, so they prove nothing.
    if (lockQuality || ++frames < WARM_UP_FRAMES || now < nextSample) {
      renderer.render(scene, camera);
      return;
    }
    nextSample = now + SAMPLE_EVERY_MS;
    const cost = drawTimed();
    canvas.dataset.drawMs = cost.toFixed(1);
    // Long gaps with little drawing mean the browser has throttled this window.
    if (sinceLastFrame > THROTTLED_GAP_MS && cost < sinceLastFrame / 2) return;
    const verdict = quality.record(cost);
    if (verdict === "changed") applyQuality();
    if (verdict === "unusable") onTooSlow();
  };

  const tick = (now: number) => {
    if (!running) return;
    frame = requestAnimationFrame(tick);
    const resting = Math.abs(getProgress() - progress) < RESTING_GAP;
    if (resting && ready && now - last < RESTING_FRAME_MS) return;
    const frameMs = last ? now - last : 16;
    last = now;
    const delta = Math.min(frameMs / 1000, 0.1);
    elapsed += delta;
    follow(Math.min(frameMs / 1000, MAX_CATCH_UP));
    // Drawn over below, in the same frame, so nobody sees it.
    if (resting && shadersReady) prepareNext();
    pose(elapsed, delta);
    draw(now, frameMs);
    reportAnchors();
    if (!ready) {
      ready = true;
      onReady();
      prepareShaders();
    }
  };

  return {
    setSign: exterior.setSign,
    setDefectRate: vision.setDefectRate,
    setRunning(next) {
      if (next === running) return;
      running = next;
      last = 0;
      if (next) frame = requestAnimationFrame(tick);
      else cancelAnimationFrame(frame);
    },
    dispose() {
      running = false;
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      scene.traverse((object) => {
        const mesh = object as Partial<THREE.Mesh>;
        mesh.geometry?.dispose();
        for (const material of [mesh.material].flat()) {
          if (!material) continue;
          if ("map" in material) (material.map as THREE.Texture | null)?.dispose();
          material.dispose();
        }
      });
      falloff.dispose();
      disposeMaterials();
      renderer.dispose();
    },
  };
}
