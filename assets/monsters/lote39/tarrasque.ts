import * as T from "three";
import { joint, sculpt } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

const sides = [-1, 1] as const;
const { sin, cos, PI } = Math;
const ease = (x: number) => T.MathUtils.smoothstep(x, 0, 1);
const pulse = (t: number, a: number, b: number, c: number) =>
  ease((t - a) / (b - a)) * ease((c - t) / (c - b));

export function buildTarrasque(impactCueMs: number) {
  const { rock, rod, curl, box, lit, finish } = sculpt();
  const hide = 0xa94c2a, shadow = 0x6f3024, ridge = 0xd17737, belly = 0xf0b967;
  const shell = 0x273442, edge = 0x55606a, cleft = 0x171a24, bronze = 0xb9743c;
  const ivory = 0xffe5ae, horn = 0xd69650, mouth = 0x380f20, eye = lit(0xffb217);
  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.86, 0]);
  const chest = joint(body, "Mantle");
  rock(body, shadow, [0, 0, -0.09], [0.46, 0.39, 0.51], [0, 0, 0], true);
  rock(chest, hide, [0, 0.22, 0.16], [0.57, 0.52, 0.62], [-0.36, 0, 0], true);
  for (let i = 0; i < 6; i++) {
    const w = 0.26 + 0.115 * sin(i * 0.56);
    rock(body, i % 2 ? 0xda8c47 : belly, [0, -0.22 + i * 0.109, 0.26 + i * 0.069],
      [w, 0.116, 0.16], [-0.46, 0, 0], true);
  }

  // Interlocking transverse scutes with an exposed ochre lip and three rows of swept spines.
  const back = joint(chest, "Carapace");
  rock(back, cleft, [0, 0.39, -0.06], [0.624, 0.51, 0.75], [-0.35, 0, 0], true);
  for (const [z, y, w, tilt, spike] of [
    [0.4, 0.699, 0.52, 0.22, 0.24], [0.18, 0.737, 0.63, -0.08, 0.46],
    [-0.08, 0.686, 0.66, -0.32, 0.425], [-0.32, 0.564, 0.606, -0.55, 0.35],
    [-0.52, 0.393, 0.49, -0.78, 0.285], [-0.643, 0.2, 0.35, -0.99, 0.21],
  ]) {
    rock(back, bronze, [0, y - 0.055, z - 0.025], [w, 0.229, 0.213], [tilt, 0, 0]);
    rock(back, shell, [0, y, z], [w * 1.02, 0.214, 0.226], [tilt, 0, 0]);
    rod(back, edge, [0, y + 0.1, z], [0, y + 0.21, z - 0.06], 0.157, 0.105, 6);
    rod(back, horn, [0, y + 0.19, z - 0.05], [0, y + 0.16 + spike * 0.66, z - spike * 0.48], 0.099, 0.055, 6);
    rod(back, ivory, [0, y + 0.16 + spike * 0.66, z - spike * 0.48], [0, y + 0.16 + spike, z - spike * 0.94], 0.056, 0.002, 6);
    for (const s of sides) {
      const x = w * 0.68 * s;
      rock(back, edge, [x, y - 0.078, z], [0.24, 0.137, 0.213], [tilt, 0, -s * 0.64]);
      rock(back, shell, [x, y - 0.101, z + 0.028], [0.262, 0.149, 0.21], [tilt, 0, -s * 0.64]);
      rod(back, bronze, [x, y - 0.046, z], [x + s * 0.093, y + 0.063, z - 0.08], 0.129, 0.081, 6);
      rod(back, ivory, [x + s * 0.089, y + 0.06, z - 0.075],
        [x + s * (0.12 + spike * 0.45), y + spike * 0.56, z - spike * 0.8], 0.084, 0.002, 6);
    }
  }
  const neck = joint(chest, "Neck", [0, 0.395, 0.4]);
  rock(neck, shadow, [0, 0, 0.151], [0.38, 0.36, 0.38], [0, 0, 0], true);
  const head = joint(neck, "Head", [0, 0.02, 0.333]);
  const jaw = joint(head, "Jaw", [0, -0.09, 0.028]);
  rock(head, hide, [0, 0.064, 0.103], [0.394, 0.306, 0.345], [0, 0, 0], true);
  box(head, hide, [0, 0.026, 0.342], [0.545, 0.208, 0.4], [0.06, 0, 0], 0.078);
  rock(head, ridge, [0, 0.117, 0.367], [0.173, 0.088, 0.221], [0.12, 0, 0]);
  rock(head, shell, [0, 0.275, 0.145], [0.297, 0.126, 0.313], [0.42, 0, 0]);
  rock(head, bronze, [0, 0.25, 0.266], [0.104, 0.093, 0.222], [0.63, 0, 0]);
  box(head, mouth, [0, -0.076, 0.312], [0.519, 0.05, 0.424]);
  box(jaw, shadow, [0, -0.081, 0.25], [0.526, 0.163, 0.482], [-0.022, 0, 0], 0.07);
  box(jaw, mouth, [0, -0.01, 0.253], [0.484, 0.044, 0.422]);
  rock(jaw, 0xb53742, [0, 0.012, 0.249], [0.147, 0.041, 0.2], [0, 0, 0], true);
  rock(jaw, ridge, [0, -0.13, 0.38], [0.241, 0.089, 0.142]);
  for (const s of sides) {
    rock(head, ridge, [s * 0.306, 0.014, 0.128], [0.143, 0.17, 0.215], [0.22, s * -0.24, 0]);
    rock(head, cleft, [s * 0.245, 0.127, 0.297], [0.128, 0.085, 0.081], [0, s * 0.54, s * 0.27]);
    rock(head, eye, [s * 0.265, 0.125, 0.334], [0.083, 0.046, 0.062], [0, s * 0.55, s * 0.28], true);
    rock(head, cleft, [s * 0.289, 0.123, 0.384], [0.013, 0.043, 0.014]);
    rock(head, ridge, [s * 0.243, 0.218, 0.298], [0.203, 0.078, 0.124], [0, s * 0.415, s * 0.399]);
    rock(head, shadow, [s * 0.156, 0.04, 0.527], [0.082, 0.065, 0.041]);
    rock(head, cleft, [s * 0.155, 0.048, 0.557], [0.05, 0.032, 0.016], [0, 0, -s * 0.26]);
    // Forward-curved paired horns, broad at the temples and pale at the tips.
    rock(head, shell, [s * 0.291, 0.255, 0.067], [0.192, 0.198, 0.211]);
    curl(head, horn, [[s * 0.306, 0.242, 0.072], [s * 0.46, 0.38, 0.14], [s * 0.52, 0.493, 0.277]], [0.16, 0.122, 0.086]);
    curl(head, ivory, [[s * 0.517, 0.486, 0.268], [s * 0.544, 0.578, 0.443], [s * 0.5, 0.64, 0.671]], [0.089, 0.056, 0.001]);
    for (let i = 0; i < 3; i++) {
      rod(head, i === 0 ? horn : bronze, [s * 0.344, 0.095 - i * 0.1, 0.088],
        [s * (0.598 - i * 0.041), 0.133 - i * 0.158, -0.131], 0.089, 0.002, 6);
      rod(head, ivory, [s * (0.04 + i * 0.075), -0.056, 0.513], [s * (0.04 + i * 0.075), -0.138, 0.519], 0.037, 0.002, 6);
      rod(jaw, ivory, [s * (0.035 + i * 0.07), -0.041, 0.468], [s * (0.035 + i * 0.07), 0.039, 0.484], 0.033, 0.002, 6);
    }
    for (let i = 0; i < 5; i++) {
      const z = 0.137 + i * 0.076;
      rod(head, ivory, [s * 0.245, -0.047, z], [s * 0.254, i === 4 ? -0.233 : -0.163, z - 0.019], i === 4 ? 0.052 : 0.037, 0.002, 6);
      rod(jaw, ivory, [s * 0.226, -0.032, z - 0.013], [s * 0.231, 0.065, z + 0.006], 0.034, 0.001, 6);
    }
    curl(jaw, ivory, [[s * 0.228, -0.104, 0.431], [s * 0.263, -0.024, 0.48], [s * 0.288, 0.074, 0.495]], [0.06, 0.039, 0.002]);
  }

  const tail: T.Group[] = [];
  for (let i = 0; i < 5; i++) {
    const seg = joint(tail[i - 1] ?? body, "Tail" + i, i ? [0, 0, -0.263] : [0, 0, -0.364]);
    tail.push(seg);
    const r = 0.272 - i * 0.045;
    rod(seg, hide, [0, 0, 0.052], [0, 0, -0.296], r, r - 0.046, 9);
    rock(seg, shell, [0, r * 0.58, -0.12], [r * 1.07, r * 0.69, 0.24]);
    rod(seg, horn, [0, r, -0.13], [0, r * 1.4 + 0.086, -0.313], 0.09 - 0.01 * i, 0.002, 6);
    for (const s of sides) {
      rod(seg, ivory, [r * s * 0.68, 0, -0.106], [s * (r + 0.12), 0.01, -0.29], 0.07, 0.001, 6);
    }
  }
  rod(tail[4], ivory, [0, 0, -0.19], [0, 0.053, -0.49], 0.084, 0.002, 6);

  const limbs = sides.map((s) => {
    const side = s === 1 ? "L" : "R";
    const arm = joint(chest, "Arm" + side, [s * 0.506, 0.262, 0.26]);
    rock(arm, hide, [s * 0.061, -0.127, -0.014], [0.218, 0.319, 0.206], [0.23, 0, 0.18 * s], true);
    rock(arm, shell, [s * 0.061, 0.012, 0], [0.251, 0.206, 0.266], [0, 0, -0.6 * s], true);
    for (let i = 0; i < 3; i++) {
      rod(arm, horn, [s * 0.19, 0.073, 0.127 - i * 0.127],
        [s * (0.343 + i * 0.041), 0.193, 0.092 - i * 0.22], 0.077, 0.001, 6);
    }
    const elbow = joint(arm, "Elbow" + side, [s * 0.117, -0.342, -0.091]);
    rod(elbow, hide, [0, 0, 0], [0, -0.31, 0.297], 0.166, 0.121);
    rock(elbow, shadow, [s * 0.055, -0.104, 0.104], [0.147, 0.251, 0.169], [-0.73, 0, 0], true);
    for (let i = 0; i < 2; i++) {
      rock(elbow, shell, [s * 0.118, -0.057 - i * 0.127, 0.078 + i * 0.127], [0.11, 0.144, 0.157]);
      rod(elbow, horn, [s * 0.132, -i * 0.137, i * 0.127], [s * 0.245, 0.096 - i * 0.133, -0.17 + i * 0.127], 0.09, 0.003, 6);
    }
    const hand = joint(elbow, "Hand" + side, [0, -0.321, 0.293]);
    rock(hand, hide, [0, -0.032, 0.042], [0.165, 0.158, 0.144], [0, 0, 0], true);
    const thigh = joint(body, "Thigh" + side, [s * 0.349, 0, -0.084]);
    rock(thigh, hide, [0, -0.16, 0.079], [0.274, 0.393, 0.326], [-0.42, 0, 0], true);
    rock(thigh, shadow, [s * 0.151, -0.078, -0.004], [0.165, 0.29, 0.245], [-0.42, 0, 0], true);
    for (let i = 0; i < 3; i++) {
      rock(thigh, i === 0 ? edge : shell, [s * 0.264, 0.059 - i * 0.118, -0.057 + i * 0.062],
        [0.095, 0.106, 0.189], [0.28, 0, 0]);
    }
    const shin = joint(thigh, "Shin" + side, [0, -0.358, 0.199]);
    rod(shin, shadow, [0, 0, 0], [0, -0.353, -0.232], 0.193, 0.135);
    rock(shin, ridge, [0, -0.002, 0.037], [0.191, 0.185, 0.178]);
    rock(shin, hide, [0, -0.214, -0.183], [0.179, 0.201, 0.172]);
    const foot = joint(shin, "Foot" + side, [0, -0.353, -0.232]);
    rock(foot, shadow, [0, -0.02, 0.091], [0.229, 0.14, 0.293], [0, 0, 0], true);
    for (const k of [-1, 0, 1]) {
      const x = k * 0.136, z = 0.279 - Math.abs(k) * 0.052;
      rock(foot, hide, [x, -0.039, z], [0.105, 0.105, 0.156]);
      rod(foot, ivory, [x, -0.046, z + 0.04], [x * 1.26, -0.142, z + 0.218], 0.078, 0.002, 7);
      const dx = k * 0.104;
      rock(hand, shadow, [dx, -0.086, 0.1], [0.078, 0.118, 0.093]);
      curl(hand, ivory, [[dx, -0.093, 0.143], [dx * 1.16, -0.184, 0.188],
        [dx * 1.22, -0.283 + 0.036 * Math.abs(k), 0.175]], [0.061, 0.04, 0.001]);
    }
    return { s, arm, elbow, hand, thigh, shin, foot };
  });
  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const walk = name === "Walk", idle = name === "Idle";
    const u = (walk || idle) ? t * 2 * PI : 0;
    const breath = idle ? sin(u) : 0;
    const load = name === "Attack" ? pulse(t, 0, 0.234, 0.474) : 0;
    const bite = name === "Attack" ? pulse(t, 0.263, 0.5, 0.94) : 0;
    const gape = name === "Attack" ? pulse(t, 0, 0.333, 0.5) : 0;
    const hit = name === "Hit" ? pulse(t, 0, 0.29, 1) : 0;
    const fall = name === "Death" ? ease((t - 0.14) / 0.68) : 0;
    const drop = name === "Death" ? pulse(t, 0.49, 0.78, 1) : 0;
    const sway = walk ? sin(u) : 0;
    body.position.set(0.054 * sway, 0.86, -0.053 * load + 0.114 * bite);
    back.position.y = -0.166 * fall;
    chest.rotation.set(0.022 * breath - 0.17 * load + 0.18 * bite - 0.156 * hit + 0.184 * fall, 0.085 * sway, -0.123 * hit + 0.14 * fall);
    chest.position.set(0, 0.021 * breath - 0.047 * load - 0.178 * fall - 0.025 * drop, -0.091 * load + 0.185 * bite - 0.073 * hit);
    neck.rotation.set(-0.08 * load + 0.113 * bite + 0.04 * fall, idle ? 0.077 * sin(u) : -0.114 * sway, hit * 0.17);
    neck.position.z = 0.4 + 0.163 * bite;
    head.rotation.set(0.065 + breath * 0.04 - 0.145 * gape - 0.189 * bite + 0.066 * fall, -0.142 * hit, 0.123 * fall);
    jaw.rotation.x = 0.176 + 0.046 * breath + 0.835 * gape - 0.169 * bite + 0.286 * hit + 0.125 * fall;
    tail.forEach((seg, i) => {
      seg.rotation.set((i === 0 ? -0.31 : i === 1 ? -0.155 : 0.207) * (1 - 0.18 * fall)
        + 0.046 * bite + 0.021 * breath, 0.103 + 0.032 * i + (idle || walk ? sin(u - i * 0.64) * (walk ? 0.083 : 0.045) : 0) + 0.066 * hit, 0);
    });
    for (const { s, arm, elbow, hand, thigh, shin, foot } of limbs) {
      const stride = walk ? s * cos(u) : 0;
      const lift = Math.max(0, s * sway);
      arm.rotation.set(0.252 * stride + 0.354 * load - 0.56 * bite - 0.29 * hit - 0.71 * fall, 0, s * (0.08 + 0.42 * gape + 0.51 * fall));
      elbow.rotation.x = -0.09 - 0.17 * breath - 0.17 * gape + 0.16 * bite - 0.208 * fall;
      hand.rotation.x = 0.091 * breath + 0.314 * bite;
      thigh.rotation.set(-0.39 * stride - 0.337 * lift - 0.698 * fall + 0.168 * bite, 0, s * 0.451 * fall);
      shin.rotation.x = 0.64 * lift + 1.192 * fall;
      foot.rotation.x = -thigh.rotation.x - shin.rotation.x;
    }
    root.updateMatrixWorld(true);
    body.position.y -= new T.Box3().setFromObject(root, true).min.y;
  }
  const clips = bakeUndeadClips(root, pose, {
    Idle: 2.15, Walk: 0.98, Attack: impactCueMs / 500, Hit: 0.58, Death: 1.12,
  }, true);
  return { root, clips };
}
