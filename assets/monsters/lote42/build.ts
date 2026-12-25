import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE42_TOKENS } from "../../../lib/minis/bestiario-lote42";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote42/manifest.json");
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

// 1. FROST GIANT JARL (8th-level Blackguard) — Large CR 17 frost-blue warlord in horned black plate, braided white beard & unholy greataxe
function buildFrostGiantJarl(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0x7da4c9;
  const armor = 0x22242d;
  const silver = 0xc5d2e0;
  const cloak = 0x38193d;
  const beard = 0xe8eff5;
  const rune = lit(0xc842ff);
  const eye = lit(0xff4252);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.74, 0]);

  rock(body, armor, [0, 0.18, 0], [0.3, 0.34, 0.22], [0, 0, 0], true);
  rock(body, silver, [0, 0.24, 0.16], [0.22, 0.16, 0.08], [0, 0, 0], false);
  rock(body, cloak, [0, 0.04, -0.2], [0.3, 0.5, 0.07], [0.16, 0, 0], true);
  rock(body, armor, [0, -0.1, 0], [0.24, 0.18, 0.18], [0, 0, 0], true);

  const head = joint(body, "Head", [0, 0.52, 0.04]);
  rock(head, skin, [0, 0.05, 0.02], [0.12, 0.13, 0.12], [0, 0, 0], true);
  // Horned blackguard war-helm & long braided frost-white beard!
  rock(head, armor, [0, 0.12, 0], [0.135, 0.095, 0.135], [0, 0, 0], true);
  rod(head, beard, [0, -0.02, 0.09], [0, -0.24, 0.13], 0.082, 0.03, 6);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.048, 0.06, 0.125], [0.024, 0.02, 0.02], [0, 0, 0], true);
    rod(head, silver, [s * 0.1, 0.16, 0], [s * 0.24, 0.32, 0.06], 0.036, 0.007, 5);
  }

  // Right arm wielding huge unholy frosted blackguard greataxe!
  const armR = joint(body, "ArmR", [-0.34, 0.3, 0.04]);
  rock(armR, armor, [0, 0.04, 0], [0.12, 0.1, 0.12], [0, 0, 0], false);
  rod(armR, skin, [0, 0, 0], [-0.04, -0.32, 0.14], 0.082, 0.064, 6);
  rod(armR, armor, [-0.04, -0.32, 0.14], [-0.02, -0.22, 0.94], 0.028, 0.024, 6);
  rock(armR, silver, [-0.02, -0.2, 0.84], [0.045, 0.22, 0.18], [0, 0, 0], false);
  rock(armR, rune, [-0.02, -0.2, 0.9], [0.05, 0.16, 0.06], [0, 0, 0], false);

  const armL = joint(body, "ArmL", [0.34, 0.3, 0.04]);
  rock(armL, armor, [0, 0.04, 0], [0.12, 0.1, 0.12], [0, 0, 0], false);
  rod(armL, skin, [0, 0, 0], [0.04, -0.32, 0.12], 0.082, 0.064, 6);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.15, -0.18, 0]);
    rod(leg, armor, [0, 0, 0], [0, -0.56, 0], 0.095, 0.074, 6);
    rock(leg, silver, [0, -0.58, 0.05], [0.09, 0.05, 0.14], [0, 0, 0], true);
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

    body.position.set(0, 0.74 * (1 - 0.62 * fall) + (idle ? sin(u) * 0.02 : walk ? Math.abs(sin(u)) * 0.045 : 0), strike * 0.36 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.2 - load * 0.18 - flinch * 0.22 + fall * 0.24, idle ? sin(u) * 0.06 : 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    armR.rotation.set(-load * 1.05 + strike * 0.14 + (idle ? sin(u) * 0.05 : 0) + fall * 0.1, 0, -fall * 0.45);
    armL.rotation.set(walk ? sin(u) * 0.38 : idle ? -sin(u) * 0.05 : -fall * 1.38, 0, fall * 0.45);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.46 : fall * 1.4, 0, 0);
    groundRoot(root, death ? 0.06 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2. ATROPAL — Large CR 30 floating stillborn necrotic godling corpse wreathed in negative-energy crimson rings (NO legs!)
function buildAtropal(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const pallid = 0x7c7985;
  const bruise = 0x3b283d;
  const shroud = 0x1c141e;
  const negEnergy = lit(0xd92638);
  const eye = lit(0xff5268);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.6, 0]);

  // Hunched bloated floating pallid-bruised torso tapering into necrotic mist below
  rock(body, pallid, [0, 0.12, 0.04], [0.25, 0.28, 0.22], [0.22, 0, 0], true);
  rock(body, bruise, [0, 0.22, -0.06], [0.22, 0.2, 0.2], [0.16, 0, 0], true);
  rod(body, shroud, [0, -0.1, 0], [0, -0.44, -0.06], 0.18, 0.045, 7);

  // Enlarged eerie stillborn godling cranium with sunken glowing crimson eyes
  const head = joint(body, "Head", [0, 0.42, 0.14]);
  rock(head, pallid, [0, 0.08, 0.02], [0.18, 0.2, 0.19], [0, 0, 0], true);
  rock(head, bruise, [0, 0.14, -0.04], [0.15, 0.14, 0.15], [0, 0, 0], true);
  for (const s of SIDES) rock(head, eye, [s * 0.075, 0.06, 0.18], [0.032, 0.028, 0.022], [0, 0, 0], true);

  // Orbiting translucent crimson negative-energy shroud ring
  const auraMat = new T.MeshStandardMaterial({
    color: 0xc41c34,
    emissive: 0x7a0d1c,
    emissiveIntensity: 0.6,
    transparent: true,
    opacity: 0.56,
    roughness: 0.22,
    side: T.DoubleSide,
  });
  const aura = joint(body, "NegAura", [0, 0.14, 0]);
  const r1 = new T.Mesh(new T.TorusGeometry(0.4, 0.026, 6, 18), auraMat);
  r1.rotation.set(PI * 0.42, 0.3, 0);
  aura.add(r1);

  // Grasping gaunt necrotic touch claws
  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.26, 0.22, 0.1]);
    rod(a, pallid, [0, 0, 0], [s * 0.1, -0.22, 0.22], 0.052, 0.036, 6);
    rod(a, bruise, [s * 0.1, -0.22, 0.22], [s * 0.05, -0.28, 0.48], 0.036, 0.022, 5);
    for (const ci of [-1, 0, 1]) rod(a, negEnergy, [s * 0.05 + ci * 0.028, -0.28, 0.48], [s * 0.05 + ci * 0.035, -0.3, 0.66], 0.014, 0.004, 4);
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

    body.position.set(0, 0.6 * (1 - 0.58 * fall), strike * 0.36 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.22 - load * 0.18 - flinch * 0.24 + fall * 0.22, idle ? sin(u) * 0.08 : 0, fall * 0.08);
    body.scale.set(1 + 0.1 * fall, 1 - 0.68 * fall, 1 + 0.1 * fall);
    aura.rotation.set(fall * 0.8, u + strike * 1.2, 0);
    for (const ar of arms) ar.a.rotation.set(-load * 0.75 + strike * 0.22 + fall * 0.12, -ar.s * strike * 0.28, ar.s * fall * 0.5);
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.18 + sin(u) * 0.05 : attack ? strike * 0.08 : death ? 0.05 * fall : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 3. DEMILICH — Diminutive CR 29 iconic hovering soul-gem encrusted ancient ivory skull with orbiting arcane motes (ZERO body/limbs!)
function buildDemilich(impactCueMs: number) {
  const { rock, lit, finish } = sculpt();
  const bone = 0xded3be;
  const shadow = 0x241c2c;
  const ruby = lit(0xff2850);
  const emerald = lit(0x32ff8e);
  const sapphire = lit(0x45c8ff);
  const gold = lit(0xffd242);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.28, 0]);

  // Iconic hovering ancient skull (cranium + cheekbones + brow ridge)
  rock(body, bone, [0, 0.06, -0.02], [0.22, 0.22, 0.24], [0, 0, 0], true);
  rock(body, bone, [0, -0.04, 0.14], [0.16, 0.1, 0.12], [0, 0, 0], true);
  // Dark eye sockets filled with blazing soul-trapping rubies!
  for (const s of SIDES) {
    rock(body, shadow, [s * 0.082, 0.05, 0.19], [0.055, 0.05, 0.04], [0, 0, 0], true);
    rock(body, ruby, [s * 0.082, 0.05, 0.215], [0.036, 0.036, 0.032], [0, 0, 0], false);
    // Forehead soul-sapphires
    rock(body, sapphire, [s * 0.06, 0.17, 0.16], [0.028, 0.034, 0.026], [0, 0, 0], false);
  }
  rock(body, emerald, [0, 0.19, 0.17], [0.034, 0.042, 0.028], [0, 0, 0], false);

  // Articulated jaw encrusted with gleaming soul-gem teeth!
  const jaw = joint(body, "Jaw", [0, -0.08, 0.06]);
  rock(jaw, bone, [0, -0.05, 0.09], [0.14, 0.07, 0.14], [0, 0, 0], true);
  for (let ti = -2; ti <= 2; ti++) {
    rock(jaw, ti % 2 === 0 ? gold : sapphire, [ti * 0.038, 0.01, 0.18], [0.018, 0.026, 0.018], [0, 0, 0], false);
  }

  // Orbiting arcane soul-motes circling the hovering skull
  const motes = joint(body, "Motes", [0, 0.04, 0]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    const col = i % 3 === 0 ? ruby : i % 3 === 1 ? sapphire : gold;
    rock(motes, col, [cos(a) * 0.34, sin(a * 2) * 0.08, sin(a) * 0.34], [0.034, 0.034, 0.034], [0, 0, 0], false);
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, 0.28 * (1 - 0.52 * fall), strike * 0.36 - load * 0.1 - flinch * 0.09);
    body.rotation.set(strike * 0.2 - load * 0.2 - flinch * 0.28 + fall * 0.2, idle ? sin(u) * 0.14 : walk ? sin(u) * 0.2 : 0, fall * 0.12);
    body.scale.set(1 + 0.1 * fall, 1 - 0.64 * fall, 1 + 0.1 * fall);
    jaw.rotation.set(strike * 0.55 + (idle ? (1 + sin(u)) * 0.06 : 0), 0, 0);
    motes.rotation.set(0, u + strike * 1.5, 0);
    motes.scale.set(1, 1 - 0.7 * fall, 1);
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.16 + sin(u) * 0.05 : attack ? strike * 0.08 : death ? 0.04 * fall : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 4 & 6. HUNEFER (Medium CR 25 blackened-gold pharaoh mummy) & MUMMY LORD 10th-level Cleric (Medium CR 15 turquoise-gold high-priest mummy)
function buildRoyalMummy(kind: "hunefer" | "mummy-lord", impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const isHunefer = kind === "hunefer";
  const wrap = isHunefer ? 0x262124 : 0xbaa882;
  const trim = isHunefer ? 0xd9a232 : 0x249c96;
  const gold = 0xebbc3e;
  const eye = lit(isHunefer ? 0xff3b28 : 0x38ff8c);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.56, 0]);

  rock(body, wrap, [0, 0.14, 0], [0.19, 0.28, 0.14], [0, 0, 0], true);
  // Ornate pharaonic collar / pectoral breastplate
  rock(body, gold, [0, 0.24, 0.08], [0.22, 0.12, 0.1], [0, 0, 0], true);
  rock(body, trim, [0, 0.24, 0.13], [0.16, 0.08, 0.05], [0, 0, 0], true);
  rock(body, trim, [0, -0.08, 0.02], [0.17, 0.18, 0.14], [0, 0, 0], true);

  // Pharaonic nemes headdress & tall ceremonial crown!
  const head = joint(body, "Head", [0, 0.44, 0.02]);
  rock(head, wrap, [0, 0.05, 0.02], [0.095, 0.11, 0.1], [0, 0, 0], true);
  // Flared royal nemes headcloth wings
  for (const s of SIDES) {
    rock(head, gold, [s * 0.11, 0.02, -0.02], [0.055, 0.13, 0.06], [0, 0, s * 0.22], true);
    rock(head, eye, [s * 0.04, 0.06, 0.1], [0.022, 0.02, 0.02], [0, 0, 0], true);
  }
  if (!isHunefer) {
    // Tall pharaonic double-crown for Mummy Lord High-Priest!
    rod(head, gold, [0, 0.14, 0], [0, 0.36, -0.02], 0.075, 0.045, 7);
    rock(head, trim, [0, 0.22, 0.06], [0.05, 0.07, 0.03], [0, 0, 0], false);
  } else {
    // Scorched-gold jackal-eared funerary crest for Hunefer!
    for (const s of SIDES) rod(head, gold, [s * 0.06, 0.14, 0], [s * 0.08, 0.28, -0.02], 0.026, 0.006, 4);
  }

  const armR = joint(body, "ArmR", [-0.23, 0.24, 0.02]);
  rod(armR, wrap, [0, 0, 0], [-0.03, -0.22, 0.18], 0.048, 0.038, 6);
  if (!isHunefer) {
    // Sacred hooked unholy clerical crook-staff
    rod(armR, gold, [-0.03, -0.22, 0.18], [-0.02, -0.14, 0.72], 0.02, 0.016, 5);
    rock(armR, eye, [-0.02, -0.08, 0.72], [0.06, 0.06, 0.06], [0, 0, 0], false);
  } else {
    // Blazing cursed necrotic fists
    rock(armR, eye, [-0.03, -0.24, 0.24], [0.06, 0.06, 0.07], [0, 0, 0], false);
  }

  const armL = joint(body, "ArmL", [0.23, 0.24, 0.02]);
  rod(armL, wrap, [0, 0, 0], [0.03, -0.22, 0.18], 0.048, 0.038, 6);
  if (isHunefer) rock(armL, eye, [0.03, -0.24, 0.24], [0.06, 0.06, 0.07], [0, 0, 0], false);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.1, -0.14, 0]);
    rod(leg, wrap, [0, 0, 0], [0, -0.42, 0], 0.06, 0.048, 6);
    rock(leg, gold, [0, -0.43, 0.04], [0.056, 0.038, 0.095], [0, 0, 0], true);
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

    body.position.set(0, 0.56 * (1 - 0.62 * fall) + (idle ? sin(u) * 0.02 : walk ? Math.abs(sin(u)) * 0.035 : 0), strike * 0.36 - load * 0.1 - flinch * 0.09);
    body.rotation.set(strike * 0.2 - load * 0.16 - flinch * 0.22 + fall * 0.24, idle ? sin(u) * 0.06 : 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    armR.rotation.set(-load * 0.95 + strike * 0.16 + (idle ? sin(u) * 0.06 : 0) + fall * 0.1, 0, -fall * 0.45);
    armL.rotation.set(-load * 0.8 + strike * 0.2 + (walk ? sin(u) * 0.3 : 0) + fall * 0.1, 0, fall * 0.45);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.42 : fall * 1.4, 0, 0);
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 5. LAVAWIGHT — Medium CR 23 charred-obsidian skeletal corpse blazing with white-hot molten lava inside ribcage & claws
function buildLavawight(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const char = 0x1e191a;
  const ash = 0x3b2c2a;
  const lava = lit(0xff5212);
  const hot = lit(0xffd442);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.56, 0]);

  // Molten lava inner core encased in charred skeletal ribs!
  rock(body, lava, [0, 0.16, 0], [0.16, 0.22, 0.12], [0, 0, 0], true);
  rock(body, hot, [0, 0.18, 0.08], [0.09, 0.12, 0.06], [0, 0, 0], false);
  for (let ri = 0; ri < 3; ri++) {
    const ry = 0.25 - ri * 0.08;
    for (const s of SIDES) rod(body, char, [s * 0.18, ry, -0.06], [s * 0.14, ry, 0.12], 0.022, 0.016, 4);
  }
  rock(body, char, [0, -0.08, 0], [0.16, 0.12, 0.12], [0, 0, 0], true);

  // Charred skull with volcanic crown & blazing eyes
  const head = joint(body, "Head", [0, 0.42, 0.03]);
  rock(head, char, [0, 0.05, 0], [0.095, 0.115, 0.105], [0, 0, 0], false);
  for (const s of SIDES) {
    rock(head, hot, [s * 0.042, 0.06, 0.1], [0.025, 0.022, 0.02], [0, 0, 0], false);
    rod(head, lava, [s * 0.05, 0.14, 0], [s * 0.09, 0.26, -0.03], 0.024, 0.005, 4);
  }

  // Charred limbs with white-hot molten claws!
  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.22, 0.24, 0.02]);
    rod(a, ash, [0, 0, 0], [s * 0.04, -0.24, 0.16], 0.046, 0.036, 5);
    for (const ci of [-1, 0, 1]) rod(a, hot, [s * 0.04 + ci * 0.024, -0.24, 0.18], [s * 0.04 + ci * 0.03, -0.26, 0.42], 0.014, 0.004, 4);
    return { s, a };
  });

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.1, -0.14, 0]);
    rod(leg, char, [0, 0, 0], [0, -0.42, 0], 0.056, 0.042, 5);
    rock(leg, lava, [0, -0.43, 0.04], [0.055, 0.038, 0.09], [0, 0, 0], false);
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

// 7. NIGHTCRAWLER — Gargantuan CR 18 legless titanic pitch-black & violet armored nightshade worm with concentric toothed maw & tail stinger
function buildNightcrawler(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const pitch = 0x100e18;
  const armor = 0x261a3b;
  const violet = lit(0xa838ff);
  const tooth = 0xdad2e6;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.34, 0]);

  // Grounded coiled titanic base + rearing armored worm trunk (ZERO legs!)
  rock(body, pitch, [0, -0.1, -0.06], [0.38, 0.24, 0.44], [0, 0, 0], true);
  const rear = joint(body, "Rear", [0, 0.06, 0.18]);
  rod(rear, pitch, [0, 0, 0], [0, 0.58, 0.2], 0.26, 0.22, 8);
  // Armored obsidian-violet worm segments
  for (let i = 0; i < 4; i++) {
    rock(rear, armor, [0, 0.12 + i * 0.14, 0.04 + i * 0.04], [0.28, 0.07, 0.26], [0.18, 0, 0], true);
  }
  // Concentric gaping circular maw lined with jagged teeth + glowing ultraviolet eyes
  rock(rear, pitch, [0, 0.62, 0.28], [0.24, 0.22, 0.2], [0, 0, 0], true);
  rock(rear, violet, [0, 0.6, 0.42], [0.14, 0.14, 0.08], [0, 0, 0], true);
  for (let ti = 0; ti < 6; ti++) {
    const a = (ti / 6) * PI * 2;
    rod(rear, tooth, [cos(a) * 0.17, 0.6 + sin(a) * 0.16, 0.38], [cos(a) * 0.11, 0.6 + sin(a) * 0.1, 0.54], 0.028, 0.005, 4);
  }

  // Trailing coiled worm tail ending in wicked barbed stinger!
  const tail0 = joint(body, "Tail0", [0, -0.12, -0.36]);
  rod(tail0, pitch, [0, 0, 0], [0.24, -0.02, -0.44], 0.24, 0.16, 7);
  const tail1 = joint(tail0, "Tail1", [0.24, -0.02, -0.44]);
  rod(tail1, armor, [0, 0, 0], [-0.18, 0.18, -0.46], 0.16, 0.06, 6);
  rod(tail1, violet, [-0.18, 0.18, -0.46], [-0.22, 0.32, -0.32], 0.05, 0.008, 5);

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

    body.position.set(0, 0.34 * (1 - 0.52 * fall), strike * 0.36 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.14 - load * 0.12 - flinch * 0.18 + fall * 0.16, walk ? sin(u) * 0.16 : 0, fall * 0.06);
    body.scale.set(1 + 0.12 * fall, 1 - 0.68 * fall, 1 + 0.12 * fall);
    rear.rotation.set(-load * 0.45 + strike * 0.5 + (idle || walk ? sin(u) * 0.14 : 0) + fall * 1.15, idle || walk ? cos(u) * 0.14 : 0, 0);
    tail0.rotation.set(0, walk ? sin(u) * 0.4 : idle ? sin(u) * 0.12 : 0, 0);
    tail1.rotation.set(-fall * 0.4, walk ? cos(u) * 0.45 : 0, 0);
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 8. NIGHTWALKER — Huge CR 16 towering pitch-black horned shadow giant nightshade with ultraviolet eyes & crushing shadow claws
function buildNightwalker(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const pitch = 0x0e0c14;
  const shadow = 0x201830;
  const violet = lit(0xb84aff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.76, 0]);

  rock(body, pitch, [0, 0.2, 0], [0.3, 0.36, 0.22], [0, 0, 0], false);
  rock(body, shadow, [0, 0.02, -0.18], [0.32, 0.54, 0.07], [0.16, 0, 0], false);
  rock(body, pitch, [0, -0.1, 0], [0.22, 0.18, 0.18], [0, 0, 0], false);
  for (const s of SIDES) rod(body, shadow, [s * 0.28, 0.36, 0], [s * 0.44, 0.56, -0.06], 0.055, 0.008, 5);

  const head = joint(body, "Head", [0, 0.56, 0.04]);
  rock(head, pitch, [0, 0.06, 0.02], [0.13, 0.17, 0.14], [0, 0, 0], false);
  for (const s of SIDES) {
    rock(head, violet, [s * 0.055, 0.08, 0.14], [0.032, 0.022, 0.02], [0, 0, 0], false);
    rod(head, shadow, [s * 0.08, 0.16, 0], [s * 0.22, 0.42, -0.06], 0.04, 0.006, 5);
  }

  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.34, 0.32, 0.06]);
    rod(a, pitch, [0, 0, 0], [s * 0.08, -0.36, 0.18], 0.088, 0.066, 6);
    rod(a, shadow, [s * 0.08, -0.36, 0.18], [s * 0.04, -0.58, 0.34], 0.066, 0.048, 6);
    for (const ci of [-1, 0, 1]) rod(a, violet, [s * 0.04 + ci * 0.035, -0.58, 0.36], [s * 0.04 + ci * 0.045, -0.62, 0.64], 0.018, 0.004, 4);
    return { s, a };
  });

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.15, -0.2, 0]);
    rod(leg, pitch, [0, 0, 0], [0, -0.56, 0.02], 0.095, 0.068, 6);
    rock(leg, shadow, [0, -0.58, 0.06], [0.09, 0.05, 0.14], [0, 0, 0], false);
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

    body.position.set(0, 0.76 * (1 - 0.62 * fall) + (idle ? sin(u) * 0.02 : walk ? Math.abs(sin(u)) * 0.045 : 0), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.22 - load * 0.18 - flinch * 0.22 + fall * 0.24, idle ? sin(u) * 0.06 : 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    for (const ar of arms) ar.a.rotation.set(-load * 1.05 + strike * 0.22 + (idle ? sin(u) * 0.06 : 0) - fall * 1.48, 0, ar.s * fall * 0.65);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.46 : fall * 1.4, 0, 0);
    groundRoot(root, death ? 0.08 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 9. NIGHTWING — Huge CR 14 non-humanoid gigantic pitch-black shadow-bat / manta nightshade predator in flight!
function buildNightwing(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const pitch = 0x100e17;
  const membrane = 0x241638;
  const violet = lit(0xc448ff);
  const fang = 0xe8e2f0;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.44, 0]);

  // Sleek bat-manta predator body (ZERO humanoid legs!)
  rock(body, pitch, [0, 0.06, 0.04], [0.22, 0.16, 0.34], [0, 0, 0], true);
  // Horned demonic bat head with long fangs
  const head = joint(body, "Head", [0, 0.1, 0.32]);
  rock(head, pitch, [0, 0.02, 0.06], [0.14, 0.12, 0.16], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, violet, [s * 0.072, 0.06, 0.16], [0.032, 0.026, 0.022], [0, 0, 0], false);
    rod(head, pitch, [s * 0.09, 0.1, 0], [s * 0.18, 0.28, -0.06], 0.036, 0.008, 4);
    rod(head, fang, [s * 0.06, -0.05, 0.18], [s * 0.065, -0.15, 0.22], 0.018, 0.004, 4);
  }

  // Long barbed whip-tail
  const tail = joint(body, "Tail", [0, 0.02, -0.28]);
  rod(tail, pitch, [0, 0, 0], [0, -0.06, -0.62], 0.06, 0.016, 5);
  rock(tail, violet, [0, -0.06, -0.66], [0.07, 0.03, 0.1], [0, 0, 0], false);

  // Monumental jagged shadow-bat wings!
  const wings = SIDES.map((s) => {
    const inner = joint(body, s < 0 ? "WingInR" : "WingInL", [s * 0.18, 0.08, 0.12]);
    rod(inner, pitch, [0, 0, 0], [s * 0.62, 0.14, 0.04], 0.044, 0.026, 5);
    rock(inner, membrane, [s * 0.34, 0.04, -0.1], [0.36, 0.036, 0.24], [0, 0, s * 0.14], false);
    const outer = joint(inner, s < 0 ? "WingOutR" : "WingOutL", [s * 0.62, 0.14, 0.04]);
    rod(outer, pitch, [0, 0, 0], [s * 0.58, -0.08, -0.16], 0.026, 0.009, 5);
    rock(outer, membrane, [s * 0.28, -0.04, -0.12], [0.32, 0.03, 0.18], [0, 0, -s * 0.14], false);
    rod(outer, violet, [0, 0, 0], [s * 0.12, 0.12, 0.22], 0.022, 0.005, 4); // wing-thumb claw!
    return { s, inner, outer };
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

    const flap = idle ? sin(u) * 0.28 : walk ? sin(u * 2) * 0.56 : attack ? (strike - load) * 0.55 : 0;
    body.position.set(0, 0.44 * (1 - 0.56 * fall), strike * 0.4 - load * 0.14 - flinch * 0.1);
    body.rotation.set(strike * 0.26 - load * 0.24 - flinch * 0.24, 0, 0);
    body.scale.set(1 + 0.08 * fall, 1 - 0.8 * fall, 1 + 0.08 * fall);
    tail.rotation.set(0, idle || walk ? sin(u) * 0.28 : 0, 0);
    for (const w of wings) {
      w.inner.rotation.set(0, -fall * w.s * 0.5, w.s * (flap * (1 - fall)));
      w.outer.rotation.set(0, -fall * w.s * 0.45, w.s * ((flap * 0.45 - 0.12) * (1 - fall)));
    }
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.2 + sin(u * 2) * 0.05 : attack ? strike * 0.08 : death ? 0.04 * fall : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 10. SHADOW OF THE VOID — Large CR 26 incorporeal legless cloak of cold pitch-black void edged in translucent frost-cyan mist
function buildShadowOfTheVoid(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const pitch = 0x0a0b12;
  const deepBlue = 0x162238;
  const frost = lit(0x88f4ff);
  const star = lit(0xe8fbff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.66, 0]);

  rock(body, pitch, [0, 0.24, 0], [0.22, 0.3, 0.18], [0, 0, 0], true);
  rod(body, pitch, [0, 0.0, 0], [0, -0.5, -0.06], 0.22, 0.04, 7);

  // Translucent frost-cyan spectral outer cloak billowing around the void core!
  const veilMat = new T.MeshStandardMaterial({
    color: 0x62d8ff,
    emissive: 0x1b5c8a,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.42,
    roughness: 0.2,
    side: T.DoubleSide,
  });
  const veil = new T.Mesh(new T.ConeGeometry(0.38, 0.92, 8, 1, true), veilMat);
  veil.position.set(0, 0.04, -0.04);
  body.add(veil);

  const head = joint(body, "Head", [0, 0.56, 0.04]);
  rock(head, pitch, [0, 0.08, 0], [0.15, 0.18, 0.16], [0, 0, 0], true);
  for (const s of SIDES) rock(head, star, [s * 0.05, 0.08, 0.15], [0.028, 0.022, 0.02], [0, 0, 0], false);

  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.26, 0.32, 0.04]);
    rod(a, deepBlue, [0, 0, 0], [s * 0.14, -0.18, 0.26], 0.056, 0.036, 6);
    rod(a, pitch, [s * 0.14, -0.18, 0.26], [s * 0.06, -0.22, 0.54], 0.036, 0.018, 5);
    for (const ci of [-1, 0, 1]) rod(a, frost, [s * 0.06 + ci * 0.03, -0.22, 0.54], [s * 0.06 + ci * 0.04, -0.24, 0.74], 0.015, 0.004, 4);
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

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  "frost-giant-jarl-8th-level-blackguard": buildFrostGiantJarl,
  atropal: buildAtropal,
  demilich: buildDemilich,
  hunefer: (c) => buildRoyalMummy("hunefer", c),
  lavawight: buildLavawight,
  "mummy-lord-10th-level-cleric": (c) => buildRoyalMummy("mummy-lord", c),
  nightcrawler: buildNightcrawler,
  nightwalker: buildNightwalker,
  nightwing: buildNightwing,
  "shadow-of-the-void": buildShadowOfTheVoid,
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

  for (const token of BESTIARIO_LOTE42_TOKENS) {
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = builder(token.impactCueMs ?? 485);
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
