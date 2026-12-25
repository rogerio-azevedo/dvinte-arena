import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE40_TOKENS } from "../../../lib/minis/bestiario-lote40";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote40/manifest.json");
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

// 1. DREAM LARVA — Large CR 31 hovering nightmarish leech-chrysalis with spectral masks & writhing dream tendrils (NO legs!)
function buildDreamLarva(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const hide = 0x1e1430;
  const ridge = 0x3b2259;
  const violet = 0x6b3296;
  const mask = 0xd6d2e8;
  const eye = lit(0xff42b8);
  const rune = lit(0x7af0ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.52, 0]);

  // Hovering segmented nightmare-larva torso (swollen front hood tapering to curled worm tail)
  rock(body, hide, [0, 0.14, 0.08], [0.24, 0.28, 0.28], [0.16, 0, 0], true);
  rock(body, ridge, [0, 0.34, 0.12], [0.21, 0.18, 0.22], [0.1, 0, 0], true);
  rock(body, violet, [0, 0.04, -0.08], [0.19, 0.18, 0.24], [0, 0, 0], true);
  // Floating spectral dream-masks & glowing eyes embedded along the chrysalis flanks
  for (const s of SIDES) {
    rock(body, mask, [s * 0.2, 0.22, 0.16], [0.055, 0.078, 0.06], [0, s * 0.5, 0], true);
    rock(body, eye, [s * 0.23, 0.24, 0.19], [0.02, 0.02, 0.02], [0, 0, 0], true);
    rock(body, rune, [s * 0.15, 0.06, -0.04], [0.032, 0.032, 0.032], [0, 0, 0], true);
  }

  // Head & snapping nightmare mandibles + central staring eye cluster
  const head = joint(body, "Head", [0, 0.38, 0.22]);
  rock(head, mask, [0, 0.05, 0.08], [0.14, 0.16, 0.13], [0, 0, 0], true);
  rock(head, eye, [0, 0.1, 0.19], [0.034, 0.034, 0.024], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.075, 0.06, 0.18], [0.028, 0.026, 0.022], [0, 0, 0], true);
    rod(head, 0xd8c8e8, [s * 0.08, -0.06, 0.12], [s * 0.04, -0.1, 0.34], 0.03, 0.008, 5);
  }

  // Segmented tapering larva tail
  const tail0 = joint(body, "Tail0", [0, -0.06, -0.24]);
  rod(tail0, hide, [0, 0, 0], [0, -0.16, -0.26], 0.15, 0.095, 7);
  const tail1 = joint(tail0, "Tail1", [0, -0.16, -0.26]);
  rod(tail1, violet, [0, 0, 0], [0, -0.08, -0.28], 0.092, 0.028, 6);

  // 6 writhing nightmare claw-tendrils reaching forward
  const tendrils = [-1, 0, 1].flatMap((row) =>
    SIDES.map((s) => {
      const tnd = joint(body, `Tendril_${row}_${s < 0 ? "R" : "L"}`, [s * 0.2, 0.26 + row * 0.11, 0.18 - Math.abs(row) * 0.05]);
      rod(tnd, violet, [0, 0, 0], [s * 0.22, -0.08, 0.24], 0.036, 0.022, 5);
      rod(tnd, rune, [s * 0.22, -0.08, 0.24], [s * 0.16, -0.16, 0.46], 0.022, 0.006, 5);
      return { s, row, tnd };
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

    body.position.set(0, 0.52 * (1 - 0.52 * fall), strike * 0.34 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.24 - load * 0.2 - flinch * 0.26 + fall * 0.2, idle || walk ? sin(u) * 0.08 : 0, fall * 0.1);
    body.scale.set(1 + 0.1 * fall, 1 - 0.68 * fall, 1 + 0.1 * fall);
    tail0.rotation.set(idle || walk ? sin(u) * 0.2 : 0, 0, 0);
    tail1.rotation.set(idle || walk ? cos(u) * 0.24 : 0, 0, 0);
    for (const tn of tendrils) {
      const ph = u + tn.row * 0.9 + (tn.s > 0 ? 0 : PI);
      tn.tnd.rotation.set(-load * 0.5 + strike * 0.45 + (idle || walk ? sin(ph) * 0.25 : 0) + fall * 0.3, tn.s * (-strike * 0.28 + fall * 0.4), tn.s * fall * 0.5);
    }
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.14 + sin(u) * 0.05 : attack ? strike * 0.08 : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2. FORMIAN QUEEN — Large CR 17 IMMOBILE (speed 0!) regal ant-queen with colossal amber egg-sac & psionic crown
function buildFormianQueen(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const chitin = 0x7c1d18;
  const darkChitin = 0x45110e;
  const gold = 0xd9a83c;
  const eggSac = 0xd69942;
  const eggGlow = 0xf5cc72;
  const eye = lit(0x66f5ff);
  const psi = lit(0xb874ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.34, 0]);

  // Colossal bulbous immobile royal egg-sac abdomen resting solidly on ground!
  const abdomen = joint(body, "Abdomen", [0, 0.06, -0.18]);
  rock(abdomen, eggSac, [0, 0.06, -0.26], [0.4, 0.32, 0.48], [0, 0, 0], true);
  rock(abdomen, eggGlow, [0, 0.04, -0.34], [0.32, 0.22, 0.36], [0, 0, 0], true);
  // Chitinous royal bands across abdomen
  for (const z of [-0.08, -0.24, -0.4]) {
    rock(abdomen, chitin, [0, 0.26, z], [0.34, 0.08, 0.08], [0, 0, 0], true);
    rock(abdomen, gold, [0, 0.32, z], [0.24, 0.035, 0.05], [0, 0, 0], true);
  }

  // Upright regal thorax & crowned ant-centaur upper torso
  const thorax = joint(body, "Thorax", [0, 0.16, 0.2]);
  rock(thorax, chitin, [0, 0.16, 0.04], [0.22, 0.24, 0.22], [0.1, 0, 0], true);
  rock(thorax, gold, [0, 0.22, 0.16], [0.16, 0.16, 0.08], [0, 0, 0], true);

  // Crowned formian head with sweeping royal antennae & glowing psionic crest
  const head = joint(thorax, "Head", [0, 0.42, 0.12]);
  rock(head, chitin, [0, 0.04, 0.04], [0.15, 0.14, 0.16], [0, 0, 0], true);
  rock(head, gold, [0, 0.18, 0.02], [0.13, 0.06, 0.12], [0, 0, 0], true);
  rock(head, psi, [0, 0.28, 0.04], [0.06, 0.08, 0.06], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.09, 0.06, 0.15], [0.04, 0.032, 0.028], [0, 0, 0], true);
    rod(head, darkChitin, [s * 0.07, -0.05, 0.14], [s * 0.03, -0.08, 0.29], 0.024, 0.007, 5);
    rod(head, gold, [s * 0.06, 0.16, 0.08], [s * 0.22, 0.34, 0.22], 0.018, 0.006, 5);
  }

  // Delicate royal forelimbs + 4 short anchoring ant legs (NO walking gait since SRD speed = 0!)
  const foreArms = SIDES.map((s) => {
    const a = joint(thorax, s < 0 ? "ArmR" : "ArmL", [s * 0.22, 0.24, 0.12]);
    rod(a, chitin, [0, 0, 0], [s * 0.1, -0.14, 0.18], 0.042, 0.03, 5);
    rod(a, gold, [s * 0.1, -0.14, 0.18], [s * 0.04, -0.16, 0.34], 0.03, 0.012, 5);
    return { s, a };
  });
  for (const [z, x] of [
    [0.14, 0.28],
    [-0.04, 0.34],
  ] as const) {
    for (const s of SIDES) {
      rod(body, darkChitin, [s * x * 0.65, -0.02, z], [s * x, -0.24, z + 0.06], 0.045, 0.024, 5);
    }
  }

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk"; // SRD speed = 0: strictly stationary breathing & psionic sway!
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    // Stationary in both Idle and Walk (zero step/locomotion); lunges forward cleanly on Attack!
    body.position.set(0, 0.34 * (1 - 0.52 * fall), strike * 0.28 - load * 0.08 - flinch * 0.08);
    body.rotation.set(strike * 0.16 - load * 0.12 - flinch * 0.18 + fall * 0.2, 0, fall * 0.08);
    body.scale.set(1 + 0.1 * fall, 1 - 0.66 * fall, 1 + 0.1 * fall);
    const pulse = idle ? sin(u) * 0.035 : walk ? sin(u * 2) * 0.05 : 0;
    abdomen.scale.set(1 + pulse, 1 + pulse * 0.6, 1 + pulse);
    thorax.rotation.set(strike * 0.35 - load * 0.22 + (walk ? sin(u) * 0.08 : 0) + fall * 0.5, idle || walk ? sin(u) * 0.1 : 0, 0);
    head.rotation.set(strike * 0.22 + (walk ? cos(u) * 0.1 : 0), 0, 0);
    for (const ar of foreArms) {
      ar.a.rotation.set(-load * 0.6 + strike * 0.35 + (walk ? sin(u) * 0.14 : 0) + fall * 0.4, -ar.s * strike * 0.3, ar.s * fall * 0.5);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 3. HECATONCHEIRES — Huge CR 57 Hundred-Handed, Fifty-Headed Primordial Titan Abomination (bespoke multi-arm & multi-head rig!)
function buildHecatoncheires(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0x7a6b60;
  const marble = 0x9e9286;
  const bronze = 0xb5863a;
  const steel = 0xcfd7e0;
  const cloak = 0x3b2226;
  const eye = lit(0xffc942);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.72, 0]);

  // Monumental primordial titan torso + bronze war-cuirass
  rock(body, skin, [0, 0.2, 0], [0.34, 0.36, 0.24], [0, 0, 0], true);
  rock(body, bronze, [0, 0.24, 0.04], [0.36, 0.24, 0.24], [0, 0, 0], true);
  rock(body, cloak, [0, -0.06, -0.04], [0.3, 0.22, 0.22], [0, 0, 0], true);

  // FIFTY-HEADED HALO CROWN — cluster of 7 sculpted roaring titan heads crowning neck & broad shoulders!
  const headCrown = joint(body, "HeadCrown", [0, 0.56, 0.04]);
  const headOffsets: Array<[number, number, number, number]> = [
    [0, 0.14, 0.04, 1.0],
    [-0.18, 0.08, 0.02, 0.85],
    [0.18, 0.08, 0.02, 0.85],
    [-0.28, -0.04, -0.02, 0.76],
    [0.28, -0.04, -0.02, 0.76],
    [-0.1, 0.04, -0.12, 0.78],
    [0.1, 0.04, -0.12, 0.78],
  ];
  for (const [hx, hy, hz, hs] of headOffsets) {
    rock(headCrown, marble, [hx, hy, hz], [0.085 * hs, 0.105 * hs, 0.09 * hs], [0, 0, 0], true);
    rock(headCrown, bronze, [hx, hy + 0.08 * hs, hz], [0.072 * hs, 0.04 * hs, 0.075 * hs], [0, 0, 0], true);
    for (const s of SIDES) {
      rock(headCrown, eye, [hx + s * 0.032 * hs, hy + 0.015 * hs, hz + 0.082 * hs], [0.016 * hs, 0.014 * hs, 0.014 * hs], [0, 0, 0], true);
    }
  }

  // HUNDRED-HANDED FAN — 16 articulated arms (8 per side across 4 radial tiers) wielding greatswords, spears & axes!
  const arms: Array<{ s: -1 | 1; tier: number; idx: number; g: T.Group }> = [];
  for (const s of SIDES) {
    for (let tier = 0; tier < 4; tier++) {
      for (let depth = 0; depth < 2; depth++) {
        const idx = tier * 2 + depth;
        const y = 0.44 - tier * 0.13;
        const z = 0.08 - depth * 0.14;
        const g = joint(body, `Arm_${s < 0 ? "R" : "L"}_${idx}`, [s * 0.34, y, z]);
        const spreadZ = (tier - 1.5) * 0.32;
        const dirY = 0.24 - tier * 0.16;
        rod(g, skin, [0, 0, 0], [s * 0.24, dirY * 0.5, 0.12], 0.048, 0.036, 5);
        rod(g, bronze, [s * 0.24, dirY * 0.5, 0.12], [s * 0.36, dirY, 0.28], 0.036, 0.028, 5);
        // Distinct epic weapon per arm: greatswords, glaive-spears, war-axes
        if (idx % 3 === 0) {
          rod(g, steel, [s * 0.36, dirY, 0.28], [s * 0.42, dirY + 0.06, 0.72], 0.026, 0.008, 4);
        } else if (idx % 3 === 1) {
          rod(g, bronze, [s * 0.36, dirY, 0.28], [s * 0.48, dirY + 0.12, 0.66], 0.018, 0.008, 4);
          rock(g, steel, [s * 0.48, dirY + 0.12, 0.62], [0.065, 0.055, 0.045], [0, 0, 0], true);
        } else {
          rod(g, steel, [s * 0.36, dirY, 0.28], [s * 0.32, dirY - 0.02, 0.68], 0.02, 0.006, 4);
        }
        g.rotation.z = s * spreadZ * 0.3;
        arms.push({ s, tier, idx, g });
      }
    }
  }

  // Massive pillar titan legs
  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.18, -0.14, 0]);
    rod(leg, skin, [0, 0, 0], [0, -0.34, 0.02], 0.115, 0.09, 6);
    rod(leg, bronze, [0, -0.34, 0.02], [0, -0.66, 0], 0.09, 0.08, 6);
    rock(leg, bronze, [0, -0.68, 0.06], [0.1, 0.055, 0.15], [0, 0, 0], true);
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

    body.position.set(0, 0.72 * (1 - 0.62 * fall) + (walk ? Math.abs(sin(u)) * 0.05 : 0), strike * 0.34 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.16 - load * 0.14 - flinch * 0.2 + fall * 0.24, 0, fall * 0.06);
    body.scale.set(1 + 0.1 * fall, 1 - 0.7 * fall, 1 + 0.1 * fall);
    for (const ar of arms) {
      const ph = u + ar.idx * 0.65 + (ar.s > 0 ? 0 : PI);
      const wave = idle ? sin(ph) * 0.16 : walk ? sin(ph) * 0.32 : 0;
      ar.g.rotation.set(
        -load * 0.42 + strike * 0.28 + wave + fall * 0.12,
        -ar.s * (strike * 0.45 - load * 0.35 - fall * 0.35),
        ar.s * ((ar.tier - 1.5) * 0.12 * (1 - fall)),
      );
    }
    for (const l of legs) {
      l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.48 : fall * 1.42, 0, 0);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 4. HORNED DEVIL (Cornugon) — Large CR 16 winged baatezu fiend with sweeping ram horns, spiked tail & long spiked chain
function buildHornedDevil(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const hide = 0x6e1816;
  const armor = 0x262024;
  const brass = 0xa87c32;
  const horn = 0x1a1414;
  const chainCol = 0x8e98a6;
  const eye = lit(0xffb020);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.7, 0]);

  rock(body, hide, [0, 0.16, 0], [0.24, 0.3, 0.18], [0, 0, 0], true);
  rock(body, armor, [0, 0.2, 0.04], [0.26, 0.22, 0.2], [0, 0, 0], true);
  rock(body, armor, [0, -0.08, 0], [0.2, 0.15, 0.16], [0, 0, 0], true);

  const head = joint(body, "Head", [0, 0.48, 0.04]);
  rock(head, hide, [0, 0.05, 0.02], [0.12, 0.13, 0.13], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.052, 0.06, 0.13], [0.024, 0.022, 0.02], [0, 0, 0], true);
    // Sweeping horned-devil horns
    rod(head, horn, [s * 0.08, 0.14, 0.0], [s * 0.24, 0.28, -0.06], 0.036, 0.02, 6);
    rod(head, horn, [s * 0.24, 0.28, -0.06], [s * 0.3, 0.32, 0.16], 0.02, 0.005, 5);
  }

  // Bat-like fiend wings
  const wings = SIDES.map((s) => {
    const w = joint(body, s < 0 ? "WingR" : "WingL", [s * 0.18, 0.3, -0.14]);
    rod(w, horn, [0, 0, 0], [s * 0.62, 0.3, -0.18], 0.034, 0.012, 5);
    rock(w, 0x3b1214, [s * 0.4, 0.14, -0.16], [0.34, 0.22, 0.04], [0, 0, s * 0.25], true);
    return { s, w };
  });

  // Barbed devil tail
  const tail = joint(body, "Tail", [0, -0.1, -0.14]);
  rod(tail, hide, [0, 0, 0], [0, -0.22, -0.46], 0.055, 0.022, 5);
  rock(tail, brass, [0, -0.24, -0.5], [0.06, 0.045, 0.08], [0, 0, 0], true);

  // Right arm holding long wicked spiked chain extending forward
  const armR = joint(body, "ArmR", [-0.27, 0.28, 0.04]);
  rod(armR, hide, [0, 0, 0], [-0.04, -0.28, 0.14], 0.068, 0.052, 6);
  rod(armR, chainCol, [-0.04, -0.28, 0.14], [0.06, -0.24, 0.88], 0.026, 0.018, 6);
  for (let i = 0; i < 4; i++) {
    const cz = 0.3 + i * 0.16;
    rock(armR, brass, [i * 0.02 - 0.02, -0.26, cz], [0.052, 0.052, 0.03], [0, 0, PI * 0.25], false);
  }

  const armL = joint(body, "ArmL", [0.27, 0.28, 0.04]);
  rod(armL, hide, [0, 0, 0], [0.04, -0.28, 0.14], 0.068, 0.052, 6);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.13, -0.16, 0]);
    rod(leg, hide, [0, 0, 0], [0, -0.28, 0.06], 0.082, 0.062, 6);
    rod(leg, armor, [0, -0.28, 0.06], [0, -0.54, 0], 0.062, 0.052, 6);
    rock(leg, horn, [0, -0.56, 0.05], [0.072, 0.048, 0.11], [0, 0, 0], true);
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

    body.position.set(0, 0.7 * (1 - 0.62 * fall), strike * 0.36 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.2 - load * 0.16 - flinch * 0.22 + fall * 0.24, 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    armR.rotation.set(-load * 0.85 + strike * 0.15 + fall * 0.12, 0, -fall * 0.45);
    armL.rotation.set(-load * 0.4 + strike * 0.3 - fall * 1.35, 0, fall * 0.45);
    tail.rotation.set(-fall * 0.3, idle || walk ? sin(u) * 0.3 : 0, 0);
    for (const wg of wings) {
      const fl = idle ? sin(u) * 0.22 : walk ? sin(u * 2) * 0.45 : attack ? (strike - load) * 0.45 : 0;
      wg.w.rotation.set(0, -fall * wg.s * 0.65, wg.s * (fl * (1 - fall)));
    }
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.45 : fall * 1.4, 0, 0);
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.16 + sin(u * 2) * 0.05 : attack ? strike * 0.08 : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 5. HOUND ARCHON HERO (11th-level Paladin) — Medium CR 16 noble canine celestial knight in silver-gold plate & radiant greatsword
function buildHoundArchonPaladin(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const fur = 0x5c4a3c;
  const plateCol = 0xc8d2de;
  const gold = 0xe6b83e;
  const cape = 0x1b468c;
  const sword = lit(0xfff0a8);
  const eye = lit(0x6ef0ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.56, 0]);

  rock(body, plateCol, [0, 0.14, 0], [0.2, 0.26, 0.15], [0, 0, 0], true);
  rock(body, gold, [0, 0.22, 0.12], [0.14, 0.14, 0.05], [0, 0, 0], true);
  rock(body, cape, [0, -0.04, -0.14], [0.19, 0.34, 0.06], [0.18, 0, 0], true);
  rock(body, cape, [0, -0.08, 0.04], [0.17, 0.16, 0.14], [0, 0, 0], true);

  // Noble celestial hound head with upright ears, snout & radiant halo!
  const head = joint(body, "Head", [0, 0.42, 0.04]);
  rock(head, fur, [0, 0.04, 0], [0.105, 0.105, 0.11], [0, 0, 0], true);
  rod(head, fur, [0, 0.02, 0.06], [0, 0.0, 0.21], 0.068, 0.042, 6);
  rock(head, 0x1e1918, [0, 0.015, 0.22], [0.028, 0.022, 0.022], [0, 0, 0], true);
  // Radiant golden celestial halo
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * PI * 2;
    const a1 = ((i + 1) / 8) * PI * 2;
    rod(head, sword, [cos(a0) * 0.11, 0.22, sin(a0) * 0.11], [cos(a1) * 0.11, 0.22, sin(a1) * 0.11], 0.012, 0.012, 4);
  }
  for (const s of SIDES) {
    rod(head, fur, [s * 0.065, 0.11, -0.02], [s * 0.09, 0.22, -0.04], 0.032, 0.008, 4);
    rock(head, eye, [s * 0.048, 0.06, 0.1], [0.022, 0.02, 0.02], [0, 0, 0], true);
  }

  // Greatsword paladin arm + shield arm
  const armR = joint(body, "ArmR", [-0.24, 0.24, 0.02]);
  rock(armR, gold, [0, 0.03, 0], [0.085, 0.08, 0.085], [0, 0, 0], true);
  rod(armR, plateCol, [0, 0, 0], [-0.03, -0.24, 0.12], 0.052, 0.042, 6);
  rod(armR, gold, [-0.1, -0.24, 0.18], [0.04, -0.24, 0.18], 0.016, 0.016, 4);
  rod(armR, sword, [-0.03, -0.24, 0.16], [-0.02, -0.18, 0.78], 0.032, 0.008, 4);

  const armL = joint(body, "ArmL", [0.24, 0.24, 0.02]);
  rock(armL, gold, [0, 0.03, 0], [0.085, 0.08, 0.085], [0, 0, 0], true);
  rod(armL, plateCol, [0, 0, 0], [0.03, -0.24, 0.1], 0.052, 0.042, 6);
  rock(armL, cape, [0.08, -0.22, 0.18], [0.04, 0.16, 0.14], [0, 0.4, 0], true);
  rock(armL, gold, [0.09, -0.22, 0.19], [0.035, 0.11, 0.09], [0, 0.4, 0], true);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.11, -0.14, 0]);
    rod(leg, plateCol, [0, 0, 0], [0, -0.42, 0], 0.066, 0.052, 6);
    rock(leg, gold, [0, -0.43, 0.04], [0.06, 0.04, 0.095], [0, 0, 0], true);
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

    body.position.set(0, 0.56 * (1 - 0.62 * fall) + (idle ? sin(u) * 0.025 : walk ? Math.abs(sin(u)) * 0.04 : 0), strike * 0.34 - load * 0.1 - flinch * 0.09);
    body.rotation.set(strike * 0.2 - load * 0.16 - flinch * 0.22 + fall * 0.24, idle ? sin(u) * 0.06 : 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    armR.rotation.set(-load * 1.05 + strike * 0.12 + (idle ? sin(u) * 0.06 : 0) + fall * 0.1, 0, -fall * 0.45);
    armL.rotation.set(walk ? sin(u) * 0.35 : idle ? -sin(u) * 0.05 : -fall * 1.35, 0, fall * 0.45);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.48 : fall * 1.4, 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 6. INFERNAL — Large CR 26 obsidian-and-molten-ember epic fiend abomination with flaming iron crown & volcanic wings
function buildInfernal(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const obsidian = 0x1c181e;
  const char = 0x362426;
  const ember = lit(0xff5218);
  const magma = lit(0xffb830);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.72, 0]);

  rock(body, obsidian, [0, 0.18, 0], [0.28, 0.32, 0.22], [0, 0, 0], true);
  // Glowing magma veins cracking across obsidian chest
  rock(body, ember, [0, 0.2, 0.18], [0.16, 0.18, 0.06], [0, 0, 0], false);
  rock(body, magma, [0, 0.22, 0.21], [0.08, 0.1, 0.04], [0, 0, 0], false);
  rock(body, char, [0, -0.08, 0], [0.22, 0.16, 0.18], [0, 0, 0], true);

  const head = joint(body, "Head", [0, 0.5, 0.04]);
  rock(head, obsidian, [0, 0.06, 0.02], [0.13, 0.14, 0.14], [0, 0, 0], true);
  // Jagged flaming iron crown
  for (let i = -2; i <= 2; i++) {
    rod(head, i % 2 === 0 ? ember : magma, [i * 0.055, 0.16, 0.02], [i * 0.085, 0.34, 0.0], 0.022, 0.005, 4);
  }
  for (const s of SIDES) rock(head, magma, [s * 0.055, 0.07, 0.14], [0.028, 0.024, 0.02], [0, 0, 0], true);

  // Jagged volcanic brimstone wings
  const wings = SIDES.map((s) => {
    const w = joint(body, s < 0 ? "WingR" : "WingL", [s * 0.2, 0.32, -0.14]);
    rod(w, obsidian, [0, 0, 0], [s * 0.72, 0.36, -0.18], 0.04, 0.012, 5);
    rock(w, char, [s * 0.42, 0.16, -0.18], [0.36, 0.24, 0.045], [0, 0, s * 0.26], false);
    rock(w, ember, [s * 0.66, 0.22, -0.18], [0.18, 0.14, 0.04], [0, 0, s * 0.26], false);
    return { s, w };
  });

  // Twin blazing obsidian claw-gauntlets
  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.32, 0.3, 0.04]);
    rock(a, ember, [0, 0.06, 0], [0.1, 0.09, 0.1], [0, 0, 0], false);
    rod(a, obsidian, [0, 0, 0], [s * 0.06, -0.3, 0.18], 0.08, 0.062, 6);
    for (const ci of [-1, 0, 1]) {
      rod(a, magma, [s * 0.06 + ci * 0.035, -0.3, 0.2], [s * 0.06 + ci * 0.045, -0.34, 0.5], 0.02, 0.004, 4);
    }
    return { s, a };
  });

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.14, -0.16, 0]);
    rod(leg, obsidian, [0, 0, 0], [0, -0.54, 0], 0.085, 0.066, 6);
    rock(leg, ember, [0, -0.56, 0.05], [0.082, 0.048, 0.12], [0, 0, 0], false);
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

    body.position.set(0, 0.72 * (1 - 0.62 * fall), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.22 - load * 0.18 - flinch * 0.24 + fall * 0.24, 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    for (const ar of arms) ar.a.rotation.set(-load * 1.0 + strike * 0.2 + fall * 0.12, 0, ar.s * fall * 0.5);
    for (const wg of wings) {
      const fl = idle ? sin(u) * 0.22 : walk ? sin(u * 2) * 0.45 : attack ? (strike - load) * 0.45 : 0;
      wg.w.rotation.set(0, -fall * wg.s * 0.65, wg.s * (fl * (1 - fall)));
    }
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.45 : fall * 1.4, 0, 0);
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.16 + sin(u * 2) * 0.05 : attack ? strike * 0.08 : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 7. MARILITH — Large CR 17 six-armed demoness with sinuous emerald-jade giant serpent lower body (NO legs!) & 6 longswords
function buildMarilith(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0x9c4648;
  const scales = 0x1e5c45;
  const belly = 0x82b07a;
  const gold = 0xdba93b;
  const blade = 0xdbe6f2;
  const hair = 0x1c141c;
  const eye = lit(0xff5a22);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.42, 0]);

  // Coiled emerald-jade serpent lower body resting solidly on ground (3 sinuous segments, ZERO legs!)
  rock(body, scales, [0, -0.2, 0.02], [0.24, 0.16, 0.28], [0, 0, 0], true);
  rock(body, belly, [0, -0.22, 0.16], [0.16, 0.12, 0.14], [0, 0, 0], true);
  const coil1 = joint(body, "Coil1", [0, -0.24, -0.2]);
  rod(coil1, scales, [0, 0, 0], [0.24, -0.04, -0.3], 0.15, 0.11, 7);
  const coil2 = joint(coil1, "Coil2", [0.24, -0.04, -0.3]);
  rod(coil2, scales, [0, 0, 0], [-0.18, -0.02, -0.36], 0.11, 0.04, 6);

  // Upright warrior demoness torso in crimson-gold war-harness
  const torso = joint(body, "Torso", [0, -0.04, 0.08]);
  rock(torso, skin, [0, 0.24, 0], [0.18, 0.28, 0.14], [0, 0, 0], true);
  rock(torso, gold, [0, 0.26, 0.03], [0.19, 0.12, 0.15], [0, 0, 0], true);
  rock(torso, gold, [0, 0.04, 0.02], [0.2, 0.08, 0.16], [0, 0, 0], true);

  const head = joint(torso, "Head", [0, 0.56, 0.02]);
  rock(head, skin, [0, 0.05, 0], [0.095, 0.11, 0.1], [0, 0, 0], true);
  rock(head, hair, [0, 0.08, -0.06], [0.11, 0.14, 0.1], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.042, 0.06, 0.095], [0.02, 0.018, 0.018], [0, 0, 0], true);
    rod(head, gold, [s * 0.055, 0.14, 0.02], [s * 0.11, 0.24, -0.02], 0.022, 0.005, 5);
  }

  // SIX articulated arms (3 pairs) each brandishing a long wicked curved sword!
  const arms = [0, 1, 2].flatMap((row) =>
    SIDES.map((s) => {
      const g = joint(torso, `Arm_${row}_${s < 0 ? "R" : "L"}`, [s * 0.2, 0.42 - row * 0.14, 0.02]);
      rod(g, skin, [0, 0, 0], [s * 0.18, -0.06 + (1 - row) * 0.06, 0.14], 0.04, 0.03, 5);
      rod(g, gold, [s * 0.18, -0.06 + (1 - row) * 0.06, 0.14], [s * 0.26, -0.04 + (1 - row) * 0.08, 0.24], 0.032, 0.024, 5);
      rod(g, blade, [s * 0.26, -0.04 + (1 - row) * 0.08, 0.24], [s * 0.3, 0.02 + (1 - row) * 0.1, 0.72], 0.024, 0.006, 4);
      return { s, row, g };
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

    body.position.set(0, 0.42 * (1 - 0.52 * fall), strike * 0.34 - load * 0.1 - flinch * 0.09);
    body.rotation.set(strike * 0.18 - load * 0.14 - flinch * 0.2 + fall * 0.2, walk ? sin(u) * 0.14 : 0, fall * 0.08);
    body.scale.set(1 + 0.1 * fall, 1 - 0.68 * fall, 1 + 0.1 * fall);
    coil1.rotation.set(0, walk ? sin(u) * 0.42 : idle ? sin(u) * 0.12 : 0, 0);
    coil2.rotation.set(0, walk ? cos(u) * 0.52 : idle ? cos(u) * 0.16 : 0, 0);
    torso.rotation.set(strike * 0.2 - load * 0.16 + fall * 0.45, walk ? -sin(u) * 0.12 : 0, 0);
    for (const ar of arms) {
      const ph = u + ar.row * 0.8 + (ar.s > 0 ? 0 : PI);
      ar.g.rotation.set(
        -load * 0.55 + strike * 0.22 + (idle || walk ? sin(ph) * 0.18 : 0) + fall * 0.15,
        -ar.s * (strike * 0.42 - load * 0.35),
        ar.s * fall * 0.35,
      );
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 8. NALFESHNEE — Huge CR 14 corpulent boar-headed ape-demon with massive tusks, rending claws & small fluttering feathered wings
function buildNalfeshnee(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const hide = 0x6b2824;
  const belly = 0x9c563a;
  const bristles = 0x2b1818;
  const tusk = 0xefe3c8;
  const wingCol = 0x8f6b4a;
  const eye = lit(0xffe033);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.68, 0]);

  // Huge obese barrel torso & hunched ape shoulders
  rock(body, hide, [0, 0.14, 0.02], [0.4, 0.42, 0.36], [0, 0, 0], true);
  rock(body, belly, [0, 0.02, 0.18], [0.34, 0.3, 0.28], [0, 0, 0], true);
  rock(body, bristles, [0, 0.42, -0.06], [0.28, 0.16, 0.26], [0, 0, 0], true);

  // Tusked boar-demon head
  const head = joint(body, "Head", [0, 0.5, 0.22]);
  rock(head, hide, [0, 0.04, 0.04], [0.18, 0.17, 0.19], [0, 0, 0], true);
  rod(head, belly, [0, -0.02, 0.14], [0, -0.04, 0.32], 0.1, 0.078, 6);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.095, 0.08, 0.16], [0.03, 0.028, 0.024], [0, 0, 0], true);
    // Curved giant boar tusks
    rod(head, tusk, [s * 0.085, -0.06, 0.24], [s * 0.18, 0.12, 0.36], 0.032, 0.006, 5);
    rod(head, bristles, [s * 0.12, 0.14, 0.02], [s * 0.18, 0.24, -0.02], 0.035, 0.01, 4);
  }

  // Disproportionately small feathered wings behind massive shoulders (iconic SRD detail!)
  const wings = SIDES.map((s) => {
    const w = joint(body, s < 0 ? "WingR" : "WingL", [s * 0.26, 0.34, -0.26]);
    rod(w, bristles, [0, 0, 0], [s * 0.34, 0.22, -0.14], 0.03, 0.014, 5);
    rock(w, wingCol, [s * 0.24, 0.12, -0.14], [0.22, 0.15, 0.04], [0, 0, s * 0.28], true);
    return { s, w };
  });

  // Heavy muscular ape-demon arms with savage claws
  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.42, 0.28, 0.08]);
    rod(a, hide, [0, 0, 0], [s * 0.06, -0.34, 0.16], 0.12, 0.095, 6);
    rod(a, belly, [s * 0.06, -0.34, 0.16], [s * 0.02, -0.58, 0.28], 0.095, 0.075, 6);
    for (const ci of [-1, 0, 1]) {
      rod(a, tusk, [s * 0.02 + ci * 0.04, -0.58, 0.3], [s * 0.02 + ci * 0.045, -0.62, 0.48], 0.02, 0.004, 4);
    }
    return { s, a };
  });

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.22, -0.2, -0.02]);
    rod(leg, hide, [0, 0, 0], [0, -0.44, 0.04], 0.125, 0.095, 6);
    rock(leg, bristles, [0, -0.46, 0.08], [0.11, 0.055, 0.15], [0, 0, 0], true);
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

    body.position.set(0, 0.68 * (1 - 0.62 * fall) + (walk ? Math.abs(sin(u)) * 0.04 : 0), strike * 0.36 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.2 - load * 0.2 - flinch * 0.24 + fall * 0.24, 0, fall * 0.08);
    body.scale.set(1 + 0.1 * fall, 1 - 0.68 * fall, 1 + 0.1 * fall);
    for (const ar of arms) ar.a.rotation.set(-load * 1.15 + strike * 0.22 - fall * 1.48, 0, ar.s * fall * 0.7);
    for (const wg of wings) {
      const fl = idle ? sin(u * 2) * 0.32 : walk ? sin(u * 4) * 0.6 : attack ? (strike - load) * 0.6 : 0;
      wg.w.rotation.set(0, -fall * wg.s * 0.65, wg.s * (fl * (1 - fall)));
    }
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.42 : fall * 1.38, 0, 0);
    const lift = idle ? (1 - cos(u)) * 0.04 : walk ? 0.12 + sin(u * 2) * 0.04 : attack ? strike * 0.06 : death ? 0.1 * fall : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 9. PHAETHON — Gargantuan CR 34 non-humanoid living magma & white-hot solar fire abomination with obsidian crust & lashing pseudopods
function buildPhaethon(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const crust = 0x261d1c;
  const basalt = 0x45241e;
  const magma = lit(0xff5a14);
  const solar = lit(0xffcf38);
  const whiteHot = lit(0xfff5c2);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.56, 0]);

  // Monumental non-humanoid volcanic magma vortex mound!
  rock(body, crust, [0, -0.26, 0], [0.56, 0.22, 0.54], [0, 0, 0], false);
  rock(body, magma, [0, 0.08, 0], [0.44, 0.42, 0.42], [0, 0, 0], true);
  rock(body, solar, [0, 0.28, 0.04], [0.3, 0.32, 0.3], [0, 0, 0], true);
  rock(body, whiteHot, [0, 0.48, 0.06], [0.18, 0.22, 0.18], [0, 0, 0], true);

  // Orbiting jagged obsidian crust plates & rising flame spires
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    rock(body, i % 2 === 0 ? crust : basalt, [cos(a) * 0.42, 0.04 + (i % 2) * 0.16, sin(a) * 0.42], [0.14, 0.2, 0.11], [0.15, a, 0.2], false);
    rod(body, i % 2 === 0 ? solar : magma, [cos(a) * 0.22, 0.32, sin(a) * 0.22], [cos(a) * 0.34, 0.72, sin(a) * 0.34], 0.085, 0.014, 5);
  }

  // 4 huge lashing molten magma pseudopods (front pair slams forward on Attack!)
  const pods = [
    { s: -1 as const, z: 0.26, y: 0.16 },
    { s: 1 as const, z: 0.26, y: 0.16 },
    { s: -1 as const, z: -0.06, y: 0.28 },
    { s: 1 as const, z: -0.06, y: 0.28 },
  ].map((d, i) => {
    const p = joint(body, `Pod${i}`, [d.s * 0.38, d.y, d.z]);
    rod(p, magma, [0, 0, 0], [d.s * 0.22, 0.1, 0.32], 0.11, 0.075, 6);
    rod(p, solar, [d.s * 0.22, 0.1, 0.32], [d.s * 0.12, -0.04, 0.66], 0.078, 0.032, 5);
    rock(p, crust, [d.s * 0.12, -0.04, 0.68], [0.11, 0.09, 0.12], [0, 0, 0], false);
    return { ...d, i, p };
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

    const swell = idle ? 1 + sin(u) * 0.04 : walk ? 1 + sin(u * 2) * 0.06 : 1;
    body.position.set(0, 0.56 * (1 - 0.56 * fall), strike * 0.4 - load * 0.14 - flinch * 0.12);
    body.rotation.set(strike * 0.18 - load * 0.16 - flinch * 0.2 + fall * 0.16, walk ? sin(u) * 0.2 : 0, fall * 0.08);
    body.scale.set(swell * (1 + 0.18 * fall), (1 - 0.68 * fall) * (1 + (idle ? sin(u) * 0.04 : 0)), swell * (1 + 0.18 * fall));
    for (const pd of pods) {
      const ph = u + pd.i * 1.1;
      pd.p.rotation.set(
        -load * 0.65 + strike * 0.28 + (idle || walk ? sin(ph) * 0.24 : 0) + fall * 0.2,
        -pd.s * (strike * 0.32 - load * 0.25),
        pd.s * fall * 0.45,
      );
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 10. PHANE — Large CR 25 incorporeal temporal stasis shadow encircled by translucent cyan chrono-rings & time-draining tendrils
function buildPhane(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const voidBlack = 0x0f121e;
  const indigo = 0x1e2b4d;
  const chrono = lit(0x52f2ff);
  const pulse = lit(0xb8e8ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.62, 0]);

  // Legless elongated temporal shadow shroud tapering into mist below
  rock(body, voidBlack, [0, 0.22, 0], [0.22, 0.3, 0.18], [0, 0, 0], true);
  rod(body, indigo, [0, -0.02, 0], [0, -0.46, -0.08], 0.19, 0.035, 7);

  // Faceless hooded chrono-head with luminous vertical temporal rift eye
  const head = joint(body, "Head", [0, 0.56, 0.04]);
  rock(head, voidBlack, [0, 0.06, 0], [0.13, 0.16, 0.14], [0, 0, 0], true);
  rock(head, chrono, [0, 0.06, 0.13], [0.024, 0.095, 0.024], [0, 0, 0], false);
  rock(head, pulse, [0, 0.06, 0.145], [0.012, 0.06, 0.014], [0, 0, 0], false);

  // Translucent crystalline temporal stasis rings orbiting the Phane!
  const ringMat = new T.MeshStandardMaterial({
    color: 0x58ecff,
    emissive: 0x1d88a8,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.62,
    roughness: 0.18,
    metalness: 0.3,
    side: T.DoubleSide,
  });
  const ringGroup = joint(body, "ChronoRings", [0, 0.16, 0]);
  const r1 = new T.Mesh(new T.TorusGeometry(0.42, 0.024, 6, 20), ringMat);
  r1.rotation.set(PI * 0.36, 0.25, 0);
  ringGroup.add(r1);
  const r2 = new T.Mesh(new T.TorusGeometry(0.34, 0.02, 6, 18), ringMat);
  r2.rotation.set(-PI * 0.34, -0.35, 0.2);
  ringGroup.add(r2);

  // Long incorporeal grasping temporal-touch arms
  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.24, 0.32, 0.04]);
    rod(a, indigo, [0, 0, 0], [s * 0.14, -0.16, 0.24], 0.055, 0.036, 6);
    rod(a, voidBlack, [s * 0.14, -0.16, 0.24], [s * 0.08, -0.2, 0.5], 0.036, 0.018, 5);
    for (const ci of [-1, 0, 1]) {
      rod(a, chrono, [s * 0.08 + ci * 0.03, -0.2, 0.5], [s * 0.08 + ci * 0.04, -0.22, 0.68], 0.014, 0.004, 4);
    }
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

    body.position.set(0, 0.62 * (1 - 0.58 * fall), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.22 - load * 0.18 - flinch * 0.24 + fall * 0.22, 0, fall * 0.08);
    body.scale.set(1 + 0.1 * fall, 1 - 0.68 * fall, 1 + 0.1 * fall);
    ringGroup.rotation.set(fall * 0.9, u + strike * 1.4, sin(u) * 0.2);
    for (const ar of arms) ar.a.rotation.set(-load * 0.7 + strike * 0.22 + fall * 0.12, -ar.s * strike * 0.25, ar.s * fall * 0.5);
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.18 + sin(u) * 0.05 : attack ? strike * 0.08 : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  "dream-larva": buildDreamLarva,
  "formian-queen": buildFormianQueen,
  hecatoncheires: buildHecatoncheires,
  "horned-devil": buildHornedDevil,
  "hound-archon-hero-11th-level-paladin": buildHoundArchonPaladin,
  infernal: buildInfernal,
  marilith: buildMarilith,
  nalfeshnee: buildNalfeshnee,
  phaethon: buildPhaethon,
  phane: buildPhane,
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

  for (const token of BESTIARIO_LOTE40_TOKENS) {
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = builder(token.impactCueMs ?? 490);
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
