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

export interface SalamanderConfig {
  scale: number;
  skinCol: number;
  scaleCol: number;
  flameCol: number;
  noble?: boolean;
}

export function buildSalamander(impactCueMs: number, cfg: SalamanderConfig) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const flame = lit(cfg.flameCol);
  const metal = 0x3b3235;
  const hotTip = lit(0xff7722);
  const gold = 0xe5b23c;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.14 * sc, 0]);

  // Coiled fiery serpent tail base!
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
    const r0 = (0.14 - i * 0.015) * sc;
    const r1 = (0.125 - i * 0.016) * sc;
    rod(tailBase, i % 2 === 0 ? cfg.scaleCol : cfg.skinCol, [a[0] * sc, a[1] * sc, a[2] * sc], [b[0] * sc, b[1] * sc, b[2] * sc], r0, r1, 7);
  }
  // Glowing fiery tail-tip whip
  const tailTip = joint(tailBase, "TailTip", [-0.12 * sc, 0.05 * sc, 0.24 * sc]);
  rod(tailTip, flame, [0, 0, 0], [-0.26 * sc, 0.08 * sc, 0.12 * sc], 0.04 * sc, 0.012 * sc, 5);

  // Muscular fiery brass-red humanoid upper torso rising from coils
  const torso = joint(body, "Torso", [0, 0.22 * sc, 0.02 * sc]);
  rod(torso, cfg.skinCol, [0, 0, 0], [0, 0.42 * sc, 0.04 * sc], 0.15 * sc, 0.19 * sc, 8);
  rock(torso, cfg.scaleCol, [0, 0.34 * sc, 0.06 * sc], [0.22 * sc, 0.12 * sc, 0.15 * sc], [0, 0, 0], true);
  if (cfg.noble) {
    rock(torso, gold, [0, 0.08 * sc, 0.02 * sc], [0.18 * sc, 0.05 * sc, 0.16 * sc], [0, 0, 0], true);
    for (const s of SIDES) {
      rock(torso, gold, [s * 0.24 * sc, 0.42 * sc, 0.04 * sc], [0.1 * sc, 0.06 * sc, 0.1 * sc], [0, 0, s * -0.25], true);
    }
  }

  // Fiery salamander head with blazing flame-mane crest (and gold crown for Noble!)
  const head = joint(torso, "Head", [0, 0.46 * sc, 0.05 * sc]);
  rock(head, cfg.skinCol, [0, 0.11 * sc, 0.02 * sc], [0.11 * sc, 0.12 * sc, 0.12 * sc], [0, 0, 0], true);
  rock(head, cfg.scaleCol, [0, 0.07 * sc, 0.12 * sc], [0.06 * sc, 0.045 * sc, 0.06 * sc], [0, 0, 0], true);
  for (let i = -2; i <= 2; i++) {
    rod(head, flame, [i * 0.04 * sc, 0.19 * sc, -0.02 * sc], [i * 0.055 * sc, (0.34 + (i === 0 ? 0.06 : 0)) * sc, -0.1 * sc], 0.028 * sc, 0.006 * sc, 4);
  }
  if (cfg.noble) {
    rock(head, gold, [0, 0.21 * sc, 0.02 * sc], [0.12 * sc, 0.04 * sc, 0.12 * sc], [0, 0, 0], true);
  }
  for (const s of SIDES) {
    rock(head, flame, [s * 0.048 * sc, 0.13 * sc, 0.12 * sc], [0.024 * sc, 0.018 * sc, 0.014 * sc], [0, 0, 0], true);
  }

  // Right arm wielding red-hot iron spear (or glowing double-pronged volcanic trident for Noble!)
  const armR = joint(torso, "ArmR", [-0.22 * sc, 0.36 * sc, 0.04 * sc]);
  rod(armR, cfg.skinCol, [0, 0, 0], [-0.05 * sc, -0.2 * sc, 0.12 * sc], 0.055 * sc, 0.045 * sc, 6);
  const foreR = joint(armR, "ForeR", [-0.05 * sc, -0.2 * sc, 0.12 * sc]);
  rod(foreR, cfg.scaleCol, [0, 0, 0], [0.02 * sc, -0.04 * sc, 0.2 * sc], 0.045 * sc, 0.038 * sc, 6);
  // Long red-hot iron spear extending straight forward!
  rod(foreR, metal, [0.02 * sc, -0.04 * sc, -0.28 * sc], [0.02 * sc, -0.02 * sc, 0.68 * sc], 0.02 * sc, 0.018 * sc, 5);
  rod(foreR, hotTip, [0.02 * sc, -0.02 * sc, 0.68 * sc], [0.02 * sc, -0.01 * sc, 0.96 * sc], 0.036 * sc, 0.005 * sc, 5);
  if (cfg.noble) {
    for (const s of SIDES) {
      rod(foreR, hotTip, [0.02 * sc + s * 0.06 * sc, -0.02 * sc, 0.66 * sc], [0.02 * sc + s * 0.09 * sc, -0.01 * sc, 0.88 * sc], 0.02 * sc, 0.004 * sc, 4);
    }
  }

  const armL = joint(torso, "ArmL", [0.22 * sc, 0.36 * sc, 0.04 * sc]);
  rod(armL, cfg.skinCol, [0, 0, 0], [0.06 * sc, -0.22 * sc, 0.12 * sc], 0.055 * sc, 0.042 * sc, 6);
  rock(armL, flame, [0.07 * sc, -0.24 * sc, 0.16 * sc], [0.05 * sc, 0.05 * sc, 0.05 * sc], [0, 0, 0], true);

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

    body.position.set(0, 0.14 * sc * (1 - 0.4 * fall), strike * 0.26 * sc - load * 0.1 * sc - flinch * 0.08 * sc);
    body.scale.set(1 + 0.14 * fall, 1 - 0.58 * fall, 1 + 0.14 * fall);
    tailBase.rotation.set(0, walk ? sin(u) * 0.26 : idle ? sin(u) * 0.08 : 0, 0);
    tailTip.rotation.set(0, (idle || walk ? cos(u * 2) * 0.35 : 0) + strike * 0.3, 0);

    torso.rotation.set(strike * 0.28 - load * 0.18 - flinch * 0.24 + fall * 1.1, idle ? sin(u) * 0.08 : -load * 0.25 + strike * 0.22, walk ? sin(u) * 0.08 : 0);
    head.rotation.set(idle ? sin(u) * 0.06 : 0, idle ? cos(u) * 0.1 : 0, 0);
    armR.rotation.set(load * 0.5 - strike * 0.55 + (idle ? sin(u) * 0.08 : 0), -strike * 0.15, -0.06);
    foreR.position.set(-0.05 * sc, -0.2 * sc, (0.12 + strike * 0.22 - load * 0.1) * sc);
    armL.rotation.set((idle ? cos(u) * 0.12 : 0) - strike * 0.3, 0, 0.15 + fall * 0.4);
    groundRoot(root);
  }

  const clips = bakeUndeadClips(root, pose, {
    Idle: 2.1,
    Walk: 1.0,
    Attack: Number(Math.max(0.84, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.56,
    Death: 1.06,
  });
  return { root, clips };
}
