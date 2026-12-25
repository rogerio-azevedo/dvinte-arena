import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE39_TOKENS } from "../../../lib/minis/bestiario-lote39";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote39/manifest.json");
const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function groundRoot(root: T.Group, lift = 0) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) {
    const dy = lift - box.min.y;
    for (const c of root.children) c.position.y += dy;
  }
}

function bakeClips(root: T.Group, pose: (name: string, t: number) => void, impactCueMs: number) {
  return bakeUndeadClips(root, pose, {
    Idle: 2.15,
    Walk: 0.98,
    Attack: Number(Math.max(0.86, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.58,
    Death: 1.12,
  });
}

// 1. TARRASQUE — Colossal spiky-carapaced engine of destruction with twin forward ram horns, jagged shell plates & sweeping tail
function buildTarrasque(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const hide = 0x5c4738;
  const carapace = 0x3b2c22;
  const ridge = 0x8f6b47;
  const horn = 0xe3d4b5;
  const belly = 0x8c735a;
  const eye = lit(0xff5a1a);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.72, 0]);

  // Massive hunched kaiju torso + armored reflecting dorsal carapace plates & spikes!
  rock(body, hide, [0, 0.1, 0.05], [0.38, 0.34, 0.52], [-0.2, 0, 0], true);
  rock(body, belly, [0, -0.08, 0.12], [0.29, 0.2, 0.4], [-0.15, 0, 0], true);
  // Overlapping armored carapace shell dome
  rock(body, carapace, [0, 0.28, -0.02], [0.42, 0.24, 0.54], [-0.22, 0, 0], true);
  rock(body, ridge, [0, 0.36, 0.08], [0.34, 0.14, 0.38], [-0.22, 0, 0], true);
  for (let i = 0; i < 5; i++) {
    const z = 0.36 - i * 0.2;
    const y = 0.44 - i * 0.04;
    rod(body, horn, [0, y, z], [0, y + 0.26, z - 0.14], 0.055, 0.009, 5);
    for (const s of SIDES) {
      rod(body, horn, [s * 0.28, y - 0.12, z], [s * 0.48, y + 0.08, z - 0.1], 0.046, 0.008, 5);
    }
  }

  // Long devastating spiked tail (2 segments)
  const tail0 = joint(body, "Tail0", [0, 0.0, -0.44]);
  rod(tail0, carapace, [0, 0, 0], [0, -0.06, -0.46], 0.22, 0.13, 7);
  rod(tail0, horn, [0, 0.14, -0.22], [0, 0.3, -0.34], 0.045, 0.008, 5);
  const tail1 = joint(tail0, "Tail1", [0, -0.06, -0.46]);
  rod(tail1, hide, [0, 0, 0], [0, -0.08, -0.48], 0.13, 0.045, 6);
  for (const s of SIDES) rod(tail1, horn, [s * 0.05, -0.06, -0.36], [s * 0.22, 0.02, -0.48], 0.036, 0.006, 5);

  // Bull-necked horned kaiju head + massive forward-sweeping ivory ram horns & tusks!
  const head = joint(body, "Head", [0, 0.3, 0.44]);
  rock(head, carapace, [0, 0.08, 0.06], [0.22, 0.2, 0.24], [0, 0, 0], true);
  rod(head, hide, [0, 0.04, 0.14], [0, 0.0, 0.46], 0.17, 0.11, 7);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.13, 0.12, 0.18], [0.034, 0.03, 0.028], [0, 0, 0], true);
    // Iconic twin sweeping Tarrasque horns!
    rod(head, horn, [s * 0.16, 0.18, 0.02], [s * 0.34, 0.34, 0.24], 0.062, 0.026, 6);
    rod(head, horn, [s * 0.34, 0.34, 0.24], [s * 0.26, 0.42, 0.52], 0.028, 0.006, 5);
    // Row of jagged teeth
    for (let ti = 0; ti < 3; ti++) {
      rod(head, horn, [s * 0.085, -0.04, 0.24 + ti * 0.08], [s * 0.085, -0.13, 0.25 + ti * 0.08], 0.02, 0.004, 4);
    }
  }
  const jaw = joint(head, "Jaw", [0, -0.08, 0.1]);
  rod(jaw, carapace, [0, 0, 0], [0, -0.03, 0.34], 0.13, 0.085, 6);
  for (const s of SIDES) rod(jaw, horn, [s * 0.075, 0.01, 0.28], [s * 0.095, 0.12, 0.34], 0.024, 0.005, 5); // lower tusks

  // Huge muscular ripping fore-arms + massive pillar hind legs
  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.35, 0.02, 0.3]);
    rod(a, hide, [0, 0, 0], [s * 0.1, -0.24, 0.16], 0.115, 0.085, 6);
    rod(a, carapace, [s * 0.1, -0.24, 0.16], [s * 0.06, -0.36, 0.34], 0.085, 0.07, 6);
    for (const ci of [-1, 0, 1]) rod(a, horn, [s * 0.06 + ci * 0.045, -0.36, 0.36], [s * 0.06 + ci * 0.055, -0.4, 0.52], 0.022, 0.004, 4);
    return { s, a };
  });

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.3, -0.1, -0.08]);
    rod(leg, hide, [0, 0, 0], [0, -0.32, 0.08], 0.16, 0.12, 7);
    rod(leg, carapace, [0, -0.32, 0.08], [0, -0.64, -0.02], 0.12, 0.098, 7);
    rock(leg, carapace, [0, -0.65, 0.08], [0.14, 0.065, 0.19], [0, 0, 0], true);
    for (const ci of [-1, 0, 1]) rod(leg, horn, [ci * 0.07, -0.66, 0.2], [ci * 0.08, -0.68, 0.33], 0.025, 0.004, 4);
    return { s, leg };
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.72 * (1 - 0.58 * fall) + (walk ? Math.abs(sin(u)) * 0.05 : 0), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.24 - load * 0.22 - flinch * 0.2 + fall * 0.22, 0, fall * 0.18);
    body.scale.set(1 + 0.12 * fall, 1 - 0.62 * fall, 1 + 0.1 * fall);
    head.rotation.set(strike * 0.26 - load * 0.2 + (idle ? sin(u) * 0.07 : 0), idle ? sin(u * 0.5) * 0.12 : 0, 0);
    jaw.rotation.set(strike * 0.65 + load * 0.28, 0, 0);
    tail0.rotation.set(0, (walk ? sin(u) * 0.32 : idle ? sin(u) * 0.14 : 0), 0);
    tail1.rotation.set(0, (walk ? cos(u) * 0.38 : idle ? cos(u) * 0.18 : 0), 0);
    for (const ar of arms) ar.a.rotation.set(-load * 0.7 + strike * 0.55, 0, fall * ar.s * 0.9);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.42 : 0, 0, fall * l.s * 1.1);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2. TAYELLAH — Gargantuan CR 24 four-headed tawny-gold & obsidian-maned primal predator quadruped
function buildTayellah(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const coat = 0xb88438;
  const mane = 0x2e2018;
  const belly = 0xe3c88d;
  const claw = 0xf0e4c8;
  const eye = lit(0xff7e24);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.58, 0]);

  rock(body, coat, [0, 0.06, 0.1], [0.28, 0.26, 0.44], [0, 0, 0], true);
  rock(body, mane, [0, 0.18, 0.28], [0.36, 0.24, 0.26], [-0.1, 0, 0], true); // broad multi-head mane ruff
  rock(body, belly, [0, -0.1, 0.04], [0.2, 0.13, 0.38], [0, 0, 0], true);

  const tail = joint(body, "Tail", [0, 0.08, -0.38]);
  rod(tail, coat, [0, 0, 0], [0, 0.1, -0.44], 0.052, 0.025, 6);
  rock(tail, mane, [0, 0.12, -0.48], [0.068, 0.068, 0.095], [0, 0, 0], true);

  // FOUR snarling predatory lion-hyena heads arrayed in an intimidating arc!
  const headDefs = [
    { x: -0.24, y: 0.22, z: 0.42, yaw: -0.36 },
    { x: -0.08, y: 0.28, z: 0.46, yaw: -0.12 },
    { x: 0.08, y: 0.28, z: 0.46, yaw: 0.12 },
    { x: 0.24, y: 0.22, z: 0.42, yaw: 0.36 },
  ];
  const heads = headDefs.map((hd, idx) => {
    const h = joint(body, `Head${idx}`, [hd.x, hd.y, hd.z]);
    rod(h, mane, [0, -0.06, -0.08], [0, 0.04, 0.08], 0.088, 0.078, 6);
    rock(h, coat, [0, 0.04, 0.1], [0.09, 0.088, 0.11], [0, 0, 0], true);
    rod(h, coat, [0, 0.02, 0.16], [0, 0.0, 0.32], 0.065, 0.038, 6);
    for (const s of SIDES) {
      rock(h, eye, [s * 0.052, 0.07, 0.19], [0.018, 0.018, 0.016], [0, 0, 0], true);
      rock(h, mane, [s * 0.068, 0.12, 0.06], [0.028, 0.036, 0.02], [0, 0, 0], true);
    }
    return { ...hd, h };
  });

  const legs = [
    { s: -1, z: 0.28, rear: false, ph: 0 },
    { s: 1, z: 0.28, rear: false, ph: PI },
    { s: -1, z: -0.28, rear: true, ph: PI },
    { s: 1, z: -0.28, rear: true, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * 0.22, -0.04, d.z]);
    rod(leg, coat, [0, 0, 0], [0, -0.28, 0], 0.082, 0.058, 6);
    rod(leg, mane, [0, -0.28, 0], [0, -0.52, 0.02], 0.058, 0.046, 6);
    rock(leg, coat, [0, -0.53, 0.08], [0.068, 0.036, 0.1], [0, 0, 0], true);
    for (const ci of [-1, 0, 1]) rod(leg, claw, [ci * 0.03, -0.54, 0.14], [ci * 0.035, -0.55, 0.24], 0.014, 0.003, 4);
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.58 * (1 - 0.56 * fall) + (walk ? Math.abs(sin(u)) * 0.05 : 0), strike * 0.36 - load * 0.1 - flinch * 0.1);
    body.rotation.set(strike * 0.16 - load * 0.2 - flinch * 0.22 + fall * 0.15, 0, fall * 0.18);
    body.scale.set(1 + 0.12 * fall, 1 - 0.64 * fall, 1 + 0.1 * fall);
    heads.forEach((hd, i) => {
      hd.h.rotation.set(strike * 0.28 - load * 0.18 + (idle ? sin(u + i) * 0.08 : 0), hd.yaw + (idle ? cos(u + i) * 0.1 : 0), 0);
    });
    tail.rotation.set(0, idle || walk ? sin(u) * 0.26 : 0, 0);
    for (const l of legs) {
      const swipe = attack && !l.rear ? -load * 0.65 + strike * 0.8 : 0;
      l.leg.rotation.set(walk ? sin(u + l.ph) * 0.5 : swipe, 0, fall * l.s * 1.15);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 3. THREE-HEADED SIRRUSH — Epic CR 28 Large gold-and-crimson three-headed Mesopotamian dragon-chimera
function buildThreeHeadedSirrush(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const gold = 0xd69b2a;
  const crimson = 0x8f241c;
  const belly = 0xf2d994;
  const horn = 0x261a16;
  const talon = 0xf5c838;
  const eye = lit(0x4dff9e);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.58, 0]);

  rock(body, gold, [0, 0.04, 0.08], [0.24, 0.22, 0.44], [0, 0, 0], true);
  rock(body, crimson, [0, 0.16, 0.12], [0.2, 0.12, 0.36], [0, 0, 0], true);
  rock(body, belly, [0, -0.09, 0.08], [0.18, 0.12, 0.36], [0, 0, 0], true);

  const tail = joint(body, "Tail", [0, 0.06, -0.36]);
  rod(tail, gold, [0, 0, 0], [0, 0.1, -0.38], 0.06, 0.034, 6);
  rod(tail, crimson, [0, 0.1, -0.38], [0, 0.2, -0.68], 0.034, 0.012, 6);

  // THREE articulated horned dragon-serpent necks & heads!
  const necks = [-1, 0, 1].map((ni) => {
    const n = joint(body, `Neck${ni + 1}`, [ni * 0.15, 0.16 + (ni === 0 ? 0.04 : 0), 0.36]);
    rod(n, ni === 0 ? gold : crimson, [0, -0.02, -0.02], [ni * 0.12, 0.34, 0.2], 0.088, 0.062, 6);
    const hx = ni * 0.12;
    const hy = 0.36;
    const hz = 0.22;
    rock(n, gold, [hx, hy, hz], [0.09, 0.078, 0.12], [0, ni * 0.24, 0], true);
    rod(n, gold, [hx, hy - 0.01, hz + 0.08], [hx + ni * 0.04, hy - 0.02, hz + 0.26], 0.06, 0.034, 6);
    rod(n, 0xd92938, [hx + ni * 0.04, hy - 0.03, hz + 0.24], [hx + ni * 0.05, hy - 0.03, hz + 0.36], 0.008, 0.003, 4);
    for (const s of SIDES) {
      rock(n, eye, [hx + s * 0.055, hy + 0.03, hz + 0.09], [0.018, 0.018, 0.016], [0, 0, 0], true);
      rod(n, horn, [hx + s * 0.048, hy + 0.07, hz - 0.02], [hx + s * 0.1, hy + 0.22, hz - 0.12], 0.018, 0.004, 5);
    }
    return { ni, n };
  });

  const legs = [
    { s: -1, z: 0.28, rear: false, ph: 0 },
    { s: 1, z: 0.28, rear: false, ph: PI },
    { s: -1, z: -0.26, rear: true, ph: PI },
    { s: 1, z: -0.26, rear: true, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * 0.19, -0.04, d.z]);
    rod(leg, d.rear ? crimson : gold, [0, 0, 0], [0, -0.28, d.rear ? -0.04 : 0.02], 0.07, 0.048, 6);
    rod(leg, d.rear ? talon : gold, [0, -0.28, d.rear ? -0.04 : 0.02], [0, -0.52, 0.02], 0.046, 0.036, 6);
    rock(leg, d.rear ? talon : belly, [0, -0.53, 0.06], [0.06, 0.032, 0.088], [0, 0, 0], true);
    for (const ci of [-1, 0, 1]) rod(leg, horn, [ci * 0.028, -0.54, 0.12], [ci * 0.036, -0.55, 0.22], 0.013, 0.003, 4);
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.58 * (1 - 0.58 * fall) + (walk ? Math.abs(sin(u)) * 0.05 : 0), strike * 0.36 - load * 0.1 - flinch * 0.1);
    body.rotation.set(strike * 0.16 - load * 0.22 - flinch * 0.22 + fall * 0.16, 0, fall * 0.16);
    body.scale.set(1 + 0.1 * fall, 1 - 0.66 * fall, 1 + 0.1 * fall);
    for (const nk of necks) {
      nk.n.rotation.set(strike * 0.38 - load * 0.24 + fall * 1.0 + (idle ? sin(u + nk.ni) * 0.1 : 0), nk.ni * 0.16 + (idle ? cos(u + nk.ni) * 0.14 : 0), 0);
    }
    tail.rotation.set(0, idle || walk ? sin(u) * 0.28 : 0, 0);
    for (const l of legs) {
      const swipe = attack && !l.rear ? -load * 0.65 + strike * 0.82 : 0;
      l.leg.rotation.set(walk ? sin(u + l.ph) * 0.5 : swipe, 0, fall * l.s * 1.15);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 4, 5, 6. CELESTIAL ANGELS (Astral Deva golden-bronze + disruption mace; Planetar emerald + greatsword; Solar silver + 4 gold-tipped wings + sunburst halo + flaming greatsword)
function buildAngel(tier: "deva" | "planetar" | "solar", impactCueMs: number) {
  const { rock, rod, box, loop, lit, finish } = sculpt();
  const skin = tier === "deva" ? 0xdba96b : tier === "planetar" ? 0x3b8c5c : 0xdce4f0;
  const robe = tier === "deva" ? 0xf2ede0 : tier === "planetar" ? 0xeef5eb : 0xfaf7ef;
  const gold = 0xf0be38;
  const wingWhite = 0xf7f8fc;
  const wingTip = tier === "solar" ? lit(0xffe16b) : 0xdce4f0;
  const eye = lit(tier === "solar" ? 0xffffff : 0xffe875);
  const bladeGlow = lit(tier === "solar" ? 0xffb838 : tier === "deva" ? 0xfff08a : 0x88e6ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.54, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.1, -0.02, 0]);
    rod(leg, robe, [0, 0, 0], [0, -0.46, 0], 0.062, 0.048, 6);
    box(leg, gold, [0, -0.48, 0.035], [0.088, 0.052, 0.135], [0, 0, 0], 0.018);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0.02, 0]);
  rod(torso, robe, [0, -0.24, 0], [0, 0.06, 0], 0.21, 0.135, 8);
  box(torso, tier === "solar" ? gold : robe, [0, 0.22, 0], [0.34, 0.38, 0.21], [0, 0, 0], 0.04);
  box(torso, gold, [0, 0.04, 0], [0.36, 0.08, 0.23], [0, 0, 0], 0.02);
  for (const s of SIDES) rock(torso, gold, [s * 0.22, 0.36, 0], [0.088, 0.068, 0.098], [0, 0, s * -0.2], true);

  // Majestic sweeping feathered angel wings (4 wings for Solar, 2 broad wings for Deva/Planetar!)
  const wingPairs = tier === "solar" ? [0.34, 0.16] : [0.3];
  const wings = wingPairs.flatMap((wy, pi) =>
    SIDES.map((s) => {
      const w = joint(torso, `Wing${pi}_${s < 0 ? "R" : "L"}`, [s * 0.14, wy, -0.11]);
      const span = pi === 0 ? (tier === "deva" ? 0.56 : 0.68) : 0.52;
      rod(w, gold, [0, 0, 0], [s * span * 0.65, 0.24 - pi * 0.12, -0.08], 0.036, 0.022, 5);
      rock(w, wingWhite, [s * span * 0.48, 0.12 - pi * 0.12, -0.11], [span * 0.5, 0.18, 0.03], [0, 0, s * (0.28 - pi * 0.25)], true);
      rock(w, wingTip, [s * span * 0.85, 0.02 - pi * 0.14, -0.13], [span * 0.34, 0.14, 0.024], [0, 0, s * -0.18], true);
      return { s, pi, w };
    }),
  );

  const head = joint(torso, "Head", [0, 0.43, 0.01]);
  rock(head, skin, [0, 0.1, 0], [0.1, 0.108, 0.1], [0, 0, 0], true);
  if (tier === "deva") {
    rock(head, gold, [0, 0.14, -0.03], [0.115, 0.09, 0.115], [0, 0, 0], true);
    rock(head, gold, [0, 0.03, -0.1], [0.11, 0.16, 0.05], [0.15, 0, 0], true);
  }
  // Radiant celestial halo (Solar gets an ornate starburst halo!)
  loop(head, lit(0xffe875), [0, 0.24, -0.01], tier === "solar" ? 0.15 : 0.115, 0.016, [PI / 2, 0, 0], 18);
  if (tier === "solar") {
    for (let ri = 0; ri < 8; ri++) {
      const a = (ri / 8) * PI * 2;
      rod(head, lit(0xffe16b), [cos(a) * 0.14, 0.24, sin(a) * 0.14 - 0.01], [cos(a) * 0.24, 0.26, sin(a) * 0.24 - 0.01], 0.014, 0.004, 4);
    }
  }
  for (const s of SIDES) rock(head, eye, [s * 0.04, 0.11, 0.095], [0.02, 0.018, 0.014], [0, 0, 0], true);

  // Right arm + celestial weapon
  const armR = joint(torso, "ArmR", [-0.22, 0.34, 0]);
  rod(armR, skin, [0, 0, 0], [-0.04, -0.2, 0.08], 0.048, 0.038, 6);
  if (tier === "deva") {
    // Blazing Heavy Mace of Disruption!
    rod(armR, gold, [-0.04, -0.2, 0.06], [-0.04, -0.18, 0.5], 0.022, 0.022, 6);
    rock(armR, bladeGlow, [-0.04, -0.18, 0.54], [0.09, 0.09, 0.09], [0, 0, 0], true);
  } else {
    // Colossal radiant Celestial Greatsword!
    box(armR, gold, [-0.04, -0.19, 0.18], [0.22, 0.036, 0.032], [0, 0, 0], 0.01);
    box(armR, bladeGlow, [-0.04, -0.19, 0.54], [0.056, 0.02, 0.72], [0, 0, 0], 0.008);
  }

  const armL = joint(torso, "ArmL", [0.22, 0.34, 0]);
  rod(armL, skin, [0, 0, 0], [0.04, -0.2, 0.08], 0.048, 0.038, 6);
  rock(armL, gold, [0.04, -0.21, 0.12], [0.04, 0.04, 0.045], [0, 0, 0], true);

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    const flap = idle ? sin(u) * 0.22 : walk ? sin(u * 2) * 0.48 : attack ? (strike - load) * 0.42 : 0;
    body.position.set(0, 0.54 * (1 - 0.68 * fall), strike * 0.34 - load * 0.1 - flinch * 0.09);
    body.rotation.set((walk ? 0.16 : 0) + strike * 0.16 - load * 0.16 - flinch * 0.24 + fall * 1.48, strike * 0.16 - load * 0.2, fall * 0.08);
    body.scale.set(1, 1 - 0.42 * fall, 1);
    armR.rotation.set(-load * 1.1 + strike * 0.08 - fall * 1.48, 0, -0.06 - fall * 0.3);
    armL.rotation.set(load * 0.2 - strike * 0.22 - fall * 1.2, 0.2, 0.08 + fall * 0.35);
    for (const wg of wings) wg.w.rotation.set(0, wg.s * (0.28 + flap * (1 - fall)) - fall * wg.s * 0.55, wg.s * (flap * 0.35 * (1 - fall) - fall * 0.35));
    for (const l of legs) l.leg.rotation.set(walk ? 0.22 + sin(u + (l.s > 0 ? 0 : PI)) * 0.16 : 0, 0, 0);
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.18 + sin(u * 2) * 0.05 : attack ? strike * 0.08 : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 7. BALOR — Towering Large crimson abyssal demon lord with bull horns, bat wings, lightning vorpal greatsword & blazing fire whip
function buildBalor(impactCueMs: number) {
  const { rock, rod, box, lit, finish } = sculpt();
  const skin = 0x8f1a1c;
  const dark = 0x261216;
  const wingMem = 0x3b1218;
  const flame = lit(0xff6b1a);
  const lightning = lit(0x66e6ff);
  const eye = lit(0xffe138);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.56, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.14, -0.02, 0]);
    rod(leg, skin, [0, 0, 0], [0, -0.26, 0.05], 0.095, 0.072, 6);
    rod(leg, dark, [0, -0.26, 0.05], [0, -0.5, -0.02], 0.068, 0.052, 6);
    box(leg, dark, [0, -0.52, 0.04], [0.11, 0.06, 0.16], [0, 0, 0], 0.02);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0.04, 0]);
  rock(torso, skin, [0, 0.24, 0], [0.27, 0.26, 0.19], [0, 0, 0], true);
  rock(torso, dark, [0, 0.02, 0], [0.21, 0.12, 0.16], [0, 0, 0], true);
  // Blazing abyssal fire spines wreathing shoulders & back
  for (const s of SIDES) {
    rod(torso, flame, [s * 0.24, 0.36, -0.02], [s * 0.38, 0.56, -0.08], 0.052, 0.008, 5);
  }
  rod(torso, flame, [0, 0.4, -0.1], [0, 0.62, -0.18], 0.058, 0.01, 5);

  // Huge tattered volcanic bat demon wings
  const wings = SIDES.map((s) => {
    const w = joint(torso, s < 0 ? "WingR" : "WingL", [s * 0.16, 0.34, -0.12]);
    rod(w, dark, [0, 0, 0], [s * 0.62, 0.38, -0.1], 0.042, 0.02, 5);
    rock(w, wingMem, [s * 0.38, 0.16, -0.14], [0.36, 0.24, 0.032], [0, 0, s * 0.24], true);
    rock(w, flame, [s * 0.66, 0.08, -0.16], [0.22, 0.18, 0.024], [0, 0, s * -0.2], true);
    return { s, w };
  });

  const head = joint(torso, "Head", [0, 0.48, 0.02]);
  rock(head, skin, [0, 0.1, 0.02], [0.125, 0.12, 0.13], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.052, 0.12, 0.125], [0.024, 0.02, 0.018], [0, 0, 0], true);
    // Sweeping obsidian bull-demon horns!
    rod(head, dark, [s * 0.09, 0.18, 0.02], [s * 0.28, 0.3, 0.08], 0.042, 0.022, 6);
    rod(head, dark, [s * 0.28, 0.3, 0.08], [s * 0.24, 0.42, 0.2], 0.022, 0.005, 5);
    rod(head, 0xf2ebd8, [s * 0.045, 0.04, 0.14], [s * 0.045, -0.02, 0.15], 0.014, 0.003, 4);
  }

  // Right arm: crackling Vorpal Lightning Greatsword!
  const armR = joint(torso, "ArmR", [-0.28, 0.36, 0]);
  rod(armR, skin, [0, 0, 0], [-0.06, -0.22, 0.1], 0.072, 0.056, 6);
  box(armR, dark, [-0.06, -0.22, 0.18], [0.22, 0.042, 0.036], [0, 0, 0], 0.01);
  box(armR, lightning, [-0.06, -0.22, 0.56], [0.062, 0.022, 0.74], [0, 0, 0], 0.008);

  // Left arm: blazing coiled Abyssal Fire Whip!
  const armL = joint(torso, "ArmL", [0.28, 0.36, 0]);
  rod(armL, skin, [0, 0, 0], [0.06, -0.22, 0.1], 0.072, 0.056, 6);
  rod(armL, flame, [0.06, -0.22, 0.14], [0.18, -0.12, 0.42], 0.026, 0.018, 5);
  rod(armL, lit(0xffe14d), [0.18, -0.12, 0.42], [0.02, -0.2, 0.7], 0.018, 0.006, 5);

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    const flap = idle ? sin(u) * 0.22 : walk ? sin(u * 2) * 0.48 : attack ? (strike - load) * 0.45 : 0;
    body.position.set(0, 0.56 * (1 - 0.68 * fall), strike * 0.36 - load * 0.1 - flinch * 0.1);
    body.rotation.set((walk ? 0.16 : 0) + strike * 0.16 - load * 0.18 - flinch * 0.24 + fall * 1.5, strike * 0.18 - load * 0.22, fall * 0.08);
    body.scale.set(1, 1 - 0.42 * fall, 1);
    armR.rotation.set(-load * 1.15 + strike * 0.1 - fall * 1.48, 0, -0.06 - fall * 0.35);
    armL.rotation.set(load * 0.3 - strike * 0.25 - fall * 1.4, 0.15, 0.08 + fall * 0.4);
    for (const wg of wings) wg.w.rotation.set(0, wg.s * (0.28 + flap * (1 - fall)) - fall * wg.s * 0.58, wg.s * (flap * 0.35 * (1 - fall) - fall * 0.35));
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.38 : 0, 0, 0);
    const lift = idle ? (1 - cos(u)) * 0.045 : walk ? 0.16 + sin(u * 2) * 0.05 : attack ? strike * 0.07 : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 8. BEHEMOTH EAGLE — Colossal CR 18 mythic golden-bronze sky-lord eagle with monumental soaring pinions & radiant crest
function buildBehemothEagle(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const bronze = 0x7a481e;
  const darkBronze = 0x3b220e;
  const gold = 0xf2c238;
  const ivory = 0xf7f0dc;
  const glow = lit(0xffe166);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.42, 0]);

  rock(body, bronze, [0, 0.03, 0], [0.18, 0.16, 0.3], [-0.26, 0, 0], true);
  rock(body, gold, [0, 0.06, 0.08], [0.15, 0.12, 0.2], [-0.26, 0, 0], true);

  const tail = joint(body, "Tail", [0, -0.05, -0.26]);
  for (const fi of [-2, -1, 0, 1, 2]) {
    rod(tail, fi % 2 === 0 ? ivory : gold, [fi * 0.032, 0, 0], [fi * 0.085, -0.05, -0.32], 0.032, 0.016, 5);
  }

  const head = joint(body, "Head", [0, 0.16, 0.24]);
  rock(head, ivory, [0, 0.05, 0.02], [0.115, 0.11, 0.13], [0, 0, 0], true);
  // Mythic golden feather crown crest!
  for (let ci = 0; ci < 3; ci++) rod(head, gold, [0, 0.14, 0.04 - ci * 0.04], [0, 0.26, -0.06 - ci * 0.05], 0.024, 0.006, 5);
  rod(head, gold, [0, 0.04, 0.12], [0, 0.01, 0.27], 0.052, 0.022, 6);
  rod(head, gold, [0, 0.01, 0.26], [0, -0.06, 0.29], 0.022, 0.006, 5);
  for (const s of SIDES) rock(head, glow, [s * 0.068, 0.07, 0.095], [0.022, 0.02, 0.018], [0, 0, 0], true);

  const wings = SIDES.map((s) => {
    const inner = joint(body, s < 0 ? "WingR" : "WingL", [s * 0.15, 0.08, 0.06]);
    rock(inner, bronze, [s * 0.28, 0.05, -0.04], [0.3, 0.042, 0.2], [0.08, 0, s * 0.14], true);
    const outer = joint(inner, s < 0 ? "WingTipR" : "WingTipL", [s * 0.5, 0.07, -0.03]);
    rock(outer, darkBronze, [s * 0.22, -0.01, -0.05], [0.25, 0.03, 0.15], [0.1, 0, s * -0.14], true);
    for (let f = 0; f < 5; f++) {
      rod(outer, f % 2 === 0 ? gold : darkBronze, [s * 0.34, -0.01, 0.05 - f * 0.05], [s * 0.56, 0.01 - f * 0.015, 0.02 - f * 0.075], 0.02, 0.007, 4);
    }
    return { s, inner, outer };
  });

  const talons = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "TalonR" : "TalonL", [s * 0.095, -0.1, 0.02]);
    rod(leg, bronze, [0, 0, 0], [0, -0.14, 0.02], 0.055, 0.034, 6);
    rod(leg, gold, [0, -0.14, 0.02], [0, -0.27, 0.06], 0.03, 0.022, 5);
    for (const ci of [-1, 0, 1]) rod(leg, 0x1e1814, [ci * 0.03, -0.27, 0.06], [ci * 0.042, -0.31, 0.17], 0.014, 0.003, 4);
    return { s, leg };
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    const flap = idle ? sin(u) * 0.26 : walk ? sin(u * 2) * 0.54 : attack ? (strike - load) * 0.5 : 0;
    body.position.set(0, 0.42, strike * 0.36 - load * 0.12 - flinch * 0.09);
    body.rotation.set((walk ? 0.18 : 0) + strike * 0.28 - load * 0.24 - flinch * 0.26 + fall * 0.22, 0, fall * 0.06);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    for (const w of wings) {
      w.inner.rotation.set(0, -fall * w.s * 0.68, w.s * (flap * (1 - fall)));
      w.outer.rotation.set(0, -fall * w.s * 0.58, w.s * ((flap * 0.45 - 0.12) * (1 - fall)));
    }
    for (const tl of talons) tl.leg.rotation.set(attack ? -0.95 * strike + 0.35 * load : fall * 1.15, 0, 0);
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.2 + sin(u * 2) * 0.05 : attack ? strike * 0.08 : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 9. BEHEMOTH GORILLA — Huge CR 19 silver-platinum-backed primordial outsider gorilla with crushing fists & primeval crest
function buildBehemothGorilla(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const fur = 0x22242c;
  const silver = 0xbec7d6;
  const face = 0x3b3538;
  const eye = lit(0xffb838);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.56, 0]);

  // Titanic barrel chest & gleaming platinum silverback mantle!
  rock(body, fur, [0, 0.18, 0.1], [0.34, 0.32, 0.3], [-0.3, 0, 0], true);
  rock(body, silver, [0, 0.26, -0.06], [0.32, 0.24, 0.34], [-0.28, 0, 0], true);
  rock(body, fur, [0, -0.06, -0.16], [0.26, 0.22, 0.24], [0, 0, 0], true);

  const head = joint(body, "Head", [0, 0.42, 0.28]);
  rock(head, fur, [0, 0.05, 0], [0.16, 0.17, 0.16], [0, 0, 0], true);
  rock(head, silver, [0, 0.2, -0.01], [0.11, 0.1, 0.13], [0, 0, 0], true); // sagittal silver crest
  rock(head, face, [0, 0.02, 0.14], [0.13, 0.11, 0.1], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.062, 0.07, 0.18], [0.024, 0.022, 0.02], [0, 0, 0], true);
    rod(head, 0xf7eed8, [s * 0.048, -0.04, 0.21], [s * 0.048, -0.11, 0.22], 0.016, 0.003, 4);
  }

  // Massive crushing gorilla forearms (reaching cleanly to ground!)
  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.35, 0.24, 0.14]);
    rod(a, silver, [0, 0, 0], [s * 0.08, -0.32, 0.1], 0.125, 0.105, 7);
    rod(a, fur, [s * 0.08, -0.32, 0.1], [s * 0.06, -0.68, 0.18], 0.11, 0.098, 7);
    rock(a, face, [s * 0.06, -0.72, 0.22], [0.12, 0.095, 0.13], [0, 0, 0], true);
    return { s, a };
  });

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.22, -0.1, -0.18]);
    rod(leg, fur, [0, 0, 0], [0, -0.4, 0.04], 0.11, 0.088, 6);
    rock(leg, face, [0, -0.42, 0.08], [0.095, 0.055, 0.13], [0, 0, 0], true);
    return { s, leg };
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.56 * (1 - 0.58 * fall) + (walk ? Math.abs(sin(u)) * 0.05 : 0), strike * 0.36 - load * 0.1 - flinch * 0.1);
    body.rotation.set(strike * 0.22 - load * 0.3 - flinch * 0.24 + fall * 0.26, 0, fall * 0.08);
    body.scale.set(1 + 0.1 * fall, 1 - 0.68 * fall, 1 + 0.1 * fall);
    for (const ar of arms) ar.a.rotation.set(-load * 1.25 + strike * 0.25 - fall * 1.48 + (walk ? sin(u + (ar.s > 0 ? 0 : PI)) * 0.45 : 0), 0, ar.s * fall * 0.72);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? PI : 0)) * 0.45 : fall * 1.38, 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 10. CHICHIMEC — Epic CR 21 Medium six-winged serpentine cosmic abomination (NO humanoid legs!)
function buildChichimec(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const bodyCol = 0x5c1824;
  const band = 0x1e2633;
  const turquoise = 0x29b5a6;
  const gold = 0xf0be38;
  const eye = lit(0x52ff9e);
  const maw = lit(0xff5238);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.42, 0]);

  // Sinuous floating legless feathered-serpent spine (3 articulated segments)
  rock(body, bodyCol, [0, 0.04, 0.06], [0.13, 0.12, 0.26], [0, 0, 0], true);
  rock(body, gold, [0, 0.14, 0.08], [0.09, 0.045, 0.2], [0, 0, 0], true);

  const tail0 = joint(body, "Tail0", [0, 0.0, -0.18]);
  rod(tail0, band, [0, 0, 0], [0, -0.08, -0.26], 0.105, 0.072, 7);
  const tail1 = joint(tail0, "Tail1", [0, -0.08, -0.26]);
  rod(tail1, turquoise, [0, 0, 0], [0, -0.14, -0.28], 0.07, 0.022, 6);

  // Cosmic radiant feathered serpent head with glowing jagged circular maw!
  const head = joint(body, "Head", [0, 0.12, 0.26]);
  rock(head, bodyCol, [0, 0.02, 0.04], [0.11, 0.1, 0.13], [0, 0, 0], true);
  rock(head, maw, [0, 0.0, 0.15], [0.065, 0.065, 0.04], [0, 0, 0], true);
  for (let fi = 0; fi < 6; fi++) {
    const a = (fi / 6) * PI * 2;
    rod(head, fi % 2 === 0 ? turquoise : gold, [cos(a) * 0.08, 0.03 + sin(a) * 0.08, 0.04], [cos(a) * 0.2, 0.05 + sin(a) * 0.2, -0.06], 0.022, 0.005, 4);
  }
  for (const s of SIDES) rock(head, eye, [s * 0.072, 0.065, 0.1], [0.024, 0.022, 0.02], [0, 0, 0], true);

  // SIX wide razor-feathered wings arrayed along flanks!
  const wings = [0.16, 0.0, -0.16].flatMap((z, wi) =>
    SIDES.map((s) => {
      const w = joint(body, `Wing${wi}_${s < 0 ? "R" : "L"}`, [s * 0.11, 0.08, z]);
      const span = wi === 0 ? 0.56 : wi === 1 ? 0.48 : 0.38;
      const col = wi === 0 ? bodyCol : wi === 1 ? turquoise : gold;
      rod(w, gold, [0, 0, 0], [s * span, 0.1, -0.05], 0.024, 0.008, 5);
      rock(w, col, [s * span * 0.55, 0.04, -0.07], [span * 0.56, 0.024, 0.11], [0.1, 0, s * 0.14], true);
      return { s, wi, w };
    }),
  );

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.42, strike * 0.34 - load * 0.1 - flinch * 0.09);
    body.rotation.set(strike * 0.22 - load * 0.18 - flinch * 0.26 + fall * 0.22, 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    tail0.rotation.set(idle || walk ? sin(u) * 0.22 : 0, 0, 0);
    tail1.rotation.set(idle || walk ? cos(u) * 0.28 : 0, 0, 0);
    for (const wg of wings) {
      const ph = wg.wi * 0.7;
      const flap = idle ? sin(u * 2 + ph) * 0.32 : walk ? sin(u * 2 + ph) * 0.56 : attack ? (strike - load) * 0.65 : 0;
      wg.w.rotation.set(0, -fall * wg.s * 0.68 + (attack && wg.wi === 0 ? wg.s * strike * 0.45 : 0), wg.s * (flap * (1 - fall)));
    }
    const lift = idle ? (1 - cos(u * 2)) * 0.05 : walk ? 0.18 + sin(u * 2) * 0.05 : attack ? strike * 0.08 : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  tarrasque: buildTarrasque,
  tayellah: buildTayellah,
  "three-headed-sirrush": buildThreeHeadedSirrush,
  "angel-astral-deva": (c) => buildAngel("deva", c),
  "angel-planetar": (c) => buildAngel("planetar", c),
  "angel-solar": (c) => buildAngel("solar", c),
  balor: buildBalor,
  "behemoth-eagle": buildBehemothEagle,
  "behemoth-gorilla": buildBehemothGorilla,
  chichimec: buildChichimec,
};

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const manifest: Array<{
    id: string;
    label: string;
    size: string;
    targetHeight: number;
    url: string;
    bytes: number;
    sha256: string;
    clips: { name: string; duration: number }[];
  }> = [];

  for (const token of BESTIARIO_LOTE39_TOKENS) {
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = builder(token.impactCueMs ?? 480);
    const outPath = resolve(OUT_DIR, `${token.id}.glb`);
    await exportGlb(root, clips, outPath);
    const buf = readFileSync(outPath);
    const sha256 = createHash("sha256").update(buf).digest("hex");
    manifest.push({
      id: token.id,
      label: token.label,
      size: token.size,
      targetHeight: token.targetHeight,
      url: token.url,
      bytes: buf.length,
      sha256,
      clips: clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(4)) })),
    });
    console.log(`Built ${token.id}.glb (${buf.length} bytes)`);
  }

  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Manifest written: ${MANIFEST_PATH} (${manifest.length} entries)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
