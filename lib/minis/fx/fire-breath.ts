import * as THREE from "three";

export const BREATH_RELEASE_MS = 650;
export const BREATH_DURATION_MS = 780;

function profile(
  label: string,
  shape: "cone" | "line" | "cloud" | "bolt",
  core: number,
  glow: number,
  edge: number,
  fade: number,
) {
  return { label, shape, core, glow, edge, fade };
}

export const BREATHS = {
  fire: profile("Fogo em cone", "cone", 0xfff3b0, 0xffb703, 0xfb5607, 0xe63946),
  fireLine: profile("Fogo em linha", "line", 0xfff3b0, 0xffb703, 0xfb5607, 0xe63946),
  lightning: profile("Eletricidade em linha", "bolt", 0xf4ffff, 0x68dfff, 0x487aff, 0x6952ff),
  acid: profile("Ácido em linha", "line", 0xfaff9c, 0xc7f51a, 0x8fd800, 0x4caf13),
  corrosive: profile("Gás corrosivo", "cloud", 0xd4ffb4, 0x78f059, 0x2ee877, 0x0faa68),
  cold: profile("Frio em cone", "cone", 0xffffff, 0xbefaff, 0x65ddff, 0x418dff),
  sleep: profile("Sono", "cloud", 0xffdcfa, 0xd38fff, 0x9657eb, 0x774fcb),
  repulsion: profile("Repulsão", "cloud", 0xfffdcf, 0xffd66c, 0xff9339, 0xd25d12),
  slow: profile("Lentidão", "cloud", 0xcaffef, 0x71e4ca, 0x2cacab, 0x137e8c),
  weakening: profile("Enfraquecimento", "cloud", 0xffeedb, 0xff9080, 0xfa5f83, 0xcd2654),
  paralysis: profile("Paralisia", "cloud", 0xe8edff, 0xb6b6ff, 0x7689ff, 0x584dc8),
};
export type BreathVisual = keyof typeof BREATHS;

function particleMat(color: number, opacity: number): THREE.MeshBasicMaterial {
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
  if (!ctx) throw new Error("Não foi possível desenhar o brilho do sopro.");
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.28, "rgba(255,255,255,0.68)");
  gradient.addColorStop(0.6, "rgba(255,255,255,0.22)");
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

/** Carga na boca do dragão. */
export function dragonBreathCharge(visual: BreathVisual, scaleFactor = 1) {
  const colors = BREATHS[visual];
  const group = new THREE.Group();
  const glow = halo(colors.glow, 0.92);
  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.08 * scaleFactor, 1),
    particleMat(colors.core, 0.95),
  );
  const sparks = Array.from({ length: 8 }, (_, i) => {
    const dot = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.022 * scaleFactor, 0),
      particleMat(i % 2 === 0 ? colors.glow : colors.edge, 0.95),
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
        dot.position.set(Math.cos(angle) * r, Math.sin(angle * 2.1) * r * 0.65, Math.sin(angle) * r);
      });
    },
  };
}

/** Sopro projetado a partir de `Spell_Origin` na direção de `to`. */
export function dragonBreathJet(
  visual: BreathVisual,
  from: THREE.Vector3,
  to: THREE.Vector3,
  scaleFactor = 1,
) {
  const group = new THREE.Group();
  const { shape, core, glow, edge, fade } = BREATHS[visual];
  const narrow = shape === "line" || shape === "bolt";
  const cloud = shape === "cloud";
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3(),
    side = new THREE.Vector3(),
    orthoUp = new THREE.Vector3();
  const palette = [core, glow, edge, fade];
  const puffs = Array.from({ length: 24 }, (_, i) => {
    const color = palette[i % palette.length];
    const radius = (shape === "bolt" ? 0.026 : narrow ? 0.054 : 0.065 + (i / 24) * 0.14) * scaleFactor;
    const geometry =
      visual === "cold"
        ? new THREE.OctahedronGeometry(radius)
        : new THREE.IcosahedronGeometry(radius, cloud ? 1 : 0);
    const material = particleMat(color, 0.88);
    if (cloud) material.blending = THREE.NormalBlending;
    const mesh = new THREE.Mesh(geometry, material);
    group.add(mesh);
    return {
      mesh,
      phase: i / 24,
      angle: i * 2.399963,
      spread: 0.35 + (i % 5) * 0.15,
    };
  });

  // Two jagged strands, anchored to the animated mouth and a fixed endpoint.
  const strands =
    shape === "bolt"
      ? [core, edge].map((color, index) => {
          const points = new THREE.BufferAttribute(new Float32Array(17 * 3), 3);
          const geometry = new THREE.BufferGeometry().setAttribute("position", points);
          const line = new THREE.Line(
            geometry,
            new THREE.LineBasicMaterial({
              color,
              transparent: true,
              depthWrite: false,
              toneMapped: false,
              blending: THREE.AdditiveBlending,
            }),
          );
          line.frustumCulled = false;
          group.add(line);
          return { line, points, index };
        })
      : [];
  const muzzle = halo(glow, 0.95);
  group.add(muzzle);

  const pos = new THREE.Vector3();
  return {
    group,
    update(p: number, liveOrigin?: THREE.Vector3) {
      const k = THREE.MathUtils.clamp(p, 0, 1);
      const origin = liveOrigin ?? from;
      const envelope = k < 0.15 ? k / 0.15 : k > 0.78 ? (1 - k) / 0.22 : 1;
      dir.subVectors(to, origin).normalize();
      side.crossVectors(dir, up);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      side.normalize();
      orthoUp.crossVectors(side, dir).normalize();
      for (const { line, points, index } of strands) {
        line.material.opacity = envelope;
        for (let i = 0; i < points.count; i++) {
          const t = (i / (points.count - 1)) * Math.min(1, k * 2);
          const phase = i * 91.77 + Math.floor(k * 17) * 6.2 + index * 32;
          const jitter = scaleFactor * 0.145 * Math.sin(t * Math.PI);
          pos
            .lerpVectors(origin, to, t)
            .addScaledVector(side, jitter * Math.sin(phase))
            .addScaledVector(orthoUp, jitter * Math.sin(phase * 1.77));
          points.setXYZ(i, pos.x, pos.y, pos.z);
        }
        points.needsUpdate = true;
      }
      muzzle.position.copy(origin);
      muzzle.scale.setScalar(0.5 * scaleFactor * (0.7 + 0.5 * envelope));
      muzzle.material.opacity = 0.9 * envelope;

      for (const puff of puffs) {
        // Keep feeding the stream from the moving mouth until the final fade.
        const travel = (k * 1.7 + puff.phase) % 1;
        if (travel > k * 1.8 || travel < (k - .78) / .22) {
          puff.mesh.visible = false;
          continue;
        }
        puff.mesh.visible = true;

        const coneR = (narrow ? 0.028 : 0.04 + travel * (cloud ? 0.44 : 0.32) * puff.spread) * scaleFactor;
        const theta = puff.angle + k * 7;
        pos
          .lerpVectors(origin, to, travel)
          .addScaledVector(side, Math.cos(theta) * coneR)
          .addScaledVector(orthoUp, Math.sin(theta) * coneR + (narrow ? 0 : travel * 0.12 * scaleFactor));
        puff.mesh.position.copy(pos);
        const s = (0.74 + travel * 1.06) * (0.65 + 0.35 * envelope);
        puff.mesh.scale.setScalar(s * (cloud ? 1.5 : 1));
        if (visual === "cold") puff.mesh.scale.y *= 1.7;
        puff.mesh.rotation.set(theta, travel * 5, k * 6);
        (puff.mesh.material as THREE.MeshBasicMaterial).opacity =
          (0.45 + 0.55 * Math.sin(travel * Math.PI)) * (cloud ? 0.4 : 0.8) * envelope;
      }
    },
  };
}

/** Partículas e anel no ponto de impacto. */
export function dragonBreathImpact(visual: BreathVisual, at: THREE.Vector3, scaleFactor = 1) {
  const group = new THREE.Group();
  const colors = BREATHS[visual];
  group.position.copy(at);
  const flash = halo(colors.glow, 0.9);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.28 * scaleFactor, 0.028 * scaleFactor, 8, 32),
    particleMat(colors.edge, 0.92),
  );
  ring.rotation.x = Math.PI / 2;
  const embers = Array.from({ length: 14 }, (_, i) => {
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry((i % 3 === 0 ? 0.05 : 0.032) * scaleFactor, 0),
      particleMat(i % 2 === 0 ? colors.core : colors.edge, 0.95),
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
