import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE45_TOKENS } from "../../../lib/minis/bestiario-lote45";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote45/manifest.json");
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

// 1, 2, 3. HOARY HUNTER (winter fey antlered swordsman), LESHAY (starlight twin-blade fey), GLOOM (hooded shadow-assassin)
function buildEpicHumanoid(kind: "hoary-hunter" | "leshay" | "gloom", impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const cfg = {
    "hoary-hunter": { skin: 0xbad6eb, tunic: 0x3b5875, cloak: 0xe6eff5, trim: 0x99c9e8, blade: 0x8ef4ff, eye: 0x6ef4ff },
    leshay: { skin: 0xefe9f5, tunic: 0x4b266e, cloak: 0xc2b8d9, trim: 0xe2d4f0, blade: 0xe8b8ff, eye: 0xd47aff },
    gloom: { skin: 0x5c5c66, tunic: 0x1e1e26, cloak: 0x363642, trim: 0x8c8fa0, blade: 0xdbe6f2, eye: 0xe2e8f0 },
  }[kind];
  const eyeCol = lit(cfg.eye);
  const bladeCol = lit(cfg.blade);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.56, 0]);

  rock(body, cfg.tunic, [0, 0.14, 0], [0.18, 0.27, 0.14], [0, 0, 0], true);
  rock(body, cfg.cloak, [0, 0.04, -0.14], [0.22, 0.42, 0.06], [0.16, 0, 0], true);
  rock(body, cfg.tunic, [0, -0.1, 0], [0.16, 0.16, 0.13], [0, 0, 0], true);

  const head = joint(body, "Head", [0, 0.43, 0.02]);
  rock(head, kind === "gloom" ? cfg.tunic : cfg.skin, [0, 0.05, 0], [0.092, 0.11, 0.1], [0, 0, 0], true);
  if (kind === "hoary-hunter") {
    // Sweeping frost-antler crown!
    for (const s of SIDES) {
      rod(head, cfg.trim, [s * 0.06, 0.14, 0], [s * 0.2, 0.34, -0.04], 0.02, 0.006, 4);
      rod(head, cfg.trim, [s * 0.14, 0.24, -0.02], [s * 0.22, 0.28, 0.12], 0.014, 0.004, 4);
    }
  } else if (kind === "leshay") {
    // Flowing silver-white immortal hair & slender elven ears
    rock(head, cfg.trim, [0, 0.08, -0.07], [0.13, 0.18, 0.1], [0.12, 0, 0], true);
    for (const s of SIDES) rod(head, cfg.skin, [s * 0.08, 0.06, 0], [s * 0.16, 0.1, -0.04], 0.016, 0.004, 4);
  } else {
    // Deep tattered shadow-assassin hood
    rock(head, cfg.cloak, [0, 0.08, -0.02], [0.125, 0.14, 0.13], [0, 0, 0], true);
  }
  for (const s of SIDES) rock(head, eyeCol, [s * 0.038, 0.06, 0.095], [0.02, 0.018, 0.018], [0, 0, 0], false);

  const armR = joint(body, "ArmR", [-0.22, 0.24, 0.02]);
  rod(armR, cfg.tunic, [0, 0, 0], [-0.03, -0.22, 0.12], 0.046, 0.036, 6);
  const wLen = kind === "gloom" ? 0.56 : 0.78;
  rod(armR, bladeCol, [-0.03, -0.22, 0.14], [-0.02, -0.16, wLen], kind === "gloom" ? 0.022 : 0.028, 0.005, 4);

  const armL = joint(body, "ArmL", [0.22, 0.24, 0.02]);
  rod(armL, cfg.tunic, [0, 0, 0], [0.03, -0.22, 0.12], 0.046, 0.036, 6);
  if (kind === "leshay") {
    // Twin starlight blade in left hand!
    rod(armL, bladeCol, [0.03, -0.22, 0.14], [0.02, -0.16, 0.76], 0.026, 0.005, 4);
  }

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.1, -0.14, 0]);
    rod(leg, cfg.tunic, [0, 0, 0], [0, -0.42, 0], 0.056, 0.044, 6);
    rock(leg, cfg.trim, [0, -0.43, 0.04], [0.054, 0.036, 0.09], [0, 0, 0], true);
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
    body.rotation.set(strike * 0.2 - load * 0.16 - flinch * 0.22 + fall * 0.24, idle ? sin(u) * 0.06 : 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    armR.rotation.set(-load * 1.05 + strike * 0.14 + (idle ? sin(u) * 0.06 : 0) + fall * 0.1, 0, -fall * 0.45);
    armL.rotation.set(kind === "leshay" ? -load * 0.85 + strike * 0.2 + fall * 0.1 : walk ? sin(u) * 0.38 : -fall * 1.38, 0, fall * 0.45);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.5 : fall * 1.4, 0, 0);
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 4. MU SPORE — Colossal CR 21 non-humanoid colossal crimson-indigo spotted mushroom horror with spore-maw & 4 lashing root tendrils!
function buildMuSpore(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const stalk = 0x9c8b6e;
  const rootCol = 0x5c4b3a;
  const cap = 0x6b2238;
  const spot = 0xd99e42;
  const gills = lit(0x88ff42);
  const eye = lit(0xffe038);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.5, 0]);

  // Massive gnarled root-base & thick fungal stalk (NO humanoid legs!)
  rock(body, rootCol, [0, -0.36, 0], [0.46, 0.18, 0.46], [0, 0, 0], true);
  rod(body, stalk, [0, -0.32, 0], [0, 0.36, 0], 0.32, 0.24, 8);
  // Gaping glowing acid-green spore-maw in the fungal stem!
  rock(body, 0x1e2618, [0, 0.08, 0.27], [0.16, 0.12, 0.07], [0, 0, 0], true);
  rock(body, gills, [0, 0.08, 0.31], [0.11, 0.07, 0.04], [0, 0, 0], true);
  for (const s of SIDES) rock(body, eye, [s * 0.12, 0.22, 0.24], [0.036, 0.036, 0.03], [0, 0, 0], true);

  // Colossal overhanging spotted mushroom cap!
  rock(body, cap, [0, 0.5, 0], [0.64, 0.28, 0.64], [0, 0, 0], true);
  rock(body, gills, [0, 0.34, 0], [0.54, 0.08, 0.54], [0, 0, 0], true);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    rock(body, spot, [cos(a) * 0.38, 0.62, sin(a) * 0.38], [0.11, 0.07, 0.11], [0, 0, 0], true);
  }
  rock(body, spot, [0, 0.74, 0], [0.14, 0.07, 0.14], [0, 0, 0], true);

  // 4 long lashing fungal tendrils reaching forward!
  const tendrils = [-1, 1].flatMap((s) =>
    [0, 1].map((row) => {
      const tn = joint(body, `Tend_${s < 0 ? "R" : "L"}_${row}`, [s * 0.28, 0.12 - row * 0.18, 0.16 - row * 0.1]);
      rod(tn, rootCol, [0, 0, 0], [s * 0.24, 0.04, 0.34], 0.068, 0.042, 5);
      rod(tn, gills, [s * 0.24, 0.04, 0.34], [s * 0.14, -0.04, 0.72], 0.042, 0.012, 5);
      return { s, row, tn };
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

    body.position.set(0, 0.5 * (1 - 0.56 * fall) + (walk ? Math.abs(sin(u)) * 0.04 : 0), strike * 0.4 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.18 - load * 0.16 - flinch * 0.2, walk ? sin(u) * 0.16 : idle ? sin(u) * 0.06 : 0, fall * 0.08);
    body.scale.set(1 + 0.12 * fall, 1 - 0.72 * fall, 1 + 0.12 * fall);
    for (const te of tendrils) {
      const ph = u + te.row * 1.4 + (te.s > 0 ? 0 : PI);
      te.tn.rotation.set(-load * 0.55 + strike * 0.3 + (idle || walk ? sin(ph) * 0.24 : 0), -te.s * strike * 0.3, te.s * fall * 0.45);
    }
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 5. TREANT ELDER — Colossal CR 25 ancient oak patriarch with emerald mossy beard, sprawling green-autumn crown & crushing branch-arms
function buildTreantElder(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const bark = 0x3b2a1e;
  const darkBark = 0x261b14;
  const moss = 0x2d6b38;
  const canopy = 0x1e5c2c;
  const autumn = 0xb87a24;
  const eye = lit(0xffc938);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.72, 0]);

  // Ancient gnarled oak trunk & mossy beard
  rod(body, bark, [0, -0.2, 0], [0, 0.48, 0], 0.28, 0.24, 8);
  rock(body, moss, [0, 0.1, 0.2], [0.18, 0.22, 0.12], [0, 0, 0], true);
  // Ancient bark face eyes
  for (const s of SIDES) rock(body, eye, [s * 0.09, 0.32, 0.24], [0.038, 0.028, 0.024], [0, 0, 0], false);

  // Sprawling multi-tiered primeval canopy crown!
  rock(body, canopy, [0, 0.7, 0], [0.56, 0.32, 0.5], [0, 0, 0], true);
  rock(body, autumn, [-0.32, 0.64, 0.12], [0.28, 0.22, 0.26], [0, 0, 0], true);
  rock(body, moss, [0.34, 0.66, -0.06], [0.3, 0.24, 0.28], [0, 0, 0], true);
  rock(body, canopy, [0, 0.9, -0.04], [0.34, 0.22, 0.32], [0, 0, 0], true);

  // Sweeping gnarled oak branch arms with leafy tufts
  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.28, 0.32, 0.06]);
    rod(a, bark, [0, 0, 0], [s * 0.22, -0.18, 0.22], 0.095, 0.068, 6);
    rod(a, darkBark, [s * 0.22, -0.18, 0.22], [s * 0.14, -0.28, 0.54], 0.068, 0.045, 6);
    rock(a, canopy, [s * 0.24, -0.04, 0.24], [0.16, 0.14, 0.16], [0, 0, 0], true);
    for (const ci of [-1, 0, 1]) rod(a, bark, [s * 0.14, -0.28, 0.54], [s * 0.14 + ci * 0.08, -0.32, 0.72], 0.026, 0.008, 4);
    return { s, a };
  });

  // Heavy splayed root-trunk legs
  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.16, -0.18, 0]);
    rod(leg, bark, [0, 0, 0], [s * 0.04, -0.52, 0.04], 0.125, 0.095, 6);
    rock(leg, darkBark, [s * 0.04, -0.54, 0.1], [0.13, 0.06, 0.18], [0, 0, 0], false);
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

    body.position.set(0, 0.72 * (1 - 0.62 * fall) + (idle ? sin(u) * 0.02 : walk ? Math.abs(sin(u)) * 0.04 : 0), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.2 - load * 0.18 - flinch * 0.22 + fall * 0.24, idle ? sin(u) * 0.06 : 0, fall * 0.08);
    body.scale.set(1 + 0.1 * fall, 1 - 0.7 * fall, 1 + 0.1 * fall);
    for (const ar of arms) ar.a.rotation.set(-load * 0.95 + strike * 0.22 + (idle ? sin(u) * 0.06 : 0) + fall * 0.1, 0, ar.s * fall * 0.5);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.42 : fall * 1.4, 0, 0);
    groundRoot(root, death ? 0.06 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 6. GENIUS LOCI — Colossal CR 30 non-humanoid living sentient terrain ooze mound with crags, ley-veins & titanic surging pseudopods!
function buildGeniusLoci(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const stone = 0x4b4a46;
  const moss = 0x2d663a;
  const earth = 0x5c4732;
  const ley = lit(0x4affb8);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.42, 0]);

  // Undulating living terrain-stone base mound (ZERO humanoid skeleton!)
  rock(body, earth, [0, -0.18, 0], [0.68, 0.24, 0.66], [0, 0, 0], true);
  rock(body, stone, [-0.22, 0.12, -0.1], [0.34, 0.38, 0.32], [0.1, 0.3, 0], false);
  rock(body, moss, [0.18, 0.18, 0.06], [0.38, 0.32, 0.34], [0, 0, 0], true);
  rock(body, stone, [0.02, 0.42, -0.08], [0.24, 0.32, 0.22], [0, 0.4, 0], false);
  // Glowing primordial ley-veins pulsing through the living landscape!
  for (const [lx, ly, lz] of [
    [-0.14, 0.18, 0.28],
    [0.2, 0.24, 0.28],
    [0, 0.42, 0.16],
  ] as const) {
    rock(body, ley, [lx, ly, lz], [0.08, 0.08, 0.06], [0, 0, 0], false);
  }

  // Translucent emerald living-ooze outer mantle flowing over the terrain crags!
  const oozeMat = new T.MeshStandardMaterial({
    color: 0x3ad996,
    emissive: 0x105c3d,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.48,
    roughness: 0.18,
    side: T.DoubleSide,
  });
  const mantle = new T.Mesh(new T.IcosahedronGeometry(0.56, 1), oozeMat);
  mantle.scale.set(1.18, 0.72, 1.14);
  mantle.position.set(0, 0.06, 0);
  body.add(mantle);

  // Two titanic surging rock-and-ooze slam pseudopods!
  const pods = SIDES.map((s) => {
    const p = joint(body, s < 0 ? "PodR" : "PodL", [s * 0.44, 0.1, 0.24]);
    rod(p, moss, [0, 0, 0], [s * 0.18, 0.18, 0.34], 0.15, 0.11, 6);
    rod(p, stone, [s * 0.18, 0.18, 0.34], [s * 0.08, 0.04, 0.7], 0.11, 0.075, 6);
    rock(p, ley, [s * 0.08, 0.04, 0.72], [0.1, 0.08, 0.1], [0, 0, 0], false);
    return { s, p };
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

    const swell = idle || walk ? 1 + sin(u) * 0.05 : 1;
    body.position.set(0, 0.42 * (1 - 0.56 * fall), strike * 0.4 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.14 - load * 0.14 - flinch * 0.18, walk ? sin(u) * 0.16 : idle ? sin(u) * 0.06 : 0, fall * 0.06);
    body.scale.set(swell * (1 + 0.16 * fall), (1 - 0.72 * fall) * (1 + (idle ? cos(u) * 0.04 : 0)), swell * (1 + 0.16 * fall));
    for (const pd of pods) {
      pd.p.rotation.set(-load * 0.6 + strike * 0.28 + (idle || walk ? sin(u + (pd.s > 0 ? 0 : PI)) * 0.2 : 0), -pd.s * strike * 0.28, pd.s * fall * 0.45);
    }
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 7. DEVASTATION BEETLE — Colossal CR 50 obsidian-bronze armored apocalyptic horned stag-beetle with ember elytra & massive jaws
function buildDevastationBeetle(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const shell = 0x1c181e;
  const bronze = 0x7d582b;
  const ember = lit(0xff5218);
  const eye = lit(0xffc832);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.4, 0]);

  rock(body, shell, [0, 0.16, -0.08], [0.46, 0.32, 0.58], [0, 0, 0], true);
  rock(body, bronze, [0, 0.34, -0.1], [0.36, 0.14, 0.48], [0, 0, 0], true);
  rock(body, ember, [0, 0.24, -0.12], [0.04, 0.22, 0.5], [0, 0, 0], false); // glowing fissure between elytra!
  // Armored head + titanic stag-beetle crushing mandibles & dorsal horn!
  rock(body, shell, [0, 0.12, 0.44], [0.28, 0.22, 0.24], [0, 0, 0], true);
  rod(body, bronze, [0, 0.26, 0.44], [0, 0.46, 0.72], 0.065, 0.012, 5);
  for (const s of SIDES) rock(body, eye, [s * 0.18, 0.18, 0.56], [0.045, 0.04, 0.036], [0, 0, 0], true);

  const jaws = SIDES.map((s) => {
    const j = joint(body, s < 0 ? "JawR" : "JawL", [s * 0.18, 0.08, 0.58]);
    rod(j, bronze, [0, 0, 0], [s * 0.14, 0.02, 0.34], 0.058, 0.034, 5);
    rod(j, ember, [s * 0.14, 0.02, 0.34], [s * 0.02, 0.02, 0.54], 0.034, 0.008, 5);
    return { s, j };
  });

  const legs = [-0.34, -0.02, 0.28].flatMap((z, row) =>
    SIDES.map((s) => {
      const l = joint(body, `Leg_${row}_${s < 0 ? "R" : "L"}`, [s * 0.4, 0, z]);
      rod(l, shell, [0, 0, 0], [s * 0.24, 0.04, z * 0.1], 0.068, 0.048, 5);
      rod(l, bronze, [s * 0.24, 0.04, z * 0.1], [s * 0.32, -0.36, z * 0.16], 0.048, 0.024, 5);
      return { s, row, l };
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

    body.position.set(0, 0.4 * (1 - 0.56 * fall) + (walk ? Math.abs(sin(u * 2)) * 0.035 : 0), strike * 0.4 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.16 - load * 0.16 - flinch * 0.2, idle ? sin(u) * 0.06 : 0, fall * 0.06);
    body.scale.set(1 + 0.1 * fall, 1 - 0.72 * fall, 1 + 0.1 * fall);
    for (const jw of jaws) jw.j.rotation.set(0, jw.s * (load * 0.4 - strike * 0.48 + (idle ? sin(u) * 0.08 : 0)), 0);
    for (const lg of legs) {
      const ph = u * 2 + lg.row * 2.0 + (lg.s > 0 ? 0 : PI);
      lg.l.rotation.set(0, walk ? sin(ph) * 0.34 : 0, lg.s * fall * 0.85);
    }
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 8. DEVASTATION CENTIPEDE — Colossal CR 39 armored obsidian-crimson giant rearing centipede with glowing fangs & 12 scuttling legs
function buildDevastationCentipede(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const shell = 0x22161c;
  const crimson = 0x8a1c22;
  const ember = lit(0xff5218);
  const eye = lit(0xffe038);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.34, 0]);

  // Grounded rear segments + rearing S-curved armored head-trunk!
  rock(body, shell, [0, -0.06, -0.06], [0.28, 0.18, 0.44], [0, 0, 0], true);
  const rear = joint(body, "Rear", [0, 0.06, 0.24]);
  rod(rear, shell, [0, 0, 0], [0, 0.56, 0.2], 0.22, 0.18, 7);
  for (let i = 0; i < 4; i++) rock(rear, crimson, [0, 0.12 + i * 0.14, 0.04 + i * 0.04], [0.26, 0.065, 0.22], [0.16, 0, 0], true);
  // Head with sweeping antennae & blazing venomous mandibles
  rock(rear, crimson, [0, 0.62, 0.28], [0.22, 0.18, 0.22], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(rear, eye, [s * 0.14, 0.66, 0.4], [0.042, 0.036, 0.03], [0, 0, 0], false);
    rod(rear, ember, [s * 0.11, 0.54, 0.4], [s * 0.05, 0.48, 0.68], 0.042, 0.008, 5);
    rod(rear, crimson, [s * 0.1, 0.72, 0.34], [s * 0.32, 0.96, 0.58], 0.022, 0.005, 4);
  }

  const tail = joint(body, "Tail", [0, -0.08, -0.44]);
  rod(tail, shell, [0, 0, 0], [0.2, 0.02, -0.52], 0.22, 0.12, 7);
  for (const s of SIDES) rod(tail, crimson, [0.2 + s * 0.06, 0.02, -0.5], [0.2 + s * 0.18, 0.1, -0.74], 0.032, 0.006, 4);

  // Rows of dorsal shields continue up the articulated rearing trunk.
  for(let k=0;k<5;k++){
    rock(tail,k%2?shell:crimson,[.041*k,.046,-.113*k],[.241-k*.02,.145,.14]);
    for(const d of SIDES){
      const y=.077+.119*k, z=.046+.034*k;
      rock(rear,shell,[d*.15,y,z+.083],[.113,.077,.138],[0,0,d*.39]);
      rod(rear,crimson,[d*.179,y,z],[d*(.38-.019*k),y+.093,z-.084],.063,.003,5);
      rock(rear,0xd89e54,[0,y,z+.194],[.126,.054,.068]);
      rod(tail,crimson,[.041*k+d*.091,0,-.12*k],[.041*k+d*.296,-.156,-.12*k-.055],.047,.007,5);
    }
  }
  for(const d of SIDES){
    rod(rear,shell,[d*.029,.691,.467],[d*.201,.775,.301],.038,.061,6);
    rod(rear,0xf2bd79,[d*.165,.551,.369],[d*.196,.474,.564],.068,.042,6);
    rod(rear,0xf2bd79,[d*.196,.474,.564],[d*.093,.498,.67],.044,.002,6);
    for(let i=0;i<3;i++)rod(rear,crimson,[d*.112,.722,.263-i*.07],[d*.236,.944-i*.045,.196-i*.114],.063,.003,5);
  }
  const legs = [-0.32, -0.14, 0.04, 0.22].flatMap((z, row) =>
    SIDES.map((s) => {
      const l = joint(body, `Leg_${row}_${s < 0 ? "R" : "L"}`, [s * 0.26, -0.06, z]);
      rock(l,crimson,[s*.123,-.067,0],[.148,.087,.072],[0,0,-s*.46]);
      rod(l, crimson, [0, 0, 0], [s * 0.26, -0.24, z * 0.15], 0.042, 0.016, 4);
      return { s, row, l };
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

    body.position.set(0, 0.34 * (1 - 0.52 * fall), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.14 - load * 0.12 - flinch * 0.18, walk ? sin(u) * 0.14 : 0, fall * 0.06);
    body.scale.set(1 + 0.12 * fall, 1 - 0.72 * fall, 1 + 0.12 * fall);
    rear.rotation.set(-load * 0.45 + strike * 0.5 + (idle || walk ? sin(u) * 0.12 : 0) + fall * 1.15, idle || walk ? cos(u) * 0.14 : 0, 0);
    tail.rotation.set(0, walk ? sin(u) * 0.4 : idle ? sin(u) * 0.12 : 0, 0);
    for (const lg of legs) {
      const ph = u * 2 + lg.row * 1.4 + (lg.s > 0 ? 0 : PI);
      lg.l.rotation.set(0, walk ? sin(ph) * 0.38 : 0, lg.s * fall * 0.8);
    }
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 9. DEVASTATION SCORPION — Colossal CR 42 obsidian-and-amber apocalyptic giant scorpion with crushing pincers & towering glowing stinger!
function buildDevastationScorpion(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const shell = 0x1a1518;
  const amber = 0xa85c1e;
  const venom = lit(0xff721c);
  const eye = lit(0xffe038);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.38, 0]);

  rock(body, shell, [0, 0.08, 0], [0.34, 0.22, 0.5], [0, 0, 0], true);
  rock(body, amber, [0, 0.22, 0.04], [0.26, 0.1, 0.38], [0, 0, 0], true);
  for (const s of SIDES) rock(body, eye, [s * 0.12, 0.14, 0.44], [0.036, 0.032, 0.028], [0, 0, 0], false);

  // Towering curved apocalyptic stinger tail!
  const tail = joint(body, "Tail", [0, 0.14, -0.44]);
  rod(tail, shell, [0, 0, 0], [0, 0.42, -0.22], 0.13, 0.09, 6);
  rod(tail, amber, [0, 0.42, -0.22], [0, 0.72, 0.16], 0.09, 0.052, 6);
  rod(tail, venom, [0, 0.72, 0.16], [0, 0.58, 0.44], 0.046, 0.008, 5);

  for(let i=0;i<5;i++){
    const z=.309-i*.149;
    rock(body,shell,[0,.222,z],[.303,.122,.132],[.28,0,0],true);
    for(const d of SIDES){
      rod(body,amber,[0,.321,z],[d*.26,.253,z-.061],.028,.047,6);
      rod(body,0xefd280,[d*.233,.214,z],[d*.381,.337,z-.113],.054,.004,5);
    }
    const f=i/4;
    rock(tail,i%2?amber:shell,[0,.42*f,-.22*f],[.155,.118,.131]);
    rock(tail,i%2?shell:amber,[0,.42+.3*f,-.22+.38*f],[.129,.114,.108]);
  }
  for(const d of SIDES){
    rod(body,amber,[d*.032,.175,.493],[d*.216,.232,.369],.044,.031);
    rod(body,0xe8b358,[d*.091,.086,.435],[d*.038,.009,.632],.049,.002);
    rod(tail,0xe8b358,[d*.074,.675,.09],[d*.213,.829,.062],.048,.003);
  }
  // Enormous crushing scorpion pincer claws!
  const pincers = SIDES.map((s) => {
    const p = joint(body, s < 0 ? "PincerR" : "PincerL", [s * 0.28, 0.08, 0.36]);
    rod(p, amber, [0, 0, 0], [s * 0.24, 0.04, 0.28], 0.08, 0.06, 6);
    rock(p, shell, [s * 0.22, 0.04, 0.44], [0.13, 0.1, 0.16], [0, 0, 0], true);
    rod(p, venom, [s * 0.14, 0.04, 0.54], [s * 0.06, 0.04, 0.76], 0.045, 0.01, 5);
    rod(p, shell, [s * 0.28, 0.04, 0.54], [s * 0.24, 0.04, 0.74], 0.04, 0.01, 5);
    rock(p,amber,[s*.224,.088,.426],[.171,.137,.183],[0,0,0],true);
    rod(p,shell,[s*.308,.06,.449],[s*.364,.052,.691],.089,.046,6);
    rod(p,0xf0cd77,[s*.364,.052,.691],[s*.182,.042,.799],.049,.002,6);
    for(let i=0;i<3;i++){
      rod(p,0xf0cd77,[s*.326,.042,.55+i*.059],[s*.247,.04,.535+i*.058],.031,.003,5);
    }
    return { s, p };
  });

  const legs = [-0.32, -0.1, 0.12, 0.3].flatMap((z, row) =>
    SIDES.map((s) => {
      const l = joint(body, `Leg_${row}_${s < 0 ? "R" : "L"}`, [s * 0.3, 0, z]);
      rock(l,amber,[s*.253,.046,z*.1],[.089,.094,.091]);
      rod(l,shell,[s*.266,.04,z*.1],[s*.334,-.207,z*.143],.063,.041,6);
      rod(l, shell, [0, 0, 0], [s * 0.26, 0.04, z * 0.1], 0.052, 0.036, 5);
      rod(l, amber, [s * 0.26, 0.04, z * 0.1], [s * 0.36, -0.34, z * 0.16], 0.036, 0.016, 5);
      return { s, row, l };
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

    body.position.set(0, 0.38 * (1 - 0.56 * fall), strike * 0.4 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.14 - load * 0.14 - flinch * 0.18, idle ? sin(u) * 0.06 : 0, fall * 0.06);
    body.scale.set(1 + 0.1 * fall, 1 - 0.72 * fall, 1 + 0.1 * fall);
    tail.rotation.set(-load * 0.45 + strike * 0.62 + (idle || walk ? sin(u) * 0.12 : 0) - fall * 0.85, 0, 0);
    for (const pc of pincers) pc.p.rotation.set(-load * 0.3 + strike * 0.2, -pc.s * (strike * 0.34 - load * 0.25), pc.s * fall * 0.4);
    for (const lg of legs) {
      const ph = u * 2 + lg.row * 1.5 + (lg.s > 0 ? 0 : PI);
      lg.l.rotation.set(0, walk ? sin(ph) * 0.32 : 0, lg.s * fall * 0.8);
    }
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 10. DEVASTATION SPIDER — Colossal CR 41 apocalyptic pitch-black & blood-crimson armored giant spider with 8 towering legs & glowing eyes
function buildDevastationSpider(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const chitin = 0x161218;
  const crimson = 0x991620;
  const fang = lit(0xff4228);
  const eye = lit(0xff2838);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.44, 0]);

  // Spiked colossal orb-abdomen & cephalothorax
  rock(body, chitin, [0, 0.18, -0.34], [0.42, 0.34, 0.46], [0.16, 0, 0], true);
  rock(body, crimson, [0, 0.38, -0.36], [0.22, 0.16, 0.28], [0.16, 0, 0], false);
  for (const s of SIDES) rod(body, crimson, [s * 0.26, 0.28, -0.34], [s * 0.46, 0.48, -0.46], 0.055, 0.008, 4);
  rock(body, chitin, [0, 0.1, 0.22], [0.28, 0.22, 0.28], [0, 0, 0], true);
  // Cluster of glowing blood-red spider eyes + dripping venom fangs!
  for (const [ex, ey, ez] of [
    [-0.1, 0.18, 0.46],
    [0.1, 0.18, 0.46],
    [-0.04, 0.22, 0.48],
    [0.04, 0.22, 0.48],
    [-0.18, 0.15, 0.42],
    [0.18, 0.15, 0.42],
  ] as const) {
    rock(body, eye, [ex, ey, ez], [0.032, 0.032, 0.026], [0, 0, 0], false);
  }
  for (const s of SIDES) rod(body, fang, [s * 0.1, 0.04, 0.44], [s * 0.06, -0.1, 0.62], 0.04, 0.008, 5);

  // 8 towering jagged spider legs arching high over the arena!
  const legs = [-0.04, 0.1, 0.24, 0.36].flatMap((z, row) =>
    SIDES.map((s) => {
      const spreadZ = (row - 1.5) * 0.24;
      const l = joint(body, `Leg_${row}_${s < 0 ? "R" : "L"}`, [s * 0.24, 0.12, z]);
      rod(l, chitin, [0, 0, 0], [s * 0.44, 0.34, spreadZ], 0.056, 0.038, 5);
      rod(l, crimson, [s * 0.44, 0.34, spreadZ], [s * 0.62, -0.42, spreadZ * 1.4], 0.038, 0.014, 5);
      return { s, row, l };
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

    body.position.set(0, 0.44 * (1 - 0.56 * fall) + (walk ? Math.abs(sin(u * 2)) * 0.04 : 0), strike * 0.4 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.2 - load * 0.2 - flinch * 0.22, idle ? sin(u) * 0.06 : 0, fall * 0.06);
    body.scale.set(1 + 0.1 * fall, 1 - 0.74 * fall, 1 + 0.1 * fall);
    for (const lg of legs) {
      const ph = u * 2 + lg.row * 1.5 + (lg.s > 0 ? 0 : PI);
      const rearUp = lg.row === 3 ? -load * 0.75 + strike * 0.4 : 0;
      lg.l.rotation.set(rearUp, walk ? sin(ph) * 0.32 : 0, lg.s * ((walk ? Math.max(0, cos(ph)) * 0.2 : 0) + fall * 0.65));
    }
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  "hoary-hunter": (c) => buildEpicHumanoid("hoary-hunter", c),
  leshay: (c) => buildEpicHumanoid("leshay", c),
  gloom: (c) => buildEpicHumanoid("gloom", c),
  "mu-spore": buildMuSpore,
  "treant-elder": buildTreantElder,
  "genius-loci": buildGeniusLoci,
  "devastation-beetle": buildDevastationBeetle,
  "devastation-centipede": buildDevastationCentipede,
  "devastation-scorpion": buildDevastationScorpion,
  "devastation-spider": buildDevastationSpider,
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

  for (const token of BESTIARIO_LOTE45_TOKENS) {
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = builder(token.impactCueMs ?? 530);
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
