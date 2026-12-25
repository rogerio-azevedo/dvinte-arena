import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE25_TOKENS } from "../../../lib/minis/bestiario-lote25";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote25/manifest.json");
const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function bakeClips(root: T.Group, pose: (name: string, t: number) => void, impactCueMs: number) {
  return bakeUndeadClips(root, pose, {
    Idle: 2.2,
    Walk: 1.0,
    Attack: Number(Math.max(0.82, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.56,
    Death: 1.08,
  });
}

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
}

function tuneMaterials(root: T.Group, opts: { roughness?: number; metalness?: number; opacity?: number }) {
  root.traverse((obj) => {
    if (obj instanceof T.Mesh && obj.material instanceof T.MeshStandardMaterial) {
      if (opts.roughness !== undefined) obj.material.roughness = opts.roughness;
      if (opts.metalness !== undefined) obj.material.metalness = opts.metalness;
      if (opts.opacity !== undefined) {
        obj.material.transparent = true;
        obj.material.opacity = opts.opacity;
      }
    }
  });
}

// 1. PHANTOM FUNGUS — Ghostly translucent mottled mushroom stalk with wide toothed maw & 4 scurrying root-legs
function buildPhantomFungus(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const stalkGhost = 0xc8dcd6;
  const capGhost = 0x7aa99e;
  const rootColor = 0x6f7f73;
  const tooth = lit(0xe8fff8);
  const glow = lit(0x7efce8);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.26, 0]);

  // Translucent mottled stalk + bulbous cap
  const stalk = joint(body, "Stalk", [0, 0, 0]);
  rod(stalk, stalkGhost, [0, 0, 0], [0, 0.46, 0.02], 0.16, 0.2, 8);
  rock(stalk, capGhost, [0, 0.54, 0.02], [0.34, 0.18, 0.32], [0, 0, 0], true);
  rock(stalk, stalkGhost, [0, 0.42, 0.02], [0.27, 0.08, 0.26], [0, 0, 0], true);
  for (const [sx, sy, sz] of [[-0.18, 0.62, 0.12], [0.16, 0.63, -0.06], [0.02, 0.68, 0.08], [-0.08, 0.6, -0.16]] as const) {
    rock(stalk, glow, [sx, sy, sz], [0.055, 0.025, 0.05], [0, 0, 0], true);
  }

  // Gaping glowing maw in upper stalk + hinged lower jaw
  const jaw = joint(stalk, "Jaw", [0, 0.28, 0.15]);
  rock(stalk, 0x1a3836, [0, 0.34, 0.16], [0.14, 0.075, 0.07], [0, 0, 0], true);
  for (let i = -2; i <= 2; i++) {
    rod(stalk, tooth, [i * 0.042, 0.38, 0.21], [i * 0.038, 0.33, 0.22], 0.014, 0.004, 4);
    rod(jaw, tooth, [i * 0.038, -0.01, 0.05], [i * 0.035, 0.035, 0.06], 0.013, 0.004, 4);
  }
  rock(jaw, stalkGhost, [0, -0.03, 0.03], [0.14, 0.045, 0.08], [0, 0, 0], true);

  // 4 scurrying root-legs
  const legs = [
    { name: "FR", a: 0.75, phase: 0 },
    { name: "FL", a: -0.75, phase: PI },
    { name: "BR", a: 2.35, phase: PI },
    { name: "BL", a: -2.35, phase: 0 },
  ].map((d) => {
    const leg = joint(body, `Root_${d.name}`, [sin(d.a) * 0.14, 0.04, cos(d.a) * 0.14]);
    rod(leg, rootColor, [0, 0, 0], [sin(d.a) * 0.14, -0.14, cos(d.a) * 0.14], 0.048, 0.034, 5);
    rod(leg, rootColor, [sin(d.a) * 0.14, -0.14, cos(d.a) * 0.14], [sin(d.a) * 0.2, -0.28, cos(d.a) * 0.2], 0.034, 0.018, 5);
    return { ...d, leg };
  });

  finish();
  optimizeBipedGeometry(root);
  tuneMaterials(root, { roughness: 0.38, metalness: 0.08, opacity: 0.78 });

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const load = attack ? bell(t, 0, 0.22, 0.44) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.86) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.26 * (1 - 0.55 * fall) + (walk ? Math.abs(sin(u)) * 0.03 : 0), strike * 0.22 - load * 0.08 - flinch * 0.06);
    body.rotation.set(strike * 0.32 - load * 0.22 - flinch * 0.24, idle ? sin(u) * 0.08 : 0, 0);
    body.scale.set(1 + 0.22 * fall, 1 - 0.58 * fall, 1 + 0.22 * fall);

    stalk.rotation.set(idle ? sin(u) * 0.06 : strike * 0.28 - load * 0.15, walk ? sin(u) * 0.08 : 0, idle ? cos(u) * 0.05 : 0);
    jaw.rotation.set(0.12 + (idle ? sin(u * 2) * 0.08 : 0) + load * 0.55 + strike * 0.65 - fall * 0.1, 0, 0);

    for (const l of legs) {
      const s = walk ? sin(u + l.phase) : 0;
      l.leg.rotation.set(s * 0.34, 0, (l.a > 0 ? 1 : -1) * fall * 0.6);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2. SHRIEKER — Purple-spotted alarm mushroom with pulsing acoustic gill-vents & baby caps
function buildShrieker(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const stem = 0xd6c7d8;
  const cap = 0x6b2f7a;
  const spot = 0xb874cf;
  const gillGlow = lit(0xf46cff);
  const darkGill = 0x3b1847;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.05, 0]);

  // Thick fluted mushroom stem + tiny flanking baby mushrooms at base
  const stalk = joint(body, "Stalk", [0, 0, 0]);
  rock(body, 0x4b403c, [0, 0.04, 0], [0.28, 0.06, 0.28], [0, 0, 0], true);
  rod(stalk, stem, [0, 0.04, 0], [0, 0.52, 0], 0.18, 0.14, 8);
  for (const [bx, bz, h, r] of [[-0.2, 0.14, 0.2, 0.09], [0.21, 0.1, 0.17, 0.08], [0.16, -0.17, 0.15, 0.07]] as const) {
    rod(body, stem, [bx, 0.04, bz], [bx * 1.05, 0.04 + h, bz * 1.05], r * 0.35, r * 0.28, 6);
    rock(body, cap, [bx * 1.05, 0.06 + h, bz * 1.05], [r, r * 0.55, r], [0, 0, 0], true);
  }

  // Acoustic gill ring & bulbous spotted dome cap
  const capGroup = joint(stalk, "Cap", [0, 0.52, 0]);
  rock(capGroup, darkGill, [0, -0.02, 0], [0.34, 0.07, 0.34], [0, 0, 0], true);
  rock(capGroup, cap, [0, 0.14, 0], [0.42, 0.24, 0.42], [0, 0, 0], true);
  rock(capGroup, cap, [0, 0.26, 0], [0.28, 0.15, 0.28], [0, 0, 0], true);

  // Glowing acoustic vents/mouths around front rim that flare forward on Attack!
  const acousticRing = joint(capGroup, "AcousticRing", [0, 0.03, 0.16]);
  for (let i = -2; i <= 2; i++) {
    const ang = i * 0.44;
    rock(acousticRing, gillGlow, [sin(ang) * 0.24, 0.02, cos(ang) * 0.18], [0.055, 0.065, 0.06], [0, ang, 0], true);
  }
  for (const [sx, sy, sz] of [[-0.22, 0.22, 0.22], [0.24, 0.2, 0.18], [0, 0.34, 0.14], [-0.18, 0.26, -0.2], [0.2, 0.25, -0.18]] as const) {
    rock(capGroup, spot, [sx, sy, sz], [0.065, 0.032, 0.06], [0, 0, 0], true);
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
    const load = attack ? bell(t, 0, 0.22, 0.44) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.86) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    const swell = 1 + strike * 0.24 - load * 0.1;
    body.position.set(0, 0.05, strike * 0.12 - flinch * 0.06);
    body.scale.set(1 + 0.26 * fall, 1 - 0.62 * fall, 1 + 0.26 * fall);

    stalk.rotation.set(strike * 0.35 - load * 0.18 - flinch * 0.24 + (walk ? sin(u) * 0.12 : 0), 0, walk ? cos(u) * 0.12 : idle ? sin(u) * 0.06 : 0);
    capGroup.scale.set(swell, 1 + strike * 0.14 - load * 0.14, swell);
    capGroup.rotation.set(strike * 0.24 - load * 0.18, idle ? sin(u) * 0.08 : 0, 0);
    acousticRing.position.set(0, 0.03, 0.16 + strike * 0.16);
    acousticRing.scale.setScalar(1 + strike * 0.45 + (idle ? sin(u * 2) * 0.08 : 0));
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 3. TENDRICULOS — Massive hulking mossy-bark plant monster with gaping belly-maw & 2 vine-whip arms
function buildTendriculos(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.68;
  const moss = 0x2f5427;
  const bark = 0x4b3b24;
  const leaf = 0x4d7c2f;
  const vine = 0x3b6626;
  const maw = 0x421a1e;
  const thorn = 0xd7cfa6;
  const eyeMat = lit(0xffb824);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.36 * sc, 0]);

  // Hulking mossy mound trunk & gnarled root base
  const torso = joint(body, "Torso", [0, 0, 0]);
  rock(torso, bark, [0, 0.42 * sc, 0], [0.46 * sc, 0.52 * sc, 0.42 * sc], [0, 0, 0], true);
  rock(torso, moss, [0, 0.66 * sc, -0.02 * sc], [0.5 * sc, 0.32 * sc, 0.44 * sc], [0, 0, 0], true);
  rock(torso, leaf, [0, 0.88 * sc, -0.04 * sc], [0.38 * sc, 0.2 * sc, 0.34 * sc], [0, 0, 0], true);

  // Two heavy root-legs
  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.28 * sc, 0.04 * sc, 0]);
    rod(leg, bark, [0, 0, 0], [s * 0.06 * sc, -0.34 * sc, 0.04 * sc], 0.16 * sc, 0.19 * sc, 6);
    rock(leg, moss, [s * 0.08 * sc, -0.34 * sc, 0.08 * sc], [0.18 * sc, 0.08 * sc, 0.24 * sc], [0, 0, 0], true);
    return { s, leg };
  });

  // Gaping toothed gullet in upper chest + amber glowing plant-eye nodes
  rock(torso, maw, [0, 0.5 * sc, 0.32 * sc], [0.24 * sc, 0.16 * sc, 0.14 * sc], [0, 0, 0], true);
  for (let i = -2; i <= 2; i++) {
    rod(torso, thorn, [i * 0.08 * sc, 0.62 * sc, 0.4 * sc], [i * 0.07 * sc, 0.53 * sc, 0.42 * sc], 0.024 * sc, 0.006 * sc, 4);
  }
  const jaw = joint(torso, "Jaw", [0, 0.36 * sc, 0.32 * sc]);
  rock(jaw, moss, [0, -0.05 * sc, 0.08 * sc], [0.24 * sc, 0.08 * sc, 0.18 * sc], [0, 0, 0], true);
  for (let i = -2; i <= 2; i++) {
    rod(jaw, thorn, [i * 0.075 * sc, -0.01 * sc, 0.14 * sc], [i * 0.068 * sc, 0.075 * sc, 0.16 * sc], 0.022 * sc, 0.005 * sc, 4);
  }
  for (const s of SIDES) {
    rock(torso, eyeMat, [s * 0.16 * sc, 0.78 * sc, 0.34 * sc], [0.055 * sc, 0.045 * sc, 0.04 * sc], [0, 0, 0], true);
  }

  // Two enormous gnarled thorny vine-arms + curling whip forearms
  const arms = SIDES.map((s) => {
    const sh = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.46 * sc, 0.66 * sc, 0.04 * sc]);
    rod(sh, bark, [0, 0, 0], [s * 0.24 * sc, -0.22 * sc, 0.18 * sc], 0.12 * sc, 0.095 * sc, 6);
    const whip = joint(sh, s < 0 ? "WhipR" : "WhipL", [s * 0.24 * sc, -0.22 * sc, 0.18 * sc]);
    rod(whip, vine, [0, 0, 0], [s * 0.12 * sc, -0.14 * sc, 0.42 * sc], 0.085 * sc, 0.045 * sc, 6);
    rod(whip, leaf, [s * 0.12 * sc, -0.14 * sc, 0.42 * sc], [s * 0.02 * sc, 0.02 * sc, 0.66 * sc], 0.045 * sc, 0.018 * sc, 5);
    rock(whip, thorn, [s * 0.12 * sc, -0.06 * sc, 0.34 * sc], [0.04 * sc, 0.07 * sc, 0.04 * sc], [0.5, 0, 0], true);
    return { s, sh, whip };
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
    const load = attack ? bell(t, 0, 0.24, 0.46) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.36 * sc * (1 - 0.52 * fall), strike * 0.28 * sc - load * 0.1 * sc - flinch * 0.1 * sc);
    body.scale.set(1 + 0.18 * fall, 1 - 0.58 * fall, 1 + 0.18 * fall);
    torso.rotation.set(strike * 0.34 - load * 0.2 - flinch * 0.24 + fall * 0.35, idle ? sin(u) * 0.07 : 0, walk ? sin(u) * 0.08 : 0);
    jaw.rotation.set(0.16 + (idle ? sin(u * 2) * 0.1 : 0) + load * 0.55 + strike * 0.6, 0, 0);

    for (const l of legs) {
      l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.36 : 0, 0, l.s * fall * 0.4);
    }
    for (const a of arms) {
      const asym = a.s < 0 ? 1 : 0.72;
      a.sh.rotation.set(
        (idle ? sin(u + a.s) * 0.12 : 0) - load * 0.75 * asym + strike * 0.65 * asym + (walk ? -sin(u + (a.s < 0 ? 0 : PI)) * 0.28 : 0) + fall * 0.5,
        a.s * (0.14 - strike * 0.32),
        a.s * (0.1 + fall * 0.55),
      );
      a.whip.rotation.set(-0.2 + strike * 0.48 - load * 0.35 + (idle ? cos(u + a.s) * 0.15 : 0), a.s * -0.15, 0);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 4. TREANT — Iconic ancient walking oak tree giant with dense foliage crown, mossy beard & bough fists
function buildTreant(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.72;
  const bark = 0x523b26;
  const darkBark = 0x3b2919;
  const foliage1 = 0x2c5e28;
  const foliage2 = 0x457d32;
  const moss = 0x628b39;
  const eyeMat = lit(0xffc942);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.42 * sc, 0]);

  // Gnarled oak trunk + face + mossy beard
  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, bark, [0, 0, 0], [0, 0.76 * sc, 0], 0.28 * sc, 0.23 * sc, 8);
  rock(torso, darkBark, [0, 0.2 * sc, 0.08 * sc], [0.27 * sc, 0.24 * sc, 0.22 * sc], [0, 0, 0], true);
  // Expressive treant brow, amber eyes & trailing mossy beard
  rock(torso, darkBark, [0, 0.66 * sc, 0.21 * sc], [0.22 * sc, 0.06 * sc, 0.1 * sc], [0.15, 0, 0], true);
  for (const s of SIDES) {
    rock(torso, eyeMat, [s * 0.09 * sc, 0.59 * sc, 0.23 * sc], [0.042 * sc, 0.032 * sc, 0.028 * sc], [0, 0, 0], true);
  }
  rock(torso, moss, [0, 0.44 * sc, 0.23 * sc], [0.16 * sc, 0.14 * sc, 0.08 * sc], [0, 0, 0], true);

  // Branching oak crown & lush multi-cluster canopy
  const crown = joint(torso, "Crown", [0, 0.74 * sc, 0]);
  for (const [bx, by, bz, r, col] of [
    [0, 0.34, 0, 0.36, foliage1],
    [-0.32, 0.26, 0.06, 0.28, foliage2],
    [0.34, 0.24, -0.04, 0.29, foliage1],
    [0.04, 0.24, 0.28, 0.24, foliage2],
    [-0.08, 0.26, -0.26, 0.25, foliage1],
    [0.16, 0.46, 0.08, 0.22, foliage2],
  ] as const) {
    rod(crown, bark, [0, 0, 0], [bx * sc * 0.85, by * sc * 0.8, bz * sc * 0.85], 0.08 * sc, 0.04 * sc, 5);
    rock(crown, col, [bx * sc, by * sc, bz * sc], [r * sc, r * 0.72 * sc, r * sc], [0, 0, 0], true);
  }

  // Heavy root-legs striding
  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.2 * sc, 0.06 * sc, 0]);
    rod(leg, bark, [0, 0, 0], [s * 0.04 * sc, -0.4 * sc, 0], 0.12 * sc, 0.14 * sc, 6);
    rock(leg, darkBark, [s * 0.05 * sc, -0.4 * sc, 0.08 * sc], [0.15 * sc, 0.065 * sc, 0.24 * sc], [0, 0, 0], true);
    return { s, leg };
  });

  // Two massive oak bough arms with twig-claws & leaf tufts
  const arms = SIDES.map((s) => {
    const sh = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.28 * sc, 0.64 * sc, 0]);
    rod(sh, bark, [0, 0, 0], [s * 0.24 * sc, -0.18 * sc, 0.12 * sc], 0.11 * sc, 0.085 * sc, 6);
    rock(sh, foliage2, [s * 0.18 * sc, 0.06 * sc, 0], [0.16 * sc, 0.12 * sc, 0.15 * sc], [0, 0, 0], true);
    const fore = joint(sh, s < 0 ? "ForeR" : "ForeL", [s * 0.24 * sc, -0.18 * sc, 0.12 * sc]);
    rod(fore, bark, [0, 0, 0], [s * 0.04 * sc, -0.22 * sc, 0.24 * sc], 0.095 * sc, 0.11 * sc, 6);
    rock(fore, darkBark, [s * 0.04 * sc, -0.24 * sc, 0.3 * sc], [0.13 * sc, 0.12 * sc, 0.14 * sc], [0, 0, 0], true);
    return { s, sh, fore };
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
    const load = attack ? bell(t, 0, 0.26, 0.46) : 0;
    const strike = attack ? bell(t, 0.26, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.86) : 0;

    body.position.set(0, 0.42 * sc * (1 - 0.58 * fall) + (walk ? Math.abs(sin(u)) * 0.04 * sc : 0), strike * 0.2 * sc - flinch * 0.08 * sc);
    body.rotation.set(fall * 1.15, 0, fall * 0.18);
    body.scale.set(1, 1 - 0.28 * fall, 1);

    torso.rotation.set(strike * 0.26 - load * 0.22 - flinch * 0.22, idle ? sin(u) * 0.06 : strike * 0.18, walk ? sin(u) * 0.06 : 0);
    crown.rotation.set(idle ? sin(u) * 0.04 : 0, 0, idle ? cos(u) * 0.05 : 0);

    for (const l of legs) {
      l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.42 : 0, 0, 0);
    }
    for (const a of arms) {
      const heavy = a.s < 0 ? 1 : 0.65;
      a.sh.rotation.set(
        -load * 1.25 * heavy + strike * 0.85 * heavy + (walk ? -sin(u + (a.s < 0 ? 0 : PI)) * 0.34 : 0) + (idle ? sin(u + a.s) * 0.06 : 0),
        a.s * (0.08 - strike * 0.25),
        a.s * (0.08 + fall * 0.3),
      );
      a.fore.rotation.set(-0.22 - load * 0.35 + strike * 0.32, 0, 0);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 5. UDOROOT — Psionic subterranean carnivorous plant with 6 glowing violet blossom crowns rising from root mound
function buildUdoroot(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.6;
  const soil = 0x453527;
  const rootCol = 0x5c4730;
  const stem = 0x3b6c46;
  const petal = 0x8b35a8;
  const petalDark = 0x591e73;
  const psiGlow = lit(0xe87aff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.08 * sc, 0]);

  // Wide intertwined subterranean root mound
  rock(body, soil, [0, 0.14 * sc, 0], [0.68 * sc, 0.2 * sc, 0.68 * sc], [0, 0, 0], true);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 2 * PI;
    rod(body, rootCol, [sin(a) * 0.24 * sc, 0.2 * sc, cos(a) * 0.24 * sc], [sin(a) * 0.68 * sc, 0.04 * sc, cos(a) * 0.68 * sc], 0.085 * sc, 0.045 * sc, 5);
  }

  // 6 towering flowering psionic crown stalks!
  const stalks = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * 2 * PI + 0.15;
    const dist = i === 0 ? 0.06 : 0.34;
    const h = i === 0 ? 0.96 : i % 2 === 0 ? 0.84 : 0.72;
    const st = joint(body, `Crown_${i}`, [sin(a) * dist * sc, 0.18 * sc, cos(a) * dist * sc]);
    rod(st, stem, [0, 0, 0], [sin(a) * 0.08 * sc, h * sc, cos(a) * 0.08 * sc], 0.075 * sc, 0.05 * sc, 6);
    const head = joint(st, `Blossom_${i}`, [sin(a) * 0.08 * sc, h * sc, cos(a) * 0.08 * sc]);
    // Flared carnivorous psionic blossom with glowing stamen
    for (let p = 0; p < 5; p++) {
      const pa = (p / 5) * 2 * PI;
      rock(head, p % 2 === 0 ? petal : petalDark, [sin(pa) * 0.12 * sc, 0.08 * sc, cos(pa) * 0.12 * sc], [0.07 * sc, 0.14 * sc, 0.055 * sc], [cos(pa) * 0.45, pa, -sin(pa) * 0.45], true);
    }
    rock(head, psiGlow, [0, 0.12 * sc, 0], [0.085 * sc, 0.1 * sc, 0.085 * sc], [0, 0, 0], true);
    return { i, a, st, head };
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

    body.position.set(0, 0.08 * sc, strike * 0.12 * sc - flinch * 0.08 * sc);
    body.scale.set(1 + 0.18 * fall, 1 - 0.62 * fall, 1 + 0.18 * fall);

    for (const s of stalks) {
      const ph = s.i * 1.05;
      s.st.rotation.set(
        (idle ? sin(u + ph) * 0.1 : 0) + (walk ? sin(u + ph) * 0.18 : 0) - load * 0.32 + strike * 0.55 - flinch * 0.28 + cos(s.a) * fall * 0.75,
        0,
        (idle ? cos(u + ph) * 0.1 : 0) - sin(s.a) * fall * 0.75,
      );
      s.head.scale.setScalar(1 + strike * 0.25 + (idle ? sin(u * 2 + ph) * 0.06 : 0));
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 6. VIOLET FUNGUS — Sinister deep-violet spotted mushroom with 4 writhing venomous tentacles
function buildVioletFungus(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const stem = 0xb89cc4;
  const cap = 0x521d6b;
  const capRim = 0x7b329c;
  const tentacle = 0x7d2b9e;
  const tipGlow = lit(0xd65cff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.06, 0]);

  const stalk = joint(body, "Stalk", [0, 0, 0]);
  rock(body, 0x4b3c54, [0, 0.04, 0], [0.24, 0.06, 0.24], [0, 0, 0], true);
  rod(stalk, stem, [0, 0.04, 0], [0, 0.56, 0], 0.16, 0.12, 8);
  rock(stalk, capRim, [0, 0.56, 0], [0.34, 0.09, 0.34], [0, 0, 0], true);
  rock(stalk, cap, [0, 0.68, 0], [0.38, 0.18, 0.38], [0, 0, 0], true);
  for (const [sx, sy, sz] of [[-0.18, 0.74, 0.18], [0.2, 0.73, 0.14], [0, 0.82, 0.06], [-0.15, 0.75, -0.18], [0.16, 0.75, -0.15]] as const) {
    rock(stalk, tipGlow, [sx, sy, sz], [0.048, 0.024, 0.048], [0, 0, 0], true);
  }

  // 4 venomous writhing tentacles emerging under cap
  const tentacles = [
    { name: "FR", x: -0.14, z: 0.12, s: -1, front: true },
    { name: "FL", x: 0.14, z: 0.12, s: 1, front: true },
    { name: "BR", x: -0.18, z: -0.06, s: -1, front: false },
    { name: "BL", x: 0.18, z: -0.06, s: 1, front: false },
  ].map((d, idx) => {
    const t1 = joint(stalk, `Tent_${d.name}`, [d.x, 0.5, d.z]);
    rod(t1, tentacle, [0, 0, 0], [d.s * 0.16, -0.06, 0.22], 0.042, 0.032, 5);
    const t2 = joint(t1, `TentTip_${d.name}`, [d.s * 0.16, -0.06, 0.22]);
    rod(t2, capRim, [0, 0, 0], [d.s * 0.04, 0.04, 0.26], 0.03, 0.014, 5);
    rock(t2, tipGlow, [d.s * 0.04, 0.04, 0.27], [0.025, 0.025, 0.035], [0, 0, 0], true);
    return { ...d, idx, t1, t2 };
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
    const load = attack ? bell(t, 0, 0.22, 0.44) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.06, strike * 0.12 - flinch * 0.06);
    body.scale.set(1 + 0.26 * fall, 1 - 0.62 * fall, 1 + 0.26 * fall);
    stalk.rotation.set(strike * 0.28 - load * 0.16 - flinch * 0.24 + (walk ? sin(u) * 0.12 : 0), 0, walk ? cos(u) * 0.12 : idle ? sin(u) * 0.06 : 0);

    for (const tn of tentacles) {
      const ph = tn.idx * 1.4;
      tn.t1.rotation.set(
        (idle ? sin(u + ph) * 0.24 : 0) - load * 0.55 + strike * 0.32 + fall * 0.55,
        tn.s * (0.28 - strike * 0.34) + (walk ? sin(u + ph) * 0.25 : 0),
        tn.s * (0.14 + fall * 0.4),
      );
      tn.t2.rotation.set((idle ? cos(u * 2 + ph) * 0.28 : 0) - load * 0.4 + strike * 0.45, tn.s * -0.22, 0);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 7 & 8. BLACK PUDDING + ELDER BLACK PUDDING — Glossy tar-black acidic ooze domes with surging pseudopods
function buildBlackPudding(impactCueMs: number, elder: boolean) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = elder ? 2.15 : 1.52;
  const tarMain = 0x161822;
  const tarSheen = 0x262a3a;
  const acidRim = elder ? 0x482661 : 0x243b38;
  const causticGlow = lit(elder ? 0x9b4dff : 0x45c28e);
  const boneCol = 0xc5bea4;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.04 * sc, 0]);

  // Spreading undulating gelatinous tar skirt + central mound
  rock(body, tarMain, [0, 0.18 * sc, 0], [0.74 * sc, 0.22 * sc, 0.72 * sc], [0, 0, 0], true);
  rock(body, tarSheen, [0, 0.36 * sc, -0.02 * sc], [0.54 * sc, 0.26 * sc, 0.52 * sc], [0, 0, 0], true);
  rock(body, acidRim, [0, 0.07 * sc, 0], [0.84 * sc, 0.08 * sc, 0.82 * sc], [0, 0, 0], true);

  // Bubbling acid blisters + (for Elder) half-dissolved skull/shield fragments & purple caustic veins!
  const blisters: T.Group[] = [];
  const blisterCoords = elder
    ? [[-0.4, 0.28, 0.32], [0.42, 0.3, 0.28], [0, 0.58, 0.12], [-0.36, 0.34, -0.34], [0.38, 0.32, -0.32], [0.14, 0.44, 0.36]]
    : [[-0.36, 0.26, 0.28], [0.38, 0.26, 0.22], [0, 0.54, 0.08], [-0.26, 0.3, -0.3]];
  for (let i = 0; i < blisterCoords.length; i++) {
    const [bx, by, bz] = blisterCoords[i]!;
    const bl = joint(body, `Blister_${i}`, [bx * sc, by * sc, bz * sc]);
    rock(bl, i % 2 === 0 ? tarSheen : acidRim, [0, 0, 0], [0.14 * sc, 0.11 * sc, 0.14 * sc], [0, 0, 0], true);
    rock(bl, causticGlow, [0, 0.08 * sc, 0], [0.045 * sc, 0.025 * sc, 0.045 * sc], [0, 0, 0], true);
    blisters.push(bl);
  }
  if (elder) {
    // Half-dissolved knight helmet & rib bones suspended inside the ancient tar!
    rock(body, boneCol, [-0.24 * sc, 0.42 * sc, 0.28 * sc], [0.09 * sc, 0.09 * sc, 0.1 * sc], [0.3, 0.4, 0.2], true);
    rod(body, boneCol, [0.22 * sc, 0.32 * sc, 0.34 * sc], [0.34 * sc, 0.42 * sc, 0.4 * sc], 0.025 * sc, 0.018 * sc, 5);
  }

  // Rising surging pseudopods (2 for Black Pudding, 3 for Elder Black Pudding) — keep them high in Idle so Death flatten ratio is huge!
  const podDefs = elder
    ? [
        { name: "PodR", x: -0.34, z: 0.24, s: -1, h: 0.92 },
        { name: "PodC", x: 0, z: 0.16, s: 0, h: 1.06 },
        { name: "PodL", x: 0.34, z: 0.24, s: 1, h: 0.92 },
      ]
    : [
        { name: "PodR", x: -0.28, z: 0.22, s: -1, h: 0.88 },
        { name: "PodL", x: 0.28, z: 0.22, s: 1, h: 0.82 },
      ];
  const pods = podDefs.map((d, idx) => {
    const p1 = joint(body, d.name, [d.x * sc, 0.34 * sc, d.z * sc]);
    rod(p1, tarMain, [0, 0, 0], [d.s * 0.08 * sc, d.h * 0.48 * sc, 0.1 * sc], 0.13 * sc, 0.095 * sc, 6);
    const p2 = joint(p1, `${d.name}_Tip`, [d.s * 0.08 * sc, d.h * 0.48 * sc, 0.1 * sc]);
    rod(p2, tarSheen, [0, 0, 0], [0, d.h * 0.42 * sc, 0.24 * sc], 0.09 * sc, 0.065 * sc, 6);
    rock(p2, acidRim, [0, d.h * 0.44 * sc, 0.28 * sc], [0.11 * sc, 0.09 * sc, 0.12 * sc], [0, 0, 0], true);
    return { ...d, idx, p1, p2 };
  });

  finish();
  optimizeBipedGeometry(root);
  tuneMaterials(root, { roughness: 0.16, metalness: 0.28 });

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

    const squish = walk ? sin(u) * 0.1 : idle ? sin(u) * 0.04 : 0;
    body.position.set(0, 0.04 * sc, strike * 0.22 * sc - flinch * 0.1 * sc);
    body.scale.set(1 + squish + 0.32 * fall, 1 - squish * 0.8 - 0.68 * fall, 1 - squish * 0.5 + 0.32 * fall);

    for (let i = 0; i < blisters.length; i++) {
      blisters[i]!.scale.setScalar(1 + (idle || walk ? sin(u * 2 + i * 1.1) * 0.18 : 0) - 0.4 * fall);
    }
    for (const p of pods) {
      const ph = p.idx * 1.7;
      p.p1.rotation.set(
        (idle ? sin(u + ph) * 0.14 : 0) - load * 0.65 + strike * 0.95 - flinch * 0.35 + fall * 1.1,
        p.s * -0.12,
        p.s * (0.12 + (idle ? cos(u + ph) * 0.1 : 0)),
      );
      p.p2.rotation.set(0.18 - load * 0.35 + strike * 0.55 + fall * 0.35, 0, 0);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 9. GRAY OOZE — Wet slate-gray stone-mimicking caustic slime mound with translucent rim & rising pseudopod
function buildGrayOoze(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const slateCore = 0x6d747a;
  const wetRim = 0x95a1a8;
  const darkPebble = 0x4b5157;
  const fizzGlow = lit(0xc7e8dd);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.03, 0]);

  rock(body, wetRim, [0, 0.05, 0], [0.46, 0.06, 0.44], [0, 0, 0], true);
  rock(body, slateCore, [0, 0.14, -0.02], [0.36, 0.15, 0.35], [0, 0, 0], true);
  rock(body, darkPebble, [-0.14, 0.16, 0.14], [0.1, 0.07, 0.1], [0.2, 0.4, 0], true);
  rock(body, fizzGlow, [0.16, 0.2, 0.1], [0.04, 0.03, 0.04], [0, 0, 0], true);

  // Rising stone-gray slam pseudopod (tall in Idle, flattens in Death)
  const pod = joint(body, "Pseudopod", [0, 0.18, 0.06]);
  rod(pod, slateCore, [0, 0, 0], [0.02, 0.34, 0.06], 0.11, 0.075, 6);
  const tip = joint(pod, "Tip", [0.02, 0.34, 0.06]);
  rod(tip, wetRim, [0, 0, 0], [0, 0.16, 0.18], 0.072, 0.052, 6);
  rock(tip, slateCore, [0, 0.18, 0.22], [0.085, 0.07, 0.095], [0, 0, 0], true);

  finish();
  optimizeBipedGeometry(root);
  tuneMaterials(root, { roughness: 0.15, metalness: 0.22, opacity: 0.88 });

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

    const squish = walk ? sin(u) * 0.12 : idle ? sin(u) * 0.05 : 0;
    body.position.set(0, 0.03, strike * 0.16 - flinch * 0.06);
    body.scale.set(1 + squish + 0.3 * fall, 1 - squish * 0.8 - 0.68 * fall, 1 - squish * 0.5 + 0.3 * fall);

    pod.rotation.set((idle ? sin(u) * 0.16 : 0) - load * 0.65 + strike * 0.98 - flinch * 0.35 + fall * 1.15, 0, idle ? cos(u) * 0.12 : 0);
    tip.rotation.set(0.15 - load * 0.3 + strike * 0.52 + fall * 0.3, 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 10. DRYAD — Graceful forest fey maiden with birch-ivory skin, emerald-leaf gown, autumn-gold hair & leaf dagger
function buildDryad(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0xe3cfb0;
  const gown = 0x2e6b34;
  const gownLight = 0x549844;
  const vine = 0x6b4b2b;
  const hair = 0xc97b28;
  const blossom = lit(0xffe066);
  const blade = 0xcfe8d8;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.44, 0]);

  // Slender legs beneath leaf-petal skirt
  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.08, 0.02, 0]);
    rod(leg, skin, [0, 0, 0], [0, -0.42, 0], 0.055, 0.042, 6);
    rock(leg, vine, [0, -0.42, 0.03], [0.052, 0.035, 0.085], [0, 0, 0], true);
    return { s, leg };
  });

  // Flowing emerald leaf-petal skirt & slender torso
  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, gown, [0, -0.26, 0], [0, 0.08, 0], 0.21, 0.12, 8);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 2 * PI;
    rock(torso, i % 2 === 0 ? gownLight : gown, [sin(a) * 0.16, -0.14, cos(a) * 0.16], [0.08, 0.15, 0.04], [cos(a) * 0.22, a, -sin(a) * 0.22], true);
  }
  rod(torso, gownLight, [0, 0.06, 0], [0, 0.34, 0], 0.11, 0.12, 8);
  rock(torso, vine, [0, 0.07, 0], [0.13, 0.035, 0.12], [0, 0, 0], true);

  // Fey head with cascading autumn-gold leaf hair & floral wreath
  const head = joint(torso, "Head", [0, 0.38, 0]);
  rod(head, skin, [0, -0.02, 0], [0, 0.05, 0], 0.042, 0.04, 6);
  rock(head, skin, [0, 0.12, 0.01], [0.095, 0.11, 0.095], [0, 0, 0], true);
  rock(head, hair, [0, 0.15, -0.04], [0.115, 0.12, 0.115], [0, 0, 0], true);
  rock(head, hair, [0, 0.0, -0.08], [0.12, 0.16, 0.07], [0.15, 0, 0], true);
  rock(head, gownLight, [0, 0.22, 0.01], [0.11, 0.035, 0.11], [0, 0, 0], true);
  rock(head, blossom, [-0.07, 0.24, 0.08], [0.026, 0.026, 0.026], [0, 0, 0], true);
  rock(head, blossom, [0.07, 0.24, 0.08], [0.026, 0.026, 0.026], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, lit(0x64f096), [s * 0.038, 0.13, 0.092], [0.018, 0.014, 0.012], [0, 0, 0], true);
  }

  // Arms — right hand wields curved silver-leaf oak dagger, left hand trails glowing leaf vine
  const armR = joint(torso, "ArmR", [-0.14, 0.3, 0]);
  rod(armR, skin, [0, 0, 0], [-0.05, -0.18, 0.08], 0.038, 0.032, 6);
  const foreR = joint(armR, "ForeR", [-0.05, -0.18, 0.08]);
  rod(foreR, skin, [0, 0, 0], [0.02, -0.08, 0.16], 0.032, 0.026, 6);
  // Leaf-bladed fey dagger!
  rod(foreR, vine, [0.02, -0.08, 0.14], [0.02, -0.08, 0.22], 0.018, 0.018, 5);
  rod(foreR, blade, [0.02, -0.08, 0.22], [0.02, -0.03, 0.44], 0.026, 0.005, 5);

  const armL = joint(torso, "ArmL", [0.14, 0.3, 0]);
  rod(armL, skin, [0, 0, 0], [0.06, -0.18, 0.06], 0.038, 0.032, 6);
  rod(armL, gownLight, [0.06, -0.18, 0.06], [0.1, -0.3, 0.14], 0.028, 0.012, 5);
  rock(armL, blossom, [0.1, -0.3, 0.15], [0.032, 0.032, 0.032], [0, 0, 0], true);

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

    body.position.set(0, 0.44 * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.03 : 0), strike * 0.24 - load * 0.08 - flinch * 0.08);
    body.rotation.set(fall * 1.38, 0, fall * 0.22);
    torso.rotation.set(strike * 0.28 - load * 0.16 - flinch * 0.22, idle ? sin(u) * 0.08 : -load * 0.28 + strike * 0.22, walk ? sin(u) * 0.06 : 0);
    head.rotation.set(idle ? sin(u) * 0.06 : 0, idle ? cos(u) * 0.08 : 0, 0);

    for (const l of legs) {
      l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.44 : 0, 0, 0);
    }
    armR.rotation.set(load * 0.6 - strike * 1.05 + (walk ? -sin(u) * 0.35 : 0) + (idle ? sin(u) * 0.08 : 0), -strike * 0.18, -0.08);
    foreR.rotation.set(-0.22 + load * 0.25 - strike * 0.2, 0, 0);
    armL.rotation.set((walk ? sin(u) * 0.35 : 0) + (idle ? cos(u) * 0.1 : 0) + load * 0.2 - strike * 0.2, 0, 0.18 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  "phantom-fungus": buildPhantomFungus,
  shrieker: buildShrieker,
  tendriculos: buildTendriculos,
  treant: buildTreant,
  udoroot: buildUdoroot,
  "violet-fungus": buildVioletFungus,
  "black-pudding": (cue) => buildBlackPudding(cue, false),
  "elder-black-pudding": (cue) => buildBlackPudding(cue, true),
  "gray-ooze": buildGrayOoze,
  dryad: buildDryad,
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

  for (const token of BESTIARIO_LOTE25_TOKENS) {
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = builder(token.impactCueMs ?? 450);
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
