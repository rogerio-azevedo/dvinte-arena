import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { buildMephit } from "../lote26/mephit";
import { buildArrowhawk } from "./arrowhawk";
import { buildTojanida } from "./tojanida";
import { BESTIARIO_LOTE27_TOKENS } from "../../../lib/minis/bestiario-lote27";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote27/manifest.json");

type Builder = (impactCueMs: number) => { root: T.Group; clips: T.AnimationClip[] };

const BUILDERS: Record<string, Builder> = {
  "magma-mephit": (cue) =>
    buildMephit(cue, {
      element: "magma",
      skin: 0x382828,
      skinDark: 0x201718,
      wing: 0xb83714,
      wingEdge: 0x2b1d1c,
      accent: 0xff6214,
      eye: 0xfff052,
      hornStyle: "flame",
      bulky: true,
      roughness: 0.55,
    }),
  "ooze-mephit": (cue) =>
    buildMephit(cue, {
      element: "ooze",
      skin: 0x4b6938,
      skinDark: 0x2e4222,
      wing: 0x5d7c42,
      wingEdge: 0x354d26,
      accent: 0x8cd943,
      eye: 0xc2ff47,
      hornStyle: "drip",
      bulky: true,
      roughness: 0.16,
      metalness: 0.22,
    }),
  "salt-mephit": (cue) =>
    buildMephit(cue, {
      element: "salt",
      skin: 0xe6e2d5,
      skinDark: 0xbcb6a6,
      wing: 0xf4f2eb,
      wingEdge: 0xc7c2b4,
      accent: 0xffffff,
      eye: 0xffd266,
      hornStyle: "crystal",
      roughness: 0.45,
      metalness: 0.12,
    }),
  "steam-mephit": (cue) =>
    buildMephit(cue, {
      element: "steam",
      skin: 0xd6e6f0,
      skinDark: 0x9ab5c7,
      wing: 0xeef7fc,
      wingEdge: 0xaac4d6,
      accent: 0xff7733,
      eye: 0xff5a26,
      hornStyle: "swept",
      opacity: 0.78,
      roughness: 0.35,
    }),
  "water-mephit": (cue) =>
    buildMephit(cue, {
      element: "water",
      skin: 0x2c8bb5,
      skinDark: 0x1b5c7d,
      wing: 0x58bde3,
      wingEdge: 0x1f6b8f,
      accent: 0x85f2e9,
      eye: 0xa3fff7,
      hornStyle: "drip",
      opacity: 0.86,
      roughness: 0.14,
      metalness: 0.25,
    }),
  "juvenile-arrowhawk": (cue) =>
    buildArrowhawk(cue, {
      scale: 0.78,
      bodyCol: 0x2a8f9e,
      wingCol: 0x4dbbd1,
      trimCol: 0x1f5f7a,
      crestSize: 0.7,
    }),
  "adult-arrowhawk": (cue) =>
    buildArrowhawk(cue, {
      scale: 1.04,
      bodyCol: 0x1e7296,
      wingCol: 0x3ea4c9,
      trimCol: 0xd9b34a,
      crestSize: 1.05,
    }),
  "elder-arrowhawk": (cue) =>
    buildArrowhawk(cue, {
      scale: 1.56,
      bodyCol: 0x17527a,
      wingCol: 0x2e88bd,
      trimCol: 0xf0c954,
      crestSize: 1.45,
    }),
  "juvenile-tojanida": (cue) =>
    buildTojanida(cue, {
      scale: 0.72,
      shellCol: 0x2d7a78,
      ridgeCol: 0x4ca69e,
      skinCol: 0x5c9684,
      coralCol: 0xd97d5b,
    }),
  "adult-tojanida": (cue) =>
    buildTojanida(cue, {
      scale: 0.96,
      shellCol: 0x1e5c6b,
      ridgeCol: 0x3b8ea1,
      skinCol: 0x487d7d,
      coralCol: 0xe66a4e,
    }),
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
    : process.argv.includes("--arrowhawks") ? "-arrowhawk" : undefined;
  const previous: typeof manifest = family ? JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) : [];
  for (const token of BESTIARIO_LOTE27_TOKENS) {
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
