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

export interface CouatlConfig {
  scale: number;
  bodyCol: number;
  bellyCol: number;
  wingA: number;
  wingB: number;
  wingC: number;
  crestGlow: number;
  psionic?: boolean;
}

export function buildCouatl(impactCueMs: number, cfg: CouatlConfig) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const glow = lit(cfg.crestGlow);
  const fang = 0xf4f0e0;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.44 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Sinuous gliding serpentine body (chest -> mid -> tail segments)
  rock(body, cfg.bodyCol, [0, 0.14 * sc, 0.1 * sc], [0.16 * sc, 0.15 * sc, 0.34 * sc], [0, 0, 0], true);
  rock(body, cfg.bellyCol, [0, 0.04 * sc, 0.1 * sc], [0.12 * sc, 0.08 * sc, 0.28 * sc], [0, 0, 0], true);

  // Rising feathered serpent neck & noble dragon-serpent head
  const neck = joint(body, "Neck", [0, 0.18 * sc, 0.36 * sc]);
  rod(neck, cfg.bodyCol, [0, 0, 0], [0, 0.24 * sc, 0.18 * sc], 0.12 * sc, 0.095 * sc, 7);
  rock(neck, cfg.bodyCol, [0, 0.28 * sc, 0.28 * sc], [0.13 * sc, 0.11 * sc, 0.17 * sc], [0, 0, 0], true);
  // Vibrant feathered crest plumes (or luminous psionic crown!)
  for (let i = -2; i <= 2; i++) {
    rod(neck, i === 0 ? glow : cfg.wingC, [i * 0.036 * sc, 0.36 * sc, 0.22 * sc], [i * 0.065 * sc, 0.54 * sc, 0.04 * sc], 0.026 * sc, 0.008 * sc, 4);
  }
  if (cfg.psionic) {
    rock(neck, glow, [0, 0.48 * sc, 0.34 * sc], [0.065 * sc, 0.065 * sc, 0.065 * sc], [0.4, 0.4, 0], true);
  }
  for (const s of SIDES) {
    rock(neck, glow, [s * 0.088 * sc, 0.31 * sc, 0.36 * sc], [0.03 * sc, 0.022 * sc, 0.022 * sc], [0, 0, 0], true);
    rod(neck, fang, [s * 0.05 * sc, 0.23 * sc, 0.42 * sc], [s * 0.048 * sc, 0.17 * sc, 0.43 * sc], 0.015 * sc, 0.004 * sc, 4);
  }
  const jaw = joint(neck, "Jaw", [0, 0.22 * sc, 0.28 * sc]);
  rock(jaw, cfg.bellyCol, [0, -0.03 * sc, 0.12 * sc], [0.1 * sc, 0.045 * sc, 0.13 * sc], [0, 0, 0], true);

  // Huge rainbow-feathered celestial wings!
  const wings = SIDES.map((s) => {
    const w = joint(body, s < 0 ? "WingR" : "WingL", [s * 0.13 * sc, 0.22 * sc, 0.12 * sc]);
    rod(w, cfg.wingA, [0, 0, 0], [s * 0.48 * sc, 0.34 * sc, -0.06 * sc], 0.042 * sc, 0.024 * sc, 6);
    rock(w, cfg.wingA, [s * 0.28 * sc, 0.2 * sc, -0.08 * sc], [0.26 * sc, 0.16 * sc, 0.032 * sc], [0, 0, s * 0.35], true);
    rock(w, cfg.wingB, [s * 0.54 * sc, 0.24 * sc, -0.1 * sc], [0.24 * sc, 0.15 * sc, 0.028 * sc], [0, 0, s * 0.1], true);
    rock(w, cfg.wingC, [s * 0.72 * sc, 0.14 * sc, -0.14 * sc], [0.18 * sc, 0.13 * sc, 0.024 * sc], [0, 0, s * -0.22], true);
    return { s, w };
  });

  // Trailing articulated serpentine tail with feathered fan tip
  const tail1 = joint(body, "Tail1", [0, 0.08 * sc, -0.2 * sc]);
  rod(tail1, cfg.bodyCol, [0, 0, 0], [0, -0.12 * sc, -0.44 * sc], 0.11 * sc, 0.075 * sc, 6);
  const tail2 = joint(tail1, "Tail2", [0, -0.12 * sc, -0.44 * sc]);
  rod(tail2, cfg.bellyCol, [0, 0, 0], [0, -0.06 * sc, -0.42 * sc], 0.072 * sc, 0.032 * sc, 6);
  rock(tail2, cfg.wingC, [0, -0.06 * sc, -0.48 * sc], [0.16 * sc, 0.03 * sc, 0.16 * sc], [0, 0, 0], true);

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

    const bob = idle ? sin(u) * 0.04 * sc : walk ? sin(u * 2) * 0.05 * sc : 0;
    body.position.set(0, bodyY * (1 - 0.65 * fall) + bob, strike * 0.28 * sc - load * 0.1 * sc - flinch * 0.1 * sc);
    body.rotation.set(strike * 0.16 - load * 0.18 - flinch * 0.24 + fall * 0.12, idle ? sin(u) * 0.06 : 0, fall * 0.16);
    body.scale.set(1, 1 - 0.62 * fall, 1);

    neck.rotation.set(strike * 0.32 - load * 0.28 + (idle ? sin(u) * 0.08 : 0) + fall * 0.5, idle ? cos(u) * 0.1 : 0, 0);
    jaw.rotation.set(0.14 + (idle ? sin(u * 2) * 0.08 : 0) + load * 0.5 + strike * 0.6, 0, 0);
    tail1.rotation.set(idle ? sin(u) * 0.12 : 0, (idle || walk ? sin(u) * 0.28 : 0), 0);
    tail2.rotation.set(0, (idle || walk ? cos(u) * 0.34 : 0), 0);

    const flap = idle ? sin(u * 2) * 0.36 : walk ? sin(u * 2) * 0.55 : strike ? -0.45 : load ? 0.5 : 0;
    for (const wg of wings) {
      wg.w.rotation.set(fall * 0.35, wg.s * (-0.18 - fall * 0.3), wg.s * (flap - fall * 0.72));
    }
    groundRoot(root);
  }

  const clips = bakeUndeadClips(root, pose, {
    Idle: 2.1,
    Walk: 0.96,
    Attack: Number(Math.max(0.84, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.56,
    Death: 1.08,
  });
  return { root, clips };
}
