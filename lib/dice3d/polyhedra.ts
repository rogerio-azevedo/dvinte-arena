import { BufferAttribute, BufferGeometry, Quaternion, Vector2, Vector3 } from "three";

const GOLDEN = (1 + Math.sqrt(5)) / 2;
const GOLDEN_INV = 1 / GOLDEN;

export type DieSides = 4 | 6 | 8 | 10 | 12 | 20;

export interface DieFace {
  materialIndex: number;
  normal: Vector3;
}

export interface DieModel {
  geometry: BufferGeometry;
  faces: DieFace[];
  sides: number;
  values: number;
  size: number;
  kind: DieSides;
  read: "face" | "vertex";
  faceValues: number[];
  vertexValues: number[];
  cannonVertices: Vector3[];
  cannonFaces: number[][];
  mass: number;
}

interface DieSpec {
  kind: DieSides;
  vertices: number[][];
  faces: number[][];
  tab: number;
  af: number;
  chamfer: number;
  scale: number;
  mass: number;
  read: "face" | "vertex";
  normalize: boolean;
}

const D4_VERTICES = [
  [1, 1, 1],
  [-1, -1, 1],
  [-1, 1, -1],
  [1, -1, -1],
];
const D4_FACES = [
  [1, 0, 2, 1],
  [0, 1, 3, 2],
  [0, 3, 2, 3],
  [1, 2, 3, 4],
];

const D6_VERTICES = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1],
];
const D6_FACES = [
  [0, 3, 2, 1, 1],
  [1, 2, 6, 5, 2],
  [0, 1, 5, 4, 3],
  [3, 7, 6, 2, 4],
  [0, 4, 7, 3, 5],
  [4, 5, 6, 7, 6],
];

const D8_VERTICES = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
const D8_FACES = [
  [0, 2, 4, 1],
  [0, 4, 3, 2],
  [0, 3, 5, 3],
  [0, 5, 2, 4],
  [1, 3, 4, 5],
  [1, 4, 2, 6],
  [1, 2, 5, 7],
  [1, 5, 3, 8],
];

function d10Vertices(): number[][] {
  const a = (Math.PI * 2) / 10;
  const h = 0.105;
  const vertices: number[][] = [];
  for (let i = 0, b = 0; i < 10; i++, b += a) {
    vertices.push([Math.cos(b), Math.sin(b), h * (i % 2 ? 1 : -1)]);
  }
  vertices.push([0, 0, -1], [0, 0, 1]);
  return vertices;
}

const D10_FACES = [
  [5, 7, 11, 0],
  [4, 2, 10, 1],
  [1, 3, 11, 2],
  [0, 8, 10, 3],
  [7, 9, 11, 4],
  [8, 6, 10, 5],
  [9, 1, 11, 6],
  [2, 0, 10, 7],
  [3, 5, 11, 8],
  [6, 4, 10, 9],
  [1, 0, 2, -1],
  [1, 2, 3, -1],
  [3, 2, 4, -1],
  [3, 4, 5, -1],
  [5, 4, 6, -1],
  [5, 6, 7, -1],
  [7, 6, 8, -1],
  [7, 8, 9, -1],
  [9, 8, 0, -1],
  [9, 0, 1, -1],
];

const D12_VERTICES = [
  [0, GOLDEN_INV, GOLDEN],
  [0, GOLDEN_INV, -GOLDEN],
  [0, -GOLDEN_INV, GOLDEN],
  [0, -GOLDEN_INV, -GOLDEN],
  [GOLDEN, 0, GOLDEN_INV],
  [GOLDEN, 0, -GOLDEN_INV],
  [-GOLDEN, 0, GOLDEN_INV],
  [-GOLDEN, 0, -GOLDEN_INV],
  [GOLDEN_INV, GOLDEN, 0],
  [GOLDEN_INV, -GOLDEN, 0],
  [-GOLDEN_INV, GOLDEN, 0],
  [-GOLDEN_INV, -GOLDEN, 0],
  [1, 1, 1],
  [1, 1, -1],
  [1, -1, 1],
  [1, -1, -1],
  [-1, 1, 1],
  [-1, 1, -1],
  [-1, -1, 1],
  [-1, -1, -1],
];
const D12_FACES = [
  [2, 14, 4, 12, 0, 1],
  [15, 9, 11, 19, 3, 2],
  [16, 10, 17, 7, 6, 3],
  [6, 7, 19, 11, 18, 4],
  [6, 18, 2, 0, 16, 5],
  [18, 11, 9, 14, 2, 6],
  [1, 17, 10, 8, 13, 7],
  [1, 13, 5, 15, 3, 8],
  [13, 8, 12, 4, 5, 9],
  [5, 4, 14, 9, 15, 10],
  [0, 12, 8, 10, 16, 11],
  [3, 19, 7, 17, 1, 12],
];

const D20_VERTICES = [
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
const D20_FACES = [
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

const SPECS: Record<DieSides, DieSpec> = {
  4: {
    kind: 4,
    vertices: D4_VERTICES,
    faces: D4_FACES,
    tab: -0.1,
    af: (Math.PI * 7) / 6,
    chamfer: 0.96,
    scale: 1.2,
    mass: 300,
    read: "vertex",
    normalize: true,
  },
  6: {
    kind: 6,
    vertices: D6_VERTICES,
    faces: D6_FACES,
    tab: 0.1,
    af: Math.PI / 4,
    chamfer: 0.96,
    scale: 0.9,
    mass: 300,
    read: "face",
    normalize: true,
  },
  8: {
    kind: 8,
    vertices: D8_VERTICES,
    faces: D8_FACES,
    tab: 0,
    af: -Math.PI / 4 / 2,
    chamfer: 0.965,
    scale: 1,
    mass: 340,
    read: "face",
    normalize: true,
  },
  10: {
    kind: 10,
    vertices: d10Vertices(),
    faces: D10_FACES,
    tab: 0,
    af: (Math.PI * 6) / 5,
    chamfer: 0.945,
    scale: 0.9,
    mass: 350,
    read: "face",
    normalize: true,
  },
  12: {
    kind: 12,
    vertices: D12_VERTICES,
    faces: D12_FACES,
    tab: 0.2,
    af: -Math.PI / 4 / 2,
    chamfer: 0.968,
    scale: 0.9,
    mass: 350,
    read: "face",
    normalize: true,
  },
  20: {
    kind: 20,
    vertices: D20_VERTICES,
    faces: D20_FACES,
    tab: -0.2,
    af: -Math.PI / 4 / 2,
    chamfer: 0.955,
    scale: 1,
    mass: 400,
    read: "face",
    normalize: true,
  },
};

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

function applyGroups(geometry: BufferGeometry, faces: DieFace[]) {
  geometry.clearGroups();
  for (let i = 0; i < faces.length; i++) {
    geometry.addGroup(i * 3, 3, faces[i].materialIndex);
  }
}

function wrapValue(value: number, values: number): number {
  let next = value;
  while (next > values) next -= values;
  while (next < 1) next += values;
  return next;
}

function faceValueOf(kind: DieSides, raw: number): number {
  if (kind === 10 && raw === 0) return 10;
  return raw;
}

export function visualSides(sides: number): DieSides {
  if (sides === 3) return 6;
  if (sides === 4 || sides === 6 || sides === 8 || sides === 10 || sides === 12 || sides === 20) {
    return sides;
  }
  return 20;
}

export function dieMass(sides: number): number {
  return SPECS[visualSides(sides)].mass;
}

export function createDieModel(sides: number, size: number): DieModel {
  const kind = visualSides(sides);
  const spec = SPECS[kind];
  const radius = size * spec.scale;
  const source = spec.vertices.map((vertex) => {
    const vector = new Vector3().fromArray(vertex);
    return spec.normalize ? vector.normalize() : vector;
  });
  const numberedFaces = spec.faces
    .filter((face) => face[face.length - 1] >= 0)
    .map((face) => {
      const copy = face.slice();
      copy[copy.length - 1] = faceValueOf(kind, face[face.length - 1]);
      return copy;
    });
  const chamferFaces = spec.faces.map((face) => {
    const copy = face.slice();
    const raw = face[face.length - 1];
    copy[copy.length - 1] = raw < 0 ? -1 : faceValueOf(kind, raw);
    return copy;
  });
  const chamfered = chamferGeometry(source, chamferFaces, spec.chamfer);

  const positions: number[] = [];
  const uvs: number[] = [];
  const faces: DieFace[] = [];

  for (let i = 0; i < chamfered.vectors.length; i++) {
    chamfered.vectors[i].multiplyScalar(radius);
  }

  for (const ii of chamfered.faces) {
    const fl = ii.length - 1;
    const aa = (Math.PI * 2) / fl;
    for (let j = 0; j < fl - 2; j++) {
      const a = chamfered.vectors[ii[0]];
      const b = chamfered.vectors[ii[j + 1]];
      const c = chamfered.vectors[ii[j + 2]];
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);

      const uv = (angle: number) =>
        new Vector2(
          (Math.cos(angle) + 1 + spec.tab) / 2 / (1 + spec.tab),
          (Math.sin(angle) + 1 + spec.tab) / 2 / (1 + spec.tab),
        );
      uvs.push(
        uv(spec.af).x,
        uv(spec.af).y,
        uv(aa * (j + 1) + spec.af).x,
        uv(aa * (j + 1) + spec.af).y,
        uv(aa * (j + 2) + spec.af).x,
        uv(aa * (j + 2) + spec.af).y,
      );

      const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize();
      const raw = ii[fl];
      faces.push({
        materialIndex: raw < 0 ? 0 : raw + 1,
        normal,
      });
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.computeVertexNormals();
  applyGroups(geometry, faces);

  const values = sides === 3 ? 3 : kind;
  const faceCount = kind;
  const faceValues = Array.from({ length: faceCount }, (_, index) => {
    const raw = index + 1;
    return sides === 3 ? ((raw - 1) % 3) + 1 : raw;
  });
  const vertexValues =
    kind === 4 ? [1, 2, 3, 4] : Array.from({ length: source.length }, (_, index) => index + 1);

  return {
    geometry,
    faces,
    sides,
    values,
    size,
    kind,
    read: spec.read,
    faceValues,
    vertexValues,
    cannonVertices: source.map((vertex) => vertex.clone().multiplyScalar(radius)),
    cannonFaces: numberedFaces.map((face) => face.slice(0, face.length - 1)),
    mass: spec.mass,
  };
}

export function numberedFaceValues(die: DieModel): number[] {
  if (die.read === "vertex") return [...die.vertexValues].sort((a, b) => a - b);
  return [...new Set(die.faceValues)].sort((a, b) => a - b);
}

function closestFace(die: DieModel, quaternion: Quaternion, axis: Vector3): DieFace {
  let closest = die.faces[0];
  let closestAngle = Math.PI * 2;
  for (const face of die.faces) {
    if (face.materialIndex === 0) continue;
    const angle = face.normal.clone().applyQuaternion(quaternion).angleTo(axis);
    if (angle < closestAngle) {
      closestAngle = angle;
      closest = face;
    }
  }
  return closest;
}

function topVertexIndex(die: DieModel, quaternion: Quaternion): number {
  let best = 0;
  let bestY = -Infinity;
  die.cannonVertices.forEach((vertex, index) => {
    const y = vertex.clone().applyQuaternion(quaternion).y;
    if (y > bestY) {
      bestY = y;
      best = index;
    }
  });
  return best;
}

export function getUpsideValue(die: DieModel, quaternion: Quaternion): number {
  if (die.read === "vertex") {
    return die.vertexValues[topVertexIndex(die, quaternion)] ?? 1;
  }
  const face = closestFace(die, quaternion, new Vector3(0, 1, 0));
  return die.faceValues[face.materialIndex - 2] ?? die.faceValues[0] ?? 1;
}

export function shiftUpperValue(die: DieModel, quaternion: Quaternion, toValue: number) {
  const fromValue = getUpsideValue(die, quaternion);
  const delta = toValue - fromValue;
  if (die.read === "vertex") {
    die.vertexValues = die.vertexValues.map((value) => wrapValue(value + delta, die.values));
    return;
  }
  die.faceValues = die.faceValues.map((value) => {
    if (die.sides === 3) return wrapValue(value + delta, 3);
    return wrapValue(value + delta, die.values);
  });
}

export function dieFaceLabels(die: DieModel): string[] {
  const labels = [" "];
  if (die.read === "vertex") {
    for (let face = 0; face < 4; face++) {
      labels.push(String(die.vertexValues[face] ?? face + 1));
    }
    return labels;
  }
  for (const value of die.faceValues) {
    labels.push(die.kind === 10 && value === 10 ? "10" : String(value));
  }
  return labels;
}

export function d4FaceCornerLabels(die: DieModel): string[][] {
  return D4_FACES.map((face) => face.slice(0, 3).map((vertex) => String(die.vertexValues[vertex] ?? "")));
}

export const SUPPORTED_DICE: DieSides[] = [4, 6, 8, 10, 12, 20];
