import * as T from "three";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
}

export interface TojanidaConfig {
  scale: number;
  shellCol: number;
  ridgeCol: number;
  skinCol: number;
  coralCol: number;
}

export function buildTojanida(impactCueMs: number, cfg: TojanidaConfig) {
  const { rock, rod, curl, lit, finish } = sculpt();
  const { scale: sc, shellCol: shell, ridgeCol: ridge, skinCol: skin, coralCol: coral } = cfg;
  const young = sc < 0.8,
    elder = sc > 1.2;
  const ink = 0x0b202c,
    bone = 0xffe4ae,
    eye = lit(0xffbe34),
    gleam = lit(0xb4ffed);
  const pearl = young ? 0xb6efd1 : elder ? 0x73c5bf : 0x96d5b3;
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body");
  const shellBase = joint(body, "Carapace", [0, 0.21, -0.071]);
  rock(shellBase, ink, [0, 0.148, 0], [0.369, 0.292, 0.372], [0, 0, 0], true);
  rock(shellBase, skin, [0, -0.018, 0], [0.334, 0.126, 0.338]);
  // Seven radial scutes. Each band has a raised centre line and a recessed seam.
  const vertices: number[] = [],
    colors: number[] = [];
  function face(a: Point, b: Point, c: Point, color: number) {
    const rgb = new T.Color(color).toArray();
    vertices.push(...a, ...b, ...c);
    colors.push(...rgb, ...rgb, ...rgb);
  }
  const dome = young ? 0.475 : elder ? 0.522 : 0.557;
  for (let i = 0; i < 7; i++) {
    const angle = ((i + 0.5) * 2 * PI) / 7;
    const section = joint(shellBase, "Scute_" + i);
    section.rotation.y = angle;
    const rings = [
      [0.008, 1],
      [0.142, 0.952],
      [0.16, 0.89],
      [0.277, 0.735],
      [0.293, 0.653],
      [0.369, 0.398],
      [0.393, 0.334],
      [0.368, 0.206],
      [0.325, 0.125],
    ];
    function point(k: number, side: number): Point {
      const [r, h] = rings[k];
      const a = angle + (side * PI) / 7;
      return [sin(a) * r, h * dome + (side === 0 ? 0.026 : 0), cos(a) * r];
    }
    for (let k = 0; k < rings.length - 1; k++) {
      for (const s of SIDES) {
        const color = [ridge, pearl, shell, ridge, shell, pearl, ridge, ink][k];
        const a = point(k, 0),
          b = point(k, s),
          c = point(k + 1, s),
          d = point(k + 1, 0);
        face(a, b, c, color);
        face(c, d, a, color);
      }
    }
    for (let j = 1; j <= 5; j++) rod(shellBase, ink, point(j, -1), point(j + 1, -1), 0.009, 0.008, 5);
    rock(section, ridge, [0, 0.52 * dome, 0.336], [0.086, 0.095, 0.035], [0.47, 0, 0]);
    rock(section, pearl, [0, 0.54 * dome, 0.366], [0.027, 0.052, 0.014], [0.47, 0, 0]);
    for (const s of SIDES) rock(section, gleam, [0.061 * s, 0.47 * dome, 0.349], [0.01, 0.012, 0.01]);
    const coralBase: Point = [0, 0.72 * dome, 0.253];
    if (young) {
      rock(section, coral, coralBase, [0.044, 0.047, 0.054]);
    } else {
      const height = elder ? 0.245 : 0.143;
      const tip: Point = [0, 0.72 * dome + height, 0.315];
      rod(section, coral, coralBase, tip, 0.054, 0.01, 6);
      rock(section, bone, tip, [0.014, 0.016, 0.014]);
      if (elder)
        for (const s of SIDES) {
          const fork: Point = [s * 0.08, 0.72 * dome + 0.168, 0.307];
          curl(
            section,
            coral,
            [[0, 0.72 * dome + 0.058, 0.265], [s * 0.056, 0.72 * dome + 0.101, 0.283], fork],
            [0.028, 0.022, 0.012],
          );
          rock(section, 0xff9a70, fork, [0.016, 0.021, 0.016]);
        }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  shellBase.add(
    new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.49 })),
  );
  rock(shellBase, ridge, [0, dome, 0], [0.1, 0.054, 0.1]);
  rock(shellBase, pearl, [0, dome + 0.038, 0], [0.054, 0.028, 0.054]);
  const head = joint(body, "Head");
  const jaw = joint(head, "Jaw", [0, -0.039, 0.063]);
  // Three overlapping collars follow a curved path from the shell to the skull.
  const neck = joint(body, "Neck", [0, 0.315, 0.211]);
  const collars = Array.from({ length: 3 }, (_, i) => {
    const ring = joint(neck, "Collar_" + i);
    const r = 0.106 - 0.011 * i;
    rod(ring, skin, [0, 0, -0.018], [0, 0, 0.141], r, r - 0.012, 12);
    rock(ring, skin, [0, 0, 0], [r, r, 0.046]);
    rock(ring, ridge, [0, r * 0.81, 0.042], [r * 0.8, 0.035, 0.068]);
    rock(ring, pearl, [0, -r * 0.82, 0.043], [r * 0.68, 0.023, 0.065]);
    return ring;
  });
  const forward = new T.Vector3(0, 0, 1);
  const bend = new T.QuadraticBezierCurve3();
  rock(head, skin, [0, 0.039, 0.06], [0.145, 0.132, 0.156], [0, 0, 0], true);
  rock(head, ink, [0, -0.035, 0.141], [0.112, 0.032, 0.102]);
  rock(head, ridge, [0, 0.018, 0.137], [0.119, 0.068, 0.111]);
  rock(jaw, pearl, [0, -0.041, 0.066], [0.108, 0.043, 0.106]);
  rod(head, bone, [0, 0.02, 0.224], [0, -0.055, 0.245], 0.034, 0.004, 6);
  joint(head, "Contact", [0, -0.055, 0.245]);
  for (const s of SIDES) {
    rock(head, ink, [s * 0.098, 0.067, 0.139], [0.062, 0.064, 0.056]);
    rock(head, eye, [s * 0.108, 0.07, 0.154], [0.05, 0.048, 0.044], [0, 0, 0], true);
    rock(head, ink, [s * 0.122, 0.071, 0.182], [0.021, 0.034, 0.02]);
    rock(head, gleam, [s * 0.124, 0.086, 0.199], [0.008, 0.009, 0.007]);
    rock(head, shell, [s * 0.096, 0.12, 0.117], [0.086, 0.033, 0.072], [0, 0.34 * s, 0.29 * s]);
    for (let j = 0; j < 3; j++) {
      const x = s * (0.049 + 0.022 * j),
        z = 0.213 - 0.028 * j;
      rod(head, bone, [x, -0.005, z], [x, -0.055, z + 0.003], 0.016, 0.002, 5);
      rod(jaw, bone, [x, -0.034, z - 0.077], [x, -0.002, z - 0.077], 0.013, 0.001, 5);
    }
    for (let j = 0; j < 3; j++)
      rock(head, pearl, [s * 0.14, 0.04 - j * 0.026, 0.06 - j * 0.017], [0.014, 0.009, 0.012]);
  }
  const claws = SIDES.map((s) => {
    const side = s < 0 ? "R" : "L";
    const arm = joint(body, "Claw" + side, [s * 0.23, 0.293, 0.111]);
    const hand = joint(arm, "Palm" + side, [s * 0.094, 0, 0.11]);
    hand.scale.setScalar(young ? 0.84 : elder ? 1.19 : 1);
    rod(arm, skin, [0, 0, 0], [s * 0.094, 0, 0.11], 0.072, 0.057, 7);
    rock(hand, coral, [0, 0, 0.039], [0.088, 0.079, 0.11]);
    rock(hand, 0xff9b68, [s * 0.038, 0.038, 0.039], [0.042, 0.037, 0.064]);
    const pincer = joint(hand, "Pincer" + side, [0, 0.026, 0.087]);
    for (const d of SIDES) {
      const moving = d > 0;
      const parent = moving ? pincer : hand;
      const z = moving ? 0 : 0.087;
      const y = moving ? 0 : -0.025;
      curl(
        parent,
        coral,
        [
          [0, y, z],
          [0, y + d * 0.043, z + 0.062],
          [0, y + d * 0.012, z + 0.127],
        ],
        [0.047, 0.03, 0.004],
      );
      for (let j = 0; j < 3; j++)
        rod(
          parent,
          bone,
          [0, y + d * 0.024, z + 0.045 + j * 0.023],
          [0, y + d * 0.003, z + 0.053 + j * 0.023],
          0.011,
          0.001,
          5,
        );
    }
    return { arm, hand, pincer, s };
  });
  const paddles = SIDES.flatMap((s) =>
    SIDES.map((d) => {
      const p = joint(body, "Paddle_" + (d > 0 ? "F" : "B") + (s < 0 ? "R" : "L"), [
        s * 0.171,
        0.17,
        d * 0.132 - 0.043,
      ]);
      rod(p, skin, [0, 0, 0], [s * 0.103, -0.105, d * 0.048], 0.069, 0.046, 6);
      rock(p, ridge, [s * 0.123, -0.129, d * 0.092], [0.081, 0.043, 0.116], [0, s * d * 0.36, 0]);
      for (let j = -1; j <= 1; j++) {
        const x = s * (0.114 + j * 0.045);
        rod(
          p,
          pearl,
          [x, -0.111, d * 0.051],
          [x + s * 0.034, -0.139, d * (0.214 - 0.024 * Math.abs(j))],
          0.022,
          0.004,
          6,
        );
      }
      return { s, d, p };
    }),
  );
  finish();
  optimizeBipedGeometry(root);
  function pose(name: string, t: number) {
    const walk = name === "Walk",
      idle = name === "Idle",
      attack = name === "Attack",
      u = t * 2 * PI;
    const wind = attack ? bell(t, 0, 0.22, 0.45) : 0;
    const snap = attack ? bell(t, 0.27, 0.5, 0.87) : 0;
    const open = attack ? bell(t, 0.05, 0.31, 0.5) : 0;
    const hit = name === "Hit" ? bell(t, 0, 0.3, 1) : 0;
    const fall = name === "Death" ? smooth(t / 0.89) : 0;
    body.position.set(0, 0, sc * (0.39 * snap - 0.065 * wind - 0.085 * hit));
    const span = sc * (young ? 0.89 : elder ? 0.87 : 0.75);
    body.scale.set(span, sc * (1 - 0.5 * fall), span * (young ? 0.91 : elder ? 0.95 : 0.89));
    body.rotation.set(-0.12 * hit + 0.14 * fall, walk ? 0.039 * sin(u) : 0, 0.19 * hit + 0.18 * fall);
    shellBase.rotation.x = (idle ? 0.026 : walk ? 0.048 : 0) * sin(u);
    const sway = idle ? sin(u) : walk ? sin(2 * u) : 0;
    head.position.set(
      0,
      0.451 + 0.017 * sway + 0.037 * wind - 0.112 * snap - 0.061 * hit - 0.226 * fall,
      (young ? 0.452 : 0.475) + 0.012 * sway + 0.204 * snap - 0.094 * wind - 0.117 * hit - 0.189 * fall,
    );
    bend.v2.copy(head.position).sub(neck.position);
    bend.v2.z += 0.04;
    bend.v1.set(0, bend.v2.y * 0.12, bend.v2.z * 0.61);
    collars.forEach((ring, i) => {
      bend.getPoint(i / 3, ring.position);
      const axis = bend.getPoint((i + 1) / 3).sub(ring.position);
      ring.scale.z = axis.length() / 0.12;
      ring.quaternion.setFromUnitVectors(forward, axis.normalize());
    });
    head.rotation.x = 0.072 + 0.036 * sway + 0.19 * fall - 0.21 * wind + 0.16 * hit;
    jaw.rotation.x = 0.113 + (idle ? 0.074 * sin(2 * u) : 0) + 0.84 * open - 0.108 * snap;
    for (const { arm, hand, pincer, s } of claws) {
      arm.rotation.set(
        -0.42 + (idle ? 0.099 * sin(u + s) : walk ? 0.11 * sin(u + s) : 0) - 0.51 * wind + 0.31 * fall,
        s * (0.13 * wind - 0.25 * snap),
        0,
      );
      hand.rotation.y = -s * (0.11 + 0.36 * snap);
      pincer.rotation.x = -0.34 + (idle ? 0.099 * sin(u + s) : 0) - 0.5 * open + 0.34 * snap;
    }
    for (const { s, d, p } of paddles) {
      const stroke = s * d * sin(u);
      p.rotation.set(
        walk ? 0.21 * stroke : 0,
        s * (walk ? 0.36 * stroke : 0),
        s * (fall * 0.57 + (walk ? 0.18 * Math.max(0, stroke) : 0)),
      );
    }
    groundRoot(root);
  }
  return {
    root,
    clips: bakeUndeadClips(
      root,
      pose,
      { Idle: 2.1, Walk: 1, Attack: impactCueMs * 0.002, Hit: 0.56, Death: 1.06 },
      true,
    ),
  };
}
