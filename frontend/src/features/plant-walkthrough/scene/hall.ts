import * as THREE from "three";
import { HALL_LENGTH } from "../timeline";
import { StaticBatch } from "./batch";
import { DOOR, scaleUv } from "./exterior";
import type { PlantMaterials } from "./materials";

export const HALL = { halfWidth: 11, height: 9.5, length: HALL_LENGTH } as const;
const BAY = 6;
const FLAT = [-Math.PI / 2, 0, 0] as const;

/** Building shell: floor, walls, trusses, lamps and the travelling crane. */
export function createHall(m: PlantMaterials) {
  const group = new THREE.Group();
  const batch = new StaticBatch();
  const { halfWidth, height, length } = HALL;
  const midZ = -length / 2;

  const floor = new THREE.PlaneGeometry(halfWidth * 2, length);
  scaleUv(floor, (halfWidth * 2) / 4, length / 4);
  batch.add(m.floor, floor, { at: [0, 0, midZ], rotate: FLAT });

  for (const side of [-1, 1]) {
    batch.box(m.paintYellow, [0.12, 0.012, length - 1], [side * 2.1, 0.006, midZ]);
    const wall = new THREE.PlaneGeometry(length, height);
    scaleUv(wall, length, 1);
    batch.add(m.wall, wall, { at: [side * halfWidth, height / 2, midZ], rotate: [0, (-side * Math.PI) / 2, 0] });
    // Cable tray and crane rail.
    batch.box(m.steel, [0.5, 0.1, length], [side * (halfWidth - 0.9), 5.4, midZ]);
    batch.box(m.crane, [0.3, 0.4, length], [side * (halfWidth - 0.75), 7, midZ]);
  }
  for (const [z, turn] of [[-length, 0], [-0.3, Math.PI]] as const) {
    const isEntrance = z > -1;
    const pieces: Array<[number, number, number, number]> = isEntrance
      ? [
          [halfWidth - DOOR.width / 2, height, -(halfWidth + DOOR.width / 2) / 2, height / 2],
          [halfWidth - DOOR.width / 2, height, (halfWidth + DOOR.width / 2) / 2, height / 2],
          [DOOR.width, height - DOOR.height, 0, (height + DOOR.height) / 2],
        ]
      : [[halfWidth * 2, height, 0, height / 2]];
    for (const [w, h, x, y] of pieces) {
      const end = new THREE.PlaneGeometry(w, h);
      scaleUv(end, w, 1);
      batch.add(m.wall, end, { at: [x, y, z], rotate: [0, turn, 0] });
    }
  }
  batch.add(m.roof, new THREE.PlaneGeometry(halfWidth * 2, length), {
    at: [0, height, midZ],
    rotate: [Math.PI / 2, 0, 0],
  });

  for (let z = -2; z > -length; z -= BAY) {
    for (const side of [-1, 1]) {
      const x = side * (halfWidth - 0.3);
      batch.box(m.steel, [0.12, height, 0.42], [x, height / 2, z]);
      for (const flange of [-0.21, 0.21]) batch.box(m.steel, [0.4, height, 0.05], [x, height / 2, z + flange]);
      batch.box(m.hazard, [0.44, 1.1, 0.5], [x, 0.55, z]);
    }
    addTruss(batch, m, z);
  }

  for (let z = -4; z > -length; z -= 5) {
    for (const x of [-6, 0, 6]) {
      batch.box(m.steel, [0.62, 0.16, 1.7], [x, 8.02, z]);
      batch.box(m.lamp, [0.46, 0.05, 1.5], [x, 7.92, z]);
      batch.add(m.lampGlow, new THREE.PlaneGeometry(3.2, 4.2), { at: [x, 7.86, z], rotate: [Math.PI / 2, 0, 0] });
      batch.add(m.lightPool, new THREE.PlaneGeometry(5.4, 6.4), { at: [x, 0.02, z], rotate: FLAT });
    }
  }
  group.add(batch.build());

  const crane = createCrane(m);
  group.add(crane);

  return {
    group,
    update(time: number) {
      crane.position.z = -21 + Math.sin(time * 0.09) * 9;
      const trolley = crane.children[1];
      trolley.position.x = 5.2 + Math.sin(time * 0.17) * 1.8;
      trolley.rotation.z = Math.sin(time * 0.9) * 0.008;
    },
  };
}

function addTruss(batch: StaticBatch, m: PlantMaterials, z: number) {
  const { halfWidth, height } = HALL;
  const top = height - 0.15;
  const bottom = height - 1.15;
  batch.box(m.steel, [halfWidth * 2, 0.14, 0.14], [0, top, z]);
  batch.box(m.steel, [halfWidth * 2, 0.12, 0.12], [0, bottom, z]);
  const panels = 12;
  const pitch = (halfWidth * 2) / panels;
  const angle = Math.atan2(top - bottom, pitch);
  for (let i = 0; i < panels; i++) {
    batch.box(
      m.steel,
      [Math.hypot(pitch, top - bottom), 0.06, 0.06],
      [-halfWidth + (i + 0.5) * pitch, (top + bottom) / 2, z],
      [0, 0, i % 2 ? -angle : angle]
    );
  }
}

function createCrane(m: PlantMaterials) {
  const crane = new THREE.Group();
  const span = (HALL.halfWidth - 0.75) * 2;
  const bridge = new StaticBatch();
  for (const z of [-0.6, 0.6]) bridge.box(m.crane, [span, 0.6, 0.24], [0, 7.45, z]);
  for (const side of [-1, 1]) bridge.box(m.enclosureDark, [0.5, 0.45, 2.2], [(side * span) / 2, 7.35, 0]);
  crane.add(bridge.build());

  const trolley = new StaticBatch();
  trolley.box(m.enclosureDark, [1.1, 0.5, 1.5], [0, 7.95, 0]);
  for (const x of [-0.12, 0.12]) trolley.cylinder(m.steel, 0.02, 3.4, [x, 6.1, 0], undefined, 6);
  trolley.box(m.crane, [0.5, 0.35, 0.3], [0, 4.4, 0]);
  trolley.box(m.steel, [0.12, 0.12, 2.4], [0, 4.1, 0]);
  for (const x of [-0.26, 0, 0.26]) {
    trolley.cylinder(m.billet, 0.13, 3.4, [x, 3.72, 0], [Math.PI / 2, 0, 0], 18);
  }
  crane.add(trolley.build());
  return crane;
}
