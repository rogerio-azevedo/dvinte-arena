import * as T from "three";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

const SIDES = [-1, 1] as const;
const { sin, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);

export interface NagaConfig {
  scale: number;
  scaleCol: number;
  bellyCol: number;
  hoodCol: number;
  faceCol: number;
  hairCol: number;
  eyeCol: number;
  stinger?: boolean;
  crestFin?: boolean;
}

export function buildNaga(cfg: NagaConfig, impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const eyeMat = lit(cfg.eyeCol);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.22 * sc, 0]);

  // Coiled serpentine base loop on the ground!
  rock(body, cfg.scaleCol, [0, 0, -0.14 * sc], [0.46 * sc, 0.16 * sc, 0.42 * sc], [0, 0, 0], true);
  rock(body, cfg.bellyCol, [0, -0.02 * sc, 0.16 * sc], [0.36 * sc, 0.12 * sc, 0.22 * sc], [0, 0, 0], true);

  // Rising curved serpent neck + wide cobra hood + noble/eerie human head!
  const neck = joint(body, "Neck", [0, 0.1 * sc, 0.16 * sc]);
  rod(neck, cfg.scaleCol, [0, 0, 0], [0, 0.46 * sc, 0.1 * sc], 0.18 * sc, 0.13 * sc, 7);
  rod(neck, cfg.bellyCol, [0, 0.02 * sc, 0.08 * sc], [0, 0.44 * sc, 0.18 * sc], 0.12 * sc, 0.085 * sc, 6);

  const upper = joint(neck, "Upper", [0, 0.46 * sc, 0.1 * sc]);
  rod(upper, cfg.scaleCol, [0, 0, 0], [0, 0.34 * sc, 0.16 * sc], 0.13 * sc, 0.1 * sc, 7);
  // Dramatic flared cobra hood / golden ruff behind head!
  rock(upper, cfg.hoodCol, [0, 0.28 * sc, 0.06 * sc], [0.32 * sc, 0.24 * sc, 0.055 * sc], [0.16, 0, 0], true);
  if (cfg.crestFin) {
    rock(upper, cfg.hoodCol, [0, 0.44 * sc, 0.08 * sc], [0.04 * sc, 0.18 * sc, 0.22 * sc], [-0.2, 0, 0], true);
  }

  const head = joint(upper, "Head", [0, 0.34 * sc, 0.18 * sc]);
  rock(head, cfg.faceCol, [0, 0.06 * sc, 0.06 * sc], [0.125 * sc, 0.135 * sc, 0.135 * sc], [0, 0, 0], true);
  rock(head, cfg.hairCol, [0, 0.14 * sc, -0.02 * sc], [0.15 * sc, 0.12 * sc, 0.14 * sc], [-0.12, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eyeMat, [s * 0.05 * sc, 0.08 * sc, 0.185 * sc], [0.026 * sc, 0.02 * sc, 0.016 * sc], [0, 0, 0], true);
    rod(head, 0xf2eee4, [s * 0.036 * sc, 0, 0.18 * sc], [s * 0.036 * sc, -0.045 * sc, 0.19 * sc], 0.01 * sc, 0.003 * sc, 4);
  }

  // Articulated rear serpent tail (with optional venomous stinger for Dark Naga!)
  const tail = joint(body, "Tail", [0, 0.04 * sc, -0.44 * sc]);
  rod(tail, cfg.scaleCol, [0, 0, 0], [0, 0.12 * sc, -0.42 * sc], 0.11 * sc, 0.045 * sc, 6);
  const tailTip = joint(tail, "TailTip", [0, 0.12 * sc, -0.42 * sc]);
  rod(tailTip, cfg.stinger ? cfg.hoodCol : cfg.scaleCol, [0, 0, 0], [0, (cfg.stinger ? 0.28 : 0.06) * sc, -0.34 * sc], 0.045 * sc, 0.01 * sc, 5);
  if (cfg.stinger) {
    rod(tailTip, eyeMat, [0, 0.28 * sc, -0.34 * sc], [0, 0.36 * sc, -0.18 * sc], 0.028 * sc, 0.005 * sc, 4);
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

    body.position.set(0, 0.22 * sc - fall * 0.08 * sc, (0.34 * strike - 0.12 * load - 0.1 * flinch) * sc);
    body.rotation.set(0, (walk ? 0.24 * sin(u) : idle ? 0.08 * sin(u) : 0) + flinch * 0.15, flinch * 0.16 + 0.14 * fall);
    body.scale.set(1 + fall * 0.12, 1 - fall * 0.46, 1);

    neck.rotation.set(-0.3 * load + 0.52 * strike - 0.22 * flinch + 1.15 * fall, (walk ? -0.18 : 0.12) * sin(u) * (1 - fall), 0);
    upper.rotation.set(-0.24 * load + 0.4 * strike + 0.25 * fall, 0.1 * sin(u) * (1 - fall), 0);
    head.rotation.set(0.1 * load - 0.15 * strike, 0.12 * sin(u) * (1 - fall), 0);
    tail.rotation.set(0.15 * strike - 0.2 * fall, (walk ? 0.36 : 0.18) * sin(u) * (1 - fall), 0);
    tailTip.rotation.set(cfg.stinger ? 0.32 * strike : 0, 0.24 * sin(u - 1) * (1 - fall), 0);

    root.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(root, true);
    if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
  }

  return { root, clips: bakeUndeadClips(root, pose, { Idle: 2.6, Walk: 1.12, Attack: impactCueMs * 0.002, Hit: 0.52, Death: 1.4 }) };
}
