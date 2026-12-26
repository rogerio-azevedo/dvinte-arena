import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { buildCouatl } from "./couatl";
import { BESTIARIO_LOTE29_TOKENS } from "../../../lib/minis/bestiario-lote29";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote29/manifest.json");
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
    Walk: 1.0,
    Attack: Number(Math.max(0.84, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.56,
    Death: 1.08,
  });
}

// 1. AZER — Stout brass-skinned fiery elemental dwarf with blazing flame beard/hair & heavy warhammer
function buildAzer(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const brass = 0xb88035;
  const brassDark = 0x7a511e;
  const iron = 0x454a52;
  const flame = lit(0xff7d1a);
  const fireTip = lit(0xffe047);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.34, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.11, 0, 0]);
    rod(leg, brassDark, [0, 0, 0], [0, -0.32, 0], 0.08, 0.072, 6);
    rock(leg, iron, [0, -0.32, 0.04], [0.085, 0.05, 0.12], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, iron, [0, -0.1, 0], [0, 0.08, 0], 0.2, 0.18, 8);
  rod(torso, brass, [0, 0.06, 0], [0, 0.34, 0], 0.18, 0.21, 8);
  rock(torso, iron, [0, 0.08, 0], [0.21, 0.05, 0.17], [0, 0, 0], true);

  const head = joint(torso, "Head", [0, 0.37, 0.02]);
  rock(head, brass, [0, 0.1, 0.01], [0.11, 0.11, 0.11], [0, 0, 0], true);
  // Blazing flame beard + roaring flame mohawk/hair!
  rock(head, flame, [0, -0.02, 0.09], [0.1, 0.13, 0.06], [0.12, 0, 0], true);
  rock(head, fireTip, [0, -0.1, 0.1], [0.07, 0.08, 0.045], [0.15, 0, 0], true);
  for (let i = -2; i <= 2; i++) {
    rod(head, i % 2 === 0 ? fireTip : flame, [i * 0.04, 0.19, -0.01], [i * 0.055, 0.33, -0.06], 0.032, 0.008, 5);
  }
  for (const s of SIDES) rock(head, fireTip, [s * 0.045, 0.12, 0.11], [0.022, 0.016, 0.014], [0, 0, 0], true);

  const armR = joint(torso, "ArmR", [-0.24, 0.3, 0]);
  rod(armR, brass, [0, 0, 0], [-0.05, -0.18, 0.08], 0.068, 0.055, 6);
  const foreR = joint(armR, "ForeR", [-0.05, -0.18, 0.08]);
  rod(foreR, brassDark, [0, 0, 0], [0.02, -0.04, 0.16], 0.055, 0.048, 6);
  // Heavy iron warhammer with glowing molten face!
  rod(foreR, iron, [0.02, -0.04, 0.12], [0.02, 0.14, 0.44], 0.024, 0.022, 5);
  rock(foreR, iron, [0.02, 0.15, 0.46], [0.085, 0.075, 0.13], [0.35, 0, 0], true);
  rock(foreR, flame, [0.02, 0.18, 0.54], [0.07, 0.06, 0.035], [0.35, 0, 0], true);

  const armL = joint(torso, "ArmL", [0.24, 0.3, 0]);
  rod(armL, brass, [0, 0, 0], [0.05, -0.18, 0.08], 0.068, 0.055, 6);
  rock(armL, iron, [0.07, -0.18, 0.14], [0.075, 0.12, 0.04], [0, -0.4, 0], true);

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

    body.position.set(0, 0.34 * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.03 : 0), strike * 0.24 - load * 0.08 - flinch * 0.08);
    body.rotation.set(fall * 1.45, 0, fall * 0.16);
    torso.rotation.set(strike * 0.26 - load * 0.18 - flinch * 0.22, idle ? sin(u) * 0.08 : -load * 0.28 + strike * 0.25, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.42 : 0, 0, 0);
    armR.rotation.set(load * 0.85 - strike * 0.95 + (walk ? -sin(u) * 0.35 : 0) - fall * 1.4, -strike * 0.18, -0.06 - fall * 0.4);
    foreR.rotation.set(-0.2 + load * 0.3 - strike * 0.18, 0, 0);
    armL.rotation.set((walk ? sin(u) * 0.35 : 0) + (idle ? cos(u) * 0.08 : 0), 0, 0.12 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2, 3, 4. BABAU, BARBED DEVIL, BEARDED DEVIL — Distinct gaunt/spined/glaive-wielding bipedal fiends
function buildBipedFiend(impactCueMs: number, variant: "babau" | "barbed" | "bearded") {
  const { rock, rod, lit, finish } = sculpt();
  const isBabau = variant === "babau";
  const isBarbed = variant === "barbed";
  const isBearded = variant === "bearded";
  const skin = isBabau ? 0x1a1c24 : isBarbed ? 0x8c1e1e : 0xa62d26;
  const skinDark = isBabau ? 0x0f1117 : isBarbed ? 0x451214 : 0x5c1917;
  const accent = isBabau ? 0x404654 : isBarbed ? 0xd9cdb2 : 0x424852;
  const eye = lit(isBabau ? 0xff2938 : isBarbed ? 0xffe042 : 0xffaa29);
  const wMul = isBabau ? 0.82 : 1.05;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.48, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.1, 0, 0]);
    rod(leg, skinDark, [0, 0, 0], [0, -0.24, 0.06], 0.062 * wMul, 0.048 * wMul, 6);
    rod(leg, skin, [0, -0.24, 0.06], [0, -0.46, 0.01], 0.046 * wMul, 0.036 * wMul, 6);
    rock(leg, accent, [0, -0.46, 0.06], [0.055, 0.032, 0.1], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, skin, [0, -0.04, 0], [0, 0.38, 0.04], 0.13 * wMul, 0.17 * wMul, 8);
  if (isBarbed) {
    // Wicked bone-steel barbs bristling from chest, shoulders & spine!
    for (const s of SIDES) {
      rod(torso, accent, [s * 0.17, 0.34, 0.02], [s * 0.34, 0.48, -0.02], 0.026, 0.005, 4);
      rod(torso, accent, [s * 0.14, 0.22, 0.12], [s * 0.24, 0.28, 0.24], 0.02, 0.004, 4);
    }
    for (const sy of [0.14, 0.26, 0.36]) {
      rod(torso, accent, [0, sy, -0.1], [0, sy + 0.08, -0.28], 0.024, 0.005, 4);
    }
  } else if (isBearded) {
    for (const s of SIDES) {
      rock(torso, accent, [s * 0.2, 0.35, 0.03], [0.095, 0.06, 0.09], [0, 0, s * -0.25], true);
    }
    rock(torso, accent, [0, 0.06, 0.02], [0.16, 0.045, 0.14], [0, 0, 0], true);
  }

  // Fiendish head + iconic variant signature (Babau back-horn, Barbed spiked crest, Bearded writhing snake-beard!)
  const head = joint(torso, "Head", [0, 0.42, 0.06]);
  rock(head, skin, [0, 0.1, 0.02], [0.095 * wMul, 0.115, 0.11], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.042, 0.12, 0.11], [0.024, 0.016, 0.014], [0, 0, 0], true);
    rod(head, skinDark, [s * 0.08, 0.11, 0], [s * 0.18, 0.16, -0.05], 0.025, 0.006, 4);
  }
  if (isBabau) {
    // Iconic sweeping curved back-of-skull horn!
    rod(head, skinDark, [0, 0.16, -0.02], [0, 0.34, -0.26], 0.045, 0.012, 6);
    rod(head, accent, [0, 0.34, -0.26], [0, 0.42, -0.4], 0.014, 0.005, 5);
  } else if (isBarbed) {
    for (const s of SIDES) rod(head, accent, [s * 0.06, 0.19, 0], [s * 0.14, 0.34, -0.08], 0.024, 0.005, 4);
    rod(head, accent, [0, 0.2, -0.02], [0, 0.36, -0.14], 0.026, 0.005, 4);
  } else if (isBearded) {
    // Iconic writhing spiky devil-beard hanging down chest!
    for (let i = -2; i <= 2; i++) {
      rod(head, 0x3b1719, [i * 0.032, 0.02, 0.09], [i * 0.055, -0.22 - (i % 2 === 0 ? 0.05 : 0), 0.13], 0.022, 0.006, 4);
    }
  }

  // Barbed/fiend tail
  const tail = joint(body, "Tail", [0, 0.04, -0.12]);
  rod(tail, skinDark, [0, 0, 0], [0, -0.04, -0.34], 0.038, 0.02, 5);
  if (isBarbed) {
    rod(tail, accent, [0, -0.04, -0.34], [0, 0.12, -0.48], 0.024, 0.006, 5);
  }

  // Arms — claws for Babau/Barbed, long serrated infernal Glaive for Bearded!
  const armR = joint(torso, "ArmR", [-0.19 * wMul, 0.34, 0.04]);
  rod(armR, skin, [0, 0, 0], [-0.05, -0.2, 0.09], 0.048 * wMul, 0.038 * wMul, 6);
  const foreR = joint(armR, "ForeR", [-0.05, -0.2, 0.09]);
  rod(foreR, skinDark, [0, 0, 0], [0.01, -0.05, 0.18], 0.04 * wMul, 0.032 * wMul, 6);
  if (isBearded) {
    // Long serrated infernal saw-glaive!
    rod(foreR, 0x2b2426, [0.01, -0.05, -0.34], [0.01, -0.02, 0.56], 0.02, 0.02, 5);
    rock(foreR, 0xb8bec7, [0.01, 0.01, 0.72], [0.022, 0.065, 0.22], [0, 0, 0], true);
    rock(foreR, 0xd43b2c, [0.01, 0.05, 0.74], [0.014, 0.025, 0.18], [0, 0, 0], true);
  } else {
    for (const ci of [-1, 0, 1]) {
      rod(foreR, accent, [ci * 0.022, -0.05, 0.18], [ci * 0.026, -0.07, 0.32], 0.013, 0.004, 4);
    }
  }

  const armL = joint(torso, "ArmL", [0.19 * wMul, 0.34, 0.04]);
  rod(armL, skin, [0, 0, 0], [0.05, -0.2, 0.09], 0.048 * wMul, 0.038 * wMul, 6);
  rod(armL, skinDark, [0.05, -0.2, 0.09], [0.04, -0.24, 0.25], 0.038 * wMul, 0.03 * wMul, 6);
  for (const ci of [-1, 0, 1]) {
    rod(armL, accent, [0.04 + ci * 0.02, -0.24, 0.25], [0.04 + ci * 0.024, -0.26, 0.37], 0.012, 0.004, 4);
  }

  finish();
  optimizeBipedGeometry(root);
  if (isBabau) {
    root.traverse((obj) => {
      if (obj instanceof T.Mesh && obj.material instanceof T.MeshStandardMaterial) {
        obj.material.roughness = 0.16;
        obj.material.metalness = 0.25;
      }
    });
  }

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

    body.position.set(0, 0.48 * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.035 : 0), strike * 0.28 - load * 0.1 - flinch * 0.08);
    body.rotation.set(0.08 + fall * 1.42, 0, fall * 0.14);
    body.scale.set(1, 1 - 0.34 * fall, 1);
    torso.rotation.set(strike * 0.28 - load * 0.18 - flinch * 0.24, idle ? sin(u) * 0.08 : -load * 0.25 + strike * 0.22, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.44 : 0, 0, 0);
    armR.rotation.set(load * 0.65 - strike * 0.92 + (walk ? -sin(u) * 0.36 : 0) - fall * 1.45, -strike * 0.18, -0.08 - fall * 0.35);
    foreR.rotation.set(-0.2 + load * 0.25 - strike * 0.18, 0, 0);
    armL.rotation.set((walk ? sin(u) * 0.36 : 0) + load * 0.4 - strike * 0.75 - fall * 1.2, strike * 0.2, 0.12 + fall * 0.3);
    tail.rotation.set((idle ? sin(u) * 0.18 : 0) + strike * 0.3 + fall * 1.35, idle ? cos(u) * 0.2 : 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 5. BEBILITH — Colossal obsidian-crimson abyssal demon-spider with 6 legs & 2 towering impaling scythe forelegs
function buildBebilith(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.65;
  const carapace = 0x22182b;
  const crimson = 0x952338;
  const spike = 0xc9b99e;
  const eye = lit(0xff2e38);
  const venom = lit(0x88ff38);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.44 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Huge bulbous spiked demonic abdomen + armored cephalothorax
  rock(body, carapace, [0, 0.26 * sc, -0.44 * sc], [0.42 * sc, 0.34 * sc, 0.48 * sc], [0.16, 0, 0], true);
  rock(body, crimson, [0, 0.42 * sc, -0.46 * sc], [0.24 * sc, 0.16 * sc, 0.34 * sc], [0.16, 0, 0], true);
  for (const s of SIDES) {
    rod(body, spike, [s * 0.28 * sc, 0.44 * sc, -0.42 * sc], [s * 0.42 * sc, 0.64 * sc, -0.52 * sc], 0.045 * sc, 0.01 * sc, 5);
  }
  rock(body, carapace, [0, 0.14 * sc, 0.14 * sc], [0.3 * sc, 0.22 * sc, 0.32 * sc], [0, 0, 0], true);

  // Demonic arachnid head with 6 glowing crimson eyes & dripping venomous fangs
  for (const s of SIDES) {
    rock(body, eye, [s * 0.1 * sc, 0.22 * sc, 0.42 * sc], [0.042 * sc, 0.036 * sc, 0.03 * sc], [0, 0, 0], true);
    rock(body, eye, [s * 0.18 * sc, 0.2 * sc, 0.36 * sc], [0.03 * sc, 0.026 * sc, 0.024 * sc], [0, 0, 0], true);
    rod(body, venom, [s * 0.11 * sc, 0.06 * sc, 0.44 * sc], [s * 0.07 * sc, -0.06 * sc, 0.56 * sc], 0.036 * sc, 0.008 * sc, 5);
  }

  // Paired chelicerae close on the bite cue. The scythes frame the mouth.
  const jaws = SIDES.map(s => {
    const claw = joint(body, s < 0 ? "MandibleR" : "MandibleL", [s*.237,.137,.683]);
    rock(claw, crimson, [0,0,.066],[.118,.133,.14],[0,0,0],true);
    rod(claw, spike, [0,0,.105],[s*.037,-.14,.245],.077,.044,6);
    rod(claw, spike, [s*.037,-.14,.245],[-s*.081,-.196,.291],.047,.002,6);
    rod(body, crimson, [s*.048,.427,.685],[s*.315,.515,.472],.039,.085,6);
    rock(body, eye, [s*.087,.465,.596],[.041,.042,.045]);
    for(let i=0;i<3;i++) {
      const z = -.38 - i*.338;
      rock(body, i===1 ? 0x61304a : 0x422040, [s*.39,.653,z],[.262,.238,.315],[.1,0,-s*.45]);
      rod(body, crimson,[s*.044,.994,z],[s*.475,.84,z-.137],.068,.024,5);
      rod(body, spike,[s*.442,.762,z],[s*.665,.952,z-.117],.071,.002,5);
    }
    return {claw,s};
  });

  // 2 towering scythe-like front impaling forelegs!
  const scythes = SIDES.map((s) => {
    const scy = joint(body, s < 0 ? "ScytheR" : "ScytheL", [s * 0.26 * sc, 0.18 * sc, 0.34 * sc]);
    rod(scy, crimson, [0, 0, 0], [s * 0.22 * sc, 0.34 * sc, 0.26 * sc], 0.075 * sc, 0.055 * sc, 6);
    rod(scy, spike, [s * 0.22 * sc, 0.34 * sc, 0.26 * sc], [s * 0.08 * sc, 0.06 * sc, 0.68 * sc], 0.055 * sc, 0.01 * sc, 5);
    rock(scy, carapace,[s*.355,.549,.428],[.145,.153,.157]);
    rod(scy,crimson,[s*.344,.539,.432],[s*.464,.803,.397],.089,.003,5);
    for(let j=0;j<3;j++) {
      const x = s*(.316-j*.044), y=.465-j*.088, z=.552+j*.132;
      rod(scy,spike,[x,y,z],[x-s*.108,y-.046,z-.015],.043,.003,5);
    }
    return { s, scy };
  });

  // 6 heavy spider walking legs
  const legs: Array<{ s: number; idx: number; leg: T.Group }> = [];
  for (let idx = 0; idx < 3; idx++) {
    const z = (0.14 - idx * 0.26) * sc;
    for (const s of SIDES) {
      const leg = joint(body, `SpiderLeg_${s < 0 ? "R" : "L"}_${idx}`, [s * 0.26 * sc, 0.06 * sc, z]);
      rod(leg, carapace, [0, 0, 0], [s * 0.38 * sc, 0.2 * sc, 0.04 * sc], 0.065 * sc, 0.048 * sc, 5);
      rod(leg, crimson, [s * 0.38 * sc, 0.2 * sc, 0.04 * sc], [s * 0.54 * sc, -0.42 * sc, 0.08 * sc], 0.048 * sc, 0.02 * sc, 5);
      rock(leg, 0x542844,[s*.62,.33,.068],[.128,.137,.112]);
      rod(leg,spike,[s*.62,.34,.07],[s*.744,.521,.031],.056,.004,5);
      rod(leg,carapace,[s*.72,-.04,.088],[s*.863,-.623,.123],.089,.033,6);
      legs.push({ s, idx, leg });
    }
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

    body.position.set(0, bodyY * (1 - 0.62 * fall) + (walk ? Math.abs(sin(u)) * 0.04 * sc : 0), strike * 0.28 * sc - load * 0.1 * sc - flinch * 0.1 * sc);
    body.rotation.set(strike * 0.18 - load * 0.22 - flinch * 0.22 + fall * 0.12, 0, fall * 0.12);
    body.scale.set(1 + 0.14 * fall, 1 - 0.6 * fall, 1 + 0.14 * fall);

    for(const {claw,s} of jaws) {
      claw.rotation.y = s*(.21 + load*.69 - strike*.62);
      claw.rotation.x = .15 - strike*.29 + fall*.38;
    }
    for (const scy of scythes) {
      scy.scy.rotation.set(-load * 0.65 + strike * 0.62 + (idle ? sin(u + scy.s) * 0.12 : 0) + fall * 0.45, scy.s * (0.14 - strike * 0.3), 0);
    }
    for (const l of legs) {
      const ph = l.idx * 2.1 + (l.s < 0 ? 0 : PI);
      l.leg.rotation.set(walk ? sin(u + ph) * 0.28 : 0, 0, l.s * fall * 0.6);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 6. BONE DEVIL (OSYLUTH) — Tall emaciated skeletal-insectoid devil with arched bone-scorpion stinger tail!
function buildBoneDevil(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.48;
  const bone = 0xdad2be;
  const dryHide = 0x6e6254;
  const darkJoint = 0x3b322b;
  const eye = lit(0xff4229);
  const venom = lit(0xa8ff38);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.52 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.1 * sc, 0, 0]);
    rod(leg, bone, [0, 0, 0], [0, -0.26 * sc, 0.06 * sc], 0.048 * sc, 0.036 * sc, 6);
    rod(leg, dryHide, [0, -0.26 * sc, 0.06 * sc], [0, -0.5 * sc, 0], 0.036 * sc, 0.028 * sc, 6);
    rock(leg, bone, [0, -0.5 * sc, 0.06 * sc], [0.055 * sc, 0.03 * sc, 0.1 * sc], [0, 0, 0], true);
    return { s, leg };
  });

  // Emaciated skeletal ribcage torso + parchment hide
  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, dryHide, [0, 0, 0], [0, 0.42 * sc, 0.04 * sc], 0.095 * sc, 0.135 * sc, 7);
  for (const ry of [0.14, 0.24, 0.34]) {
    rock(torso, bone, [0, ry * sc, 0.05 * sc], [0.16 * sc, 0.032 * sc, 0.12 * sc], [0, 0, 0], true);
  }

  // Horned skeletal devil skull
  const head = joint(torso, "Head", [0, 0.45 * sc, 0.06 * sc]);
  rock(head, bone, [0, 0.1 * sc, 0.03 * sc], [0.095 * sc, 0.12 * sc, 0.12 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.042 * sc, 0.12 * sc, 0.13 * sc], [0.024 * sc, 0.02 * sc, 0.016 * sc], [0, 0, 0], true);
    rod(head, bone, [s * 0.06 * sc, 0.18 * sc, 0], [s * 0.16 * sc, 0.34 * sc, -0.1 * sc], 0.026 * sc, 0.006 * sc, 5);
  }

  // Iconic arched segmented bone-scorpion tail towering over head!
  const tail = joint(torso, "ScorpionTail", [0, 0.04 * sc, -0.1 * sc]);
  rod(tail, bone, [0, 0, 0], [0, 0.24 * sc, -0.26 * sc], 0.055 * sc, 0.045 * sc, 6);
  rod(tail, darkJoint, [0, 0.24 * sc, -0.26 * sc], [0, 0.56 * sc, -0.22 * sc], 0.045 * sc, 0.038 * sc, 6);
  const stinger = joint(tail, "Stinger", [0, 0.56 * sc, -0.22 * sc]);
  rod(stinger, bone, [0, 0, 0], [0, 0.22 * sc, 0.18 * sc], 0.042 * sc, 0.032 * sc, 6);
  rod(stinger, venom, [0, 0.22 * sc, 0.18 * sc], [0, 0.12 * sc, 0.42 * sc], 0.03 * sc, 0.006 * sc, 5);

  // Long skeletal clawed arms
  const arms = SIDES.map((s) => {
    const arm = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.18 * sc, 0.38 * sc, 0.04 * sc]);
    rod(arm, bone, [0, 0, 0], [s * 0.05 * sc, -0.22 * sc, 0.1 * sc], 0.04 * sc, 0.032 * sc, 6);
    rod(arm, dryHide, [s * 0.05 * sc, -0.22 * sc, 0.1 * sc], [s * 0.02 * sc, -0.28 * sc, 0.28 * sc], 0.032 * sc, 0.024 * sc, 6);
    for (const ci of [-1, 0, 1]) {
      rod(arm, bone, [s * 0.02 * sc + ci * 0.02 * sc, -0.28 * sc, 0.28 * sc], [s * 0.02 * sc + ci * 0.024 * sc, -0.3 * sc, 0.4 * sc], 0.012 * sc, 0.004 * sc, 4);
    }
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

    body.position.set(0, bodyY * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.035 * sc : 0), strike * 0.26 * sc - load * 0.08 * sc - flinch * 0.08 * sc);
    body.rotation.set(0.06 + fall * 1.44, 0, fall * 0.14);
    body.scale.set(1, 1 - 0.36 * fall, 1);
    torso.rotation.set(strike * 0.32 - load * 0.2 - flinch * 0.24, idle ? sin(u) * 0.08 : 0, 0);
    tail.rotation.set(strike * 0.45 - load * 0.35 + (idle ? sin(u) * 0.1 : 0) + fall * 0.35, 0, fall * 1.48);
    stinger.rotation.set(strike * 0.55 - load * 0.3 + fall * 0.6, 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.42 : 0, 0, 0);
    for (const a of arms) a.arm.rotation.set(load * 0.5 - strike * 0.9 + (walk ? -sin(u + (a.s < 0 ? 0 : PI)) * 0.35 : 0) - fall * 1.35, a.s * -strike * 0.2, a.s * (0.1 + fall * 0.3));
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 7. BRALANI — Noble wind-eladrin celestial with silver hair, sky-blue swirling cloak & curved silver scimitar
function buildBralani(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0xebdfd0;
  const tunic = 0xdbe6f2;
  const cloak = 0x3b7ec7;
  const silver = 0xe4eef7;
  const hair = 0xf2f6fa;
  const wind = lit(0x8ae8ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.46, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.085, 0, 0]);
    rod(leg, tunic, [0, 0, 0], [0, -0.44, 0], 0.058, 0.044, 6);
    rock(leg, cloak, [0, -0.44, 0.04], [0.058, 0.036, 0.1], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, tunic, [0, -0.06, 0], [0, 0.36, 0], 0.14, 0.16, 8);
  rock(torso, cloak, [0, 0.08, 0], [0.16, 0.045, 0.14], [0, 0, 0], true);
  // Billowing wind-blown sky-blue celestial cloak
  const cape = joint(torso, "Cape", [0, 0.34, -0.1]);
  rock(cape, cloak, [0, -0.22, -0.08], [0.26, 0.32, 0.04], [0.22, 0, 0], true);
  rock(cape, wind, [0, -0.34, -0.14], [0.22, 0.1, 0.03], [0.3, 0, 0], true);

  const head = joint(torso, "Head", [0, 0.4, 0.01]);
  rock(head, skin, [0, 0.1, 0.01], [0.095, 0.105, 0.095], [0, 0, 0], true);
  rock(head, hair, [0, 0.15, -0.03], [0.115, 0.11, 0.12], [0.12, 0, 0], true);
  rock(head, hair, [0, 0.04, -0.1], [0.12, 0.14, 0.07], [0.25, 0, 0], true);
  for (const s of SIDES) rock(head, wind, [s * 0.038, 0.115, 0.095], [0.02, 0.015, 0.012], [0, 0, 0], true);

  const armR = joint(torso, "ArmR", [-0.18, 0.32, 0]);
  rod(armR, tunic, [0, 0, 0], [-0.04, -0.18, 0.08], 0.045, 0.036, 6);
  const foreR = joint(armR, "ForeR", [-0.04, -0.18, 0.08]);
  rod(foreR, skin, [0, 0, 0], [0.02, -0.06, 0.16], 0.036, 0.03, 6);
  // Curved silver eladrin scimitar!
  rod(foreR, silver, [0.02, -0.06, 0.16], [0.02, 0.0, 0.5], 0.024, 0.02, 5);
  rod(foreR, wind, [0.02, 0.0, 0.5], [0.02, 0.1, 0.68], 0.022, 0.004, 5);

  const armL = joint(torso, "ArmL", [0.18, 0.32, 0]);
  rod(armL, tunic, [0, 0, 0], [0.05, -0.2, 0.08], 0.045, 0.036, 6);
  rock(armL, wind, [0.06, -0.22, 0.14], [0.05, 0.05, 0.05], [0, 0, 0], true);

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

    body.position.set(0, 0.46 * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.03 : 0), strike * 0.26 - load * 0.08 - flinch * 0.08);
    body.rotation.set(fall * 1.45, 0, fall * 0.16);
    torso.rotation.set(strike * 0.26 - load * 0.16 - flinch * 0.22, idle ? sin(u) * 0.08 : -load * 0.26 + strike * 0.28, 0);
    cape.rotation.set((idle ? sin(u) * 0.14 : 0) + (walk ? 0.24 : 0) + strike * 0.22, 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.42 : 0, 0, 0);
    armR.rotation.set(load * 0.7 - strike * 0.98 + (walk ? -sin(u) * 0.34 : 0) - fall * 1.45, -strike * 0.22, -0.06 - fall * 0.35);
    foreR.rotation.set(-0.2 + load * 0.25 - strike * 0.18, 0, 0);
    armL.rotation.set((walk ? sin(u) * 0.34 : 0) - strike * 0.3, 0, 0.18 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 8. CEREBRILITH — Hulking psionic abyssal brute with enormous pulsing exposed ridged brain down skull & spine!
function buildCerebrilith(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.48;
  const hide = 0x4a293d;
  const hideDark = 0x2e1726;
  const brain = 0xb8568a;
  const brainGlow = lit(0xf06cd4);
  const fang = 0xede6d5;
  const eye = lit(0x63f5ff);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.44 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.18 * sc, 0, 0]);
    rod(leg, hideDark, [0, 0, 0], [0, -0.42 * sc, 0], 0.1 * sc, 0.085 * sc, 6);
    rock(leg, hide, [0, -0.42 * sc, 0.06 * sc], [0.11 * sc, 0.055 * sc, 0.16 * sc], [0, 0, 0], true);
    return { s, leg };
  });

  // Hulking hunched brute torso + enormous exposed ridged psionic brain crest!
  const torso = joint(body, "Torso", [0, 0, 0]);
  rock(torso, hide, [0, 0.28 * sc, 0.04 * sc], [0.28 * sc, 0.32 * sc, 0.24 * sc], [0.18, 0, 0], true);
  // Exposed brain mass extending from crown down entire hunched back!
  rock(torso, brain, [0, 0.56 * sc, -0.02 * sc], [0.22 * sc, 0.24 * sc, 0.28 * sc], [0.22, 0, 0], true);
  rock(torso, brainGlow, [0, 0.64 * sc, 0.04 * sc], [0.16 * sc, 0.15 * sc, 0.2 * sc], [0.22, 0, 0], true);
  rock(torso, brain, [0, 0.36 * sc, -0.18 * sc], [0.18 * sc, 0.22 * sc, 0.16 * sc], [0.1, 0, 0], true);

  // Brutish demon jaws jutting beneath brain-dome!
  rock(torso, hideDark, [0, 0.4 * sc, 0.22 * sc], [0.15 * sc, 0.12 * sc, 0.14 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(torso, eye, [s * 0.08 * sc, 0.46 * sc, 0.32 * sc], [0.032 * sc, 0.024 * sc, 0.022 * sc], [0, 0, 0], true);
    rod(torso, fang, [s * 0.06 * sc, 0.36 * sc, 0.33 * sc], [s * 0.055 * sc, 0.3 * sc, 0.34 * sc], 0.02 * sc, 0.005 * sc, 4);
  }
  const jaw = joint(torso, "Jaw", [0, 0.32 * sc, 0.22 * sc]);
  rock(jaw, hide, [0, -0.04 * sc, 0.1 * sc], [0.13 * sc, 0.055 * sc, 0.12 * sc], [0, 0, 0], true);

  // Heavy gorilla-like clawed slam arms
  const arms = SIDES.map((s) => {
    const arm = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.3 * sc, 0.42 * sc, 0.06 * sc]);
    rod(arm, hide, [0, 0, 0], [s * 0.08 * sc, -0.26 * sc, 0.12 * sc], 0.095 * sc, 0.082 * sc, 6);
    rod(arm, hideDark, [s * 0.08 * sc, -0.26 * sc, 0.12 * sc], [s * 0.06 * sc, -0.34 * sc, 0.32 * sc], 0.085 * sc, 0.075 * sc, 6);
    for (const ci of [-1, 0, 1]) {
      rod(arm, fang, [s * 0.06 * sc + ci * 0.03 * sc, -0.34 * sc, 0.32 * sc], [s * 0.06 * sc + ci * 0.036 * sc, -0.38 * sc, 0.44 * sc], 0.018 * sc, 0.005 * sc, 4);
    }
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

    body.position.set(0, bodyY * (1 - 0.68 * fall) + (walk ? Math.abs(sin(u)) * 0.04 * sc : 0), strike * 0.28 * sc - load * 0.1 * sc - flinch * 0.1 * sc);
    body.rotation.set(fall * 1.28, 0, fall * 0.18);
    body.scale.set(1, 1 - 0.32 * fall, 1);
    torso.rotation.set(strike * 0.3 - load * 0.18 - flinch * 0.24, idle ? sin(u) * 0.08 : 0, 0);
    jaw.rotation.set(0.14 + (idle ? sin(u * 2) * 0.08 : 0) + load * 0.45 + strike * 0.55, 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.4 : 0, 0, 0);
    for (const a of arms) a.arm.rotation.set(load * 0.65 - strike * 0.95 + (walk ? -sin(u + (a.s < 0 ? 0 : PI)) * 0.35 : 0), a.s * -strike * 0.2, a.s * (0.1 + fall * 0.35));
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 9. CHAOS BEAST — Shifting polychromatic Limbo abomination with morphing asymmetrical claws, tentacles & mismatched eyes!
function buildChaosBeast(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const mag = 0x8f2975;
  const teal = 0x268a84;
  const amber = 0xc96c24;
  const lime = 0x5c8f29;
  const eye1 = lit(0x69f7ff);
  const eye2 = lit(0xffe847);
  const eye3 = lit(0xff42b8);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.3, 0]);

  // Asymmetric writhing polychromatic Limbo mass!
  const core = joint(body, "Core", [0, 0, 0]);
  rock(core, mag, [0, 0.34, 0], [0.28, 0.32, 0.26], [0.1, 0.2, 0], true);
  rock(core, teal, [-0.16, 0.48, 0.08], [0.18, 0.2, 0.18], [0.3, 0.4, 0.2], true);
  rock(core, amber, [0.18, 0.28, -0.06], [0.2, 0.18, 0.2], [-0.2, 0.3, 0], true);
  rock(core, lime, [0.06, 0.56, -0.08], [0.16, 0.16, 0.16], [0.2, -0.3, 0.2], true);
  // Mismatched glowing eyes & erratic maw
  rock(core, eye1, [-0.14, 0.52, 0.24], [0.055, 0.045, 0.04], [0, 0, 0], true);
  rock(core, eye2, [0.1, 0.42, 0.25], [0.04, 0.04, 0.035], [0, 0, 0], true);
  rock(core, eye3, [0.02, 0.62, 0.12], [0.035, 0.035, 0.03], [0, 0, 0], true);

  // Asymmetric morphing legs (one thick stump, one insectoid, one tentacle!)
  const legs = [
    { name: "LegA", x: -0.18, z: 0.08, c: teal, ph: 0 },
    { name: "LegB", x: 0.18, z: 0.06, c: mag, ph: PI },
    { name: "LegC", x: 0, z: -0.2, c: amber, ph: PI * 0.5 },
  ].map((d) => {
    const lg = joint(body, d.name, [d.x, 0.06, d.z]);
    rod(lg, d.c, [0, 0, 0], [d.x * 0.4, -0.34, d.z * 0.4], 0.085, 0.055, 6);
    return { ...d, lg };
  });

  // Asymmetric chaotic claw-arm + whipping tentacle-arm!
  const armR = joint(core, "ClawArm", [-0.26, 0.44, 0.06]);
  rod(armR, amber, [0, 0, 0], [-0.1, -0.1, 0.24], 0.075, 0.055, 6);
  for (const ci of [-1, 0, 1]) rod(armR, eye2, [-0.1 + ci * 0.035, -0.1, 0.24], [-0.1 + ci * 0.045, -0.12, 0.42], 0.02, 0.005, 4);

  const armL = joint(core, "TentArm", [0.26, 0.42, 0.04]);
  rod(armL, teal, [0, 0, 0], [0.14, 0.06, 0.22], 0.06, 0.042, 6);
  rod(armL, lime, [0.14, 0.06, 0.22], [0.06, -0.06, 0.48], 0.04, 0.016, 5);
  rock(armL, eye3, [0.06, -0.06, 0.5], [0.04, 0.04, 0.04], [0, 0, 0], true);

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

    const morph = idle ? sin(u * 2) * 0.08 : 0;
    body.position.set(0, 0.3 * (1 - 0.6 * fall), strike * 0.28 - load * 0.1 - flinch * 0.08);
    body.scale.set(1 + morph + 0.25 * fall, 1 - morph * 0.7 - 0.64 * fall, 1 - morph * 0.5 + 0.25 * fall);
    core.rotation.set(strike * 0.32 - load * 0.2 - flinch * 0.24, idle ? sin(u) * 0.18 : 0, idle ? cos(u) * 0.12 : 0);
    armR.rotation.set(load * 0.6 - strike * 0.85 + (idle ? sin(u) * 0.2 : 0), -strike * 0.25, 0);
    armL.rotation.set(load * 0.4 - strike * 0.75 + (idle ? cos(u * 2) * 0.25 : 0), strike * 0.25, 0);
    for (const l of legs) l.lg.rotation.set(walk ? sin(u + l.ph) * 0.38 : 0, 0, 0);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  azer: buildAzer,
  babau: (cue) => buildBipedFiend(cue, "babau"),
  "barbed-devil": (cue) => buildBipedFiend(cue, "barbed"),
  "bearded-devil": (cue) => buildBipedFiend(cue, "bearded"),
  bebilith: buildBebilith,
  "bone-devil": buildBoneDevil,
  bralani: buildBralani,
  cerebrilith: buildCerebrilith,
  "chaos-beast": buildChaosBeast,
  couatl: (cue) =>
    buildCouatl(cue, {
      scale: 1.44,
      bodyCol: 0x268a5c,
      bellyCol: 0xe6c75c,
      wingA: 0x2268c7,
      wingB: 0x2eb86b,
      wingC: 0xd93838,
      crestGlow: 0xffe659,
    }),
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

  for (const token of BESTIARIO_LOTE29_TOKENS) {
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
