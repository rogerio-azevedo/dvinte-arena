import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { buildTojanida } from "../lote27/tojanida";
import { buildXorn } from "./xorn";
import { buildSalamander } from "./salamander";
import { BESTIARIO_LOTE28_TOKENS } from "../../../lib/minis/bestiario-lote28";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote28/manifest.json");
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

function bakeClips(root: T.Group, pose: (name: string, t: number) => void, impactCueMs: number) {
  return bakeUndeadClips(root, pose, {
    Idle: 2.1,
    Walk: 1.0,
    Attack: Number(Math.max(0.84, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.56,
    Death: 1.08,
  });
}

// 8. ABYSSAL GREATER BASILISK — 8-legged obsidian-crimson demonic reptile with dorsal spikes & petrifying emerald eyes
function buildAbyssalBasilisk(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.45;
  const hide = 0x2a1f26;
  const plate = 0x5c1d28;
  const belly = 0x45353a;
  const horn = 0xbfb49b;
  const gaze = lit(0x4aff77);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.24 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Heavy low armored crocodilian-demonic torso + dorsal spine ridge
  rock(body, hide, [0, 0.14 * sc, 0], [0.28 * sc, 0.2 * sc, 0.54 * sc], [0, 0, 0], true);
  rock(body, belly, [0, 0.04 * sc, 0], [0.24 * sc, 0.1 * sc, 0.46 * sc], [0, 0, 0], true);
  for (const dz of [-0.36, -0.14, 0.08, 0.3]) {
    rod(body, plate, [0, 0.28 * sc, dz * sc], [0, 0.46 * sc, (dz - 0.08) * sc], 0.06 * sc, 0.012 * sc, 5);
  }

  // Horned abyssal head + hinged fanged jaw + toxic glowing petrifying eyes
  const head = joint(body, "Head", [0, 0.18 * sc, 0.5 * sc]);
  rock(head, hide, [0, 0.06 * sc, 0.18 * sc], [0.2 * sc, 0.14 * sc, 0.24 * sc], [0, 0, 0], true);
  for (const s of SIDES) {
    rod(head, horn, [s * 0.14 * sc, 0.16 * sc, 0.1 * sc], [s * 0.26 * sc, 0.32 * sc, -0.06 * sc], 0.04 * sc, 0.01 * sc, 5);
    rock(head, gaze, [s * 0.12 * sc, 0.12 * sc, 0.3 * sc], [0.045 * sc, 0.036 * sc, 0.03 * sc], [0, 0, 0], true);
    rod(head, horn, [s * 0.09 * sc, 0.0, 0.36 * sc], [s * 0.08 * sc, -0.06 * sc, 0.37 * sc], 0.02 * sc, 0.005 * sc, 4);
  }
  const jaw = joint(head, "Jaw", [0, 0.0, 0.18 * sc]);
  rock(jaw, plate, [0, -0.04 * sc, 0.14 * sc], [0.16 * sc, 0.055 * sc, 0.18 * sc], [0, 0, 0], true);

  // Heavy spiked tail
  const tail = joint(body, "Tail", [0, 0.12 * sc, -0.5 * sc]);
  rod(tail, hide, [0, 0, 0], [0, -0.02 * sc, -0.56 * sc], 0.13 * sc, 0.04 * sc, 6);
  rod(tail, plate, [0, 0.08 * sc, -0.3 * sc], [0, 0.22 * sc, -0.38 * sc], 0.04 * sc, 0.01 * sc, 4);

  // Iconic EIGHT reptilian legs (4 per side!)
  const legs: Array<{ s: number; idx: number; leg: T.Group }> = [];
  const zCoords = [0.34, 0.12, -0.1, -0.32];
  for (let idx = 0; idx < zCoords.length; idx++) {
    const z = zCoords[idx]!;
    for (const s of SIDES) {
      const leg = joint(body, `Leg_${s < 0 ? "R" : "L"}_${idx}`, [s * 0.24 * sc, 0.06 * sc, z * sc]);
      rod(leg, hide, [0, 0, 0], [s * 0.18 * sc, -0.1 * sc, 0.02 * sc], 0.065 * sc, 0.05 * sc, 5);
      rod(leg, plate, [s * 0.18 * sc, -0.1 * sc, 0.02 * sc], [s * 0.22 * sc, -0.28 * sc, 0.06 * sc], 0.05 * sc, 0.042 * sc, 5);
      legs.push({ s, idx, leg });
    }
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
    const load = attack ? bell(t, 0, 0.24, 0.45) : 0;
    const strike = attack ? bell(t, 0.24, 0.5, 0.85) : 0;
    const flinch = hit ? bell(t, 0, 0.3, 1) : 0;
    const fall = death ? smooth(t / 0.85) : 0;

    body.position.set(0, bodyY * (1 - 0.55 * fall), strike * 0.28 * sc - load * 0.1 * sc - flinch * 0.08 * sc);
    body.scale.set(1 + 0.12 * fall, 1 - 0.56 * fall, 1 + 0.12 * fall);
    head.rotation.set(strike * 0.18 - load * 0.2 - flinch * 0.22, idle ? sin(u) * 0.1 : 0, 0);
    jaw.rotation.set(0.14 + (idle ? sin(u * 2) * 0.08 : 0) + load * 0.5 + strike * 0.65, 0, 0);
    tail.rotation.set(0, idle || walk ? sin(u) * 0.24 : 0, 0);
    for (const l of legs) {
      const ph = l.idx * 1.4 + (l.s < 0 ? 0 : PI);
      l.leg.rotation.set(walk ? sin(u + ph) * 0.32 : 0, 0, l.s * fall * 0.6);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 9. ACHAIERAI — Iconic infernal 4-legged giant flightless bird-fiend with iron beak & 4 stilt-raptor legs
function buildAchaierai(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const sc = 1.48;
  const plume = 0x3b3352;
  const plumeDark = 0x262038;
  const iron = 0x454c57;
  const claw = 0xbcb8ad;
  const eye = lit(0xff3838);

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.64 * sc;
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Huge round feathered avian fiend body + dark tail plumage
  rock(body, plume, [0, 0.16 * sc, 0], [0.34 * sc, 0.3 * sc, 0.38 * sc], [0, 0, 0], true);
  rock(body, plumeDark, [0, 0.22 * sc, -0.34 * sc], [0.22 * sc, 0.14 * sc, 0.18 * sc], [-0.35, 0, 0], true);

  // Predatory horned iron-beaked fiend bird head on thick neck
  const head = joint(body, "Head", [0, 0.28 * sc, 0.3 * sc]);
  rod(head, plumeDark, [0, 0, 0], [0, 0.2 * sc, 0.12 * sc], 0.12 * sc, 0.1 * sc, 6);
  rock(head, plume, [0, 0.24 * sc, 0.18 * sc], [0.14 * sc, 0.13 * sc, 0.16 * sc], [0, 0, 0], true);
  // Hooked iron predatory beak!
  rod(head, iron, [0, 0.23 * sc, 0.3 * sc], [0, 0.16 * sc, 0.52 * sc], 0.075 * sc, 0.015 * sc, 6);
  // Jagged iron crest
  rod(head, iron, [0, 0.35 * sc, 0.14 * sc], [0, 0.48 * sc, -0.04 * sc], 0.045 * sc, 0.012 * sc, 5);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.095 * sc, 0.28 * sc, 0.28 * sc], [0.032 * sc, 0.025 * sc, 0.025 * sc], [0, 0, 0], true);
  }

  // Iconic FOUR tall stilt-like clawed ostrich/raptor legs!
  const legs = [
    { name: "FR", x: -0.22 * sc, z: 0.18 * sc, s: -1, front: true, ph: 0 },
    { name: "FL", x: 0.22 * sc, z: 0.18 * sc, s: 1, front: true, ph: PI },
    { name: "BR", x: -0.24 * sc, z: -0.2 * sc, s: -1, front: false, ph: PI },
    { name: "BL", x: 0.24 * sc, z: -0.2 * sc, s: 1, front: false, ph: 0 },
  ].map((d) => {
    const leg = joint(body, `Leg_${d.name}`, [d.x, -0.02 * sc, d.z]);
    rod(leg, plumeDark, [0, 0, 0], [d.s * 0.05 * sc, -0.32 * sc, -0.06 * sc], 0.075 * sc, 0.048 * sc, 6);
    rod(leg, iron, [d.s * 0.05 * sc, -0.32 * sc, -0.06 * sc], [d.s * 0.06 * sc, -0.62 * sc, 0.06 * sc], 0.044 * sc, 0.034 * sc, 6);
    for (const ti of [-1, 0, 1]) {
      rod(leg, claw, [d.s * 0.06 * sc + ti * 0.035 * sc, -0.62 * sc, 0.06 * sc], [d.s * 0.06 * sc + ti * 0.05 * sc, -0.63 * sc, 0.22 * sc], 0.016 * sc, 0.005 * sc, 4);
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

    body.position.set(0, bodyY * (1 - 0.62 * fall) + (walk ? Math.abs(sin(u)) * 0.04 * sc : 0), strike * 0.26 * sc - load * 0.1 * sc - flinch * 0.1 * sc);
    body.rotation.set(strike * 0.16 - load * 0.16 - flinch * 0.22 + fall * 0.2, 0, fall * 0.18);
    body.scale.set(1, 1 - 0.58 * fall, 1);

    head.rotation.set(strike * 0.35 - load * 0.25 + (idle ? sin(u) * 0.08 : 0), idle ? cos(u) * 0.1 : 0, 0);
    for (const l of legs) {
      const kick = l.front && l.s < 0 ? -strike * 0.95 + load * 0.35 : 0;
      l.leg.rotation.set((walk ? sin(u + l.ph) * 0.42 : 0) + kick, 0, l.s * fall * 0.72);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 10. AVORAL — Noble winged hawk-celestial Guardinal with silver-white raptor wings, gold-tan feathers & eagle talons
function buildAvoral(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const skin = 0xd9b382;
  const tunic = 0xf2efe6;
  const gold = 0xd9a83b;
  const feather = 0xc99c63;
  const wingWhite = 0xf4f7fc;
  const wingTip = 0x8ea4bf;
  const eye = lit(0xffd242);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.48, 0]);

  const legs = SIDES.map((s) => {
    const leg = joint(body, s < 0 ? "LegR" : "LegL", [s * 0.09, 0, 0]);
    rod(leg, feather, [0, 0, 0], [0, -0.24, 0.02], 0.068, 0.052, 6);
    rod(leg, gold, [0, -0.24, 0.02], [0, -0.44, -0.02], 0.044, 0.036, 6);
    rock(leg, gold, [0, -0.45, 0.04], [0.055, 0.032, 0.09], [0, 0, 0], true);
    return { s, leg };
  });

  const torso = joint(body, "Torso", [0, 0, 0]);
  rod(torso, tunic, [0, -0.08, 0], [0, 0.36, 0], 0.14, 0.165, 8);
  rock(torso, gold, [0, 0.1, 0], [0.16, 0.045, 0.14], [0, 0, 0], true);
  rock(torso, feather, [0, 0.34, 0], [0.2, 0.075, 0.15], [0, 0, 0], true);

  // Sweeping noble silver-white raptor wings!
  const wings = SIDES.map((s) => {
    const w = joint(torso, s < 0 ? "WingR" : "WingL", [s * 0.13, 0.3, -0.09]);
    rod(w, wingWhite, [0, 0, 0], [s * 0.4, 0.28, -0.08], 0.04, 0.026, 6);
    rock(w, wingWhite, [s * 0.3, 0.14, -0.1], [0.28, 0.18, 0.032], [0, 0, s * 0.28], true);
    rock(w, wingTip, [s * 0.56, 0.08, -0.12], [0.22, 0.15, 0.026], [0, 0, s * -0.18], true);
    return { s, w };
  });

  // Proud hawk-featured celestial head with golden-tan swept feather crest!
  const head = joint(torso, "Head", [0, 0.4, 0.01]);
  rock(head, skin, [0, 0.1, 0.01], [0.095, 0.105, 0.1], [0, 0, 0], true);
  rod(head, gold, [0, 0.08, 0.1], [0, 0.05, 0.18], 0.032, 0.008, 5);
  rock(head, feather, [0, 0.16, -0.04], [0.11, 0.09, 0.12], [0.15, 0, 0], true);
  rod(head, wingWhite, [0, 0.2, -0.04], [0, 0.28, -0.18], 0.045, 0.015, 5);
  for (const s of SIDES) {
    rock(head, eye, [s * 0.044, 0.12, 0.098], [0.022, 0.016, 0.014], [0, 0, 0], true);
  }

  // Feathered arms with gleaming golden eagle talons!
  const arms = SIDES.map((s) => {
    const arm = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.19, 0.32, 0]);
    rod(arm, feather, [0, 0, 0], [s * 0.06, -0.18, 0.08], 0.05, 0.038, 6);
    const fore = joint(arm, s < 0 ? "ForeR" : "ForeL", [s * 0.06, -0.18, 0.08]);
    rod(fore, wingWhite, [0, 0, 0], [0, -0.06, 0.18], 0.042, 0.032, 6);
    for (const ci of [-1, 0, 1]) {
      rod(fore, gold, [ci * 0.022, -0.06, 0.18], [ci * 0.026, -0.08, 0.29], 0.012, 0.004, 4);
    }
    return { s, arm, fore };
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

    const hover = idle ? sin(u) * 0.035 : walk ? sin(u * 2) * 0.045 : 0;
    body.position.set(0, 0.48 * (1 - 0.68 * fall) + hover, strike * 0.28 - load * 0.08 - flinch * 0.08);
    body.rotation.set(0.06 + (walk ? 0.2 : 0) + strike * 0.26 - load * 0.15 - flinch * 0.24 + fall * 1.32, 0, fall * 0.16);
    body.scale.set(1, 1 - 0.38 * fall, 1);

    const flap = idle ? sin(u * 2) * 0.38 : walk ? sin(u * 2) * 0.55 : strike ? -0.45 : load ? 0.5 : 0;
    for (const wg of wings) {
      wg.w.rotation.set(fall * 0.5, wg.s * (-0.25 + flap - fall * 0.45), wg.s * (0.12 + flap * 0.25 - fall * 0.65));
    }
    for (const l of legs) l.leg.rotation.set(0.14 + (walk ? sin(u + (l.s < 0 ? 0 : PI)) * 0.25 : 0), 0, 0);
    for (const a of arms) {
      const asym = a.s < 0 ? 1 : 0.82;
      a.arm.rotation.set(load * 0.65 * asym - strike * 1.08 * asym + (idle ? sin(u + a.s) * 0.1 : 0) + fall * 0.3, a.s * (0.14 - strike * 0.3), a.s * (0.1 + fall * 0.4));
      a.fore.rotation.set(-0.2 + load * 0.25 - strike * 0.2, 0, 0);
    }
    groundRoot(root);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  "elder-tojanida": (cue) =>
    buildTojanida(cue, {
      scale: 1.54,
      shellCol: 0x164457,
      ridgeCol: 0x2c7891,
      skinCol: 0x3b6c75,
      coralCol: 0xd9483b,
    }),
  "minor-xorn": (cue) =>
    buildXorn(cue, {
      scale: 0.78,
      stoneCol: 0x80796c,
      stoneDark: 0x575148,
      gemCol: 0x9ce6ff,
      eyeCol: 0xffd24d,
    }),
  "average-xorn": (cue) =>
    buildXorn(cue, {
      scale: 1.04,
      stoneCol: 0x736958,
      stoneDark: 0x4a4337,
      gemCol: 0xffb838,
      eyeCol: 0xffe46b,
    }),
  "elder-xorn": (cue) =>
    buildXorn(cue, {
      scale: 1.56,
      stoneCol: 0x4c4a47,
      stoneDark: 0x2e2c2a,
      gemCol: 0x45f59c,
      eyeCol: 0x8effbf,
    }),
  "flamebrother-salamander": (cue) =>
    buildSalamander(cue, {
      scale: 0.78,
      skinCol: 0xc94f26,
      scaleCol: 0x8a2c16,
      flameCol: 0xff9e2c,
    }),
  "average-salamander": (cue) =>
    buildSalamander(cue, {
      scale: 1.04,
      skinCol: 0xb8381d,
      scaleCol: 0x751f10,
      flameCol: 0xff801a,
    }),
  "noble-salamander": (cue) =>
    buildSalamander(cue, {
      scale: 1.56,
      skinCol: 0x9e2414,
      scaleCol: 0x4f130d,
      flameCol: 0xffc429,
      noble: true,
    }),
  "abyssal-greater-basilisk": buildAbyssalBasilisk,
  achaierai: buildAchaierai,
  avoral: buildAvoral,
};

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const manifest: Array<{
    id: string;
    label: string;
    size: string;
    targetHeight: number;
    url: string;
    bytes: number;
    sha256: string;
    clips: { name: string; duration: number }[];
  }> = [];

  const family = process.argv.includes("--tojanidas") ? "-tojanida"
    : process.argv.includes("--xorns") ? "-xorn" : undefined;
  const previous: typeof manifest = family ? JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) : [];
  for (const token of BESTIARIO_LOTE28_TOKENS) {
    if (family && !token.id.endsWith(family)) {
      const entry = previous.find(m => m.id === token.id);
      if (!entry) throw new Error("Missing manifest entry for " + token.id);
      manifest.push(entry);
      continue;
    }
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = builder(token.impactCueMs ?? 450);
    const outPath = resolve(OUT_DIR, `${token.id}.glb`);
    await exportGlb(root, clips, outPath);
    const buf = readFileSync(outPath);
    const sha256 = createHash("sha256").update(buf).digest("hex");
    manifest.push({
      id: token.id,
      label: token.label,
      size: token.size,
      targetHeight: token.targetHeight,
      url: token.url,
      bytes: buf.length,
      sha256,
      clips: clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(4)) })),
    });
    console.log(`Built ${token.id}.glb (${buf.length} bytes)`);
  }

  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Manifest written: ${MANIFEST_PATH} (${manifest.length} entries)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
