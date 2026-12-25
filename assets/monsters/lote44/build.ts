import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE44_TOKENS } from "../../../lib/minis/bestiario-lote44";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote44/manifest.json");
const SIDES = [-1, 1] as const;
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function groundRoot(root: T.Group, lift = 0) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root, true);
  if (Number.isFinite(box.min.y)) {
    const dy = lift - box.min.y;
    for (const c of root.children) c.position.y += dy;
  }
}

function bakeClips(root: T.Group, pose: (name: string, t: number) => void, impactCueMs: number) {
  return bakeUndeadClips(root, pose, {
    Idle: 2.15,
    Walk: 0.98,
    Attack: Number(Math.max(0.86, (impactCueMs / 1000) * 2).toFixed(3)),
    Hit: 0.58,
    Death: 1.12,
  });
}

// 1. UMBRAL BLOT (Blackball) — Medium CR 32 floating sphere of absolute annihilation with translucent violet event-horizon rings & gravity shards (ZERO limbs!)
function buildUmbralBlot(impactCueMs: number) {
  const { rock, lit, finish } = sculpt();
  const voidBlack = 0x050408;
  const rift = lit(0x9b38ff);
  const flare = lit(0x52d8ff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.44, 0]);

  // Absolute pitch-black core sphere of annihilation
  rock(body, voidBlack, [0, 0, 0], [0.28, 0.28, 0.28], [0, 0, 0], true);

  // Translucent gravitational distortion event-horizon rings
  const ringMat = new T.MeshStandardMaterial({
    color: 0x8b32f0,
    emissive: 0x45128a,
    emissiveIntensity: 0.65,
    transparent: true,
    opacity: 0.55,
    roughness: 0.15,
    side: T.DoubleSide,
  });
  const orbit = joint(body, "Orbit", [0, 0, 0]);
  const r1 = new T.Mesh(new T.TorusGeometry(0.42, 0.032, 6, 20), ringMat);
  r1.rotation.set(PI * 0.44, 0.2, 0);
  orbit.add(r1);
  const r2 = new T.Mesh(new T.TorusGeometry(0.36, 0.02, 6, 18), ringMat);
  r2.rotation.set(-PI * 0.32, 0.5, 0.3);
  orbit.add(r2);

  // Orbiting torn space-time gravity shards
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    rock(orbit, i % 2 === 0 ? rift : flare, [cos(a) * 0.44, sin(a * 2) * 0.14, sin(a) * 0.44], [0.045, 0.026, 0.045], [a, a, 0], false);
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

    body.position.set(0, 0.44 * (1 - 0.56 * fall), strike * 0.42 - load * 0.14 - flinch * 0.1);
    body.rotation.set(0, u * 0.5, fall * 0.08);
    body.scale.set(1 + 0.14 * fall, 1 - 0.72 * fall, 1 + 0.14 * fall);
    orbit.rotation.set(fall * 1.1, u + strike * 2.2, sin(u) * 0.2);
    const lift = idle ? 0.04 + (1 - cos(u)) * 0.05 : walk ? 0.18 + sin(u) * 0.05 : attack ? strike * 0.08 : death ? 0.06 * fall : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 2. ABOLETH MAGE (10th-level Wizard) — Huge CR 17 floating slate-teal aquatic leviathan with 3 vertical red eyes, arcane crown & 4 mucus tentacles
function buildAbolethMage(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const hide = 0x265463;
  const belly = 0x6ea09e;
  const fin = 0x1a3842;
  const gold = 0xebbc3e;
  const eye = lit(0xff3848);
  const arcane = lit(0xc45cff);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.48, 0]);

  // Sleek amphibious fish-leviathan torso (ZERO legs!)
  rock(body, hide, [0, 0.08, 0.06], [0.34, 0.24, 0.52], [0, 0, 0], true);
  rock(body, belly, [0, -0.06, 0.08], [0.26, 0.14, 0.42], [0, 0, 0], true);
  // Three iconic vertical crimson aboleth eyes stacked down its brow!
  for (let ei = 0; ei < 3; ei++) {
    rock(body, eye, [0, 0.2 - ei * 0.075, 0.54 - ei * 0.015], [0.042, 0.03, 0.032], [0, 0, 0], true);
  }
  // Wizard's golden-violet arcane crown & hovering orbiting spell sigils!
  rock(body, gold, [0, 0.3, 0.34], [0.2, 0.06, 0.14], [0, 0, 0], false);
  const sigils = joint(body, "Sigils", [0, 0.36, 0.34]);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2;
    rock(sigils, arcane, [cos(a) * 0.3, 0.04, sin(a) * 0.24], [0.045, 0.045, 0.02], [0, a, 0], false);
  }

  // Broad sweeping lateral fins
  for (const s of SIDES) {
    rock(body, fin, [s * 0.44, 0.02, 0.04], [0.26, 0.035, 0.28], [0, -s * 0.3, s * 0.12], true);
  }

  // Sweeping aquatic fluke tail
  const tail = joint(body, "Tail", [0, 0.04, -0.44]);
  rod(tail, hide, [0, 0, 0], [0, 0.02, -0.58], 0.19, 0.055, 7);
  rock(tail, fin, [0, 0.04, -0.62], [0.04, 0.24, 0.22], [0, 0, 0], true);

  // 4 long lashing aboleth front tentacles!
  const tentacles = [-1.5, -0.5, 0.5, 1.5].map((off, idx) => {
    const tn = joint(body, `Tent${idx}`, [off * 0.16, -0.02, 0.44]);
    rod(tn, belly, [0, 0, 0], [off * 0.08, -0.08, 0.34], 0.048, 0.028, 5);
    rod(tn, arcane, [off * 0.08, -0.08, 0.34], [off * 0.04, -0.1, 0.64], 0.028, 0.008, 5);
    return { off, idx, tn };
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

    body.position.set(0, 0.48 * (1 - 0.56 * fall), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.16 - load * 0.14 - flinch * 0.2, idle || walk ? sin(u) * 0.1 : 0, fall * 0.08);
    body.scale.set(1 + 0.1 * fall, 1 - 0.72 * fall, 1 + 0.1 * fall);
    sigils.rotation.set(0, u + strike * 1.6, 0);
    tail.rotation.set(0, idle || walk ? sin(u) * 0.38 : 0, 0);
    for (const te of tentacles) {
      const ph = u + te.idx * 0.8;
      te.tn.rotation.set(-load * 0.45 + strike * 0.28 + (idle || walk ? sin(ph) * 0.2 : 0), te.off * (-strike * 0.12 + fall * 0.18), 0);
    }
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.16 + sin(u) * 0.05 : attack ? strike * 0.08 : death ? 0.04 * fall : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 3. GIBBERING ORB — Huge CR 27 floating amorphous multi-eyed, multi-mouthed fleshy-violet horror with eye-stalks (ZERO legs/arms!)
function buildGibberingOrb(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const flesh = 0x5c2d4a;
  const ridge = 0x874d5c;
  const maw = 0x240b16;
  const tooth = 0xf2e8d5;
  const eye1 = lit(0xffe038);
  const eye2 = lit(0x52ffea);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.54, 0]);

  // Central bulbous fleshy hovering orb
  rock(body, flesh, [0, 0.04, 0], [0.42, 0.4, 0.42], [0, 0, 0], true);
  rock(body, ridge, [0.14, 0.16, 0.12], [0.24, 0.22, 0.24], [0, 0, 0], true);
  rock(body, ridge, [-0.16, -0.1, -0.08], [0.24, 0.22, 0.24], [0, 0, 0], true);

  // Multiple screaming toothed gibbering mouths around the front hemisphere!
  for (const [mx, my, mz, ms] of [
    [0, -0.04, 0.38, 1.0],
    [-0.24, 0.12, 0.3, 0.72],
    [0.24, -0.14, 0.28, 0.72],
    [0.16, 0.24, 0.26, 0.65],
  ] as const) {
    rock(body, maw, [mx, my, mz], [0.11 * ms, 0.08 * ms, 0.05], [0, 0, 0], true);
    for (const s of SIDES) {
      rod(body, tooth, [mx + s * 0.04 * ms, my + 0.04 * ms, mz + 0.02], [mx + s * 0.03 * ms, my - 0.03 * ms, mz + 0.05], 0.015 * ms, 0.004, 4);
    }
  }

  // Studded surface eyes across the sphere
  for (const [ex, ey, ez, c] of [
    [-0.14, 0.18, 0.36, eye1],
    [0.12, 0.12, 0.38, eye2],
    [0, 0.3, 0.28, eye1],
    [-0.28, -0.06, 0.28, eye2],
    [0.3, 0.06, 0.26, eye1],
    [-0.08, -0.22, 0.34, eye2],
  ] as const) {
    rock(body, c, [ex, ey, ez], [0.048, 0.048, 0.038], [0, 0, 0], true);
  }

  // 8 waving ocular eye-stalks protruding radially (front stalks aim forward on Attack!)
  const stalks = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * PI * 2;
    const g = joint(body, `Stalk${i}`, [cos(a) * 0.34, 0.14 + sin(a) * 0.2, sin(a) * 0.26 + 0.08]);
    rod(g, ridge, [0, 0, 0], [cos(a) * 0.18, 0.12, 0.24], 0.038, 0.02, 5);
    rock(g, i % 2 === 0 ? eye2 : eye1, [cos(a) * 0.18, 0.12, 0.26], [0.052, 0.052, 0.052], [0, 0, 0], true);
    return { i, a, g };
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

    body.position.set(0, 0.54 * (1 - 0.56 * fall), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.18 - load * 0.16 - flinch * 0.22, idle || walk ? sin(u) * 0.2 : 0, fall * 0.1);
    body.scale.set(1 + 0.14 * fall, 1 - 0.72 * fall, 1 + 0.14 * fall);
    for (const st of stalks) {
      const ph = u + st.i * 0.85;
      st.g.rotation.set(-load * 0.35 + strike * 0.28 + (idle || walk ? sin(ph) * 0.22 : 0), cos(ph) * 0.18 * (1 - fall), 0);
    }
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.16 + sin(u) * 0.05 : attack ? strike * 0.08 : death ? 0.04 * fall : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 4. HA-NAGA — Colossal CR 22 soaring colossal emerald-and-gold winged-crest cobra-serpent with regal horned face & radiant hood (ZERO limbs!)
function buildHaNaga(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const emerald = 0x166e4c;
  const darkJade = 0x0f4030;
  const gold = 0xe8b938;
  const face = 0xdcc4a2;
  const eye = lit(0x6effc8);
  const crest = lit(0xffd84a);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.44, 0]);

  // Colossal sinuous floating emerald-gold cobra coils (ZERO legs!)
  rock(body, emerald, [0, -0.06, 0.0], [0.28, 0.2, 0.36], [0, 0, 0], true);
  const neck = joint(body, "Neck", [0, 0.06, 0.22]);
  rod(neck, emerald, [0, 0, 0], [0, 0.58, 0.14], 0.2, 0.14, 8);
  // Broad flared royal cobra hood trimmed in gold!
  rock(neck, darkJade, [0, 0.46, 0.06], [0.46, 0.32, 0.08], [0.1, 0, 0], true);
  rock(neck, gold, [0, 0.46, 0.1], [0.36, 0.24, 0.06], [0.1, 0, 0], true);
  // Regal horned Ha-naga face + radiant sunburst crest
  rock(neck, face, [0, 0.62, 0.18], [0.14, 0.16, 0.14], [0, 0, 0], true);
  for (const s of SIDES) {
    rock(neck, eye, [s * 0.06, 0.65, 0.3], [0.028, 0.024, 0.02], [0, 0, 0], true);
    rod(neck, crest, [s * 0.09, 0.74, 0.16], [s * 0.24, 0.96, 0.04], 0.036, 0.006, 5);
  }
  rod(neck, crest, [0, 0.76, 0.16], [0, 1.0, 0.12], 0.04, 0.008, 5);

  const tail0 = joint(body, "Tail0", [0, -0.1, -0.28]);
  rod(tail0, emerald, [0, 0, 0], [0.28, -0.06, -0.44], 0.2, 0.13, 7);
  const tail1 = joint(tail0, "Tail1", [0.28, -0.06, -0.44]);
  rod(tail1, gold, [0, 0, 0], [-0.22, 0.06, -0.48], 0.13, 0.038, 6);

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

    body.position.set(0, 0.44 * (1 - 0.56 * fall), strike * 0.42 - load * 0.14 - flinch * 0.1);
    body.rotation.set(strike * 0.16 - load * 0.14 - flinch * 0.2, walk ? sin(u) * 0.16 : 0, fall * 0.08);
    body.scale.set(1 + 0.1 * fall, 1 - 0.72 * fall, 1 + 0.1 * fall);
    neck.rotation.set(-load * 0.42 + strike * 0.45 + (idle || walk ? sin(u) * 0.12 : 0) + fall * 1.15, idle || walk ? cos(u) * 0.14 : 0, 0);
    tail0.rotation.set(0, idle || walk ? sin(u) * 0.38 : 0, 0);
    tail1.rotation.set(0, idle || walk ? cos(u) * 0.48 : 0, 0);
    const lift = idle ? 0.04 + (1 - cos(u)) * 0.05 : walk ? 0.18 + sin(u) * 0.05 : attack ? strike * 0.08 : death ? 0.06 * fall : 0;
    groundRoot(root, lift);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 5. HAGUNEMNON (Protean) — Large CR 29 churning non-humanoid mercurial silver-magenta shapeshifting mass sprouting half-formed jaws, horns, eyes & pseudopods!
function buildHagunemnon(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const mercury = 0x8e9bb0;
  const violet = 0x5c2666;
  const bone = 0xe8dfd0;
  const eye = lit(0x52ffea);
  const core = lit(0xff42b8);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.5, 0]);

  // Amorphous shifting protean core mound (NO humanoid rig!)
  rock(body, violet, [0, -0.14, 0], [0.46, 0.28, 0.44], [0, 0, 0], true);
  rock(body, mercury, [0.06, 0.14, 0.04], [0.36, 0.34, 0.34], [0.2, 0.4, 0], true);
  rock(body, core, [-0.1, 0.24, 0.18], [0.14, 0.14, 0.12], [0, 0, 0], false);
  // Half-formed emerging beast features: asymmetric dragon horns, staring alien eyes & jutting fangs!
  rod(body, bone, [-0.22, 0.34, 0.04], [-0.42, 0.64, -0.06], 0.055, 0.008, 5);
  rod(body, bone, [0.2, 0.38, 0.08], [0.34, 0.68, 0.16], 0.048, 0.008, 5);
  for (const [ex, ey, ez] of [
    [-0.14, 0.34, 0.3],
    [0.18, 0.26, 0.32],
    [0.02, 0.46, 0.2],
  ] as const) {
    rock(body, eye, [ex, ey, ez], [0.042, 0.042, 0.036], [0, 0, 0], true);
  }

  // 4 morphing protean pseudopod arms ending in claws, blades & mouths
  const limbs = [-1, 1].flatMap((s) =>
    [0, 1].map((row) => {
      const g = joint(body, `Morph_${s < 0 ? "R" : "L"}_${row}`, [s * 0.32, 0.22 - row * 0.18, 0.12 - row * 0.12]);
      rod(g, row === 0 ? mercury : violet, [0, 0, 0], [s * 0.22, 0.06 - row * 0.1, 0.28], 0.075, 0.046, 6);
      rod(g, bone, [s * 0.22, 0.06 - row * 0.1, 0.28], [s * 0.14, 0.02 - row * 0.12, 0.62], 0.042, 0.008, 5);
      return { s, row, g };
    }),
  );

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

    const pulse = idle || walk ? sin(u) * 0.06 : 0;
    body.position.set(0, 0.5 * (1 - 0.56 * fall), strike * 0.4 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.18 - load * 0.16 - flinch * 0.22, walk ? sin(u) * 0.2 : idle ? sin(u) * 0.08 : 0, fall * 0.08);
    body.scale.set((1 + pulse) * (1 + 0.16 * fall), (1 - pulse * 0.5) * (1 - 0.7 * fall), (1 + pulse) * (1 + 0.16 * fall));
    for (const lb of limbs) {
      const ph = u + lb.row * 1.4 + (lb.s > 0 ? 0 : PI);
      lb.g.rotation.set(-load * 0.55 + strike * 0.3 + (idle || walk ? sin(ph) * 0.26 : 0), -lb.s * strike * 0.32, lb.s * fall * 0.45);
    }
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 6. NEH-THALGGU (Brain Collector) — Huge CR 26 6-legged bloated olive-ochre crab-horror studded with translucent pink brain-sacs & pincers!
function buildNehThalggu(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const hide = 0x5c5c36;
  const belly = 0x857c4b;
  const claw = 0x382824;
  const tooth = 0xf0e6ce;
  const eye = lit(0xffc424);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.44, 0]);

  // Bloated domed crustacean-arachnid carapace
  rock(body, hide, [0, 0.1, 0], [0.44, 0.3, 0.46], [0, 0, 0], true);
  rock(body, belly, [0, -0.04, 0.08], [0.34, 0.18, 0.36], [0, 0, 0], true);
  // Wide toothy gaping grin on front + glowing yellow insectoid eyes
  rock(body, 0x240e12, [0, 0.02, 0.42], [0.22, 0.09, 0.07], [0, 0, 0], true);
  for (let ti = -2; ti <= 2; ti++) rod(body, tooth, [ti * 0.065, 0.08, 0.46], [ti * 0.06, -0.02, 0.48], 0.018, 0.004, 4);
  for (const s of SIDES) rock(body, eye, [s * 0.16, 0.18, 0.4], [0.044, 0.04, 0.036], [0, 0, 0], true);

  // Iconic 7 gleaming translucent pink collected brains bulging out of its back!
  const brainMat = new T.MeshStandardMaterial({
    color: 0xff82a8,
    emissive: 0x7a1c42,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.78,
    roughness: 0.25,
  });
  for (const [bx, by, bz] of [
    [0, 0.42, 0.02],
    [-0.2, 0.36, 0.16],
    [0.2, 0.36, 0.16],
    [-0.24, 0.34, -0.14],
    [0.24, 0.34, -0.14],
    [0, 0.36, -0.26],
    [0, 0.36, 0.24],
  ] as const) {
    const sack = new T.Mesh(new T.IcosahedronGeometry(0.11, 1), brainMat);
    sack.position.set(bx, by, bz);
    body.add(sack);
  }

  // Twin front pincer-claws
  const pincers = SIDES.map((s) => {
    const p = joint(body, s < 0 ? "PincerR" : "PincerL", [s * 0.34, 0.04, 0.34]);
    rod(p, hide, [0, 0, 0], [s * 0.18, -0.04, 0.28], 0.065, 0.048, 6);
    rod(p, claw, [s * 0.18, -0.04, 0.28], [s * 0.06, -0.04, 0.56], 0.046, 0.012, 5);
    rod(p, claw, [s * 0.18, -0.04, 0.28], [s * 0.24, -0.04, 0.52], 0.038, 0.01, 5);
    return { s, p };
  });

  // 6 jointed crab-like arachnid legs!
  const legs = [-0.26, 0.0, 0.26].flatMap((z, row) =>
    SIDES.map((s) => {
      const l = joint(body, `Leg_${row}_${s < 0 ? "R" : "L"}`, [s * 0.38, -0.02, z]);
      rod(l, hide, [0, 0, 0], [s * 0.32, 0.08, z * 0.2], 0.056, 0.04, 5);
      rod(l, claw, [s * 0.32, 0.08, z * 0.2], [s * 0.44, -0.4, z * 0.35], 0.04, 0.018, 5);
      return { s, row, l };
    }),
  );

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

    body.position.set(0, 0.44 * (1 - 0.56 * fall) + (walk ? Math.abs(sin(u * 2)) * 0.04 : 0), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.16 - load * 0.16 - flinch * 0.2, idle ? sin(u) * 0.06 : 0, fall * 0.08);
    body.scale.set(1 + 0.1 * fall, 1 - 0.72 * fall, 1 + 0.1 * fall);
    for (const pc of pincers) pc.p.rotation.set(-load * 0.35 + strike * 0.2, -pc.s * (strike * 0.36 - load * 0.25), pc.s * fall * 0.4);
    for (const lg of legs) {
      const ph = u * 2 + lg.row * 2.1 + (lg.s > 0 ? 0 : PI);
      lg.l.rotation.set(0, walk ? sin(ph) * 0.32 : 0, lg.s * ((walk ? Math.max(0, cos(ph)) * 0.24 : 0) + fall * 0.75));
    }
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 7. NEOTHELID — Gargantuan CR 15 blind titanic lavender-indigo aberration worm crowned by 4 enormous lashing face-tentacles (ZERO eyes/legs!)
function buildNeothelid(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const slime = 0x5c3a78;
  const dark = 0x36204a;
  const maw = 0xb85272;
  const acid = lit(0x88ff4a);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.36, 0]);

  rock(body, dark, [0, -0.1, -0.06], [0.4, 0.24, 0.44], [0, 0, 0], true);
  const rear = joint(body, "Rear", [0, 0.06, 0.16]);
  rod(rear, slime, [0, 0, 0], [0, 0.62, 0.16], 0.26, 0.21, 8);
  for (let i = 0; i < 4; i++) rock(rear, dark, [0, 0.14 + i * 0.14, 0.04 + i * 0.03], [0.27, 0.065, 0.25], [0.16, 0, 0], true);
  // Blind gaping circular fleshy maw dripping glowing green acid!
  rock(rear, maw, [0, 0.64, 0.26], [0.18, 0.18, 0.14], [0, 0, 0], true);
  rock(rear, acid, [0, 0.64, 0.38], [0.09, 0.09, 0.05], [0, 0, 0], true);

  // 4 huge iconic Neothelid face-tentacles splayed around the blind maw!
  const faceTentacles = [
    [-0.14, 0.76],
    [0.14, 0.76],
    [-0.14, 0.52],
    [0.14, 0.52],
  ].map(([tx, ty], i) => {
    const tn = joint(rear, `FaceTent${i}`, [tx, ty, 0.28]);
    rod(tn, slime, [0, 0, 0], [tx * 1.4, (ty - 0.64) * 1.1, 0.38], 0.065, 0.038, 6);
    rod(tn, maw, [tx * 1.4, (ty - 0.64) * 1.1, 0.38], [tx * 1.1, (ty - 0.64) * 0.8, 0.76], 0.038, 0.01, 5);
    return { tx, i, tn };
  });

  const tail0 = joint(body, "Tail0", [0, -0.12, -0.36]);
  rod(tail0, slime, [0, 0, 0], [0.26, -0.02, -0.44], 0.24, 0.16, 7);
  const tail1 = joint(tail0, "Tail1", [0.26, -0.02, -0.44]);
  rod(tail1, dark, [0, 0, 0], [-0.2, 0.02, -0.46], 0.16, 0.055, 6);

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

    body.position.set(0, 0.36 * (1 - 0.52 * fall), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.14 - load * 0.12 - flinch * 0.18, walk ? sin(u) * 0.16 : 0, fall * 0.06);
    body.scale.set(1 + 0.12 * fall, 1 - 0.7 * fall, 1 + 0.12 * fall);
    rear.rotation.set(-load * 0.42 + strike * 0.48 + (idle || walk ? sin(u) * 0.12 : 0) + fall * 1.15, idle || walk ? cos(u) * 0.14 : 0, 0);
    for (const ft of faceTentacles) {
      const ph = u + ft.i * 1.2;
      ft.tn.rotation.set(-load * 0.3 + strike * 0.25 + (idle || walk ? sin(ph) * 0.22 : 0), ft.tx * (-strike * 2.0 + load * 1.8), 0);
    }
    tail0.rotation.set(0, walk ? sin(u) * 0.38 : idle ? sin(u) * 0.12 : 0, 0);
    tail1.rotation.set(0, walk ? cos(u) * 0.45 : 0, 0);
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 8. THORCIASID — Medium CR 22 sleek glossy obsidian-teal insectoid planar hunter on 4 splayed legs with shimmering phase-touch forelimbs
function buildThorciasid(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const chitin = 0x16242b;
  const teal = 0x1d7874;
  const edge = lit(0x52ffea);
  const eye = lit(0xffb824);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.44, 0]);

  // Sleek mantis-like horizontal-angled alien abdomen & upright thorax
  rock(body, chitin, [0, 0.0, -0.18], [0.16, 0.14, 0.32], [-0.18, 0, 0], true);
  rock(body, teal, [0, 0.18, 0.1], [0.15, 0.2, 0.18], [0.24, 0, 0], true);

  const head = joint(body, "Head", [0, 0.38, 0.22]);
  rock(head, chitin, [0, 0.04, 0.04], [0.11, 0.1, 0.15], [0, 0, 0], false);
  rod(head, teal, [0, 0.1, 0.02], [0, 0.24, -0.14], 0.036, 0.008, 4);
  for (const s of SIDES) rock(head, eye, [s * 0.075, 0.05, 0.14], [0.034, 0.03, 0.026], [0, 0, 0], false);

  // Shimmering dimensional razor-forelimbs
  const arms = SIDES.map((s) => {
    const a = joint(body, s < 0 ? "ArmR" : "ArmL", [s * 0.18, 0.24, 0.18]);
    rod(a, teal, [0, 0, 0], [s * 0.12, -0.06, 0.22], 0.042, 0.03, 5);
    rod(a, edge, [s * 0.12, -0.06, 0.22], [s * 0.06, -0.12, 0.56], 0.034, 0.006, 4);
    return { s, a };
  });

  // 4 splayed alien hunter legs
  const legs = [-0.22, 0.04].flatMap((z, row) =>
    SIDES.map((s) => {
      const l = joint(body, `Leg_${row}_${s < 0 ? "R" : "L"}`, [s * 0.14, -0.04, z]);
      rod(l, chitin, [0, 0, 0], [s * 0.2, -0.04, z * 0.3], 0.04, 0.028, 5);
      rod(l, teal, [s * 0.2, -0.04, z * 0.3], [s * 0.26, -0.38, z * 0.4], 0.028, 0.014, 5);
      return { s, row, l };
    }),
  );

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

    body.position.set(0, 0.44 * (1 - 0.58 * fall) + (walk ? Math.abs(sin(u * 2)) * 0.04 : 0), strike * 0.4 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.2 - load * 0.18 - flinch * 0.24, idle ? sin(u) * 0.08 : 0, fall * 0.08);
    body.scale.set(1 + 0.1 * fall, 1 - 0.72 * fall, 1 + 0.1 * fall);
    for (const ar of arms) ar.a.rotation.set(-load * 0.9 + strike * 0.24 + (idle ? sin(u) * 0.08 : 0) + fall * 0.15, -ar.s * strike * 0.28, ar.s * fall * 0.5);
    for (const lg of legs) {
      const ph = u * 2 + lg.row * PI + (lg.s > 0 ? 0 : PI);
      lg.l.rotation.set(0, walk ? sin(ph) * 0.38 : 0, lg.s * fall * 0.85);
    }
    groundRoot(root, death ? 0.04 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 9. VERMIURGE — Large CR 24 centaur-like abyssal vermin-scorpion horror on 6 arthropod legs with arching venom stinger & clawed insectoid torso!
function buildVermiurge(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const carapace = 0x2b1b1e;
  const rust = 0x7a2b1d;
  const pale = 0x9c8266;
  const venom = lit(0x66ff38);
  const eye = lit(0xff5224);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.42, 0]);

  // Armored scorpion lower body on 6 legs
  rock(body, carapace, [0, 0.02, -0.06], [0.3, 0.2, 0.44], [0, 0, 0], true);
  // Arching segmented scorpion stinger tail!
  const tail = joint(body, "Tail", [0, 0.1, -0.42]);
  rod(tail, rust, [0, 0, 0], [0, 0.34, -0.22], 0.11, 0.075, 6);
  rod(tail, carapace, [0, 0.34, -0.22], [0, 0.58, 0.12], 0.075, 0.042, 6);
  rod(tail, venom, [0, 0.58, 0.12], [0, 0.48, 0.32], 0.036, 0.006, 5);

  // Gaunt chitinous insectoid upper torso emerging from front
  const torso = joint(body, "Torso", [0, 0.14, 0.24]);
  rock(torso, rust, [0, 0.18, 0], [0.2, 0.24, 0.16], [0.16, 0, 0], true);
  rock(torso, carapace, [0, 0.44, 0.06], [0.13, 0.13, 0.14], [0, 0, 0], false);
  for (const s of SIDES) {
    rock(torso, eye, [s * 0.065, 0.46, 0.18], [0.03, 0.026, 0.022], [0, 0, 0], false);
    rod(torso, pale, [s * 0.06, 0.36, 0.16], [s * 0.03, 0.34, 0.32], 0.022, 0.006, 4);
  }

  const arms = SIDES.map((s) => {
    const a = joint(torso, s < 0 ? "ArmR" : "ArmL", [s * 0.22, 0.26, 0.04]);
    rod(a, rust, [0, 0, 0], [s * 0.12, -0.14, 0.2], 0.052, 0.038, 5);
    rod(a, pale, [s * 0.12, -0.14, 0.2], [s * 0.06, -0.18, 0.48], 0.038, 0.01, 5);
    return { s, a };
  });

  const legs = [-0.3, -0.06, 0.18].flatMap((z, row) =>
    SIDES.map((s) => {
      const l = joint(body, `Leg_${row}_${s < 0 ? "R" : "L"}`, [s * 0.28, -0.02, z]);
      rod(l, carapace, [0, 0, 0], [s * 0.24, 0.04, z * 0.15], 0.048, 0.032, 5);
      rod(l, rust, [s * 0.24, 0.04, z * 0.15], [s * 0.34, -0.38, z * 0.25], 0.032, 0.014, 5);
      return { s, row, l };
    }),
  );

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

    body.position.set(0, 0.42 * (1 - 0.56 * fall), strike * 0.38 - load * 0.12 - flinch * 0.1);
    body.rotation.set(strike * 0.16 - load * 0.14 - flinch * 0.2, idle ? sin(u) * 0.06 : 0, fall * 0.08);
    body.scale.set(1 + 0.1 * fall, 1 - 0.72 * fall, 1 + 0.1 * fall);
    tail.rotation.set(-load * 0.45 + strike * 0.58 + (idle || walk ? sin(u) * 0.12 : 0) - fall * 0.75, 0, 0);
    torso.rotation.set(strike * 0.22 - load * 0.16 + fall * 0.55, 0, 0);
    for (const ar of arms) ar.a.rotation.set(-load * 0.8 + strike * 0.24 + fall * 0.15, -ar.s * strike * 0.25, ar.s * fall * 0.5);
    for (const lg of legs) {
      const ph = u * 2 + lg.row * 2.0 + (lg.s > 0 ? 0 : PI);
      lg.l.rotation.set(0, walk ? sin(ph) * 0.32 : 0, lg.s * fall * 0.8);
    }
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

// 10. WORM THAT WALKS — Medium CR 26 hooded crimson-gold archmage robes overflowing with writhing pale-pink maggots/worms & twisted staff!
function buildWormThatWalks(impactCueMs: number) {
  const { rock, rod, lit, finish } = sculpt();
  const robe = 0x4f1622;
  const trim = 0xd9a83c;
  const worm = 0xdba09e;
  const worm2 = 0xc9b48a;
  const staff = 0x3b281c;
  const eye = lit(0x66ff42);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.56, 0]);

  // Archmage robe skirt & torso filled with spilling worms at the hem!
  rod(body, robe, [0, -0.44, 0], [0, 0.28, 0], 0.24, 0.17, 8);
  rock(body, trim, [0, 0.22, 0.13], [0.14, 0.2, 0.05], [0, 0, 0], false);
  // Writhing worms crawling out around the robe hem!
  for (let wi = 0; wi < 8; wi++) {
    const a = (wi / 8) * PI * 2;
    rod(body, wi % 2 === 0 ? worm : worm2, [cos(a) * 0.2, -0.42, sin(a) * 0.2], [cos(a) * 0.3, -0.46, sin(a) * 0.3], 0.022, 0.012, 4);
  }

  // Deep shadowy archmage hood packed with crawling wriggling worm tendrils & glowing green eyes!
  const head = joint(body, "Head", [0, 0.38, 0.02]);
  rock(head, robe, [0, 0.08, -0.02], [0.15, 0.17, 0.16], [0, 0, 0], true);
  // Swarming worms spilling forward out of the open face of the hood!
  for (let wi = -2; wi <= 2; wi++) {
    rod(head, wi % 2 === 0 ? worm : worm2, [wi * 0.032, 0.04, 0.08], [wi * 0.042, -0.08, 0.18], 0.02, 0.01, 4);
  }
  for (const s of SIDES) rock(head, eye, [s * 0.046, 0.09, 0.13], [0.024, 0.02, 0.02], [0, 0, 0], false);

  // Right arm: crimson sleeve spilling worms & gripping twisted arcane staff
  const armR = joint(body, "ArmR", [-0.22, 0.24, 0.02]);
  rod(armR, robe, [0, 0, 0], [-0.04, -0.22, 0.16], 0.068, 0.056, 6);
  for (const wy of [-0.03, 0.03]) rod(armR, worm, [-0.04, -0.22 + wy, 0.16], [-0.04, -0.26 + wy, 0.28], 0.016, 0.008, 4);
  rod(armR, staff, [-0.04, -0.22, 0.16], [-0.02, -0.14, 0.78], 0.022, 0.018, 5);
  rock(armR, eye, [-0.02, -0.1, 0.8], [0.06, 0.06, 0.06], [0, 0, 0], false);

  // Left arm: worm-swarm tendrils lunging from open sleeve!
  const armL = joint(body, "ArmL", [0.22, 0.24, 0.02]);
  rod(armL, robe, [0, 0, 0], [0.04, -0.22, 0.16], 0.068, 0.056, 6);
  for (const ci of [-1, 0, 1]) rod(armL, ci === 0 ? worm2 : worm, [0.04, -0.22, 0.16], [0.04 + ci * 0.045, -0.24, 0.42], 0.018, 0.008, 4);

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

    body.position.set(0, 0.56 * (1 - 0.62 * fall) + (idle ? sin(u) * 0.02 : walk ? Math.abs(sin(u)) * 0.035 : 0), strike * 0.36 - load * 0.1 - flinch * 0.09);
    body.rotation.set(strike * 0.2 - load * 0.16 - flinch * 0.22 + fall * 0.24, walk ? sin(u) * 0.12 : idle ? sin(u) * 0.06 : 0, fall * 0.08);
    body.scale.set(1 + 0.12 * fall, 1 - 0.68 * fall, 1 + 0.12 * fall);
    armR.rotation.set(-load * 0.9 + strike * 0.16 + (idle ? sin(u) * 0.06 : 0) + fall * 0.1, 0, -fall * 0.45);
    armL.rotation.set(-load * 0.7 + strike * 0.24 + (idle || walk ? cos(u) * 0.12 : 0) + fall * 0.1, 0, fall * 0.45);
    groundRoot(root, death ? 0.05 * fall : 0);
  }
  return { root, clips: bakeClips(root, pose, impactCueMs) };
}

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  "umbral-blot": buildUmbralBlot,
  "aboleth-mage-10th-level-wizard": buildAbolethMage,
  "gibbering-orb": buildGibberingOrb,
  "ha-naga": buildHaNaga,
  hagunemnon: buildHagunemnon,
  "neh-thalggu": buildNehThalggu,
  neothelid: buildNeothelid,
  thorciasid: buildThorciasid,
  vermiurge: buildVermiurge,
  "worm-that-walks": buildWormThatWalks,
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

  for (const token of BESTIARIO_LOTE44_TOKENS) {
    const builder = BUILDERS[token.id];
    if (!builder) throw new Error(`Missing builder for ${token.id}`);
    const { root, clips } = builder(token.impactCueMs ?? 490);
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
