import * as THREE from "three";
import { StaticBatch } from "./batch";
import type { PlantMaterials } from "./materials";
import { signTexture } from "./textures";

export const DOOR = { width: 6, height: 5 } as const;
const FACADE_HEIGHT = 6.4;
const PORTAL = { width: 13, height: 9.2 } as const;
const WINGS = [
  { side: -1, width: 5.2 },
  { side: 1, width: 22 },
] as const;
/** Chimneys on the horizon: x, z, height. */
const STACKS = [
  [-41, -62, 17],
  [-47, -66, 21],
  [-74, -80, 15],
] as const;

export function createExterior(m: PlantMaterials) {
  const group = new THREE.Group();
  const batch = new StaticBatch();

  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), m.sky);
  sky.rotation.y = Math.PI / 2;
  group.add(sky);

  const yard = new THREE.PlaneGeometry(16, 60);
  scaleUv(yard, 4, 15);
  batch.add(m.yard, yard, { at: [0, 0, 30], rotate: [-Math.PI / 2, 0, 0] });
  batch.box(m.verge, [260, 0.1, 260], [0, -0.12, -40]);
  for (const side of [-1, 1]) {
    batch.box(m.verge, [40, 0.1, 60], [side * 28, 0.02, 30]);
    batch.box(m.portal, [0.25, 0.16, 60], [side * 8.05, 0.08, 30]);
  }

  // Cladding either side of the portal. The left wing is short on purpose:
  // it leaves open sky behind the headline.
  for (const { side, width } of WINGS) {
    const panel = new THREE.BoxGeometry(width, FACADE_HEIGHT, 0.3);
    scaleUv(panel, width, 1);
    const x = side * (PORTAL.width / 2 + width / 2);
    batch.add(m.cladding, panel, { at: [x, FACADE_HEIGHT / 2 + 1.2, 0.15] });
    batch.box(m.portal, [width, 1.2, 0.5], [x, 0.6, 0.25]);
    batch.box(m.portal, [width, 0.35, 0.6], [x, FACADE_HEIGHT + 1.3, 0.2]);
  }
  // Lit clerestory windows show that the night shift is running.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      batch.box(m.litPane, [0.95, 0.85, 0.06], [side * (7.3 + i * 1.12), 8.95, 0.02]);
    }
  }
  addSkyline(batch, m);

  // Upper storey of the hall, set back behind the entrance.
  const storey = new THREE.BoxGeometry(23.4, 4.4, 0.2);
  scaleUv(storey, 23.4, 1);
  batch.add(m.cladding, storey, { at: [0, 7.9, -0.1] });
  batch.box(m.portal, [24, 0.3, 0.8], [0, 10.1, 0]);

  // Dark portal framing the door opening.
  const pier = (PORTAL.width - DOOR.width) / 2;
  for (const side of [-1, 1]) {
    batch.box(m.portal, [pier, PORTAL.height, 0.9], [side * (DOOR.width / 2 + pier / 2), PORTAL.height / 2, 0.45]);
    batch.box(m.hazard, [0.16, 2.2, 0.06], [side * (DOOR.width / 2 + 0.12), 1.1, 0.93]);
  }
  const lintel = PORTAL.height - DOOR.height;
  batch.box(m.portal, [DOOR.width, lintel, 0.9], [0, DOOR.height + lintel / 2, 0.45]);

  // Canopy with downlights.
  batch.box(m.doorLeaf, [9.4, 0.28, 3], [0, 5.9, 2.2]);
  batch.box(m.portal, [9.0, 0.06, 2.8], [0, 5.74, 2.2]);
  for (const x of [-3.2, 0, 3.2]) {
    batch.cylinder(m.warmLamp, 0.17, 0.04, [x, 5.7, 2.4]);
    batch.add(m.warmGlow, new THREE.PlaneGeometry(3, 3.4), { at: [x, 4.9, 0.96] });
    batch.add(m.warmGlow, new THREE.PlaneGeometry(4.6, 4.6), { at: [x, 0.02, 2.8], rotate: [-Math.PI / 2, 0, 0] });
  }

  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const z = 3.2 + i * 2.6;
      batch.cylinder(m.bollard, 0.11, 0.92, [side * 4.6, 0.46, z]);
      batch.cylinder(m.bollardCap, 0.112, 0.16, [side * 4.6, 0.86, z]);
      batch.cylinder(m.bollard, 0.115, 0.05, [side * 4.6, 0.965, z]);
      batch.add(m.contactShadow, new THREE.PlaneGeometry(0.8, 0.8), {
        at: [side * 4.6, 0.012, z],
        rotate: [-Math.PI / 2, 0, 0],
      });
    }
  }
  group.add(batch.build());

  const signMaterial = new THREE.MeshBasicMaterial({ transparent: true, visible: false });
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.2), signMaterial);
  signMesh.position.set(0, 7.5, 0.92);
  group.add(signMesh);

  // Warm light the engineer walks through on the way in.
  const canopyLight = new THREE.SpotLight("#ffb469", 120, 18, 0.95, 0.8, 1.6);
  canopyLight.position.set(0, 5.6, 2.6);
  canopyLight.target.position.set(0, 0, 4);
  group.add(canopyLight, canopyLight.target);

  const leaves = [-1, 1].map((side) => {
    const leaf = new StaticBatch();
    const width = DOOR.width / 2;
    leaf.box(m.doorLeaf, [width, 0.42, 0.14], [0, 0.21, 0]);
    leaf.box(m.litPane, [width, DOOR.height - 0.3, 0.06], [0, DOOR.height / 2 + 0.2, 0]);
    for (let rail = 0; rail < 4; rail++) {
      leaf.box(m.portal, [width, 0.07, 0.18], [0, 0.4 + rail * 1.4, 0]);
    }
    for (const x of [-0.72, 0, 0.72]) leaf.box(m.portal, [0.05, DOOR.height, 0.17], [x, DOOR.height / 2, 0]);
    leaf.box(m.hazard, [0.14, DOOR.height, 0.19], [(-side * (width - 0.14)) / 2, DOOR.height / 2, 0]);
    const mesh = leaf.build();
    mesh.position.z = -0.12;
    group.add(mesh);
    return { mesh, side };
  });

  // Hall light falls across the yard as the doors part.
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(1, 13), m.doorSpill);
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(0, 0.03, 3.4);
  group.add(spill);

  const steam = createSteam(m);
  group.add(steam.group);

  return {
    group,
    /** Only the yard is worth animating from outside. */
    update: steam.update,
    setSign(text: string) {
      signMaterial.map?.dispose();
      signMaterial.map = signTexture(text);
      signMaterial.visible = true;
      signMaterial.needsUpdate = true;
    },
    /** @param opening 0 = closed, 1 = fully open */
    openDoors(opening: number) {
      m.doorSpill.opacity = opening * 0.6;
      spill.scale.x = 0.5 + opening * 9;
      const shut = DOOR.width / 4;
      for (const { mesh, side } of leaves) mesh.position.x = side * (shut + opening * (DOOR.width / 2 - 0.12));
    },
  };
}

/** Dark works on the horizon with chimneys, tanks and a few lit windows. */
function addSkyline(batch: StaticBatch, m: PlantMaterials) {
  const sheds = [
    [-30, -58, 14, 5], [-50, -70, 20, 7], [-70, -84, 16, 9], [-92, -78, 22, 6], [-58, -52, 9, 4],
  ] as const;
  for (const [x, z, width, height] of sheds) {
    batch.box(m.skyline, [width, height, 10], [x, height / 2, z]);
    batch.box(m.skyline, [width * 0.3, 1.6, 4], [x + width * 0.2, height + 0.8, z]);
    for (let i = 0; i < Math.floor(width / 3); i++) {
      if (i % 3 !== 1) batch.box(m.litPane, [0.9, 0.5, 0.1], [x - width / 2 + 1.6 + i * 3, height * 0.55, z + 5.05]);
    }
  }
  for (const [x, z, height] of STACKS) {
    batch.cylinder(m.skyline, 1, height, [x, height / 2, z], undefined, 14);
    batch.cylinder(m.beacon, 0.28, 0.4, [x, height + 0.2, z], undefined, 8);
  }
  for (const x of [-33, -37]) batch.cylinder(m.skyline, 1.8, 9, [x, 4.5, -50], undefined, 18);
  // Yard lamps.
  for (const [x, z] of [[-22, -15], [-31, -30]] as const) {
    batch.cylinder(m.skyline, 0.07, 5.4, [x, 2.7, z], undefined, 8);
    batch.box(m.warmLamp, [0.7, 0.08, 0.24], [x + 0.3, 5.4, z]);
    batch.add(m.warmGlow, new THREE.PlaneGeometry(2.6, 2.6), { at: [x + 0.3, 5.3, z + 0.15] });
    batch.add(m.warmGlow, new THREE.PlaneGeometry(7, 7), { at: [x + 0.4, 0.09, z], rotate: [-Math.PI / 2, 0, 0] });
  }
}

function createSteam(m: PlantMaterials) {
  const group = new THREE.Group();
  const PUFFS = 5;
  const puffs = STACKS.flatMap(([x, z, height], stack) =>
    Array.from({ length: PUFFS }, (_, i) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m.steam.clone());
      group.add(mesh);
      return { mesh, x, z, height, offset: i / PUFFS + stack * 0.13 };
    })
  );
  return {
    group,
    update(time: number) {
      for (const { mesh, x, z, height, offset } of puffs) {
        const age = (time * 0.045 + offset) % 1;
        mesh.position.set(x + age * 9, height + 0.8 + age * 9, z);
        mesh.scale.setScalar(2 + age * 9);
        mesh.material.opacity = 0.34 * Math.sin(Math.min(1, age * 5) * (Math.PI / 2)) * (1 - age);
      }
    },
  };
}

export function scaleUv(geometry: THREE.BufferGeometry, u: number, v: number) {
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
}
