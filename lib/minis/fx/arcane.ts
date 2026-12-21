import * as THREE from "three";

export const SPELL_RELEASE_MS = 28 * (1000 / 30);
export const SPELL_FLIGHT_MS = 570;

export function arcanePoint(
  from: THREE.Vector3,
  to: THREE.Vector3,
  t: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const k = THREE.MathUtils.clamp(t, 0, 1);
  out.lerpVectors(from, to, k);
  out.y += Math.sin(Math.PI * k) * Math.min(0.43, from.distanceTo(to) * 0.11);
  return out;
}

function luminous(color: number, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

function halo(color: number, opacity: number): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não foi possível desenhar o halo da magia.");
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,255,255,.95)");
  gradient.addColorStop(0.25, "rgba(255,255,255,.32)");
  gradient.addColorStop(0.55, "rgba(255,255,255,.12)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(canvas),
      color,
      opacity,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
}

function orb() {
  const group = new THREE.Group();
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.105, 1), luminous(0xe8fcff, 1));
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.158, 0), luminous(0x528dff, 0.72));
  const bloom = halo(0x35c8ff, 0.86);
  bloom.scale.setScalar(0.88);
  const rings = Array.from(
    { length: 2 },
    () => new THREE.Mesh(new THREE.TorusGeometry(0.182, 0.01, 7, 30), luminous(0x49d8ff, 0.86)),
  );
  rings[0].rotation.x = 1.13;
  rings[1].rotation.y = 1.21;
  group.add(bloom, shell, core, ...rings);
  const update = (p: number) => {
    core.rotation.set(p * 7, p * 4, 0);
    shell.rotation.set(-p * 4, 0, p * 6);
    rings[0].rotation.y = p * 7;
    rings[1].rotation.z = p * 5.5;
    bloom.scale.setScalar(0.82 + 0.075 * Math.cos(p * 19));
  };
  return { group, update };
}

export function arcaneCharge() {
  const live = orb();
  const sparkPts = Array.from({ length: 10 }, (_, i) => {
    const dot = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.021, 0),
      luminous(i % 3 === 0 ? 0xb8e7ff : 0x438bff, 1),
    );
    live.group.add(dot);
    return dot;
  });
  return {
    group: live.group,
    update(origin: THREE.Vector3, p: number) {
      const scale = 0.26 + 0.74 * (1 - Math.pow(1 - p, 2));
      live.group.position.copy(origin);
      live.group.scale.setScalar(scale);
      live.update(p);
      sparkPts.forEach((dot, i) => {
        const angle = i * 2.399963 + p * 7.3;
        const r = 0.23 + 0.24 * (1 - p);
        dot.position.set(Math.cos(angle) * r, Math.sin(angle * 2.7) * r * 0.77, Math.sin(angle) * r);
      });
    },
  };
}

export function arcaneFlight(from: THREE.Vector3, to: THREE.Vector3) {
  const group = new THREE.Group();
  const head = orb();
  const trail = Array.from({ length: 16 }, (_, i) => {
    const mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.092 - i * 0.0038, 0),
      luminous(i < 5 ? 0x50d7ff : 0x5266ff, 0.48 - i * 0.024),
    );
    group.add(mesh);
    return mesh;
  });
  group.add(head.group);
  return {
    group,
    update(p: number) {
      arcanePoint(from, to, p, head.group.position);
      head.update(p);
      trail.forEach((mesh, i) => {
        const k = p - (i + 1) * 0.024;
        mesh.visible = k >= 0;
        arcanePoint(from, to, k, mesh.position);
        mesh.position.y += Math.sin(i * 2.4 + p * 12) * Math.min(0.032, i * 0.003);
        mesh.rotation.y = p * 5 + i;
        mesh.rotation.x = i * 0.82;
      });
    },
  };
}

export function arcaneImpact(at: THREE.Vector3) {
  const group = new THREE.Group();
  group.position.copy(at);
  const core = halo(0xa4eaff, 0.84);
  core.scale.setScalar(0.65);
  const floor = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.021, 8, 36), luminous(0x65dbff, 0.95));
  floor.rotation.x = Math.PI / 2;
  const rays = Array.from({ length: 17 }, (_, i) => {
    return new THREE.Mesh(
      new THREE.IcosahedronGeometry(i % 3 === 0 ? 0.047 : 0.03, 0),
      luminous(i % 3 ? 0x518fff : 0xd0f9ff, 1),
    );
  });
  group.add(core, floor, ...rays);
  return {
    group,
    update(p: number) {
      const radius = 0.12 + (1 - Math.pow(1 - p, 2)) * 0.51;
      core.scale.setScalar(0.65 + 0.45 * p);
      core.material.opacity = 0.93 * (1 - p);
      floor.scale.setScalar(0.42 + 2.08 * p);
      floor.material.opacity = 0.94 * (1 - p);
      floor.position.y = -0.24;
      rays.forEach((mesh, i) => {
        const a = i * 2.399963;
        const dy = Math.sin(i * 1.91);
        mesh.position.set(Math.cos(a) * radius, dy * radius, Math.sin(a) * radius);
        mesh.material.opacity = (1 - p) * 0.92;
      });
    },
  };
}

export function disposeFx(root: THREE.Object3D): void {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = (child as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    const materials = Array.isArray(material) ? material : material ? [material] : [];
    for (const mat of materials) {
      const mapped = mat as THREE.MeshBasicMaterial & { map?: THREE.Texture | null };
      mapped.map?.dispose();
      mat.dispose();
    }
  });
}
