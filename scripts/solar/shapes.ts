import * as T from "three";
import { mat, geo, add } from "../tokens/builder";
import { taperedTubeGeometry } from "../tokens/sculpt";

type Node = T.Object3D;
type Color = T.Material;
export type Point = [number, number, number];
export const gold = mat(0xffb740, { metal: 0.24 }),
  dark = mat(0x211b2f),
  ivory = mat(0xfff2cb),
  leather = mat(0x562e27),
  mint = mat(0x4bf5da, { emissive: 0x086060 }),
  silver = mat(0xc2dded, { metal: 0.28 });

export function ball(n: Node, m: Color, p: Point, r: Point) {
  return add(n, geo.sphere(1, 10), m, p, [0, 0, 0], r);
}
export function ring(n: Node, m: Color, y: number, r: number, h: number, k = 1) {
  return add(n, geo.cyl(r, r * k, h, 12), m, [0, y, 0], [0, 0, 0], [1, 1, 0.83]);
}
export function plate(n: Node, m: Color, p: Point, points: number[][], depth = 0.035) {
  const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
  return add(
    n,
    new T.ExtrudeGeometry(shape, { depth, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 }),
    m,
    p,
  );
}
export function star(n: Node, p: Point, r: number) {
  plate(
    n,
    gold,
    p,
    Array.from({ length: 16 }, (_, i) => {
      const a = (i * Math.PI) / 8,
        l = r * (i % 2 ? 0.36 : i % 4 ? 0.69 : 1);
      return [l * Math.sin(a), l * Math.cos(a)];
    }),
  );
  add(n, geo.octa(r * 0.37), mint, [p[0], p[1], p[2] + 0.048]);
}
export function sweep(n: Node, m: Color, points: Point[], radii: number[]) {
  return add(n, taperedTubeGeometry(points, radii, points.length * 2, 7), m);
}

// Horizontal sections, bottom to top. Offsets let the crown, hem or tip lean
// independently of the bone, without scaling a joint or its equipment.
type Section = [y: number, widthRadius: number, depthRadius: number, x?: number, z?: number];
export function form(n: Node, m: Color, rows: Section[], sides = 12) {
  const vertices: number[] = [],
    indices: number[] = [];
  rows.forEach(([y, w, d, x = 0, z = 0], j) => {
    for (let i = 0; i < sides; i++) {
      const a = (2 * Math.PI * i) / sides;
      vertices.push(x + Math.sin(a) * w, y, z + Math.cos(a) * d);
      const a0 = j * sides + i,
        a1 = j * sides + ((i + 1) % sides);
      if (j) indices.push(a0 - sides, a1 - sides, a0, a1 - sides, a1, a0);
    }
  });
  const end = (rows.length - 1) * sides;
  for (let i = 1; i < sides - 1; i++) indices.push(0, i + 1, i, end, end + i, end + i + 1);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  return add(n, g, m);
}
