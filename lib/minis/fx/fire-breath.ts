import * as THREE from "three";

export const FIRE_BREATH_RELEASE_MS = 650;
export const FIRE_BREATH_DURATION_MS = 780;

function flameMat(color: number, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

function emberHalo(color: number, opacity: number): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não foi possível desenhar o brilho de fogo.");
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,250,210,1)");
  gradient.addColorStop(0.28, "rgba(255,150,40,0.68)");
  gradient.addColorStop(0.6, "rgba(220,45,15,0.22)");
  gradient.addColorStop(1, "rgba(180,20,0,0)");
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

/** Brilho incandescente acumulado na garganta do dragão antes do sopro. */
export function fireBreathCharge(scaleFactor = 1) {
  const group = new THREE.Group();
  const glow = emberHalo(0xffb347, 0.92);
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.08 * scaleFactor, 1),
    flameMat(0xfff1a8, 0.95),
  );
  const sparks = Array.from({ length: 8 }, (_, i) => {
    const dot = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.022 * scaleFactor, 0),
      flameMat(i % 2 === 0 ? 0xffd166 : 0xff5422, 0.95),
    );
    group.add(dot);
    return dot;
  });
  group.add(glow, core);

  return {
    group,
    update(origin: THREE.Vector3, p: number) {
      const k = THREE.MathUtils.clamp(p, 0, 1);
      group.position.copy(origin);
      const pulse = (0.3 + 0.85 * k) * scaleFactor;
      core.scale.setScalar(0.5 + k * 0.9);
      core.rotation.set(k * 6, k * 8, 0);
      glow.scale.setScalar(0.55 * pulse);
      glow.material.opacity = 0.4 + 0.55 * k;
      sparks.forEach((dot, i) => {
        const angle = i * 2.399963 + k * 9;
        const r = (0.28 - 0.2 * k) * scaleFactor;
        dot.position.set(
          Math.cos(angle) * r,
          Math.sin(angle * 2.1) * r * 0.65,
          Math.sin(angle) * r,
        );
      });
    },
  };
}

/** Jato cônico de fogo projetado a partir de `Spell_Origin` na direção de `to`. */
export function fireBreathJet(from: THREE.Vector3, to: THREE.Vector3, scaleFactor = 1) {
  const group = new THREE.Group();
  const dir = to.clone().sub(from);
  const length = Math.max(0.6, dir.length());
  dir.normalize();

  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(dir, up);
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  side.normalize();
  const orthoUp = new THREE.Vector3().crossVectors(side, dir).normalize();

  const palette = [0xfff3b0, 0xffb703, 0xfb5607, 0xe63946];
  const puffs = Array.from({ length: 24 }, (_, i) => {
    const color = palette[Math.min(palette.length - 1, Math.floor((i / 24) * palette.length))];
    const mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry((0.065 + (i / 24) * 0.14) * scaleFactor, 0),
      flameMat(color, 0.88),
    );
    group.add(mesh);
    return {
      mesh,
      phase: i / 24,
      angle: i * 2.399963,
      spread: 0.35 + (i % 5) * 0.15,
    };
  });

  const muzzle = emberHalo(0xffcc55, 0.95);
  group.add(muzzle);

  const pos = new THREE.Vector3();
  return {
    group,
    update(p: number, liveOrigin?: THREE.Vector3) {
      const k = THREE.MathUtils.clamp(p, 0, 1);
      const origin = liveOrigin ?? from;
      const envelope = k < 0.15 ? k / 0.15 : k > 0.78 ? (1 - k) / 0.22 : 1;
      muzzle.position.copy(origin);
      muzzle.scale.setScalar(0.5 * scaleFactor * (0.7 + 0.5 * envelope));
      muzzle.material.opacity = 0.9 * envelope;

      for (const puff of puffs) {
        const travel = (k * 1.45 - puff.phase * 0.55) / 0.9;
        if (travel <= 0 || travel >= 1) {
          puff.mesh.visible = false;
          continue;
        }
        puff.mesh.visible = true;
        const dist = travel * length;
        const coneR = (0.04 + travel * 0.32 * puff.spread) * scaleFactor;
        const theta = puff.angle + k * 7;
        pos
          .copy(origin)
          .addScaledVector(dir, dist)
          .addScaledVector(side, Math.cos(theta) * coneR)
          .addScaledVector(orthoUp, Math.sin(theta) * coneR + travel * 0.12 * scaleFactor);
        puff.mesh.position.copy(pos);
        const s = (0.5 + travel * 1.25) * (0.65 + 0.35 * envelope);
        puff.mesh.scale.setScalar(s);
        puff.mesh.rotation.set(theta, travel * 5, k * 6);
        (puff.mesh.material as THREE.MeshBasicMaterial).opacity =
          Math.sin(travel * Math.PI) * 0.85 * envelope;
      }
    },
  };
}

/** Explosão de brasas e anel ígneo no ponto de impacto. */
export function fireBreathImpact(at: THREE.Vector3, scaleFactor = 1) {
  const group = new THREE.Group();
  group.position.copy(at);
  const flash = emberHalo(0xff9f1c, 0.9);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.28 * scaleFactor, 0.028 * scaleFactor, 8, 32),
    flameMat(0xff5a1f, 0.92),
  );
  ring.rotation.x = Math.PI / 2;
  const embers = Array.from({ length: 14 }, (_, i) => {
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry((i % 3 === 0 ? 0.05 : 0.032) * scaleFactor, 0),
      flameMat(i % 2 === 0 ? 0xffd166 : 0xff4d1a, 0.95),
    );
    group.add(mesh);
    return mesh;
  });
  group.add(flash, ring);

  return {
    group,
    update(p: number) {
      const k = THREE.MathUtils.clamp(p, 0, 1);
      const radius = (0.12 + (1 - Math.pow(1 - k, 2)) * 0.56) * scaleFactor;
      flash.scale.setScalar((0.7 + 0.7 * k) * scaleFactor);
      flash.material.opacity = 0.92 * (1 - k);
      ring.scale.setScalar(0.45 + 1.9 * k);
      ring.material.opacity = 0.92 * (1 - k);
      ring.position.y = -0.22;
      embers.forEach((mesh, i) => {
        const a = i * 2.399963;
        const rise = (0.25 + (i % 4) * 0.22) * k * scaleFactor;
        mesh.position.set(Math.cos(a) * radius, rise, Math.sin(a) * radius);
        mesh.rotation.set(k * 6, a, k * 4);
        (mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.95;
      });
    },
  };
}
