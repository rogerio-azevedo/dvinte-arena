import * as T from "three";
export const SOLAR_DRAW_MS = (40 * 1000) / 30;
export const SOLAR_CAST_MS = (9 * 1000) / 30;
export const arrowMs = (from: T.Vector3, to: T.Vector3) =>
  Math.min(600, 180 + from.distanceTo(to) * 40);
// Limit the initial slope on short shots, even at adjacent squares.
function arcHeight(from: T.Vector3, to: T.Vector3) {
  return Math.min(0.45, Math.hypot(to.x - from.x, to.z - from.z) * 0.055);
}

export function arrowPoint(
  from: T.Vector3,
  to: T.Vector3,
  k: number,
  out = new T.Vector3(),
) {
  out.lerpVectors(from, to, k);
  out.y += 4 * k * (1 - k) * arcHeight(from, to);
  return out;
}

// Both arrows point along local +Z. Start at the nock and land on the tip.
// The analytic tangent remains defined on the final frame, unlike lookAt(to).
const forward = new T.Vector3(0, 0, 1);
export function poseArrow(
  arrow: T.Object3D,
  from: T.Vector3,
  to: T.Vector3,
  t: number,
  length: number,
) {
  const tangent = new T.Vector3().subVectors(to, from);
  tangent.y += 4 * (1 - 2 * t) * arcHeight(from, to);
  arrow.quaternion.setFromUnitVectors(forward, tangent.normalize());
  arrowPoint(from, to, t, arrow.position);
  arrow.translateZ(-length * t);
}

export function socket(model: T.Object3D, key: string, fallback: T.Vector3) {
  for (const name of [key, "handslotr", "handr"]) {
    const node = model.getObjectByName(name);
    if (!node) continue;
    let hidden = false;
    node.traverseAncestors((n) => {
      if (!n.visible) hidden = true;
    });
    if (!hidden && node.visible)
      return { from: node.getWorldPosition(new T.Vector3()), name };
  }
  return { from: fallback.clone(), name: "base" };
}
