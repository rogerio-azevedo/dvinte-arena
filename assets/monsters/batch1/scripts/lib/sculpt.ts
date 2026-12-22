import * as THREE from "three";

export interface LoftRing {
  center: [number, number, number];
  rx: number;
  ry: number;
  /** Fator de achatamento vertical na metade inferior (< 1 achata barriga/sola). */
  flatBottom?: number;
  /** Fator de achatamento na metade superior. */
  flatTop?: number;
  /** Crista dorsal sutil no topo do anel. */
  ridge?: number;
  /** Rotação em X (radianos). */
  pitch?: number;
  /** Rotação em Y (radianos). */
  yaw?: number;
  /** Rotação em Z (radianos). */
  roll?: number;
}

/**
 * Malha orgânica fechada conectando anéis elípticos esculpidos (ao longo de qualquer eixo).
 * Quando axis === "y", cada anel está no plano XZ com centro.y variando (ideal para torsos,
 * membros verticais, botas, elmos e escudos). Quando axis === "z", cada anel está no plano XY
 * com centro.z variando (ideal para focinhos, abdômen de aranha, corpos quadrúpedes).
 */
export function loftGeometry(
  rings: LoftRing[],
  radialSegments = 14,
  axis: "y" | "z" = "z",
): THREE.BufferGeometry {
  if (rings.length < 2) throw new Error("loftGeometry precisa de ao menos 2 anéis.");
  const positions: number[] = [];
  const indices: number[] = [];
  const euler = new THREE.Euler(0, 0, 0, "YXZ");
  const pt = new THREE.Vector3();

  for (const ring of rings) {
    euler.set(ring.pitch ?? 0, ring.yaw ?? 0, ring.roll ?? 0, "YXZ");
    const flatBottom = ring.flatBottom ?? 1;
    const flatTop = ring.flatTop ?? 1;
    const ridge = ring.ridge ?? 0;

    for (let s = 0; s < radialSegments; s++) {
      const theta = (s / radialSegments) * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);

      if (axis === "z") {
        const x = cos * ring.rx;
        let y = sin * ring.ry;
        if (sin < 0) y *= flatBottom;
        if (sin > 0) y *= flatTop;
        if (sin > 0.65 && ridge > 0) {
          y += Math.pow((sin - 0.65) / 0.35, 2) * ridge;
        }
        pt.set(x, y, 0).applyEuler(euler);
      } else {
        const x = cos * ring.rx;
        let z = sin * ring.ry;
        if (sin < 0) z *= flatBottom;
        if (sin > 0) z *= flatTop;
        if (sin > 0.65 && ridge > 0) {
          z += Math.pow((sin - 0.65) / 0.35, 2) * ridge;
        }
        pt.set(x, 0, z).applyEuler(euler);
      }

      positions.push(
        ring.center[0] + pt.x,
        ring.center[1] + pt.y,
        ring.center[2] + pt.z,
      );
    }
  }

  for (let r = 0; r < rings.length - 1; r++) {
    const a0 = r * radialSegments;
    const b0 = (r + 1) * radialSegments;
    for (let s = 0; s < radialSegments; s++) {
      const next = (s + 1) % radialSegments;
      const a = a0 + s;
      const b = a0 + next;
      const c = b0 + next;
      const d = b0 + s;
      if (axis === "z") {
        indices.push(a, d, b);
        indices.push(b, d, c);
      } else {
        // Para eixo +Y (x=cos, z=sin), inverter a ordem garante normais apontando PARA FORA
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }
  }

  const firstCenter = positions.length / 3;
  positions.push(...rings[0].center);
  for (let s = 0; s < radialSegments; s++) {
    const next = (s + 1) % radialSegments;
    if (axis === "z") indices.push(firstCenter, s, next);
    else indices.push(firstCenter, s, next);
  }

  const last = rings[rings.length - 1];
  const lastCenter = positions.length / 3;
  positions.push(...last.center);
  const lastStart = (rings.length - 1) * radialSegments;
  for (let s = 0; s < radialSegments; s++) {
    const next = (s + 1) % radialSegments;
    if (axis === "z") indices.push(lastCenter, lastStart + next, lastStart + s);
    else indices.push(lastCenter, lastStart + next, lastStart + s);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Tubo orgânico afilado ao longo de uma curva 3D suave (para orelhas, presas, garras,
 * patas de aranha, cristas, quelíceras e tiras de tecido).
 */
export function taperedTubeGeometry(
  points: Array<[number, number, number]>,
  radii: number[],
  tubularSegments = 12,
  radialSegments = 8,
  flattenY = 1,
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
    const r = Math.max(0.0012, radiusAt(t));
    n.copy(frames.normals[i]);
    b.copy(frames.binormals[i]);
    for (let s = 0; s < radialSegments; s++) {
      const theta = (s / radialSegments) * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta) * flattenY;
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
 * Gera placa extrudada chanfrada centrada em Z a partir de um contorno 2D [x, y].
 * Excelente para escudos, lâminas de espada, ombreiras angulares, fivelas e tiras rasgadas.
 */
export function extrudeContour(
  contour: Array<[number, number]>,
  depth: number,
  bevelThickness = 0.006,
  bevelSize = 0.005,
  bevelSegments = 2,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(contour[0][0], contour[0][1]);
  for (let i = 1; i < contour.length; i++) {
    shape.lineTo(contour[i][0], contour[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelThickness > 0 && bevelSize > 0,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments: 8,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Gera uma lâmina chanfrada de espada com seção em diamante (dorso central elevado e gumes afiados).
 * Eixo +Y = comprimento da lâmina, ±X = gumes, ±Z = espessura central.
 */
export function diamondBladeGeometry(
  sections: Array<{ y: number; backX: number; edgeX: number; halfZ: number }>,
  tipPoint: [number, number, number],
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];

  for (const sec of sections) {
    const midX = (sec.backX + sec.edgeX) * 0.5;
    // 4 vértices por seção: gume (-X ou edgeX), face +Z, dorso (backX), face -Z
    positions.push(
      sec.edgeX, sec.y, 0,
      midX, sec.y, sec.halfZ,
      sec.backX, sec.y, 0,
      midX, sec.y, -sec.halfZ,
    );
  }

  for (let i = 0; i < sections.length - 1; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    for (let s = 0; s < 4; s++) {
      const next = (s + 1) % 4;
      indices.push(a + s, a + next, b + next);
      indices.push(a + s, b + next, b + s);
    }
  }

  // Tampa da base
  const baseIdx = positions.length / 3;
  const s0 = sections[0];
  positions.push((s0.backX + s0.edgeX) * 0.5, s0.y, 0);
  for (let s = 0; s < 4; s++) {
    const next = (s + 1) % 4;
    indices.push(baseIdx, next, s);
  }

  // Ponta afilada
  const tipIdx = positions.length / 3;
  positions.push(...tipPoint);
  const last = (sections.length - 1) * 4;
  for (let s = 0; s < 4; s++) {
    const next = (s + 1) % 4;
    indices.push(last + s, last + next, tipIdx);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Segmento de membro orgânico esculpido ao longo de +Y (de y0 até y1), com seção mais cheia
 * no meio e ligeira assimetria anatômica.
 */
export function limbLoft(
  y0: number,
  y1: number,
  r0: number,
  rMid: number,
  r1: number,
  options: { zScale?: number; radial?: number; bendZ?: number } = {},
): THREE.BufferGeometry {
  const zScale = options.zScale ?? 0.94;
  const radial = options.radial ?? 12;
  const bendZ = options.bendZ ?? 0;
  const dy = y1 - y0;
  return loftGeometry(
    [
      { center: [0, y0, 0], rx: r0, ry: r0 * zScale },
      { center: [0, y0 + dy * 0.25, bendZ * 0.5], rx: (r0 + rMid) * 0.52, ry: (r0 + rMid) * 0.52 * zScale },
      { center: [0, y0 + dy * 0.52, bendZ], rx: rMid, ry: rMid * zScale },
      { center: [0, y0 + dy * 0.78, bendZ * 0.45], rx: (rMid + r1) * 0.52, ry: (rMid + r1) * 0.52 * zScale },
      { center: [0, y1, 0], rx: r1, ry: r1 * zScale },
    ],
    radial,
    "y",
  );
}

/** Helper rápido para instanciar e posicionar uma malha nomeada. */
export function addMesh(
  parent: THREE.Object3D,
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: [number, number, number] = [0, 0, 0],
  rotation: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function makeGroup(
  parent: THREE.Object3D,
  name: string,
  position: [number, number, number] = [0, 0, 0],
  rotation: [number, number, number] = [0, 0, 0],
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(...position);
  g.rotation.set(...rotation);
  parent.add(g);
  return g;
}

export const prim = {
  box: (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z),
  sphere: (r: number, seg = 14) => new THREE.SphereGeometry(r, seg, Math.max(8, seg - 2)),
  cyl: (rt: number, rb: number, h: number, seg = 12) => new THREE.CylinderGeometry(rt, rb, h, seg),
  cone: (r: number, h: number, seg = 12) => new THREE.ConeGeometry(r, h, seg),
  torus: (r: number, t: number, rSeg = 8, tSeg = 18) => new THREE.TorusGeometry(r, t, rSeg, tSeg),
  capsule: (r: number, h: number, cap = 5, rad = 10) => new THREE.CapsuleGeometry(r, h, cap, rad),
  octa: (r: number, detail = 0) => new THREE.OctahedronGeometry(r, detail),
  dodeca: (r: number, detail = 0) => new THREE.DodecahedronGeometry(r, detail),
  lathe: (pts: Array<[number, number]>, seg = 14) =>
    new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg),
};
