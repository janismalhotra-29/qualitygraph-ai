import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Vec3 } from "../timeline";

interface Placement {
  at?: Vec3;
  rotate?: Vec3;
}

/**
 * Collects static geometry and merges it into one mesh per material, so a hall
 * with thousands of parts costs about as many draw calls as it has materials.
 */
export class StaticBatch {
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private readonly frame = new THREE.Matrix4();

  /** Runs `build` with every placement expressed relative to the given origin. */
  within({ at = [0, 0, 0], rotate = [0, 0, 0] }: Placement, build: () => void) {
    const outer = this.frame.clone();
    this.frame.multiply(matrixOf({ at, rotate }));
    build();
    this.frame.copy(outer);
  }

  add(material: THREE.Material, geometry: THREE.BufferGeometry, placement: Placement = {}) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    geometry.dispose();
    flat.applyMatrix4(matrixOf(placement).premultiply(this.frame));
    for (const name of Object.keys(flat.attributes)) {
      if (name !== "position" && name !== "normal" && name !== "uv") flat.deleteAttribute(name);
    }
    const list = this.parts.get(material);
    if (list) list.push(flat);
    else this.parts.set(material, [flat]);
  }

  box(material: THREE.Material, size: Vec3, at: Vec3, rotate?: Vec3) {
    this.add(material, new THREE.BoxGeometry(...size), { at, rotate });
  }

  rounded(material: THREE.Material, size: Vec3, at: Vec3, radius = 0.06) {
    this.add(material, new RoundedBoxGeometry(...size, 2, radius), { at });
  }

  cylinder(material: THREE.Material, radius: number, length: number, at: Vec3, rotate?: Vec3, segments = 16) {
    this.add(material, new THREE.CylinderGeometry(radius, radius, length, segments), { at, rotate });
  }

  /** Adds every mesh below `root` as it stands now, joints and all. */
  bake(root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const mesh = object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      this.add(mesh.material, mesh.geometry.applyMatrix4(mesh.matrixWorld));
    });
  }

  build({ castShadow = false, receiveShadow = true } = {}): THREE.Group {
    const group = new THREE.Group();
    for (const [material, geometries] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
      geometries.forEach((g) => g.dispose());
      const opaque = !material.transparent;
      mesh.castShadow = castShadow && opaque;
      mesh.receiveShadow = receiveShadow && opaque;
      group.add(mesh);
    }
    this.parts.clear();
    return group;
  }
}

function matrixOf({ at = [0, 0, 0], rotate = [0, 0, 0] }: Placement) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...at),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotate)),
    new THREE.Vector3(1, 1, 1)
  );
}
