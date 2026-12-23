import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type Point = [number, number, number];
export const vec = (p: Point) => new T.Vector3(...p);
export function joint(parent: T.Group, name: string, p: Point = [0, 0, 0]) {
  const n = new T.Group();
  n.name = name;
  n.position.set(...p);
  parent.add(n);
  return n;
}
const Y = new T.Vector3(0, 1, 0);
const off: Point = [0, 0, 0];
export function sculpt() {
  const chunks = new Map<T.Group, { xyz: number[]; rgb: number[] }>();
  const rough = new T.IcosahedronGeometry(1, 0),
    round = new T.IcosahedronGeometry(1, 1);
  const glow = new Set<number>();
  function lit(color: number) {
    glow.add(color);
    return color;
  }
  const lights = new Map<T.Group, T.Group>();
  function emit(
    parent: T.Group,
    color: number,
    geometry: T.BufferGeometry,
    p: Point,
    s: Point = [1, 1, 1],
    rotation: Point | T.Quaternion = off,
  ) {
    let n = parent;
    if (glow.has(color)) {
      if (!lights.has(n)) lights.set(n, joint(n, n.name + "Light"));
      n = lights.get(n)!;
    }
    if (!chunks.has(n)) chunks.set(n, { xyz: [], rgb: [] });
    const { xyz, rgb } = chunks.get(n)!,
      tint = new T.Color(color).toArray();
    const q =
      rotation instanceof T.Quaternion
        ? rotation
        : new T.Quaternion().setFromEuler(new T.Euler(...rotation));
    const m = new T.Matrix4().compose(vec(p), q, vec(s)),
      v = new T.Vector3();
    const ind = geometry.index,
      pos = geometry.getAttribute("position");
    for (let i = 0; i < (ind?.count ?? pos.count); i++) {
      v.fromBufferAttribute(pos, ind ? ind.getX(i) : i).applyMatrix4(m);
      xyz.push(v.x, v.y, v.z);
      rgb.push(...tint);
    }
  }
  function rock(
    n: T.Group,
    c: number,
    p: Point,
    r: Point,
    rot: Point = off,
    smooth = false,
  ) {
    emit(n, c, smooth ? round : rough, p, r, rot);
  }
  function box(
    n: T.Group,
    c: number,
    p: Point,
    s: Point,
    rot: Point = off,
    r = 0.038,
  ) {
    emit(
      n,
      c,
      new RoundedBoxGeometry(...s, 1, Math.min(r, Math.min(...s) * 0.34)),
      p,
      [1, 1, 1],
      rot,
    );
  }
  function rod(
    n: T.Group,
    c: number,
    a: Point,
    b: Point,
    r: number,
    t = r,
    count = 8,
  ) {
    const d = vec(b).sub(vec(a));
    emit(
      n,
      c,
      new T.CylinderGeometry(t, r, d.length(), count),
      vec(a).lerp(vec(b), 0.5).toArray(),
      [1, 1, 1],
      new T.Quaternion().setFromUnitVectors(Y, d.normalize()),
    );
  }
  function loop(
    n: T.Group,
    c: number,
    p: Point,
    r: number,
    t: number,
    rot: Point = off,
    count = 16,
  ) {
    emit(n, c, new T.TorusGeometry(r, t, 6, count), p, [1, 1, 1], rot);
  }
  function plate(
    n: T.Group,
    c: number,
    p: Point,
    points: number[][],
    depth: number,
    rot: Point = off,
  ) {
    const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
    emit(
      n,
      c,
      new T.ExtrudeGeometry(shape, {
        depth,
        bevelSize: 0.009,
        bevelThickness: 0.01,
        bevelSegments: 1,
      }),
      p,
      [1, 1, 1],
      rot,
    );
  }
  // A varying-radius swept profile for the crest of a wave, a flame or a vortex.
  function curl(n: T.Group, c: number, path: Point[], r: number[], flat = 1) {
    const spline = new T.CatmullRomCurve3(path.map(vec)),
      steps = (path.length - 1) * 3;
    const geometry = new T.TubeGeometry(spline, steps, 1, 7, false),
      pos = geometry.getAttribute("position");
    for (let i = 0; i <= steps; i++) {
      const center = spline.getPointAt(i / steps),
        f = (i * (r.length - 1)) / steps,
        idx = Math.floor(f);
      const radius = T.MathUtils.lerp(r[idx], r[idx + 1] ?? r[idx], f - idx);
      for (let k = 0; k <= 7; k++) {
        const j = i * 8 + k,
          v = new T.Vector3()
            .fromBufferAttribute(pos, j)
            .sub(center)
            .multiplyScalar(radius);
        v.z *= flat;
        v.add(center);
        pos.setXYZ(j, v.x, v.y, v.z);
      }
    }
    emit(n, c, geometry, off);
  }
  function finish() {
    const solid = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.69,
      metalness: 0.09,
      side: T.DoubleSide,
    });
    const bright = new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.DoubleSide,
    });
    for (const [n, { xyz, rgb }] of chunks) {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
      geometry.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
      geometry.computeVertexNormals();
      n.add(new T.Mesh(geometry, n.name.endsWith("Light") ? bright : solid));
    }
  }
  return { rock, box, rod, plate, loop, curl, finish, lit };
}
