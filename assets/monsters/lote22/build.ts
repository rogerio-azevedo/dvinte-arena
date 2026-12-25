import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, vec as V, type Point } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { buildNaga } from "./naga";
import { BESTIARIO_LOTE22_TOKENS } from "../../../lib/minis/bestiario-lote22";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote22/manifest.json");
const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const UP = new T.Vector3(0, 1, 0);
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

function linkLimb(n: T.Group, a: T.Vector3, b: T.Vector3) {
  n.position.copy(a);
  const v = b.clone().sub(a);
  n.scale.set(1, Math.max(0.001, v.length()), 1);
  n.quaternion.setFromUnitVectors(UP, v.normalize());
}

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
}

function buildCloaker(impactCueMs: number) {
  const { rock, rod, plate, lit, finish } = sculpt();
  const sc = 1.28;
  const cloak = 0x1a1c24;
  const belly = 0x3b2a34;
  const ivory = 0xe6dec6;
  const eyeMat = lit(0xff3030);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.68 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Central manta-cloak body + ivory collar clasps + red eyes & toothed maw
  rock(body, cloak, [0, 0.04 * sc, 0], [0.3 * sc, 0.14 * sc, 0.44 * sc], [0, 0, 0], true);
  rock(body, belly, [0, -0.05 * sc, 0.06 * sc], [0.22 * sc, 0.08 * sc, 0.34 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    // Ivory clasp horns
    rod(body, ivory, [s * 0.14 * sc, 0.1 * sc, 0.38 * sc], [s * 0.22 * sc, 0.2 * sc, 0.56 * sc], 0.036 * sc, 0.01 * sc, 5);
    rock(body, eyeMat, [s * 0.11 * sc, 0.1 * sc, 0.44 * sc], [0.038 * sc, 0.026 * sc, 0.024 * sc], [0, 0, 0], true);
  }
  for (const dx of [-0.08, 0, 0.08]) {
    rod(body, ivory, [dx * sc, -0.06 * sc, 0.44 * sc], [dx * sc, -0.14 * sc, 0.46 * sc], 0.014 * sc, 0.004 * sc, 4);
  }

  // Sweeping velvet cloak-wings!
  const wings: { side: -1 | 1; g: T.Group }[] = [];
  for (const s of SIDES) {
    const g = joint(body, `Wing${s > 0 ? "L" : "R"}`, [s * 0.24 * sc, 0.04 * sc, 0.04 * sc]);
    plate(
      g,
      cloak,
      [0, 0, 0],
      [
        [0, 0.34 * sc],
        [s * 0.72 * sc, 0.18 * sc],
        [s * 0.88 * sc, -0.26 * sc],
        [s * 0.38 * sc, -0.44 * sc],
        [0, -0.38 * sc],
      ],
      0.032 * sc,
      [PI * 0.48, 0, 0],
    );
    wings.push({ side: s, g });
  }

  // Long barbed whip tail!
  const tail = joint(body, "Tail", [0, 0, -0.44 * sc]);
  rod(tail, cloak, [0, 0, 0], [0, 0.08 * sc, -0.48 * sc], 0.055 * sc, 0.028 * sc, 5);
  const tailTip = joint(tail, "TailTip", [0, 0.08 * sc, -0.48 * sc]);
  rod(tailTip, ivory, [0, 0, 0], [0, 0.12 * sc, -0.44 * sc], 0.028 * sc, 0.006 * sc, 5);

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.06 * sin(u) * sc : walk ? 0.12 * sc + 0.06 * sin(u * 2) * sc : 0) - 0.05 * flinch * sc - fall * (bodyY - 0.12 * sc), (0.52 * strike - 0.16 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.24 * load + 0.34 * strike - 0.2 * flinch, 0, flinch * 0.2);
    body.scale.set(1 + fall * 0.14, 1 - fall * 0.72, 1);

    for (const w of wings) {
      const flap = (idle ? 0.28 + 0.2 * sin(u) : walk ? 0.22 + 0.48 * sin(u * 2) : 0.48 * load - 0.52 * strike) * (1 - fall);
      w.g.rotation.set(0, 0, w.side * flap);
    }
    tail.rotation.set(0.2 * sin(u) * (1 - fall) + 0.5 * strike - 0.22 * fall, 0.35 * sin(u) * (1 - fall), 0);
    tailTip.rotation.set(0.35 * strike - 0.28 * fall, 0.35 * cos(u) * (1 - fall), 0);
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.28, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildDelver(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.65;
  const hide = 0x454d56;
  const dark = 0x2c323a;
  const slimeMat = lit(0x88f238);
  const eyeMat = lit(0xffc038);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.36 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Huge heavy armored stone-melting slug body!
  rock(body, hide, [0, 0.12 * sc, 0.04 * sc], [0.54 * sc, 0.34 * sc, 0.72 * sc], [0, 0, 0], true);
  // Layered armored dorsal plates + glowing corrosive slime pustules
  for (let i = 0; i < 4; i++) {
    const z = (0.34 - i * 0.26) * sc;
    rock(body, dark, [0, 0.42 * sc, z], [(0.44 - i * 0.05) * sc, 0.12 * sc, 0.16 * sc], [0.1, 0, 0], true);
    rock(body, slimeMat, [(i % 2 === 0 ? 1 : -1) * 0.36 * sc, 0.22 * sc, z], [0.075 * sc, 0.075 * sc, 0.075 * sc], [0, 0, 0], true);
  }
  // Wide flattened head + glowing eyes + dripping acid jaw
  rock(body, dark, [0, 0.14 * sc, 0.72 * sc], [0.36 * sc, 0.2 * sc, 0.22 * sc], [0, 0, 0], true);
  rock(body, slimeMat, [0, 0.02 * sc, 0.86 * sc], [0.22 * sc, 0.06 * sc, 0.08 * sc], [0, 0, 0], true);
  for (const s of SIDES) rock(body, eyeMat, [s * 0.18 * sc, 0.24 * sc, 0.82 * sc], [0.045 * sc, 0.038 * sc, 0.032 * sc], [0, 0, 0], true);

  // Two massive stone-scooping broad paddle flippers!
  const flippers: { side: -1 | 1; g: T.Group }[] = [];
  for (const s of SIDES) {
    const g = joint(body, `Flipper${s > 0 ? "L" : "R"}`, [s * 0.48 * sc, 0.04 * sc, 0.36 * sc]);
    rod(g, hide, [0, 0, 0], [s * 0.26 * sc, -0.06 * sc, 0.38 * sc], 0.12 * sc, 0.095 * sc, 6);
    rock(g, dark, [s * 0.32 * sc, -0.1 * sc, 0.56 * sc], [0.18 * sc, 0.075 * sc, 0.24 * sc], [0, s * 0.2, 0], true);
    flippers.push({ side: s, g });
  }

  const tail = joint(body, "Tail", [0, 0.04 * sc, -0.66 * sc]);
  rod(tail, hide, [0, 0, 0], [0, -0.04 * sc, -0.48 * sc], 0.32 * sc, 0.14 * sc, 6);

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.04 * sc : 0.08 * load * sc) - 0.04 * flinch * sc - fall * (bodyY - 0.14 * sc), (0.48 * strike - 0.16 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.22 * load + 0.18 * strike - 0.14 * flinch, walk ? 0.12 * sin(u) : 0, flinch * 0.14 + 0.06 * fall);
    body.scale.set(1 + fall * 0.16, 1 - fall * 0.62, 1);

    for (const f of flippers) {
      const ph = u + (f.side > 0 ? PI : 0);
      f.g.rotation.set(-0.5 * load + 0.4 * strike + (walk ? 0.22 * sin(ph) : 0), f.side * (-0.2 * load + 0.28 * strike), f.side * fall * 0.3);
    }
    tail.rotation.set(0, (walk ? 0.28 : 0.12) * sin(u) * (1 - fall), 0);
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.24, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildDestrachan(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.28;
  const hide = 0x8f7452;
  const dark = 0x5c4832;
  const earCol = 0xb89668;
  const sonicMat = lit(0x64dcff);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.62 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Muscular raptor-like bipedal torso
  rod(body, hide, [0, -0.04 * sc, -0.34 * sc], [0, 0.2 * sc, 0.34 * sc], 0.22 * sc, 0.24 * sc, 7);

  // Blind eyeless acoustic head with TRIPLE-LOBED EAR FRILLS + booming sonic maw!
  const neck = joint(body, "Neck", [0, 0.2 * sc, 0.34 * sc]);
  rod(neck, hide, [0, 0, 0], [0, 0.26 * sc, 0.22 * sc], 0.14 * sc, 0.11 * sc, 6);
  rock(neck, hide, [0, 0.3 * sc, 0.34 * sc], [0.16 * sc, 0.15 * sc, 0.2 * sc], [0, 0, 0], true);
  // Glowing sonic resonance throat inside gaping mouth!
  rock(neck, sonicMat, [0, 0.26 * sc, 0.5 * sc], [0.095 * sc, 0.08 * sc, 0.05 * sc], [0, 0, 0], true);
  // Iconic Destrachan TRIPLE-LOBED acoustic ear cones on each side!
  for (const s of SIDES) {
    rod(neck, earCol, [s * 0.14 * sc, 0.38 * sc, 0.28 * sc], [s * 0.36 * sc, 0.56 * sc, 0.18 * sc], 0.045 * sc, 0.022 * sc, 5);
    rod(neck, earCol, [s * 0.16 * sc, 0.31 * sc, 0.26 * sc], [s * 0.4 * sc, 0.34 * sc, 0.16 * sc], 0.042 * sc, 0.02 * sc, 5);
    rod(neck, earCol, [s * 0.14 * sc, 0.24 * sc, 0.26 * sc], [s * 0.34 * sc, 0.16 * sc, 0.18 * sc], 0.038 * sc, 0.018 * sc, 5);
  }

  // Clawed forearms
  const arms: T.Group[] = [];
  for (const s of SIDES) {
    const a = joint(body, `Arm${s > 0 ? "L" : "R"}`, [s * 0.22 * sc, 0.12 * sc, 0.26 * sc]);
    rod(a, hide, [0, 0, 0], [s * 0.06 * sc, -0.22 * sc, 0.26 * sc], 0.065 * sc, 0.048 * sc, 5);
    for (const dx of [-0.028, 0, 0.028]) {
      rod(a, 0x2a241e, [s * 0.06 * sc + dx * sc, -0.22 * sc, 0.26 * sc], [s * 0.06 * sc + dx * sc, -0.28 * sc, 0.42 * sc], 0.015 * sc, 0.004 * sc, 4);
    }
    arms.push(a);
  }

  const tail = joint(body, "Tail", [0, -0.02 * sc, -0.36 * sc]);
  rod(tail, dark, [0, 0, 0], [0, 0.02 * sc, -0.68 * sc], 0.14 * sc, 0.04 * sc, 6);

  const legs = [
    { name: "R", side: -1, hip: [-0.2 * sc, -0.08 * sc, -0.04 * sc] as Point, foot: [-0.24 * sc, 0, 0.04 * sc] as Point },
    { name: "L", side: 1, hip: [0.2 * sc, -0.08 * sc, -0.04 * sc] as Point, foot: [0.24 * sc, 0, 0.04 * sc] as Point },
  ].map((d) => {
    const upper = joint(root, `LegUp${d.name}`);
    const lower = joint(root, `LegLow${d.name}`);
    const foot = joint(root, `Foot${d.name}`);
    rod(upper, hide, [0, 0, 0], [0, 1, 0], 0.095 * sc, 0.07 * sc, 6);
    rod(lower, dark, [0, 0, 0], [0, 1, 0], 0.07 * sc, 0.052 * sc, 6);
    rock(foot, dark, [0, 0.03 * sc, 0.08 * sc], [0.095 * sc, 0.036 * sc, 0.16 * sc], [0, 0, 0], true);
    return { ...d, footRest: d.foot, upper, lower, foot };
  });

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.025 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.06 * sc : 0) - 0.05 * flinch * sc - fall * (bodyY - 0.16 * sc), (0.46 * strike - 0.14 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.22 * load + 0.3 * strike - 0.16 * flinch + 0.22 * fall, 0, flinch * 0.16 + 0.16 * fall);
    body.scale.set(1 + fall * 0.1, 1 - fall * 0.56, 1);
    neck.rotation.set(-0.24 * load + 0.36 * strike + 0.08 * sin(u) * (1 - fall) + 0.55 * fall, 0.14 * sin(u) * (1 - fall), 0);
    for (const a of arms) a.rotation.set(-0.65 * load - 0.55 * strike, 0, 0);
    tail.rotation.set(-0.1 * fall, (walk ? 0.28 : 0.12) * sin(u) * (1 - fall), 0);

    body.updateMatrixWorld(true);
    for (const l of legs) {
      const a = V(l.hip).applyMatrix4(body.matrix);
      const b = V(l.footRest);
      const ph = u + (l.side > 0 ? PI : 0);
      if (walk) {
        b.y += Math.max(0, sin(ph)) * 0.18 * sc;
        b.z -= cos(ph) * 0.24 * sc;
      }
      b.x += l.side * fall * 0.32 * sc;
      const m = a.clone().lerp(b, 0.5);
      m.z -= 0.18 * sc;
      linkLimb(l.upper, a, m);
      linkLimb(l.lower, m, b);
      l.foot.position.copy(b);
      l.foot.rotation.set(0, 0, fall * 1.1);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.06, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildDrider(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.24;
  const spiderCol = 0x1c1a24;
  const markCol = 0x9e1c28;
  const drowSkin = 0x3b344a;
  const hairCol = 0xe8edf5;
  const armorCol = 0x4d3464;
  const eyeMat = lit(0xff2e44);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.56 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Giant black spider cephalothorax + bulbous abdomen with crimson mark!
  rock(body, spiderCol, [0, 0, 0.06 * sc], [0.3 * sc, 0.18 * sc, 0.36 * sc], [0, 0, 0], true);
  rock(body, spiderCol, [0, 0.16 * sc, -0.46 * sc], [0.4 * sc, 0.3 * sc, 0.44 * sc], [0.18, 0, 0], true);
  rock(body, markCol, [0, 0.42 * sc, -0.44 * sc], [0.16 * sc, 0.06 * sc, 0.2 * sc], [0.18, 0, 0], true);

  // Upright Drow Elf torso fused onto the front of the spider body!
  const torso = joint(body, "Torso", [0, 0.14 * sc, 0.3 * sc]);
  rod(torso, armorCol, [0, 0, 0], [0, 0.44 * sc, 0.02 * sc], 0.16 * sc, 0.2 * sc, 7);
  const head = joint(torso, "Head", [0, 0.48 * sc, 0.03 * sc]);
  rock(head, drowSkin, [0, 0.1 * sc, 0.02 * sc], [0.115 * sc, 0.125 * sc, 0.12 * sc], [0, 0, 0], true);
  // Flowing silver-white drow elf hair + pointed elf ears!
  rock(head, hairCol, [0, 0.14 * sc, -0.06 * sc], [0.15 * sc, 0.16 * sc, 0.15 * sc], [-0.15, 0, 0], true);
  for (const s of SIDES) {
    rod(head, drowSkin, [s * 0.1 * sc, 0.1 * sc, 0], [s * 0.2 * sc, 0.15 * sc, -0.05 * sc], 0.018 * sc, 0.004 * sc, 4);
    rock(head, eyeMat, [s * 0.048 * sc, 0.11 * sc, 0.132 * sc], [0.022 * sc, 0.016 * sc, 0.014 * sc], [0, 0, 0], true);
  }

  const armUpL = joint(torso, "ArmUpL", [0.22 * sc, 0.38 * sc, 0.02 * sc]);
  rod(armUpL, drowSkin, [0, 0, 0], [0.04 * sc, -0.2 * sc, 0.08 * sc], 0.048 * sc, 0.038 * sc, 5);
  const armLowL = joint(armUpL, "ArmLowL", [0.04 * sc, -0.2 * sc, 0.08 * sc]);
  rod(armLowL, drowSkin, [0, 0, 0], [0, -0.14 * sc, 0.18 * sc], 0.04 * sc, 0.032 * sc, 5);

  const armUpR = joint(torso, "ArmUpR", [-0.22 * sc, 0.38 * sc, 0.02 * sc]);
  rod(armUpR, drowSkin, [0, 0, 0], [-0.04 * sc, -0.2 * sc, 0.08 * sc], 0.048 * sc, 0.038 * sc, 5);
  const armLowR = joint(armUpR, "ArmLowR", [-0.04 * sc, -0.2 * sc, 0.08 * sc]);
  rod(armLowR, drowSkin, [0, 0, 0], [0, -0.14 * sc, 0.18 * sc], 0.04 * sc, 0.032 * sc, 5);
  // Gleaming curved drow dagger!
  rod(armLowR, 0x3b2a46, [0, -0.14 * sc, 0.16 * sc], [0, -0.1 * sc, 0.28 * sc], 0.022 * sc, 0.022 * sc, 5);
  rod(armLowR, 0xd4dce8, [0, -0.1 * sc, 0.28 * sc], [0, 0.12 * sc, 0.66 * sc], 0.03 * sc, 0.006 * sc, 4);

  // 6 long articulated black spider legs!
  const legs = [
    { name: "FR", side: -1, idx: 0, hip: [-0.26 * sc, -0.02 * sc, 0.24 * sc] as Point, foot: [-0.66 * sc, 0, 0.44 * sc] as Point },
    { name: "FL", side: 1, idx: 1, hip: [0.26 * sc, -0.02 * sc, 0.24 * sc] as Point, foot: [0.66 * sc, 0, 0.44 * sc] as Point },
    { name: "MR", side: -1, idx: 2, hip: [-0.28 * sc, -0.02 * sc, -0.02 * sc] as Point, foot: [-0.74 * sc, 0, -0.02 * sc] as Point },
    { name: "ML", side: 1, idx: 3, hip: [0.28 * sc, -0.02 * sc, -0.02 * sc] as Point, foot: [0.74 * sc, 0, -0.02 * sc] as Point },
    { name: "BR", side: -1, idx: 4, hip: [-0.26 * sc, -0.02 * sc, -0.28 * sc] as Point, foot: [-0.66 * sc, 0, -0.48 * sc] as Point },
    { name: "BL", side: 1, idx: 5, hip: [0.26 * sc, -0.02 * sc, -0.28 * sc] as Point, foot: [0.66 * sc, 0, -0.48 * sc] as Point },
  ].map((d) => {
    const upper = joint(root, `LegUp${d.name}`);
    const lower = joint(root, `LegLow${d.name}`);
    rod(upper, spiderCol, [0, 0, 0], [0, 1, 0], 0.052 * sc, 0.036 * sc, 5);
    rod(lower, spiderCol, [0, 0, 0], [0, 1, 0], 0.036 * sc, 0.016 * sc, 5);
    return { ...d, footRest: d.foot, upper, lower };
  });

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.025 * sin(u) * sc : walk ? Math.abs(sin(u * 2)) * 0.05 * sc : 0) - 0.05 * flinch * sc - fall * (bodyY - 0.16 * sc), (0.44 * strike - 0.14 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.16 * load + 0.2 * strike - 0.14 * flinch + 0.2 * fall, 0, flinch * 0.14 + 0.16 * fall);
    body.scale.set(1 + fall * 0.08, 1 - fall * 0.56, 1);

    torso.rotation.set(-0.14 * load + 0.28 * strike + 1.15 * fall, -0.18 * load + 0.24 * strike, 0);
    head.rotation.set(-0.08 * load + 0.14 * strike - 0.22 * fall, 0.12 * sin(u) * (1 - fall), 0);
    armUpR.rotation.set(-1.3 * load - 0.9 * strike - 0.3 * fall, 0, -0.18 - 0.4 * fall);
    armLowR.rotation.set(-0.25 - 0.3 * load + 0.38 * strike, 0, 0);
    armUpL.rotation.set(-0.4 * load - 0.4 * strike, 0, 0.18 + 0.4 * fall);

    body.updateMatrixWorld(true);
    for (const l of legs) {
      const a = V(l.hip).applyMatrix4(body.matrix);
      const b = V(l.footRest);
      const ph = u + (l.idx % 2 === 0 ? 0 : PI);
      if (walk) {
        b.y += Math.max(0, sin(ph)) * 0.16 * sc;
        b.z -= cos(ph) * 0.18 * sc;
      }
      b.x += l.side * fall * 0.22 * sc;
      const m = a.clone().lerp(b, 0.5);
      m.y += 0.34 * sc * (1 - fall * 0.78);
      m.x += l.side * 0.12 * sc;
      linkLimb(l.upper, a, m);
      linkLimb(l.lower, m, b);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.04, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

export function buildFilcher(bodyCol: number, accentCol: number, eyeCol: number, impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.98;
  const eyeMat = lit(eyeCol);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.56 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Iconic bizarre vertical pear-shaped 1-legged 4-armed body + top cyclops eye + toothed front maw!
  rod(body, bodyCol, [0, -0.1 * sc, 0], [0, 0.46 * sc, 0.02 * sc], 0.16 * sc, 0.2 * sc, 7);
  rock(body, accentCol, [0, 0.46 * sc, 0.02 * sc], [0.16 * sc, 0.14 * sc, 0.17 * sc], [0, 0, 0], true);
  // Single huge staring eye on crown!
  rock(body, eyeMat, [0, 0.52 * sc, 0.17 * sc], [0.072 * sc, 0.062 * sc, 0.04 * sc], [0, 0, 0], true);
  rock(body, 0x101018, [0, 0.52 * sc, 0.205 * sc], [0.026 * sc, 0.036 * sc, 0.016 * sc], [0, 0, 0], true);
  // Gaping toothed front maw
  rock(body, 0x261420, [0, 0.24 * sc, 0.18 * sc], [0.11 * sc, 0.075 * sc, 0.06 * sc], [0, 0, 0], true);
  for (const dx of [-0.06, 0, 0.06]) {
    rod(body, 0xeae4d4, [dx * sc, 0.29 * sc, 0.22 * sc], [dx * sc, 0.23 * sc, 0.23 * sc], 0.012 * sc, 0.003 * sc, 4);
  }

  // 4 spindly pilfering arms (upper + lower pairs!)
  const arms: { side: -1 | 1; row: number; g: T.Group }[] = [];
  for (let row = 0; row < 2; row++) {
    for (const s of SIDES) {
      const g = joint(body, `Arm${row}${s > 0 ? "L" : "R"}`, [s * 0.18 * sc, (0.36 - row * 0.18) * sc, 0.06 * sc]);
      rod(g, bodyCol, [0, 0, 0], [s * 0.16 * sc, -0.06 * sc, 0.24 * sc], 0.036 * sc, 0.026 * sc, 5);
      rod(g, accentCol, [s * 0.16 * sc, -0.06 * sc, 0.24 * sc], [s * 0.08 * sc, -0.04 * sc, 0.46 * sc], 0.026 * sc, 0.012 * sc, 5);
      arms.push({ side: s, row, g });
    }
  }

  // SINGLE central muscular stilt-leg with splayed 4-toed foot!
  const leg = joint(body, "Leg", [0, -0.08 * sc, 0]);
  rod(leg, accentCol, [0, 0, 0], [0, -0.46 * sc, 0], 0.078 * sc, 0.056 * sc, 6);
  rock(leg, bodyCol, [0, -0.46 * sc, 0.04 * sc], [0.14 * sc, 0.045 * sc, 0.18 * sc], [0, 0, 0], true);

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    // Hops on its single leg on Walk!
    const hop = walk ? Math.abs(sin(u)) * 0.16 * sc : 0;
    body.position.set(0, bodyY + (idle ? 0.025 * sin(u) * sc : hop) - 0.04 * flinch * sc - fall * (bodyY - 0.15 * sc), (0.44 * strike - 0.14 * load - 0.12 * flinch) * sc);
    body.rotation.set((walk ? 0.14 * cos(u) : 0) - 0.2 * load + 0.3 * strike - 0.18 * flinch + 1.46 * fall, idle ? 0.1 * sin(u) : 0, flinch * 0.18 + 0.14 * fall);
    body.scale.set(1 + fall * 0.1, 1, 1 - fall * 0.38);

    leg.rotation.set(walk ? -0.35 * sin(u) : 0, 0, 0);
    for (const a of arms) {
      const ph = u + a.row * 1.5 + (a.side > 0 ? PI : 0);
      a.g.rotation.set(-0.5 * load + 0.28 * strike + 0.15 * sin(ph) * (1 - fall), a.side * (0.24 * load - 0.26 * strike), a.side * fall * 0.5);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 0.96, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildFolugub(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.88;
  const hide = 0x5c526a;
  const dark = 0x3b3346;
  const crystalMat = lit(0x74dcff);
  const tongueMat = lit(0xff54a4);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.34 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, hide, [0, 0.08 * sc, 0], [0.3 * sc, 0.2 * sc, 0.52 * sc], [0, 0, 0], true);
  // Crystalline mineral shards along back!
  for (let i = 0; i < 4; i++) {
    const z = (0.24 - i * 0.18) * sc;
    rod(body, crystalMat, [0, 0.24 * sc, z], [0, 0.44 * sc, z - 0.06 * sc], 0.048 * sc, 0.01 * sc, 5);
  }
  const head = joint(body, "Head", [0, 0.12 * sc, 0.48 * sc]);
  rock(head, dark, [0, 0.04 * sc, 0.1 * sc], [0.18 * sc, 0.14 * sc, 0.2 * sc], [0, 0, 0], true);
  for (const s of SIDES) rock(head, lit(0xffe048), [s * 0.1 * sc, 0.1 * sc, 0.22 * sc], [0.03 * sc, 0.025 * sc, 0.022 * sc], [0, 0, 0], true);
  // Long glowing crystal-dissolving acid tongue!
  const tongue = joint(head, "Tongue", [0, -0.02 * sc, 0.24 * sc]);
  rod(tongue, tongueMat, [0, 0, 0], [0, -0.04 * sc, 0.44 * sc], 0.038 * sc, 0.016 * sc, 5);

  const legs = [
    { name: "FR", x: -0.26 * sc, z: 0.3 * sc, front: true, side: -1 },
    { name: "FL", x: 0.26 * sc, z: 0.3 * sc, front: true, side: 1 },
    { name: "BR", x: -0.26 * sc, z: -0.3 * sc, front: false, side: -1 },
    { name: "BL", x: 0.26 * sc, z: -0.3 * sc, front: false, side: 1 },
  ].map((d) => {
    const leg = joint(body, `Leg${d.name}`, [d.x, -0.04 * sc, d.z]);
    rod(leg, dark, [0, 0, 0], [d.side * 0.06 * sc, -0.28 * sc, 0.04 * sc], 0.072 * sc, 0.048 * sc, 5);
    return { ...d, leg };
  });

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.04 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.1 * sc), (0.36 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.16 * load + 0.18 * strike - 0.14 * flinch, 0, flinch * 0.16 + 0.1 * fall);
    body.scale.set(1 + fall * 0.14, 1 - fall * 0.62, 1);

    tongue.scale.set(1, 1, 1 + strike * 1.1 - fall * 0.5);
    tongue.rotation.set(0.1 * sin(u) * (1 - fall), 0.2 * sin(u) * (1 - fall), 0);
    for (const l of legs) {
      const ph = u + (l.front ? 0 : PI) + (l.side > 0 ? PI : 0);
      l.leg.rotation.set(walk ? 0.45 * sin(ph) : 0, 0, l.side * fall * 1.1);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.04, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildGibberingMouther(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.94;
  const flesh = 0x7c3440;
  const darkFlesh = 0x4f1e28;
  const eyeWhite = lit(0xf4f0d8);
  const eyeGlow = lit(0xffe048);
  const tooth = 0xf2ece0;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.34 * sc, 0]);

  // Amorphous pulsing blob of mouths and staring eyes!
  rock(body, flesh, [0, 0.04 * sc, 0], [0.46 * sc, 0.34 * sc, 0.46 * sc], [0, 0, 0], true);
  rock(body, darkFlesh, [0.16 * sc, 0.22 * sc, -0.1 * sc], [0.24 * sc, 0.22 * sc, 0.24 * sc], [0, 0, 0], true);
  rock(body, flesh, [-0.18 * sc, 0.18 * sc, 0.12 * sc], [0.22 * sc, 0.2 * sc, 0.22 * sc], [0, 0, 0], true);

  // Dozen staring eyes scattered across the mound!
  const eyeSpots: [number, number, number][] = [
    [-0.18, 0.32, 0.24],
    [0.14, 0.36, 0.18],
    [0, 0.4, 0.06],
    [-0.34, 0.18, 0.22],
    [0.34, 0.2, 0.22],
    [0.06, 0.24, 0.42],
    [-0.12, 0.16, 0.42],
    [0.26, 0.34, -0.12],
    [-0.28, 0.28, -0.2],
  ];
  for (let i = 0; i < eyeSpots.length; i++) {
    const [ex, ey, ez] = eyeSpots[i];
    rock(body, i % 3 === 0 ? eyeGlow : eyeWhite, [ex * sc, ey * sc, ez * sc], [0.052 * sc, 0.052 * sc, 0.045 * sc], [0, 0, 0], true);
    rock(body, 0x101014, [ex * sc * 1.06, ey * sc, ez * sc * 1.06], [0.022 * sc, 0.022 * sc, 0.02 * sc], [0, 0, 0], true);
  }
  // Multiple gaping fanged mouths!
  for (const [mx, my, mz] of [
    [0, 0.1, 0.45],
    [-0.26, 0.08, 0.32],
    [0.26, 0.1, 0.3],
  ] as const) {
    rock(body, 0x220810, [mx * sc, my * sc, mz * sc], [0.12 * sc, 0.075 * sc, 0.06 * sc], [0, 0, 0], true);
    for (const dx of [-0.06, 0, 0.06]) {
      rod(body, tooth, [(mx + dx) * sc, (my + 0.05) * sc, (mz + 0.04) * sc], [(mx + dx) * sc, (my - 0.01) * sc, (mz + 0.05) * sc], 0.013 * sc, 0.003 * sc, 4);
    }
  }

  // Writhing pseudopod tendrils around base!
  const pods: T.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * 2 * PI + 0.4;
    const p = joint(body, `Pod${i}`, [cos(ang) * 0.34 * sc, -0.14 * sc, sin(ang) * 0.34 * sc]);
    rod(p, darkFlesh, [0, 0, 0], [cos(ang) * 0.24 * sc, -0.06 * sc, sin(ang) * 0.24 * sc + 0.2 * sc], 0.075 * sc, 0.032 * sc, 5);
    pods.push(p);
  }

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    const pulse = idle ? 0.06 * sin(u) : walk ? 0.12 * sin(u * 2) : 0;
    body.position.set(0, 0.34 * sc - fall * 0.2 * sc, (0.48 * strike - 0.14 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.14 * load + 0.22 * strike, walk ? 0.16 * sin(u) : 0, flinch * 0.18);
    body.scale.set(1 + pulse + fall * 0.28, 1 - pulse - fall * 0.65, 1 + strike * 0.26 + fall * 0.18);
    for (let i = 0; i < pods.length; i++) {
      pods[i].rotation.set(0.18 * sin(u + i) * (1 - fall), 0.28 * cos(u + i) * (1 - fall), 0);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.18, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildGrick(impactCueMs: number) {
  const { rock, rod, finish } = sculpt();
  const sc = 0.96;
  const hide = 0x4b5c4e;
  const belly = 0x8a8c76;
  const beakCol = 0xe8e0cc;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.18 * sc, 0]);

  // Coiled subterranean worm body
  rock(body, hide, [0, 0, -0.14 * sc], [0.34 * sc, 0.14 * sc, 0.36 * sc], [0, 0, 0], true);
  const neck = joint(body, "Neck", [0, 0.08 * sc, 0.12 * sc]);
  rod(neck, hide, [0, 0, 0], [0, 0.42 * sc, 0.14 * sc], 0.15 * sc, 0.13 * sc, 7);
  rod(neck, belly, [0, 0.02 * sc, 0.07 * sc], [0, 0.4 * sc, 0.2 * sc], 0.1 * sc, 0.085 * sc, 6);

  // Hooked ivory beak surrounded by 4 barbed tentacles!
  const head = joint(neck, "Head", [0, 0.42 * sc, 0.16 * sc]);
  rock(head, hide, [0, 0.04 * sc, 0.06 * sc], [0.15 * sc, 0.14 * sc, 0.16 * sc], [0, 0, 0], true);
  // Sharp curved predator beak!
  rod(head, beakCol, [0, 0.08 * sc, 0.18 * sc], [0, 0.02 * sc, 0.38 * sc], 0.068 * sc, 0.012 * sc, 5);
  rod(head, beakCol, [0, -0.02 * sc, 0.18 * sc], [0, -0.04 * sc, 0.34 * sc], 0.052 * sc, 0.012 * sc, 5);

  const tents: { ang: number; g: T.Group }[] = [];
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * 2 * PI + PI * 0.25;
    const g = joint(head, `Tent${i}`, [cos(ang) * 0.12 * sc, 0.04 * sc + sin(ang) * 0.1 * sc, 0.14 * sc]);
    rod(g, hide, [0, 0, 0], [cos(ang) * 0.18 * sc, sin(ang) * 0.14 * sc, 0.42 * sc], 0.036 * sc, 0.01 * sc, 5);
    tents.push({ ang, g });
  }

  const tail = joint(body, "Tail", [0, 0.02 * sc, -0.38 * sc]);
  rod(tail, hide, [0, 0, 0], [0, 0.02 * sc, -0.42 * sc], 0.1 * sc, 0.024 * sc, 5);

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, 0.18 * sc - fall * 0.06 * sc, (0.38 * strike - 0.14 * load - 0.1 * flinch) * sc);
    body.rotation.set(0, walk ? 0.26 * sin(u) : 0, flinch * 0.16 + 0.12 * fall);
    body.scale.set(1 + fall * 0.14, 1 - fall * 0.5, 1);

    neck.rotation.set(-0.32 * load + 0.56 * strike - 0.2 * flinch + 1.25 * fall, (walk ? -0.2 : 0.12) * sin(u) * (1 - fall), 0);
    for (let i = 0; i < tents.length; i++) {
      tents[i].g.rotation.set((-0.24 * load + 0.26 * strike) * sin(tents[i].ang) + 0.14 * sin(u + i) * (1 - fall), (-0.28 * load + 0.24 * strike) * cos(tents[i].ang), 0);
    }
    tail.rotation.set(0, (walk ? 0.36 : 0.16) * sin(u) * (1 - fall), 0);
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.06, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

type BuildResult = { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, (cue: number) => BuildResult> = {
  cloaker: (cue) => buildCloaker(cue),
  "dark-naga": (cue) =>
    buildNaga(
      {
        scale: 1.24,
        scaleCol: 0x1e2036,
        bellyCol: 0x3b3858,
        hoodCol: 0x30264c,
        faceCol: 0x9aa6c4,
        hairCol: 0x141422,
        eyeCol: 0xe648ff,
        stinger: true,
      },
      cue,
    ),
  delver: (cue) => buildDelver(cue),
  destrachan: (cue) => buildDestrachan(cue),
  drider: (cue) => buildDrider(cue),
  "ethereal-filcher": (cue) => buildFilcher(0x6b5c7c, 0x483b58, 0xffd044, cue),
  folugub: (cue) => buildFolugub(cue),
  "gibbering-mouther": (cue) => buildGibberingMouther(cue),
  grick: (cue) => buildGrick(cue),
  "guardian-naga": (cue) =>
    buildNaga(
      {
        scale: 1.28,
        scaleCol: 0x2c7a4e,
        bellyCol: 0xd8c682,
        hoodCol: 0xe2b844,
        faceCol: 0xd8b290,
        hairCol: 0x8e6628,
        eyeCol: 0xffe448,
        crestFin: true,
      },
      cue,
    ),
};

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const manifest = [];
  for (const token of BESTIARIO_LOTE22_TOKENS) {
    const fn = BUILDERS[token.id];
    if (!fn) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = fn(token.impactCueMs!);
    const outPath = resolve(OUT_DIR, `${token.id}.glb`);
    await exportGlb(root, clips, outPath);
    const glb = readFileSync(outPath);
    const sha256 = createHash("sha256").update(glb).digest("hex");
    manifest.push({
      id: token.id,
      size: token.size,
      targetHeight: token.targetHeight,
      url: token.url,
      bytes: glb.length,
      sha256,
      clips: clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(3)) })),
    });
    console.log(
      `Built ${token.id} (${token.size}) -> ${(glb.length / 1024).toFixed(1)} KB [${clips.map((c) => `${c.name}:${c.duration.toFixed(2)}s`).join(", ")}]`,
    );
  }
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
