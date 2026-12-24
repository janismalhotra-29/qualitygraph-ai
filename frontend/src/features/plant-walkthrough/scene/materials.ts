import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import {
  claddingTexture,
  concreteTexture,
  falloffTexture,
  hazardTexture,
  screenTexture,
  skyTexture,
  vestTexture,
} from "./textures";

type StandardOptions = THREE.MeshStandardMaterialParameters;

/**
 * Every material in the plant. Indoor surfaces reflect a lit studio and outdoor
 * surfaces reflect the evening sky, which is what makes the open doorway glow.
 */
export function createMaterials(renderer: THREE.WebGLRenderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const hallTarget = pmrem.fromScene(new RoomEnvironment(), 0.03);
  const sky = skyTexture();
  sky.mapping = THREE.EquirectangularReflectionMapping;
  const duskTarget = pmrem.fromEquirectangular(sky);
  pmrem.dispose();

  const indoor = (color: string, roughness: number, metalness = 0, extra: StandardOptions = {}) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      envMap: hallTarget.texture,
      envMapIntensity: 0.52,
      ...extra,
    });
  const outdoor = (color: string, roughness: number, metalness = 0, extra: StandardOptions = {}) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      envMap: duskTarget.texture,
      envMapIntensity: 1.7,
      ...extra,
    });
  const emissive = (color: string, strength = 1) => {
    const material = new THREE.MeshBasicMaterial({ color });
    material.color.multiplyScalar(strength);
    return material;
  };
  const overlay = (color: string, opacity: number, blending: THREE.Blending) =>
    new THREE.MeshBasicMaterial({
      color,
      opacity,
      map: falloff,
      transparent: true,
      depthWrite: false,
      blending,
    });

  const falloff = falloffTexture();
  const cladding = claddingTexture();

  const materials = {
    // Outside
    sky: new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false }),
    yard: outdoor("#ffffff", 0.5, 0, { map: concreteTexture("#59626a", "#343b41") }),
    verge: outdoor("#3c4a3f", 1),
    cladding: outdoor("#dfe6ec", 0.5, 0.35, { map: cladding, bumpMap: cladding, bumpScale: 3 }),
    portal: outdoor("#46535f", 0.5, 0.25),
    doorLeaf: outdoor("#97a3ad", 0.42, 0.6),
    bollard: outdoor("#e2560c", 0.45),
    bollardCap: outdoor("#d3dadf", 0.25, 0.9),
    litPane: emissive("#ffcb8a", 0.82),
    skyline: new THREE.MeshBasicMaterial({ color: "#14222f" }),
    beacon: emissive("#ff3b24", 2),
    warmLamp: emissive("#ffc37a", 2.2),

    // Hall
    floor: indoor("#ffffff", 0.36, 0.05, { map: concreteTexture("#69747c", "#4b545b"), envMapIntensity: 0.62 }),
    paintYellow: indoor("#f2b400", 0.5),
    wall: indoor("#7f8d97", 0.75, 0.1, { map: cladding }),
    steel: indoor("#3b4953", 0.55, 0.5),
    roof: indoor("#39444d", 0.9, 0.1, { side: THREE.DoubleSide }),
    lamp: emissive("#f3f8ff", 1.9),
    crane: indoor("#efab00", 0.42, 0.1),
    hazard: indoor("#ffffff", 0.5, 0, { map: hazardTexture() }),

    // Machines
    enclosure: indoor("#dde2e4", 0.36, 0.08),
    enclosureDark: indoor("#2a343c", 0.42, 0.25),
    glass: indoor("#0c1920", 0.07, 0.3, { emissive: "#2f8f9e", emissiveIntensity: 0.12 }),
    screen: new THREE.MeshBasicMaterial({ map: screenTexture() }),
    robot: indoor("#ee5a0a", 0.33, 0.05),
    aluminium: indoor("#c9d1d6", 0.3, 0.85),
    roller: indoor("#aeb8be", 0.24, 0.95),
    machined: indoor("#e4e9ec", 0.22, 0.95),
    bore: indoor("#11181d", 0.5, 0.6),
    billet: indoor("#b9c4cc", 0.32, 0.9),
    timber: indoor("#9c7446", 0.9),
    rubber: indoor("#14191d", 0.7),
    scanLamp: emissive("#5fd8ff", 1.6),
    lampGreen: emissive("#2fe08a", 1.4),
    lampAmber: emissive("#ffb020", 1.5),

    // Engineer
    vest: indoor("#ffffff", 0.7, 0, { map: vestTexture() }),
    jacket: indoor("#22303d", 0.85),
    trousers: indoor("#2b333b", 0.9),
    reflective: indoor("#eef3f5", 0.35, 0.2),
    helmet: indoor("#f7f7f3", 0.28),
    skin: indoor("#8a5a3f", 0.65),
    glove: indoor("#3c444b", 0.8),

    // Light and shadow painted onto surfaces
    contactShadow: overlay("#05090c", 0.6, THREE.NormalBlending),
    lightPool: overlay("#dfeaf4", 0.15, THREE.AdditiveBlending),
    lampGlow: overlay("#dcebff", 0.6, THREE.AdditiveBlending),
    steam: overlay("#c9b3a6", 0.3, THREE.NormalBlending),
    doorSpill: overlay("#e6f0ff", 0, THREE.AdditiveBlending),
    alertPool: overlay("#ff3a1c", 0.5, THREE.AdditiveBlending),
    warmGlow: overlay("#ff9c45", 0.55, THREE.AdditiveBlending),
  };

  return {
    materials,
    falloff,
    dispose() {
      hallTarget.dispose();
      duskTarget.dispose();
      for (const material of Object.values(materials)) {
        if ("map" in material) material.map?.dispose();
        material.dispose();
      }
    },
  };
}

export type PlantMaterials = ReturnType<typeof createMaterials>["materials"];
