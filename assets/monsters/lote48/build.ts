import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { exportGlb } from "../../../scripts/tokens/export";
import { BESTIARIO_LOTE48_TOKENS } from "../../../lib/minis/bestiario-lote48";
import { buildEpicDragon } from "../lote46/epic-dragon";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote48/manifest.json");

const TIERS: Record<string, number> = {
  "prismatic-dragon-wyrmling": 0,
  "prismatic-dragon-young": 2,
  "prismatic-dragon-young-adult": 4,
  "prismatic-dragon-wyrm": 10,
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

  for (const token of BESTIARIO_LOTE48_TOKENS) {
    const tier = TIERS[token.id];
    if (tier === undefined) throw new Error(`Missing tier for ${token.id}`);
    const { root, clips } = buildEpicDragon({ family: "prismatic", tier, impactCueMs: token.impactCueMs ?? 545 });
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
