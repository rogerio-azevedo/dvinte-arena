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

export interface ArrowhawkConfig {
  scale: number;
  bodyCol: number;
  wingCol: number;
  trimCol: number;
  crestSize: number;
}

export function buildArrowhawk(impactCueMs: number, cfg: ArrowhawkConfig) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const beak = 0xe8b848;
  const bolt = lit(0x69f7ff);
  const eye = lit(0xfff480);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.46 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Sleek tapered avian torpedo torso
  rock(body, cfg.bodyCol, [0, 0, 0], [0.14 * sc, 0.14 * sc, 0.34 * sc], [0, 0, 0], true);
  rock(body, cfg.trimCol, [0, 0.08 * sc, 0.06 * sc], [0.1 * sc, 0.07 * sc, 0.24 * sc], [0, 0, 0], true);

  // Hawk head, hooked golden beak, lightning plume crest & surging electric ray bolt
  const head = joint(body, "Head", [0, 0.08 * sc, 0.3 * sc]);
  rock(head, cfg.bodyCol, [0, 0.04 * sc, 0.08 * sc], [0.105 * sc, 0.095 * sc, 0.13 * sc], [0, 0, 0], true);
  rod(head, beak, [0, 0.02 * sc, 0.17 * sc], [0, -0.02 * sc, 0.32 * sc], 0.045 * sc, 0.01 * sc, 5);
  // Swept lightning head crest
  rod(head, cfg.trimCol, [0, 0.12 * sc, 0.05 * sc], [0, (0.18 + 0.12 * cfg.crestSize) * sc, -0.14 * sc], 0.032 * sc, 0.008 * sc, 5);
  rod(head, bolt, [0, 0.11 * sc, 0.09 * sc], [0, (0.14 + 0.1 * cfg.crestSize) * sc, -0.08 * sc], 0.02 * sc, 0.006 * sc, 4);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.072 * sc, 0.06 * sc, 0.14 * sc], [0.022 * sc, 0.02 * sc, 0.024 * sc], [0, 0, 0], true);
  }
  // Electric arc surge node extending from beak on Attack!
  const spark = joint(head, "ElectricityRay", [0, 0, 0.31 * sc]);
  rod(spark, bolt, [0, 0, 0], [0, 0, 0.18 * sc], 0.022 * sc, 0.008 * sc, 5);

  // Iconic FOUR wings arranged in an X (2 upper raptor wings + 2 lower stabilizer wings)
  const upperWings = SIDES.map((s) => {
    const w = joint(body, s < 0 ? "UpperWingR" : "UpperWingL", [s * 0.11 * sc, 0.08 * sc, 0.06 * sc]);
    rod(w, cfg.trimCol, [0, 0, 0], [s * 0.42 * sc, 0.24 * sc, -0.04 * sc], 0.034 * sc, 0.02 * sc, 5);
    rock(w, cfg.wingCol, [s * 0.28 * sc, 0.14 * sc, -0.08 * sc], [0.28 * sc, 0.04 * sc, 0.16 * sc], [0, 0, s * 0.48], true);
    rock(w, cfg.trimCol, [s * 0.52 * sc, 0.26 * sc, -0.12 * sc], [0.22 * sc, 0.03 * sc, 0.12 * sc], [0, 0, s * 0.32], true);
    return { s, w };
  });
  const lowerWings = SIDES.map((s) => {
    const w = joint(body, s < 0 ? "LowerWingR" : "LowerWingL", [s * 0.1 * sc, -0.07 * sc, 0.02 * sc]);
    rod(w, cfg.trimCol, [0, 0, 0], [s * 0.32 * sc, -0.22 * sc, -0.06 * sc], 0.026 * sc, 0.014 * sc, 5);
    rock(w, cfg.wingCol, [s * 0.22 * sc, -0.14 * sc, -0.1 * sc], [0.22 * sc, 0.032 * sc, 0.12 * sc], [0, 0, s * -0.52], true);
    return { s, w };
  });

  // Long sweeping arrow-like elemental tail with glowing electric barb
  const tail = joint(body, "Tail", [0, 0, -0.3 * sc]);
  rod(tail, cfg.bodyCol, [0, 0, 0], [0, -0.04 * sc, -0.44 * sc], 0.06 * sc, 0.022 * sc, 5);
  rock(tail, cfg.trimCol, [0, -0.05 * sc, -0.46 * sc], [0.16 * sc, 0.025 * sc, 0.14 * sc], [0, 0, 0], true);
  rock(tail, bolt, [0, -0.05 * sc, -0.56 * sc], [0.04 * sc, 0.03 * sc, 0.09 * sc], [0, 0, 0], true);

  // Subtle tucked storm-talon legs beneath belly
  for (const s of SIDES) {
    rod(body, beak, [s * 0.05 * sc, -0.11 * sc, -0.04 * sc], [s * 0.06 * sc, -0.24 * sc, -0.1 * sc], 0.02 * sc, 0.012 * sc, 4);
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
    const load = attack ? bell(t, 0, 0.22, 0.44) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    const bob = idle ? sin(u) * 0.04 * sc : walk ? sin(u * 2) * 0.05 * sc : 0;
    body.position.set(0, bodyY * (1 - 0.72 * fall) + bob, strike * 0.24 * sc - load * 0.1 * sc - flinch * 0.1 * sc);
    body.rotation.set(0.06 + (walk ? 0.16 : 0) + strike * 0.16 - load * 0.2 - flinch * 0.28, 0, (idle ? sin(u) * 0.06 : 0) + fall * 0.22);
    body.scale.set(1, 1 - 0.62 * fall, 1);

    head.rotation.set(strike * 0.12 - load * 0.22, idle ? cos(u) * 0.1 : 0, 0);
    // Electric ray shoots forward from beak at attack peak!
    spark.scale.set(1 + strike * 0.6, 1 + strike * 0.6, 0.05 + strike * 2.4);
    tail.rotation.set((idle ? sin(u) * 0.12 : 0) - strike * 0.18, idle ? cos(u) * 0.1 : 0, 0);

    const flap = idle ? sin(u * 2) * 0.32 : walk ? sin(u * 2) * 0.52 : strike ? -0.35 : load ? 0.42 : 0;
    for (const uw of upperWings) {
      uw.w.rotation.set(0, uw.s * (-0.12 - fall * 0.35), uw.s * (flap - fall * 0.75));
    }
    for (const lw of lowerWings) {
      lw.w.rotation.set(0, lw.s * (-0.1 - fall * 0.3), lw.s * (-flap * 0.7 + fall * 0.72));
    }
    groundRoot(root);
  }

  const clips = bakeUndeadClips(root, pose, {
    Idle: 2.0,
    Walk: 0.92,
    Attack: Number(Math.max(0.8, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.54,
    Death: 1.05,
  });
  return { root, clips };
}
