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

export function buildNightmare(impactCueMs: number, cauchemar: boolean) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = cauchemar ? 1.82 : 1.36;
  const coat = cauchemar ? 0x18131a : 0x1d1a22;
  const muscle = cauchemar ? 0x3b1a22 : 0x2c2633;
  const flame = lit(cauchemar ? 0xff4514 : 0xff6e1a);
  const flameTip = lit(cauchemar ? 0xfff07a : 0xffc838);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.56 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Coal-black demonic equine barrel & chest
  rock(body, coat, [0, 0.12 * sc, 0], [0.22 * sc, 0.22 * sc, 0.52 * sc], [0, 0, 0], true);
  rock(body, muscle, [0, 0.16 * sc, 0.26 * sc], [0.2 * sc, 0.2 * sc, 0.22 * sc], [0, 0, 0], true);

  // Arched flaming equine neck, fierce demon-horse head & blazing mane!
  const neck = joint(body, "Neck", [0, 0.22 * sc, 0.42 * sc]);
  rod(neck, coat, [0, 0, 0], [0, 0.34 * sc, 0.18 * sc], 0.13 * sc, 0.095 * sc, 7);
  rock(neck, coat, [0, 0.38 * sc, 0.26 * sc], [0.11 * sc, 0.12 * sc, 0.16 * sc], [0.22, 0, 0], true);
  rod(neck, muscle, [0, 0.34 * sc, 0.36 * sc], [0, 0.28 * sc, 0.54 * sc], 0.08 * sc, 0.055 * sc, 6);
  // Roaring mane of flames down back of neck!
  for (let i = 0; i < 4; i++) {
    const f = i / 3;
    rod(neck, i % 2 === 0 ? flame : flameTip, [0, (0.08 + f * 0.34) * sc, (0.02 + f * 0.16) * sc], [0, (0.2 + f * 0.38) * sc, (-0.14 + f * 0.12) * sc], 0.045 * sc, 0.01 * sc, 5);
  }
  for (const s of SIDES) {
    rock(neck, flameTip, [s * 0.08 * sc, 0.41 * sc, 0.34 * sc], [0.028 * sc, 0.022 * sc, 0.022 * sc], [0, 0, 0], true);
    rock(neck, flame, [s * 0.04 * sc, 0.29 * sc, 0.54 * sc], [0.02 * sc, 0.02 * sc, 0.022 * sc], [0, 0, 0], true);
    if (cauchemar) {
      rod(neck, 0xc9b99e, [s * 0.08 * sc, 0.48 * sc, 0.24 * sc], [s * 0.2 * sc, 0.66 * sc, 0.14 * sc], 0.036 * sc, 0.008 * sc, 5);
    }
  }

  // Roaring fiery tail plume!
  const tail = joint(body, "Tail", [0, 0.16 * sc, -0.48 * sc]);
  rod(tail, flame, [0, 0, 0], [0, -0.1 * sc, -0.46 * sc], 0.095 * sc, 0.035 * sc, 6);
  rod(tail, flameTip, [0, -0.05 * sc, -0.26 * sc], [0, 0.02 * sc, -0.58 * sc], 0.055 * sc, 0.012 * sc, 5);

  // 4 powerful legs with blazing flaming hooves!
  const legs = [
    { name: "FR", x: -0.16 * sc, z: 0.32 * sc, s: -1, front: true, ph: 0 },
    { name: "FL", x: 0.16 * sc, z: 0.32 * sc, s: 1, front: true, ph: PI },
    { name: "BR", x: -0.16 * sc, z: -0.34 * sc, s: -1, front: false, ph: PI },
    { name: "BL", x: 0.16 * sc, z: -0.34 * sc, s: 1, front: false, ph: 0 },
  ].map((d) => {
    const leg = joint(body, `Leg_${d.name}`, [d.x, 0, d.z]);
    rod(leg, coat, [0, 0, 0], [0, -0.28 * sc, 0.02 * sc], 0.072 * sc, 0.048 * sc, 6);
    rod(leg, muscle, [0, -0.28 * sc, 0.02 * sc], [0, -0.54 * sc, 0], 0.046 * sc, 0.038 * sc, 6);
    rock(leg, flame, [0, -0.54 * sc, 0.04 * sc], [0.068 * sc, 0.055 * sc, 0.088 * sc], [0, 0, 0], true);
    rock(leg, flameTip, [0, -0.48 * sc, -0.02 * sc], [0.055 * sc, 0.07 * sc, 0.055 * sc], [0, 0, 0], true);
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    const bob = idle ? sin(u) * 0.025 * sc : walk ? Math.abs(sin(u)) * 0.04 * sc : 0;
    body.position.set(0, bodyY * (1 - 0.65 * fall) + bob, strike * 0.28 * sc - load * 0.1 * sc - flinch * 0.1 * sc);
    body.rotation.set(-load * 0.28 + strike * 0.16 - flinch * 0.2 + fall * 0.14, 0, fall * 0.18);
    body.scale.set(1 + 0.12 * fall, 1 - 0.6 * fall, 1 + 0.12 * fall);

    neck.rotation.set(strike * 0.24 - load * 0.16 + (idle ? sin(u) * 0.08 : 0) + fall * 0.65, idle ? cos(u) * 0.08 : 0, 0);
    tail.rotation.set(idle ? sin(u) * 0.16 : 0, idle || walk ? cos(u) * 0.26 : 0, 0);

    for (const l of legs) {
      const kick = l.front ? -strike * 0.92 + load * 0.45 : 0;
      l.leg.rotation.set((walk ? sin(u + l.ph) * 0.45 : 0) + kick, 0, l.s * fall * 0.72);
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
