import * as T from "three";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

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

export interface FormianConfig {
  scale: number;
  chitin: number;
  chitinDark: number;
  trim: number;
  accent: number;
  role: "warrior" | "taskmaster" | "myrmarch";
}

export function buildFormian(impactCueMs: number, cfg: FormianConfig) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const eye = lit(cfg.accent);
  const stingerGlow = lit(0xa8ff42);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.34 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Centaur-ant lower thorax & bulbous segmented abdomen + curved venomous stinger!
  rock(body, cfg.chitin, [0, 0.08 * sc, 0], [0.18 * sc, 0.14 * sc, 0.3 * sc], [0, 0, 0], true);
  const abdomen = joint(body, "Abdomen", [0, 0.1 * sc, -0.26 * sc]);
  rock(abdomen, cfg.chitinDark, [0, 0.06 * sc, -0.22 * sc], [0.22 * sc, 0.2 * sc, 0.32 * sc], [0.12, 0, 0], true);
  rock(abdomen, cfg.trim, [0, 0.14 * sc, -0.22 * sc], [0.18 * sc, 0.1 * sc, 0.14 * sc], [0.12, 0, 0], true);
  rod(abdomen, stingerGlow, [0, 0.08 * sc, -0.48 * sc], [0, 0.16 * sc, -0.66 * sc], 0.04 * sc, 0.008 * sc, 5);

  // 4 articulated insectoid ant legs!
  const legs = [
    { name: "FR", x: -0.17 * sc, z: 0.14 * sc, s: -1, ph: 0 },
    { name: "FL", x: 0.17 * sc, z: 0.14 * sc, s: 1, ph: PI },
    { name: "BR", x: -0.18 * sc, z: -0.18 * sc, s: -1, ph: PI },
    { name: "BL", x: 0.18 * sc, z: -0.18 * sc, s: 1, ph: 0 },
  ].map((d) => {
    const leg = joint(body, `AntLeg_${d.name}`, [d.x, 0.04 * sc, d.z]);
    rod(leg, cfg.chitinDark, [0, 0, 0], [d.s * 0.14 * sc, 0.08 * sc, 0.02 * sc], 0.045 * sc, 0.036 * sc, 5);
    rod(leg, cfg.chitin, [d.s * 0.14 * sc, 0.08 * sc, 0.02 * sc], [d.s * 0.22 * sc, -0.34 * sc, 0.04 * sc], 0.036 * sc, 0.02 * sc, 5);
    return { ...d, leg };
  });

  // Upright armored ant-centaur torso rising from front of thorax!
  const torso = joint(body, "Torso", [0, 0.14 * sc, 0.2 * sc]);
  rod(torso, cfg.chitin, [0, 0, 0], [0, 0.36 * sc, 0.04 * sc], 0.12 * sc, 0.16 * sc, 7);
  rock(torso, cfg.trim, [0, 0.28 * sc, 0.06 * sc], [0.19 * sc, 0.1 * sc, 0.13 * sc], [0, 0, 0], true);

  // Insectoid ant head with compound glowing eyes, serrated mandibles & long sweeping antennae
  const head = joint(torso, "Head", [0, 0.4 * sc, 0.06 * sc]);
  rock(head, cfg.chitin, [0, 0.09 * sc, 0.04 * sc], [0.11 * sc, 0.105 * sc, 0.13 * sc], [0, 0, 0], true);
  if (cfg.role === "myrmarch") {
    rock(head, cfg.trim, [0, 0.2 * sc, 0.02 * sc], [0.12 * sc, 0.065 * sc, 0.14 * sc], [0, 0, 0], true);
    rod(head, eye, [0, 0.25 * sc, 0.02 * sc], [0, 0.38 * sc, -0.12 * sc], 0.03 * sc, 0.008 * sc, 5);
  } else if (cfg.role === "taskmaster") {
    rock(head, eye, [0, 0.2 * sc, 0.06 * sc], [0.065 * sc, 0.075 * sc, 0.065 * sc], [0.3, 0.3, 0], true);
  }
  for (const s of SIDES) {
    rock(head, eye, [s * 0.075 * sc, 0.11 * sc, 0.13 * sc], [0.034 * sc, 0.032 * sc, 0.028 * sc], [0, 0, 0], true);
    rod(head, cfg.chitinDark, [s * 0.055 * sc, 0.03 * sc, 0.14 * sc], [s * 0.02 * sc, -0.02 * sc, 0.23 * sc], 0.022 * sc, 0.006 * sc, 4);
    rod(head, cfg.trim, [s * 0.05 * sc, 0.18 * sc, 0.08 * sc], [s * 0.18 * sc, 0.34 * sc, 0.22 * sc], 0.014 * sc, 0.005 * sc, 4);
  }

  // Clawed arms (Myrmarch & Taskmaster also carry gleaming mechanus spear/rod!)
  const armR = joint(torso, "ArmR", [-0.18 * sc, 0.32 * sc, 0.04 * sc]);
  rod(armR, cfg.chitin, [0, 0, 0], [-0.05 * sc, -0.18 * sc, 0.1 * sc], 0.046 * sc, 0.036 * sc, 6);
  rod(armR, cfg.chitinDark, [-0.05 * sc, -0.18 * sc, 0.1 * sc], [-0.02 * sc, -0.2 * sc, 0.28 * sc], 0.036 * sc, 0.026 * sc, 6);
  if (cfg.role === "myrmarch") {
    rod(armR, cfg.trim, [-0.02 * sc, -0.2 * sc, -0.16 * sc], [-0.02 * sc, -0.16 * sc, 0.64 * sc], 0.02 * sc, 0.006 * sc, 5);
  } else if (cfg.role === "taskmaster") {
    rod(armR, cfg.trim, [-0.02 * sc, -0.2 * sc, 0.14 * sc], [-0.02 * sc, -0.16 * sc, 0.52 * sc], 0.018 * sc, 0.018 * sc, 5);
    rock(armR, eye, [-0.02 * sc, -0.15 * sc, 0.56 * sc], [0.05 * sc, 0.05 * sc, 0.05 * sc], [0, 0, 0], true);
  } else {
    for (const ci of [-1, 1]) rod(armR, cfg.trim, [-0.02 * sc + ci * 0.02 * sc, -0.2 * sc, 0.28 * sc], [-0.02 * sc + ci * 0.025 * sc, -0.22 * sc, 0.42 * sc], 0.016 * sc, 0.004 * sc, 4);
  }

  const armL = joint(torso, "ArmL", [0.18 * sc, 0.32 * sc, 0.04 * sc]);
  rod(armL, cfg.chitin, [0, 0, 0], [0.05 * sc, -0.18 * sc, 0.1 * sc], 0.046 * sc, 0.036 * sc, 6);
  rod(armL, cfg.chitinDark, [0.05 * sc, -0.18 * sc, 0.1 * sc], [0.02 * sc, -0.2 * sc, 0.28 * sc], 0.036 * sc, 0.026 * sc, 6);
  for (const ci of [-1, 1]) rod(armL, cfg.trim, [0.02 * sc + ci * 0.02 * sc, -0.2 * sc, 0.28 * sc], [0.02 * sc + ci * 0.025 * sc, -0.22 * sc, 0.42 * sc], 0.016 * sc, 0.004 * sc, 4);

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

    // Belly collapse like centaur so abdomen stays flat and torso flops forward!
    body.position.set(0, bodyY * (1 - 0.62 * fall) + (walk ? Math.abs(sin(u)) * 0.03 * sc : 0), strike * 0.28 * sc - load * 0.1 * sc - flinch * 0.08 * sc);
    body.rotation.set(strike * 0.14 - load * 0.14 - flinch * 0.18 + fall * 0.16, 0, fall * 0.16);
    body.scale.set(1 + 0.1 * fall, 1 - 0.56 * fall, 1 + 0.1 * fall);

    torso.rotation.set(strike * 0.34 - load * 0.2 + fall * 1.15, idle ? sin(u) * 0.08 : 0, 0);
    abdomen.rotation.set(strike * 0.35 - load * 0.25 + (idle ? sin(u) * 0.08 : 0), 0, 0);
    armR.rotation.set(load * 0.55 - strike * 0.85, -strike * 0.2, 0);
    armL.rotation.set(load * 0.4 - strike * 0.7, strike * 0.2, 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + l.ph) * 0.36 : 0, 0, l.s * fall * 0.72);
    groundRoot(root);
  }

  const clips = bakeUndeadClips(root, pose, {
    Idle: 2.1,
    Walk: 0.98,
    Attack: Number(Math.max(0.84, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.56,
    Death: 1.08,
  });
  return { root, clips };
}
