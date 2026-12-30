import { buildColony } from "../enxames/swarm";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { exportGlb } from "../../../scripts/tokens/export";
import { BESTIARIO_LOTE46_TOKENS } from "../../../lib/minis/bestiario-lote46";
import { buildEpicDragon } from "./epic-dragon";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote46/manifest.json");

const FORCE_TIERS: Record<string, number> = {
  "force-dragon-very-young": 1,
  "force-dragon-juvenile": 3,
  "force-dragon-adult": 5,
  "force-dragon-mature-adult": 6,
  "force-dragon-old": 7,
  "force-dragon-very-old": 8,
  "force-dragon-ancient": 9,
  "force-dragon-wyrm": 10,
  "force-dragon-great-wyrm": 11,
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

  for (const token of BESTIARIO_LOTE46_TOKENS) {
    const cue = token.impactCueMs ?? 545;
    const { root, clips } =
      token.id === "ruin-swarm"
        ? buildColony("ruin-swarm", cue)
        : buildEpicDragon({ family: "force", tier: FORCE_TIERS[token.id], impactCueMs: cue });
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
