import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, vec as V, type Point } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE24_TOKENS } from "../../../lib/minis/bestiario-lote24";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote24/manifest.json");
const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const UP = new T.Vector3(0, 1, 0);
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

function linkLimb(n: T.Group, a: T.Vector3, b: T.Vector3) {
  n.position.copy(a);
  const v = b.clone().sub(a);
  n.scale.set(1, Math.max(0.001, v.length()), 1);
  n.quaternion.setFromUnitVectors(UP, v.normalize());
}

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
}

function buildDragonTurtle(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.65;
  const shell = 0x244c3c;
  const plateCol = 0x3b6c54;
  const skin = 0x4b745e;
  const belly = 0x9c9268;
  const eyeMat = lit(0xffb838);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.42 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Huge domed armored sea-turtle shell with sculpted hexagonal plates!
  rock(body, shell, [0, 0.22 * sc, 0], [0.64 * sc, 0.36 * sc, 0.72 * sc], [0, 0, 0], true);
  rock(body, belly, [0, -0.06 * sc, 0], [0.54 * sc, 0.14 * sc, 0.62 * sc], [0, 0, 0], true);
  for (const [px, py, pz] of [
    [0, 0.52, 0.2],
    [0, 0.54, -0.18],
    [-0.36, 0.38, 0.04],
    [0.36, 0.38, 0.04],
  ] as const) {
    rock(body, plateCol, [px * sc, py * sc, pz * sc], [0.22 * sc, 0.1 * sc, 0.24 * sc], [0, 0, 0], true);
  }

  // Draconic horned turtle neck & snapping beak-jaws!
  const neck = joint(body, "Neck", [0, 0.1 * sc, 0.62 * sc]);
  rod(neck, skin, [0, 0, 0], [0, 0.18 * sc, 0.3 * sc], 0.18 * sc, 0.15 * sc, 6);
  rock(neck, skin, [0, 0.22 * sc, 0.42 * sc], [0.2 * sc, 0.18 * sc, 0.26 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(neck, belly, [s * 0.14 * sc, 0.32 * sc, 0.34 * sc], [s * 0.26 * sc, 0.48 * sc, 0.16 * sc], 0.045 * sc, 0.01 * sc, 5);
    rock(neck, eyeMat, [s * 0.13 * sc, 0.28 * sc, 0.54 * sc], [0.04 * sc, 0.032 * sc, 0.028 * sc], [0, 0, 0], true);
  }
  const jaw = joint(neck, "Jaw", [0, 0.12 * sc, 0.42 * sc]);
  rock(jaw, belly, [0, -0.04 * sc, 0.14 * sc], [0.15 * sc, 0.06 * sc, 0.18 * sc], [0, 0, 0], true);

  const tail = joint(body, "Tail", [0, 0.04 * sc, -0.68 * sc]);
  rod(tail, skin, [0, 0, 0], [0, 0.02 * sc, -0.52 * sc], 0.14 * sc, 0.045 * sc, 5);
  rock(tail, plateCol, [0, 0.08 * sc, -0.34 * sc], [0.06 * sc, 0.12 * sc, 0.18 * sc], [0, 0, 0], true);

  // 4 heavy clawed marine dragon-turtle legs/flippers
  const legs = [
    { name: "FR", x: -0.54 * sc, z: 0.42 * sc, front: true, side: -1 },
    { name: "FL", x: 0.54 * sc, z: 0.42 * sc, front: true, side: 1 },
    { name: "BR", x: -0.52 * sc, z: -0.42 * sc, front: false, side: -1 },
    { name: "BL", x: 0.52 * sc, z: -0.42 * sc, front: false, side: 1 },
  ].map((d) => {
    const leg = joint(body, `Leg${d.name}`, [d.x, -0.04 * sc, d.z]);
    rod(leg, skin, [0, 0, 0], [d.side * 0.16 * sc, -0.34 * sc, 0.12 * sc], 0.14 * sc, 0.1 * sc, 6);
    rock(leg, belly, [d.side * 0.18 * sc, -0.36 * sc, 0.2 * sc], [0.14 * sc, 0.055 * sc, 0.18 * sc], [0, 0, 0], true);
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
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.04 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.16 * sc), (0.48 * strike - 0.16 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.14 * load + 0.16 * strike - 0.12 * flinch, 0, flinch * 0.14 + 0.06 * fall);
    body.scale.set(1 + fall * 0.14, 1 - fall * 0.54, 1);

    neck.rotation.set(-0.22 * load + 0.32 * strike + 0.24 * fall, 0.1 * sin(u) * (1 - fall), 0);
    jaw.rotation.x = 0.08 + 0.62 * strike + 0.12 * fall;
    tail.rotation.set(0, (walk ? 0.26 : 0.12) * sin(u) * (1 - fall), 0);
    for (const l of legs) {
      const ph = u + (l.front ? 0 : PI) + (l.side > 0 ? PI : 0);
      l.leg.rotation.set(walk ? 0.36 * sin(ph) : 0, 0, l.side * fall * 0.95);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.28, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildWingedDragon(
  cfg: { sc: number; bodyCol: number; bellyCol: number; wingCol: number; hornCol: number; eyeCol: number; stinger?: boolean; lionMane?: boolean },
  impactCueMs: number,
) {
  const { rock, rod, plate, lit, finish } = sculpt();
  const sc = cfg.sc;
  const eyeMat = lit(cfg.eyeCol);
  const hornMat = cfg.stinger ? lit(0xffe048) : cfg.hornCol;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.62 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rod(body, cfg.bodyCol, [0, 0.04 * sc, -0.48 * sc], [0, 0.1 * sc, 0.48 * sc], 0.2 * sc, 0.24 * sc, 7);
  rock(body, cfg.bellyCol, [0, -0.08 * sc, 0.02 * sc], [0.19 * sc, 0.12 * sc, 0.44 * sc], [0, 0, 0], true);

  const neck = joint(body, "Neck", [0, 0.12 * sc, 0.46 * sc]);
  rod(neck, cfg.bodyCol, [0, 0, 0], [0, 0.32 * sc, 0.28 * sc], 0.13 * sc, 0.1 * sc, 6);
  if (cfg.lionMane) {
    // Golden celestial Lammasu beard & radiant lion mane!
    rock(neck, 0xf0d274, [0, 0.28 * sc, 0.26 * sc], [0.24 * sc, 0.24 * sc, 0.22 * sc], [0, 0, 0], true);
  }
  rock(neck, cfg.bodyCol, [0, 0.36 * sc, 0.38 * sc], [0.15 * sc, 0.14 * sc, 0.2 * sc], [0, 0, 0], true);
  if (!cfg.lionMane) {
    rod(neck, cfg.bodyCol, [0, 0.34 * sc, 0.54 * sc], [0, 0.3 * sc, 0.8 * sc], 0.095 * sc, 0.048 * sc, 5);
  } else {
    // Golden beard under noble lammasu face
    rock(neck, 0xb88628, [0, 0.22 * sc, 0.52 * sc], [0.09 * sc, 0.12 * sc, 0.07 * sc], [0, 0, 0], true);
  }
  for (const s of SIDES) {
    rod(neck, cfg.hornCol, [s * 0.1 * sc, 0.44 * sc, 0.34 * sc], [s * 0.22 * sc, 0.66 * sc, 0.12 * sc], 0.036 * sc, 0.008 * sc, 5);
    rock(neck, eyeMat, [s * 0.08 * sc, 0.39 * sc, 0.53 * sc], [0.03 * sc, 0.024 * sc, 0.022 * sc], [0, 0, 0], true);
  }

  const wings: { side: -1 | 1; g: T.Group }[] = [];
  for (const s of SIDES) {
    const g = joint(body, `Wing${s > 0 ? "L" : "R"}`, [s * 0.22 * sc, 0.2 * sc, 0.18 * sc]);
    rod(g, cfg.hornCol, [0, 0, 0], [s * 0.68 * sc, 0.48 * sc, -0.08 * sc], 0.04 * sc, 0.022 * sc, 5);
    plate(
      g,
      cfg.wingCol,
      [0, 0, 0],
      [
        [0, 0],
        [s * 0.68 * sc, 0.48 * sc],
        [s * 1.24 * sc, 0.14 * sc],
        [s * 0.58 * sc, -0.2 * sc],
        [0, -0.12 * sc],
      ],
      0.024 * sc,
      [0.18, 0, 0],
    );
    wings.push({ side: s, g });
  }

  const tailSegs: T.Group[] = [];
  let tp = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tp, `Tail${i}`, i === 0 ? [0, 0.04 * sc, -0.5 * sc] : [0, 0.04 * sc, -0.34 * sc]);
    rod(seg, cfg.bodyCol, [0, 0, 0], [0, (cfg.stinger ? 0.08 : 0) * sc, -0.36 * sc], (0.09 - i * 0.022) * sc, (0.065 - i * 0.018) * sc, 5);
    if (i === 2 && cfg.stinger) {
      rod(seg, hornMat, [0, 0.12 * sc, -0.36 * sc], [0, 0.26 * sc, -0.52 * sc], 0.042 * sc, 0.006 * sc, 4);
    }
    tailSegs.push(seg);
    tp = seg;
  }

  const legs = [
    { name: "FR", side: -1, front: true, hip: [-0.22 * sc, -0.06 * sc, 0.34 * sc] as Point, foot: [-0.26 * sc, 0, 0.38 * sc] as Point },
    { name: "FL", side: 1, front: true, hip: [0.22 * sc, -0.06 * sc, 0.34 * sc] as Point, foot: [0.26 * sc, 0, 0.38 * sc] as Point },
    { name: "BR", side: -1, front: false, hip: [-0.22 * sc, -0.06 * sc, -0.36 * sc] as Point, foot: [-0.26 * sc, 0, -0.38 * sc] as Point },
    { name: "BL", side: 1, front: false, hip: [0.22 * sc, -0.06 * sc, -0.36 * sc] as Point, foot: [0.26 * sc, 0, -0.38 * sc] as Point },
  ].map((d) => {
    const upper = joint(root, `LegUp${d.name}`);
    const lower = joint(root, `LegLow${d.name}`);
    const foot = joint(root, `Foot${d.name}`);
    rod(upper, cfg.bodyCol, [0, 0, 0], [0, 1, 0], 0.068 * sc, 0.048 * sc, 5);
    rod(lower, cfg.bellyCol, [0, 0, 0], [0, 1, 0], 0.048 * sc, 0.036 * sc, 5);
    rock(foot, cfg.hornCol, [0, 0.03 * sc, 0.06 * sc], [0.072 * sc, 0.032 * sc, 0.12 * sc], [0, 0, 0], true);
    return { ...d, footRest: d.foot, upper, lower, foot };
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
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.04 * sin(u) * sc : walk ? 0.12 * sc + 0.05 * sin(u * 2) * sc : 0) - 0.05 * flinch * sc - fall * (bodyY - 0.15 * sc), (0.48 * strike - 0.16 * load - 0.12 * flinch) * sc);
    body.rotation.set(-0.2 * load + 0.26 * strike - 0.14 * flinch + 0.16 * fall, 0, flinch * 0.14 + 0.12 * fall);
    body.scale.set(1 + fall * 0.1, 1 - fall * 0.6, 1);
    neck.rotation.set(-0.22 * load + 0.36 * strike + 0.58 * fall, 0.1 * sin(u) * (1 - fall), 0);

    for (const w of wings) {
      const flap = (idle ? 0.2 * sin(u) : walk ? 0.46 * sin(u * 2) : 0.36 * load - 0.5 * strike) * (1 - fall);
      w.g.rotation.set(0.28 * fall, 0, w.side * (flap - 0.62 * fall));
    }
    for (let i = 0; i < tailSegs.length; i++) {
      tailSegs[i].rotation.set((cfg.stinger ? 0.22 * strike : 0) - 0.12 * fall, 0.24 * sin(u - i * 0.7) * (1 - fall), 0);
    }

    body.updateMatrixWorld(true);
    for (const l of legs) {
      const a = V(l.hip).applyMatrix4(body.matrix);
      const b = V(l.footRest);
      const ph = u + (l.front ? 0 : PI) + (l.side > 0 ? PI : 0);
      if (walk) {
        b.y += 0.1 * sc + Math.max(0, sin(ph)) * 0.12 * sc;
        b.z -= cos(ph) * 0.2 * sc;
      }
      if (attack && l.front) {
        b.y += 0.2 * sc * strike;
        b.z += 0.28 * sc * strike;
      }
      b.x += l.side * fall * 0.34 * sc;
      const m = a.clone().lerp(b, 0.5);
      m.z -= 0.12 * sc;
      linkLimb(l.upper, a, m);
      linkLimb(l.lower, m, b);
      l.foot.position.copy(b);
      l.foot.rotation.set(0, 0, l.side * fall * 0.8);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.24, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildBelker(impactCueMs: number) {
  const { rock, rod, plate, lit, finish } = sculpt();
  const sc = 1.44;
  const smoke = 0x2a2c36;
  const ash = 0x626878;
  const emberMat = lit(0xff6422);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.58 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Swirling demonic smoke torso tapering into ash clouds!
  rod(body, smoke, [0, -0.44 * sc, -0.04 * sc], [0, 0.38 * sc, 0.04 * sc], 0.1 * sc, 0.28 * sc, 7);
  const wisps: T.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * 2 * PI;
    const w = joint(body, `Wisp${i}`, [cos(ang) * 0.16 * sc, -0.32 * sc, sin(ang) * 0.16 * sc]);
    rod(w, ash, [0, 0, 0], [cos(ang) * 0.12 * sc, -0.22 * sc, sin(ang) * 0.12 * sc - 0.1 * sc], 0.06 * sc, 0.014 * sc, 5);
    wisps.push(w);
  }

  const head = joint(body, "Head", [0, 0.44 * sc, 0.04 * sc]);
  rock(head, smoke, [0, 0.1 * sc, 0.02 * sc], [0.14 * sc, 0.15 * sc, 0.15 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(head, ash, [s * 0.1 * sc, 0.2 * sc, 0], [s * 0.22 * sc, 0.38 * sc, -0.08 * sc], 0.036 * sc, 0.008 * sc, 5);
    rock(head, emberMat, [s * 0.056 * sc, 0.11 * sc, 0.16 * sc], [0.032 * sc, 0.024 * sc, 0.02 * sc], [0, 0, 0], true);
  }

  const wings: { side: -1 | 1; g: T.Group }[] = [];
  for (const s of SIDES) {
    const g = joint(body, `Wing${s > 0 ? "L" : "R"}`, [s * 0.22 * sc, 0.26 * sc, -0.08 * sc]);
    rod(g, ash, [0, 0, 0], [s * 0.56 * sc, 0.36 * sc, -0.14 * sc], 0.036 * sc, 0.018 * sc, 5);
    plate(
      g,
      smoke,
      [0, 0, 0],
      [
        [0, 0],
        [s * 0.56 * sc, 0.36 * sc],
        [s * 0.86 * sc, 0.04 * sc],
        [s * 0.44 * sc, -0.22 * sc],
        [0, -0.14 * sc],
      ],
      0.022 * sc,
      [0.18, 0, 0],
    );
    wings.push({ side: s, g });
  }

  const arms: { side: -1 | 1; g: T.Group }[] = [];
  for (const s of SIDES) {
    const g = joint(body, `Arm${s > 0 ? "L" : "R"}`, [s * 0.26 * sc, 0.28 * sc, 0.06 * sc]);
    rod(g, smoke, [0, 0, 0], [s * 0.1 * sc, -0.16 * sc, 0.26 * sc], 0.068 * sc, 0.04 * sc, 5);
    for (const dx of [-0.028, 0, 0.028]) rod(g, emberMat, [s * 0.1 * sc + dx * sc, -0.16 * sc, 0.26 * sc], [s * 0.1 * sc + dx * sc, -0.22 * sc, 0.46 * sc], 0.015 * sc, 0.004 * sc, 4);
    arms.push({ side: s, g });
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
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.06 * sin(u) * sc : walk ? 0.14 * sc + 0.06 * sin(u * 2) * sc : 0) - 0.05 * flinch * sc - fall * (bodyY - 0.16 * sc), (0.44 * strike - 0.14 * load - 0.12 * flinch) * sc);
    body.rotation.set((walk ? 0.2 : 0.06) - 0.18 * load + 0.28 * strike - 0.18 * flinch + 1.44 * fall, 0, flinch * 0.16 + 0.12 * fall);
    body.scale.set(1 + fall * 0.16, 1 - fall * 0.5, 1 - fall * 0.34);

    for (const w of wings) w.g.rotation.set(0.3 * fall, 0, w.side * ((idle ? 0.2 * sin(u) : walk ? 0.48 * sin(u * 2) : 0.36 * load - 0.48 * strike) * (1 - fall) - 0.6 * fall));
    for (const a of arms) a.g.rotation.set(-0.65 * load - 0.75 * strike, a.side * (0.2 * load - 0.2 * strike), a.side * fall * 0.4);
    for (let i = 0; i < wisps.length; i++) wisps[i].rotation.set(0.2 * sin(u + i) * (1 - fall), 0, 0.2 * cos(u + i) * (1 - fall));
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.38, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildCrysmal(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.74;
  const quartz = 0x7654a8;
  const darkCrys = 0x452d70;
  const glowMat = lit(0x82f4ff);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.34 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Faceted crystal scorpion carapace + dorsal shards
  rock(body, quartz, [0, 0.06 * sc, 0], [0.34 * sc, 0.2 * sc, 0.46 * sc], [0, 0, 0], true);
  rod(body, glowMat, [0, 0.22 * sc, 0.1 * sc], [0, 0.44 * sc, 0.02 * sc], 0.065 * sc, 0.012 * sc, 5);
  rod(body, glowMat, [0, 0.22 * sc, -0.14 * sc], [0, 0.4 * sc, -0.22 * sc], 0.055 * sc, 0.01 * sc, 5);
  for (const s of SIDES) rock(body, glowMat, [s * 0.12 * sc, 0.12 * sc, 0.42 * sc], [0.036 * sc, 0.032 * sc, 0.028 * sc], [0, 0, 0], true);

  // Twin crystal scorpion pincers!
  const pincers: { side: -1 | 1; g: T.Group }[] = [];
  for (const s of SIDES) {
    const g = joint(body, `Pincer${s > 0 ? "L" : "R"}`, [s * 0.26 * sc, 0.02 * sc, 0.36 * sc]);
    rod(g, darkCrys, [0, 0, 0], [s * 0.18 * sc, -0.02 * sc, 0.32 * sc], 0.056 * sc, 0.042 * sc, 5);
    rock(g, glowMat, [s * 0.18 * sc, -0.02 * sc, 0.44 * sc], [0.095 * sc, 0.065 * sc, 0.16 * sc], [0, -s * 0.25, 0], true);
    pincers.push({ side: s, g });
  }

  // Arched crystal scorpion stinger tail!
  const tail = joint(body, "Tail", [0, 0.1 * sc, -0.44 * sc]);
  rod(tail, quartz, [0, 0, 0], [0, 0.34 * sc, -0.22 * sc], 0.09 * sc, 0.06 * sc, 5);
  const stinger = joint(tail, "Stinger", [0, 0.34 * sc, -0.22 * sc]);
  rod(stinger, darkCrys, [0, 0, 0], [0, 0.22 * sc, 0.2 * sc], 0.058 * sc, 0.038 * sc, 5);
  rod(stinger, glowMat, [0, 0.22 * sc, 0.2 * sc], [0, 0.14 * sc, 0.44 * sc], 0.038 * sc, 0.008 * sc, 4);

  // 6 crystal legs
  const legs = [
    { name: "FR", side: -1, idx: 0, hip: [-0.28 * sc, -0.02 * sc, 0.22 * sc] as Point, foot: [-0.56 * sc, 0, 0.34 * sc] as Point },
    { name: "FL", side: 1, idx: 1, hip: [0.28 * sc, -0.02 * sc, 0.22 * sc] as Point, foot: [0.56 * sc, 0, 0.34 * sc] as Point },
    { name: "MR", side: -1, idx: 2, hip: [-0.3 * sc, -0.02 * sc, -0.02 * sc] as Point, foot: [-0.62 * sc, 0, -0.02 * sc] as Point },
    { name: "ML", side: 1, idx: 3, hip: [0.3 * sc, -0.02 * sc, -0.02 * sc] as Point, foot: [0.62 * sc, 0, -0.02 * sc] as Point },
    { name: "BR", side: -1, idx: 4, hip: [-0.28 * sc, -0.02 * sc, -0.26 * sc] as Point, foot: [-0.56 * sc, 0, -0.38 * sc] as Point },
    { name: "BL", side: 1, idx: 5, hip: [0.28 * sc, -0.02 * sc, -0.26 * sc] as Point, foot: [0.56 * sc, 0, -0.38 * sc] as Point },
  ].map((d) => {
    const upper = joint(root, `LegUp${d.name}`);
    const lower = joint(root, `LegLow${d.name}`);
    rod(upper, darkCrys, [0, 0, 0], [0, 1, 0], 0.048 * sc, 0.034 * sc, 5);
    rod(lower, quartz, [0, 0, 0], [0, 1, 0], 0.034 * sc, 0.016 * sc, 5);
    return { ...d, footRest: d.foot, upper, lower };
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
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : walk ? Math.abs(sin(u * 2)) * 0.04 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.12 * sc), (0.44 * strike - 0.14 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.14 * load + 0.18 * strike - 0.14 * flinch, 0, flinch * 0.16);
    body.scale.set(1 + fall * 0.16, 1 - fall * 0.62, 1);

    for (const p of pincers) p.g.rotation.set(-0.2 * load + 0.18 * strike, p.side * (0.28 * load - 0.3 * strike), 0);
    tail.rotation.set(-0.4 * load + 0.62 * strike - 0.7 * fall, 0.12 * sin(u) * (1 - fall), 0);
    stinger.rotation.set(-0.25 * load + 0.45 * strike - 0.5 * fall, 0, 0);

    body.updateMatrixWorld(true);
    for (const l of legs) {
      const a = V(l.hip).applyMatrix4(body.matrix);
      const b = V(l.footRest);
      const ph = u + (l.idx % 2 === 0 ? 0 : PI);
      if (walk) {
        b.y += Math.max(0, sin(ph)) * 0.14 * sc;
        b.z -= cos(ph) * 0.16 * sc;
      }
      b.x += l.side * fall * 0.2 * sc;
      const m = a.clone().lerp(b, 0.5);
      m.y += 0.24 * sc * (1 - fall * 0.78);
      linkLimb(l.upper, a, m);
      linkLimb(l.lower, m, b);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 0.98, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildInvisibleStalker(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.42;
  const air = 0x8eb8cc;
  const mistMat = lit(0xd8f6ff);
  const coreMat = lit(0x9ce2ff);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.56 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Swirling wind-distortion vortex silhouette!
  rod(body, air, [0, -0.44 * sc, 0], [0, 0.38 * sc, 0.02 * sc], 0.08 * sc, 0.24 * sc, 7);
  // Orbiting translucent wind ribbons
  const swirls: T.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * 2 * PI;
    const g = joint(body, `Swirl${i}`, [cos(ang) * 0.22 * sc, (-0.18 + i * 0.16) * sc, sin(ang) * 0.22 * sc]);
    rod(g, mistMat, [0, 0, 0], [-sin(ang) * 0.24 * sc, 0.1 * sc, cos(ang) * 0.24 * sc], 0.032 * sc, 0.008 * sc, 4);
    swirls.push(g);
  }
  const head = joint(body, "Head", [0, 0.44 * sc, 0.03 * sc]);
  rock(head, air, [0, 0.1 * sc, 0], [0.13 * sc, 0.15 * sc, 0.13 * sc], [0, 0, 0], true);
  for (const s of SIDES) rock(head, mistMat, [s * 0.05 * sc, 0.11 * sc, 0.135 * sc], [0.026 * sc, 0.02 * sc, 0.016 * sc], [0, 0, 0], true);

  const arms: { side: -1 | 1; g: T.Group }[] = [];
  for (const s of SIDES) {
    const g = joint(body, `Arm${s > 0 ? "L" : "R"}`, [s * 0.25 * sc, 0.28 * sc, 0.04 * sc]);
    rod(g, air, [0, 0, 0], [s * 0.08 * sc, -0.18 * sc, 0.22 * sc], 0.068 * sc, 0.044 * sc, 5);
    rod(g, coreMat, [s * 0.08 * sc, -0.18 * sc, 0.22 * sc], [s * 0.04 * sc, -0.16 * sc, 0.48 * sc], 0.046 * sc, 0.024 * sc, 5);
    arms.push({ side: s, g });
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
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, bodyY + (idle ? 0.06 * sin(u) * sc : walk ? 0.14 * sc + 0.06 * sin(u * 2) * sc : 0) - 0.05 * flinch * sc - fall * (bodyY - 0.14 * sc), (0.48 * strike - 0.14 * load - 0.12 * flinch) * sc);
    body.rotation.set((walk ? 0.22 : 0.04) - 0.18 * load + 0.28 * strike - 0.18 * flinch + 1.44 * fall, idle ? 0.16 * sin(u) : 0, flinch * 0.18 + 0.14 * fall);
    body.scale.set(1 + fall * 0.24, 1 - fall * 0.54, 1 - fall * 0.34);

    for (let i = 0; i < swirls.length; i++) swirls[i].rotation.y = u * 2 + i;
    for (const a of arms) a.g.rotation.set(-0.85 * load - 0.9 * strike, a.side * (0.2 * load - 0.2 * strike), a.side * fall * 0.45);
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.32, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildMagmin(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.74;
  const crust = 0x2e2220;
  const magmaMat = lit(0xff6618);
  const flareMat = lit(0xffd63c);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.48 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  rock(body, crust, [0, 0, 0], [0.22 * sc, 0.11 * sc, 0.17 * sc], [0, 0, 0], true);
  const torso = joint(body, "Torso", [0, 0.06 * sc, 0]);
  rod(torso, crust, [0, 0, 0], [0, 0.42 * sc, 0.04 * sc], 0.22 * sc, 0.26 * sc, 7);
  // Glowing molten magma chest core & cracks!
  rock(torso, magmaMat, [0, 0.22 * sc, 0.22 * sc], [0.16 * sc, 0.15 * sc, 0.06 * sc], [0, 0, 0], true);
  rock(torso, flareMat, [0, 0.22 * sc, 0.26 * sc], [0.08 * sc, 0.08 * sc, 0.03 * sc], [0, 0, 0], true);

  const head = joint(torso, "Head", [0, 0.44 * sc, 0.04 * sc]);
  rock(head, crust, [0, 0.1 * sc, 0.02 * sc], [0.145 * sc, 0.14 * sc, 0.145 * sc], [0, 0, 0], true);
  // Blazing flame hair crest!
  for (let i = 0; i < 3; i++) {
    rod(head, i === 1 ? flareMat : magmaMat, [(i - 1) * 0.07 * sc, 0.2 * sc, 0], [(i - 1) * 0.11 * sc, 0.36 * sc, -0.04 * sc], 0.042 * sc, 0.008 * sc, 4);
  }
  for (const s of SIDES) rock(head, flareMat, [s * 0.06 * sc, 0.11 * sc, 0.155 * sc], [0.03 * sc, 0.024 * sc, 0.02 * sc], [0, 0, 0], true);

  const armUpL = joint(torso, "ArmUpL", [0.28 * sc, 0.34 * sc, 0.04 * sc]);
  rod(armUpL, crust, [0, 0, 0], [0.05 * sc, -0.2 * sc, 0.08 * sc], 0.072 * sc, 0.062 * sc, 5);
  const armLowL = joint(armUpL, "ArmLowL", [0.05 * sc, -0.2 * sc, 0.08 * sc]);
  rod(armLowL, magmaMat, [0, 0, 0], [0, -0.16 * sc, 0.18 * sc], 0.064 * sc, 0.058 * sc, 5);
  rock(armLowL, flareMat, [0, -0.18 * sc, 0.22 * sc], [0.092 * sc, 0.088 * sc, 0.095 * sc], [0, 0, 0], true);

  const armUpR = joint(torso, "ArmUpR", [-0.28 * sc, 0.34 * sc, 0.04 * sc]);
  rod(armUpR, crust, [0, 0, 0], [-0.05 * sc, -0.2 * sc, 0.08 * sc], 0.072 * sc, 0.062 * sc, 5);
  const armLowR = joint(armUpR, "ArmLowR", [-0.05 * sc, -0.2 * sc, 0.08 * sc]);
  rod(armLowR, magmaMat, [0, 0, 0], [0, -0.16 * sc, 0.18 * sc], 0.064 * sc, 0.058 * sc, 5);
  rock(armLowR, flareMat, [0, -0.18 * sc, 0.22 * sc], [0.092 * sc, 0.088 * sc, 0.095 * sc], [0, 0, 0], true);

  const thighL = joint(body, "ThighL", [0.13 * sc, -0.04 * sc, 0]);
  rod(thighL, crust, [0, 0, 0], [0, -0.22 * sc, 0.02 * sc], 0.082 * sc, 0.07 * sc, 5);
  const shinL = joint(thighL, "ShinL", [0, -0.22 * sc, 0.02 * sc]);
  rod(shinL, magmaMat, [0, 0, 0], [0, -0.2 * sc, -0.02 * sc], 0.07 * sc, 0.064 * sc, 5);
  rock(shinL, crust, [0, -0.2 * sc, 0.05 * sc], [0.084 * sc, 0.045 * sc, 0.13 * sc], [0, 0, 0], true);

  const thighR = joint(body, "ThighR", [-0.13 * sc, -0.04 * sc, 0]);
  rod(thighR, crust, [0, 0, 0], [0, -0.22 * sc, 0.02 * sc], 0.082 * sc, 0.07 * sc, 5);
  const shinR = joint(thighR, "ShinR", [0, -0.22 * sc, 0.02 * sc]);
  rod(shinR, magmaMat, [0, 0, 0], [0, -0.2 * sc, -0.02 * sc], 0.07 * sc, 0.064 * sc, 5);
  rock(shinR, crust, [0, -0.2 * sc, 0.05 * sc], [0.084 * sc, 0.045 * sc, 0.13 * sc], [0, 0, 0], true);

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.1) / 0.78) : 0;

    body.position.set(0, bodyY + (idle ? 0.02 * sin(u) * sc : walk ? Math.abs(sin(u)) * 0.045 * sc : 0) - 0.04 * flinch * sc - fall * (bodyY - 0.14 * sc), (0.4 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(-0.16 * load + 0.26 * strike - 0.18 * flinch + 1.46 * fall, walk ? 0.08 * sin(u) : -0.16 * load + 0.22 * strike, flinch * 0.16 + 0.12 * fall);
    body.scale.set(1 + fall * 0.12, 1, 1 - fall * 0.4);
    torso.rotation.set(-0.12 * load + 0.22 * strike, -0.14 * load + 0.2 * strike, 0);
    const legSwing = walk ? 0.48 * sin(u) : 0;
    thighL.rotation.set(legSwing - 0.12 * strike + 0.12 * fall, 0, 0.12 * fall);
    thighR.rotation.set(-legSwing + 0.18 * strike + 0.12 * fall, 0, -0.12 * fall);
    armUpR.rotation.set(-1.3 * load - 0.9 * strike - 0.35 * fall, 0, -0.18 - 0.42 * fall);
    armUpL.rotation.set(-1.05 * load - 0.85 * strike - 0.35 * fall, 0, 0.18 + 0.42 * fall);
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.02, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildThoqqua(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 0.96;
  const basalt = 0x362420;
  const lavaMat = lit(0xff5a18);
  const hotTip = lit(0xffe866);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.18 * sc, 0]);

  // Coiled molten rock-drilling fire worm!
  rock(body, basalt, [0, 0, -0.14 * sc], [0.34 * sc, 0.14 * sc, 0.34 * sc], [0, 0, 0], true);
  rock(body, lavaMat, [0, 0.04 * sc, -0.14 * sc], [0.36 * sc, 0.06 * sc, 0.36 * sc], [0, 0, 0], true);

  const neck = joint(body, "Neck", [0, 0.08 * sc, 0.1 * sc]);
  for (let i = 0; i < 4; i++) {
    const y = (0.08 + i * 0.12) * sc;
    const z = (0.04 + i * 0.045) * sc;
    rock(neck, i % 2 === 0 ? basalt : lavaMat, [0, y, z], [(0.16 - i * 0.014) * sc, 0.085 * sc, (0.16 - i * 0.014) * sc], [0, 0, 0], true);
  }
  // White-hot conical rock-melting drill head!
  const head = joint(neck, "Head", [0, 0.54 * sc, 0.2 * sc]);
  rod(head, lavaMat, [0, 0, 0], [0, 0.04 * sc, 0.24 * sc], 0.12 * sc, 0.06 * sc, 6);
  rod(head, hotTip, [0, 0.04 * sc, 0.24 * sc], [0, 0.04 * sc, 0.44 * sc], 0.06 * sc, 0.01 * sc, 5);

  const tail = joint(body, "Tail", [0, 0.02 * sc, -0.38 * sc]);
  rod(tail, basalt, [0, 0, 0], [0, 0.02 * sc, -0.44 * sc], 0.12 * sc, 0.04 * sc, 5);
  rock(tail, lavaMat, [0, 0.02 * sc, -0.22 * sc], [0.11 * sc, 0.07 * sc, 0.08 * sc], [0, 0, 0], true);

  finish();
  optimizeBipedGeometry(root);

  function pose(name: string, t: number) {
    const idle = name === "Idle";
    const walk = name === "Walk";
    const attack = name === "Attack";
    const hit = name === "Hit";
    const death = name === "Death";
    const u = idle || walk ? t * 2 * PI : 0;
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, 0.18 * sc - fall * 0.06 * sc, (0.42 * strike - 0.14 * load - 0.1 * flinch) * sc);
    body.rotation.set(0, walk ? 0.28 * sin(u) : 0, flinch * 0.18 + 0.12 * fall);
    body.scale.set(1 + fall * 0.14, 1 - fall * 0.52, 1);

    neck.rotation.set(-0.34 * load + 0.62 * strike - 0.2 * flinch + 1.25 * fall, (walk ? -0.22 : 0.12) * sin(u) * (1 - fall), 0);
    tail.rotation.set(0, (walk ? 0.36 : 0.16) * sin(u) * (1 - fall), 0);
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.04, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

function buildAssassinVine(impactCueMs: number) {
  const { rock, rod, finish } = sculpt();
  const sc = 1.24;
  const vine = 0x2c5c28;
  const leaf = 0x3e7e34;
  const bark = 0x4b3824;
  const berry = 0x94245e;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.26 * sc, 0]);

  // Coiled knotted vine root mound studded with leafy clusters & purple berries!
  rock(body, bark, [0, -0.06 * sc, 0], [0.54 * sc, 0.22 * sc, 0.54 * sc], [0, 0, 0], true);
  rock(body, vine, [0, 0.14 * sc, -0.04 * sc], [0.42 * sc, 0.24 * sc, 0.42 * sc], [0, 0.4, 0], true);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * 2 * PI;
    rock(body, leaf, [cos(ang) * 0.38 * sc, 0.18 * sc, sin(ang) * 0.38 * sc], [0.16 * sc, 0.1 * sc, 0.16 * sc], [0.2, ang, 0], true);
    rock(body, berry, [cos(ang) * 0.34 * sc, 0.28 * sc, sin(ang) * 0.34 * sc], [0.065 * sc, 0.065 * sc, 0.065 * sc], [0, 0, 0], true);
  }

  // 4 rising thorny strangler whip-vines!
  const whips: { side: -1 | 1; idx: number; base: T.Group; tip: T.Group }[] = [];
  for (const s of SIDES) {
    for (let k = 0; k < 2; k++) {
      const base = joint(body, `Whip${s > 0 ? "L" : "R"}${k}`, [s * (0.22 + k * 0.14) * sc, 0.2 * sc, (0.18 - k * 0.22) * sc]);
      rod(base, vine, [0, 0, 0], [s * 0.12 * sc, 0.48 * sc, 0.12 * sc], 0.072 * sc, 0.046 * sc, 5);
      rock(base, leaf, [s * 0.1 * sc, 0.34 * sc, 0.14 * sc], [0.12 * sc, 0.06 * sc, 0.12 * sc], [0, 0, 0], true);
      const tip = joint(base, `WhipTip${s > 0 ? "L" : "R"}${k}`, [s * 0.12 * sc, 0.48 * sc, 0.12 * sc]);
      rod(tip, leaf, [0, 0, 0], [s * 0.04 * sc, 0.18 * sc, 0.48 * sc], 0.046 * sc, 0.014 * sc, 5);
      rock(tip, berry, [s * 0.04 * sc, 0.18 * sc, 0.3 * sc], [0.055 * sc, 0.055 * sc, 0.055 * sc], [0, 0, 0], true);
      whips.push({ side: s, idx: k, base, tip });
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
    const bell = (a: number, b: number, c: number) => smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));
    const load = attack ? bell(0, 0.24, 0.45) : 0;
    const strike = attack ? bell(0.24, 0.5, 0.84) : 0;
    const flinch = hit ? bell(0, 0.28, 1.0) : 0;
    const fall = death ? smooth((t - 0.12) / 0.76) : 0;

    body.position.set(0, 0.26 * sc - fall * 0.12 * sc, (0.36 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(0, walk ? 0.2 * sin(u) : 0, flinch * 0.16);
    body.scale.set(1 + fall * 0.2, 1 - fall * 0.62, 1 + fall * 0.14);

    for (const w of whips) {
      const ph = u + w.idx * 1.4 + (w.side > 0 ? PI : 0);
      w.base.rotation.set(-0.36 * load + 0.58 * strike + 0.16 * sin(ph) * (1 - fall) + 1.25 * fall, w.side * (0.2 * load - 0.22 * strike), w.side * (0.14 * cos(ph) * (1 - fall) + 0.4 * fall));
      w.tip.rotation.set(-0.3 * load + 0.42 * strike + 0.2 * fall, w.side * 0.18 * sin(ph) * (1 - fall), 0);
    }
    groundRoot(root);
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.24, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}

type BuildResult = { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, (cue: number) => BuildResult> = {
  "dragon-turtle": (cue) => buildDragonTurtle(cue),
  "force-dragon-wyrmling": (cue) =>
    buildWingedDragon(
      { sc: 1.54, bodyCol: 0x5c8ec4, bellyCol: 0x9cd2f2, wingCol: 0x76c8ee, hornCol: 0xd6f4ff, eyeCol: 0xa2f8ff },
      cue,
    ),
  "golden-protector-celestial-half-dragon-lammasu": (cue) =>
    buildWingedDragon(
      { sc: 1.24, bodyCol: 0xd8a43a, bellyCol: 0xf0d686, wingCol: 0xf4ecd4, hornCol: 0xe8bd48, eyeCol: 0x66e8ff, lionMane: true },
      cue,
    ),
  pseudodragon: (cue) =>
    buildWingedDragon(
      { sc: 0.44, bodyCol: 0xa83428, bellyCol: 0xd48e4c, wingCol: 0x82241c, hornCol: 0xe0c89a, eyeCol: 0xffe048, stinger: true },
      cue,
    ),
  belker: (cue) => buildBelker(cue),
  crysmal: (cue) => buildCrysmal(cue),
  "invisible-stalker": (cue) => buildInvisibleStalker(cue),
  magmin: (cue) => buildMagmin(cue),
  thoqqua: (cue) => buildThoqqua(cue),
  "assassin-vine": (cue) => buildAssassinVine(cue),
};

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const manifest = [];
  for (const token of BESTIARIO_LOTE24_TOKENS) {
    const fn = BUILDERS[token.id];
    if (!fn) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = fn(token.impactCueMs!);
    const outPath = resolve(OUT_DIR, `${token.id}.glb`);
    await exportGlb(root, clips, outPath);
    const glb = readFileSync(outPath);
    const sha256 = createHash("sha256").update(glb).digest("hex");
    manifest.push({
      id: token.id,
      size: token.size,
      targetHeight: token.targetHeight,
      url: token.url,
      bytes: glb.length,
      sha256,
      clips: clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(3)) })),
    });
    console.log(
      `Built ${token.id} (${token.size}) -> ${(glb.length / 1024).toFixed(1)} KB [${clips.map((c) => `${c.name}:${c.duration.toFixed(2)}s`).join(", ")}]`,
    );
  }
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
