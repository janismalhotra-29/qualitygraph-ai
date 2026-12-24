import * as THREE from "three";
import type { EngineerPose, Vec3 } from "../timeline";
import { StaticBatch } from "./batch";
import type { PlantMaterials } from "./materials";

/** Metres covered by one full cycle (left step + right step). */
const STRIDE = 1.55;
const LEG = { thigh: 0.43, shin: 0.42, ankle: 0.09 } as const;
const HIP_WIDTH = 0.1;

/**
 * A 1.8 m quality engineer in PPE, built from a small joint hierarchy.
 *
 * The gait is a function of distance walked rather than time, and hip height is
 * solved from whichever foot is lower, so feet neither slide nor float.
 */
export function createEngineer(m: PlantMaterials) {
  const root = new THREE.Group();
  const footprint = new StaticBatch();
  footprint.add(m.contactShadow, new THREE.PlaneGeometry(0.95, 0.95), { at: [0, 0.018, 0], rotate: [-Math.PI / 2, 0, 0] });
  root.add(footprint.build());
  const hips = pivot(root, [0, 0, 0], (b) => {
    b.add(m.trousers, squashed(new THREE.SphereGeometry(0.165, 20, 14), 1.05, 0.8, 0.78), { at: [0, 0.03, 0] });
    b.add(m.rubber, new THREE.TorusGeometry(0.155, 0.022, 8, 28).scale(1.06, 0.78, 1), {
      at: [0, 0.12, 0],
      rotate: [Math.PI / 2, 0, 0],
    });
    b.rounded(m.rubber, [0.07, 0.12, 0.05], [0.17, 0.06, 0.05], 0.015);
  });

  const legs = [-1, 1].map((side) => {
    const thigh = pivot(hips, [side * HIP_WIDTH, 0, 0], (b) => {
      b.add(m.trousers, limb(0.092, 0.068, LEG.thigh), { at: [0, -LEG.thigh / 2, 0] });
      b.rounded(m.trousers, [0.05, 0.15, 0.13], [side * 0.075, -0.25, 0], 0.015);
    });
    const shin = pivot(thigh, [0, -LEG.thigh, 0], (b) => {
      b.add(m.trousers, new THREE.SphereGeometry(0.069, 16, 12));
      b.add(m.trousers, limb(0.069, 0.06, LEG.shin), { at: [0, -LEG.shin / 2, 0] });
      b.cylinder(m.reflective, 0.069, 0.045, [0, -0.2, 0], undefined, 20);
      b.cylinder(m.rubber, 0.064, 0.13, [0, -LEG.shin + 0.03, 0], undefined, 18);
    });
    const foot = pivot(shin, [0, -LEG.shin, 0], (b) => {
      b.rounded(m.rubber, [0.105, 0.085, 0.27], [0, -0.035, -0.055], 0.035);
      b.rounded(m.bore, [0.112, 0.03, 0.285], [0, -0.075, -0.055], 0.012);
    });
    return { side, thigh, shin, foot };
  });

  const torso = pivot(hips, [0, 0.12, 0], (b) => {
    b.add(m.jacket, bodyOfRevolution([[0.15, 0], [0.162, 0.1], [0.186, 0.3], [0.182, 0.42], [0.12, 0.5], [0.055, 0.53]], 0.68));
    b.add(m.vest, bodyOfRevolution([[0.17, 0.0], [0.176, 0.1], [0.2, 0.3], [0.193, 0.41], [0.128, 0.495]], 0.72));
    // Collar and shoulder yoke.
    b.add(m.jacket, new THREE.TorusGeometry(0.068, 0.02, 8, 20), { at: [0, 0.525, 0.005], rotate: [Math.PI / 2, 0, 0] });
    for (const side of [-1, 1]) b.add(m.jacket, new THREE.SphereGeometry(0.078, 16, 12), { at: [side * 0.198, 0.415, 0] });
    // Radio clipped to the shoulder strap.
    b.rounded(m.rubber, [0.05, 0.1, 0.035], [-0.1, 0.38, 0.135], 0.01);
    b.cylinder(m.rubber, 0.006, 0.13, [-0.115, 0.48, 0.135], undefined, 6);
  });

  const head = pivot(torso, [0, 0.55, 0], (b) => {
    b.cylinder(m.skin, 0.05, 0.11, [0, 0.01, 0], undefined, 16);
    b.add(m.skin, squashed(new THREE.SphereGeometry(0.095, 22, 18), 0.9, 1.16, 1.04), { at: [0, 0.14, -0.012] });
    b.add(m.jacket, squashed(new THREE.SphereGeometry(0.099, 22, 14, 0, Math.PI * 2, 0.9, 1.05), 0.92, 1.1, 1.02), {
      at: [0, 0.145, 0.004],
    });
    for (const side of [-1, 1]) {
      b.add(m.skin, squashed(new THREE.SphereGeometry(0.022, 10, 8), 0.5, 1.2, 0.8), { at: [side * 0.09, 0.135, 0] });
      // Ear defenders folded up against the helmet.
      b.cylinder(m.bollardCap, 0.036, 0.034, [side * 0.127, 0.205, 0], [0, 0, Math.PI / 2], 16);
    }
    const shell = new THREE.SphereGeometry(0.127, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    b.add(m.helmet, squashed(shell, 0.96, 1.02, 1.12), { at: [0, 0.185, 0] });
    b.add(m.helmet, squashed(new THREE.CylinderGeometry(0.133, 0.141, 0.018, 28), 0.96, 1, 1.12), { at: [0, 0.187, -0.004] });
    b.rounded(m.helmet, [0.15, 0.014, 0.09], [0, 0.183, -0.165], 0.006);
    for (const x of [-0.034, 0, 0.034]) {
      b.add(m.helmet, new THREE.TorusGeometry(0.133, 0.008, 6, 24, Math.PI * 0.72), {
        at: [x, 0.186, 0],
        rotate: [0, Math.PI / 2, 0.44],
      });
    }
  });

  const arms = [-1, 1].map((side) => {
    const upper = pivot(torso, [side * 0.215, 0.41, 0], (b) => {
      b.add(m.jacket, limb(0.063, 0.05, 0.29), { at: [0, -0.145, 0] });
      b.cylinder(m.reflective, 0.061, 0.038, [0, -0.15, 0], undefined, 18);
    });
    const fore = pivot(upper, [0, -0.29, 0], (b) => {
      b.add(m.jacket, new THREE.SphereGeometry(0.051, 14, 10));
      b.add(m.jacket, limb(0.051, 0.04, 0.25), { at: [0, -0.125, 0] });
      b.add(m.glove, squashed(new THREE.SphereGeometry(0.045, 14, 10), 0.7, 1.35, 1), { at: [0, -0.295, 0] });
      b.add(m.glove, new THREE.CapsuleGeometry(0.013, 0.04, 4, 8), { at: [-side * 0.025, -0.285, -0.035], rotate: [0.6, 0, 0] });
      if (side < 0) {
        b.rounded(m.rubber, [0.02, 0.24, 0.17], [0.045, -0.33, -0.02], 0.008);
        b.box(m.screen, [0.004, 0.21, 0.14], [0.057, -0.33, -0.02]);
      }
    });
    return { side, upper, fore };
  });

  let effort = 0;
  let lastDistance = 0;

  return {
    root,
    update(pose: EngineerPose, delta: number, time: number) {
      const walked = Math.abs(pose.distance - lastDistance);
      lastDistance = pose.distance;
      const speed = delta > 0 ? walked / delta : 0;
      effort += (Math.min(1, speed / 1.1) - effort) * (1 - Math.exp(-delta * 7));

      const phase = (pose.distance / STRIDE) * Math.PI * 2;
      let lowest = Infinity;
      for (const leg of legs) {
        const p = phase + (leg.side < 0 ? 0 : Math.PI);
        const swing = Math.max(0, Math.cos(p));
        const thigh = effort * (0.46 * Math.sin(p) + 0.06);
        const knee = -(0.04 + effort * (0.08 + 0.95 * swing ** 1.4));
        // Heel strike in front, toe-off behind.
        const foot = effort * (0.2 * Math.sin(p) + 0.12 * swing);
        leg.thigh.rotation.x = thigh;
        leg.shin.rotation.x = knee;
        leg.foot.rotation.x = foot - thigh - knee;
        lowest = Math.min(lowest, soleHeight(thigh, knee, foot));
      }
      hips.position.y = -lowest;
      hips.rotation.y = effort * 0.1 * Math.sin(phase);
      hips.rotation.z = effort * 0.03 * Math.cos(phase);
      torso.rotation.set(-0.02 - effort * 0.06, -effort * 0.2 * Math.sin(phase), -hips.rotation.z);
      torso.scale.y = 1 + Math.sin(time * 1.6) * 0.006;

      for (const arm of arms) {
        const swing = Math.sin(phase + (arm.side < 0 ? Math.PI : 0));
        const carriesTablet = arm.side < 0;
        arm.upper.rotation.x = effort * swing * (carriesTablet ? 0.18 : 0.5) + 0.03;
        arm.upper.rotation.z = arm.side * 0.09;
        arm.fore.rotation.x = 0.16 + effort * (0.22 + 0.2 * Math.max(0, swing));
      }
      // Looks around the hall when standing still, looks ahead when walking.
      const glance = 1 - effort;
      head.rotation.y = -torso.rotation.y * 0.8 + glance * Math.sin(time * 0.45) * 0.3;
      head.rotation.x = glance * 0.05 * Math.sin(time * 0.7);

      root.position.set(pose.x, 0, pose.z);
      root.rotation.y = pose.yaw;
    },
  };
}

/** Lowest point of the sole relative to the hip, for the given joint angles. */
function soleHeight(thigh: number, knee: number, foot: number) {
  const ankle = -LEG.thigh * Math.cos(thigh) - LEG.shin * Math.cos(thigh + knee);
  const toe = -0.2 * Math.sin(-foot);
  const heel = 0.09 * Math.sin(-foot);
  return ankle - LEG.ankle * Math.cos(foot) + Math.min(toe, heel, 0);
}

function pivot(parent: THREE.Object3D, at: Vec3, build: (batch: StaticBatch) => void) {
  const joint = new THREE.Group();
  joint.position.set(...at);
  const batch = new StaticBatch();
  build(batch);
  joint.add(batch.build({ castShadow: true }));
  parent.add(joint);
  return joint;
}

const limb = (top: number, bottom: number, length: number) => new THREE.CylinderGeometry(top, bottom, length, 18);

const squashed = (geometry: THREE.BufferGeometry, x: number, y: number, z: number) => geometry.scale(x, y, z);

/** Smooth lathe through [radius, height] points, flattened front to back. */
function bodyOfRevolution(profile: ReadonlyArray<readonly [number, number]>, depth: number) {
  const curve = new THREE.CatmullRomCurve3(profile.map(([r, y]) => new THREE.Vector3(r, y, 0)));
  const outline = curve.getPoints(24).map((p) => new THREE.Vector2(p.x, p.y));
  return new THREE.LatheGeometry(outline, 36, Math.PI).scale(1, 1, depth);
}
