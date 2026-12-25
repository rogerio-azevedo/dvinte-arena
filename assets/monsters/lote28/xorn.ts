import * as T from "three";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
}

export interface XornConfig {
  scale: number;
  stoneCol: number;
  stoneDark: number;
  gemCol: number;
  eyeCol: number;
}

export function buildXorn(impactCueMs: number, cfg: XornConfig) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const gemMat = lit(cfg.gemCol);
  const eyeMat = lit(cfg.eyeCol);
  const tooth = 0xdad6c5;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.28 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Iconic tri-symmetric rocky barrel body!
  const torso = joint(body, "Torso", [0, 0, 0]);
  rock(torso, cfg.stoneCol, [0, 0.34 * sc, 0], [0.36 * sc, 0.36 * sc, 0.36 * sc], [0, 0, 0], true);
  rock(torso, cfg.stoneDark, [0, 0.2 * sc, 0], [0.32 * sc, 0.2 * sc, 0.32 * sc], [0, 0, 0], true);

  // Huge gaping top-of-head stone maw lined with jagged mineral teeth!
  rock(torso, 0x241d1c, [0, 0.66 * sc, 0], [0.22 * sc, 0.08 * sc, 0.22 * sc], [0, 0, 0], true);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 2 * PI;
    rod(torso, tooth, [sin(a) * 0.2 * sc, 0.66 * sc, cos(a) * 0.2 * sc], [sin(a) * 0.14 * sc, 0.77 * sc, cos(a) * 0.14 * sc], 0.032 * sc, 0.008 * sc, 4);
  }

  // 3-fold symmetry: 3 eyes, 3 digging-claw arms, 3 pillar legs spaced 120 deg apart!
  const arms: Array<{ i: number; a: number; arm: T.Group }> = [];
  const legs: Array<{ i: number; a: number; leg: T.Group }> = [];

  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * PI) / 3; // 0 = front (+Z), 120 deg, 240 deg
    const aMid = a + PI / 3;
    // Glowing recessed eye + gem cluster between arms
    rock(torso, cfg.stoneDark, [sin(a) * 0.34 * sc, 0.44 * sc, cos(a) * 0.34 * sc], [0.09 * sc, 0.07 * sc, 0.06 * sc], [0, a, 0], true);
    rock(torso, eyeMat, [sin(a) * 0.37 * sc, 0.44 * sc, cos(a) * 0.37 * sc], [0.048 * sc, 0.036 * sc, 0.03 * sc], [0, a, 0], true);
    rock(torso, gemMat, [sin(aMid) * 0.32 * sc, 0.52 * sc, cos(aMid) * 0.32 * sc], [0.06 * sc, 0.09 * sc, 0.055 * sc], [0.2, aMid, 0.1], true);

    // Massive digging-claw arm (offset so front-left & front-right reach forward clearly!)
    const armAngle = a - PI / 6;
    const arm = joint(torso, `Arm_${i}`, [sin(armAngle) * 0.34 * sc, 0.38 * sc, cos(armAngle) * 0.34 * sc]);
    arm.rotation.y = armAngle;
    rod(arm, cfg.stoneCol, [0, 0, 0], [0, -0.06 * sc, 0.26 * sc], 0.095 * sc, 0.08 * sc, 6);
    rod(arm, cfg.stoneDark, [0, -0.06 * sc, 0.26 * sc], [0, -0.02 * sc, 0.48 * sc], 0.085 * sc, 0.07 * sc, 6);
    for (const ci of [-1, 0, 1]) {
      rod(arm, gemMat, [ci * 0.04 * sc, -0.02 * sc, 0.48 * sc], [ci * 0.048 * sc, -0.05 * sc, 0.62 * sc], 0.022 * sc, 0.005 * sc, 4);
    }
    arms.push({ i, a: armAngle, arm });

    // Thick stony pillar leg
    const leg = joint(body, `Leg_${i}`, [sin(a) * 0.22 * sc, 0.04 * sc, cos(a) * 0.22 * sc]);
    rod(leg, cfg.stoneDark, [0, 0, 0], [sin(a) * 0.08 * sc, -0.26 * sc, cos(a) * 0.08 * sc], 0.12 * sc, 0.14 * sc, 6);
    rock(leg, cfg.stoneCol, [sin(a) * 0.1 * sc, -0.27 * sc, cos(a) * 0.1 * sc], [0.15 * sc, 0.06 * sc, 0.15 * sc], [0, a, 0], true);
    legs.push({ i, a, leg });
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

    body.position.set(0, bodyY * (1 - 0.55 * fall) + (walk ? Math.abs(sin(u)) * 0.03 * sc : 0), strike * 0.26 * sc - load * 0.08 * sc - flinch * 0.08 * sc);
    body.scale.set(1 + 0.16 * fall, 1 - 0.58 * fall, 1 + 0.16 * fall);
    torso.rotation.set(strike * 0.32 - load * 0.16 - flinch * 0.24, idle ? sin(u) * 0.12 : walk ? sin(u) * 0.16 : 0, 0);

    for (const ar of arms) {
      const ph = ar.i * 2.1;
      ar.arm.rotation.set((idle ? sin(u + ph) * 0.12 : 0) + load * 0.45 - strike * 0.55 + fall * 0.4, ar.a, 0);
    }
    for (const lg of legs) {
      lg.leg.rotation.set(walk ? sin(u + lg.i * 2.1) * 0.32 : 0, 0, 0);
    }
    groundRoot(root);
  }

  const clips = bakeUndeadClips(root, pose, {
    Idle: 2.2,
    Walk: 1.0,
    Attack: Number(Math.max(0.84, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.56,
    Death: 1.08,
  });
  return { root, clips };
}
