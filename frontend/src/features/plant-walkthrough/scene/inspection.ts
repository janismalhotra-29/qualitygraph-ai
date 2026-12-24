import * as THREE from "three";
import { clamp01, STATION_Z, type Vec3 } from "../timeline";
import { StaticBatch } from "./batch";
import type { PlantMaterials } from "./materials";

const BELT_TOP = 0.86;
const PART: Vec3 = [1.15, 0.5, 0.74];
const PART_FRONT = STATION_Z + PART[2] / 2;
/** Where the crack sits; the trace lines start here too. */
export const DEFECT_POINT: Vec3 = [0.12, BELT_TOP + 0.32, PART_FRONT];

/** The vision cell at the end of the aisle: cross conveyor, camera and the part under test. */
export function createInspection(m: PlantMaterials) {
  const group = new THREE.Group();
  const batch = new StaticBatch();
  const span = 10;

  for (const side of [-1, 1]) {
    batch.box(m.aluminium, [span, 0.15, 0.06], [0, BELT_TOP - 0.05, STATION_Z + side * 0.55]);
    for (let x = -span / 2 + 0.1; x <= span / 2; x += 1.96) {
      batch.box(m.aluminium, [0.08, BELT_TOP, 0.08], [x, BELT_TOP / 2, STATION_Z + side * 0.55]);
    }
  }
  for (let x = -span / 2 + 0.1; x < span / 2; x += 0.15) {
    batch.cylinder(m.roller, 0.055, 1.04, [x, BELT_TOP - 0.03, STATION_Z], [Math.PI / 2, 0, 0], 14);
  }
  batch.add(m.contactShadow, new THREE.PlaneGeometry(span + 1, 2.4), {
    at: [0, 0.015, STATION_Z],
    rotate: [-Math.PI / 2, 0, 0],
  });
  for (const x of [-3.3, 3.2]) addHousing(batch, m, [x, BELT_TOP + 0.02, STATION_Z]);

  // Camera portal.
  for (const x of [-1.15, 1.15]) {
    batch.box(m.aluminium, [0.12, 2.6, 0.12], [x, 1.3, STATION_Z - 0.78]);
    batch.box(m.enclosureDark, [0.3, 0.04, 0.3], [x, 0.02, STATION_Z - 0.78]);
  }
  batch.box(m.aluminium, [2.42, 0.12, 0.12], [0, 2.54, STATION_Z - 0.78]);
  batch.box(m.aluminium, [0.12, 0.12, 0.9], [0, 2.54, STATION_Z - 0.36]);
  batch.rounded(m.enclosureDark, [0.24, 0.34, 0.24], [0, 2.32, STATION_Z], 0.03);
  batch.cylinder(m.bore, 0.085, 0.24, [0, 2.05, STATION_Z], undefined, 24);
  batch.cylinder(m.aluminium, 0.09, 0.03, [0, 2.11, STATION_Z], undefined, 24);
  batch.add(m.enclosureDark, new THREE.TorusGeometry(0.21, 0.035, 10, 40), {
    at: [0, 1.95, STATION_Z],
    rotate: [Math.PI / 2, 0, 0],
  });
  batch.add(m.lamp, new THREE.TorusGeometry(0.21, 0.02, 8, 40), {
    at: [0, 1.925, STATION_Z],
    rotate: [Math.PI / 2, 0, 0],
  });

  // Operator screen on the engineer's side.
  batch.box(m.aluminium, [0.07, 1.25, 0.07], [-1.75, 0.62, STATION_Z + 0.95]);
  batch.within({ at: [-1.75, 1.38, STATION_Z + 1], rotate: [-0.25, 0.25, 0] }, () => {
    batch.rounded(m.enclosureDark, [0.66, 0.42, 0.05], [0, 0, 0], 0.02);
    batch.box(m.screen, [0.6, 0.36, 0.01], [0, 0, 0.026]);
  });
  addHousing(batch, m, [0, BELT_TOP + 0.02, STATION_Z]);
  group.add(batch.build({ castShadow: true }));

  const ringLight = new THREE.PointLight("#eef6ff", 0, 6, 1.8);
  ringLight.position.set(0.2, 1.85, STATION_Z + 0.5);
  group.add(ringLight);

  const scanner = new THREE.Mesh(
    new THREE.PlaneGeometry(1.12, 0.98),
    new THREE.MeshBasicMaterial({
      color: "#58d8ff",
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  scanner.rotation.y = Math.PI / 2;
  scanner.position.set(0, 1.4, STATION_Z);
  const edge = new THREE.Mesh(
    new THREE.BoxGeometry(0.012, PART[1], PART[2] + 0.012),
    new THREE.MeshBasicMaterial({ color: "#a8ecff", transparent: true })
  );
  edge.position.set(0, BELT_TOP + 0.02 + PART[1] / 2, STATION_Z);
  group.add(scanner, edge);

  const target = createTargetFrame();
  group.add(target.group);
  const crack = createCrack();
  group.add(crack.mesh);

  return {
    group,
    update(scan: number, revealed: number, time: number) {
      const active = scan > 0 && scan < 1;
      const x = -PART[0] / 2 - 0.1 + scan * (PART[0] + 0.2);
      scanner.visible = edge.visible = active;
      scanner.position.x = edge.position.x = x;
      ringLight.intensity = scan > 0 ? 5 : 2;
      crack.reveal(revealed, time);
      target.lock(clamp01((revealed - 0.55) / 0.45), time);
    },
  };
}

/** Machined valve housing with bosses, bores and a bolted flange. */
function addHousing(batch: StaticBatch, m: PlantMaterials, [x, y, z]: Vec3) {
  const [w, h, d] = PART;
  batch.rounded(m.machined, [w, h, d], [x, y + h / 2, z], 0.035);
  batch.rounded(m.machined, [w + 0.12, 0.07, d + 0.1], [x, y + 0.035, z], 0.015);
  batch.cylinder(m.machined, 0.24, 0.07, [x, y + h + 0.03, z], undefined, 40);
  batch.cylinder(m.bore, 0.155, 0.075, [x, y + h + 0.032, z], undefined, 40);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    batch.cylinder(m.bore, 0.017, 0.076, [x + Math.cos(a) * 0.2, y + h + 0.032, z + Math.sin(a) * 0.2], undefined, 10);
  }
  const front = z + d / 2;
  const turned: Vec3 = [Math.PI / 2, 0, 0];
  for (const [offset, height, radius] of [[-0.26, 0.27, 0.14], [0.36, 0.27, 0.085]] as const) {
    batch.cylinder(m.machined, radius + 0.045, 0.04, [x + offset, y + height, front + 0.015], turned, 40);
    batch.cylinder(m.bore, radius, 0.046, [x + offset, y + height, front + 0.016], turned, 40);
    batch.add(m.aluminium, new THREE.TorusGeometry(radius, 0.007, 6, 40), { at: [x + offset, y + height, front + 0.039] });
  }
  for (const cx of [-w / 2 + 0.06, w / 2 - 0.06]) {
    for (const cy of [0.12, h - 0.06]) batch.cylinder(m.bore, 0.018, 0.01, [x + cx, y + cy, front], turned, 12);
  }
}

/** Corner brackets that close in on the crack once the camera has found it. */
function createTargetFrame() {
  const [x, y, z] = DEFECT_POINT;
  const group = new THREE.Group();
  group.position.set(x - 0.03, y - 0.01, z + 0.05);
  const material = new THREE.MeshBasicMaterial({ color: "#ff5a26", toneMapped: false });
  const half = { w: 0.235, h: 0.15 };
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const across = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.009, 0.006), material);
      across.position.set(sx * (half.w - 0.04), sy * half.h, 0);
      const down = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.08, 0.006), material);
      down.position.set(sx * half.w, sy * (half.h - 0.04), 0);
      group.add(across, down);
    }
  }
  return {
    group,
    lock(amount: number, time: number) {
      group.visible = amount > 0;
      group.scale.setScalar(1 + (1 - amount) * 0.9 + Math.sin(time * 3) * 0.012 * amount);
    },
  };
}

function createCrack() {
  const [x, y, z] = DEFECT_POINT;
  const path = [
    [-0.215, 0.05], [-0.16, 0.075], [-0.12, 0.03], [-0.07, 0.055], [-0.03, -0.005],
    [0.0, 0.01], [0.035, -0.055], [0.075, -0.04], [0.1, -0.1], [0.13, -0.095],
  ].map(([dx, dy]) => new THREE.Vector3(x + dx, y + dy, z + 0.002));
  const curve = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 0; i < path.length - 1; i++) curve.add(new THREE.LineCurve3(path[i], path[i + 1]));

  const geometry = new THREE.TubeGeometry(curve, 72, 0.0075, 5);
  const material = new THREE.MeshBasicMaterial({ color: "#ff4326" });
  const mesh = new THREE.Mesh(geometry, material);
  const total = geometry.index?.count ?? 0;
  const base = new THREE.Color("#ff3a1c");

  return {
    mesh,
    reveal(amount: number, time: number) {
      mesh.visible = amount > 0;
      geometry.setDrawRange(0, Math.floor((total * amount) / 6) * 6);
      material.color.copy(base).multiplyScalar(1.5 + Math.sin(time * 4) * 0.4);
    },
  };
}
