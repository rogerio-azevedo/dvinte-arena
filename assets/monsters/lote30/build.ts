import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { buildCouatl } from "../lote29/couatl";
import { buildGenie } from "./genie";
import { buildFormian } from "./formian";
import { BESTIARIO_LOTE30_TOKENS } from "../../../lib/minis/bestiario-lote30";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote30/manifest.json");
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

// 3. DRETCH — Squat bloated pot-bellied abyssal lesser demon with hunchback & oversized claws
function buildDretch(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.8;
  const skin = 0xa69b86;
  const wart = 0x736957;
  const maw = 0x3b181b;
  const eye = lit(0xffe042);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.28 * sc, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.14 * sc, 0.02 * sc, 0]);
    rod(leg, wart, [0, 0, 0], [s * 0.02 * sc, -0.26 * sc, 0.02 * sc], 0.08 * sc, 0.068 * sc, 6);
    rock(leg, skin, [s * 0.02 * sc, -0.26 * sc, 0.06 * sc], [0.08 * sc, 0.04 * sc, 0.12 * sc], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rock(torso, skin, [0, 0.24 * sc, 0.04 * sc], [0.28 * sc, 0.26 * sc, 0.26 * sc], [0.16, 0, 0], true);
  rock(torso, wart, [0, 0.36 * sc, -0.1 * sc], [0.22 * sc, 0.18 * sc, 0.18 * sc], [0, 0, 0], true);

  const head = joint(torso, "Head", [0, 0.38 * sc, 0.2 * sc]);
  rock(head, skin, [0, 0.04 * sc, 0.06 * sc], [0.15 * sc, 0.12 * sc, 0.14 * sc], [0, 0, 0], true);
  rock(head, maw, [0, -0.02 * sc, 0.15 * sc], [0.1 * sc, 0.045 * sc, 0.06 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.065 * sc, 0.07 * sc, 0.17 * sc], [0.03 * sc, 0.022 * sc, 0.02 * sc], [0, 0, 0], true);
    rod(head, wart, [s * 0.12 * sc, 0.06 * sc, 0.02 * sc], [s * 0.22 * sc, 0.02 * sc, -0.02 * sc], 0.035 * sc, 0.01 * sc, 4);
  }

  const arms = SIDES.map((s) => {
    const arm = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.26 * sc, 0.3 * sc, 0.08 * sc]);
    rod(arm, skin, [0, 0, 0], [s * 0.08 * sc, -0.22 * sc, 0.12 * sc], 0.072 * sc, 0.056 * sc, 6);
    for (const ci of [-1, 0, 1]) {
      rod(arm, wart, [s * 0.08 * sc + ci * 0.03 * sc, -0.22 * sc, 0.12 * sc], [s * 0.08 * sc + ci * 0.036 * sc, -0.24 * sc, 0.28 * sc], 0.018 * sc, 0.005 * sc, 4);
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

    body.position.set(0, 0.28 * sc * (1 - 0.65 * fall) + (walk ? Math.abs(sin(u)) * 0.03 * sc : 0), strike * 0.24 * sc - load * 0.08 * sc - flinch * 0.06 * sc);
    body.rotation.set(fall * 0.2, 0, fall * 0.16);
    body.scale.set(1 + 0.24 * fall, 1 - 0.64 * fall, 1 + 0.24 * fall);
    torso.rotation.set(strike * 0.26 - load * 0.18 - flinch * 0.24, idle ? sin(u) * 0.08 : 0, walk ? sin(u) * 0.08 : 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.4 : 0, 0, 0);
    for (const a of arms) a.arm.rotation.set(load * 0.65 - strike * 1.05 + (walk ? -sin(u + (a.s < 0 ? 0 : PI)) * 0.34 : 0), a.s * -strike * 0.25, a.s * (0.1 + fall * 0.35));
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 5. ERINYES — Fallen avenging angel devil with huge raven-black feathered wings, crimson-obsidian armor & flaming longsword
function buildErinyes(impactCueMs: number) {
  const { rock, rod, loop, plate, lit, finish } = sculpt();
  const skin = 0xdcc2b0;
  const armor = 0x3e293f;
  const crimson = 0x8c1b26;
  const wingBlk = 0x1a1822;
  const wingTip = 0x88253b;
  const hair = 0x341c27;
  const flame = lit(0xff5a1f);
  const eye = lit(0xff3829);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.48, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.085, 0, 0]);
    rod(leg, armor, [0, 0, 0], [0, -0.45, 0], 0.056, 0.042, 6);
    rock(leg, crimson, [0, -0.45, 0.04], [0.056, 0.036, 0.1], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, crimson, [0, -0.22, 0], [0, 0.08, 0], 0.21, 0.12, 8);
  rod(torso, armor, [0, 0.06, 0], [0, 0.36, 0], 0.12, 0.145, 8);
  rock(torso, crimson, [0, 0.07, 0], [0.14, 0.04, 0.13], [0, 0, 0], true);

  // Huge glossy raven-black fallen-angel wings!
  const wings = SIDES.map((s) => {
    const w = joint(torso, s < 0 ? "WingR" : "WingL", [s * 0.12, 0.3, -0.09]);
    rod(w, wingBlk, [0, 0, 0], [s * 0.44, 0.3, -0.08], 0.04, 0.024, 6);
    // Two ranks of overlapping flight feathers taper towards the wingtips.
    for(let i=0;i<8;i++) {
      const x=.095+i*.055, y=.092+i*.027;
      const dx=.042+.052*i, dy=-.43+.052*i;
      plate(w, i%2 ? 0x322137 : wingBlk, [s*x,y,-.069-i*.006],
        [[-s*.071,0],[s*.032,.062],[s*(dx+.061),dy+.094],[s*dx,dy],[s*(dx-.096),dy+.092]],.024);
      rod(w, i%2 ? wingTip : 0x634156,[s*x,y,-.028-i*.006],[s*(x+dx),y+dy+.052,-.03-i*.006],.018,.002,5);
      rock(w, i%2 ? 0x4d2a46 : 0x261a30,[s*x,y+.014,-.018],[.073,.158,.048],[0,0,s*(.28+i*.103)]);
    }
    return { s, w };
  });

  const head = joint(torso, "Head", [0, 0.4, 0.01]);
  rock(head, skin, [0, 0.1, 0.01], [0.092, 0.105, 0.092], [0, 0, 0], true);
  rock(head, hair, [0, 0.14, -0.04], [0.11, 0.11, 0.11], [0, 0, 0], true);
  rock(head, hair, [0, 0.0, -0.09], [0.12, 0.18, 0.065], [0.16, 0, 0], true);
  for (const s of SIDES) rock(head, eye, [s * 0.038, 0.115, 0.092], [0.02, 0.015, 0.012], [0, 0, 0], true);

  // Flaming infernal longsword!
  const armR = joint(torso, "ArmR", [-0.16, 0.32, 0]);
  rod(armR, skin, [0, 0, 0], [-0.04, -0.18, 0.08], 0.04, 0.032, 6);
  const foreR = joint(armR, "ForeR", [-0.04, -0.18, 0.08]);
  rod(foreR, armor, [0, 0, 0], [0.02, -0.06, 0.16], 0.034, 0.028, 6);
  rod(foreR, armor, [0.02, -0.06, 0.14], [0.02, -0.06, 0.24], 0.02, 0.02, 5);
  rod(foreR, flame, [0.02, -0.06, 0.24], [0.02, 0.02, 0.72], 0.028, 0.005, 5);

  const armL = joint(torso, "ArmL", [0.16, 0.32, 0]);
  rod(armL, skin, [0, 0, 0], [0.05, -0.2, 0.08], 0.04, 0.032, 6);
  rock(armL, crimson, [0.06, -0.22, 0.12], [0.065, 0.065, 0.03], [0, 0, 0], true); // coiled rope of entanglement

  const gold = 0xdc994d;
  head.scale.setScalar(1.28);
  for(const s of SIDES){
    rod(head,hair,[s*.071,.167,.043],[s*.111,-.081,.018],.043,.015);
    rod(head,gold,[0,.159,.112],[s*.102,.195,.042],.015,.009,5);
    rod(head,hair,[s*.011,.127,.099],[s*.067,.146,.076],.008,.012,5);
    rock(head,crimson,[s*.099,.061,.04],[.014,.034,.017]);
    rock(torso,armor,[s*.148,.326,0],[.102,.076,.107],[0,0,s*.21],true);
    rod(torso,gold,[s*.068,.34,.103],[s*.212,.317,.082],.017,.008,6);
    rod(torso,gold,[s*.124,.263,.086],[0,.162,.138],.016,.009,6);
    plate(torso,0x59162f,[0,0,.129],[[s*.09,.055],[s*.132,.001],[s*.17,-.202],[s*.038,-.144]],.024);
  }
  for(const {leg} of legs) {
    rod(leg,armor,[0,-.235,0],[0,-.439,0],.072,.052);
    rod(leg,gold,[0,-.272,0],[0,-.291,0],.073,.072);
  }
  rock(head,crimson,[0,.15,.116],[.018,.028,.014]);
  rock(torso,flame,[0,.262,.137],[.026,.052,.021]);
  rod(torso,gold,[0,.052,0],[0,.096,0],.148,.14);
  rock(foreR,armor,[.02,-.061,.164],[.056,.056,.063]);
  rod(foreR,gold,[-.097,-.06,.225],[.137,-.06,.225],.017,.017);
  rod(foreR,0xffca74,[.02,-.056,.231],[.02,.02,.714],.039,.002,4);
  for(let j=0;j<3;j++)loop(armL,0xbf7538,[.063,-.265,.132+j*.015],.087,.011);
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

    const hover = idle ? sin(u) * 0.035 : walk ? sin(u * 2) * 0.045 : 0;
    body.position.set(0, 0.48 * (1 - 0.72 * fall) + hover, strike * 0.36 - load * 0.08 - flinch * 0.08);
    body.rotation.set(0.06 + (walk ? 0.18 : 0) + strike * 0.22 - load * 0.15 - flinch * 0.24 + fall * 1.44, 0, fall * 0.14);
    body.scale.set(1, 1 - 0.38 * fall, 1);

    const flap = idle ? sin(u * 2) * 0.38 : walk ? sin(u * 2) * 0.54 : strike ? -0.45 : load ? 0.5 : 0;
    for (const wg of wings) wg.w.rotation.set(fall * 0.5, wg.s * (-0.25 + flap - fall * 0.45), wg.s * (0.12 + flap * 0.25 - fall * 0.7));
    for (const l of legs) l.leg.rotation.set(0.14 + (walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.24 : 0), 0, 0);
    armR.rotation.set(load * 0.7 - strike * 0.48 + (idle ? sin(u) * 0.08 : 0) - fall * 1.45, -strike * 0.14, -0.06 - fall * 0.35);
    foreR.rotation.set(-0.2 + load * 0.25 - strike * 0.18, 0, 0);
    armL.rotation.set((idle ? cos(u) * 0.12 : 0) - strike * 0.3, 0, 0.18 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 9. GHAELE — Radiant champion eladrin celestial knight with pearl-gold armor, sun halo & blazing holy greatsword
function buildGhaele(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const pearl = 0xf2f4f8;
  const gold = 0xe6b83c;
  const cloak = 0xebd78a;
  const skin = 0xf0dfc8;
  const halo = lit(0xfff494);
  const holyBlade = lit(0xfff7b8);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.48, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.095, 0, 0]);
    rod(leg, pearl, [0, 0, 0], [0, -0.45, 0], 0.064, 0.05, 6);
    rock(leg, gold, [0, -0.45, 0.04], [0.064, 0.04, 0.11], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, pearl, [0, -0.06, 0], [0, 0.38, 0], 0.15, 0.185, 8);
  rock(torso, gold, [0, 0.08, 0], [0.17, 0.045, 0.15], [0, 0, 0], true);
  for (const s of SIDES) rock(torso, gold, [s * 0.21, 0.36, 0], [0.09, 0.055, 0.09], [0, 0, s * -0.25], true);
  const cape = joint(torso, "Cape", [0, 0.36, -0.11]);
  rock(cape, cloak, [0, -0.24, -0.08], [0.28, 0.34, 0.04], [0.2, 0, 0], true);

  // Radiant eladrin knight head + blazing sun halo!
  const head = joint(torso, "Head", [0, 0.42, 0.01]);
  rock(head, skin, [0, 0.1, 0.01], [0.095, 0.105, 0.095], [0, 0, 0], true);
  rock(head, gold, [0, 0.16, -0.02], [0.11, 0.09, 0.11], [0, 0, 0], true);
  // Luminous halo ring behind head
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 2 * PI;
    rock(head, halo, [sin(a) * 0.18, 0.14 + cos(a) * 0.18, -0.08], [0.03, 0.03, 0.02], [0, 0, -a], true);
  }
  for (const s of SIDES) rock(head, halo, [s * 0.038, 0.115, 0.095], [0.02, 0.015, 0.012], [0, 0, 0], true);

  // Blazing holy greatsword!
  const armR = joint(torso, "ArmR", [-0.21, 0.34, 0]);
  rod(armR, pearl, [0, 0, 0], [-0.04, -0.2, 0.09], 0.05, 0.04, 6);
  const foreR = joint(armR, "ForeR", [-0.04, -0.2, 0.09]);
  rod(foreR, gold, [0, 0, 0], [0.02, -0.06, 0.16], 0.042, 0.036, 6);
  rod(foreR, gold, [0.02, -0.06, 0.12], [0.02, -0.06, 0.25], 0.024, 0.024, 5);
  rock(foreR, gold, [0.02, -0.06, 0.26], [0.1, 0.024, 0.024], [0, 0, 0], true);
  rod(foreR, holyBlade, [0.02, -0.06, 0.26], [0.02, 0.04, 0.84], 0.036, 0.006, 5);

  const armL = joint(torso, "ArmL", [0.21, 0.34, 0]);
  rod(armL, pearl, [0, 0, 0], [0.05, -0.2, 0.09], 0.05, 0.04, 6);
  rock(armL, halo, [0.07, -0.22, 0.14], [0.055, 0.055, 0.055], [0, 0, 0], true);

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

    body.position.set(0, 0.48 * (1 - 0.72 * fall) + (walk ? Math.abs(sin(u)) * 0.03 : 0), strike * 0.28 - load * 0.08 - flinch * 0.08);
    body.rotation.set(fall * 1.45, 0, fall * 0.15);
    torso.rotation.set(strike * 0.26 - load * 0.16 - flinch * 0.22, idle ? sin(u) * 0.08 : -load * 0.28 + strike * 0.26, 0);
    cape.rotation.set((idle ? sin(u) * 0.12 : 0) + (walk ? 0.24 : 0) + strike * 0.2, 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.42 : 0, 0, 0);
    armR.rotation.set(load * 0.78 - strike * 1.02 + (walk ? -sin(u) * 0.34 : 0) - fall * 1.45, -strike * 0.22, -0.06 - fall * 0.35);
    foreR.rotation.set(-0.2 + load * 0.25 - strike * 0.18, 0, 0);
    armL.rotation.set((walk ? sin(u) * 0.34 : 0) - strike * 0.3, 0, 0.16 + fall * 0.3);
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 10. GLABREZU — Iconic Huge 4-armed dog-faced abyssal demon lord with 2 giant snapping pincers & 2 lower clawed arms!
function buildGlabrezu(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.72;
  const hide = 0x3b2638;
  const hideDark = 0x241522;
  const crimson = 0x7d1e2b;
  const horn = 0xc9bc9f;
  const eye = lit(0xff3d29);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.46 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.18 * sc, 0, 0]);
    rod(leg, hideDark, [0, 0, 0], [0, -0.24 * sc, 0.06 * sc], 0.11 * sc, 0.088 * sc, 6);
    rod(leg, hide, [0, -0.24 * sc, 0.06 * sc], [0, -0.45 * sc, 0], 0.085 * sc, 0.072 * sc, 6);
    rock(leg, crimson, [0, -0.45 * sc, 0.07 * sc], [0.1 * sc, 0.05 * sc, 0.16 * sc], [0, 0, 0], true);
    return { s, leg };
  });

  // Hulking towering demonic torso
  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, hide, [0, 0, 0], [0, 0.56 * sc, 0.05 * sc], 0.24 * sc, 0.32 * sc, 8);
  rock(torso, crimson, [0, 0.44 * sc, 0.12 * sc], [0.28 * sc, 0.18 * sc, 0.18 * sc], [0, 0, 0], true);

  // Fierce horned dog-snouted demon lord head!
  const head = joint(torso, "Head", [0, 0.6 * sc, 0.08 * sc]);
  rock(head, hide, [0, 0.1 * sc, 0.04 * sc], [0.14 * sc, 0.14 * sc, 0.16 * sc], [0, 0, 0], true);
  rock(head, hideDark, [0, 0.06 * sc, 0.2 * sc], [0.095 * sc, 0.075 * sc, 0.13 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.075 * sc, 0.13 * sc, 0.18 * sc], [0.03 * sc, 0.022 * sc, 0.022 * sc], [0, 0, 0], true);
    rod(head, horn, [s * 0.09 * sc, 0.19 * sc, 0.02 * sc], [s * 0.24 * sc, 0.38 * sc, -0.06 * sc], 0.045 * sc, 0.01 * sc, 6);
    rod(head, horn, [s * 0.06 * sc, 0.01 * sc, 0.28 * sc], [s * 0.055 * sc, -0.06 * sc, 0.29 * sc], 0.02 * sc, 0.005 * sc, 4);
  }

  // TWO COLOSSAL UPPER PINCER ARMS!
  const pincerArms = SIDES.map((s) => {
    const arm = joint(torso, s < 0 ? "PincerArmR" : "PincerArmL", [s * 0.34 * sc, 0.5 * sc, 0.04 * sc]);
    rod(arm, hide, [0, 0, 0], [s * 0.16 * sc, -0.22 * sc, 0.16 * sc], 0.1 * sc, 0.085 * sc, 6);
    const pincer = joint(arm, s < 0 ? "PincerR" : "PincerL", [s * 0.16 * sc, -0.22 * sc, 0.16 * sc]);
    rock(pincer, crimson, [0, -0.04 * sc, 0.18 * sc], [0.13 * sc, 0.1 * sc, 0.2 * sc], [0, s * -0.18, 0], true);
    rod(pincer, horn, [-0.06 * sc, -0.04 * sc, 0.28 * sc], [-0.02 * sc, -0.04 * sc, 0.54 * sc], 0.038 * sc, 0.008 * sc, 5);
    rod(pincer, horn, [0.06 * sc, -0.04 * sc, 0.28 * sc], [0.02 * sc, -0.04 * sc, 0.54 * sc], 0.038 * sc, 0.008 * sc, 5);
    return { s, arm, pincer };
  });

  // TWO SMALLER DEXTROUS LOWER CHEST CLAW ARMS!
  const lowerArms = SIDES.map((s) => {
    const la = joint(torso, s < 0 ? "LowerArmR" : "LowerArmL", [s * 0.2 * sc, 0.28 * sc, 0.14 * sc]);
    rod(la, hideDark, [0, 0, 0], [s * 0.04 * sc, -0.14 * sc, 0.18 * sc], 0.048 * sc, 0.036 * sc, 5);
    for (const ci of [-1, 1]) rod(la, horn, [s * 0.04 * sc + ci * 0.018 * sc, -0.14 * sc, 0.18 * sc], [s * 0.04 * sc + ci * 0.022 * sc, -0.16 * sc, 0.28 * sc], 0.012 * sc, 0.004 * sc, 4);
    return { s, la };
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

    body.position.set(0, bodyY * (1 - 0.7 * fall) + (walk ? Math.abs(sin(u)) * 0.04 * sc : 0), strike * 0.3 * sc - load * 0.1 * sc - flinch * 0.1 * sc);
    body.rotation.set(fall * 1.44, 0, fall * 0.14);
    body.scale.set(1, 1 - 0.36 * fall, 1);
    torso.rotation.set(strike * 0.28 - load * 0.18 - flinch * 0.22, idle ? sin(u) * 0.08 : 0, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.4 : 0, 0, 0);
    for (const p of pincerArms) {
      p.arm.rotation.set(load * 0.65 - strike * 0.92 + (walk ? -sin(u + (p.s < 0 ? 0 : PI)) * 0.32 : 0) - fall * 1.4, p.s * (0.16 - strike * 0.35), p.s * (0.1 + fall * 0.35));
      p.pincer.rotation.set(-0.15 + strike * 0.22, 0, 0);
    }
    for (const la of lowerArms) {
      la.la.rotation.set((idle ? sin(u * 2 + la.s) * 0.2 : 0) - strike * 0.45, la.s * -0.15, 0);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  "couatl-psionic": (cue) =>
    buildCouatl(cue, {
      scale: 1.48,
      bodyCol: 0x3b358a,
      bellyCol: 0x99d9f2,
      wingA: 0x5c38b8,
      wingB: 0x3895d9,
      wingC: 0xc24ee0,
      crestGlow: 0x69f7ff,
      psionic: true,
    }),
  djinni: (cue) =>
    buildGenie(cue, {
      scale: 1.5,
      skinCol: 0x458cc9,
      sashCol: 0xebf4fc,
      goldCol: 0xe6b842,
      vortexCol: 0xb5e2f8,
      glowCol: 0x8ef5ff,
      variant: "djinni",
    }),
  dretch: buildDretch,
  efreeti: (cue) =>
    buildGenie(cue, {
      scale: 1.56,
      skinCol: 0x9e2318,
      sashCol: 0x261a1e,
      goldCol: 0xe6b038,
      vortexCol: 0xd94b16,
      glowCol: 0xffa624,
      variant: "efreeti",
    }),
  erinyes: buildErinyes,
  "formian-myrmarch": (cue) =>
    buildFormian(cue, {
      scale: 1.48,
      chitin: 0x8c4223,
      chitinDark: 0x4f2112,
      trim: 0xe0ae42,
      accent: 0xffe459,
      role: "myrmarch",
    }),
  "formian-taskmaster": (cue) =>
    buildFormian(cue, {
      scale: 1.0,
      chitin: 0x8f3328,
      chitinDark: 0x521b17,
      trim: 0xc79248,
      accent: 0x63d8ff,
      role: "taskmaster",
    }),
  "formian-warrior": (cue) =>
    buildFormian(cue, {
      scale: 0.96,
      chitin: 0x733222,
      chitinDark: 0x421c14,
      trim: 0xa67442,
      accent: 0xff9a38,
      role: "warrior",
    }),
  ghaele: buildGhaele,
  glabrezu: buildGlabrezu,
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

  for (const token of BESTIARIO_LOTE30_TOKENS) {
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
