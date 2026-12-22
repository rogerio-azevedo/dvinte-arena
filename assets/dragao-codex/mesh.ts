import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Point = [number, number, number];
const vec = (p: Point) => new T.Vector3(...p);

// Author all sections in bind space. Each cross-section can follow its own bone.
export class Sculpt {
  bones: T.Bone[] = [];
  private positions: number[] = [];
  private colors: number[] = [];
  private joints: number[] = [];

  joint(name: string, at: Point, parent?: T.Bone) {
    const bone = new T.Bone();
    bone.name = name;
    bone.position.set(...at);
    if (parent) {
      bone.position.sub(parent.getWorldPosition(new T.Vector3()));
      parent.add(bone);
    }
    this.bones.push(bone);
    return bone;
  }

  triangle(color: string, points: T.Vector3[], bones: T.Bone[], inside?: T.Vector3) {
    const [a, b, c] = points;
    const flip = inside && T.Triangle.getNormal(a, b, c, new T.Vector3()).dot(a.clone().sub(inside)) < 0;
    const rgb = new T.Color(color);
    for (const i of flip ? [2, 1, 0] : [0, 1, 2]) {
      const { x, y, z } = points[i];
      this.positions.push(x, Math.max(0, y), z);
      this.colors.push(rgb.r, rgb.g, rgb.b);
      this.joints.push(this.bones.indexOf(bones[i]), 0, 0, 0);
    }
  }

  // Variable-radius sections perpendicular to the spine of the shape.
  sweep(
    bone: T.Bone,
    color: string,
    path: [number, number, number, number, number?][],
    sides = 9,
    joints?: T.Bone[],
    square = 1,
  ) {
    const centers = path.map(([x, y, z]) => new T.Vector3(x, y, z));
    let u = new T.Vector3(1, 0, 0);
    const rings = path.map(([, , , w, h = w], i) => {
      const axis = centers[Math.min(i + 1, path.length - 1)]
        .clone()
        .sub(centers[Math.max(0, i - 1)])
        .normalize();
      if (Math.abs(u.dot(axis)) > 0.99) u = new T.Vector3(0, 1, 0);
      const v = axis.clone().cross(u).normalize();
      u = v.clone().cross(axis);
      const curve = (x: number) => Math.sign(x) * Math.abs(x) ** square;
      return Array.from({ length: sides }, (_, k) => {
        const a = ((k + 0.5) * Math.PI * 2) / sides;
        return centers[i]
          .clone()
          .addScaledVector(u, w * curve(Math.cos(a)))
          .addScaledVector(v, h * curve(Math.sin(a)));
      });
    });
    for (let i = 0; i < rings.length; i++) {
      const end = i === rings.length - 1;
      const j = joints?.[i] ?? bone,
        next = joints?.[i + 1] ?? bone;
      for (let k = 0; k < sides; k++) {
        const l = (k + 1) % sides;
        const a = rings[i][k],
          b = rings[i][l];
        if (i === 0 || end) this.triangle(color, [a, b, centers[i]], [j, j, j], centers[end ? i - 1 : 1]);
        if (end) continue;
        const c = rings[i + 1][k],
          d = rings[i + 1][l];
        this.triangle(color, [a, b, c], [j, j, next], centers[i]);
        this.triangle(color, [c, b, d], [next, j, next], centers[i + 1]);
      }
    }
  }

  oval(bone: T.Bone, color: string, at: Point, radii: Point, rotation: Point = [0, 0, 0], n = 10) {
    const shape = new T.SphereGeometry(1, n, Math.ceil(n * 0.65)).toNonIndexed();
    shape
      .scale(...radii)
      .applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation)))
      .translate(...at);
    const p = shape.getAttribute("position");
    for (let i = 0; i < p.count; i += 3) {
      this.triangle(
        color,
        [0, 1, 2].map((k) => new T.Vector3().fromBufferAttribute(p, i + k)),
        [bone, bone, bone],
      );
    }
  }

  finish() {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new T.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute("skinIndex", new T.Uint16BufferAttribute(this.joints, 4));
    geometry.setAttribute(
      "skinWeight",
      new T.Float32BufferAttribute(
        this.joints.map((_, i) => +(i % 4 === 0)),
        4,
      ),
    );
    geometry.computeVertexNormals();
    const mesh = new T.SkinnedMesh(
      mergeVertices(geometry),
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.79,
        side: T.DoubleSide,
      }),
    );
    mesh.name = "DragaoVermelho";
    mesh.add(this.bones[0]);
    mesh.updateMatrixWorld(true);
    mesh.bind(new T.Skeleton(this.bones));
    return mesh;
  }
}

export { vec };
