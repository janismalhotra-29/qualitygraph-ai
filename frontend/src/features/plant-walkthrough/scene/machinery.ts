import * as THREE from "three";
import type { Vec3 } from "../timeline";
import { StaticBatch } from "./batch";
import type { PlantMaterials } from "./materials";
import { seededRandom } from "./textures";

/** The places the trace stage points back to. */
export const SUSPECT_MACHINE: Vec3 = [6.4, 1.5, -20];
export const MATERIAL_RACK: Vec3 = [-6, 1.3, -8];

const MACHINE_ROWS: ReadonlyArray<{ side: 1 | -1; z: number }> = [
  { side: 1, z: -8 },
  { side: 1, z: -14 },
  { side: 1, z: SUSPECT_MACHINE[2] },
  { side: 1, z: -26 },
  { side: -1, z: -14 },
  { side: -1, z: -20 },
  { side: -1, z: -26 },
  { side: 1, z: -40 },
  { side: -1, z: -40 },
];
const ROBOT_CELLS: ReadonlyArray<{ side: 1 | -1; z: number; welds: boolean }> = [
  { side: 1, z: -11, welds: true },
  { side: -1, z: -17, welds: true },
  { side: 1, z: -23, welds: false },
  { side: -1, z: -23, welds: true },
];
const CONVEYOR = { x: 3.35, from: -5, to: -28.5, top: 0.86, width: 0.8 } as const;
const PARTS_PER_LINE = 9;
export const PART_COUNT = PARTS_PER_LINE * 2;
/** Where the vision gates stand along the conveyors. */
export const GATE_Z = -11.5;
const FLAT = [-Math.PI / 2, 0, 0] as const;

export function createMachinery(m: PlantMaterials) {
  const group = new THREE.Group();
  const batch = new StaticBatch();

  for (const { side, z } of MACHINE_ROWS) {
    // Modelled facing +X, then turned so the operator side faces the aisle.
    batch.within({ at: [side * 7.8, 0, z], rotate: [0, side > 0 ? Math.PI : 0, 0] }, () => addMachiningCentre(batch, m));
  }
  batch.within({ at: [MATERIAL_RACK[0] - 1.6, 0, MATERIAL_RACK[2]] }, () => addMaterialRack(batch, m));
  for (const side of [-1, 1]) {
    addConveyorFrame(batch, m, side * CONVEYOR.x);
    batch.within({ at: [side * 6.2, 0, -31] }, () => addPalletStack(batch, m));
    batch.within({ at: [side * 9.2, 0, -31.5] }, () => addPalletStack(batch, m));
  }
  // Contact shadows ground the static machines; only moving things cast live ones.
  group.add(batch.build());

  const robots = ROBOT_CELLS.map((cell, i) => {
    const robot = createRobot(m, i * 1.7, cell.welds);
    robot.group.position.set(cell.side * 5.1, 0, cell.z);
    robot.group.rotation.y = cell.side > 0 ? Math.PI : 0;
    group.add(robot.group);
    return robot;
  });
  const lines = createConveyorParts(m);
  group.add(lines.mesh);

  return {
    group,
    /** Live positions of the parts on both conveyors. */
    parts: lines.positions,
    update(time: number, delta: number) {
      for (const robot of robots) robot.update(time, delta);
      lines.update(time);
    },
  };
}

function addMachiningCentre(batch: StaticBatch, m: PlantMaterials) {
  const front = 1.4;
  batch.box(m.enclosureDark, [2.9, 0.32, 4.7], [0, 0.16, 0]);
  batch.rounded(m.enclosure, [2.8, 2.05, 4.6], [0, 1.33, 0], 0.09);
  batch.rounded(m.enclosureDark, [2.2, 0.55, 2.5], [-0.2, 2.6, -0.5], 0.05);
  batch.cylinder(m.enclosureDark, 0.2, 1.7, [-0.4, 2.95, 1.2], [0.0, 0, Math.PI / 2]);

  // Twin sliding doors with lit windows.
  for (const z of [-0.98, 0.42]) {
    batch.rounded(m.enclosureDark, [0.07, 1.62, 1.34], [front, 1.36, z], 0.03);
    batch.rounded(m.glass, [0.05, 1.05, 1.0], [front + 0.035, 1.55, z], 0.02);
    batch.cylinder(m.aluminium, 0.022, 0.8, [front + 0.09, 1.3, z + (z < 0 ? 0.6 : -0.6)], undefined, 8);
  }
  batch.box(m.robot, [0.02, 0.09, 4.5], [front + 0.005, 0.44, 0]);
  // End panels: service door, louvres and the same colour stripe.
  for (const end of [-2.3, 2.3]) {
    batch.box(m.robot, [2.7, 0.09, 0.02], [0, 0.44, end]);
    batch.rounded(m.enclosureDark, [1.1, 1.2, 0.03], [-0.55, 1.3, end], 0.012);
    for (let slat = 0; slat < 8; slat++) batch.box(m.enclosureDark, [0.8, 0.045, 0.03], [0.68, 1.05 + slat * 0.1, end]);
  }

  // Control pendant.
  batch.rounded(m.enclosureDark, [0.2, 0.86, 0.66], [front + 0.2, 1.55, 1.66], 0.03);
  batch.box(m.screen, [0.01, 0.34, 0.5], [front + 0.306, 1.72, 1.66]);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 5; col++) {
      batch.box(m.aluminium, [0.012, 0.045, 0.06], [front + 0.305, 1.45 - row * 0.075, 1.48 + col * 0.09]);
    }
  }

  // Stack light.
  batch.cylinder(m.aluminium, 0.025, 0.4, [0.9, 2.55, 1.9], undefined, 8);
  batch.cylinder(m.lampAmber, 0.055, 0.1, [0.9, 2.78, 1.9], undefined, 12);
  batch.cylinder(m.lampGreen, 0.055, 0.1, [0.9, 2.89, 1.9], undefined, 12);

  batch.add(m.contactShadow, new THREE.PlaneGeometry(5.4, 7), { at: [0.2, 0.014, 0], rotate: FLAT });
}

function addMaterialRack(batch: StaticBatch, m: PlantMaterials) {
  const depth = 5;
  for (const x of [-0.75, 0.75]) {
    for (const z of [-depth / 2, 0, depth / 2]) batch.box(m.robot, [0.1, 3.3, 0.1], [x, 1.65, z]);
  }
  for (const y of [0.5, 1.5, 2.5]) {
    for (const x of [-0.75, 0.75]) batch.box(m.crane, [0.08, 0.12, depth], [x, y, 0]);
    for (let slat = 0; slat < 6; slat++) batch.box(m.timber, [1.5, 0.05, 0.16], [0, y + 0.08, -2.1 + slat * 0.84]);
    for (let bar = 0; bar < 5; bar++) {
      batch.cylinder(m.billet, 0.13, depth - 0.5, [-0.54 + bar * 0.27, y + 0.24, 0], [Math.PI / 2, 0, 0], 18);
      if (bar < 4) {
        batch.cylinder(m.billet, 0.13, depth - 0.7, [-0.4 + bar * 0.27, y + 0.47, 0], [Math.PI / 2, 0, 0], 18);
      }
    }
  }
  batch.add(m.contactShadow, new THREE.PlaneGeometry(3.4, 7), { at: [0, 0.014, 0], rotate: FLAT });
}

/** Finished housings strapped to a pallet, waiting for inspection. */
function addPalletStack(batch: StaticBatch, m: PlantMaterials) {
  for (let slat = 0; slat < 6; slat++) batch.box(m.timber, [1.3, 0.03, 0.15], [0, 0.15, -0.5 + slat * 0.2]);
  for (const x of [-0.55, 0, 0.55]) batch.box(m.timber, [0.1, 0.13, 1.15], [x, 0.065, 0]);
  for (let layer = 0; layer < 3; layer++) {
    for (const x of [-0.31, 0.31]) {
      for (const z of [-0.28, 0.28]) {
        batch.rounded(m.machined, [0.56, 0.28, 0.5], [x, 0.32 + layer * 0.32, z], 0.03);
        batch.cylinder(m.bore, 0.09, 0.01, [x, 0.32 + layer * 0.32, z + 0.251], [Math.PI / 2, 0, 0], 18);
      }
    }
    batch.box(m.timber, [1.25, 0.03, 1.1], [0, 0.475 + layer * 0.32, 0]);
  }
  batch.add(m.contactShadow, new THREE.PlaneGeometry(2.4, 2.2), { at: [0, 0.014, 0], rotate: FLAT });
}

function addConveyorFrame(batch: StaticBatch, m: PlantMaterials, x: number) {
  const { from, to, top, width } = CONVEYOR;
  const length = from - to;
  const mid = (from + to) / 2;
  for (const side of [-1, 1]) {
    batch.box(m.aluminium, [0.06, 0.16, length], [x + (side * width) / 2, top - 0.05, mid]);
  }
  for (let z = from; z >= to; z -= 2.35) {
    for (const side of [-1, 1]) batch.box(m.aluminium, [0.07, top, 0.07], [x + (side * width) / 2, top / 2, z]);
    batch.box(m.aluminium, [width, 0.05, 0.05], [x, 0.3, z]);
  }
  for (let z = from - 0.08; z > to; z -= 0.17) {
    batch.cylinder(m.roller, 0.055, width - 0.08, [x, top - 0.03, z], [0, 0, Math.PI / 2], 10);
  }
  batch.add(m.contactShadow, new THREE.PlaneGeometry(1.7, length + 1), { at: [x, 0.013, mid], rotate: FLAT });
}

function createConveyorParts(m: PlantMaterials) {
  const { x, from, to, top } = CONVEYOR;
  const count = PART_COUNT;
  const block = new StaticBatch();
  block.rounded(m.machined, [0.46, 0.26, 0.6], [0, 0.15, 0], 0.03);
  block.cylinder(m.machined, 0.17, 0.06, [0, 0.3, 0], undefined, 24);
  block.cylinder(m.bore, 0.11, 0.065, [0, 0.302, 0], undefined, 24);
  for (const side of [-1, 1]) {
    block.cylinder(m.bore, 0.075, 0.01, [side * 0.231, 0.16, 0.08], [0, 0, Math.PI / 2], 20);
  }
  const mesh = new THREE.Group();
  const instanced = block.build().children.map((child) => {
    const source = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    const copy = new THREE.InstancedMesh(source.geometry, source.material, count);
    copy.frustumCulled = false;
    copy.castShadow = true;
    mesh.add(copy);
    return copy;
  });
  const placement = new THREE.Matrix4();
  const positions = Array.from({ length: count }, () => new THREE.Vector3());

  return {
    mesh,
    positions,
    update(time: number) {
      const length = from - to;
      for (let i = 0; i < count; i++) {
        const side = i < PARTS_PER_LINE ? -1 : 1;
        const travelled = ((i % PARTS_PER_LINE) / PARTS_PER_LINE + time * 0.021) % 1;
        positions[i].set(side * x, top + 0.02, from - 0.4 - travelled * (length - 0.8));
        placement.setPosition(positions[i]);
        for (const copy of instanced) copy.setMatrixAt(i, placement);
      }
      for (const copy of instanced) copy.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Six-axis arm reaching towards +X, the conveyor side. */
function createRobot(m: PlantMaterials, phase: number, welds: boolean) {
  const group = new THREE.Group();
  const joint = (parent: THREE.Object3D, at: Vec3, build: (batch: StaticBatch) => void) => {
    const pivot = new THREE.Group();
    pivot.position.set(...at);
    const batch = new StaticBatch();
    build(batch);
    pivot.add(batch.build({ castShadow: true }));
    parent.add(pivot);
    return pivot;
  };

  joint(group, [0, 0, 0], (b) => {
    b.cylinder(m.enclosureDark, 0.42, 0.34, [0, 0.17, 0], undefined, 24);
    b.box(m.enclosureDark, [1, 0.05, 1], [0, 0.03, 0]);
    b.add(m.contactShadow, new THREE.PlaneGeometry(2.4, 2.4), { at: [0, 0.015, 0], rotate: FLAT });
  });
  const turret = joint(group, [0, 0.34, 0], (b) => {
    b.cylinder(m.robot, 0.34, 0.26, [0, 0.13, 0], undefined, 24);
    b.rounded(m.robot, [0.5, 0.5, 0.42], [0, 0.42, 0], 0.1);
    b.cylinder(m.enclosureDark, 0.2, 0.6, [0, 0.5, 0], [Math.PI / 2, 0, 0], 20);
  });
  const shoulder = joint(turret, [0, 0.5, 0], (b) => {
    b.rounded(m.robot, [0.3, 1.16, 0.26], [0, 0.55, 0], 0.11);
    b.rounded(m.enclosureDark, [0.1, 0.7, 0.05], [-0.17, 0.5, 0.1], 0.02);
    b.cylinder(m.enclosureDark, 0.16, 0.44, [0, 1.1, 0], [Math.PI / 2, 0, 0], 20);
  });
  const elbow = joint(shoulder, [0, 1.1, 0], (b) => {
    b.rounded(m.robot, [0.46, 0.32, 0.3], [0, 0.06, 0], 0.1);
    b.cylinder(m.robot, 0.11, 0.95, [0.58, 0.06, 0], [0, 0, Math.PI / 2], 18);
    b.cylinder(m.enclosureDark, 0.12, 0.1, [1.06, 0.06, 0], [0, 0, Math.PI / 2], 18);
  });
  const wrist = joint(elbow, [1.12, 0.06, 0], (b) => {
    b.cylinder(m.enclosureDark, 0.075, 0.22, [0.08, 0, 0], [0, 0, Math.PI / 2], 14);
    b.cylinder(m.aluminium, 0.03, 0.3, [0.24, -0.08, 0], [0, 0, 0.9], 10);
  });

  const sparks = welds ? createSparks() : null;
  if (sparks) {
    sparks.points.position.set(0.36, -0.18, 0);
    wrist.add(sparks.points);
  }

  return {
    group,
    update(time: number, delta: number) {
      const t = time * 0.55 + phase;
      turret.rotation.y = Math.sin(t) * 0.5;
      shoulder.rotation.z = -0.42 + Math.sin(t * 1.3 + 1) * 0.14;
      elbow.rotation.z = -0.12 + Math.sin(t * 1.3) * 0.2;
      wrist.rotation.z = -0.5 - shoulder.rotation.z - elbow.rotation.z;
      sparks?.update(delta, Math.sin(time * 1.4 + phase * 3) > -0.35);
    },
  };
}

function createSparks() {
  const count = 70;
  const random = seededRandom(count);
  const positions = new Float32Array(count * 3);
  const velocity = new Float32Array(count * 3);
  const life = Float32Array.from({ length: count }, () => random() * 0.6);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const points = new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      color: new THREE.Color("#ffc45e").multiplyScalar(2),
      size: 0.035,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  points.frustumCulled = false;

  const respawn = (i: number) => {
    const angle = random() * Math.PI * 2;
    const speed = 0.5 + random() * 1.6;
    positions.fill(0, i * 3, i * 3 + 3);
    velocity[i * 3] = Math.cos(angle) * speed;
    velocity[i * 3 + 1] = random() * 1.8;
    velocity[i * 3 + 2] = Math.sin(angle) * speed;
    life[i] = 0.2 + random() * 0.45;
  };

  return {
    points,
    update(delta: number, arcing: boolean) {
      points.visible = arcing;
      if (!arcing) return;
      const step = Math.min(delta, 0.05);
      for (let i = 0; i < count; i++) {
        life[i] -= step;
        if (life[i] <= 0) respawn(i);
        velocity[i * 3 + 1] -= 6 * step;
        for (let axis = 0; axis < 3; axis++) positions[i * 3 + axis] += velocity[i * 3 + axis] * step;
      }
      geometry.attributes.position.needsUpdate = true;
    },
  };
}
