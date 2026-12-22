import * as T from "three";
import { swatchUv, type Swatch } from "./palette";

export type Vec3 = [number, number, number];
export type Influence = [bone: number, weight: number][];

/** Seção de um loft: centro, raios, ossos e tons da paleta (dorso, lateral, ventre). */
export interface Section {
  c: Vec3;
  rx: number;
  ry: number;
  inf: Influence;
  top: Swatch;
  side?: Swatch;
  bottom?: Swatch;
  /** Achata a parte de baixo (0–1). */
  flat?: number;
}

const v3 = (p: Vec3) => new T.Vector3(...p);

function weights(inf: Influence): { index: number[]; weight: number[] } {
  const sorted = [...inf].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const total = sorted.reduce((s, [, w]) => s + w, 0) || 1;
  const index = [0, 0, 0, 0];
  const weight = [0, 0, 0, 0];
  sorted.forEach(([b, w], i) => {
    index[i] = b;
    weight[i] = w / total;
  });
  return { index, weight };
}

/** Acumula geometria indexada com UV de paleta e pesos de pele. */
export class Part {
  readonly positions: number[] = [];
  readonly uvs: number[] = [];
  readonly joints: number[] = [];
  readonly skinWeights: number[] = [];
  readonly indices: number[] = [];

  vertex(p: T.Vector3, swatch: Swatch, shade: number, inf: Influence): number {
    const i = this.positions.length / 3;
    this.positions.push(p.x, Math.max(0, p.y), p.z);
    this.uvs.push(...swatchUv(swatch, shade));
    const w = weights(inf);
    this.joints.push(...w.index);
    this.skinWeights.push(...w.weight);
    return i;
  }

  tri(a: number, b: number, c: number) {
    this.indices.push(a, b, c);
  }

  geometry(): T.BufferGeometry {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute("skinIndex", new T.Uint16BufferAttribute(this.joints, 4));
    g.setAttribute("skinWeight", new T.Float32BufferAttribute(this.skinWeights, 4));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    return g;
  }

  get triangles() {
    return this.indices.length / 3;
  }
}

function frames(centers: T.Vector3[]) {
  let u = new T.Vector3(1, 0, 0);
  return centers.map((_, i) => {
    const axis = centers[Math.min(i + 1, centers.length - 1)]
      .clone()
      .sub(centers[Math.max(0, i - 1)])
      .normalize();
    if (Math.abs(u.dot(axis)) > 0.95) u = new T.Vector3(0, 0, 1);
    // `up` aponta para o dorso, perpendicular ao eixo.
    let up = new T.Vector3(0, 1, 0).addScaledVector(axis, -axis.y);
    if (up.lengthSq() < 1e-4) up = new T.Vector3(0, 0, -1).addScaledVector(axis, axis.z);
    up.normalize();
    const side = new T.Vector3().crossVectors(up, axis).normalize();
    u = side;
    return { axis, up, side };
  });
}

/** Tubo fechado e suave ao longo das seções, com sombreamento contínuo. */
export function loft(part: Part, sections: Section[], radial = 14) {
  const centers = sections.map((s) => v3(s.c));
  const fr = frames(centers);
  const rings = sections.map((s, i) => {
    const ids: number[] = [];
    for (let k = 0; k < radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      const cos = Math.cos(a);
      let sin = Math.sin(a);
      if (sin < 0 && s.flat) sin *= s.flat;
      const p = centers[i]
        .clone()
        .addScaledVector(fr[i].side, cos * s.rx)
        .addScaledVector(fr[i].up, sin * s.ry);
      const swatch = sin > 0.45 ? s.top : sin < -0.45 ? (s.bottom ?? s.side ?? s.top) : (s.side ?? s.top);
      const shade = 0.5 - sin * 0.42;
      ids.push(part.vertex(p, swatch, shade, s.inf));
    }
    return ids;
  });
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < radial; k++) {
      const n = (k + 1) % radial;
      const a = rings[i][k];
      const b = rings[i][n];
      const c = rings[i + 1][k];
      const d = rings[i + 1][n];
      part.tri(a, c, b);
      part.tri(b, c, d);
    }
  }
  const cap = (s: Section, ring: number[], front: boolean) => {
    const center = part.vertex(v3(s.c), front ? s.top : (s.bottom ?? s.top), 0.5, s.inf);
    for (let k = 0; k < radial; k++) {
      const n = (k + 1) % radial;
      if (front) part.tri(center, ring[n], ring[k]);
      else part.tri(center, ring[k], ring[n]);
    }
  };
  cap(sections[0], rings[0], false);
  cap(sections[sections.length - 1], rings[rings.length - 1], true);
}

/** Esfera facetada suave, presa a um conjunto de ossos. */
export function blob(
  part: Part,
  center: Vec3,
  radii: Vec3,
  swatch: Swatch,
  inf: Influence,
  segments = 12,
  rotation?: T.Euler,
) {
  const geo = new T.SphereGeometry(1, segments, Math.max(6, Math.round(segments * 0.7)));
  const pos = geo.getAttribute("position");
  const map = new Map<number, number>();
  const q = rotation ? new T.Quaternion().setFromEuler(rotation) : null;
  for (let i = 0; i < pos.count; i++) {
    const p = new T.Vector3(pos.getX(i) * radii[0], pos.getY(i) * radii[1], pos.getZ(i) * radii[2]);
    if (q) p.applyQuaternion(q);
    p.add(v3(center));
    map.set(i, part.vertex(p, swatch, 0.5 - pos.getY(i) * 0.4, inf));
  }
  const idx = geo.getIndex()!;
  for (let i = 0; i < idx.count; i += 3) {
    part.tri(map.get(idx.getX(i))!, map.get(idx.getX(i + 1))!, map.get(idx.getX(i + 2))!);
  }
  geo.dispose();
}

/** Chifre, garra ou espinho afilado ao longo de pontos. */
export function spike(part: Part, points: Vec3[], radii: number[], swatch: Swatch, inf: Influence, radial = 8) {
  const sections: Section[] = points.map((c, i) => ({
    c,
    rx: Math.max(0.002, radii[i]),
    ry: Math.max(0.002, radii[i]),
    inf,
    top: swatch,
  }));
  loft(part, sections, radial);
}

function sample(points: Vec3[], t: number) {
  const scaled = t * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(scaled));
  const f = scaled - i;
  return v3(points[i]).lerp(v3(points[i + 1]), f);
}

/** Membrana entre uma borda dianteira e a borda de fuga, com leve curvatura. */
export function membrane(
  part: Part,
  lead: Vec3[],
  trail: Vec3[],
  inf: (u: number, v: number) => Influence,
  swatch: Swatch,
  segments = 6,
) {
  const rows: number[][] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const a = sample(lead, u);
    const b = sample(trail, u);
    const row: number[] = [];
    for (let j = 0; j <= segments; j++) {
      const v = j / segments;
      const p = a.clone().lerp(b, v);
      p.y += Math.sin(v * Math.PI) * 0.018;
      row.push(part.vertex(p, swatch, 0.22 + v * 0.55, inf(u, v)));
    }
    rows.push(row);
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < segments; j++) {
      const a = rows[i][j];
      const b = rows[i][j + 1];
      const c = rows[i + 1][j];
      const d = rows[i + 1][j + 1];
      part.tri(a, b, c);
      part.tri(b, d, c);
    }
  }
}
