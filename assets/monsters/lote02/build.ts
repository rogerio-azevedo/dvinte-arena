import { anatomy } from "../wildshape/anatomy";
import {buildFeline,FELINE_SPECS} from "./feline";
import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { BESTIARIO_LOTE02_TOKENS } from "../../../lib/minis/bestiario-lote02";
import { exportGlb } from "../../../scripts/tokens/export";
import { joint, type Point } from "../forja/sculpt";
import {
  animateLote02,
  type FlipperRig,
  type Lote02Rig,
  type QuadLegRig,
  type RaptorArmRig,
} from "./motion";

const SIDES: readonly (-1 | 1)[] = [-1, 1];
const { PI } = Math;

function optimizeGeometry(root: T.Group) {
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const geometry = mergeVertices(obj.geometry, 1e-5);
    const rgb = geometry.getAttribute("color");
    const bytes = Uint8Array.from(rgb.array, (c: number) => Math.round(c * 255));
    geometry.setAttribute("color", new T.Uint8BufferAttribute(bytes, 3, true));
    obj.geometry = geometry;
  });
}

function buildRaptor(id: string): Lote02Rig {
  const mega = id === "megaraptor";
  const brush = anatomy(id);
  const { rock, rod, lit, finish } = brush;

  const skin = mega ? 0x3b3545 : 0x3e6e44;
  const shade = mega ? 0x221d2b : 0x23422b;
  const accent = mega ? 0x992e28 : 0xc44c2b;
  const belly = mega ? 0xb5aba0 : 0xcfb674;
  const crest = mega ? 0xe08e3a : 0xe38c34;
  const talon = 0xf4ebd2;
  const eyeCol = mega ? lit(0xff9c24) : 0xf0ad24;

  const sc = mega ? 1.24 : 1.0;
  const bodyY = 0.78 * sc;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, bodyY, 0]);

  // Sleek forward-leaning theropod pelvis + chest
  rock(body, skin, [0, 0.04 * sc, 0], [0.22 * sc, 0.23 * sc, 0.44 * sc], [-0.18, 0, 0], true);
  rock(body, belly, [0, -0.05 * sc, 0.06 * sc], [0.17 * sc, 0.16 * sc, 0.36 * sc], [-0.14, 0, 0], true);
  rock(body, shade, [0, 0.15 * sc, 0.02 * sc], [0.18 * sc, 0.12 * sc, 0.38 * sc], [-0.18, 0, 0], true);
  // Dorsal crimson/bronze stripes + crest spines
  for (let i = 0; i < 6; i++) {
    const z = (0.34 - i * 0.14) * sc;
    rod(
      body,
      i % 2 === 0 ? accent : crest,
      [0, 0.2 * sc, z],
      [0, (0.31 + (mega ? 0.05 : 0)) * sc, z - 0.12 * sc],
      0.036 * sc,
      0.005,
      5,
    );
  }

  // S-curved raptor neck (2 segments)
  const neck0 = joint(body, "Neck0", [0, 0.11 * sc, 0.34 * sc]);
  rod(neck0, skin, [0, -0.02, -0.02], [0, 0.22 * sc, 0.16 * sc], 0.13 * sc, 0.1 * sc, 7);
  rod(neck0, accent, [0, 0.1 * sc, 0.02], [0, 0.26 * sc, -0.05 * sc], 0.04 * sc, 0.008, 5);

  const neck1 = joint(neck0, "Neck1", [0, 0.21 * sc, 0.15 * sc]);
  rod(neck1, skin, [0, -0.02, -0.02], [0, 0.14 * sc, 0.14 * sc], 0.1 * sc, 0.088 * sc, 7);

  // Predatory Raptor Skull + Feathered Crest + Toothed Jaw
  const head = joint(neck1, "Head", [0, 0.14 * sc, 0.14 * sc]);
  rock(head, skin, [0, 0.02 * sc, 0.04 * sc], [0.125 * sc, 0.115 * sc, 0.14 * sc], [0, 0, 0], true);
  // Narrow elongated raptor snout
  rod(head, skin, [0, 0.01 * sc, 0.06 * sc], [0, -0.02 * sc, 0.36 * sc], 0.1 * sc, 0.056 * sc, 7);
  rod(head, shade, [0, 0.065 * sc, 0.06 * sc], [0, 0.03 * sc, 0.34 * sc], 0.068 * sc, 0.038 * sc, 6);
  // Swept-back feathered/bone head crest plumes hugging back of skull!
  for (let i = 0; i < 4; i++) {
    rod(
      head,
      i % 2 === 0 ? accent : crest,
      [0, (0.085 - i * 0.006) * sc, (0.04 - i * 0.032) * sc],
      [0, (0.115 - i * 0.008) * sc, (-0.18 - i * 0.042) * sc],
      0.028 * sc,
      0.004,
      5,
    );
  }
  // Eyes & Upper teeth
  for (const side of SIDES) {
    rock(head, 0x151218, [side * 0.096 * sc, 0.045 * sc, 0.1 * sc], [0.026 * sc, 0.03 * sc, 0.03 * sc], [0, 0, 0], true);
    rock(head, eyeCol, [side * 0.106 * sc, 0.045 * sc, 0.112 * sc], [0.02 * sc, 0.024 * sc, 0.02 * sc], [0, 0, 0], true);
    rock(head,0x130f0e,[side*.119*sc,.046*sc,.121*sc],[.008*sc,.014*sc,.007*sc]);
    rock(head,shade,[side*.058*sc,.003*sc,.316*sc],[.009*sc,.009*sc,.02*sc]);
    rod(head,shade,[side*.075*sc,.074*sc,.156*sc],[side*.118*sc,.09*sc,.039*sc],.016*sc,.023*sc);
    for (let t = 0; t < 4; t++) {
      rod(
        head,
        talon,
        [side * (0.052 - t * 0.005) * sc, -0.045 * sc, (0.15 + t * 0.048) * sc],
        [side * (0.05 - t * 0.005) * sc, -0.088 * sc, (0.15 + t * 0.048) * sc],
        0.011 * sc,
        0.002,
        4,
      );
    }
  }

  // Articulated Jaw
  const jaw = joint(head, "Jaw", [0, -0.055 * sc, 0.06 * sc]);
  rod(jaw, belly, [0, -0.015 * sc, 0.02 * sc], [0, -0.03 * sc, 0.28 * sc], 0.072 * sc, 0.042 * sc, 6);
  rock(jaw, 0xb8464c, [0, 0.005 * sc, 0.12 * sc], [0.04 * sc, 0.014 * sc, 0.1 * sc], [0, 0, 0], true);

  // Slashing clawed forelimbs (2 arms with feather plumes on deinonychus & huge claws on megaraptor)
  const arms: RaptorArmRig[] = [];
  for (const side of SIDES) {
    const arm = joint(body, side < 0 ? "ArmR" : "ArmL", [side * 0.19 * sc, -0.02 * sc, 0.28 * sc]);
    arm.rotation.set(0.35, 0, side * 0.14);
    rod(arm, skin, [0, 0, 0], [side * 0.04 * sc, -0.22 * sc, 0.06 * sc], 0.058 * sc, 0.042 * sc, 6);
    const forearm = joint(arm, side < 0 ? "ForearmR" : "ForearmL", [side * 0.04 * sc, -0.22 * sc, 0.06 * sc]);
    rod(forearm, shade, [0, 0, 0], [0, -0.14 * sc, 0.22 * sc], 0.042 * sc, 0.032 * sc, 6);
    // Feather arm fans
    rod(forearm, accent, [0, -0.04 * sc, 0.04 * sc], [side * 0.05 * sc, -0.18 * sc, -0.02 * sc], 0.034 * sc, 0.006, 5);
    // 3 long curved foreclaws
    for (let c = -1; c <= 1; c++) {
      rod(
        forearm,
        talon,
        [c * 0.026 * sc, -0.14 * sc, 0.22 * sc],
        [c * 0.03 * sc, -0.22 * sc, (0.34 + (mega ? 0.06 : 0)) * sc],
        0.016 * sc,
        0.002,
        5,
      );
    }
    arms.push({ side, arm, forearm });
  }

  // Long stiffened counterweight raptor tail (4 segments + feathered tail fan)
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 4; i++) {
    const seg = joint(
      tParent,
      `Tail${i}`,
      i === 0 ? [0, 0.07 * sc, -0.36 * sc] : [0, 0.01 * sc, -0.28 * sc],
    );
    seg.rotation.set(i === 0 ? 0.1 : 0.03, 0, 0);
    rod(seg, skin, [0, 0, 0], [0, 0.01 * sc, -0.3 * sc], (0.12 - i * 0.024) * sc, (0.095 - i * 0.022) * sc, 7);
    if (i >= 2) {
      for (const side of SIDES) {
        rod(
          seg,
          i === 3 ? crest : accent,
          [0, 0.01 * sc, -0.08 * sc],
          [side * 0.1 * sc, 0.01 * sc, -0.28 * sc],
          0.034 * sc,
          0.008,
          5,
        );
      }
    }
    if(!mega && i>=2) {
      for(const side of SIDES) for(let k=0;k<5;k++){
        const z=-.04*k;
        rock(seg,k%2?accent:crest,[side*.059,.008,z-.11],[.023,.012,.12],[0,-side*.53,0],true);
      }
    }
    tail.push(seg);
    tParent = seg;
  }

  // 2 Powerful Bipedal Raptor Legs + Iconic Oversized Sickle-Claw!
  const legs: QuadLegRig[] = [];
  for (const side of SIDES) {
    const suffix = side < 0 ? "R" : "L";
    const upper = joint(root, `LegUpper${suffix}`);
    const lower = joint(root, `LegLower${suffix}`);
    const foot = joint(root, `Talon${suffix}`);

    rod(upper, skin, [0, 0, 0], [0, 1, 0], 0.115 * sc, 0.068 * sc, 7);
    rod(lower, shade, [0, 0, 0], [0, 1, 0], 0.064 * sc, 0.048 * sc, 7);

    // 3-toed dinosaur foot grounded at y=0 + raised inner curved SICKLE-CLAW!
    const fh = 0.045 * sc;
    rock(foot, shade, [0, fh, 0.05 * sc], [0.08 * sc, fh, 0.12 * sc], [0, 0, 0], true);
    // Outer & middle toes
    rod(foot, shade, [side * 0.05 * sc, fh * 0.8, 0.12 * sc], [side * 0.065 * sc, fh * 0.4, 0.24 * sc], 0.026 * sc, 0.016 * sc, 5);
    rod(foot, talon, [side * 0.065 * sc, fh * 0.4, 0.24 * sc], [side * 0.07 * sc, fh * 0.15, 0.3 * sc], 0.016 * sc, 0.002, 5);
    rod(foot, shade, [0, fh * 0.8, 0.14 * sc], [0, fh * 0.4, 0.27 * sc], 0.028 * sc, 0.018 * sc, 5);
    rod(foot, talon, [0, fh * 0.4, 0.27 * sc], [0, fh * 0.15, 0.34 * sc], 0.018 * sc, 0.002, 5);
    // ICONIC RAISED CURVED SICKLE-CLAW on inner toe!
    const innerX = -side * 0.052 * sc;
    rod(foot, talon, [innerX, fh * 1.1, 0.11 * sc], [innerX, fh * 3.1, 0.22 * sc], 0.028 * sc, 0.018 * sc, 6);
    rod(foot, talon, [innerX, fh * 3.1, 0.22 * sc], [innerX, fh * 1.3, 0.36 * sc], 0.018 * sc, 0.002, 6);

    if (side < 0) {
      joint(foot, "Contact", [innerX, fh * 1.5, 0.37 * sc]);
    }

    legs.push({
      side,
      rear: true,
      hip: [side * 0.18 * sc, -0.05 * sc, -0.06 * sc],
      footRest: [side * 0.2 * sc, 0.0, 0.02 * sc],
      upper,
      lower,
      foot,
    });
  }

  finish();
  optimizeGeometry(root);

  return {
    id,
    family: "raptor",
    root,
    body,
    neckSegments: [neck0, neck1],
    head,
    jaw,
    tail,
    legs,
    arms,
    bodyY,
    collapseY: 0.24 * sc,
    collapseRoll: 1.36,
  };
}

function buildElasmosaurus(): Lote02Rig {
  const brush = anatomy("elasmosaurus");
  const { rock, rod, plate, finish } = brush;

  const skin = 0x265f75;
  const dark = 0x15394d;
  const belly = 0xbdd5d9;
  const spot = 0x458ba0;
  const eyeCol = 0xf2c94c;
  const tooth = 0xf6f0dc;

  const root = new T.Group();
  root.name = "Root";
  const bodyY = 0.42;
  const body = joint(root, "Body", [0, bodyY, -0.12]);

  // Broad teardrop aquatic plesiosaur torso
  rock(body, skin, [0, 0.04, 0], [0.46, 0.3, 0.68], [0, 0, 0], true);
  rock(body, belly, [0, -0.1, 0.02], [0.41, 0.2, 0.58], [0, 0, 0], true);
  rock(body, dark, [0, 0.22, -0.02], [0.32, 0.16, 0.56], [0, 0, 0], true);
  // Subtle pelagic dappled ridges along dorsal carapace
  for (let i = 0; i < 4; i++) {
    const z = 0.34 - i * 0.24;
    rock(body, spot, [0, 0.31, z], [0.16 - i * 0.02, 0.05, 0.11], [0, 0, 0], true);
  }

  // 4 Broad Hydrofoil Flippers (angled gracefully outward & grounded cleanly)
  const flippers: FlipperRig[] = [];
  const flDefs: Array<{ name: string; side: -1 | 1; rear: boolean; pos: Point; len: number; w: number }> = [
    { name: "FlipperFR", side: -1, rear: false, pos: [-0.38, -0.1, 0.34], len: 0.72, w: 0.22 },
    { name: "FlipperFL", side: 1, rear: false, pos: [0.38, -0.1, 0.34], len: 0.72, w: 0.22 },
    { name: "FlipperBR", side: -1, rear: true, pos: [-0.36, -0.1, -0.32], len: 0.64, w: 0.2 },
    { name: "FlipperBL", side: 1, rear: true, pos: [0.36, -0.1, -0.32], len: 0.64, w: 0.2 },
  ];
  for (const f of flDefs) {
    const node = joint(body, f.name, f.pos);
    node.rotation.set(0.08, f.side * (f.rear ? 0.25 : 0.12), -f.side * 0.18);
    // Hydrofoil paddle blade
    plate(
      node,
      skin,
      [0, 0, 0],
      [
        [0, 0.08],
        [f.side * f.len * 0.45, f.w * 0.52],
        [f.side * f.len, -0.04],
        [f.side * f.len * 0.65, -f.w * 0.62],
        [0, -0.09],
      ],
      0.045,
      [PI / 2, 0, 0],
    );
    rod(node, dark, [0, 0, 0.02], [f.side * f.len * 0.85, 0, 0.02], 0.055, 0.018, 6);
    flippers.push({ side: f.side, rear: f.rear, node });
  }

  // Iconic Sinuous 5-Segment Long Plesiosaur Neck rising high in graceful S-curve!
  const neckSegments: T.Group[] = [];
  const neckSpecs: Array<{ len: number; r0: number; r1: number; pitch: number }> = [
    { len: 0.36, r0: 0.165, r1: 0.135, pitch: -0.78 }, // slopes forward & up
    { len: 0.36, r0: 0.135, r1: 0.112, pitch: -0.26 }, // rises tall
    { len: 0.34, r0: 0.112, r1: 0.094, pitch: 0.18 },  // arches forward
    { len: 0.32, r0: 0.094, r1: 0.08, pitch: 0.42 },   // extends toward prey
    { len: 0.28, r0: 0.08, r1: 0.072, pitch: 0.35 },   // neck crown to skull
  ];

  let nParent: T.Group = body;
  for (let i = 0; i < neckSpecs.length; i++) {
    const ns = neckSpecs[i]!;
    const seg = joint(
      nParent,
      `Neck${i}`,
      i === 0 ? [0, 0.06, 0.58] : [0, 0, neckSpecs[i - 1]!.len * 0.94],
    );
    seg.rotation.set(ns.pitch, 0, 0);
    rod(seg, skin, [0, 0, -0.02], [0, 0, ns.len], ns.r0, ns.r1, 8);
    rod(seg, belly, [0, -ns.r0 * 0.45, 0], [0, -ns.r1 * 0.45, ns.len * 0.96], ns.r0 * 0.72, ns.r1 * 0.7, 6);
    rod(seg, dark, [0, ns.r0 * 0.55, 0], [0, ns.r1 * 0.55, ns.len * 0.96], ns.r0 * 0.52, ns.r1 * 0.48, 6);
    neckSegments.push(seg);
    nParent = seg;
  }

  // Sleek Needle-Toothed Plesiosaur Head & Jaw
  const lastLen = neckSpecs[neckSpecs.length - 1]!.len;
  const head = joint(nParent, "Head", [0, 0, lastLen * 0.96]);
  head.rotation.set(0.14, 0, 0);
  rock(head, skin, [0, 0.02, 0.05], [0.095, 0.082, 0.12], [0, 0, 0], true);
  rod(head, skin, [0, 0.015, 0.08], [0, -0.01, 0.34], 0.075, 0.042, 7);
  for (const side of SIDES) {
    rock(head, 0x101c26, [side * 0.075, 0.04, 0.1], [0.022, 0.024, 0.024], [0, 0, 0], true);
    rock(head, eyeCol, [side * 0.084, 0.042, 0.11], [0.016, 0.018, 0.016], [0, 0, 0], true);
    // Interlocking needle-like marine fangs!
    for (let t = 0; t < 5; t++) {
      rod(
        head,
        tooth,
        [side * (0.044 - t * 0.004), -0.025, 0.14 + t * 0.042],
        [side * (0.048 - t * 0.004), -0.072, 0.148 + t * 0.042],
        0.008,
        0.002,
        4,
      );
    }
  }
  const jaw = joint(head, "Jaw", [0, -0.04, 0.06]);
  rod(jaw, belly, [0, -0.01, 0.02], [0, -0.018, 0.27], 0.06, 0.032, 6);
  // Contact node at snapping jaws tip!
  joint(head, "Contact", [0, -0.02, 0.36]);

  // Tapered aquatic tail (3 segments)
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(
      tParent,
      `Tail${i}`,
      i === 0 ? [0, 0.02, -0.58] : [0, 0, -0.28],
    );
    rod(seg, skin, [0, 0, 0], [0, 0, -0.3], 0.16 - i * 0.045, 0.115 - i * 0.045, 7);
    tail.push(seg);
    tParent = seg;
  }

  finish();
  optimizeGeometry(root);

  return {
    id: "elasmosaurus",
    family: "plesiosaur",
    root,
    body,
    neckSegments,
    head,
    jaw,
    tail,
    legs: [],
    flippers,
    bodyY,
    collapseY: 0.24,
    collapseRoll: 0.28,
  };
}

export function buildLote02Creature(id: string): Lote02Rig {
  if (id in FELINE_SPECS) return buildFeline(id);
  if (id === "deinonychus" || id === "megaraptor") return buildRaptor(id);
  if (id === "elasmosaurus") return buildElasmosaurus();
  throw new Error(`Unknown Lote 02 creature id: ${id}`);
}

async function main() {
  const manifest = [];
  for (const token of BESTIARIO_LOTE02_TOKENS) {
    const rig = buildLote02Creature(token.id);
    const clips = animateLote02(rig, token.impactCueMs!);
    const outPath = "public" + token.url;
    mkdirSync(dirname(outPath), { recursive: true });
    const bytes = await exportGlb(rig.root, clips, outPath);
    const sha256 = createHash("sha256")
      .update(readFileSync(outPath))
      .digest("hex");
    manifest.push({
      ...token,
      bytes,
      sha256,
      seconds: Object.fromEntries(clips.map((c) => [c.name, c.duration])),
    });
    console.log(
      `Built ${token.id} (${token.size}) -> ${(bytes / 1024).toFixed(1)} KB [${clips.map((c) => `${c.name}:${c.duration.toFixed(2)}s`).join(", ")}]`,
    );
  }
  writeFileSync(
    "assets/monsters/lote02/manifest.json",
    JSON.stringify(manifest, null, 2) + "\n",
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void main();
}
