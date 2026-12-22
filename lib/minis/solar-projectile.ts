import * as T from "three";
export const SOLAR_DRAW_MS = (40 * 1000) / 30;
export const SOLAR_CAST_MS = (9 * 1000) / 30;
export const arrowMs = (from: T.Vector3, to: T.Vector3) =>
  Math.min(600, 180 + from.distanceTo(to) * 40);
export function arrowPoint(
  from: T.Vector3,
  to: T.Vector3,
  k: number,
  out = new T.Vector3(),
) {
  out.lerpVectors(from, to, k);
  out.y += Math.sin(k * Math.PI) * 0.45;
  return out;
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
