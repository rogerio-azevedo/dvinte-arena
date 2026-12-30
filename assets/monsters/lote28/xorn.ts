import * as T from "three";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
}

export interface XornConfig {
  scale: number;
  stoneCol: number;
  stoneDark: number;
  gemCol: number;
  eyeCol: number;
}

export function buildXorn(impactCueMs: number, cfg: XornConfig) {
  const { rock, rod, lit, curl, finish } = sculpt();
  const { scale: sc, stoneCol: stone, stoneDark: dark } = cfg;
  const young = sc < 1,
    elder = sc > 1.3;
  const bright = lit(cfg.gemCol),
    eye = lit(cfg.eyeCol),
    ink = 0x17151c;
  const edge = elder ? 0x777a80 : young ? 0xb6a694 : 0xad885e;
  const crystal = elder ? 0x118468 : young ? 0x3487ae : 0xc46a10;
  const bone = 0xffe5b3;
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body");
  const torso = joint(body, "Torso", [0, 0.33, 0]);
  const maw = joint(torso, "Maw", [0, 0.63, 0]);
  joint(maw, "Contact", [0, 0.16, 0]);
  const radius = young ? 0.285 : elder ? 0.34 : 0.312;
  rock(torso, dark, [0, 0.32, 0], [radius, 0.397, radius], [0, 0, 0], true);
  rock(torso, ink, [0, 0.1, 0], [0.25, 0.172, 0.25]);
  rock(maw, 0x30121d, [0, 0.005, 0], [0.265, 0.077, 0.265]);
  rock(maw, 0x140b14, [0, 0.055, 0], [0.187, 0.046, 0.187]);
  function shard(parent: T.Group, p: Point, h: number, angle: number) {
    const [x, y, z] = p;
    const tip: Point = [x, y + h * cos(angle), z + h * sin(angle)];
    const jointPoint: Point = [x, y + 0.72 * h * cos(angle), z + 0.72 * h * sin(angle)];
    rod(parent, crystal, p, jointPoint, 0.04, 0.031, 5);
    rod(parent, bright, jointPoint, tip, 0.032, 0.001, 5);
  }
  // Radial sectors alternate an eye and supporting foot with an excavating arm.
  const sectors = Array.from({ length: 3 }, (_, i) => {
    const a = (i * 2 * PI) / 3;
    const face = joint(torso, "Facet_" + i);
    face.rotation.y = a;
    const lip = joint(maw, "Bite_" + i);
    lip.rotation.y = a;
    const jaw = joint(lip, "Jaw_" + i, [0, 0, 0.17]);
    for (let j = -2; j <= 2; j++) {
      const theta = (j * PI * 2) / 15;
      const x = sin(theta),
        z = cos(theta);
      const r = 0.227;
      rock(jaw, j % 2 ? stone : edge, [x * r, 0, z * r - 0.17], [0.067, 0.084, 0.083], [0, theta, 0.12 * j]);
      rock(jaw, 0x853c39, [x * 0.192, 0.054, z * 0.192 - 0.17], [0.058, 0.049, 0.051]);
      const tipY = j === 0 ? 0.215 : j % 2 ? 0.14 : 0.175;
      rod(
        jaw,
        bone,
        [x * 0.19, 0.072, z * 0.19 - 0.17],
        [x * 0.115, tipY, z * 0.115 - 0.17],
        j === 0 ? 0.049 : 0.038,
        0.002,
        6,
      );
    }
    for (let row = 0; row < 3; row++) {
      for (let j = -1; j <= 1; j++) {
        const angle = j * 0.62 + 0.09 * (row % 2);
        const r = radius - (row === 0 ? 0.07 : 0.028);
        rock(
          face,
          (row + j) % 2 ? stone : edge,
          [sin(angle) * r, 0.083 + 0.126 * row, cos(angle) * r],
          [0.118, 0.095, 0.077],
          [0.18, angle, 0.13 * j],
        );
      }
    }
    const socket = joint(face, "Eye_" + i, [0, 0.445, radius - 0.012]);
    if (young) socket.scale.setScalar(1.12);
    rock(socket, ink, [0, 0, 0], [0.139, 0.104, 0.075]);
    rock(socket, eye, [0, 0, 0.048], [0.091, 0.074, 0.049], [0, 0, 0], true);
    rock(socket, ink, [0, 0, 0.094], [0.026, 0.063, 0.023]);
    rock(socket, 0xfff9da, [0.022, 0.029, 0.103], [0.012, 0.013, 0.009]);
    for (const s of [-1, 1]) {
      rock(face, edge, [0.074 * s, 0.527, radius + 0.02], [0.11, 0.043, 0.071], [0, s * 0.25, 0.26 * s]);
      rock(face, stone, [0.127 * s, 0.407, radius - 0.022], [0.061, 0.101, 0.08], [0.3, s * 0.5, 0.48 * s]);
      rod(
        face,
        bright,
        [s * 0.042, 0.262, radius + 0.042],
        [s * 0.118, 0.188, radius + 0.028],
        0.011,
        0.005,
        5,
      );
    }
    rock(face, crystal, [0, 0.261, radius + 0.034], [0.058, 0.082, 0.04]);
    rock(face, bright, [0, 0.267, radius + 0.058], [0.029, 0.053, 0.026]);
    const shoulder = joint(torso, "Shoulder_" + i);
    shoulder.rotation.y = a + PI / 3;
    const arm = joint(shoulder, "Arm_" + i, [0, 0.381, radius - 0.054]);
    rock(arm, stone, [0, -0.026, 0.065], [0.146, 0.158, 0.128]);
    rock(arm, edge, [0, 0.086, 0.087], [0.132, 0.078, 0.126]);
    for (let j = -(elder ? 2 : young ? 0 : 1); j <= (elder ? 2 : young ? 0 : 1); j++)
      shard(
        arm,
        [j * 0.041, 0.117 - 0.016 * Math.abs(j), 0.094],
        (elder ? 0.32 : young ? 0.115 : 0.175) - 0.065 * Math.abs(j),
        0.24 + 0.12 * Math.abs(j),
      );
    rod(arm, dark, [0, 0, 0.068], [0, -0.225, 0.153], 0.087, 0.068, 7);
    const claw = joint(arm, "Claw_" + i, [0, -0.196, 0.146]);
    rock(claw, stone, [0, -0.084, 0.005], [0.11, 0.152, 0.103]);
    rock(claw, edge, [0, -0.095, 0.062], [0.099, 0.095, 0.063]);
    if (elder) shard(claw, [0, -0.067, 0.091], 0.109, 0.78);
    for (const j of [-1, 0, 1]) {
      const x = 0.064 * j;
      rock(claw, dark, [x, -0.174, 0.027], [0.046, 0.067, 0.06]);
      curl(
        claw,
        bone,
        [
          [x, -0.183, 0.046],
          [x * 1.12, -0.261, 0.082],
          [x, -0.315 + 0.028 * Math.abs(j), 0.036],
        ],
        [0.036, 0.024, 0.002],
      );
    }
    const foot = joint(body, "Leg_" + i, [sin(a) * 0.18, 0.31, cos(a) * 0.18]);
    foot.rotation.y = a;
    rod(foot, dark, [0, 0.055, 0], [0, -0.244, 0.079], 0.109, 0.089, 7);
    rock(foot, stone, [0, -0.088, 0.077], [0.13, 0.139, 0.127]);
    rock(foot, edge, [0, -0.115, 0.159], [0.103, 0.077, 0.057]);
    rock(foot, stone, [0, -0.235, 0.109], [0.142, 0.082, 0.144]);
    for (const j of [-1, 0, 1])
      rod(
        foot,
        bone,
        [j * 0.066, -0.247, 0.172],
        [j * 0.094, -0.294, 0.28 - 0.023 * Math.abs(j)],
        0.052,
        0.008,
        5,
      );
    return { arm, foot, claw, jaw, socket, a };
  });
  finish();
  optimizeBipedGeometry(root);
  function pose(name: string, t: number) {
    const walk = name === "Walk",
      idle = name === "Idle",
      attack = name === "Attack";
    const phase = t * 2 * PI;
    const load = attack ? bell(t, 0, 0.235, 0.46) : 0;
    const snap = attack ? bell(t, 0.25, 0.5, 0.89) : 0;
    const gape = attack ? bell(t, 0.04, 0.32, 0.5) : 0;
    const hit = name === "Hit" ? bell(t, 0, 0.29, 1) : 0;
    const fall = name === "Death" ? smooth(t / 0.88) : 0;
    body.scale.set(sc, sc * (1 - 0.48 * fall), sc);
    body.position.set(0, 0, 0);
    torso.position.set(
      0,
      0.33 + (idle ? 0.015 * sin(phase) : walk ? 0.019 * sin(phase * 3) : 0) - 0.07 * load - 0.07 * fall,
      0.24 * snap - 0.056 * load - 0.065 * hit,
    );
    torso.rotation.set(
      0.81 * snap - 0.14 * load - 0.32 * hit + 0.27 * fall,
      walk ? 0.086 * sin(phase) : 0,
      0.19 * hit,
    );
    maw.rotation.x = 0.13 + 0.31 * snap;
    for (const { arm, foot, claw, jaw, socket, a } of sectors) {
      const step = walk ? sin(phase + a) : 0;
      foot.position.set(
        sin(a) * 0.18,
        0.31 + 0.079 * Math.max(0, step),
        cos(a) * 0.18 + (walk ? 0.074 * cos(phase + a) : 0),
      );
      arm.rotation.x =
        (young ? -0.245 : elder ? -0.26 : -0.026) +
        (idle ? 0.044 * sin(phase + a) : 0.065 * step) -
        0.64 * load -
        0.68 * snap +
        0.24 * hit +
        0.15 * fall;
      claw.rotation.x = -0.066 + 0.09 * step - 0.21 * load - 0.47 * snap + 0.35 * fall;
      jaw.rotation.x = (idle ? 0.077 * sin(phase) : 0) + 0.53 * gape - 0.57 * snap - 0.48 * fall + 0.21 * hit;
      socket.scale.y =
        (young ? 1.12 : 1) * (1 - 0.92 * fall - 0.53 * hit - (idle ? 0.56 * bell(t, 0.72, 0.76, 0.8) : 0));
    }
    groundRoot(root);
  }
  return {
    root,
    clips: bakeUndeadClips(
      root,
      pose,
      { Idle: 2.2, Walk: 1, Attack: impactCueMs * 0.002, Hit: 0.56, Death: 1.08 },
      true,
    ),
  };
}
