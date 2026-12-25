import * as T from "three";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

const SIDES = [-1, 1] as const;
const { sin, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function groundRoot(root: T.Group) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) for (const c of root.children) c.position.y -= box.min.y;
}

export interface TojanidaConfig {
  scale: number;
  shellCol: number;
  ridgeCol: number;
  skinCol: number;
  coralCol: number;
}

export function buildTojanida(impactCueMs: number, cfg: TojanidaConfig) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cfg.scale;
  const tooth = 0xe8e4d0;
  const eye = lit(0xffdf59);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.28 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Armored octagonal/heptagonal blue-jade water-elemental carapace with raised ridge crest
  rock(body, cfg.shellCol, [0, 0.2 * sc, 0], [0.46 * sc, 0.28 * sc, 0.48 * sc], [0, 0, 0], true);
  rock(body, cfg.ridgeCol, [0, 0.44 * sc, 0], [0.28 * sc, 0.14 * sc, 0.3 * sc], [0, 0, 0], true);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 2 * PI + 0.3;
    rock(body, cfg.coralCol, [sin(a) * 0.36 * sc, 0.3 * sc, Math.cos(a) * 0.36 * sc], [0.08 * sc, 0.07 * sc, 0.08 * sc], [0, a, 0], true);
  }

  // Snapping turtle-drake head emerging from front shell aperture
  const head = joint(body, "Head", [0, 0.2 * sc, 0.42 * sc]);
  rod(head, cfg.skinCol, [0, 0, 0], [0, 0.08 * sc, 0.2 * sc], 0.11 * sc, 0.095 * sc, 6);
  rock(head, cfg.skinCol, [0, 0.1 * sc, 0.28 * sc], [0.13 * sc, 0.1 * sc, 0.15 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.09 * sc, 0.14 * sc, 0.34 * sc], [0.03 * sc, 0.025 * sc, 0.022 * sc], [0, 0, 0], true);
    rod(head, tooth, [s * 0.055 * sc, 0.05 * sc, 0.38 * sc], [s * 0.05 * sc, 0.0, 0.39 * sc], 0.018 * sc, 0.005 * sc, 4);
  }
  const jaw = joint(head, "Jaw", [0, 0.03 * sc, 0.24 * sc]);
  rock(jaw, cfg.skinCol, [0, -0.03 * sc, 0.1 * sc], [0.11 * sc, 0.045 * sc, 0.12 * sc], [0, 0, 0], true);

  // Two large serrated crustacean pincer-claw arms jutting from front-side shell apertures!
  const claws = SIDES.map((s) => {
    const cl = joint(body, s < 0 ? "ClawR" : "ClawL", [s * 0.34 * sc, 0.16 * sc, 0.28 * sc]);
    rod(cl, cfg.skinCol, [0, 0, 0], [s * 0.14 * sc, 0.04 * sc, 0.22 * sc], 0.065 * sc, 0.055 * sc, 6);
    rock(cl, cfg.coralCol, [s * 0.12 * sc, 0.04 * sc, 0.34 * sc], [0.095 * sc, 0.065 * sc, 0.15 * sc], [0, s * -0.25, 0], true);
    rod(cl, tooth, [s * 0.07 * sc, 0.04 * sc, 0.4 * sc], [s * 0.03 * sc, 0.04 * sc, 0.54 * sc], 0.024 * sc, 0.006 * sc, 4);
    rod(cl, tooth, [s * 0.17 * sc, 0.04 * sc, 0.4 * sc], [s * 0.12 * sc, 0.04 * sc, 0.53 * sc], 0.024 * sc, 0.006 * sc, 4);
    return { s, cl };
  });

  // Four sturdy swimming paddle-flippers supporting the shell
  const paddles = [
    { name: "FR", x: -0.36 * sc, z: 0.24 * sc, s: -1, ph: 0 },
    { name: "FL", x: 0.36 * sc, z: 0.24 * sc, s: 1, ph: PI },
    { name: "BR", x: -0.36 * sc, z: -0.28 * sc, s: -1, ph: PI },
    { name: "BL", x: 0.36 * sc, z: -0.28 * sc, s: 1, ph: 0 },
  ].map((d) => {
    const p = joint(body, `Paddle_${d.name}`, [d.x, 0.02 * sc, d.z]);
    rod(p, cfg.skinCol, [0, 0, 0], [d.s * 0.16 * sc, -0.24 * sc, 0.04 * sc], 0.075 * sc, 0.055 * sc, 5);
    rock(p, cfg.ridgeCol, [d.s * 0.2 * sc, -0.26 * sc, 0.08 * sc], [0.12 * sc, 0.04 * sc, 0.16 * sc], [0, 0, 0], true);
    return { ...d, p };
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

    body.position.set(0, bodyY * (1 - 0.58 * fall) + (walk ? Math.abs(sin(u)) * 0.03 * sc : 0), strike * 0.24 * sc - load * 0.1 * sc - flinch * 0.08 * sc);
    body.rotation.set(strike * 0.14 - load * 0.12 - flinch * 0.18 + fall * 0.1, idle ? sin(u) * 0.06 : 0, fall * 0.12);
    body.scale.set(1 + 0.12 * fall, 1 - 0.58 * fall, 1 + 0.12 * fall);

    head.position.set(0, 0.2 * sc, (0.42 + strike * 0.16 - load * 0.08 - fall * 0.16) * sc);
    jaw.rotation.set(0.14 + (idle ? sin(u * 2) * 0.08 : 0) + load * 0.45 + strike * 0.55, 0, 0);

    for (const c of claws) {
      c.cl.rotation.set((idle ? sin(u + c.s) * 0.14 : 0) - load * 0.25 + strike * 0.22 + fall * 0.3, c.s * (0.18 - strike * 0.36), 0);
    }
    for (const pd of paddles) {
      pd.p.rotation.set(walk ? sin(u + pd.ph) * 0.36 : 0, 0, pd.s * fall * 0.65);
    }
    groundRoot(root);
  }

  const clips = bakeUndeadClips(root, pose, {
    Idle: 2.1,
    Walk: 1.0,
    Attack: Number(Math.max(0.82, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.56,
    Death: 1.06,
  });
  return { root, clips };
}
