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

export interface MephitPalette {
  skin: number;
  skinDark: number;
  wing: number;
  wingEdge: number;
  accent: number;
  eye: number;
  hornStyle: "swept" | "flame" | "crystal" | "rock" | "drip";
  bulky?: boolean;
  roughness?: number;
  metalness?: number;
  opacity?: number;
}

export function buildMephit(impactCueMs: number, pal: MephitPalette) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = pal.bulky ? 0.88 : 0.84;
  const wMul = pal.bulky ? 1.24 : 1.0;
  const eyeMat = lit(pal.eye);
  const accentMat = pal.hornStyle === "flame" || pal.hornStyle === "crystal" ? lit(pal.accent) : pal.accent;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.34 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Wiry impish torso + hunch shoulders
  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, pal.skin, [0, 0, 0], [0, 0.3 * sc, 0.03 * sc], 0.11 * sc * wMul, 0.14 * sc * wMul, 7);
  rock(torso, pal.skinDark, [0, 0.25 * sc, 0.01 * sc], [0.16 * sc * wMul, 0.1 * sc, 0.12 * sc * wMul], [0, 0, 0], true);
  if (pal.hornStyle === "rock") {
    for (const s of SIDES) {
      rock(torso, pal.accent, [s * 0.17 * sc, 0.3 * sc, 0], [0.09 * sc, 0.08 * sc, 0.09 * sc], [0.2, 0.4 * s, 0.2], true);
    }
  } else if (pal.hornStyle === "flame" || pal.hornStyle === "drip") {
    rock(torso, accentMat, [0, 0.18 * sc, 0.11 * sc], [0.075 * sc, 0.09 * sc, 0.045 * sc], [0, 0, 0], true);
  }

  // Impish pointed-ear head + elemental horns/crest + sharp fangs
  const head = joint(torso, "Head", [0, 0.34 * sc, 0.05 * sc]);
  rock(head, pal.skin, [0, 0.09 * sc, 0.02 * sc], [0.105 * sc * wMul, 0.11 * sc, 0.115 * sc], [0, 0, 0], true);
  rock(head, pal.skinDark, [0, 0.06 * sc, 0.12 * sc], [0.05 * sc, 0.038 * sc, 0.055 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    // Pointed goblin/imp ears
    rod(head, pal.skin, [s * 0.09 * sc, 0.1 * sc, 0], [s * 0.21 * sc, 0.15 * sc, -0.05 * sc], 0.03 * sc, 0.008 * sc, 4);
    // Glowing elemental eyes
    rock(head, eyeMat, [s * 0.045 * sc, 0.11 * sc, 0.115 * sc], [0.024 * sc, 0.018 * sc, 0.014 * sc], [0, 0, 0], true);
    // Elemental horns/crest
    if (pal.hornStyle === "flame") {
      rod(head, accentMat, [s * 0.055 * sc, 0.18 * sc, 0.01 * sc], [s * 0.09 * sc, 0.34 * sc, -0.05 * sc], 0.032 * sc, 0.006 * sc, 5);
    } else if (pal.hornStyle === "crystal") {
      rod(head, accentMat, [s * 0.06 * sc, 0.18 * sc, 0], [s * 0.13 * sc, 0.33 * sc, -0.04 * sc], 0.028 * sc, 0.005 * sc, 4);
    } else if (pal.hornStyle === "rock") {
      rock(head, pal.accent, [s * 0.07 * sc, 0.2 * sc, -0.01 * sc], [0.055 * sc, 0.06 * sc, 0.055 * sc], [0.3, s * 0.5, 0], true);
    } else {
      rod(head, pal.accent, [s * 0.055 * sc, 0.17 * sc, 0.01 * sc], [s * 0.14 * sc, 0.28 * sc, -0.09 * sc], 0.026 * sc, 0.007 * sc, 5);
    }
  }
  if (pal.hornStyle === "flame" || pal.hornStyle === "crystal") {
    rod(head, accentMat, [0, 0.19 * sc, 0], [0, 0.36 * sc, -0.06 * sc], 0.032 * sc, 0.005 * sc, 5);
  }

  // Wide flapping elemental bat/membrane wings
  const wings = SIDES.map((s) => {
    const w = joint(torso, s < 0 ? "WingR" : "WingL", [s * 0.11 * sc, 0.24 * sc, -0.08 * sc]);
    rod(w, pal.wingEdge, [0, 0, 0], [s * 0.34 * sc, 0.22 * sc, -0.06 * sc], 0.024 * sc, 0.016 * sc, 5);
    rod(w, pal.wingEdge, [s * 0.34 * sc, 0.22 * sc, -0.06 * sc], [s * 0.58 * sc, 0.06 * sc, -0.04 * sc], 0.016 * sc, 0.008 * sc, 5);
    rock(w, pal.wing, [s * 0.24 * sc, 0.08 * sc, -0.07 * sc], [0.2 * sc, 0.15 * sc, 0.024 * sc], [0, 0, s * 0.18], true);
    rock(w, pal.wing, [s * 0.44 * sc, 0.02 * sc, -0.06 * sc], [0.16 * sc, 0.12 * sc, 0.02 * sc], [0, 0, s * -0.22], true);
    return { s, w };
  });

  // Curled elemental imp tail
  const tail = joint(body, "Tail", [0, 0.04 * sc, -0.1 * sc]);
  rod(tail, pal.skinDark, [0, 0, 0], [0, -0.04 * sc, -0.24 * sc], 0.032 * sc, 0.018 * sc, 5);
  rod(tail, pal.accent, [0, -0.04 * sc, -0.24 * sc], [0, 0.08 * sc, -0.36 * sc], 0.018 * sc, 0.008 * sc, 5);

  // Digitigrade perched imp legs
  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.09 * sc, 0, 0]);
    rod(leg, pal.skinDark, [0, 0, 0], [s * 0.02 * sc, -0.18 * sc, 0.06 * sc], 0.048 * sc * wMul, 0.036 * sc, 5);
    rod(leg, pal.skin, [s * 0.02 * sc, -0.18 * sc, 0.06 * sc], [s * 0.02 * sc, -0.34 * sc, 0.02 * sc], 0.035 * sc, 0.028 * sc, 5);
    rock(leg, pal.wingEdge, [s * 0.02 * sc, -0.34 * sc, 0.08 * sc], [0.045 * sc, 0.025 * sc, 0.075 * sc], [0, 0, 0], true);
    return { s, leg };
  });

  // Clawed arms ready to slash!
  const arms = SIDES.map((s) => {
    const arm = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.16 * sc * wMul, 0.25 * sc, 0.02 * sc]);
    rod(arm, pal.skin, [0, 0, 0], [s * 0.06 * sc, -0.16 * sc, 0.08 * sc], 0.042 * sc * wMul, 0.032 * sc, 5);
    const fore = joint(arm, s < 0 ? "ForeR" : "ForeL", [s * 0.06 * sc, -0.16 * sc, 0.08 * sc]);
    rod(fore, pal.skinDark, [0, 0, 0], [0, -0.04 * sc, 0.16 * sc], 0.034 * sc * wMul, 0.028 * sc, 5);
    // 3 sharp elemental claws
    for (const ci of [-1, 0, 1]) {
      rod(fore, accentMat, [ci * 0.018 * sc, -0.04 * sc, 0.16 * sc], [ci * 0.022 * sc, -0.05 * sc, 0.25 * sc], 0.011 * sc, 0.003 * sc, 4);
    }
    return { s, arm, fore };
  });

  finish();
  optimizeBipedGeometry(root);
  if (pal.roughness !== undefined || pal.metalness !== undefined || pal.opacity !== undefined) {
    root.traverse((obj) => {
      if (obj instanceof T.Mesh && obj.material instanceof T.MeshStandardMaterial) {
        if (pal.roughness !== undefined) obj.material.roughness = pal.roughness;
        if (pal.metalness !== undefined) obj.material.metalness = pal.metalness;
        if (pal.opacity !== undefined) {
          obj.material.transparent = true;
          obj.material.opacity = pal.opacity;
        }
      }
    });
  }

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
    const fall = death ? smooth(t / 0.86) : 0;

    const hover = idle ? sin(u) * 0.03 * sc : walk ? sin(u * 2) * 0.04 * sc : 0;
    body.position.set(0, bodyY * (1 - 0.66 * fall) + hover, strike * 0.24 * sc - load * 0.08 * sc - flinch * 0.08 * sc);
    body.rotation.set(0.08 + (walk ? 0.22 : 0) + strike * 0.34 - load * 0.2 - flinch * 0.28 + fall * 1.34, 0, fall * 0.14);
    body.scale.set(1, 1 - 0.42 * fall, 1);

    torso.rotation.set(strike * 0.22 - load * 0.16, idle ? sin(u) * 0.08 : 0, 0);
    head.rotation.set(idle ? sin(u) * 0.08 : strike * 0.15, idle ? cos(u) * 0.1 : 0, 0);
    tail.rotation.set((idle ? sin(u) * 0.2 : 0) - strike * 0.25 + fall * 0.4, idle ? cos(u) * 0.22 : 0, 0);

    const flap = idle ? sin(u * 2) * 0.42 : walk ? sin(u * 2) * 0.58 : strike ? -0.45 : load ? 0.55 : 0;
    for (const wg of wings) {
      wg.w.rotation.set(fall * 0.55, wg.s * (-0.28 + flap - fall * 0.45), wg.s * (0.1 + flap * 0.28 - fall * 0.65));
    }
    for (const l of legs) {
      l.leg.rotation.set((walk ? 0.25 + sin(u + (l.s < 0 ? 0 : PI)) * 0.24 : 0.12) - strike * 0.2, 0, 0);
    }
    for (const a of arms) {
      const asym = a.s < 0 ? 1 : 0.82;
      a.arm.rotation.set(
        load * 0.65 * asym - strike * 1.05 * asym + (idle ? sin(u + a.s) * 0.12 : 0) + fall * 0.4,
        a.s * (0.16 - strike * 0.32),
        a.s * (0.12 + fall * 0.5),
      );
      a.fore.rotation.set(-0.2 + load * 0.25 - strike * 0.22, 0, 0);
    }
    groundRoot(root);
  }

  const clips = bakeUndeadClips(root, pose, {
    Idle: 2.0,
    Walk: 0.95,
    Attack: Number(Math.max(0.8, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.54,
    Death: 1.05,
  });
  return { root, clips };
}
