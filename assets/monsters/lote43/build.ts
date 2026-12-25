import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE43_TOKENS } from "../../../lib/minis/bestiario-lote43";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote43/manifest.json");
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

// 1. SHAPE OF FIRE — Large CR 26 incorporeal living-flame undead shrouded in translucent solar-gold fire veil (NO legs!)
function buildShapeOfFire(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const ember = 0x5c140e;
  const crimson = lit(0xff4214);
  const gold = lit(0xffc832);
  const white = lit(0xfff6cc);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.66, 0]);

  rock(body, crimson, [0, 0.24, 0], [0.22, 0.3, 0.18], [0, 0, 0], true);
  rod(body, ember, [0, 0.0, 0], [0, -0.5, -0.06], 0.22, 0.04, 7);

  // Translucent golden-amber flame-cloak billowing around the fiery core!
  const flameVeilMat = new T.MeshStandardMaterial({
    color: 0xffa624,
    emissive: 0xc93b0a,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.45,
    roughness: 0.2,
    side: T.DoubleSide,
  });
  const veil = new T.Mesh(new T.ConeGeometry(0.38, 0.94, 8, 1, true), flameVeilMat);
  veil.position.set(0, 0.05, -0.03);
  body.add(veil);

  const head = joint(body, "Head", [0, 0.56, 0.04]);
  rock(head, crimson, [0, 0.08, 0], [0.14, 0.17, 0.14], [0, 0, 0], false);
  for (let i = -1; i <= 1; i++) rod(head, gold, [i * 0.06, 0.18, 0], [i * 0.09, 0.36, -0.04], 0.032, 0.005, 4);
  for (const s of SIDES) rock(head, white, [s * 0.05, 0.08, 0.14], [0.028, 0.022, 0.02], [0, 0, 0], false);

  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.26, 0.32, 0.04]);
    rod(a, crimson, [0, 0, 0], [s * 0.14, -0.18, 0.26], 0.056, 0.036, 6);
    rod(a, gold, [s * 0.14, -0.18, 0.26], [s * 0.06, -0.22, 0.54], 0.036, 0.018, 5);
    for (const ci of [-1, 0, 1]) rod(a, white, [s * 0.06 + ci * 0.03, -0.22, 0.54], [s * 0.06 + ci * 0.04, -0.24, 0.74], 0.015, 0.004, 4);
    return { s, a };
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

    body.position.set(0, 0.66 * (1 - 0.58 * fall), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.22 - load * 0.18 - flinch * 0.24 + fall * 0.22, idle ? sin(u) * 0.08 : 0, fall * 0.08);
    body.scale.set(1 + 0.1 * fall, 1 - 0.68 * fall, 1 + 0.1 * fall);
    for (const ar of arms) ar.a.rotation.set(-load * 0.75 + strike * 0.22 + (idle ? sin(u) * 0.08 : 0) + fall * 0.1, -ar.s * strike * 0.28, ar.s * fall * 0.5);
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.18 + sin(u) * 0.05 : attack ? strike * 0.08 : death ? 0.05 * fall : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2. WINTERWIGHT — Medium CR 23 frost-blackened skeletal corpse with blazing blue blightfire ribcage heart & icicle crown
function buildWinterwight(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const frostBone = 0x1b2430;
  const rime = 0x5c7c99;
  const blight = lit(0x4ef0ff);
  const iceWhite = lit(0xd8fbff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.56, 0]);

  // Radiant blightfire heart glowing inside frost-blackened ribs!
  rock(body, blight, [0, 0.16, 0], [0.15, 0.2, 0.12], [0, 0, 0], false);
  rock(body, iceWhite, [0, 0.18, 0.08], [0.08, 0.1, 0.05], [0, 0, 0], false);
  for (let ri = 0; ri < 3; ri++) {
    const ry = 0.25 - ri * 0.08;
    for (const s of SIDES) rod(body, frostBone, [s * 0.18, ry, -0.06], [s * 0.14, ry, 0.12], 0.022, 0.016, 4);
  }
  rock(body, frostBone, [0, -0.08, 0], [0.16, 0.12, 0.12], [0, 0, 0], false);

  const head = joint(body, "Head", [0, 0.42, 0.03]);
  rock(head, frostBone, [0, 0.05, 0], [0.095, 0.115, 0.105], [0, 0, 0], false);
  for (let i = -2; i <= 2; i++) {
    rod(head, i % 2 === 0 ? iceWhite : blight, [i * 0.038, 0.14, 0], [i * 0.065, 0.29, -0.02], 0.018, 0.004, 4);
  }
  for (const s of SIDES) rock(head, iceWhite, [s * 0.042, 0.06, 0.1], [0.025, 0.022, 0.02], [0, 0, 0], false);

  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.22, 0.24, 0.02]);
    rod(a, rime, [0, 0, 0], [s * 0.04, -0.24, 0.16], 0.046, 0.036, 5);
    for (const ci of [-1, 0, 1]) rod(a, blight, [s * 0.04 + ci * 0.024, -0.24, 0.18], [s * 0.04 + ci * 0.03, -0.26, 0.44], 0.014, 0.004, 4);
    return { s, a };
  });

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.1, -0.14, 0]);
    rod(leg, frostBone, [0, 0, 0], [0, -0.42, 0], 0.056, 0.042, 5);
    rock(leg, rime, [0, -0.43, 0.04], [0.056, 0.038, 0.09], [0, 0, 0], false);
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

    body.position.set(0, 0.56 * (1 - 0.62 * fall) + (idle ? sin(u) * 0.022 : walk ? Math.abs(sin(u)) * 0.045 : 0), strike * 0.38 - load * 0.1 - flinch * 0.09);
    body.rotation.set(strike * 0.22 - load * 0.18 - flinch * 0.22 + fall * 0.24, idle ? sin(u) * 0.07 : 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    for (const ar of arms) ar.a.rotation.set(-load * 1.0 + strike * 0.22 + (idle ? sin(u) * 0.07 : 0) + fall * 0.1, 0, ar.s * fall * 0.5);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.48 : fall * 1.4, 0, 0);
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 4. ANAXIM — Medium CR 22 floating brass-and-steel clockwork abomination with spinning circular buzzsaw arms & glowing boiler core (NO humanoid legs!)
function buildAnaxim(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const brass = 0xb88b35;
  const steel = 0x5c6673;
  const darkIron = 0x262a33;
  const blade = 0xdce6f2;
  const furnace = lit(0xff7e24);
  const spark = lit(0x66e8ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.52, 0]);

  // Floating cylindrical brass boiler torso with glowing furnace belly & exhaust smokestacks!
  rod(body, brass, [0, -0.22, 0], [0, 0.34, 0], 0.24, 0.26, 8);
  rock(body, furnace, [0, 0.08, 0.2], [0.14, 0.14, 0.07], [0, 0, 0], false);
  // Twin vertical brass exhaust pipes behind boiler
  for (const s of SIDES) {
    rod(body, darkIron, [s * 0.16, 0.22, -0.18], [s * 0.22, 0.56, -0.24], 0.048, 0.056, 6);
    rock(body, furnace, [s * 0.22, 0.58, -0.24], [0.04, 0.04, 0.04], [0, 0, 0], false);
  }
  // Underside thruster / hover gear (NO legs!)
  rod(body, steel, [0, -0.22, 0], [0, -0.4, 0], 0.16, 0.06, 7);
  rock(body, spark, [0, -0.4, 0], [0.08, 0.05, 0.08], [0, 0, 0], false);

  // Mechanical cyclops-optic turret head
  const head = joint(body, "Head", [0, 0.4, 0.04]);
  rock(head, steel, [0, 0.04, 0], [0.13, 0.12, 0.13], [0, 0, 0], false);
  rock(head, spark, [0, 0.04, 0.13], [0.055, 0.055, 0.03], [0, 0, 0], false);
  rod(head, brass, [0, 0.14, 0], [0, 0.28, -0.02], 0.022, 0.008, 5);

  // Twin articulated clockwork arms terminating in SPINNING CIRCULAR BUZZSAW BLADES!
  const saws = SIDES.map((s) => {
    const arm = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.3, 0.16, 0.06]);
    rod(arm, darkIron, [0, 0, 0], [s * 0.18, -0.06, 0.22], 0.055, 0.042, 6);
    const wheel = joint(arm, s < 0 ? "SawR" : "SawL", [s * 0.2, -0.06, 0.34]);
    // Spinning toothed circular saw disc oriented vertically forward!
    rod(wheel, blade, [-0.018, 0, 0], [0.018, 0, 0], 0.17, 0.17, 10);
    for (let ti = 0; ti < 6; ti++) {
      const a = (ti / 6) * PI * 2;
      rod(wheel, spark, [0, cos(a) * 0.15, sin(a) * 0.15], [0, cos(a) * 0.23, sin(a) * 0.23], 0.026, 0.005, 4);
    }
    return { s, arm, wheel };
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

    body.position.set(0, 0.52 * (1 - 0.56 * fall), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.2 - load * 0.18 - flinch * 0.24 + fall * 0.22, idle ? sin(u) * 0.08 : 0, fall * 0.1);
    body.scale.set(1 + 0.1 * fall, 1 - 0.68 * fall, 1 + 0.1 * fall);
    for (const sw of saws) {
      sw.arm.rotation.set(-load * 0.55 + strike * 0.25 + fall * 0.15, -sw.s * strike * 0.3, sw.s * fall * 0.45);
      sw.wheel.rotation.x = t * PI * (attack ? 6 : 2);
    }
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.16 + sin(u * 2) * 0.05 : attack ? strike * 0.08 : death ? 0.04 * fall : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 7. LIVING VAULT — Colossal CR 33 non-humanoid walking armored fortress-chest treasure vault with giant bank-lock dial, spilling gold & 4 mechanical legs!
function buildLivingVault(impactCueMs: number) {
  const { rock, rod, box, lit, finish } = sculpt();
  const steel = 0x2b303a;
  const trim = 0xc99c38;
  const gold = 0xf2c641;
  const ruby = lit(0xff3858);
  const emerald = lit(0x38ff8c);
  const eye = lit(0x66e8ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.56, 0]);

  // Enormous reinforced armored adamantine-and-gold vault chassis!
  box(body, steel, [0, 0.16, 0], [0.84, 0.56, 0.72], [0, 0, 0], 0.04);
  // Gilded reinforced vertical vault ribs & corner bumpers
  for (const s of SIDES) {
    box(body, trim, [s * 0.42, 0.16, 0], [0.06, 0.58, 0.74], [0, 0, 0], 0.015);
  }
  // Massive circular bank-vault combination dial & spokes on the front face!
  rod(body, trim, [0, 0.14, 0.34], [0, 0.14, 0.42], 0.21, 0.21, 10);
  rod(body, steel, [0, 0.14, 0.4], [0, 0.14, 0.45], 0.14, 0.14, 8);
  rock(body, eye, [0, 0.14, 0.46], [0.06, 0.06, 0.04], [0, 0, 0], false);
  for (let sp = 0; sp < 4; sp++) {
    const a = (sp / 4) * PI;
    rod(body, gold, [cos(a) * -0.18, 0.14 + sin(a) * -0.18, 0.44], [cos(a) * 0.18, 0.14 + sin(a) * 0.18, 0.44], 0.022, 0.022, 4);
  }

  // Hinged armored vault-lid jaw overflowing with piles of gleaming gold & gems!
  const lid = joint(body, "VaultLid", [0, 0.44, -0.34]);
  box(lid, steel, [0, 0.1, 0.34], [0.86, 0.18, 0.74], [0, 0, 0], 0.03);
  box(lid, trim, [0, 0.18, 0.34], [0.88, 0.06, 0.76], [0, 0, 0], 0.015);
  // Spilling treasure hoard tucked inside the vault mouth!
  rock(body, gold, [0, 0.42, 0.18], [0.34, 0.1, 0.2], [0, 0, 0], false);
  rock(body, ruby, [-0.16, 0.47, 0.28], [0.06, 0.06, 0.06], [0, 0, 0], false);
  rock(body, emerald, [0.16, 0.47, 0.28], [0.06, 0.06, 0.06], [0, 0, 0], false);

  // 4 heavy hydraulic iron legs supporting the colossal vault!
  const legs = [
    { name: "FR", x: -0.38, z: 0.26, front: true, s: -1 },
    { name: "FL", x: 0.38, z: 0.26, front: true, s: 1 },
    { name: "BR", x: -0.38, z: -0.26, front: false, s: -1 },
    { name: "BL", x: 0.38, z: -0.26, front: false, s: 1 },
  ].map((d) => {
    const leg = joint(body, `Leg${d.name}`, [d.x, -0.1, d.z]);
    rod(leg, steel, [0, 0, 0], [d.s * 0.12, -0.44, d.front ? 0.08 : -0.06], 0.11, 0.085, 6);
    rock(leg, trim, [d.s * 0.12, -0.46, d.front ? 0.14 : -0.02], [0.13, 0.065, 0.17], [0, 0, 0], false);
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

    body.position.set(0, 0.56 * (1 - 0.58 * fall) + (walk ? Math.abs(sin(u)) * 0.04 : 0), strike * 0.4 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.14 - load * 0.16 - flinch * 0.18, idle ? sin(u) * 0.05 : 0, fall * 0.06);
    body.scale.set(1 + 0.1 * fall, 1 - 0.68 * fall, 1 + 0.1 * fall);
    // Vault lid snaps wide open on load/idle peek and slams shut on strike!
    lid.rotation.set(-load * 0.72 - (idle ? (1 + sin(u)) * 0.12 : 0) - strike * 0.18, 0, 0);
    for (const l of legs) {
      const ph = u + (l.front ? 0 : PI) + (l.s > 0 ? PI : 0);
      l.leg.rotation.set(walk ? sin(ph) * 0.4 : 0, 0, l.s * fall * 1.15);
    }
    groundRoot(root, death ? 0.06 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 3, 5, 6, 8, 9, 10. EPIC CONSTRUCTS & COLOSSI — distinct bespoke material, silhouette, head, shoulders & weaponry for each!
function buildTitanConstruct(
  kind: "adamantine" | "mithral" | "marut" | "flesh-colossus" | "iron-colossus" | "stone-colossus",
  impactCueMs: number,
) {
  const { rock, rod, box, lit, finish } = sculpt();
  const cfg = {
    adamantine: { main: 0x2a1f3d, trim: 0x4b3b66, accent: 0x1a1524, glow: 0x52f2ff, broad: 1.16, club: false, stacks: false, marut: false, stone: false, flesh: false },
    mithral: { main: 0xd2dce8, trim: 0x9aaec4, accent: 0xf0f6fc, glow: 0x4ca8ff, broad: 0.88, club: false, stacks: false, marut: false, stone: false, flesh: false },
    marut: { main: 0x1c1c24, trim: 0xd9a83c, accent: 0x323442, glow: 0xffe042, broad: 1.0, club: false, stacks: false, marut: true, stone: false, flesh: false },
    "flesh-colossus": { main: 0x7d6b52, trim: 0x595e44, accent: 0x2b2524, glow: 0xffe46b, broad: 1.12, club: true, stacks: false, marut: false, stone: false, flesh: true },
    "iron-colossus": { main: 0x343a42, trim: 0x8f6234, accent: 0x1e2126, glow: 0xff6218, broad: 1.2, club: false, stacks: true, marut: false, stone: false, flesh: false },
    "stone-colossus": { main: 0x7c7468, trim: 0xa69984, accent: 0x4a453e, glow: 0x38ff8c, broad: 1.14, club: false, stacks: false, marut: false, stone: true, flesh: false },
  }[kind];

  const glowCol = lit(cfg.glow);
  const thunderCol = lit(0x45c8ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.74, 0]);

  const b = cfg.broad;
  if (cfg.stone || cfg.main === 0x2a1f3d || cfg.stacks) {
    box(body, cfg.main, [0, 0.2, 0], [0.56 * b, 0.62, 0.36 * b], [0, 0, 0], 0.04);
  } else {
    rock(body, cfg.main, [0, 0.2, 0], [0.3 * b, 0.34, 0.22 * b], [0, 0, 0], true);
  }
  rock(body, cfg.trim, [0, 0.24, 0.14 * b], [0.22 * b, 0.18, 0.1], [0, 0, 0], false);
  // Glowing forge/arcane chest core!
  rock(body, glowCol, [0, 0.22, 0.2 * b], [0.11, 0.12, 0.05], [0, 0, 0], false);
  rock(body, cfg.accent, [0, -0.1, 0], [0.24 * b, 0.18, 0.18 * b], [0, 0, 0], false);

  if (cfg.stacks) {
    // Iron Colossus furnace smokestacks on shoulders!
    for (const s of SIDES) {
      rod(body, cfg.accent, [s * 0.28, 0.46, -0.06], [s * 0.34, 0.84, -0.1], 0.068, 0.078, 6);
      rock(body, glowCol, [s * 0.34, 0.86, -0.1], [0.055, 0.055, 0.055], [0, 0, 0], false);
    }
  }
  if (cfg.flesh) {
    // Heavy iron surgical staples/bolts jutting across stitched Flesh Colossus torso!
    for (const s of SIDES) rod(body, cfg.accent, [s * 0.18, 0.42, 0.04], [s * 0.36, 0.56, 0.04], 0.032, 0.032, 5);
  }

  // Distinct sculpted head per construct
  const head = joint(body, "Head", [0, 0.54, 0.03]);
  if (cfg.marut) {
    rock(head, cfg.trim, [0, 0.06, 0.02], [0.12, 0.14, 0.13], [0, 0, 0], true);
    rock(head, cfg.main, [0, 0.14, -0.02], [0.13, 0.1, 0.13], [0, 0, 0], false);
  } else if (cfg.stone) {
    // Stepped ancient temple crown on Stone Colossus
    box(head, cfg.main, [0, 0.06, 0], [0.22, 0.24, 0.22], [0, 0, 0], 0.02);
    box(head, cfg.trim, [0, 0.22, 0], [0.16, 0.1, 0.16], [0, 0, 0], 0.015);
  } else if (kind === "mithral") {
    // Sleek swept aerodynamic helm crest on Mithral Golem
    rock(head, cfg.main, [0, 0.06, 0], [0.11, 0.14, 0.13], [0, 0, 0], true);
    rod(head, cfg.accent, [0, 0.16, 0.06], [0, 0.26, -0.16], 0.028, 0.008, 4);
  } else {
    rock(head, cfg.main, [0, 0.06, 0], [0.14, 0.15, 0.14], [0, 0, 0], cfg.flesh);
  }
  for (const s of SIDES) rock(head, glowCol, [s * 0.052, 0.07, 0.125], [0.028, 0.022, 0.02], [0, 0, 0], false);

  // Arms — Marut gets Thunder (cyan) right fist & Lightning (gold) left fist; Flesh Colossus gets colossal iron-banded club!
  const armR = joint(body, "ArmR", [-0.36 * b, 0.32, 0.04]);
  rock(armR, cfg.trim, [0, 0.05, 0], [0.13 * b, 0.11, 0.13 * b], [0, 0, 0], false);
  rod(armR, cfg.main, [0, 0, 0], [-0.04, -0.34, 0.16], 0.092 * b, 0.076 * b, 6);
  if (cfg.club) {
    rod(armR, 0x4a3424, [-0.04, -0.34, 0.16], [-0.02, -0.22, 0.96], 0.04, 0.088, 6);
    rock(armR, cfg.accent, [-0.02, -0.22, 0.84], [0.11, 0.11, 0.08], [0, 0, 0], false);
  } else {
    rock(armR, cfg.marut ? thunderCol : cfg.trim, [-0.04, -0.36, 0.24], [0.12 * b, 0.12, 0.14], [0, 0, 0], false);
  }

  const armL = joint(body, "ArmL", [0.36 * b, 0.32, 0.04]);
  rock(armL, cfg.trim, [0, 0.05, 0], [0.13 * b, 0.11, 0.13 * b], [0, 0, 0], false);
  rod(armL, cfg.main, [0, 0, 0], [0.04, -0.34, 0.16], 0.092 * b, 0.076 * b, 6);
  rock(armL, cfg.marut ? glowCol : cfg.trim, [0.04, -0.36, 0.24], [0.12 * b, 0.12, 0.14], [0, 0, 0], false);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.16 * b, -0.18, 0]);
    rod(leg, cfg.main, [0, 0, 0], [0, -0.54, 0], 0.105 * b, 0.085 * b, 6);
    rock(leg, cfg.accent, [0, -0.56, 0.05], [0.105 * b, 0.058, 0.15], [0, 0, 0], false);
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

    body.position.set(0, 0.74 * (1 - 0.62 * fall) + (idle ? sin(u) * 0.02 : walk ? Math.abs(sin(u)) * 0.04 : 0), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.2 - load * 0.18 - flinch * 0.22 + fall * 0.24, idle ? sin(u) * 0.06 : 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    armR.rotation.set(-load * 1.05 + strike * 0.18 + (idle ? sin(u) * 0.06 : 0) + fall * 0.1, 0, -fall * 0.48);
    armL.rotation.set(-load * 0.5 + strike * 0.2 + (walk ? sin(u) * 0.38 : idle ? -sin(u) * 0.06 : 0) - fall * 1.38, 0, fall * 0.48);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.44 : fall * 1.4, 0, 0);
    groundRoot(root, death ? 0.07 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  "shape-of-fire": buildShapeOfFire,
  winterwight: buildWinterwight,
  "adamantine-golem": (c) => buildTitanConstruct("adamantine", c),
  anaxim: buildAnaxim,
  "flesh-colossus": (c) => buildTitanConstruct("flesh-colossus", c),
  "iron-colossus": (c) => buildTitanConstruct("iron-colossus", c),
  "living-vault": buildLivingVault,
  marut: (c) => buildTitanConstruct("marut", c),
  "mithral-golem": (c) => buildTitanConstruct("mithral", c),
  "stone-colossus": (c) => buildTitanConstruct("stone-colossus", c),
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

  for (const token of BESTIARIO_LOTE43_TOKENS) {
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = builder(token.impactCueMs ?? 510);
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
