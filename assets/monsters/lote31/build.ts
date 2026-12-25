import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { buildGenie } from "../lote30/genie";
import { BESTIARIO_LOTE31_TOKENS } from "../../../lib/minis/bestiario-lote31";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote31/manifest.json");
const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
}

function bakeClips(root: T.Group, pose: (name: string, t: number) => void, impactCueMs: number) {
  return bakeUndeadClips(root, pose, {
    Idle: 2.1,
    Walk: 0.98,
    Attack: Number(Math.max(0.82, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.56,
    Death: 1.08,
  });
}

// 1. HELLCAT (BEZEKIRA) — Ghostly translucent amber-smoke infernal prowling tiger with hellfire eyes & claws
function buildHellcat(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.38;
  const mist = 0xd9a24c;
  const mistDark = 0x8f5222;
  const ember = lit(0xff7724);
  const eye = lit(0xfff059);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.44 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, mist, [0, 0.08 * sc, 0], [0.22 * sc, 0.2 * sc, 0.48 * sc], [0, 0, 0], true);
  rock(body, ember, [0, 0.16 * sc, 0.14 * sc], [0.16 * sc, 0.1 * sc, 0.24 * sc], [0, 0, 0], true);

  const head = joint(body, "Head", [0, 0.16 * sc, 0.46 * sc]);
  rock(head, mist, [0, 0.06 * sc, 0.12 * sc], [0.15 * sc, 0.13 * sc, 0.16 * sc], [0, 0, 0], true);
  rock(head, mistDark, [0, 0.01 * sc, 0.25 * sc], [0.095 * sc, 0.075 * sc, 0.1 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(head, mistDark, [s * 0.1 * sc, 0.15 * sc, 0.08 * sc], [s * 0.14 * sc, 0.24 * sc, 0.06 * sc], 0.032 * sc, 0.008 * sc, 4);
    rock(head, eye, [s * 0.075 * sc, 0.1 * sc, 0.24 * sc], [0.032 * sc, 0.022 * sc, 0.022 * sc], [0, 0, 0], true);
  }

  const tail = joint(body, "Tail", [0, 0.12 * sc, -0.44 * sc]);
  rod(tail, mistDark, [0, 0, 0], [0, 0.06 * sc, -0.46 * sc], 0.05 * sc, 0.022 * sc, 5);
  rock(tail, ember, [0, 0.08 * sc, -0.48 * sc], [0.05 * sc, 0.05 * sc, 0.07 * sc], [0, 0, 0], true);

  const legs = [
    { name: "FR", x: -0.17 * sc, z: 0.3 * sc, s: -1, front: true, ph: 0 },
    { name: "FL", x: 0.17 * sc, z: 0.3 * sc, s: 1, front: true, ph: PI },
    { name: "BR", x: -0.17 * sc, z: -0.32 * sc, s: -1, front: false, ph: PI },
    { name: "BL", x: 0.17 * sc, z: -0.32 * sc, s: 1, front: false, ph: 0 },
  ].map((d) => {
    const leg = joint(body, `Leg_${d.name}`, [d.x, 0, d.z]);
    rod(leg, mist, [0, 0, 0], [0, -0.42 * sc, 0.02 * sc], 0.075 * sc, 0.052 * sc, 6);
    rock(leg, ember, [0, -0.42 * sc, 0.08 * sc], [0.072 * sc, 0.04 * sc, 0.11 * sc], [0, 0, 0], true);
    return { ...d, leg };
  });

  finish();
  optimizeBipedGeometry(root);
  root.traverse((obj) => {
    if (obj instanceof T.Mesh && obj.material instanceof T.MeshStandardMaterial) {
      obj.material.transparent = true;
      obj.material.opacity = 0.7;
      obj.material.roughness = 0.3;
    }
  });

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

    body.position.set(0, bodyY * (1 - 0.62 * fall) + (walk ? Math.abs(sin(u)) * 0.04 * sc : 0), strike * 0.3 * sc - load * 0.12 * sc - flinch * 0.1 * sc);
    body.rotation.set(strike * 0.16 - load * 0.18 - flinch * 0.22 + fall * 0.14, 0, fall * 0.18);
    body.scale.set(1 + 0.12 * fall, 1 - 0.58 * fall, 1 + 0.12 * fall);
    head.rotation.set(strike * 0.18 - load * 0.16, idle ? sin(u) * 0.1 : 0, 0);
    tail.rotation.set(idle ? sin(u) * 0.16 : 0, idle || walk ? cos(u) * 0.26 : 0, 0);
    for (const l of legs) {
      const swipe = l.front && l.s < 0 ? -strike * 0.95 + load * 0.4 : 0;
      l.leg.rotation.set((walk ? sin(u + l.ph) * 0.45 : 0) + swipe, 0, l.s * fall * 0.72);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2. HEZROU — Hulking bloated warty mossy-crimson abyssal toad-demon with dorsal spines & wide fanged maw
function buildHezrou(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.5;
  const hide = 0x3b4d38;
  const hideDark = 0x263324;
  const belly = 0x6e3b38;
  const spine = 0xc9be9f;
  const eye = lit(0xff4229);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.38 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.2 * sc, 0, 0]);
    rod(leg, hideDark, [0, 0, 0], [s * 0.04 * sc, -0.36 * sc, 0.02 * sc], 0.11 * sc, 0.095 * sc, 6);
    rock(leg, hide, [s * 0.04 * sc, -0.36 * sc, 0.08 * sc], [0.12 * sc, 0.055 * sc, 0.18 * sc], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rock(torso, hide, [0, 0.3 * sc, 0.02 * sc], [0.34 * sc, 0.34 * sc, 0.32 * sc], [0.18, 0, 0], true);
  rock(torso, belly, [0, 0.24 * sc, 0.2 * sc], [0.24 * sc, 0.22 * sc, 0.18 * sc], [0.18, 0, 0], true);
  // Row of jagged dorsal spines down back!
  for (const sy of [0.22, 0.38, 0.52]) {
    rod(torso, spine, [0, sy * sc, -0.22 * sc], [0, (sy + 0.14) * sc, -0.38 * sc], 0.045 * sc, 0.008 * sc, 5);
  }

  // Huge gaping warty toad-demon head!
  const head = joint(torso, "Head", [0, 0.54 * sc, 0.18 * sc]);
  rock(head, hide, [0, 0.08 * sc, 0.08 * sc], [0.22 * sc, 0.14 * sc, 0.2 * sc], [0, 0, 0], true);
  rock(head, 0x3b141a, [0, 0.01 * sc, 0.18 * sc], [0.17 * sc, 0.065 * sc, 0.1 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.11 * sc, 0.14 * sc, 0.22 * sc], [0.04 * sc, 0.03 * sc, 0.028 * sc], [0, 0, 0], true);
    rod(head, spine, [s * 0.09 * sc, 0.05 * sc, 0.26 * sc], [s * 0.08 * sc, -0.02 * sc, 0.27 * sc], 0.022 * sc, 0.005 * sc, 4);
  }
  const jaw = joint(head, "Jaw", [0, -0.04 * sc, 0.14 * sc]);
  rock(jaw, belly, [0, -0.04 * sc, 0.1 * sc], [0.18 * sc, 0.06 * sc, 0.14 * sc], [0, 0, 0], true);

  const arms = SIDES.map((s) => {
    const arm = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.34 * sc, 0.42 * sc, 0.06 * sc]);
    rod(arm, hide, [0, 0, 0], [s * 0.08 * sc, -0.24 * sc, 0.14 * sc], 0.095 * sc, 0.08 * sc, 6);
    rod(arm, hideDark, [s * 0.08 * sc, -0.24 * sc, 0.14 * sc], [s * 0.06 * sc, -0.3 * sc, 0.32 * sc], 0.082 * sc, 0.072 * sc, 6);
    for (const ci of [-1, 0, 1]) rod(arm, spine, [s * 0.06 * sc + ci * 0.03 * sc, -0.3 * sc, 0.32 * sc], [s * 0.06 * sc + ci * 0.036 * sc, -0.32 * sc, 0.44 * sc], 0.018 * sc, 0.005 * sc, 4);
    return { s, arm };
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

    body.position.set(0, bodyY * (1 - 0.65 * fall) + (walk ? Math.abs(sin(u)) * 0.04 * sc : 0), strike * 0.28 * sc - load * 0.1 * sc - flinch * 0.1 * sc);
    body.rotation.set(fall * 0.2, 0, fall * 0.16);
    body.scale.set(1 + 0.18 * fall, 1 - 0.62 * fall, 1 + 0.18 * fall);
    torso.rotation.set(strike * 0.3 - load * 0.18 - flinch * 0.24 + fall * 0.5, idle ? sin(u) * 0.08 : 0, 0);
    jaw.rotation.set(0.14 + (idle ? sin(u * 2) * 0.08 : 0) + load * 0.5 + strike * 0.6, 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.4 : 0, 0, l.s * fall * 0.5);
    for (const a of arms) a.arm.rotation.set(load * 0.65 - strike * 0.95 + (walk ? -sin(u + (a.s < 0 ? 0 : PI)) * 0.34 : 0), a.s * -strike * 0.2, a.s * (0.1 + fall * 0.4));
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 3 & 9. HOUND ARCHON + LEONAL — Noble animal-headed celestial champions (armored mastiff paladin vs maned golden lion guardinal!)
function buildBeastCelestial(impactCueMs: number, variant: "hound" | "leonal") {
  const { rock, rod, lit, finish } = sculpt();
  const isHound = variant === "hound";
  const fur = isHound ? 0x6e5c4a : 0xd9a845;
  const furDark = isHound ? 0x42362a : 0x9e621c;
  const armor = isHound ? 0xc8d2de : 0xf2efe4;
  const tabard = isHound ? 0x26599e : 0xe0b238;
  const eye = lit(isHound ? 0xffd24d : 0xffe86b);
  const blade = lit(0xe8f4ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.48, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.095, 0, 0]);
    rod(leg, isHound ? armor : fur, [0, 0, 0], [0, -0.24, 0.05], 0.068, 0.054, 6);
    rod(leg, isHound ? armor : furDark, [0, -0.24, 0.05], [0, -0.45, 0], 0.052, 0.044, 6);
    rock(leg, furDark, [0, -0.45, 0.06], [0.064, 0.04, 0.11], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, isHound ? armor : fur, [0, -0.06, 0], [0, 0.38, 0], 0.15, 0.19, 8);
  rock(torso, tabard, [0, 0.14, 0.08], [0.16, 0.24, 0.12], [0, 0, 0], true);
  if (!isHound) {
    // Flowing white-gold guardinal cape!
    const cape = joint(torso, "Cape", [0, 0.36, -0.11]);
    rock(cape, armor, [0, -0.24, -0.08], [0.28, 0.34, 0.04], [0.2, 0, 0], true);
  } else {
    for (const s of SIDES) rock(torso, armor, [s * 0.21, 0.36, 0], [0.09, 0.06, 0.09], [0, 0, s * -0.2], true);
  }

  // Proud canine or maned lion head!
  const head = joint(torso, "Head", [0, 0.42, 0.03]);
  rock(head, fur, [0, 0.1, 0.02], [0.105, 0.11, 0.12], [0, 0, 0], true);
  rock(head, furDark, [0, 0.06, 0.14], [0.072, 0.06, 0.095], [0, 0, 0], true);
  if (!isHound) {
    // Magnificent flowing golden-amber lion mane!
    rock(head, furDark, [0, 0.12, -0.02], [0.175, 0.175, 0.14], [0, 0, 0], true);
    rock(head, furDark, [0, 0.0, 0.02], [0.16, 0.1, 0.13], [0, 0, 0], true);
  } else {
    for (const s of SIDES) rod(head, furDark, [s * 0.08, 0.18, 0], [s * 0.11, 0.29, 0.02], 0.032, 0.008, 4);
  }
  for (const s of SIDES) rock(head, eye, [s * 0.052, 0.12, 0.12], [0.024, 0.018, 0.016], [0, 0, 0], true);

  const armR = joint(torso, "ArmR", [-0.21, 0.34, 0]);
  rod(armR, isHound ? armor : fur, [0, 0, 0], [-0.04, -0.2, 0.09], 0.054, 0.044, 6);
  const foreR = joint(armR, "ForeR", [-0.04, -0.2, 0.09]);
  rod(foreR, fur, [0, 0, 0], [0.02, -0.06, 0.16], 0.045, 0.038, 6);
  if (isHound) {
    // Gleaming celestial greatsword!
    rod(foreR, tabard, [0.02, -0.06, 0.12], [0.02, -0.06, 0.25], 0.022, 0.022, 5);
    rock(foreR, tabard, [0.02, -0.06, 0.26], [0.1, 0.022, 0.022], [0, 0, 0], true);
    rod(foreR, blade, [0.02, -0.06, 0.26], [0.02, 0.04, 0.82], 0.034, 0.006, 5);
  } else {
    for (const ci of [-1, 0, 1]) rod(foreR, armor, [0.02 + ci * 0.022, -0.06, 0.16], [0.02 + ci * 0.026, -0.08, 0.3], 0.014, 0.004, 4);
  }

  const armL = joint(torso, "ArmL", [0.21, 0.34, 0]);
  rod(armL, isHound ? armor : fur, [0, 0, 0], [0.05, -0.2, 0.09], 0.054, 0.044, 6);
  rod(armL, fur, [0.05, -0.2, 0.09], [0.03, -0.24, 0.24], 0.044, 0.036, 6);
  if (!isHound) {
    for (const ci of [-1, 0, 1]) rod(armL, armor, [0.03 + ci * 0.022, -0.24, 0.24], [0.03 + ci * 0.026, -0.26, 0.36], 0.014, 0.004, 4);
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

    body.position.set(0, 0.48 * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.035 : 0), strike * 0.3 - load * 0.08 - flinch * 0.08);
    body.rotation.set(fall * 1.44, 0, fall * 0.16);
    torso.rotation.set(strike * 0.28 - load * 0.16 - flinch * 0.22, idle ? sin(u) * 0.08 : -load * 0.25 + strike * 0.25, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.44 : 0, 0, 0);
    armR.rotation.set(load * 0.72 - strike * 0.88 + (walk ? -sin(u) * 0.36 : 0) - fall * 1.45, -strike * 0.18, -0.06 - fall * 0.35);
    foreR.rotation.set(-0.2 + load * 0.25 - strike * 0.18, 0, 0);
    armL.rotation.set((walk ? sin(u) * 0.36 : 0) + load * 0.4 - strike * 0.85 - fall * 1.2, strike * 0.2, 0.12 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 4. HOWLER — Pandemonium quadrupedal indigo-slate baboon-panther beast with dense quill mane & roaring jaws!
function buildHowler(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.38;
  const hide = 0x32334a;
  const hideDark = 0x1e1f30;
  const quill = 0xc9c2b2;
  const eye = lit(0xffaa29);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.42 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, hide, [0, 0.12 * sc, 0], [0.24 * sc, 0.22 * sc, 0.46 * sc], [0, 0, 0], true);
  // Dense mane of radiating long Pandemonium bone-quills around neck & shoulders!
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 2 * PI;
    rod(body, quill, [sin(a) * 0.18 * sc, 0.18 * sc + cos(a) * 0.16 * sc, 0.26 * sc], [sin(a) * 0.42 * sc, 0.24 * sc + cos(a) * 0.36 * sc, 0.04 * sc], 0.026 * sc, 0.006 * sc, 4);
  }

  const head = joint(body, "Head", [0, 0.18 * sc, 0.42 * sc]);
  rock(head, hideDark, [0, 0.06 * sc, 0.12 * sc], [0.16 * sc, 0.14 * sc, 0.18 * sc], [0, 0, 0], true);
  for (const s of SIDES) rock(head, eye, [s * 0.08 * sc, 0.11 * sc, 0.25 * sc], [0.032 * sc, 0.024 * sc, 0.022 * sc], [0, 0, 0], true);
  const jaw = joint(head, "Jaw", [0, 0.0, 0.14 * sc]);
  rock(jaw, hide, [0, -0.04 * sc, 0.12 * sc], [0.12 * sc, 0.055 * sc, 0.14 * sc], [0, 0, 0], true);

  const tail = joint(body, "Tail", [0, 0.12 * sc, -0.44 * sc]);
  rod(tail, hideDark, [0, 0, 0], [0, 0.08 * sc, -0.44 * sc], 0.055 * sc, 0.024 * sc, 5);

  const legs = [
    { name: "FR", x: -0.19 * sc, z: 0.28 * sc, s: -1, ph: 0 },
    { name: "FL", x: 0.19 * sc, z: 0.28 * sc, s: 1, ph: PI },
    { name: "BR", x: -0.19 * sc, z: -0.3 * sc, s: -1, ph: PI },
    { name: "BL", x: 0.19 * sc, z: -0.3 * sc, s: 1, ph: 0 },
  ].map((d) => {
    const leg = joint(body, `Leg_${d.name}`, [d.x, 0, d.z]);
    rod(leg, hideDark, [0, 0, 0], [0, -0.4 * sc, 0.02 * sc], 0.078 * sc, 0.056 * sc, 6);
    rock(leg, quill, [0, -0.4 * sc, 0.08 * sc], [0.075 * sc, 0.04 * sc, 0.11 * sc], [0, 0, 0], true);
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

    body.position.set(0, bodyY * (1 - 0.62 * fall) + (walk ? Math.abs(sin(u)) * 0.04 * sc : 0), strike * 0.3 * sc - load * 0.1 * sc - flinch * 0.1 * sc);
    body.rotation.set(strike * 0.14 - load * 0.18 - flinch * 0.22 + fall * 0.14, 0, fall * 0.16);
    body.scale.set(1 + 0.14 * fall, 1 - 0.6 * fall, 1 + 0.14 * fall);
    head.rotation.set(strike * 0.22 - load * 0.18, idle ? sin(u) * 0.1 : 0, 0);
    jaw.rotation.set(0.16 + (idle ? sin(u * 2) * 0.1 : 0) + load * 0.5 + strike * 0.65, 0, 0);
    tail.rotation.set(idle ? sin(u) * 0.16 : 0, idle || walk ? cos(u) * 0.24 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + l.ph) * 0.42 : 0, 0, l.s * fall * 0.72);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 5. ICE DEVIL (GELUGON) — Towering giant insectoid frost-mantis devil with crystalline ice spear & frost club tail!
function buildIceDevil(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.5;
  const iceChitin = 0x7cb8d9;
  const iceDark = 0x457396;
  const frost = lit(0xb8f4ff);
  const eye = lit(0x63f5ff);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.48 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.12 * sc, 0, 0]);
    rod(leg, iceDark, [0, 0, 0], [0, -0.24 * sc, 0.08 * sc], 0.065 * sc, 0.048 * sc, 6);
    rod(leg, iceChitin, [0, -0.24 * sc, 0.08 * sc], [0, -0.46 * sc, 0], 0.046 * sc, 0.036 * sc, 6);
    rock(leg, frost, [0, -0.46 * sc, 0.07 * sc], [0.065 * sc, 0.036 * sc, 0.12 * sc], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, iceChitin, [0, 0, 0], [0, 0.48 * sc, 0.04 * sc], 0.14 * sc, 0.2 * sc, 8);
  rock(torso, iceDark, [0, 0.34 * sc, -0.1 * sc], [0.22 * sc, 0.22 * sc, 0.14 * sc], [0, 0, 0], true);
  // Heavy frosted insectoid tail
  const tail = joint(body, "Tail", [0, 0.04 * sc, -0.14 * sc]);
  rod(tail, iceDark, [0, 0, 0], [0, -0.06 * sc, -0.52 * sc], 0.075 * sc, 0.04 * sc, 6);
  rock(tail, frost, [0, -0.06 * sc, -0.56 * sc], [0.09 * sc, 0.08 * sc, 0.14 * sc], [0, 0, 0], true);

  // Angular giant-mantis devil head with compound glowing ice eyes & antennae!
  const head = joint(torso, "Head", [0, 0.52 * sc, 0.08 * sc]);
  rock(head, iceChitin, [0, 0.1 * sc, 0.04 * sc], [0.14 * sc, 0.11 * sc, 0.14 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.11 * sc, 0.13 * sc, 0.12 * sc], [0.045 * sc, 0.045 * sc, 0.036 * sc], [0, 0, 0], true);
    rod(head, frost, [s * 0.06 * sc, 0.18 * sc, 0.08 * sc], [s * 0.18 * sc, 0.34 * sc, 0.2 * sc], 0.016 * sc, 0.005 * sc, 4);
    rod(head, iceDark, [s * 0.05 * sc, 0.02 * sc, 0.15 * sc], [s * 0.02 * sc, -0.05 * sc, 0.22 * sc], 0.024 * sc, 0.006 * sc, 4);
  }

  // Right arm wielding long crystalline frost-ice spear!
  const armR = joint(torso, "ArmR", [-0.22 * sc, 0.42 * sc, 0.04 * sc]);
  rod(armR, iceChitin, [0, 0, 0], [-0.05 * sc, -0.2 * sc, 0.12 * sc], 0.055 * sc, 0.044 * sc, 6);
  const foreR = joint(armR, "ForeR", [-0.05 * sc, -0.2 * sc, 0.12 * sc]);
  rod(foreR, iceDark, [0, 0, 0], [0.02 * sc, -0.05 * sc, 0.18 * sc], 0.044 * sc, 0.036 * sc, 6);
  rod(foreR, iceDark, [0.02 * sc, -0.05 * sc, -0.34 * sc], [0.02 * sc, -0.02 * sc, 0.62 * sc], 0.022 * sc, 0.02 * sc, 5);
  rod(foreR, frost, [0.02 * sc, -0.02 * sc, 0.62 * sc], [0.02 * sc, 0.0, 0.96 * sc], 0.042 * sc, 0.006 * sc, 5);

  const armL = joint(torso, "ArmL", [0.22 * sc, 0.42 * sc, 0.04 * sc]);
  rod(armL, iceChitin, [0, 0, 0], [0.05 * sc, -0.22 * sc, 0.12 * sc], 0.055 * sc, 0.044 * sc, 6);
  rod(armL, frost, [0.05 * sc, -0.22 * sc, 0.12 * sc], [0.04 * sc, -0.26 * sc, 0.34 * sc], 0.04 * sc, 0.012 * sc, 5);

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

    body.position.set(0, bodyY * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.04 * sc : 0), strike * 0.28 * sc - load * 0.1 * sc - flinch * 0.08 * sc);
    body.rotation.set(0.06 + fall * 1.44, 0, fall * 0.14);
    body.scale.set(1, 1 - 0.35 * fall, 1);
    torso.rotation.set(strike * 0.26 - load * 0.18 - flinch * 0.22, idle ? sin(u) * 0.08 : -load * 0.25 + strike * 0.24, 0);
    tail.rotation.set((idle ? sin(u) * 0.14 : 0) + fall * 1.35, idle || walk ? cos(u) * 0.2 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.42 : 0, 0, 0);
    armR.rotation.set(load * 0.55 - strike * 0.52 + (walk ? -sin(u) * 0.32 : 0) - fall * 1.45, -strike * 0.14, -0.06 - fall * 0.35);
    foreR.position.set(-0.05 * sc, -0.2 * sc, (0.12 + strike * 0.22 - load * 0.1) * sc);
    armL.rotation.set((walk ? sin(u) * 0.32 : 0) - strike * 0.4 - fall * 1.2, 0, 0.14 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 6. IMP — Tiny crimson winged devil familiar with curved horns, bat wings & arching venomous scorpion stinger tail!
function buildImp(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.62;
  const skin = 0xa81f24;
  const skinDark = 0x5c1116;
  const wing = 0x45161c;
  const horn = 0x261d22;
  const eye = lit(0xffe842);
  const venom = lit(0xa8ff38);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.38 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, skin, [0, 0, 0], [0, 0.3 * sc, 0.02 * sc], 0.1 * sc, 0.13 * sc, 7);

  const head = joint(torso, "Head", [0, 0.33 * sc, 0.03 * sc]);
  rock(head, skin, [0, 0.09 * sc, 0.01 * sc], [0.105 * sc, 0.105 * sc, 0.11 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.044 * sc, 0.11 * sc, 0.11 * sc], [0.024 * sc, 0.018 * sc, 0.014 * sc], [0, 0, 0], true);
    rod(head, horn, [s * 0.055 * sc, 0.17 * sc, 0.02 * sc], [s * 0.14 * sc, 0.32 * sc, -0.06 * sc], 0.028 * sc, 0.006 * sc, 5);
    rod(head, skin, [s * 0.09 * sc, 0.1 * sc, 0], [s * 0.2 * sc, 0.14 * sc, -0.04 * sc], 0.028 * sc, 0.006 * sc, 4);
  }

  const wings = SIDES.map((s) => {
    const w = joint(torso, s < 0 ? "WingR" : "WingL", [s * 0.1 * sc, 0.24 * sc, -0.08 * sc]);
    rod(w, horn, [0, 0, 0], [s * 0.36 * sc, 0.24 * sc, -0.06 * sc], 0.022 * sc, 0.012 * sc, 5);
    rock(w, wing, [s * 0.28 * sc, 0.08 * sc, -0.08 * sc], [0.24 * sc, 0.15 * sc, 0.02 * sc], [0, 0, s * 0.2], true);
    return { s, w };
  });

  // Iconic barbed scorpion-tip stinger tail arching over head!
  const tail = joint(torso, "StingerTail", [0, 0.04 * sc, -0.1 * sc]);
  rod(tail, skinDark, [0, 0, 0], [0, 0.24 * sc, -0.24 * sc], 0.036 * sc, 0.028 * sc, 5);
  rod(tail, skin, [0, 0.24 * sc, -0.24 * sc], [0, 0.48 * sc, -0.04 * sc], 0.028 * sc, 0.022 * sc, 5);
  rod(tail, venom, [0, 0.48 * sc, -0.04 * sc], [0, 0.42 * sc, 0.24 * sc], 0.03 * sc, 0.006 * sc, 5);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.08 * sc, 0, 0]);
    rod(leg, skinDark, [0, 0, 0], [0, -0.34 * sc, 0], 0.044 * sc, 0.03 * sc, 5);
    return { s, leg };
  });

  const arms = SIDES.map((s) => {
    const arm = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.14 * sc, 0.24 * sc, 0.02 * sc]);
    rod(arm, skin, [0, 0, 0], [s * 0.05 * sc, -0.16 * sc, 0.12 * sc], 0.036 * sc, 0.026 * sc, 5);
    return { s, arm };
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

    const hover = idle ? sin(u) * 0.03 * sc : walk ? sin(u * 2) * 0.04 * sc : 0;
    body.position.set(0, bodyY * (1 - 0.68 * fall) + hover, strike * 0.26 * sc - load * 0.08 * sc - flinch * 0.08 * sc);
    body.rotation.set(0.08 + (walk ? 0.2 : 0) + strike * 0.24 - load * 0.16 - flinch * 0.24 + fall * 1.38, 0, fall * 0.14);
    body.scale.set(1, 1 - 0.42 * fall, 1);

    tail.rotation.set(strike * 0.55 - load * 0.35 + (idle ? sin(u) * 0.12 : 0) + fall * 0.35, 0, fall * 1.4);
    const flap = idle ? sin(u * 2) * 0.45 : walk ? sin(u * 2) * 0.6 : strike ? -0.4 : 0.3;
    for (const wg of wings) wg.w.rotation.set(fall * 0.5, wg.s * (-0.25 + flap - fall * 0.4), wg.s * (0.12 + flap * 0.25 - fall * 0.7));
    for (const l of legs) l.leg.rotation.set(0.18 + (walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.24 : 0), 0, 0);
    for (const a of arms) a.arm.rotation.set(load * 0.5 - strike * 0.9, a.s * -strike * 0.2, a.s * 0.12);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 8. LANTERN ARCHON — Hovering radiant golden-white orb of celestial light with concentric gilded rings & light ray beam!
function buildLanternArchon(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const coreLight = lit(0xfffbe0);
  const gold = lit(0xffd24d);
  const ringCol = 0xe6b83c;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.46, 0]);

  // Brilliant celestial glowing orb core!
  const orb = joint(body, "Orb", [0, 0, 0]);
  rock(orb, coreLight, [0, 0, 0], [0.22, 0.22, 0.22], [0, 0, 0], true);

  // Two concentric celestial rotating golden halo-rings!
  const ring1 = joint(body, "Ring1", [0, 0, 0]);
  const ring2 = joint(body, "Ring2", [0, 0, 0]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 2 * PI;
    rock(ring1, ringCol, [sin(a) * 0.32, cos(a) * 0.32, 0], [0.045, 0.045, 0.028], [0, 0, -a], true);
    rock(ring2, gold, [sin(a) * 0.3, 0, cos(a) * 0.3], [0.04, 0.025, 0.04], [0, a, 0], true);
  }

  // Radiant golden Light Ray shooting straight forward on Attack!
  const ray = joint(body, "LightRay", [0, 0, 0.2]);
  rod(ray, coreLight, [0, 0, 0], [0, 0, 0.24], 0.045, 0.014, 6);

  // Faint ground-contact tether mote so Idle min.y stays anchored cleanly near 0!
  const baseGlow = joint(root, "BaseGlow", [0, 0.02, 0]);
  rock(baseGlow, gold, [0, 0, 0], [0.14, 0.02, 0.14], [0, 0, 0], true);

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

    const bob = idle ? sin(u) * 0.04 : walk ? sin(u * 2) * 0.05 : 0;
    body.position.set(0, 0.46 * (1 - 0.78 * fall) + bob, strike * 0.22 - load * 0.08 - flinch * 0.1);
    body.scale.set(1 - 0.35 * fall, 1 - 0.72 * fall, 1 - 0.35 * fall);

    ring1.rotation.set(0.35, u * 0.5, u);
    ring2.rotation.set(u * 0.5, u, 0.3);
    orb.scale.setScalar(1 + strike * 0.18 - load * 0.12 + (idle ? sin(u * 2) * 0.05 : 0));
    ray.scale.set(1 + strike * 0.6, 1 + strike * 0.6, 0.04 + strike * 2.5);
    baseGlow.scale.setScalar(1 - 0.5 * fall);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 10. LILLEND — Celestial muse-serpent with coiled emerald-gold tail, radiant maiden torso, huge iridescent wings, harp & sword!
function buildLillend(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.42;
  const skin = 0xf2dfc8;
  const scaleA = 0x24825c;
  const scaleB = 0xd9b343;
  const wingA = 0x269973;
  const wingB = 0x3b7ec7;
  const wingC = 0xe8c44a;
  const hair = 0xc94228;
  const blade = 0xe8f4ff;
  const eye = lit(0x69f7b8);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.14 * sc, 0]);

  // Coiled emerald-and-gold celestial serpent lower body!
  const tailBase = joint(body, "TailBase", [0, 0, 0]);
  const pts: [number, number, number][] = [
    [0, 0.22, 0.04],
    [0.18, 0.11, 0.12],
    [0.24, 0.08, -0.1],
    [0.02, 0.07, -0.26],
    [-0.22, 0.07, -0.14],
    [-0.24, 0.06, 0.08],
    [-0.12, 0.05, 0.24],
  ];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    rod(tailBase, i % 2 === 0 ? scaleA : scaleB, [a[0] * sc, a[1] * sc, a[2] * sc], [b[0] * sc, b[1] * sc, b[2] * sc], (0.14 - i * 0.015) * sc, (0.125 - i * 0.016) * sc, 7);
  }

  // Radiant celestial maiden torso rising from emerald coils
  const torso = joint(body, "Torso", [0, 0.22 * sc, 0.02 * sc]);
  rod(torso, scaleA, [0, 0, 0], [0, 0.2 * sc, 0.02 * sc], 0.14 * sc, 0.11 * sc, 8);
  rod(torso, skin, [0, 0.18 * sc, 0.02 * sc], [0, 0.42 * sc, 0.03 * sc], 0.11 * sc, 0.14 * sc, 8);
  rock(torso, scaleB, [0, 0.2 * sc, 0.02 * sc], [0.14 * sc, 0.04 * sc, 0.12 * sc], [0, 0, 0], true);

  // Huge iridescent feathered celestial wings!
  const wings = SIDES.map((s) => {
    const w = joint(torso, s < 0 ? "WingR" : "WingL", [s * 0.12 * sc, 0.34 * sc, -0.08 * sc]);
    rod(w, wingA, [0, 0, 0], [s * 0.46 * sc, 0.32 * sc, -0.06 * sc], 0.04 * sc, 0.024 * sc, 6);
    rock(w, wingA, [s * 0.28 * sc, 0.18 * sc, -0.08 * sc], [0.26 * sc, 0.18 * sc, 0.03 * sc], [0, 0, s * 0.32], true);
    rock(w, wingB, [s * 0.54 * sc, 0.16 * sc, -0.1 * sc], [0.24 * sc, 0.16 * sc, 0.026 * sc], [0, 0, s * -0.1], true);
    rock(w, wingC, [s * 0.68 * sc, 0.06 * sc, -0.12 * sc], [0.16 * sc, 0.12 * sc, 0.022 * sc], [0, 0, s * -0.25], true);
    return { s, w };
  });

  const head = joint(torso, "Head", [0, 0.45 * sc, 0.03 * sc]);
  rock(head, skin, [0, 0.1 * sc, 0.01 * sc], [0.095 * sc, 0.105 * sc, 0.095 * sc], [0, 0, 0], true);
  rock(head, hair, [0, 0.14 * sc, -0.04 * sc], [0.115 * sc, 0.115 * sc, 0.115 * sc], [0, 0, 0], true);
  rock(head, hair, [0, 0.0, -0.09 * sc], [0.12 * sc, 0.18 * sc, 0.065 * sc], [0.15, 0, 0], true);
  for (const s of SIDES) rock(head, eye, [s * 0.04 * sc, 0.115 * sc, 0.095 * sc], [0.02 * sc, 0.015 * sc, 0.012 * sc], [0, 0, 0], true);

  // Right arm: gleaming short sword; Left arm: golden muse harp!
  const armR = joint(torso, "ArmR", [-0.16 * sc, 0.36 * sc, 0.02 * sc]);
  rod(armR, skin, [0, 0, 0], [-0.04 * sc, -0.18 * sc, 0.09 * sc], 0.04 * sc, 0.032 * sc, 6);
  const foreR = joint(armR, "ForeR", [-0.04 * sc, -0.18 * sc, 0.09 * sc]);
  rod(foreR, skin, [0, 0, 0], [0.02 * sc, -0.05 * sc, 0.16 * sc], 0.032 * sc, 0.026 * sc, 6);
  rod(foreR, scaleB, [0.02 * sc, -0.05 * sc, 0.14 * sc], [0.02 * sc, -0.05 * sc, 0.24 * sc], 0.02 * sc, 0.02 * sc, 5);
  rod(foreR, blade, [0.02 * sc, -0.05 * sc, 0.24 * sc], [0.02 * sc, 0.0, 0.62 * sc], 0.026 * sc, 0.005 * sc, 5);

  const armL = joint(torso, "ArmL", [0.16 * sc, 0.36 * sc, 0.02 * sc]);
  rod(armL, skin, [0, 0, 0], [0.05 * sc, -0.18 * sc, 0.1 * sc], 0.04 * sc, 0.032 * sc, 6);
  // Golden celestial harp!
  rock(armL, scaleB, [0.08 * sc, -0.14 * sc, 0.18 * sc], [0.03 * sc, 0.14 * sc, 0.11 * sc], [0, -0.25, 0], true);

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

    body.position.set(0, 0.14 * sc * (1 - 0.4 * fall), strike * 0.28 * sc - load * 0.1 * sc - flinch * 0.08 * sc);
    body.scale.set(1 + 0.12 * fall, 1 - 0.58 * fall, 1 + 0.12 * fall);
    tailBase.rotation.set(0, walk ? sin(u) * 0.24 : idle ? sin(u) * 0.08 : 0, 0);
    torso.rotation.set(strike * 0.28 - load * 0.18 - flinch * 0.22 + fall * 1.15, idle ? sin(u) * 0.08 : -load * 0.25 + strike * 0.22, 0);

    const flap = idle ? sin(u * 2) * 0.36 : walk ? sin(u * 2) * 0.52 : strike ? -0.4 : 0.3;
    for (const wg of wings) wg.w.rotation.set(fall * 0.4, wg.s * (-0.25 + flap - fall * 0.4), wg.s * (0.12 + flap * 0.25 - fall * 0.72));
    armR.rotation.set(load * 0.65 - strike * 0.52 - fall * 1.2, -strike * 0.18, -0.06);
    foreR.rotation.set(-0.18 + load * 0.22 - strike * 0.16, 0, 0);
    armL.rotation.set(idle ? cos(u) * 0.1 : 0, 0, 0.14 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  hellcat: buildHellcat,
  hezrou: buildHezrou,
  "hound-archon": (cue) => buildBeastCelestial(cue, "hound"),
  howler: buildHowler,
  "ice-devil": buildIceDevil,
  imp: buildImp,
  janni: (cue) =>
    buildGenie(cue, {
      scale: 0.96,
      skinCol: 0xc98f5c,
      sashCol: 0x265c9e,
      goldCol: 0xe6b842,
      vortexCol: 0xdbe6f2,
      glowCol: 0xffe47a,
      variant: "janni",
    }),
  "lantern-archon": buildLanternArchon,
  leonal: (cue) => buildBeastCelestial(cue, "leonal"),
  lillend: buildLillend,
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

  for (const token of BESTIARIO_LOTE31_TOKENS) {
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
