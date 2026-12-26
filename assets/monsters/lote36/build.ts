import { anatomy } from "../wildshape/anatomy";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE36_TOKENS } from "../../../lib/minis/bestiario-lote36";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote36/manifest.json");
const SIDES = [-1, 1] as const;
const { sin, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) {
    for (const c of root.children) c.position.y -= box.min.y;
  }
}

function bakeClips(root: T.Group, pose: (name: string, t: number) => void, impactCueMs: number) {
  return bakeUndeadClips(root, pose, {
    Idle: 2.0,
    Walk: 0.9,
    Attack: Number(Math.max(0.8, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.54,
    Death: 1.02,
  });
}

// 1. WEASEL — Slender agile cinnamon-russet & cream Tiny mustelid with black-tipped tail (no dire spines!)
function buildWeasel(impactCueMs: number) {
  const { rock, rod, finish } = anatomy("weasel");
  const fur = 0x9b5426;
  const cream = 0xf2e6cf;
  const tip = 0x201816;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.14, 0]);

  rock(body, fur, [0, 0.01, 0], [0.082, 0.078, 0.28], [0, 0, 0], true);
  rock(body, cream, [0, -0.032, 0.01], [0.068, 0.048, 0.24], [0, 0, 0], true);

  const tail = joint(body, "Tail", [0, 0.01, -0.26]);
  rod(tail, fur, [0, 0, 0], [0, 0.03, -0.2], 0.026, 0.02, 5);
  rod(tail, tip, [0, 0.03, -0.2], [0, 0.04, -0.32], 0.02, 0.01, 5);

  const neck = joint(body, "Neck", [0, 0.03, 0.24]);
  rod(neck, fur, [0, 0, -0.02], [0, 0.07, 0.12], 0.052, 0.045, 6);
  rod(neck, cream, [0, -0.02, 0], [0, 0.04, 0.11], 0.038, 0.032, 6);

  const head = joint(neck, "Head", [0, 0.08, 0.13]);
  rock(head, fur, [0, 0.01, 0.02], [0.058, 0.05, 0.075], [0, 0, 0], true);
  rod(head, fur, [0, 0, 0.05], [0, -0.01, 0.14], 0.038, 0.018, 6);
  rock(head, tip, [0, -0.01, 0.148], [0.014, 0.012, 0.012], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, fur, [s * 0.042, 0.052, -0.01], [0.02, 0.024, 0.012], [0, 0, 0], true);
    rock(head, tip, [s * 0.036, 0.02, 0.07], [0.012, 0.012, 0.01], [0, 0, 0], true);
  }

  const legs = [
    { s: -1, z: 0.18, ph: 0 },
    { s: 1, z: 0.18, ph: PI },
    { s: -1, z: -0.18, ph: PI },
    { s: 1, z: -0.18, ph: 0 },
  ].map((d, i) => {
    const leg = joint(body, `Leg${i}`, [d.s * 0.06, -0.02, d.z]);
    rod(leg, fur, [0, 0, 0], [0, -0.1, 0.01], 0.022, 0.016, 5);
    rock(leg, cream, [0, -0.11, 0.03], [0.02, 0.012, 0.035], [0, 0, 0], true);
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

    body.position.set(0, 0.14 * (1 - 0.55 * fall) + (walk ? Math.abs(sin(u)) * 0.03 : 0), strike * 0.26 - load * 0.08 - flinch * 0.06);
    body.rotation.set(strike * 0.14 - load * 0.18 - flinch * 0.2 + fall * 0.12, walk ? sin(u) * 0.12 : 0, fall * 0.2);
    body.scale.set(1 + 0.1 * fall, 1 - 0.62 * fall, 1 + 0.1 * fall);
    neck.rotation.set(strike * 0.25 - load * 0.18 + (idle ? sin(u) * 0.1 : 0), idle ? sin(u * 0.5) * 0.18 : 0, 0);
    tail.rotation.set(0, idle || walk ? sin(u) * 0.28 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + l.ph) * 0.55 : 0, 0, fall * l.s * 1.15);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2. GIANT FIRE BEETLE — Mahogany-bronze armored scarab with 6 jointed legs, curved mandibles & 3 luminous fire glands
function buildFireBeetle(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const shell = 0x5c2416;
  const trim = 0x8f4e22;
  const dark = 0x261510;
  const glow = lit(0xff7e1a);
  const glowCore = lit(0xffe16b);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.18, 0]);

  // Glossy domed elytra wing-shell + pronotum thorax
  rock(body, shell, [0, 0.06, -0.07], [0.22, 0.15, 0.28], [-0.08, 0, 0], true);
  rod(body, dark, [0, 0.2, 0.12], [0, 0.16, -0.32], 0.014, 0.012, 4); // elytra seam
  rock(body, trim, [0, 0.04, 0.18], [0.16, 0.11, 0.12], [0.06, 0, 0], true);
  // Luminous rear abdominal fire gland!
  rock(body, glow, [0, 0.02, -0.34], [0.095, 0.075, 0.075], [0, 0, 0], true);
  rock(body, glowCore, [0, 0.02, -0.38], [0.055, 0.045, 0.045], [0, 0, 0], true);

  const head = joint(body, "Head", [0, 0.02, 0.28]);
  rock(head, dark, [0, 0.01, 0.04], [0.11, 0.075, 0.095], [0, 0, 0], true);
  const mandibles: { s: -1 | 1; m: T.Group }[] = [];
  for (const s of SIDES) {
    // Iconic paired luminous fire glands right above the eyes!
    rock(head, glow, [s * 0.078, 0.065, 0.06], [0.046, 0.042, 0.048], [0, 0, 0], true);
    rock(head, glowCore, [s * 0.086, 0.072, 0.085], [0.024, 0.024, 0.024], [0, 0, 0], true);
    rod(head, trim, [s * 0.06, 0.03, 0.1], [s * 0.15, 0.08, 0.22], 0.012, 0.004, 4); // antennae
    const m = joint(head, s < 0 ? "MandR" : "MandL", [s * 0.055, -0.02, 0.1]);
    rod(m, dark, [0, 0, 0], [s * 0.065, -0.01, 0.11], 0.024, 0.016, 5);
    rod(m, trim, [s * 0.065, -0.01, 0.11], [s * 0.01, -0.015, 0.2], 0.016, 0.004, 5);
    mandibles.push({ s, m });
  }

  // 6 articulated insect legs
  const legs = [-0.14, 0.02, 0.18].flatMap((z, ri) =>
    SIDES.map((s) => {
      const leg = joint(body, `Leg${ri}_${s < 0 ? "R" : "L"}`, [s * 0.17, -0.02, z]);
      rod(leg, dark, [0, 0, 0], [s * 0.12, 0.04, 0.02], 0.024, 0.018, 5);
      rod(leg, trim, [s * 0.12, 0.04, 0.02], [s * 0.18, -0.16, 0.03], 0.018, 0.01, 5);
      return { s, ri, leg };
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

    body.position.set(0, 0.18 * (1 - 0.55 * fall), strike * 0.26 - load * 0.08 - flinch * 0.08);
    body.rotation.set(strike * 0.12 - load * 0.16 - flinch * 0.2, 0, fall * 3.05);
    body.scale.set(1 + 0.08 * fall, 1 - 0.6 * fall, 1 + 0.08 * fall);
    head.rotation.set(strike * 0.16, idle ? sin(u) * 0.1 : 0, 0);
    for (const mb of mandibles) mb.m.rotation.set(0, mb.s * (load * 0.42 - strike * 0.52), 0);
    for (const l of legs) {
      const ph = (l.ri + (l.s > 0 ? 1 : 0)) % 2 === 0 ? 0 : PI;
      l.leg.rotation.set(0, walk ? sin(u + ph) * 0.38 : 0, fall * l.s * 0.65);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 3, 4, 5. MONSTROUS CENTIPEDES (Medium crimson-amber, Small olive-rust, Tiny obsidian-amber)
function buildCentipede(variant: "medium" | "small" | "tiny", impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const segCount = variant === "medium" ? 5 : variant === "small" ? 4 : 3;
  const shell = variant === "medium" ? 0x8f281c : variant === "small" ? 0x5c6628 : 0x262229;
  const plate = variant === "medium" ? 0xd9842b : variant === "small" ? 0xa65424 : 0xe39e29;
  const legCol = variant === "medium" ? 0xe0a838 : variant === "small" ? 0xc99640 : 0xd67c22;
  const eye = lit(variant === "tiny" ? 0xffee42 : 0xff5a24);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.13, 0.16]);

  // Head + whip antennae + curved venomous forcipules
  const head = joint(body, "Head", [0, 0.04, 0.1]);
  rock(head, shell, [0, 0, 0.03], [0.11, 0.075, 0.1], [0, 0, 0], true);
  const fangs: { s: -1 | 1; f: T.Group }[] = [];
  for (const s of SIDES) {
    rock(head, eye, [s * 0.068, 0.032, 0.08], [0.02, 0.02, 0.018], [0, 0, 0], true);
    rod(head, plate, [s * 0.05, 0.04, 0.1], [s * 0.18, 0.14, 0.28], 0.014, 0.004, 4);
    const f = joint(head, s < 0 ? "FangR" : "FangL", [s * 0.06, -0.02, 0.09]);
    rod(f, plate, [0, 0, 0], [s * 0.07, -0.02, 0.11], 0.022, 0.014, 5);
    rod(f, 0x1e1414, [s * 0.07, -0.02, 0.11], [s * 0.01, -0.025, 0.19], 0.014, 0.003, 5);
    fangs.push({ s, f });
  }

  // Articulated chain of body segments, each with a pair of skittering legs
  const segs: { g: T.Group; legs: { s: -1 | 1; l: T.Group }[] }[] = [];
  let parent: T.Group = body;
  for (let i = 0; i < segCount; i++) {
    const g = joint(parent, `Seg${i}`, [0, 0, i === 0 ? 0 : -0.17]);
    const w = 0.12 - i * 0.008;
    rock(g, i % 2 === 0 ? shell : plate, [0, 0.02, -0.07], [w, 0.075, 0.105], [0, 0, 0], true);
    rock(g, plate, [0, 0.075, -0.07], [w * 0.85, 0.028, 0.075], [0, 0, 0], true);
    const segLegs = SIDES.map((s) => {
      const l = joint(g, `SLeg${i}_${s < 0 ? "R" : "L"}`, [s * w, -0.01, -0.07]);
      rod(l, legCol, [0, 0, 0], [s * 0.1, 0.03, 0], 0.018, 0.013, 4);
      rod(l, shell, [s * 0.1, 0.03, 0], [s * 0.14, -0.11, 0.01], 0.013, 0.006, 4);
      return { s, l };
    });
    segs.push({ g, legs: segLegs });
    parent = g;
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

    body.position.set(0, 0.13 * (1 - 0.52 * fall), 0.16 + strike * 0.28 - load * 0.08 - flinch * 0.07);
    body.rotation.set(-load * 0.36 + strike * 0.2 - flinch * 0.22, 0, fall * 3.05);
    body.scale.set(1 + 0.1 * fall, 1 - 0.62 * fall, 1 + 0.1 * fall);
    head.rotation.set(strike * 0.22 - load * 0.2, idle ? sin(u) * 0.16 : 0, 0);
    for (const fg of fangs) fg.f.rotation.set(0, fg.s * (load * 0.45 - strike * 0.55), 0);
    segs.forEach((seg, idx) => {
      const wave = (walk ? 0.34 : idle ? 0.12 : 0) * sin(u - idx * 0.9);
      seg.g.rotation.set(idx === 0 ? load * 0.22 : 0, wave, 0);
      for (const sl of seg.legs) sl.l.rotation.set(0, walk ? sin(u * 2 + idx + (sl.s > 0 ? PI : 0)) * 0.45 : 0, 0);
    });
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 6 & 7. MONSTROUS SCORPIONS (Small desert-bronze vs Tiny obsidian-amber)
function buildScorpion(tiny: boolean, impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const shell = tiny ? 0x262028 : 0x8f5b28;
  const trim = tiny ? 0xc77d1e : 0x4d2e14;
  const venom = lit(tiny ? 0xffc926 : 0x7cff38);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.16, 0]);

  rock(body, shell, [0, 0.02, 0.02], [0.16, 0.09, 0.24], [0, 0, 0], true);
  rock(body, trim, [0, 0.08, 0.04], [0.13, 0.04, 0.19], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(body, venom, [s * 0.045, 0.06, 0.22], [0.018, 0.018, 0.016], [0, 0, 0], true);
  }

  // Paired armored pincer arms (pedipalps)
  const claws = SIDES.map((s) => {
    const c = joint(body, s < 0 ? "ClawR" : "ClawL", [s * 0.13, 0.01, 0.18]);
    rod(c, shell, [0, 0, 0], [s * 0.14, 0.02, 0.16], 0.036, 0.03, 6);
    rock(c, trim, [s * 0.12, 0.02, 0.24], [0.065, 0.05, 0.09], [0, s * -0.25, 0], true);
    rod(c, shell, [s * 0.15, 0.02, 0.28], [s * 0.09, 0.02, 0.39], 0.024, 0.006, 5);
    rod(c, shell, [s * 0.08, 0.02, 0.28], [s * 0.05, 0.02, 0.37], 0.02, 0.005, 5);
    return { s, c };
  });

  // High-arching 3-segment stinging scorpion tail tipped with glowing venom barb
  const tail0 = joint(body, "Tail0", [0, 0.04, -0.2]);
  rod(tail0, shell, [0, 0, 0], [0, 0.16, -0.14], 0.062, 0.048, 6);
  const tail1 = joint(tail0, "Tail1", [0, 0.16, -0.14]);
  rod(tail1, trim, [0, 0, 0], [0, 0.22, 0.06], 0.046, 0.036, 6);
  const tail2 = joint(tail1, "Tail2", [0, 0.22, 0.06]);
  rock(tail2, shell, [0, 0.02, 0.1], [0.048, 0.044, 0.065], [0, 0, 0], true);
  rod(tail2, venom, [0, 0.01, 0.14], [0, -0.05, 0.25], 0.022, 0.004, 5);

  // 8 jointed arachnid legs
  const legs = [-0.14, -0.04, 0.06, 0.15].flatMap((z, ri) =>
    SIDES.map((s) => {
      const l = joint(body, `Leg${ri}_${s < 0 ? "R" : "L"}`, [s * 0.14, -0.01, z]);
      rod(l, trim, [0, 0, 0], [s * 0.12, 0.05, 0], 0.02, 0.014, 4);
      rod(l, shell, [s * 0.12, 0.05, 0], [s * 0.17, -0.15, 0], 0.014, 0.007, 4);
      return { s, ri, l };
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

    body.position.set(0, 0.16 * (1 - 0.55 * fall), strike * 0.26 - load * 0.08 - flinch * 0.08);
    body.rotation.set(strike * 0.1 - load * 0.14 - flinch * 0.2, 0, fall * 0.14);
    body.scale.set(1 + 0.1 * fall, 1 - 0.68 * fall, 1 + 0.1 * fall);
    tail0.rotation.set(strike * 0.45 - load * 0.32 - fall * 1.1 + (idle ? sin(u) * 0.1 : 0), 0, 0);
    tail1.rotation.set(strike * 0.42 - load * 0.25 - fall * 0.6, 0, 0);
    tail2.rotation.set(strike * 0.35, 0, 0);
    for (const cl of claws) cl.c.rotation.set(-load * 0.2 + strike * 0.2, cl.s * (load * 0.3 - strike * 0.35), 0);
    for (const lg of legs) {
      const ph = (lg.ri + (lg.s > 0 ? 1 : 0)) % 2 === 0 ? 0 : PI;
      lg.l.rotation.set(0, walk ? sin(u + ph) * 0.38 : 0, fall * lg.s * 0.8);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 8 & 9. MONSTROUS SPIDERS (Small dark-slate crimson hourglass vs Tiny emerald-obsidian jumping spider)
function buildSpider(tiny: boolean, impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const bodyCol = tiny ? 0x1c2620 : 0x2b2936;
  const markCol = tiny ? 0x3bd46b : 0xc2232c;
  const legCol = tiny ? 0x2e4536 : 0x1b1922;
  const eye = lit(tiny ? 0x52ff7d : 0xff2e3d);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.2, 0]);

  // Cephalothorax + large bulbous banded abdomen
  rock(body, bodyCol, [0, 0.02, 0.12], [0.115, 0.085, 0.125], [0, 0, 0], true);
  rock(body, bodyCol, [0, 0.08, -0.14], [0.175, 0.155, 0.21], [0.12, 0, 0], true);
  rock(body, markCol, [0, 0.21, -0.14], [0.085, 0.045, 0.11], [0, 0, 0], true); // hourglass / emerald badge

  // 6 glowing spider eyes + venom fangs
  for (const [ex, ey, ez] of [
    [-0.036, 0.055, 0.235],
    [0.036, 0.055, 0.235],
    [-0.072, 0.042, 0.21],
    [0.072, 0.042, 0.21],
    [-0.022, 0.078, 0.22],
    [0.022, 0.078, 0.22],
  ] as const) {
    rock(body, eye, [ex, ey, ez], [0.016, 0.016, 0.014], [0, 0, 0], true);
  }
  const fangs = SIDES.map((s) => {
    const f = joint(body, s < 0 ? "FangR" : "FangL", [s * 0.045, -0.02, 0.22]);
    rod(f, legCol, [0, 0, 0], [s * 0.04, -0.06, 0.06], 0.022, 0.012, 5);
    rod(f, markCol, [s * 0.04, -0.06, 0.06], [s * 0.015, -0.1, 0.08], 0.011, 0.003, 4);
    return { s, f };
  });

  // 8 tall arched jointed arachnid legs
  const legSpecs = [
    { z: 0.17, yaw: 0.55, spread: 0.24 },
    { z: 0.11, yaw: 0.18, spread: 0.27 },
    { z: 0.05, yaw: -0.22, spread: 0.26 },
    { z: -0.01, yaw: -0.62, spread: 0.24 },
  ];
  const legs = legSpecs.flatMap((sp, ri) =>
    SIDES.map((s) => {
      const l = joint(body, `Leg${ri}_${s < 0 ? "R" : "L"}`, [s * 0.1, 0.01, sp.z]);
      const midX = s * sp.spread * 0.72;
      const midZ = Math.sin(sp.yaw) * sp.spread * 0.65;
      const tipX = s * sp.spread * 1.25;
      const tipZ = Math.sin(sp.yaw) * sp.spread * 1.18;
      rod(l, legCol, [0, 0, 0], [midX, 0.16, midZ], 0.022, 0.016, 5);
      rod(l, bodyCol, [midX, 0.16, midZ], [tipX, -0.18, tipZ], 0.016, 0.007, 5);
      return { s, ri, l };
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

    body.position.set(0, 0.2 * (1 - 0.56 * fall) + (idle ? sin(u) * 0.018 : 0), strike * 0.26 - load * 0.08 - flinch * 0.08);
    body.rotation.set(strike * 0.18 - load * 0.28 - flinch * 0.22, 0, fall * 0.12);
    body.scale.set(1 + 0.12 * fall, 1 - 0.66 * fall, 1 + 0.12 * fall);
    for (const fg of fangs) fg.f.rotation.set(-load * 0.35 + strike * 0.55, 0, 0);
    for (const lg of legs) {
      const ph = (lg.ri + (lg.s > 0 ? 1 : 0)) % 2 === 0 ? 0 : PI;
      const frontRear = attack && lg.ri === 0 ? -load * 0.5 + strike * 0.65 : 0;
      lg.l.rotation.set(frontRear, walk ? sin(u + ph) * 0.34 : 0, fall * lg.s * 0.9);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 10. DWARF 1ST-LEVEL WARRIOR — Stocky armored dwarven warrior with braided copper beard, horned helm, dwarven waraxe & heavy shield
function buildDwarfWarrior(impactCueMs: number) {
  const { rock, rod, box, finish } = sculpt();
  const skin = 0xd9a886;
  const beard = 0xb54b20;
  const mail = 0x6f7a87;
  const steel = 0xa9b4c2;
  const leather = 0x4d301e;
  const gold = 0xd9a838;
  const tunic = 0x7a2323;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.38, 0]);

  // Stout thick dwarven legs in iron-shod boots
  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.11, -0.02, 0]);
    rod(leg, tunic, [0, 0, 0], [0, -0.18, 0], 0.075, 0.068, 6);
    rod(leg, leather, [0, -0.18, 0], [0, -0.34, 0], 0.068, 0.062, 6);
    box(leg, steel, [0, -0.35, 0.04], [0.11, 0.06, 0.16], [0, 0, 0], 0.02);
    return { s, leg };
  });

  // Broad barrel-chested dwarven torso in scale mail + rune belt
  const torso = joint(body, "Torso", [0, 0.02, 0]);
  box(torso, mail, [0, 0.14, 0], [0.38, 0.34, 0.25], [0, 0, 0], 0.04);
  box(torso, leather, [0, 0.0, 0], [0.4, 0.08, 0.27], [0, 0, 0], 0.02);
  box(torso, gold, [0, 0.0, 0.14], [0.11, 0.08, 0.03], [0, 0, 0], 0.01); // gold clan belt buckle
  for (const s of SIDES) {
    rock(torso, steel, [s * 0.22, 0.28, 0], [0.095, 0.075, 0.11], [0, 0, s * -0.25], true); // pauldrons
  }

  // Head + horned dwarven helm + thick braided copper-red beard!
  const head = joint(torso, "Head", [0, 0.35, 0.01]);
  rock(head, skin, [0, 0.09, 0.01], [0.105, 0.105, 0.105], [0, 0, 0], true);
  // Horned steel helm + nose guard
  rock(head, steel, [0, 0.15, 0], [0.122, 0.085, 0.125], [0, 0, 0], true);
  box(head, gold, [0, 0.11, 0.115], [0.028, 0.085, 0.022], [0, 0, 0], 0.006);
  for (const s of SIDES) {
    rod(head, 0xe8dcc2, [s * 0.1, 0.17, 0.01], [s * 0.19, 0.26, 0.04], 0.025, 0.006, 5);
    rock(head, 0x1d1614, [s * 0.04, 0.095, 0.105], [0.016, 0.016, 0.012], [0, 0, 0], true);
  }
  // Full braided copper beard cascading down chest
  rock(head, beard, [0, 0.02, 0.085], [0.105, 0.09, 0.065], [0, 0, 0], true);
  rod(head, beard, [-0.045, -0.02, 0.095], [-0.055, -0.22, 0.12], 0.042, 0.024, 6);
  rod(head, beard, [0.045, -0.02, 0.095], [0.055, -0.22, 0.12], 0.042, 0.024, 6);
  rod(head, beard, [0, -0.02, 0.1], [0, -0.24, 0.125], 0.046, 0.026, 6);
  box(head, gold, [0, -0.18, 0.12], [0.12, 0.032, 0.045], [0, 0, 0], 0.008); // beard clasp

  // Right arm wielding heavy Dwarven Waraxe
  const armR = joint(torso, "ArmR", [-0.24, 0.26, 0]);
  rod(armR, mail, [0, 0, 0], [-0.04, -0.16, 0.08], 0.058, 0.048, 6);
  rock(armR, skin, [-0.04, -0.18, 0.12], [0.048, 0.046, 0.052], [0, 0, 0], true);
  rod(armR, leather, [-0.04, -0.22, 0.06], [-0.04, -0.12, 0.46], 0.022, 0.022, 6); // axe haft
  box(armR, steel, [-0.04, -0.11, 0.4], [0.03, 0.22, 0.15], [0, 0, 0], 0.012); // broad curved axe head
  box(armR, gold, [-0.04, -0.11, 0.35], [0.042, 0.075, 0.06], [0, 0, 0], 0.01);

  // Left arm carrying Heavy Steel-Rimmed Clan Shield
  const armL = joint(torso, "ArmL", [0.24, 0.26, 0]);
  rod(armL, mail, [0, 0, 0], [0.04, -0.16, 0.09], 0.058, 0.048, 6);
  // Round heavy clan shield with gold boss
  rock(armL, steel, [0.09, -0.15, 0.17], [0.04, 0.19, 0.19], [0, 0.35, 0], true);
  rock(armL, tunic, [0.1, -0.15, 0.175], [0.035, 0.145, 0.145], [0, 0.35, 0], true);
  rock(armL, gold, [0.12, -0.15, 0.185], [0.038, 0.055, 0.055], [0, 0.35, 0], true);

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

    body.position.set(0, 0.38 * (1 - 0.68 * fall) + (walk ? Math.abs(sin(u)) * 0.025 : 0), strike * 0.32 - load * 0.08 - flinch * 0.08);
    body.rotation.set(strike * 0.14 - load * 0.16 - flinch * 0.22 + fall * 1.46, strike * 0.16 - load * 0.22, fall * 0.12);
    body.scale.set(1, 1 - 0.34 * fall, 1);
    armR.rotation.set(-load * 1.15 + strike * 0.12 + (walk ? sin(u) * 0.35 : 0), 0, -0.08);
    armL.rotation.set(load * 0.2 - strike * 0.25 + (walk ? -sin(u) * 0.3 : 0), 0.25, 0.1);
    head.rotation.set(idle ? sin(u) * 0.05 : 0, idle ? sin(u * 0.5) * 0.12 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.42 : 0, 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  weasel: buildWeasel,
  "giant-fire-beetle": buildFireBeetle,
  "monstrous-centipede-medium": (c) => buildCentipede("medium", c),
  "monstrous-centipede-small": (c) => buildCentipede("small", c),
  "monstrous-centipede-tiny": (c) => buildCentipede("tiny", c),
  "monstrous-scorpion-small": (c) => buildScorpion(false, c),
  "monstrous-scorpion-tiny": (c) => buildScorpion(true, c),
  "monstrous-spider-tiny": (c) => buildSpider(true, c),
  "dwarf-1st-level-warrior": buildDwarfWarrior,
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

  for (const token of BESTIARIO_LOTE36_TOKENS) {
    if (token.id === "monstrous-spider-small") {
      const { buildSpider: forestSpider } = await import("../batch5/scripts/build-predadora-da-floresta.mjs");
      const { id, label, targetHeight, url } = token;
      const { meta, verts } = await forestSpider({
        id, label, targetHeight, monsterIds: [id], large: false, cue: token.impactCueMs,
      });
      writeFileSync(resolve(OUT_DIR, id + ".glb"), verts);
      manifest.push({
        id, label, size: token.size, targetHeight, url, bytes: verts.length, sha256: meta.sha256,
        clips: meta.clips.map(([name, duration]: [string, number]) => ({ name, duration })),
      });
      continue;
    }
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = builder(token.impactCueMs ?? 430);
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
