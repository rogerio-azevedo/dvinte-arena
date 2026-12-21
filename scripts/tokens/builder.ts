import * as THREE from "three";

export function mat(
  color: number,
  options: { metal?: number; rough?: number; emissive?: number; emit?: number } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: options.metal ?? 0.08,
    roughness: options.rough ?? 0.72,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emit ?? 1,
  });
}

export function add(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: [number, number, number] = [0, 0, 0],
  rotation: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
  name?: string,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

export function group(parent: THREE.Object3D, name: string, position: [number, number, number] = [0, 0, 0]): THREE.Group {
  const node = new THREE.Group();
  node.name = name;
  node.position.set(...position);
  parent.add(node);
  return node;
}

export const geo = {
  box: (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z),
  sphere: (r: number, seg = 12) => new THREE.SphereGeometry(r, seg, Math.max(8, seg - 2)),
  cyl: (rt: number, rb: number, h: number, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg),
  cone: (r: number, h: number, seg = 10) => new THREE.ConeGeometry(r, h, seg),
  torus: (r: number, t: number) => new THREE.TorusGeometry(r, t, 8, 16),
  capsule: (r: number, h: number) => new THREE.CapsuleGeometry(r, h, 4, 8),
  octa: (r: number) => new THREE.OctahedronGeometry(r, 0),
};
