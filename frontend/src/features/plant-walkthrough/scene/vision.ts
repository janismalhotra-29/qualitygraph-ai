import * as THREE from "three";
import { flaggedParts } from "../flaggedParts";
import type { Vec3 } from "../timeline";
import { StaticBatch } from "./batch";
import { createEngineer } from "./engineer";
import { GATE_Z, PART_COUNT, SUSPECT_MACHINE } from "./machinery";
import type { PlantMaterials } from "./materials";

const PASSED = new THREE.Color("#2fe08a");
const FLAGGED = new THREE.Color("#ff4326");
const SCAN_SECONDS = 0.5;
const BELT_SPEED = 0.47;

/**
 * Where live machine tags hang. The first place is the machine the trace points
 * to, so it always belongs to the plant's worst performer.
 */
export const MACHINE_TAGS: readonly Vec3[] = [
  [SUSPECT_MACHINE[0], 3.15, SUSPECT_MACHINE[2]],
  [-6.4, 3.15, -14],
  [6.4, 3.15, -14],
  [-6.4, 3.15, -26],
];

/** The quality system at work on the floor: gates that judge each part, and the machine under watch. */
export function createVision(m: PlantMaterials, parts: readonly THREE.Vector3[]) {
  const group = new THREE.Group();
  const gates = new StaticBatch();
  for (const side of [-1, 1]) {
    gates.within({ at: [side * 3.35, 0, GATE_Z] }, () => addGate(gates, m));
  }
  group.add(gates.build({ castShadow: true }));

  const curtains = [-1, 1].map((side) => {
    const curtain = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 0.66),
      new THREE.MeshBasicMaterial({
        color: "#58d8ff",
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    curtain.position.set(side * 3.35, 1.22, GATE_Z);
    group.add(curtain);
    return curtain;
  });

  const brackets = new THREE.InstancedMesh(
    bracketGeometry(),
    new THREE.MeshBasicMaterial({ toneMapped: false }),
    PART_COUNT
  );
  brackets.frustumCulled = false;
  group.add(brackets);

  const alert = new THREE.Mesh(new THREE.PlaneGeometry(6, 7.5), m.alertPool);
  alert.rotation.x = -Math.PI / 2;
  alert.position.set(SUSPECT_MACHINE[0] - 0.6, 0.03, SUSPECT_MACHINE[2]);
  group.add(alert);

  group.add(createOperators(m), createCart(m));
  const cart = group.children[group.children.length - 1];

  const setDefectRate = (pct: number) => {
    flaggedParts(PART_COUNT, pct).forEach((bad, i) => brackets.setColorAt(i, bad ? FLAGGED : PASSED));
    if (brackets.instanceColor) brackets.instanceColor.needsUpdate = true;
  };
  setDefectRate(12);

  const placement = new THREE.Matrix4();
  return {
    group,
    setDefectRate,
    update(time: number) {
      let nearest = Infinity;
      parts.forEach((part, i) => {
        const past = GATE_Z - part.z;
        nearest = Math.min(nearest, Math.abs(past));
        // Nothing before the gate, then the brackets snap shut around the part.
        const t = Math.min(1, Math.max(0, past / (SCAN_SECONDS * BELT_SPEED)));
        const size = t === 0 ? 0 : 1 + (1 - t) * 0.8;
        placement.makeScale(size, size, size).setPosition(part.x, part.y + 0.17, part.z);
        brackets.setMatrixAt(i, placement);
      });
      brackets.instanceMatrix.needsUpdate = true;
      const scanning = nearest < 0.35 ? 0.5 : 0.16;
      for (const curtain of curtains) curtain.material.opacity = scanning + Math.sin(time * 9) * 0.03;
      m.alertPool.opacity = 0.3 + Math.sin(time * 2.6) * 0.18;

      const lap = (time * 0.035) % 1;
      cart.position.x = Math.sin(lap * Math.PI * 2) * 8;
    },
  };
}

function addGate(batch: StaticBatch, m: PlantMaterials) {
  for (const x of [-0.56, 0.56]) {
    batch.rounded(m.enclosureDark, [0.14, 1.75, 0.3], [x, 0.88, 0], 0.03);
    batch.box(m.hazard, [0.15, 0.3, 0.31], [x, 0.4, 0]);
    batch.box(m.scanLamp, [0.02, 0.6, 0.05], [x * 0.86, 1.24, 0]);
  }
  batch.rounded(m.enclosureDark, [1.28, 0.24, 0.36], [0, 1.78, 0], 0.04);
  batch.cylinder(m.bore, 0.07, 0.14, [0, 1.62, 0], undefined, 18);
  batch.box(m.scanLamp, [0.8, 0.02, 0.05], [0, 1.655, 0.1]);
  batch.box(m.screen, [0.34, 0.16, 0.01], [0, 1.79, 0.185]);
}

/** Eight L-shaped corners around one part. */
function bracketGeometry() {
  const batch = new StaticBatch();
  const material = new THREE.MeshBasicMaterial();
  const [w, h, d] = [0.32, 0.23, 0.38];
  const [arm, bar] = [0.13, 0.016];
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      for (const z of [-1, 1]) {
        batch.box(material, [arm, bar, bar], [x * (w - arm / 2), y * h, z * d]);
        batch.box(material, [bar, arm, bar], [x * w, y * (h - arm / 2), z * d]);
        batch.box(material, [bar, bar, arm], [x * w, y * h, z * (d - arm / 2)]);
      }
    }
  }
  const { geometry } = batch.build().children[0] as THREE.Mesh<THREE.BufferGeometry>;
  material.dispose();
  return geometry;
}

/** Two colleagues at their control pendants, frozen into a few meshes. */
function createOperators(m: PlantMaterials) {
  const batch = new StaticBatch();
  for (const { x, z, yaw } of [
    { x: 5.7, z: -15.66, yaw: -Math.PI / 2 },
    { x: -5.7, z: -18.34, yaw: Math.PI / 2 },
  ]) {
    const person = createEngineer(m);
    person.update({ x, z, yaw, distance: 0 }, 0, 2);
    batch.bake(person.root);
  }
  return batch.build({ castShadow: true });
}

/** Driverless cart that ferries finished parts behind the inspection cell. */
function createCart(m: PlantMaterials) {
  const batch = new StaticBatch();
  batch.rounded(m.enclosureDark, [1.7, 0.26, 1], [0, 0.24, 0], 0.06);
  batch.box(m.hazard, [1.72, 0.07, 1.02], [0, 0.16, 0]);
  batch.box(m.scanLamp, [0.02, 0.05, 0.8], [0.86, 0.28, 0]);
  batch.box(m.scanLamp, [0.02, 0.05, 0.8], [-0.86, 0.28, 0]);
  for (const x of [-0.5, 0.5]) {
    for (const z of [-0.36, 0.36]) batch.cylinder(m.rubber, 0.12, 0.1, [x, 0.12, z], [Math.PI / 2, 0, 0], 14);
  }
  for (const x of [-0.42, 0.42]) batch.rounded(m.machined, [0.6, 0.32, 0.6], [x, 0.54, 0], 0.03);
  const cart = batch.build({ castShadow: true });
  cart.position.z = -37.2;
  return cart;
}
