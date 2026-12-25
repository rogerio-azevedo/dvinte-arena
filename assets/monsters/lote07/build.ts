import * as T from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BESTIARIO_LOTE07_TOKENS } from "../../../lib/minis/bestiario-lote07";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint, type Point } from "../forja/sculpt";
import { buildHydra, animateHydra } from "../hidras/hydra";
import { animateSphinx } from "./motion";

const SIDES = [-1, 1] as const;

export type SphinxKind = "hieracosphinx" | "criosphinx" | "gynosphinx" | "androsphinx";

export interface SphinxLegRig {
  side: -1 | 1;
  rear: boolean;
  hip: Point;
  footRest: Point;
  upper: T.Group;
  lower: T.Group;
  foot: T.Group;
}

export interface SphinxRig {
  id: SphinxKind;
  root: T.Group;
  body: T.Group;
  neck: T.Group;
  head: T.Group;
  jaw: T.Group;
  tail: T.Group[];
  wings: { side: -1 | 1; arm: T.Group; fan: T.Group }[];
  legs: SphinxLegRig[];
  bodyY: number;
  collapseY: number;
  collapseRoll: number;
}

const HYDRA_COUNTS: Record<string, number> = {
  "seven-headed-hydra": 7,
  "eight-headed-hydra": 8,
  "nine-headed-hydra": 9,
  "ten-headed-hydra": 10,
  "eleven-headed-hydra": 11,
  "twelve-headed-hydra": 12,
};

function optimizeGeometry(root: T.Group) {
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const raw = obj.geometry;
    const merged = mergeVertices(raw, 1e-4);
    const col = merged.getAttribute("color");
    if (col && col.array instanceof Float32Array) {
      const u8 = new Uint8Array(col.count * 3);
      for (let i = 0; i < col.count * 3; i++) {
        u8[i] = Math.max(0, Math.min(255, Math.round(col.array[i] * 255)));
      }
      merged.setAttribute("color", new T.Uint8BufferAttribute(u8, 3, true));
    }
    raw.dispose();
    obj.geometry = merged;
  });
}

function buildSphinx(id: SphinxKind): SphinxRig {
  const brush = sculpt();
  const { rock, rod, plate, curl, lit, finish } = brush;

  const hawk = id === "hieracosphinx";
  const ram = id === "criosphinx";
  const gyno = id === "gynosphinx";
  const andro = id === "androsphinx";

  const coat = hawk ? 0xa06438 : ram ? 0xc89a56 : gyno ? 0xd8b478 : 0xc68e42;
  const belly = hawk ? 0xc99866 : ram ? 0xe4c994 : gyno ? 0xf0dbb2 : 0xe5c484;
  const wingBase = hawk ? 0x5c301c : ram ? 0x9b5a28 : gyno ? 0xebe3d2 : 0xdfb24c;
  const wingTip = hawk ? 0x2b1710 : ram ? 0x593118 : gyno ? 0x3b588c : 0x7d441e;
  const gold = 0xe8bc42;
  const lapis = gyno ? 0x1d4d8f : 0x8f2424;
  const skin = gyno ? 0xd8a67e : 0xc48b60;
  const eyeCol = lit(hawk ? 0xffc020 : ram ? 0xffd848 : gyno ? 0x50e0ff : 0xffe060);

  const sc = andro ? 1.16 : ram ? 1.08 : gyno ? 1.04 : 1.02;
  const bodyY = 0.56 * sc;

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, bodyY, 0]);

  const bw = 0.25 * sc;
  const bh = 0.24 * sc;
  const bl = 0.56 * sc;

  // Muscular leonine barrel chest & tucked waist
  rock(body, coat, [0, 0.04 * sc, bl * 0.28], [bw * 1.06, bh * 1.06, bl * 0.52], [0, 0, 0], true);
  rock(body, coat, [0, 0.01 * sc, -bl * 0.28], [bw * 0.9, bh * 0.9, bl * 0.5], [0, 0, 0], true);
  rock(body, belly, [0, -bh * 0.42, 0.02 * sc], [bw * 0.8, bh * 0.54, bl * 0.84], [0, 0, 0], true);

  // Royal Egyptian pectoral collar on Gyno & Androsphinx; mane/ruff on Andro & Ram
  if (gyno || andro) {
    rock(body, gold, [0, 0.1 * sc, bl * 0.72], [bw * 0.92, bh * 0.65, 0.14 * sc], [0.25, 0, 0], true);
    rock(body, lapis, [0, 0.08 * sc, bl * 0.78], [bw * 0.76, bh * 0.48, 0.1 * sc], [0.25, 0, 0], true);
  }
  if (andro) {
    // Full royal lion mane framing the bearded pharaoh neck
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      rock(body, 0x6e3d1c, [Math.cos(a) * 0.21 * sc, 0.2 * sc + Math.sin(a) * 0.16 * sc, bl * 0.66], [0.11 * sc, 0.12 * sc, 0.16 * sc], [0, 0, a], true);
    }
  } else if (hawk) {
    // Dark feathered raptor shoulder cape
    for (let i = 0; i < 5; i++) {
      const a = (i / 4 - 0.5) * 1.8;
      rod(body, wingBase, [Math.sin(a) * 0.18 * sc, 0.24 * sc, bl * 0.64], [Math.sin(a) * 0.24 * sc, 0.06 * sc, bl * 0.44], 0.065 * sc, 0.02 * sc, 5);
    }
  }

  // Upright regal neck
  const neck = joint(body, "Neck0", [0, 0.14 * sc, bl * 0.7]);
  rod(neck, gyno || andro ? skin : coat, [0, -0.02 * sc, -0.02 * sc], [0, 0.3 * sc, 0.1 * sc], 0.14 * sc, 0.11 * sc, 7);

  // Distinct sculpted head per Sphinx!
  const head = joint(neck, "Head", [0, 0.32 * sc, 0.12 * sc]);
  const jaw = joint(head, "Jaw", [0, -0.06 * sc, 0.06 * sc]);

  if (hawk) {
    // Hieracosphinx: fierce hawk head + hooked golden-black beak + swept crest
    rock(head, wingBase, [0, 0.04 * sc, 0.02 * sc], [0.135 * sc, 0.125 * sc, 0.15 * sc], [0, 0, 0], true);
    for (let i = -1; i <= 1; i++) {
      rod(head, wingTip, [i * 0.048 * sc, 0.11 * sc, -0.04 * sc], [i * 0.08 * sc, 0.17 * sc, -0.22 * sc], 0.036 * sc, 0.006 * sc, 5);
    }
    rod(head, gold, [0, 0.03 * sc, 0.13 * sc], [0, 0.01 * sc, 0.32 * sc], 0.072 * sc, 0.038 * sc, 6);
    rod(head, 0x1e1816, [0, 0.01 * sc, 0.3 * sc], [0, -0.09 * sc, 0.36 * sc], 0.038 * sc, 0.004 * sc, 5);
    rod(jaw, gold, [0, 0, 0], [0, -0.02 * sc, 0.16 * sc], 0.045 * sc, 0.016 * sc, 5);
    for (const side of SIDES) {
      rock(head, eyeCol, [side * 0.105 * sc, 0.05 * sc, 0.1 * sc], [0.024 * sc, 0.024 * sc, 0.026 * sc], [0, 0, 0], true);
    }
    joint(head, "Contact", [0, -0.04 * sc, 0.38 * sc]);
  } else if (ram) {
    // Criosphinx: massive horned ram head + iconic spiral curled horns + goatee
    const wool = 0xe8d9bc;
    rock(head, wool, [0, 0.04 * sc, 0.02 * sc], [0.145 * sc, 0.14 * sc, 0.16 * sc], [0, 0, 0], true);
    rod(head, 0xd4c09c, [0, 0.02 * sc, 0.1 * sc], [0, -0.04 * sc, 0.3 * sc], 0.105 * sc, 0.068 * sc, 7);
    rock(head, 0x2a201c, [0, -0.04 * sc, 0.31 * sc], [0.042 * sc, 0.032 * sc, 0.022 * sc], [0, 0, 0], true);
    rod(jaw, 0xb89d76, [0, -0.01 * sc, 0.04 * sc], [0, -0.14 * sc, 0.16 * sc], 0.058 * sc, 0.018 * sc, 5);
    for (const side of SIDES) {
      rock(head, eyeCol, [side * 0.115 * sc, 0.04 * sc, 0.12 * sc], [0.024 * sc, 0.022 * sc, 0.024 * sc], [0, 0, 0], true);
      // Sweeping curled ram horns!
      curl(
        head,
        0x9c7b48,
        [
          [side * 0.08 * sc, 0.12 * sc, 0.02 * sc],
          [side * 0.22 * sc, 0.26 * sc, -0.08 * sc],
          [side * 0.32 * sc, 0.1 * sc, -0.16 * sc],
          [side * 0.28 * sc, -0.06 * sc, 0.02 * sc],
          [side * 0.34 * sc, 0.04 * sc, 0.16 * sc],
        ],
        [0.064 * sc, 0.054 * sc, 0.042 * sc, 0.026 * sc, 0.008 * sc],
      );
      rock(head, wool, [side * 0.15 * sc, 0.03 * sc, -0.02 * sc], [0.075 * sc, 0.035 * sc, 0.038 * sc], [0, 0, side * 0.2], true);
    }
    joint(head, "Contact", [0, 0.12 * sc, 0.36 * sc]);
  } else {
    // Gynosphinx & Androsphinx: royal humanoid head + striped Egyptian nemes headdress + uraeus crown
    rock(head, skin, [0, 0.04 * sc, 0.04 * sc], [0.125 * sc, 0.145 * sc, 0.13 * sc], [0, 0, 0], true);
    // Nose bridge & brow
    rod(head, skin, [0, 0.06 * sc, 0.15 * sc], [0, 0.01 * sc, 0.175 * sc], 0.022 * sc, 0.016 * sc, 5);
    // Royal striped Nemes headdress crown & side lappets framing shoulders
    rock(head, lapis, [0, 0.12 * sc, -0.02 * sc], [0.165 * sc, 0.11 * sc, 0.165 * sc], [-0.15, 0, 0], true);
    rock(head, gold, [0, 0.135 * sc, 0.07 * sc], [0.145 * sc, 0.032 * sc, 0.095 * sc], [0, 0, 0], true);
    // Uraeus golden cobra crest at forehead
    rod(head, gold, [0, 0.16 * sc, 0.14 * sc], [0, 0.24 * sc, 0.16 * sc], 0.024 * sc, 0.012 * sc, 5);
    for (const side of SIDES) {
      // Nemes side wings & front shoulder lappets!
      plate(
        head,
        lapis,
        [side * 0.08 * sc, 0.12 * sc, 0.02 * sc],
        [
          [0, 0.04 * sc],
          [side * 0.16 * sc, -0.06 * sc],
          [side * 0.12 * sc, -0.26 * sc],
          [side * 0.02 * sc, -0.24 * sc],
        ],
        0.04 * sc,
        [0, side * 0.25, 0],
      );
      rod(head, gold, [side * 0.11 * sc, 0.06 * sc, 0.08 * sc], [side * 0.13 * sc, -0.18 * sc, 0.1 * sc], 0.036 * sc, 0.028 * sc, 5);
      // Kohl-rimmed glowing eyes
      rock(head, 0x1a141c, [side * 0.056 * sc, 0.065 * sc, 0.135 * sc], [0.026 * sc, 0.016 * sc, 0.016 * sc], [0, 0, 0], true);
      rock(head, eyeCol, [side * 0.056 * sc, 0.065 * sc, 0.148 * sc], [0.016 * sc, 0.012 * sc, 0.01 * sc], [0, 0, 0], true);
    }
    if (andro) {
      // Braided royal pharaoh beard + stern jaw
      rod(jaw, 0x261a14, [0, -0.02 * sc, 0.07 * sc], [0, -0.18 * sc, 0.1 * sc], 0.045 * sc, 0.022 * sc, 5);
      rod(jaw, gold, [0, -0.1 * sc, 0.09 * sc], [0, -0.12 * sc, 0.1 * sc], 0.036 * sc, 0.034 * sc, 5);
    } else {
      rock(jaw, skin, [0, -0.02 * sc, 0.05 * sc], [0.065 * sc, 0.035 * sc, 0.055 * sc], [0, 0, 0], true);
    }
  }

  // Majestic 2-stage feathered eagle wings!
  const wings: SphinxRig["wings"] = [];
  for (const side of SIDES) {
    const arm = joint(body, side > 0 ? "WingL" : "WingR", [side * bw * 0.72, bh * 0.72, bl * 0.22]);
    rod(arm, wingBase, [0, 0, 0], [side * 0.56 * sc, 0.22 * sc, -0.12 * sc], 0.078 * sc, 0.052 * sc, 6);
    plate(
      arm,
      wingBase,
      [0, 0.02 * sc, -0.02 * sc],
      [
        [0, 0],
        [side * 0.56 * sc, 0.22 * sc],
        [side * 0.52 * sc, -0.28 * sc],
        [0, -0.24 * sc],
      ],
      0.028 * sc,
      [0.14, 0, 0],
    );
    const fan = joint(arm, side > 0 ? "WingLFan" : "WingRFan", [side * 0.56 * sc, 0.22 * sc, -0.12 * sc]);
    rod(fan, wingTip, [0, 0, 0], [side * 0.72 * sc, 0.12 * sc, -0.06 * sc], 0.052 * sc, 0.016 * sc, 6);
    for (let f = 0; f < 4; f++) {
      rod(fan, f < 2 ? wingTip : wingBase, [side * (0.1 + f * 0.08) * sc, 0, -0.02 * sc], [side * (0.78 - f * 0.13) * sc, (0.06 - f * 0.14) * sc, -0.06 * sc], 0.044 * sc, 0.012 * sc, 5);
    }
    plate(
      fan,
      wingTip,
      [0, 0, -0.025 * sc],
      [
        [0, 0.04 * sc],
        [side * 0.72 * sc, 0.12 * sc],
        [side * 0.54 * sc, -0.36 * sc],
        [0, -0.38 * sc],
      ],
      0.022 * sc,
      [0.08, 0, 0],
    );
    wings.push({ side, arm, fan });
  }

  // Articulated 3-segment lion tail tucked flush into the rump
  const tail: T.Group[] = [];
  let tParent: T.Group = body;
  for (let i = 0; i < 3; i++) {
    const seg = joint(tParent, `Tail${i}`, i === 0 ? [0, 0.04 * sc, -bl * 0.72] : [0, -0.02 * sc, -0.22 * sc]);
    rod(seg, coat, [0, 0, 0], [0, -0.02 * sc, -0.24 * sc], (0.042 - i * 0.008) * sc, (0.034 - i * 0.008) * sc, 5);
    if (i === 2) {
      rock(seg, wingTip, [0, -0.03 * sc, -0.27 * sc], [0.052 * sc, 0.052 * sc, 0.095 * sc], [0, 0, 0], true);
    }
    tail.push(seg);
    tParent = seg;
  }

  // 4 powerful feline IK legs with clawed lion paws
  const legR = 0.072 * sc;
  const legs: SphinxLegRig[] = [];
  for (const def of [
    { name: "FR", side: -1 as const, rear: false, hip: [-bw * 0.72, -bh * 0.22, bl * 0.56] as Point, foot: [-bw * 0.76, 0, bl * 0.62] as Point },
    { name: "FL", side: 1 as const, rear: false, hip: [bw * 0.72, -bh * 0.22, bl * 0.56] as Point, foot: [bw * 0.76, 0, bl * 0.62] as Point },
    { name: "BR", side: -1 as const, rear: true, hip: [-bw * 0.72, -bh * 0.18, -bl * 0.56] as Point, foot: [-bw * 0.76, 0, -bl * 0.6] as Point },
    { name: "BL", side: 1 as const, rear: true, hip: [bw * 0.72, -bh * 0.18, -bl * 0.56] as Point, foot: [bw * 0.76, 0, -bl * 0.6] as Point },
  ]) {
    const upper = joint(root, `LegUpper${def.name}`);
    const lower = joint(root, `LegLower${def.name}`);
    const foot = joint(root, `Paw${def.name}`);
    rod(upper, coat, [0, 0, 0], [0, 1, 0], legR * 1.28, legR * 0.96, 6);
    rod(lower, coat, [0, 0, 0], [0, 1, 0], legR * 0.92, legR * 0.76, 6);
    const pw = 0.088 * sc;
    rock(foot, belly, [0, 0.04 * sc, 0.03 * sc], [pw, 0.04 * sc, pw * 1.24], [0, 0, 0], true);
    for (let c = -1; c <= 1; c++) {
      rod(foot, 0xf2e4c8, [c * pw * 0.5, 0.025 * sc, pw * 1.0], [c * pw * 0.5, 0.008 * sc, pw * 1.65], 0.014 * sc, 0.002, 4);
    }
    if ((gyno || andro) && def.name === "FR") {
      joint(foot, "Contact", [0, 0.02 * sc, pw * 1.7]);
    }
    legs.push({ side: def.side, rear: def.rear, hip: def.hip, footRest: def.foot, upper, lower, foot });
  }

  finish();
  optimizeGeometry(root);
  return {
    id,
    root,
    body,
    neck,
    head,
    jaw,
    tail,
    wings,
    legs,
    bodyY,
    collapseY: 0.16 * sc,
    collapseRoll: 0.1,
  };
}

export function buildLote07Model(id: string): { root: T.Group; clips: T.AnimationClip[] } {
  const token = BESTIARIO_LOTE07_TOKENS.find((t) => t.id === id);
  const cueMs = token?.impactCueMs ?? 520;
  if (id in HYDRA_COUNTS) {
    const rig = buildHydra(id, HYDRA_COUNTS[id]);
    return { root: rig.root, clips: animateHydra(rig, cueMs) };
  }
  const rig = buildSphinx(id as SphinxKind);
  return { root: rig.root, clips: animateSphinx(rig, cueMs) };
}

async function main() {
  const manifestEntries: Record<string, unknown>[] = [];
  for (const token of BESTIARIO_LOTE07_TOKENS) {
    const { root, clips } = buildLote07Model(token.id);
    const outPath = resolve(process.cwd(), "public", token.url.replace(/^\//, ""));
    await exportGlb(root, clips, outPath);
    const buf = readFileSync(outPath);
    const sha256 = createHash("sha256").update(buf).digest("hex");
    manifestEntries.push({
      id: token.id,
      label: token.label,
      size: token.size,
      url: token.url,
      targetHeight: token.targetHeight,
      impactCueMs: token.impactCueMs,
      bytes: buf.length,
      sha256,
      clips: clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(3)) })),
    });
    console.log(
      `Built ${token.id} (${token.size}) -> ${(buf.length / 1024).toFixed(1)} KB [${clips
        .map((c) => `${c.name}:${c.duration.toFixed(2)}s`)
        .join(", ")}]`,
    );
  }
  writeFileSync(
    resolve(process.cwd(), "assets/monsters/lote07/manifest.json"),
    `${JSON.stringify(manifestEntries, null, 2)}\n`,
  );
}

const isEntry = process.argv[1]?.endsWith("lote07/build.ts") || process.argv[1]?.endsWith("lote07\\build.ts");
if (isEntry) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
