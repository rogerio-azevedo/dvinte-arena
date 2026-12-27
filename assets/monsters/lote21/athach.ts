import * as T from "three";
import { joint, sculpt, type Point } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

const sides = [-1, 1] as const;
const { PI, sin, cos } = Math;
const ease = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const pulse = (t: number, a: number, b: number, c: number) =>
  ease((t - a) / (b - a)) * ease((c - t) / (c - b));

export function buildAthach(cue: number) {
  const { rock, rod, box, curl, lit, loop, finish } = sculpt();
  const skin = 0x7f995d, light = 0xa8b874, shade = 0x4b693f, dark = 0x24332b;
  const pelt = 0x753c24, fur = 0xb46330, hide = 0x492728, strap = 0x392027;
  const brass = 0xd89441, iron = 0x343849, rim = 0x808898, spike = 0xccd4d6;
  const ivory = 0xffe5ab, hair = 0x342127, red = 0x9c2531, eye = lit(0xffbc28);
  const oval = (n: T.Group, c: number, p: Point, r: Point, rot: Point = [0, 0, 0]) =>
    rock(n, c, p, r, rot, true);
  const root = new T.Group();
  root.name = "Root";
  const hips = joint(root, "Hips");
  const chest = joint(hips, "Chest");
  oval(hips, hide, [0, 0, 0], [0.326, 0.193, 0.238]);
  oval(chest, pelt, [0, 0.283, 0], [0.379, 0.412, 0.279]);
  oval(chest, skin, [0, 0.483, 0.05], [0.461, 0.338, 0.271]);
  oval(chest, hide, [0, 0.552, -0.106], [0.458, 0.332, 0.253]);
  rod(hips, strap, [0, -0.02, 0], [0, 0.106, 0], 0.344, 0.339, 14);
  box(hips, brass, [0, 0.04, 0.333], [0.133, 0.092, 0.033]);
  box(hips, iron, [0, 0.04, 0.354], [0.08, 0.056, 0.017]);
  for (let i = 0; i < 14; i++) {
    const a = i * PI / 7;
    rod(hips, i % 2 ? hide : pelt, [0.281 * sin(a), -0.047, 0.24 * cos(a)],
      [0.373 * sin(a), -0.193 - 0.041 * cos(5 * a), 0.288 * cos(a)], 0.101, 0.018, 5);
    if (i) rock(hips, brass, [0.34 * sin(a), 0.04, 0.34 * cos(a)], [0.019, 0.019, 0.019]);
  }
  for (let i = -1; i <= 1; i++) {
    rod(hips, i ? 0x731b2b : red, [0.084 * i, -0.057, 0.297],
      [0.108 * i, -0.344 + 0.085 * Math.abs(i), 0.338], 0.08, 0.009, 5);
  }
  for (const s of sides) {
    oval(chest, skin, [s * 0.169, 0.511, 0.165], [0.218, 0.153, 0.151]);
    curl(chest, hide, [[0.318 * s, 0.66, -0.098], [0.286 * s, 0.669, 0.175],
      [s * 0.227, 0.451, 0.298], [0.141 * s, 0.217, 0.25]], [0.074, 0.064, 0.057, 0.05]);
    for (let i = 0; i < 3; i++) {
      rock(chest, brass, [s * (0.254 - i * 0.018), 0.552 - i * 0.056, 0.333 + 0.014 * i], [0.019, 0.019, 0.018]);
    }
    for (let i = 0; i < 5; i++) {
      rod(chest, [fur, pelt, hide][i % 3], [s * (0.101 + i * 0.054), 0.644, -0.056],
        [s * (0.198 + i * 0.083), 0.934 - 0.075 * i, -0.249], 0.132, 0.004, 5);
    }
  }

  // Split lower jaw, protruding tusks and a broken line of smaller teeth.
  const head = joint(chest, "Head", [0, 0.726, 0.226]);
  const jaw = joint(head, "Jaw", [0, -0.074, 0.021]);
  oval(head, skin, [0, 0.053, 0], [0.245, 0.247, 0.219]);
  oval(head, shade, [0, 0.075, -0.092], [0.251, 0.246, 0.174]);
  oval(head, light, [0, -0.03, 0.136], [0.174, 0.079, 0.102]);
  oval(head, 0x310f1e, [0, -0.082, 0.112], [0.172, 0.074, 0.124]);
  box(jaw, skin, [0, -0.055, 0.108], [0.344, 0.142, 0.246], [0, 0, 0], 0.057);
  oval(jaw, 0x551c29, [0, 0.018, 0.121], [0.145, 0.025, 0.101]);
  oval(jaw, light, [0, -0.073, 0.184], [0.137, 0.065, 0.078]);
  for (let i = -2; i <= 2; i++) {
    rod(head, ivory, [0.037 * i, -0.055, 0.226 - i * i * 0.004],
      [0.035 * i, -0.102 + 0.009 * sin(i), 0.238 - i * i * 0.004], 0.02, 0.003, 5);
  }
  oval(head, hair, [0, 0.237, -0.078], [0.207, 0.093, 0.174]);
  const knot = joint(head, "Topknot", [0, 0.286, -0.077]);
  rod(knot, brass, [0, 0, 0], [0, 0.071, -0.02], 0.072, 0.055);
  curl(knot, hair, [[0, 0.067, -0.02], [0.019, 0.126, -0.113], [0.072, 0.079, -0.253],
    [0.108, -0.039, -0.323]], [0.059, 0.094, 0.071, 0.003]);
  for (const s of sides) {
    oval(head, skin, [s * 0.151, -0.012, 0.084], [0.097, 0.088, 0.092]);
    rod(head, skin, [s * 0.179, 0.039, -0.01], [s * 0.384, 0.156, -0.084], 0.088, 0.001, 5);
    rod(head, 0x945040, [s * 0.229, 0.051, 0.037], [s * 0.339, 0.129, -0.04], 0.036, 0.002, 5);
    oval(head, dark, [s * 0.102, 0.068, 0.179], [0.089, 0.064, 0.05], [0, s * 0.33, 0]);
    oval(head, eye, [s * 0.104, 0.058, 0.204], [0.054, 0.031, 0.038], [0, s * 0.34, s * 0.31]);
    oval(head, dark, [s * 0.098, 0.056, 0.239], [0.011, 0.023, 0.009]);
    oval(head, shade, [s * 0.103, 0.127, 0.166], [0.131, 0.057, 0.068], [0, s * 0.32, s * 0.304]);
    curl(jaw, ivory, [[s * 0.122, -0.03, 0.186], [s * 0.15, 0.054, 0.237],
      [s * 0.165, s < 0 ? 0.151 : 0.12, 0.208]], [0.047, 0.034, 0.001]);
    for (let i = 0; i < 2; i++) {
      rod(head, hair, [s * 0.166, 0.188, -0.08 - i * 0.071], [s * 0.234, -0.079, -0.15 - i * 0.105], 0.08, 0.001, 5);
    }
  }
  loop(head, brass, [0.28, 0.024, 0.018], 0.053, 0.012);
  oval(head, skin, [0, 0.037, 0.205], [0.076, 0.088, 0.063]);
  oval(head, light, [0, 0.004, 0.24], [0.092, 0.042, 0.048]);
  for (const s of sides) rock(head, dark, [s * 0.044, -0.009, 0.275], [0.023, 0.014, 0.011]);
  for (let i = 0; i < 3; i++) {
    rod(head, 0xc0704e, [-0.057 - i * 0.029, 0.234, 0.121 - i * 0.008],
      [-0.108 - i * 0.028, 0.153, 0.207 - 0.021 * i], 0.009, 0.003, 5);
  }

  // A rigid spiked head on a wood haft. Each wrist carries its own weapon.
  function morningstar(hand: T.Group, side: string) {
    const mace = joint(hand, "Mace" + side);
    rod(mace, 0x844729, [0, -0.172, 0], [0, 0.478, 0], 0.032, 0.05);
    for (const y of [-0.145, 0.124, 0.319]) {
      rod(mace, brass, [0, y, 0], [0, y + 0.038, 0], 0.054, 0.054);
    }
    const ball = joint(mace, "Star" + side, [0, 0.47, 0]);
    oval(ball, iron, [0, 0, 0], [0.138, 0.153, 0.138]);
    rod(ball, rim, [0, -0.029, 0], [0, 0.029, 0], 0.143, 0.143, 10);
    for (let i = 0; i < 10; i++) {
      const a = PI * i / 5;
      const y = i % 2 ? 0.094 : -0.079;
      rod(ball, spike, [0.092 * sin(a), y * 0.48, 0.092 * cos(a)],
        [0.207 * sin(a), y, 0.207 * cos(a)], 0.046, 0.001, 5);
    }
    rod(ball, brass, [0, 0.124, 0], [0, 0.157, 0], 0.082, 0.057);
    rod(ball, spike, [0, 0.154, 0], [0, 0.265, 0], 0.056, 0.001, 6);
    return mace;
  }
  const arms = ([-1, 0, 1] as const).map((s) => {
    const side = s === 0 ? "Chest" : s < 0 ? "R" : "L";
    const arm = joint(chest, "Arm" + side, s ? [s * 0.437, 0.531, 0.05] : [0, 0.35, 0.297]);
    const elbow = joint(arm, "Elbow" + side, [s * 0.094, -0.306, 0]);
    const hand = joint(elbow, "Grip" + side, [0, 0, 0.348]);
    oval(arm, skin, [0, -0.035, 0], [0.176, 0.188, 0.178]);
    rod(arm, shade, [0, -0.086, 0], [s * 0.094, -0.319, 0], 0.137, 0.096);
    oval(arm, skin, [s * 0.053, -0.169, 0.05], [0.127, 0.156, 0.107], [0, 0, s * 0.255]);
    if (s === -1) {
      oval(arm, hide, [0, 0.044, 0], [0.244, 0.161, 0.22]);
      for (let i = 0; i < 9; i++) {
        const a = i * PI * 2 / 9;
        rod(arm, i % 2 ? fur : pelt, [sin(a) * 0.161, 0.091, cos(a) * 0.129],
          [sin(a) * 0.244, -0.137 + 0.034 * cos(3 * a), cos(a) * 0.217], 0.085, 0.001, 5);
      }
      oval(arm, iron, [0, 0.116, 0], [0.219, 0.125, 0.196]);
      for (const i of [-1, 0, 1]) {
        rod(arm, ivory, [-0.094, 0.17, i * 0.09], [-0.178, 0.344 - 0.058 * Math.abs(i), i * 0.167], 0.049, 0.002, 6);
      }
    } else if (s) {
      for (let i = 0; i < 3; i++) {
        rod(arm, red, [0.141, 0.047 - i * 0.038, 0.093],
          [0.07, -0.026 - i * 0.038, 0.175], 0.019, 0.008, 5);
      }
    }
    oval(elbow, shade, [0, 0, 0], [0.113, 0.111, 0.123]);
    oval(elbow, skin, [0, 0, 0.105], [0.129, 0.126, 0.161]);
    rod(elbow, s ? hide : red, [0, 0, 0.131], [0, 0, 0.286], 0.127, 0.09);
    for (const z of [0.136, 0.251]) {
      rod(elbow, s ? rim : brass, [0, 0, z], [0, 0, z + 0.026], 0.161 - z * 0.22, 0.157 - z * 0.22);
    }
    oval(hand, skin, [0, 0, -0.015], [0.102, 0.105, 0.087]);
    for (let i = -1; i <= 1; i++) {
      oval(hand, light, [0, i * 0.053, 0.04], [0.085, 0.035, 0.053]);
    }
    oval(hand, skin, [-(s || 1) * 0.067, 0.049, 0.022], [0.046, 0.069, 0.048], [-0.61, 0, 0]);
    const mace = morningstar(hand, side);
    return { s, arm, elbow, hand, mace };
  });

  const legs = sides.map((s) => {
    const side = s < 0 ? "R" : "L";
    const thigh = joint(hips, "Thigh" + side, [s * 0.177, -0.018, 0]);
    const shin = joint(thigh, "Knee" + side, [s * 0.066, -0.316, 0.098]);
    const foot = joint(shin, "Boot" + side, [0, -0.302, -0.095]);
    oval(thigh, hide, [s * 0.034, -0.153, 0.044], [0.162, 0.227, 0.168], [-0.299, 0, s * 0.193]);
    oval(shin, pelt, [0, 0, 0], [0.136, 0.119, 0.142]);
    rock(shin, iron, [0, 0, 0.094], [0.125, 0.13, 0.08]);
    rod(shin, strap, [0, -0.028, 0], [0, -0.32, -0.097], 0.128, 0.096);
    for (const y of [-0.117, -0.209]) {
      rod(shin, fur, [0, y, y * 0.31], [0, y - 0.042, y * 0.31 - 0.013], 0.14 + y * 0.11, 0.135 + y * 0.11);
    }
    box(foot, dark, [0, -0.063, 0.052], [0.279, 0.059, 0.379]);
    oval(foot, hide, [0, -0.005, 0.045], [0.149, 0.107, 0.19]);
    box(foot, iron, [0, -0.006, 0.168], [0.269, 0.103, 0.157]);
    return { s, thigh, shin, foot };
  });
  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const walking = name === "Walk", attack = name === "Attack";
    const u = walking || name === "Idle" ? 2 * PI * t : 0;
    const breath = name === "Idle" ? sin(u) : 0;
    const sway = walking ? sin(u) : 0;
    const load = attack ? pulse(t, 0, 0.263, 0.5) : 0;
    const strike = attack ? pulse(t, 0.269, 0.5, 0.915) : 0;
    const follow = attack ? pulse(t, 0.5, 0.67, 1) : 0;
    const hit = name === "Hit" ? pulse(t, 0, 0.29, 1) : 0;
    const fall = name === "Death" ? ease((t - 0.144) / 0.714) : 0;
    hips.position.set(0.06 * sway, 0, 0.102 * strike);
    chest.position.set(0, 0.026 * breath - 0.055 * load, 0.101 * strike - 0.064 * hit);
    chest.rotation.set(0.085 - 0.134 * load + 0.243 * strike - 0.32 * hit - 1.639 * fall,
      0.088 * sway - 0.261 * load + 0.219 * follow, 0.14 * hit - 0.13 * fall);
    head.rotation.set(-0.051 + 0.039 * breath - 0.154 * strike + 0.213 * fall, 0.112 * sin(u) + 0.189 * load, -0.104 * hit);
    jaw.rotation.x = 0.096 + 0.069 * breath + 0.385 * load + 0.171 * strike + 0.26 * hit + 0.216 * fall;
    knot.rotation.x = 0.125 * sin(u) - 0.311 * strike + 0.339 * hit + 1.17 * fall;
    for (const { s, arm, elbow, hand, mace } of arms) {
      const swing = walking ? s * cos(u) : 0;
      if (s === 0) {
        arm.rotation.set(-0.203 - 0.053 * breath + 0.441 * load - 1.637 * strike + 0.175 * hit, 0, 0.255 * (1 - strike) + 0.349 * follow - 1.038 * fall);
        elbow.rotation.x = 0.084 + 0.305 * load + 1.428 * strike + 1.323 * fall;
        hand.rotation.x = -0.171 * breath;
        mace.rotation.set(1.27 - 0.471 * load + 0.301 * strike + 1.041 * fall, 0, 0.992 * (1 - strike) + 0.54 * follow - 0.853 * fall);
      } else {
        arm.rotation.set(-0.063 + 0.282 * swing - 0.148 * load + 0.272 * strike - 0.33 * hit,
          s * 0.119, s * (0.315 + 0.201 * load + 0.247 * strike + 0.919 * fall));
        elbow.rotation.x = 0.218 * s + 0.079 * breath + 0.173 * swing + 0.296 * strike + 1.19 * fall;
        hand.rotation.x = -0.173 * swing;
        mace.rotation.set((s < 0 ? 0.224 : 1.001) - 0.241 * load + 0.413 * hit + 0.051 * fall, 0, -s * (0.256 + 0.24 * strike + 1.273 * fall));
      }
    }
    for (const { s, thigh, shin, foot } of legs) {
      const stride = walking ? s * cos(u) : 0;
      const lift = Math.max(s * sway, 0);
      thigh.rotation.set(-0.381 * stride - 0.397 * lift - 0.17 * load - 1.376 * fall, 0, s * (0.112 + 0.358 * fall));
      shin.rotation.x = 0.701 * lift + 0.282 * load + 0.217 * fall;
      foot.rotation.x = -thigh.rotation.x - shin.rotation.x - 0.98 * fall;
    }
    root.updateMatrixWorld(true);
    hips.position.y = -new T.Box3().setFromObject(root, true).min.y;
  }
  const clips = bakeUndeadClips(root, pose, {
    Idle: 2.6, Walk: 1.06, Attack: cue / 500, Hit: 0.52, Death: 1.4,
  }, true);
  return { root, clips };
}
