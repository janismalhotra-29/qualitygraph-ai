import * as THREE from "three";
import { StaticBatch } from "./batch";
import type { PlantMaterials } from "./materials";
import { signTexture } from "./textures";

export const DOOR = { width: 6, height: 5 } as const;
const FACADE = { width: 54, height: 6.4 } as const;
const PORTAL = { width: 13, height: 9.2 } as const;

export function createExterior(m: PlantMaterials) {
  const group = new THREE.Group();
  const batch = new StaticBatch();

  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), m.sky);
  sky.rotation.y = Math.PI / 2;
  group.add(sky);

  const yard = new THREE.PlaneGeometry(16, 60);
  scaleUv(yard, 4, 15);
  batch.add(m.yard, yard, { at: [0, 0, 30], rotate: [-Math.PI / 2, 0, 0] });
  for (const side of [-1, 1]) {
    batch.box(m.verge, [40, 0.1, 60], [side * 28, 0.02, 30]);
    batch.box(m.portal, [0.25, 0.16, 60], [side * 8.05, 0.08, 30]);
  }

  // Cladding either side of the entrance portal, and above it.
  const wing = (FACADE.width - PORTAL.width) / 2;
  for (const side of [-1, 1]) {
    const panel = new THREE.BoxGeometry(wing, FACADE.height, 0.3);
    scaleUv(panel, wing, 1);
    const x = side * (PORTAL.width / 2 + wing / 2);
    batch.add(m.cladding, panel, { at: [x, FACADE.height / 2 + 1.2, 0.15] });
    batch.box(m.portal, [wing, 1.2, 0.5], [x, 0.6, 0.25]);
    batch.box(m.portal, [wing, 0.35, 0.6], [x, FACADE.height + 1.3, 0.2]);
    for (const offset of [-5, 1.5]) {
      batch.box(m.portal, [3.4, 1.5, 0.12], [x + offset * side, 5.6, 0.36]);
      for (let slat = 0; slat < 7; slat++) {
        batch.box(m.doorLeaf, [3.2, 0.05, 0.16], [x + offset * side, 5 + slat * 0.2, 0.42], [0.5, 0, 0]);
      }
    }
  }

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
    leaf.box(m.doorLeaf, [width, DOOR.height + 0.1, 0.12], [0, DOOR.height / 2, 0]);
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

  return {
    group,
    setSign(text: string) {
      signMaterial.map?.dispose();
      signMaterial.map = signTexture(text);
      signMaterial.visible = true;
      signMaterial.needsUpdate = true;
    },
    /** @param opening 0 = closed, 1 = fully open */
    openDoors(opening: number) {
      const shut = DOOR.width / 4;
      for (const { mesh, side } of leaves) mesh.position.x = side * (shut + opening * (DOOR.width / 2 - 0.12));
    },
  };
}

export function scaleUv(geometry: THREE.BufferGeometry, u: number, v: number) {
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
}
