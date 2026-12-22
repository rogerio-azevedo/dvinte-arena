import * as T from "three";

/** Only the fill is translucent. Keep the existing pick surface and team markings. */
export function softenBase(
  disc: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>,
  trim?: number,
  fillOpacity = 0.3,
) {
  disc.material.transparent = true;
  disc.material.opacity = fillOpacity;
  disc.material.depthWrite = false;
  disc.castShadow = false;
  disc.renderOrder = 1;
  if (trim === undefined) return;
  const radius = (disc.geometry as T.CylinderGeometry).parameters.radiusTop;
  const rim = new T.Mesh(
    new T.TorusGeometry(radius, Math.max(0.012, radius * 0.021), 8, 48),
    new T.MeshBasicMaterial({ color: trim }),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = (disc.geometry as T.CylinderGeometry).parameters.height / 2;
  rim.raycast = () => {};
  disc.add(rim);
}
