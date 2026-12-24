import * as THREE from "three";
import { clamp01, type Vec3 } from "../timeline";
import { DEFECT_POINT } from "./inspection";
import { MATERIAL_RACK, SUSPECT_MACHINE } from "./machinery";

export type TraceAnchor = "defect" | "machine" | "lot" | "supplier";

export const TRACE_ANCHORS: Record<TraceAnchor, Vec3> = {
  defect: DEFECT_POINT,
  machine: [SUSPECT_MACHINE[0] - 0.4, 2.7, SUSPECT_MACHINE[2]],
  lot: [MATERIAL_RACK[0] - 0.9, 3.4, MATERIAL_RACK[2]],
  supplier: [0, 3.2, -0.4],
};

/** Order in which the trace reaches each stop, as [start, end] of trace progress. */
const LEGS: ReadonlyArray<{ to: Exclude<TraceAnchor, "defect">; via: Vec3[]; span: [number, number] }> = [
  { to: "machine", via: [[0.5, 0.1, -31.5], [2.0, 0.08, -26], [2.6, 0.08, -21.5], [5.4, 0.6, -20]], span: [0, 0.45] },
  { to: "lot", via: [[-0.4, 0.1, -31.5], [-1.2, 0.08, -25], [-1.5, 0.08, -13], [-4.8, 0.4, -8.4]], span: [0.2, 0.75] },
  { to: "supplier", via: [[0, 0.1, -31.5], [0.1, 0.08, -22], [0, 0.08, -9], [0, 0.2, -1.6]], span: [0.4, 1] },
];

/** Smooth path that never sinks into the floor, however sharp the bend above it. */
class FloorRunCurve extends THREE.CatmullRomCurve3 {
  override getPoint(t: number, target = new THREE.Vector3()) {
    super.getPoint(t, target);
    target.y = Math.max(target.y, 0.09);
    return target;
  }
}

/** Glowing lines that run from the defect back to where the part came from. */
export function createTrace() {
  const group = new THREE.Group();
  const lines = LEGS.map(({ to, via, span }) => {
    const curve = new FloorRunCurve(
      [DEFECT_POINT, ...via, TRACE_ANCHORS[to]].map((v) => new THREE.Vector3(...v)),
      false,
      "centripetal"
    );
    const geometry = new THREE.TubeGeometry(curve, 220, 0.05, 6);
    const line = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ color: "#ff5a26", fog: false, toneMapped: false })
    );
    const pulse = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 14, 10),
      new THREE.MeshBasicMaterial({ color: "#ffd9c4", fog: false, toneMapped: false })
    );
    group.add(line, pulse);
    return { curve, geometry, line, pulse, span, total: geometry.index?.count ?? 0 };
  });

  return {
    group,
    update(progress: number, time: number) {
      group.visible = progress > 0;
      if (!group.visible) return;
      lines.forEach(({ curve, geometry, pulse, span, total }, i) => {
        const reach = clamp01((progress - span[0]) / (span[1] - span[0]));
        geometry.setDrawRange(0, Math.floor((total * reach) / 6) * 6);
        pulse.visible = reach > 0;
        // The pulse leads the line while it grows, then keeps patrolling it.
        curve.getPointAt(reach < 1 ? reach : (time * 0.16 + i * 0.3) % 1, pulse.position);
      });
    },
  };
}
