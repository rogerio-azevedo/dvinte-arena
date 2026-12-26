import * as T from "three";
import { joint, sculpt, type Point } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { buildWolfRig } from "./rig";
import { coats } from "./variants";

const { sin, cos, PI } = Math;
const ease = (x: number) => T.MathUtils.smoothstep(x, 0, 1);
const pulse = (t: number, a: number, b: number, c: number) =>
  ease((t - a) / (b - a)) * ease((c - t) / (c - b));

export function buildHybrid(form: "lycan" | "lord", cue: number) {
  const lord = form === "lord";
  const [fur, dark, shade, ash, bib] = coats[form];
  const claw = 0xffefd0, leather = 0x593228, trim = lord ? 0xd19352 : 0xb18d5b;
  const cloth = lord ? 0x9d163d : 0x345c50;
  const { rock, rod, box, curl, finish } = sculpt();
  const oval = (n: T.Group, color: number, pos: Point, size: Point, rot: Point = [0, 0, 0]) =>
    rock(n, color, pos, size, rot, true);
  const root = new T.Group();
  root.name = "Root";
  const hip = joint(root, "Pelvis");
  const torso = joint(hip, "Spine", [0, 0.038, 0]);
  const width = lord ? 0.349 : 0.283;
  oval(hip, shade, [0, 0, 0], [0.214, 0.151, 0.181]);
  oval(torso, fur, [0, 0.174, 0.04], [width * 0.74, 0.271, 0.184], [0.22, 0, 0]);
  oval(torso, fur, [0, 0.346, 0.095], [width * 1.118, 0.262, 0.234], [0.35, 0, 0]);
  oval(torso, dark, [0, 0.464, 0.016], [width * 1.037, lord ? 0.277 : 0.209, 0.254]);
  oval(torso, ash, [0, 0.32, 0.216], [width * 0.774, 0.195, 0.133]);
  oval(torso, bib, [0, 0.463, 0.234], [0.199, 0.188, 0.152]);
  for (let i = -2; i <= 2; i++) {
    const k = Math.abs(i);
    rod(torso, k === 2 ? ash : bib, [i * 0.071, 0.387, 0.277],
      [i * 0.079, 0.102 + k * 0.064, 0.266 + 0.016 * k], 0.104 - 0.01 * k, 0.002, 5);
    rod(torso, k % 2 ? dark : fur, [i * 0.083, 0.533, 0.036],
      [i * 0.134, (lord ? 0.861 : 0.714) - k * 0.068, -0.172], 0.122, 0.003, 5);
  }
  // Torn remnants of the human clothing below the waist.
  rod(hip, leather, [0, -0.019, 0], [0, 0.063, 0], 0.222, 0.222, 12);
  box(hip, trim, [0, 0.026, 0.221], [0.103, 0.071, 0.021]);
  box(hip, leather, [0, 0.026, 0.232], [0.057, 0.034, 0.012]);
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.056;
    rod(hip, i % 2 ? cloth : (lord ? 0x691433 : 0x25423b),
      [x, -0.046, 0.157 - x * x], [x * 1.36, -0.261 + 0.048 * Math.abs(i) + i * 0.017, 0.204],
      0.071, 0.002, 5);
  }
  const tail = joint(hip, "Brush", [0, 0.036, -0.127]);
  const end = joint(tail, "BrushTip", [0, -0.123, -0.292]);
  rod(tail, shade, [0, 0, 0], [0, -0.124, -0.313], 0.073, 0.109, 7);
  oval(end, fur, [0, -0.026, -0.086], [0.121, 0.114, 0.232], [-0.22, 0, 0]);
  for (let i = -1; i < 2; i++) {
    rod(end, i === 0 ? (lord ? dark : bib) : ash, [i * 0.047, -0.018, -0.152],
      [i * 0.044, 0.008 + i * 0.042, -0.386 + Math.abs(i) * 0.073], 0.087, 0.001, 6);
  }

  // The lord retains a split, torn crimson mantle beneath his shoulder plates.
  const mantle = lord ? joint(torso, "Mantle", [0, 0.41, -0.152]) : null;
  const limbs = ([-1, 1] as const).map((s) => {
    const side = s === -1 ? "R" : "L";
    for (let i = 0; i < (lord ? 5 : 3); i++) {
      rod(torso, [ash, fur, shade, dark, fur][i], [s * 0.136, 0.523 - 0.049 * i, 0.13],
        [s * (width + 0.081 + i * 0.016), 0.657 - 0.094 * i, -0.123 - i * 0.023], 0.125, 0.001, 5);
    }
    if (mantle) {
      for (let i = 0; i < 4; i++) {
        const x = 0.079 + i * 0.067;
        rod(mantle, i % 2 ? cloth : 0x6f1736, [s * x, 0.023, 0.044],
          [s * (x + 0.133), -0.756 + 0.123 * i - 0.063 * s, -0.351], 0.089, 0.004, 5);
        rod(torso, i % 2 ? ash : fur, [s * 0.163, 0.456 - i * 0.052, 0.208],
          [s * (0.308 - 0.026 * i), 0.243 - i * 0.054, 0.244], 0.068, 0.002, 5);
      }
      for (let i = 0; i < 3; i++) {
        rod(torso, 0xe23955, [s * (0.149 + 0.043 * i), 0.371, 0.331 - i * 0.02],
          [s * (0.075 + 0.034 * i), 0.19 + 0.034 * i, 0.295 + 0.013 * i], 0.018, 0.002, 5);
      }
    }
    const arm = joint(torso, "Arm" + side, [s * width, 0.365, 0.082]);
    const elbow = joint(arm, "Elbow" + side, [s * 0.079, -0.287, -0.103]);
    const hand = joint(elbow, "Hand" + side, [0, -0.264, 0.164]);
    const girth = lord ? 0.158 : 0.123;
    oval(arm, fur, [s * 0.024, -0.043, 0], [girth * 1.23, 0.179, 0.169]);
    oval(arm, ash, [s * 0.055, -0.153, -0.032], [girth * 0.82, 0.169, 0.112], [0.28, 0, s * 0.21]);
    rod(arm, shade, [0, -0.042, 0], [s * 0.079, -0.30, -0.106], girth, 0.092);
    if (lord) {
      oval(arm, cloth, [s * 0.043, 0.031, 0], [0.209, 0.131, 0.191], [0, 0, -s * 0.38]);
      oval(arm, 0x4f4665, [s * 0.037, 0.071, 0], [0.203, 0.119, 0.188], [0, 0, -s * 0.38]);
      for (let i = -1; i <= 1; i++) {
        rod(arm, trim, [s * 0.133, 0.107, i * 0.077], [s * 0.245, 0.197 - 0.023 * Math.abs(i), i * 0.135], 0.044, 0.001, 6);
      }
    } else {
      for (let i = 0; i < 3; i++) {
        rod(arm, i === 1 ? ash : fur, [s * 0.051, 0.029, 0.064 - i * 0.071],
          [s * (0.197 + i * 0.016), -0.115, 0.094 - i * 0.129], 0.083, 0.001, 5);
      }
    }
    oval(elbow, fur, [0, -0.109, 0.058], [girth * 0.9, 0.209, girth], [-0.529, 0, 0]);
    for (let i = 0; i < 3; i++) {
      rod(elbow, i === 1 ? ash : shade, [s * 0.05, -0.064 - i * 0.042, 0.052],
        [s * 0.138, 0.107 - i * 0.061, -0.152 + i * 0.042], 0.077, 0.001, 5);
    }
    rod(elbow, leather, [0, -0.173, 0.109], [0, -0.254, 0.162], 0.112, 0.089);
    rod(elbow, trim, [0, -0.19, 0.119], [0, -0.206, 0.129], 0.111, 0.108);
    oval(hand, shade, [0, -0.057, 0.023], [0.118, 0.123, 0.086]);
    for (let i = -1; i <= 1; i++) {
      const x = 0.079 * i;
      const y = -0.156 + Math.abs(i) * 0.026;
      rod(hand, ash, [x * 0.76, -0.06, 0.031], [x * 1.19, y, 0.064], 0.048, 0.035, 6);
      curl(hand, claw, [[x * 1.19, y, 0.064], [x * 1.3, y - 0.069, 0.104], [x * 1.22, y - 0.131, 0.096]], [0.036, 0.022, 0.001]);
    }
    rod(hand, ash, [-s * 0.062, -0.028, 0.056], [-s * 0.151, -0.069, 0.119], 0.054, 0.036);
    rod(hand, claw, [-s * 0.15, -0.068, 0.116], [-s * 0.162, -0.145, 0.169], 0.036, 0.001);

    const thigh = joint(hip, "Thigh" + side, [s * 0.13, -0.012, -0.024]);
    const shin = joint(thigh, "Shin" + side, [s * 0.068, -0.239, 0.129]);
    const heel = joint(shin, "Hock" + side, [0, -0.192, -0.189]);
    const foot = joint(heel, "Paw" + side, [0, -0.152, 0.076]);
    oval(thigh, fur, [s * 0.037, -0.117, 0.065], [girth * 1.06, 0.215, 0.139], [-0.47, 0, s * 0.21]);
    oval(shin, ash, [0, -0.017, 0], [0.099, 0.118, 0.102]);
    rod(shin, shade, [0, 0, 0], [0, -0.19, -0.189], 0.096, 0.062);
    rod(shin, fur, [s * 0.025, -0.081, -0.105], [s * 0.04, -0.157, -0.299], 0.074, 0.002, 5);
    rod(heel, ash, [0, 0.015, -0.015], [0, -0.173, 0.084], 0.072, 0.054);
    oval(foot, shade, [0, 0, 0.049], [0.111, 0.073, 0.131]);
    for (let i = -1; i <= 1; i++) {
      const x = i * 0.071;
      oval(foot, ash, [x, -0.021, 0.12], [0.051, 0.052, 0.083]);
      rod(foot, claw, [x, -0.022, 0.162], [1.12 * x, -0.066, 0.247 - Math.abs(x) * 0.36], 0.029, 0.001);
    }
    return { s, arm, elbow, hand, thigh, shin, heel, foot };
  });
  finish();
  optimizeBipedGeometry(root);

  // Reparent the finished animal head so that the muzzle, scars and eye colour survive transformation.
  const { head, jaw, ears } = buildWolfRig(form);
  torso.add(head);
  head.position.set(0, 0.549, 0.308);
  head.scale.setScalar(lord ? 1.23 : 1.166);

  function pose(name: string, t: number) {
    const walk = name === "Walk", attack = name === "Attack";
    const u = walk || name === "Idle" ? 2 * PI * t : 0;
    const breath = name === "Idle" ? sin(u) : 0;
    const load = attack ? pulse(t, 0, 0.256, 0.493) : 0;
    const strike = attack ? pulse(t, 0.254, 0.5, 0.893) : 0;
    const follow = attack ? pulse(t, 0.5, 0.693, 1) : 0;
    const hit = name === "Hit" ? pulse(t, 0, 0.303, 1) : 0;
    const fall = name === "Death" ? ease((t - 0.12) / 0.69) : 0;
    const sway = walk ? sin(u) : 0;
    hip.position.set(0.053 * sway, 0, -0.088 * load + 0.119 * strike);
    torso.position.set(0, 0.038 + 0.021 * breath - 0.061 * load, 0.19 * strike - 0.071 * hit);
    torso.rotation.set(0.209 - 0.038 * breath - 0.16 * load + 0.221 * strike - 0.39 * hit + 0.88 * fall,
      0.115 * sway - 0.546 * load + 0.299 * strike + 0.48 * follow, 0.19 * hit - 0.19 * fall);
    head.rotation.set(-0.14 + 0.052 * breath - 0.212 * load - 0.132 * strike + 0.077 * hit - 0.737 * fall,
      -0.091 * sin(u) + 0.377 * load - 0.263 * strike - 0.476 * follow + 0.22 * fall, 0.12 * hit + 0.26 * fall);
    jaw.rotation.x = 0.133 + 0.078 * breath + 0.414 * load + 0.263 * strike + 0.214 * hit;
    if (mantle) mantle.rotation.set(0.123 * sin(u) + 0.117 * strike - 0.47 * fall, 0.174 * sin(u), 0);
    tail.rotation.set(0.079 + 0.12 * breath + 0.276 * strike - 0.29 * fall, 0.33 * sin(u) + 0.309 * load - 0.322 * strike, 0);
    end.rotation.set(-0.16 + 0.107 * sin(u), 0.33 * sin(u - 0.6) - 0.35 * follow, 0);
    for (const [index, l] of limbs.entries()) {
      const { s, arm, elbow, hand, thigh, shin, heel, foot } = l;
      ears[index].rotation.set(-0.14 - 0.33 * load + 0.091 * sin(u + s * 0.72), s * 0.16, -s * (0.132 + 0.52 * hit + 0.534 * fall));
      const stride = walk ? s * cos(u) : 0;
      const lift = Math.max(0, s * sway);
      const right = s === -1;
      arm.rotation.set(-0.267 + 0.35 * stride + 0.053 * breath
        + (right ? -0.406 * load - 1.607 * strike - 0.83 * follow : -0.74 * load + 0.222 * strike)
        - 0.46 * hit - 1.21 * fall,
        right ? -0.39 * load + 0.057 * strike + 0.711 * follow : -0.24 * strike,
        s * ((lord ? 0.269 : 0.175) + (right ? 1.092 : 0.113) * load + 0.259 * hit + 0.518 * fall));
      elbow.rotation.x = -0.438 - 0.08 * breath - 0.331 * load + (right ? 0.443 * strike : 0.115 * strike) - 0.167 * hit;
      hand.rotation.set(0.163 + 0.088 * breath - 0.4 * load + (right ? 0.039 * strike : 0), -s * 0.316, s * 0.082);
      thigh.rotation.set(-0.432 * stride - 0.342 * lift - 0.579 * fall + 0.165 * strike, 0, s * (0.057 + 0.45 * fall));
      shin.rotation.x = 0.716 * lift + 1.084 * fall + 0.097 * load;
      heel.rotation.x = -0.26 * lift - 0.331 * fall;
      foot.rotation.x = -thigh.rotation.x - shin.rotation.x - heel.rotation.x;
    }
    root.updateMatrixWorld(true);
    hip.position.y = -new T.Box3().setFromObject(root, true).min.y;
  }
  const clips = bakeUndeadClips(root, pose, {
    Idle: lord ? 2.15 : 2.6, Walk: lord ? 0.98 : 1.04, Attack: cue / 500,
    Hit: lord ? 0.58 : 0.52, Death: lord ? 1.12 : 1.4,
  }, true);
  return { root, clips };
}
