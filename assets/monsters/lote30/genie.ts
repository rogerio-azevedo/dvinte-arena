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

export interface GenieConfig {
  scale: number;
  skinCol: number;
  sashCol: number;
  goldCol: number;
  vortexCol: number;
  glowCol: number;
  variant: "djinni" | "efreeti" | "janni";
}

export function buildGenie(impactCueMs: number, cfg: GenieConfig) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const glow = lit(cfg.glowCol);
  const hasLegs = cfg.variant === "janni";

  const root = new T.Group();
  root.name = "Root";
  const bodyY = (hasLegs ? 0.46 : 0.44) * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  let vortex: T.Group | null = null;
  let legs: Array<{ s: number; leg: T.Group }> = [];

  if (hasLegs) {
    // Janni: athletic desert genie with billowing harem trousers & curved boots!
    legs = SIDES.map((s) => {
      const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.1 * sc, 0, 0]);
      rod(leg, cfg.sashCol, [0, 0, 0], [0, -0.26 * sc, 0], 0.095 * sc, 0.062 * sc, 7);
      rod(leg, cfg.goldCol, [0, -0.26 * sc, 0], [0, -0.44 * sc, 0], 0.055 * sc, 0.044 * sc, 6);
      rock(leg, cfg.goldCol, [0, -0.44 * sc, 0.05 * sc], [0.055 * sc, 0.036 * sc, 0.11 * sc], [0, 0, 0], true);
      return { s, leg };
    });
  } else {
    // Djinni / Efreeti: tapering elemental cloud / flame tornado vortex!
    vortex = joint(body, "Vortex", [0, 0, 0]);
    rod(vortex, cfg.vortexCol, [0, -0.42 * sc, 0], [0, 0.06 * sc, 0], 0.07 * sc, 0.2 * sc, 9);
    rock(vortex, glow, [0, -0.18 * sc, 0], [0.22 * sc, 0.06 * sc, 0.22 * sc], [0.14, 0, 0.1], true);
    rock(vortex, cfg.vortexCol, [0, -0.34 * sc, 0], [0.16 * sc, 0.05 * sc, 0.16 * sc], [-0.12, 0, -0.1], true);
  }

  // Broad muscular noble genie upper torso + gilded collar & waist sash
  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, cfg.skinCol, [0, 0.02 * sc, 0], [0, 0.4 * sc, 0], 0.14 * sc, 0.21 * sc, 8);
  rock(torso, cfg.sashCol, [0, 0.06 * sc, 0], [0.18 * sc, 0.075 * sc, 0.16 * sc], [0, 0, 0], true);
  rock(torso, cfg.goldCol, [0, 0.36 * sc, 0.02 * sc], [0.22 * sc, 0.055 * sc, 0.17 * sc], [0, 0, 0], true);

  // Noble genie head — turban for Djinni/Janni, curled flaming horns & ember beard for Efreeti!
  const head = joint(torso, "Head", [0, 0.44 * sc, 0.02 * sc]);
  rock(head, cfg.skinCol, [0, 0.11 * sc, 0.01 * sc], [0.105 * sc, 0.115 * sc, 0.105 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, glow, [s * 0.044 * sc, 0.125 * sc, 0.105 * sc], [0.024 * sc, 0.016 * sc, 0.014 * sc], [0, 0, 0], true);
  }
  if (cfg.variant === "efreeti") {
    rock(head, glow, [0, 0.0, 0.08 * sc], [0.08 * sc, 0.1 * sc, 0.05 * sc], [0.15, 0, 0], true);
    for (const s of SIDES) {
      rod(head, 0x24191c, [s * 0.07 * sc, 0.19 * sc, 0], [s * 0.18 * sc, 0.34 * sc, -0.06 * sc], 0.036 * sc, 0.01 * sc, 6);
    }
  } else {
    // Jeweled royal turban!
    rock(head, cfg.sashCol, [0, 0.2 * sc, 0], [0.145 * sc, 0.09 * sc, 0.145 * sc], [0, 0, 0], true);
    rock(head, cfg.goldCol, [0, 0.22 * sc, 0.13 * sc], [0.038 * sc, 0.048 * sc, 0.03 * sc], [0, 0, 0], true);
    rock(head, glow, [0, 0.29 * sc, 0.11 * sc], [0.024 * sc, 0.07 * sc, 0.024 * sc], [-0.25, 0, 0], true);
  }

  // Muscular arms with gilded bracers (plus curved genie scimitar for Janni!)
  const armR = joint(torso, "ArmR", [-0.24 * sc, 0.35 * sc, 0]);
  rod(armR, cfg.skinCol, [0, 0, 0], [-0.06 * sc, -0.2 * sc, 0.1 * sc], 0.062 * sc, 0.05 * sc, 6);
  const foreR = joint(armR, "ForeR", [-0.06 * sc, -0.2 * sc, 0.1 * sc]);
  rod(foreR, cfg.goldCol, [0, 0, 0], [0.02 * sc, -0.05 * sc, 0.18 * sc], 0.055 * sc, 0.048 * sc, 6);
  if (cfg.variant === "janni") {
    rod(foreR, 0xe0ebf5, [0.02 * sc, -0.05 * sc, 0.18 * sc], [0.02 * sc, 0.02 * sc, 0.54 * sc], 0.026 * sc, 0.022 * sc, 5);
    rod(foreR, 0xe0ebf5, [0.02 * sc, 0.02 * sc, 0.54 * sc], [0.02 * sc, 0.14 * sc, 0.72 * sc], 0.024 * sc, 0.005 * sc, 5);
  } else {
    rock(foreR, glow, [0.02 * sc, -0.05 * sc, 0.22 * sc], [0.075 * sc, 0.075 * sc, 0.085 * sc], [0, 0, 0], true);
  }

  const armL = joint(torso, "ArmL", [0.24 * sc, 0.35 * sc, 0]);
  rod(armL, cfg.skinCol, [0, 0, 0], [0.06 * sc, -0.2 * sc, 0.1 * sc], 0.062 * sc, 0.05 * sc, 6);
  rod(armL, cfg.goldCol, [0.06 * sc, -0.2 * sc, 0.1 * sc], [0.04 * sc, -0.25 * sc, 0.26 * sc], 0.055 * sc, 0.048 * sc, 6);
  rock(armL, glow, [0.04 * sc, -0.25 * sc, 0.3 * sc], [0.07 * sc, 0.07 * sc, 0.08 * sc], [0, 0, 0], true);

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

    const bob = !hasLegs ? (idle ? sin(u) * 0.035 * sc : walk ? sin(u * 2) * 0.04 * sc : 0) : walk ? Math.abs(sin(u)) * 0.03 * sc : 0;
    body.position.set(0, bodyY * (1 - 0.72 * fall) + bob, strike * 0.28 * sc - load * 0.1 * sc - flinch * 0.08 * sc);
    body.rotation.set(fall * 1.44, 0, fall * 0.16);
    body.scale.set(1, 1 - 0.34 * fall, 1);

    torso.rotation.set(strike * 0.28 - load * 0.18 - flinch * 0.22, idle ? sin(u) * 0.08 : -load * 0.28 + strike * 0.26, 0);
    if (vortex) vortex.rotation.set(0, (idle || walk ? u : 0), 0);
    for (const l of legs) l.leg.rotation.set(walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.42 : 0, 0, 0);
    armR.rotation.set(load * 0.75 - strike * 1.05 + (walk ? -sin(u) * 0.32 : 0) - fall * 1.4, -strike * 0.22, -0.08 - fall * 0.35);
    foreR.rotation.set(-0.2 + load * 0.25 - strike * 0.18, 0, 0);
    armL.rotation.set(load * 0.5 - strike * 0.85 + (walk ? sin(u) * 0.32 : 0) - fall * 1.2, strike * 0.22, 0.12 + fall * 0.3);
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
