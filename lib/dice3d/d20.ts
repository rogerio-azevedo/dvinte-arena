import { BufferAttribute, BufferGeometry, Quaternion, Vector2, Vector3 } from "three";

const GOLDEN = (1 + Math.sqrt(5)) / 2;

const D20_VERTICES: number[][] = [
  [-1, GOLDEN, 0],
  [1, GOLDEN, 0],
  [-1, -GOLDEN, 0],
  [1, -GOLDEN, 0],
  [0, -1, GOLDEN],
  [0, 1, GOLDEN],
  [0, -1, -GOLDEN],
  [0, 1, -GOLDEN],
  [GOLDEN, 0, -1],
  [GOLDEN, 0, 1],
  [-GOLDEN, 0, -1],
  [-GOLDEN, 0, 1],
];

const D20_FACES: number[][] = [
  [0, 11, 5, 1],
  [0, 5, 1, 2],
  [0, 1, 7, 3],
  [0, 7, 10, 4],
  [0, 10, 11, 5],
  [1, 5, 9, 6],
  [5, 11, 4, 7],
  [11, 10, 2, 8],
  [10, 7, 6, 9],
  [7, 1, 8, 10],
  [3, 9, 4, 11],
  [3, 4, 2, 12],
  [3, 2, 6, 13],
  [3, 6, 8, 14],
  [3, 8, 9, 15],
  [4, 9, 5, 16],
  [2, 4, 11, 17],
  [6, 2, 10, 18],
  [8, 6, 7, 19],
  [9, 8, 1, 20],
];

const TAB = -0.2;
const AF = -Math.PI / 4 / 2;
const CHAMFER = 0.955;
const SCALE = 1;

export interface D20Face {
  materialIndex: number;
  normal: Vector3;
}

export interface D20Model {
  geometry: BufferGeometry;
  faces: D20Face[];
  values: 20;
  size: number;
  cannonVertices: Vector3[];
  cannonFaces: number[][];
}

function chamferGeometry(vectors: Vector3[], faces: number[][], chamfer: number) {
  const chamferVectors: Vector3[] = [];
  const chamferFaces: number[][] = [];
  const cornerFaces: number[][] = Array.from({ length: vectors.length }, () => []);

  for (let i = 0; i < faces.length; i++) {
    const ii = faces[i];
    const fl = ii.length - 1;
    const center = new Vector3();
    const face = new Array<number>(fl);
    for (let j = 0; j < fl; j++) {
      const vv = vectors[ii[j]].clone();
      center.add(vv);
      face[j] = chamferVectors.push(vv) - 1;
      cornerFaces[ii[j]].push(face[j]);
    }
    center.divideScalar(fl);
    for (let j = 0; j < fl; j++) {
      const vv = chamferVectors[face[j]];
      vv.subVectors(vv, center).multiplyScalar(chamfer).addVectors(vv, center);
    }
    face.push(ii[fl]);
    chamferFaces.push(face);
  }

  for (let i = 0; i < faces.length - 1; i++) {
    for (let j = i + 1; j < faces.length; j++) {
      const pairs: number[][] = [];
      let lastm = -1;
      for (let m = 0; m < faces[i].length - 1; m++) {
        const n = faces[j].indexOf(faces[i][m]);
        if (n >= 0 && n < faces[j].length - 1) {
          if (lastm >= 0 && m !== lastm + 1) pairs.unshift([i, m], [j, n]);
          else pairs.push([i, m], [j, n]);
          lastm = m;
        }
      }
      if (pairs.length !== 4) continue;
      chamferFaces.push([
        chamferFaces[pairs[0][0]][pairs[0][1]],
        chamferFaces[pairs[1][0]][pairs[1][1]],
        chamferFaces[pairs[3][0]][pairs[3][1]],
        chamferFaces[pairs[2][0]][pairs[2][1]],
        -1,
      ]);
    }
  }

  for (let i = 0; i < cornerFaces.length; i++) {
    const cf = cornerFaces[i];
    const face = [cf[0]];
    let count = cf.length - 1;
    while (count) {
      for (let m = faces.length; m < chamferFaces.length; m++) {
        let index = chamferFaces[m].indexOf(face[face.length - 1]);
        if (index >= 0 && index < 4) {
          if (--index === -1) index = 3;
          const nextVertex = chamferFaces[m][index];
          if (cf.indexOf(nextVertex) >= 0) {
            face.push(nextVertex);
            break;
          }
        }
      }
      count--;
    }
    face.push(-1);
    chamferFaces.push(face);
  }

  return { vectors: chamferVectors, faces: chamferFaces };
}

function applyGroups(geometry: BufferGeometry, faces: D20Face[]) {
  geometry.clearGroups();
  for (let i = 0; i < faces.length; i++) {
    geometry.addGroup(i * 3, 3, faces[i].materialIndex);
  }
}

export function createD20Model(size: number): D20Model {
  const radius = size * SCALE;
  const vectors = D20_VERTICES.map((vertex) => new Vector3().fromArray(vertex).normalize());
  const chamfered = chamferGeometry(vectors, D20_FACES, CHAMFER);

  const positions: number[] = [];
  const uvs: number[] = [];
  const faces: D20Face[] = [];

  for (let i = 0; i < chamfered.vectors.length; i++) {
    chamfered.vectors[i].multiplyScalar(radius);
  }

  for (const ii of chamfered.faces) {
    const fl = ii.length - 1;
    const aa = (Math.PI * 2) / fl;
    for (let j = 0; j < fl - 2; j++) {
      const ia = ii[0];
      const ib = ii[j + 1];
      const ic = ii[j + 2];
      const a = chamfered.vectors[ia];
      const b = chamfered.vectors[ib];
      const c = chamfered.vectors[ic];
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);

      const uv = (angle: number) =>
        new Vector2(
          (Math.cos(angle) + 1 + TAB) / 2 / (1 + TAB),
          (Math.sin(angle) + 1 + TAB) / 2 / (1 + TAB),
        );
      const u0 = uv(AF);
      const u1 = uv(aa * (j + 1) + AF);
      const u2 = uv(aa * (j + 2) + AF);
      uvs.push(u0.x, u0.y, u1.x, u1.y, u2.x, u2.y);

      const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize();
      faces.push({
        materialIndex: ii[fl] + 1,
        normal,
      });
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.computeVertexNormals();
  applyGroups(geometry, faces);

  return {
    geometry,
    faces,
    values: 20,
    size,
    cannonVertices: vectors.map((vertex) => vertex.clone().multiplyScalar(radius)),
    cannonFaces: D20_FACES.map((face) => face.slice(0, face.length - 1)),
  };
}

export function numberedFaceValues(die: D20Model): number[] {
  const values = new Set<number>();
  for (const face of die.faces) {
    if (face.materialIndex === 0) continue;
    values.add(face.materialIndex - 1);
  }
  return [...values];
}

export function getUpsideValue(die: D20Model, quaternion: Quaternion): number {
  const up = new Vector3(0, 1, 0);
  let closest = die.faces[0];
  let closestAngle = Math.PI * 2;
  for (const face of die.faces) {
    if (face.materialIndex === 0) continue;
    const angle = face.normal.clone().applyQuaternion(quaternion).angleTo(up);
    if (angle < closestAngle) {
      closestAngle = angle;
      closest = face;
    }
  }
  return closest.materialIndex - 1;
}

export function shiftUpperValue(die: D20Model, quaternion: Quaternion, toValue: number) {
  const fromValue = getUpsideValue(die, quaternion);
  for (const face of die.faces) {
    if (face.materialIndex === 0) continue;
    let materialIndex = face.materialIndex;
    materialIndex += toValue - fromValue - 1;
    while (materialIndex > die.values) materialIndex -= die.values;
    while (materialIndex < 1) materialIndex += die.values;
    face.materialIndex = materialIndex + 1;
  }
  applyGroups(die.geometry, die.faces);
}

export const D20_FACE_TEXTS = [
  " ",
  "0",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15",
  "16",
  "17",
  "18",
  "19",
  "20",
];
