import * as T from "three";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";

const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

export type EpicDragonFamily = "force" | "prismatic";

export interface EpicDragonConfig {
  family: EpicDragonFamily;
  /** Age maturity tier: 0 = wyrmling, 1 = very-young, ..., 11 = great-wyrm */
  tier: number;
  impactCueMs: number;
}

function groundRootBox(root: T.Group, lift = 0) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root);
  if (Number.isFinite(box.min.y)) {
    const dy = lift - box.min.y;
    for (const c of root.children) c.position.y += dy;
  }
}

/**
 * Shared epic dragon rig with completely distinct silhouettes & materials per family:
 * - Force Dragon: legible translucent crystalline force-field wings, translucent dorsal crests & kinetic aura rings.
 * - Prismatic Dragon: swept faceted prism neck-frill collar & iridescent multi-hue scales/wing panels without overblown bloom.
 * Age tier (0..11) organically grows horn sweep, crest density, wingspan, tail ornaments, and maturity accents.
 */
export function buildEpicDragon(cfg: EpicDragonConfig): { root: T.Group; clips: T.AnimationClip[] } {
  const { rock, rod, lit, finish } = sculpt();
  const isForce = cfg.family === "force";
  const m = cfg.tier / 11; // 0.0 -> 1.0 maturity factor

  // Palette per family — subtle progression across age tiers so every ID has distinct visual identity
  const bodyCol = isForce
    ? new T.Color(0x3a6f9c).lerp(new T.Color(0x6bb8e8), m * 0.55).getHex()
    : new T.Color(0x3f4c8f).lerp(new T.Color(0x52387d), m * 0.6).getHex();
  const bellyCol = isForce
    ? new T.Color(0x9ed8f5).lerp(new T.Color(0xdbf6ff), m * 0.45).getHex()
    : new T.Color(0xb8a27e).lerp(new T.Color(0xd8c48a), m * 0.5).getHex();
  const hornCol = isForce
    ? 0xd6f4ff
    : new T.Color(0xe6d6f0).lerp(new T.Color(0xf7e4a8), m * 0.6).getHex();
  const eyeCol = lit(isForce ? 0xa8fcff : 0xffe878);

  // Iridescent spectrum palette for Prismatic Dragon (rich saturation, balanced brightness — zero blinding bloom!)
  const prismHues = [0x3b72c9, 0x2a9e7e, 0xd4a438, 0xc94868, 0x7b42b8] as const;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.58, 0]);

  // Core sculpted draconic chest, spine & belly
  const torsoLen = 0.48 + m * 0.08;
  rock(body, bodyCol, [0, 0.08, 0.02], [0.24 + m * 0.04, 0.22 + m * 0.03, torsoLen], [0, 0, 0], true);
  rock(body, bellyCol, [0, -0.06, 0.05], [0.19 + m * 0.03, 0.13, torsoLen * 0.86], [0, 0, 0], true);

  // Translucent force-energy material for Force Dragons
  const forceWingMat = new T.MeshStandardMaterial({
    color: new T.Color(0x6ad6ff).lerp(new T.Color(0xc2f5ff), m * 0.4),
    emissive: 0x1b6d9c,
    emissiveIntensity: 0.38 + m * 0.14,
    transparent: true,
    opacity: 0.54 + m * 0.06,
    roughness: 0.14,
    metalness: 0.25,
    side: T.DoubleSide,
  });
  const forceCrestMat = new T.MeshStandardMaterial({
    color: 0xaef0ff,
    emissive: 0x2688b8,
    emissiveIntensity: 0.42,
    transparent: true,
    opacity: 0.68,
    roughness: 0.12,
    metalness: 0.3,
    side: T.DoubleSide,
  });

  // Dorsal spine ridges / crystal crests (count & height grow with age tier!)
  const spineCount = 3 + Math.floor(m * 4); // 3 to 7 crests
  for (let i = 0; i < spineCount; i++) {
    const f = spineCount === 1 ? 0.5 : i / (spineCount - 1);
    const z = torsoLen * 0.68 - f * torsoLen * 1.32;
    const h = 0.14 + m * 0.14 - Math.abs(f - 0.35) * 0.06;
    if (isForce) {
      const fin = new T.Mesh(new T.ConeGeometry(0.042 + m * 0.015, h, 4), forceCrestMat);
      fin.position.set(0, 0.28 + h * 0.35, z);
      fin.rotation.x = -0.35;
      body.add(fin);
    } else {
      const hue = prismHues[(i + cfg.tier) % prismHues.length];
      rod(body, hue, [0, 0.24, z], [0, 0.28 + h, z - 0.12], 0.044 + m * 0.012, 0.008, 4);
    }
  }

  // Kinetic force halo ring(s) for Adult+ Force Dragons (tier >= 5 = single ring; tier >= 9 = twin rings!)
  let forceHalo: T.Group | null = null;
  if (isForce && cfg.tier >= 5) {
    forceHalo = joint(body, "ForceHalo", [0, 0.14, 0.02]);
    const rMain = new T.Mesh(new T.TorusGeometry(0.46 + m * 0.12, 0.018 + m * 0.008, 6, 20), forceWingMat);
    rMain.rotation.set(PI * 0.44, 0.18, 0);
    forceHalo.add(rMain);
    if (cfg.tier >= 9) {
      const rOuter = new T.Mesh(new T.TorusGeometry(0.56 + m * 0.1, 0.015, 6, 20), forceCrestMat);
      rOuter.rotation.set(-PI * 0.38, -0.24, 0.16);
      forceHalo.add(rOuter);
    }
  }

  // Articulated draconic neck, head, horns & snapping jaw!
  const neck = joint(body, "Neck", [0, 0.16, torsoLen * 0.82]);
  const neckLen = 0.34 + m * 0.1;
  rod(neck, bodyCol, [0, 0, 0], [0, neckLen, 0.28 + m * 0.06], 0.135 + m * 0.02, 0.1 + m * 0.015, 7);
  // Head
  const headZ = 0.34 + m * 0.08;
  const headY = neckLen + 0.04;
  rock(neck, bodyCol, [0, headY, headZ], [0.14 + m * 0.02, 0.13 + m * 0.02, 0.19 + m * 0.03], [0, 0, 0], true);
  rod(neck, bodyCol, [0, headY - 0.02, headZ + 0.14], [0, headY - 0.04, headZ + 0.4 + m * 0.08], 0.095, 0.048, 6);

  // Family-specific head silhouette:
  if (isForce) {
    // Swept translucent crystalline force horns + chin spike
    for (const s of SIDES) {
      rod(neck, hornCol, [s * 0.09, headY + 0.08, headZ - 0.02], [s * (0.22 + m * 0.14), headY + 0.24 + m * 0.18, headZ - 0.26 - m * 0.14], 0.038 + m * 0.012, 0.006, 5);
      if (cfg.tier >= 4) {
        rod(neck, hornCol, [s * 0.11, headY + 0.01, headZ - 0.04], [s * (0.22 + m * 0.08), headY + 0.06, headZ - 0.22], 0.026, 0.005, 4);
      }
      rock(neck, eyeCol, [s * 0.082, headY + 0.04, headZ + 0.14], [0.032, 0.024, 0.022], [0, 0, 0], false);
    }
  } else {
    // Prismatic Dragon iconic faceted SPECTRUM NECK-FRILL COLLAR + multi-hue crystal crown!
    const fanRays = 5 + Math.floor(m * 4); // 5 to 9 prism frill blades
    for (let fi = 0; fi < fanRays; fi++) {
      const f = fanRays === 1 ? 0 : (fi / (fanRays - 1)) * 2 - 1; // -1..1
      const ang = f * 1.15;
      const len = 0.24 + m * 0.18 - Math.abs(f) * 0.04;
      const hue = prismHues[fi % prismHues.length];
      rod(
        neck,
        hue,
        [sin(ang) * 0.1, headY + 0.04 + cos(ang) * 0.08, headZ - 0.06],
        [sin(ang) * (0.14 + len), headY + 0.08 + cos(ang) * (0.1 + len * 0.85), headZ - 0.2 - m * 0.08],
        0.032 + m * 0.01,
        0.008,
        4,
      );
    }
    for (const s of SIDES) {
      rod(neck, hornCol, [s * 0.08, headY + 0.09, headZ], [s * (0.18 + m * 0.1), headY + 0.28 + m * 0.14, headZ - 0.18], 0.034 + m * 0.01, 0.006, 5);
      rock(neck, eyeCol, [s * 0.084, headY + 0.04, headZ + 0.14], [0.032, 0.024, 0.022], [0, 0, 0], false);
    }
  }

  const jaw = joint(neck, "Jaw", [0, headY - 0.08, headZ + 0.08]);
  rod(jaw, bellyCol, [0, 0, 0], [0, -0.02, 0.28 + m * 0.06], 0.075, 0.042, 6);

  // Articulated 2-segment sweeping dragon tail (ending in crystalline force-blade or iridescent prism-fan!)
  const tail0 = joint(body, "Tail0", [0, 0.02, -torsoLen * 0.84]);
  rod(tail0, bodyCol, [0, 0, 0], [0, -0.06, -0.48 - m * 0.1], 0.15, 0.088, 7);
  const tail1 = joint(tail0, "Tail1", [0, -0.06, -0.48 - m * 0.1]);
  rod(tail1, bodyCol, [0, 0, 0], [0, -0.04, -0.48 - m * 0.12], 0.086, 0.028, 6);
  if (isForce) {
    const tBlade = new T.Mesh(new T.OctahedronGeometry(0.11 + m * 0.06, 0), forceCrestMat);
    tBlade.scale.set(0.35, 1.0, 2.2);
    tBlade.position.set(0, -0.02, -0.52 - m * 0.12);
    tail1.add(tBlade);
  } else {
    for (let ti = -1; ti <= 1; ti++) {
      const hue = prismHues[(ti + 2 + cfg.tier) % prismHues.length];
      rod(tail1, hue, [0, -0.03, -0.42 - m * 0.1], [ti * (0.14 + m * 0.08), 0.04, -0.64 - m * 0.16], 0.034, 0.006, 4);
    }
  }

  // Sweeping dragon wings (span grows significantly with age tier!)
  const spanIn = 0.56 + m * 0.22;
  const spanOut = 0.5 + m * 0.22;
  const wings = SIDES.map((s) => {
    const inner = joint(body, s < 0 ? "WingInR" : "WingInL", [s * 0.22, 0.2, 0.14]);
    rod(inner, isForce ? hornCol : bodyCol, [0, 0, 0], [s * spanIn, 0.28 + m * 0.08, -0.06], 0.042 + m * 0.01, 0.024, 5);

    if (isForce) {
      // Translucent faceted energy-force wing sail!
      const sailIn = new T.Mesh(new T.BoxGeometry(spanIn * 0.96, 0.024, 0.44 + m * 0.12), forceWingMat);
      sailIn.position.set(s * spanIn * 0.5, 0.12, -0.2);
      sailIn.rotation.z = s * 0.42;
      inner.add(sailIn);
    } else {
      // Layered iridescent multi-hue wing panels (sapphire -> emerald -> gold -> coral!)
      for (let pi = 0; pi < 3; pi++) {
        const hue = prismHues[(pi + cfg.tier) % prismHues.length];
        rock(
          inner,
          hue,
          [s * (spanIn * (0.3 + pi * 0.26)), 0.08 + pi * 0.06, -0.18 - pi * 0.04],
          [spanIn * 0.28, 0.028, 0.22 + m * 0.05 - pi * 0.02],
          [0, -s * 0.1, s * 0.36],
          false,
        );
      }
    }

    const outer = joint(inner, s < 0 ? "WingOutR" : "WingOutL", [s * spanIn, 0.28 + m * 0.08, -0.06]);
    rod(outer, isForce ? hornCol : prismHues[2], [0, 0, 0], [s * spanOut, -0.08, -0.18], 0.024, 0.008, 5);
    if (isForce) {
      const sailOut = new T.Mesh(new T.BoxGeometry(spanOut * 0.94, 0.02, 0.34 + m * 0.1), forceWingMat);
      sailOut.position.set(s * spanOut * 0.48, -0.05, -0.18);
      sailOut.rotation.z = -s * 0.14;
      outer.add(sailOut);
    } else {
      const hueA = prismHues[(3 + cfg.tier) % prismHues.length];
      const hueB = prismHues[(4 + cfg.tier) % prismHues.length];
      rock(outer, hueA, [s * spanOut * 0.35, -0.03, -0.16], [spanOut * 0.36, 0.024, 0.18 + m * 0.04], [0, 0, -s * 0.12], false);
      rock(outer, hueB, [s * spanOut * 0.72, -0.06, -0.22], [spanOut * 0.32, 0.02, 0.14 + m * 0.04], [0, 0, -s * 0.14], false);
    }
    return { s, inner, outer };
  });

  // 4 powerful clawed dragon legs
  const legs = [
    { name: "FR", x: -0.24, z: 0.28, front: true, s: -1 as const },
    { name: "FL", x: 0.24, z: 0.28, front: true, s: 1 as const },
    { name: "BR", x: -0.24, z: -0.28, front: false, s: -1 as const },
    { name: "BL", x: 0.24, z: -0.28, front: false, s: 1 as const },
  ].map((d) => {
    const leg = joint(body, `Leg${d.name}`, [d.x, -0.04, d.z]);
    rod(leg, bodyCol, [0, 0, 0], [d.s * 0.05, -0.26, 0.04], 0.088, 0.064, 6);
    rod(leg, bodyCol, [d.s * 0.05, -0.26, 0.04], [d.s * 0.04, -0.5, 0.08], 0.064, 0.048, 6);
    rock(leg, bellyCol, [d.s * 0.04, -0.51, 0.13], [0.082, 0.042, 0.11], [0, 0, 0], true);
    for (const ci of [-1, 0, 1]) {
      rod(leg, hornCol, [d.s * 0.04 + ci * 0.035, -0.52, 0.18], [d.s * 0.04 + ci * 0.04, -0.53, 0.28], 0.015, 0.003, 4);
    }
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

    const flap = idle ? sin(u) * 0.24 : walk ? sin(u * 2) * 0.52 : attack ? (strike - load) * 0.5 : 0;
    body.position.set(0, 0.58 * (1 - 0.58 * fall), strike * 0.42 - load * 0.14 - flinch * 0.1);
    body.rotation.set(strike * 0.16 - load * 0.18 - flinch * 0.2, idle ? sin(u) * 0.05 : 0, 0);
    body.scale.set(1 + 0.1 * fall, 1 - 0.78 * fall, 1 + 0.1 * fall);

    neck.rotation.set(-load * 0.36 + strike * 0.38 + (idle || walk ? sin(u) * 0.08 : 0) + fall * 0.95, idle || walk ? cos(u) * 0.08 : 0, 0);
    jaw.rotation.set(0.06 + strike * 0.62 + (idle ? (1 + sin(u)) * 0.06 : 0), 0, 0);
    tail0.rotation.set(0, (walk ? 0.36 : 0.16) * sin(u) * (1 - fall), 0);
    tail1.rotation.set(0, (walk ? 0.44 : 0.22) * cos(u) * (1 - fall), 0);
    if (forceHalo) forceHalo.rotation.set(fall * 0.95, u + strike * 1.4, sin(u) * 0.15);

    for (const w of wings) {
      w.inner.rotation.set(0, -fall * w.s * 0.55, w.s * (flap * (1 - fall)));
      w.outer.rotation.set(0, -fall * w.s * 0.48, w.s * ((flap * 0.45 - 0.12) * (1 - fall)));
    }
    for (const l of legs) {
      const ph = u + (l.front ? 0 : PI) + (l.s > 0 ? PI : 0);
      l.leg.rotation.set(walk ? sin(ph) * 0.42 : attack && l.front ? -0.55 * strike : 0, 0, l.s * fall * 1.2);
    }

    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.18 + sin(u * 2) * 0.05 : attack ? strike * 0.08 : 0;
    groundRootBox(root, lift);
  }

  const clips = bakeUndeadClips(root, pose, {
    Idle: 2.25,
    Walk: 1.04,
    Attack: Number(Math.max(0.92, (cfg.impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.58,
    Death: 1.18,
  });

  return { root, clips };
}
