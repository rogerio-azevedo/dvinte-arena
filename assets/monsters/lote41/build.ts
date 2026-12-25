import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE41_TOKENS } from "../../../lib/minis/bestiario-lote41";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote41/manifest.json");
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

// 1. PIT FIEND — Large CR 20 supreme scarlet-obsidian baatezu devil lord with massive curled horns, hellfire wings, fangs & tail
function buildPitFiend(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const crimson = 0x8a1414;
  const darkScale = 0x3b0d10;
  const obsidian = 0x1b1518;
  const bone = 0xe8d9be;
  const ember = lit(0xff721c);
  const eye = lit(0xffe038);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.74, 0]);

  rock(body, crimson, [0, 0.18, 0.02], [0.32, 0.34, 0.24], [0, 0, 0], true);
  rock(body, darkScale, [0, 0.22, 0.14], [0.26, 0.24, 0.14], [0, 0, 0], true);
  rock(body, obsidian, [0, -0.08, 0], [0.24, 0.18, 0.2], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(body, obsidian, [s * 0.26, 0.36, 0.02], [s * 0.42, 0.54, -0.04], 0.052, 0.01, 5);
  }

  const head = joint(body, "Head", [0, 0.52, 0.08]);
  rock(head, crimson, [0, 0.04, 0.04], [0.15, 0.16, 0.17], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.068, 0.08, 0.17], [0.03, 0.024, 0.02], [0, 0, 0], true);
    rod(head, bone, [s * 0.055, -0.05, 0.16], [s * 0.06, -0.14, 0.19], 0.018, 0.004, 4);
    // Massive upward sweeping pit-fiend horns
    rod(head, obsidian, [s * 0.09, 0.14, 0], [s * 0.28, 0.32, -0.1], 0.046, 0.024, 6);
    rod(head, obsidian, [s * 0.28, 0.32, -0.1], [s * 0.34, 0.5, 0.12], 0.024, 0.006, 5);
  }

  // Enormous jagged obsidian-and-ember bat wings
  const wings = SIDES.map((s) => {
    const w = joint(body, s < 0 ? "WingR" : "WingL", [s * 0.22, 0.32, -0.16]);
    rod(w, obsidian, [0, 0, 0], [s * 0.84, 0.44, -0.22], 0.044, 0.014, 5);
    rock(w, darkScale, [s * 0.46, 0.18, -0.2], [0.42, 0.28, 0.04], [0, 0, s * 0.26], true);
    rock(w, ember, [s * 0.72, 0.26, -0.2], [0.16, 0.12, 0.035], [0, 0, s * 0.26], false);
    return { s, w };
  });

  // Heavy barbed lashing tail
  const tail = joint(body, "Tail", [0, -0.1, -0.16]);
  rod(tail, crimson, [0, 0, 0], [0, -0.24, -0.56], 0.075, 0.026, 6);
  rock(tail, obsidian, [0, -0.24, -0.62], [0.08, 0.05, 0.12], [0, 0, 0], false);

  // Brutal clawed arms
  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.36, 0.3, 0.06]);
    rod(a, crimson, [0, 0, 0], [s * 0.08, -0.32, 0.18], 0.092, 0.07, 6);
    rod(a, darkScale, [s * 0.08, -0.32, 0.18], [s * 0.04, -0.44, 0.36], 0.07, 0.058, 6);
    for (const ci of [-1, 0, 1]) {
      rod(a, ember, [s * 0.04 + ci * 0.038, -0.44, 0.38], [s * 0.04 + ci * 0.045, -0.46, 0.62], 0.02, 0.004, 4);
    }
    return { s, a };
  });

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.16, -0.18, 0]);
    rod(leg, crimson, [0, 0, 0], [0, -0.3, 0.08], 0.1, 0.074, 6);
    rod(leg, obsidian, [0, -0.3, 0.08], [0, -0.56, 0], 0.074, 0.06, 6);
    rock(leg, obsidian, [0, -0.58, 0.06], [0.09, 0.05, 0.13], [0, 0, 0], true);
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

    body.position.set(0, 0.74 * (1 - 0.62 * fall), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.22 - load * 0.18 - flinch * 0.22 + fall * 0.24, 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    for (const ar of arms) ar.a.rotation.set(-load * 1.05 + strike * 0.2 + fall * 0.1, 0, ar.s * fall * 0.55);
    tail.rotation.set(-fall * 0.25, idle || walk ? sin(u) * 0.3 : 0, 0);
    for (const wg of wings) {
      const fl = idle ? sin(u) * 0.22 : walk ? sin(u * 2) * 0.48 : attack ? (strike - load) * 0.5 : 0;
      wg.w.rotation.set(0, -fall * wg.s * 0.68, wg.s * (fl * (1 - fall)));
    }
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.45 : fall * 1.4, 0, 0);
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.16 + sin(u * 2) * 0.05 : attack ? strike * 0.08 : death ? 0.06 * fall : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2. PSEUDONATURAL TROLL — Large CR 21 Far-Realm mutated mossy-violet troll sprouting alien magenta-cyan tentacles & eyes
function buildPseudonaturalTroll(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const flesh = 0x3b4a3d;
  const eldritch = 0x4b2463;
  const tendril = 0x7c2d8f;
  const eye = lit(0x52ffea);
  const glow = lit(0xff42c8);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.72, 0]);

  rock(body, flesh, [0, 0.14, 0.06], [0.22, 0.32, 0.19], [0.24, 0, 0], true);
  rock(body, eldritch, [0, 0.26, -0.02], [0.24, 0.2, 0.22], [0.2, 0, 0], true);
  rock(body, flesh, [0, -0.1, 0], [0.18, 0.15, 0.16], [0, 0, 0], true);

  // Asymmetric eldritch troll head with cluster of glowing alien eyes & facial tentacles
  const head = joint(body, "Head", [0, 0.46, 0.18]);
  rock(head, flesh, [0, 0.04, 0.04], [0.13, 0.15, 0.16], [0, 0, 0], true);
  rock(head, eldritch, [0, 0.14, -0.02], [0.14, 0.1, 0.14], [0, 0, 0], true);
  for (const [ex, ey, ez] of [
    [-0.06, 0.07, 0.16],
    [0.05, 0.09, 0.16],
    [0.0, 0.14, 0.13],
    [0.09, 0.02, 0.14],
  ] as const) {
    rock(head, eye, [ex, ey, ez], [0.024, 0.024, 0.02], [0, 0, 0], true);
  }
  for (const s of SIDES) {
    rod(head, glow, [s * 0.06, -0.04, 0.14], [s * 0.12, -0.16, 0.34], 0.022, 0.006, 5);
  }

  // Long lanky mutated arms + 4 writhing Far-Realm dorsal tentacles!
  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.26, 0.28, 0.1]);
    rod(a, flesh, [0, 0, 0], [s * 0.08, -0.32, 0.18], 0.062, 0.048, 6);
    rod(a, eldritch, [s * 0.08, -0.32, 0.18], [s * 0.04, -0.56, 0.32], 0.048, 0.036, 6);
    for (const ci of [-1, 0, 1]) {
      rod(a, glow, [s * 0.04 + ci * 0.032, -0.56, 0.34], [s * 0.04 + ci * 0.04, -0.58, 0.56], 0.016, 0.004, 4);
    }
    return { s, a };
  });

  const tentacles = [0, 1].flatMap((row) =>
    SIDES.map((s) => {
      const tn = joint(body, `Tent_${row}_${s < 0 ? "R" : "L"}`, [s * 0.2, 0.34 - row * 0.14, -0.02]);
      rod(tn, tendril, [0, 0, 0], [s * 0.3, 0.16 - row * 0.1, 0.24], 0.038, 0.022, 5);
      rod(tn, eye, [s * 0.3, 0.16 - row * 0.1, 0.24], [s * 0.22, 0.12 - row * 0.12, 0.54], 0.022, 0.006, 5);
      return { s, row, tn };
    }),
  );

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.13, -0.18, 0]);
    rod(leg, flesh, [0, 0, 0], [0, -0.54, 0.04], 0.072, 0.052, 6);
    rock(leg, eldritch, [0, -0.56, 0.08], [0.08, 0.045, 0.13], [0, 0, 0], true);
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

    body.position.set(0, 0.72 * (1 - 0.62 * fall) + (idle ? sin(u) * 0.025 : walk ? Math.abs(sin(u)) * 0.05 : 0), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.22 - load * 0.18 - flinch * 0.22 + fall * 0.24, 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    for (const ar of arms) ar.a.rotation.set(-load * 1.0 + strike * 0.22 - fall * 1.45, 0, ar.s * fall * 0.65);
    for (const te of tentacles) {
      const ph = u + te.row * 1.2 + (te.s > 0 ? 0 : PI);
      te.tn.rotation.set(-load * 0.45 + strike * 0.35 + (idle || walk ? sin(ph) * 0.28 : 0) + fall * 0.2, -te.s * strike * 0.35, te.s * fall * 0.45);
    }
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.48 : fall * 1.4, 0, 0);
    groundRoot(root, death ? 0.08 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 3 & 4. TITAN (Huge CR 21) & ELDER TITAN (Colossal CR 30) — Olympian bronze/ivory warhammer titan vs Colossal starlight-armored bearded Elder Titan
function buildTitan(elder: boolean, impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = elder ? 0xd2c8bc : 0xbd8456;
  const cuirass = elder ? 0xe6e9f2 : 0xe8ddc2;
  const gold = elder ? 0xf5c842 : 0xd49e35;
  const cape = elder ? 0x1b3d8c : 0x8f1e22;
  const hair = elder ? 0xe8eef5 : 0xd9a83c;
  const glow = lit(elder ? 0x7af0ff : 0xffe066);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.72, 0]);

  rock(body, cuirass, [0, 0.18, 0], [0.28, 0.32, 0.2], [0, 0, 0], true);
  rock(body, gold, [0, 0.24, 0.14], [0.22, 0.18, 0.08], [0, 0, 0], true);
  rock(body, cape, [0, 0.04, -0.18], [0.28, 0.48, 0.07], [0.16, 0, 0], true);
  rock(body, cape, [0, -0.1, 0.02], [0.23, 0.18, 0.18], [0, 0, 0], true);

  const head = joint(body, "Head", [0, 0.5, 0.02]);
  rock(head, skin, [0, 0.06, 0], [0.115, 0.13, 0.12], [0, 0, 0], true);
  rock(head, hair, [0, 0.12, -0.04], [0.13, 0.1, 0.12], [0, 0, 0], true);
  if (elder) {
    // Flowing radiant silver-white beard + spiked starlight solar diadem!
    rod(head, hair, [0, -0.02, 0.08], [0, -0.22, 0.12], 0.085, 0.032, 6);
    for (let i = -2; i <= 2; i++) {
      rod(head, glow, [i * 0.05, 0.17, 0.03], [i * 0.085, 0.34, 0.02], 0.02, 0.005, 4);
    }
  } else {
    // Classical golden Olympian laurel crown
    rock(head, gold, [0, 0.17, 0.02], [0.13, 0.038, 0.12], [0, 0, 0], true);
  }
  for (const s of SIDES) rock(head, glow, [s * 0.046, 0.07, 0.115], [0.022, 0.02, 0.02], [0, 0, 0], true);

  // Right arm wielding colossal mythic warhammer / cosmic maul!
  const armR = joint(body, "ArmR", [-0.32, 0.3, 0.02]);
  rock(armR, gold, [0, 0.05, 0], [0.11, 0.095, 0.11], [0, 0, 0], true);
  rod(armR, skin, [0, 0, 0], [-0.04, -0.32, 0.14], 0.076, 0.058, 6);
  rod(armR, gold, [-0.04, -0.32, 0.14], [-0.02, -0.22, 0.88], 0.03, 0.024, 6);
  rock(armR, elder ? glow : cuirass, [-0.02, -0.2, 0.84], [0.16, 0.14, 0.13], [0, 0, 0], false);
  if (elder) rock(armR, gold, [-0.02, -0.2, 0.84], [0.18, 0.06, 0.15], [0, 0, 0], false);

  const armL = joint(body, "ArmL", [0.32, 0.3, 0.02]);
  rock(armL, gold, [0, 0.05, 0], [0.11, 0.095, 0.11], [0, 0, 0], true);
  rod(armL, skin, [0, 0, 0], [0.04, -0.32, 0.12], 0.076, 0.058, 6);
  if (elder) {
    // Radiant celestial starlight buckler/orb in Elder Titan's left hand
    rock(armL, glow, [0.08, -0.3, 0.22], [0.12, 0.12, 0.12], [0, 0, 0], true);
  }

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.14, -0.18, 0]);
    rod(leg, skin, [0, 0, 0], [0, -0.28, 0.02], 0.09, 0.072, 6);
    rod(leg, gold, [0, -0.28, 0.02], [0, -0.54, 0], 0.072, 0.06, 6);
    rock(leg, gold, [0, -0.56, 0.05], [0.08, 0.048, 0.12], [0, 0, 0], true);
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

    body.position.set(0, 0.72 * (1 - 0.62 * fall) + (idle ? sin(u) * 0.024 : walk ? Math.abs(sin(u)) * 0.045 : 0), strike * 0.36 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.2 - load * 0.18 - flinch * 0.22 + fall * 0.24, idle ? sin(u) * 0.05 : 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    armR.rotation.set(-load * 1.05 + strike * 0.14 + (idle ? sin(u) * 0.05 : 0) + fall * 0.1, 0, -fall * 0.45);
    armL.rotation.set(walk ? sin(u) * 0.38 : idle ? -sin(u) * 0.05 : -fall * 1.38, 0, fall * 0.45);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.46 : fall * 1.4, 0, 0);
    groundRoot(root, death ? 0.06 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 5. TRUMPET ARCHON — Medium CR 14 emerald-eyed winged celestial herald with golden trumpet & luminous greatsword
function buildTrumpetArchon(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0x52a878;
  const robe = 0xf0ead8;
  const gold = 0xebbc3e;
  const wingWhite = 0xf4f4f8;
  const blade = lit(0xe8f6ff);
  const eye = lit(0xfff49e);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.62, 0]);

  rock(body, robe, [0, 0.14, 0], [0.19, 0.28, 0.14], [0, 0, 0], true);
  rock(body, gold, [0, 0.2, 0.11], [0.14, 0.16, 0.05], [0, 0, 0], true);
  rod(body, robe, [0, -0.04, 0], [0, -0.44, 0], 0.2, 0.14, 7);

  const head = joint(body, "Head", [0, 0.46, 0.02]);
  rock(head, skin, [0, 0.05, 0], [0.095, 0.11, 0.1], [0, 0, 0], true);
  rock(head, 0xf2f4f8, [0, 0.09, -0.05], [0.11, 0.12, 0.09], [0, 0, 0], true);
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * PI * 2;
    const a1 = ((i + 1) / 8) * PI * 2;
    rod(head, eye, [cos(a0) * 0.11, 0.21, sin(a0) * 0.11], [cos(a1) * 0.11, 0.21, sin(a1) * 0.11], 0.012, 0.012, 4);
  }
  for (const s of SIDES) rock(head, eye, [s * 0.04, 0.06, 0.095], [0.02, 0.018, 0.018], [0, 0, 0], true);

  const wings = SIDES.map((s) => {
    const w = joint(body, s < 0 ? "WingR" : "WingL", [s * 0.16, 0.28, -0.12]);
    rod(w, gold, [0, 0, 0], [s * 0.56, 0.24, -0.14], 0.026, 0.01, 5);
    rock(w, wingWhite, [s * 0.36, 0.12, -0.14], [0.32, 0.19, 0.035], [0, 0, s * 0.22], true);
    return { s, w };
  });

  // Right arm: luminous celestial greatsword
  const armR = joint(body, "ArmR", [-0.22, 0.24, 0.02]);
  rod(armR, skin, [0, 0, 0], [-0.03, -0.24, 0.12], 0.048, 0.038, 6);
  rod(armR, gold, [-0.1, -0.24, 0.18], [0.04, -0.24, 0.18], 0.016, 0.016, 4);
  rod(armR, blade, [-0.03, -0.24, 0.16], [-0.02, -0.18, 0.78], 0.03, 0.008, 4);

  // Left arm: gleaming flared golden celestial trumpet!
  const armL = joint(body, "ArmL", [0.22, 0.24, 0.02]);
  rod(armL, skin, [0, 0, 0], [0.02, -0.16, 0.16], 0.048, 0.038, 6);
  rod(armL, gold, [0.02, -0.16, 0.16], [0.04, -0.02, 0.62], 0.016, 0.088, 7);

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

    body.position.set(0, 0.62 * (1 - 0.58 * fall), strike * 0.36 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.2 - load * 0.16 - flinch * 0.22 + fall * 0.22, 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    armR.rotation.set(-load * 1.0 + strike * 0.14 + fall * 0.1, 0, -fall * 0.45);
    armL.rotation.set(-load * 0.2 + strike * 0.2 + (idle ? sin(u) * 0.1 : 0) + fall * 0.15, 0, fall * 0.45);
    for (const wg of wings) {
      const fl = idle ? sin(u) * 0.24 : walk ? sin(u * 2) * 0.5 : attack ? (strike - load) * 0.48 : 0;
      wg.w.rotation.set(0, -fall * wg.s * 0.68, wg.s * (fl * (1 - fall)));
    }
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.18 + sin(u * 2) * 0.05 : attack ? strike * 0.08 : death ? 0.05 * fall : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 6. UVUUDAUM — Large CR 27 iconic Far-Realm horror whose HEAD IS REPLACED BY A MASSIVE CURVED BARBED SPIKE (zero eyes/face!)
function buildUvuudaum(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const hide = 0x2c2336;
  const pale = 0x736385;
  const spikeCol = 0xe3d2c3;
  const barb = lit(0xd93654);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.72, 0]);

  // Gaunt sinuous alien torso with jagged dorsal crest
  rock(body, hide, [0, 0.16, 0], [0.2, 0.34, 0.16], [0.16, 0, 0], true);
  rock(body, pale, [0, 0.18, 0.08], [0.14, 0.24, 0.12], [0.16, 0, 0], true);
  for (let i = 0; i < 4; i++) {
    rod(body, barb, [0, 0.34 - i * 0.12, -0.1], [0, 0.4 - i * 0.12, -0.26], 0.028, 0.005, 4);
  }

  // ICONIC UVUUDAUM HEAD-SPIKE — long curved razor-barbed ivory/crimson spear emerging straight from neck (NO head/eyes!)
  const headSpike = joint(body, "HeadSpike", [0, 0.46, 0.06]);
  rod(headSpike, pale, [0, 0, 0], [0, 0.18, 0.16], 0.095, 0.068, 7);
  rod(headSpike, spikeCol, [0, 0.18, 0.16], [0, 0.24, 0.56], 0.068, 0.03, 7);
  rod(headSpike, barb, [0, 0.24, 0.56], [0, 0.2, 0.96], 0.03, 0.005, 6);
  for (let bi = 0; bi < 3; bi++) {
    const bz = 0.28 + bi * 0.18;
    for (const s of SIDES) {
      rod(headSpike, barb, [s * 0.04, 0.22, bz], [s * 0.12, 0.26, bz - 0.1], 0.018, 0.004, 4);
    }
  }

  // Elongated mantis-like clawed arms
  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.23, 0.3, 0.04]);
    rod(a, hide, [0, 0, 0], [s * 0.16, -0.24, 0.14], 0.052, 0.038, 5);
    rod(a, pale, [s * 0.16, -0.24, 0.14], [s * 0.1, -0.34, 0.42], 0.038, 0.022, 5);
    rod(a, spikeCol, [s * 0.1, -0.34, 0.42], [s * 0.08, -0.38, 0.64], 0.022, 0.004, 4);
    return { s, a };
  });

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.12, -0.18, 0]);
    rod(leg, hide, [0, 0, 0], [0, -0.28, -0.06], 0.066, 0.048, 6);
    rod(leg, pale, [0, -0.28, -0.06], [0, -0.56, 0.06], 0.048, 0.032, 6);
    rock(leg, spikeCol, [0, -0.58, 0.1], [0.06, 0.04, 0.12], [0, 0, 0], true);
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

    body.position.set(0, 0.72 * (1 - 0.62 * fall) + (idle ? sin(u) * 0.025 : walk ? Math.abs(sin(u)) * 0.05 : 0), strike * 0.42 - load * 0.14 - flinch * 0.1);
    body.rotation.set(strike * 0.24 - load * 0.2 - flinch * 0.22 + fall * 0.24, 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    headSpike.rotation.set(-load * 0.45 + strike * 0.22 + (idle ? sin(u) * 0.08 : 0), idle ? cos(u) * 0.1 : 0, 0);
    for (const ar of arms) ar.a.rotation.set(-load * 0.8 + strike * 0.24 + fall * 0.12, 0, ar.s * fall * 0.55);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.5 : fall * 1.4, 0, 0);
    groundRoot(root, death ? 0.06 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 7. XIXECAL — Colossal CR 36 walking mountain of jagged translucent glacial ice & slate permafrost with frozen spires & ice maw
function buildXixecal(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const permafrost = 0x243447;
  const glacier = 0x5c96bd;
  const frost = 0xa8dcf2;
  const core = lit(0x6ef4ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.74, 0]);

  // Titanic glacial permafrost mountain torso
  rock(body, permafrost, [0, 0.18, 0], [0.42, 0.44, 0.34], [0, 0, 0], false);
  rock(body, glacier, [0, 0.26, 0.1], [0.36, 0.32, 0.28], [0, 0, 0], false);
  rock(body, core, [0, 0.24, 0.26], [0.16, 0.18, 0.08], [0, 0, 0], false);

  // Translucent crystalline glacial spires rising from shoulders & back!
  const iceMat = new T.MeshStandardMaterial({
    color: 0x9ae8ff,
    emissive: 0x1e6b8f,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.68,
    roughness: 0.14,
    metalness: 0.25,
    side: T.DoubleSide,
  });
  for (const [sx, sy, sz, h, r, rz] of [
    [-0.36, 0.52, -0.04, 0.56, 0.11, 0.24],
    [0.36, 0.52, -0.04, 0.56, 0.11, -0.24],
    [0, 0.64, -0.14, 0.64, 0.13, 0],
    [-0.22, 0.56, -0.18, 0.44, 0.09, 0.16],
    [0.22, 0.56, -0.18, 0.44, 0.09, -0.16],
  ] as const) {
    const spire = new T.Mesh(new T.ConeGeometry(r, h, 5), iceMat);
    spire.position.set(sx, sy, sz);
    spire.rotation.z = rz;
    body.add(spire);
  }

  // Jagged horned glacial head with glowing frost-blue gaping maw
  const head = joint(body, "Head", [0, 0.54, 0.18]);
  rock(head, frost, [0, 0.05, 0.02], [0.18, 0.18, 0.18], [0, 0, 0], false);
  rock(head, core, [0, -0.02, 0.16], [0.1, 0.075, 0.05], [0, 0, 0], false);
  for (const s of SIDES) {
    rock(head, core, [s * 0.075, 0.09, 0.16], [0.03, 0.026, 0.022], [0, 0, 0], false);
    rod(head, frost, [s * 0.12, 0.14, 0], [s * 0.22, 0.34, -0.08], 0.048, 0.008, 5);
  }

  // Massive crushing glacial pillar arms with razor icicle claws
  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.46, 0.3, 0.08]);
    rod(a, glacier, [0, 0, 0], [s * 0.08, -0.36, 0.18], 0.135, 0.11, 6);
    rod(a, frost, [s * 0.08, -0.36, 0.18], [s * 0.04, -0.58, 0.32], 0.11, 0.088, 6);
    for (const ci of [-1, 0, 1]) {
      rod(a, core, [s * 0.04 + ci * 0.045, -0.58, 0.34], [s * 0.04 + ci * 0.055, -0.62, 0.58], 0.026, 0.005, 4);
    }
    return { s, a };
  });

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.24, -0.2, 0]);
    rod(leg, permafrost, [0, 0, 0], [0, -0.52, 0.04], 0.15, 0.125, 6);
    rock(leg, glacier, [0, -0.54, 0.08], [0.15, 0.07, 0.19], [0, 0, 0], false);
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
    body.scale.set(1 + 0.1 * fall, 1 - 0.7 * fall, 1 + 0.1 * fall);
    for (const ar of arms) ar.a.rotation.set(-load * 1.05 + strike * 0.22 + (idle ? sin(u) * 0.08 : 0) - fall * 1.48, 0, ar.s * fall * 0.7);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.42 : fall * 1.4, 0, 0);
    groundRoot(root, death ? 0.08 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 8. WEREWOLF LORD (Human Form) — Medium CR 14 grizzled wolf-pelt warlord in blackened crimson-trimmed plate & bastard sword
function buildWerewolfLordHuman(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0xc99c7a;
  const armor = 0x262830;
  const crimson = 0x8f1d24;
  const pelt = 0x1e1d22;
  const mane = 0x6e737d;
  const steel = 0xd2dce6;
  const eye = lit(0xffaa24);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.56, 0]);

  rock(body, armor, [0, 0.14, 0], [0.21, 0.26, 0.16], [0, 0, 0], true);
  rock(body, crimson, [0, 0.16, 0.12], [0.14, 0.16, 0.06], [0, 0, 0], true);
  // Heavy dark dire-wolf pelt mantle & cape linking visually to LORD_WOLF_TOKEN!
  rock(body, pelt, [0, 0.28, -0.06], [0.28, 0.14, 0.2], [0, 0, 0], true);
  rock(body, pelt, [0, -0.02, -0.15], [0.22, 0.34, 0.07], [0.16, 0, 0], true);
  rock(body, armor, [0, -0.08, 0], [0.18, 0.14, 0.14], [0, 0, 0], true);

  const head = joint(body, "Head", [0, 0.42, 0.02]);
  rock(head, skin, [0, 0.05, 0.01], [0.095, 0.11, 0.1], [0, 0, 0], true);
  rock(head, mane, [0, 0.1, -0.04], [0.12, 0.11, 0.11], [0, 0, 0], true);
  rock(head, mane, [0, -0.02, 0.06], [0.075, 0.065, 0.06], [0, 0, 0], true);
  for (const s of SIDES) rock(head, eye, [s * 0.04, 0.06, 0.1], [0.02, 0.018, 0.018], [0, 0, 0], true);

  const armR = joint(body, "ArmR", [-0.25, 0.24, 0.02]);
  rock(armR, crimson, [0, 0.03, 0], [0.088, 0.08, 0.088], [0, 0, 0], true);
  rod(armR, armor, [0, 0, 0], [-0.03, -0.24, 0.12], 0.054, 0.044, 6);
  rod(armR, crimson, [-0.1, -0.24, 0.18], [0.04, -0.24, 0.18], 0.016, 0.016, 4);
  rod(armR, steel, [-0.03, -0.24, 0.16], [-0.02, -0.18, 0.76], 0.03, 0.007, 4);

  const armL = joint(body, "ArmL", [0.25, 0.24, 0.02]);
  rock(armL, crimson, [0, 0.03, 0], [0.088, 0.08, 0.088], [0, 0, 0], true);
  rod(armL, armor, [0, 0, 0], [0.03, -0.24, 0.1], 0.054, 0.044, 6);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.11, -0.14, 0]);
    rod(leg, armor, [0, 0, 0], [0, -0.42, 0], 0.066, 0.052, 6);
    rock(leg, pelt, [0, -0.43, 0.04], [0.062, 0.042, 0.1], [0, 0, 0], true);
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

    body.position.set(0, 0.56 * (1 - 0.62 * fall) + (idle ? sin(u) * 0.022 : walk ? Math.abs(sin(u)) * 0.04 : 0), strike * 0.34 - load * 0.1 - flinch * 0.09);
    body.rotation.set(strike * 0.2 - load * 0.16 - flinch * 0.22 + fall * 0.24, idle ? sin(u) * 0.05 : 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    armR.rotation.set(-load * 1.05 + strike * 0.12 + (idle ? sin(u) * 0.05 : 0) + fall * 0.1, 0, -fall * 0.45);
    armL.rotation.set(walk ? sin(u) * 0.35 : idle ? -sin(u) * 0.05 : -fall * 1.38, 0, fall * 0.45);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.48 : fall * 1.4, 0, 0);
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 9. WEREWOLF LORD (Hybrid Form) — Large CR 14 hulking black-maned crimson-marked alpha dire-werewolf hybrid matching LORD_WOLF_TOKEN!
function buildWerewolfLordHybrid(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const fur = 0x222228;
  const darkMane = 0x121216;
  const crimson = 0x991c22;
  const muzzle = 0x3b383d;
  const bone = 0xf0e4cd;
  const eye = lit(0xffb422);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.72, 0]);

  // Hulking arched predator chest with dark dire-wolf mane & crimson battle markings!
  rock(body, fur, [0, 0.16, 0.06], [0.3, 0.32, 0.24], [0.22, 0, 0], true);
  rock(body, darkMane, [0, 0.3, -0.04], [0.34, 0.22, 0.26], [0.18, 0, 0], true);
  rock(body, crimson, [0, 0.22, 0.24], [0.18, 0.12, 0.06], [0.22, 0, 0], false);
  rock(body, fur, [0, -0.1, -0.02], [0.22, 0.18, 0.18], [0, 0, 0], true);

  // Snarling dire-wolf head with crimson war-stripe, upright ears & fangs
  const head = joint(body, "Head", [0, 0.46, 0.2]);
  rock(head, darkMane, [0, 0.05, 0], [0.14, 0.14, 0.15], [0, 0, 0], true);
  rod(head, muzzle, [0, 0.02, 0.08], [0, -0.01, 0.32], 0.095, 0.055, 6);
  rock(head, crimson, [0, 0.1, 0.14], [0.045, 0.03, 0.12], [0, 0, 0], false);
  for (const s of SIDES) {
    rod(head, darkMane, [s * 0.09, 0.14, -0.02], [s * 0.13, 0.3, -0.05], 0.042, 0.008, 4);
    rock(head, eye, [s * 0.068, 0.075, 0.14], [0.028, 0.024, 0.022], [0, 0, 0], true);
    rod(head, bone, [s * 0.045, -0.04, 0.24], [s * 0.048, -0.12, 0.26], 0.016, 0.003, 4);
  }

  // Bushy wolf tail
  const tail = joint(body, "Tail", [0, -0.12, -0.16]);
  rod(tail, darkMane, [0, 0, 0], [0, -0.14, -0.44], 0.085, 0.042, 6);

  // Rending alpha werewolf arms with crimson shoulder guards & wicked claws
  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.34, 0.28, 0.1]);
    rock(a, crimson, [0, 0.04, 0], [0.1, 0.085, 0.1], [0, 0, 0], true);
    rod(a, fur, [0, 0, 0], [s * 0.06, -0.32, 0.18], 0.09, 0.072, 6);
    rod(a, darkMane, [s * 0.06, -0.32, 0.18], [s * 0.02, -0.5, 0.34], 0.072, 0.058, 6);
    for (const ci of [-1, 0, 1]) {
      rod(a, bone, [s * 0.02 + ci * 0.036, -0.5, 0.36], [s * 0.02 + ci * 0.042, -0.54, 0.56], 0.018, 0.004, 4);
    }
    return { s, a };
  });

  // Digitigrade wolf hind legs
  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.16, -0.18, -0.02]);
    rod(leg, fur, [0, 0, 0], [0, -0.26, -0.1], 0.098, 0.072, 6);
    rod(leg, darkMane, [0, -0.26, -0.1], [0, -0.54, 0.06], 0.072, 0.056, 6);
    rock(leg, muzzle, [0, -0.56, 0.1], [0.085, 0.048, 0.14], [0, 0, 0], true);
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

    body.position.set(0, 0.72 * (1 - 0.62 * fall) + (idle ? sin(u) * 0.025 : walk ? Math.abs(sin(u)) * 0.05 : 0), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.22 - load * 0.18 - flinch * 0.24 + fall * 0.24, 0, fall * 0.08);
    body.scale.set(1 + 0.08 * fall, 1 - 0.68 * fall, 1 + 0.08 * fall);
    tail.rotation.set(-fall * 0.3, idle || walk ? sin(u) * 0.32 : 0, 0);
    for (const ar of arms) ar.a.rotation.set(-load * 1.1 + strike * 0.22 - fall * 1.45, 0, ar.s * fall * 0.65);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s > 0 ? 0 : PI)) * 0.5 : fall * 1.4, 0, 0);
    groundRoot(root, death ? 0.07 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  "pit-fiend": buildPitFiend,
  "pseudonatural-troll": buildPseudonaturalTroll,
  titan: (c) => buildTitan(false, c),
  "titan-elder": (c) => buildTitan(true, c),
  "trumpet-archon": buildTrumpetArchon,
  uvuudaum: buildUvuudaum,
  xixecal: buildXixecal,
  "werewolf-lord-human-form": buildWerewolfLordHuman,
  "werewolf-lord-hybrid-form": buildWerewolfLordHybrid,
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

  for (const token of BESTIARIO_LOTE41_TOKENS) {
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
