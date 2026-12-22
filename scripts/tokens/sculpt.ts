import * as THREE from "three";

export interface LoftRing {
  center: [number, number, number];
  rx: number;
  ry: number;
  /** Deformação vertical: < 1 achata a barriga, > 1 arqueia o dorso. */
  flatBottom?: number;
  /** Crista dorsal sutil no topo do anel. */
  ridge?: number;
  /** Rotação em torno do eixo X (em radianos) para inclinar o anel ao longo de curvas verticais. */
  pitch?: number;
  /** Rotação em torno do eixo Y (em radianos) para acompanhar curvas laterais. */
  yaw?: number;
}

/**
 * Constrói uma malha orgânica fechada conectando anéis elípticos esculpidos.
 * Permite criar troncos, pescoços, focinhos, coxas e caudas contínuos e estilizados
 * no padrão KayKit (silhueta limpa, sem esferas empilhadas soltas).
 */
export function loftGeometry(rings: LoftRing[], radialSegments = 12): THREE.BufferGeometry {
  if (rings.length < 2) throw new Error("Loft precisa de ao menos 2 anéis.");
  const positions: number[] = [];
  const indices: number[] = [];
  const ringStride = radialSegments;

  const euler = new THREE.Euler(0, 0, 0, "YXZ");
  const pt = new THREE.Vector3();

  for (const ring of rings) {
    euler.set(ring.pitch ?? 0, ring.yaw ?? 0, 0, "YXZ");
    const flatBottom = ring.flatBottom ?? 1;
    const ridge = ring.ridge ?? 0;
    for (let s = 0; s < radialSegments; s++) {
      const theta = (s / radialSegments) * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const x = cos * ring.rx;
      let y = sin * ring.ry;
      if (sin < 0) y *= flatBottom;
      if (sin > 0.65 && ridge > 0) {
        const crest = Math.pow((sin - 0.65) / 0.35, 2);
        y += crest * ridge;
      }
      pt.set(x, y, 0).applyEuler(euler);
      positions.push(
        ring.center[0] + pt.x,
        ring.center[1] + pt.y,
        ring.center[2] + pt.z,
      );
    }
  }

  for (let r = 0; r < rings.length - 1; r++) {
    const a0 = r * ringStride;
    const b0 = (r + 1) * ringStride;
    for (let s = 0; s < radialSegments; s++) {
      const next = (s + 1) % radialSegments;
      const a = a0 + s;
      const b = a0 + next;
      const c = b0 + next;
      const d = b0 + s;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  // Tampas fechadas nas extremidades para evitar frestas sob iluminação/sombra
  const firstCenterIndex = positions.length / 3;
  positions.push(...rings[0].center);
  for (let s = 0; s < radialSegments; s++) {
    const next = (s + 1) % radialSegments;
    indices.push(firstCenterIndex, s, next);
  }

  const last = rings[rings.length - 1];
  const lastCenterIndex = positions.length / 3;
  positions.push(...last.center);
  const lastRingStart = (rings.length - 1) * ringStride;
  for (let s = 0; s < radialSegments; s++) {
    const next = (s + 1) % radialSegments;
    indices.push(lastCenterIndex, lastRingStart + next, lastRingStart + s);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Tubo orgânico afilado ao longo de uma curva 3D suave (para chifres, garras, ossos de asa e cauda).
 */
export function taperedTubeGeometry(
  points: Array<[number, number, number]>,
  radii: number[],
  tubularSegments = 14,
  radialSegments = 8,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const b = new THREE.Vector3();

  const radiusAt = (t: number) => {
    const scaled = t * (radii.length - 1);
    const i0 = Math.min(radii.length - 1, Math.floor(scaled));
    const i1 = Math.min(radii.length - 1, i0 + 1);
    const frac = scaled - i0;
    return radii[i0] * (1 - frac) + radii[i1] * frac;
  };

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, p);
    const r = Math.max(0.0015, radiusAt(t));
    n.copy(frames.normals[i]);
    b.copy(frames.binormals[i]);
    for (let s = 0; s < radialSegments; s++) {
      const theta = (s / radialSegments) * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      positions.push(
        p.x + r * (cos * n.x + sin * b.x),
        p.y + r * (cos * n.y + sin * b.y),
        p.z + r * (cos * n.z + sin * b.z),
      );
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let s = 0; s < radialSegments; s++) {
      const next = (s + 1) % radialSegments;
      const a = i * radialSegments + s;
      const d = (i + 1) * radialSegments + s;
      const bIdx = i * radialSegments + next;
      const c = (i + 1) * radialSegments + next;
      indices.push(a, bIdx, d);
      indices.push(bIdx, c, d);
    }
  }

  // Tampas
  const startCap = positions.length / 3;
  curve.getPointAt(0, p);
  positions.push(p.x, p.y, p.z);
  for (let s = 0; s < radialSegments; s++) {
    const next = (s + 1) % radialSegments;
    indices.push(startCap, next, s);
  }

  const endCap = positions.length / 3;
  curve.getPointAt(1, p);
  positions.push(p.x, p.y, p.z);
  const lastStart = tubularSegments * radialSegments;
  for (let s = 0; s < radialSegments; s++) {
    const next = (s + 1) % radialSegments;
    indices.push(endCap, lastStart + s, lastStart + next);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Painel de membrana curvo e recortado (scalloped) entre duas hastes de asa.
 * `rootA`/`tipA` definem a haste superior; `rootB`/`tipB` a haste inferior.
 * `arch` arqueia a membrana para fora e `scallop` recorta a borda de fuga entre `tipA` e `tipB`.
 */
export function wingMembraneGeometry(
  rootA: [number, number, number],
  tipA: [number, number, number],
  rootB: [number, number, number],
  tipB: [number, number, number],
  options: { arch?: number; scallop?: number; uSegs?: number; vSegs?: number } = {},
): THREE.BufferGeometry {
  const arch = options.arch ?? 0.028;
  const scallop = options.scallop ?? 0.16;
  const uSegs = options.uSegs ?? 6;
  const vSegs = options.vSegs ?? 6;

  const rA = new THREE.Vector3(...rootA);
  const tA = new THREE.Vector3(...tipA);
  const rB = new THREE.Vector3(...rootB);
  const tB = new THREE.Vector3(...tipB);

  // Normal média aproximada do painel para arqueamento suave
  const e1 = tA.clone().sub(rA);
  const e2 = tB.clone().sub(rA);
  const normal = new THREE.Vector3().crossVectors(e1, e2);
  if (normal.lengthSq() < 1e-6) normal.set(0, 1, 0);
  else normal.normalize();
  if (normal.y < 0) normal.negate();

  const positions: number[] = [];
  const indices: number[] = [];
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const rootMid = rA.clone().lerp(rB, 0.5);

  for (let iu = 0; iu <= uSegs; iu++) {
    const u = iu / uSegs; // 0 = raiz, 1 = borda de fuga
    for (let iv = 0; iv <= vSegs; iv++) {
      const v = iv / vSegs; // 0 = haste A, 1 = haste B
      // Recorte côncavo na borda de fuga (máximo em u=1, v=0.5)
      const edgePull = Math.sin(v * Math.PI) * scallop * u * u;
      const effU = Math.max(0, u - edgePull);
      pA.lerpVectors(rA, tA, effU);
      pB.lerpVectors(rB, tB, effU);
      pt.lerpVectors(pA, pB, v);
      if (edgePull > 0) {
        pt.lerp(rootMid, edgePull * 0.15);
      }
      const dome = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * arch;
      pt.addScaledVector(normal, dome);
      positions.push(pt.x, pt.y, pt.z);
    }
  }

  const row = vSegs + 1;
  for (let iu = 0; iu < uSegs; iu++) {
    for (let iv = 0; iv < vSegs; iv++) {
      const a = iu * row + iv;
      const b = (iu + 1) * row + iv;
      const c = (iu + 1) * row + (iv + 1);
      const d = iu * row + (iv + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Espinho/placa dorsal estilizada em forma de barbatana triangular chanfrada. */
export function dorsalFinGeometry(
  length: number,
  height: number,
  thickness: number,
  sweep = 0.35,
): THREE.BufferGeometry {
  const halfT = thickness / 2;
  const halfL = length / 2;
  const tipZ = -halfL * sweep;
  // Prisma de 6 vértices formando uma crista afiada estilizada
  const vertices = new Float32Array([
    // Base esquerda e direita (frente e trás)
    -halfT, 0, halfL,
    halfT, 0, halfL,
    -halfT * 0.85, 0, -halfL,
    halfT * 0.85, 0, -halfL,
    // Ponta superior chanfrada
    -halfT * 0.22, height, tipZ,
    halfT * 0.22, height, tipZ,
  ]);
  const indices = [
    // Face frontal
    0, 1, 5, 0, 5, 4,
    // Face traseira
    3, 2, 4, 3, 4, 5,
    // Lado esquerdo
    2, 0, 4,
    // Lado direito
    1, 3, 5,
    // Topo fino
    4, 5, 5,
    // Base
    0, 2, 3, 0, 3, 1,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
