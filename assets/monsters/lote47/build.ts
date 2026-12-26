import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { exportGlb } from "../../../scripts/tokens/export";
import { BESTIARIO_LOTE47_TOKENS } from "../../../lib/minis/bestiario-lote47";
import { buildEpicDragon, type EpicDragonFamily } from "../lote46/epic-dragon";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote47/manifest.json");

const CONFIGS: Record<string, { family: EpicDragonFamily; tier: number }> = {
  "force-dragon-young": { family: "force", tier: 2 },
  "force-dragon-young-adult": { family: "force", tier: 4 },
  "prismatic-dragon-very-young": { family: "prismatic", tier: 1 },
  "prismatic-dragon-juvenile": { family: "prismatic", tier: 3 },
  "prismatic-dragon-adult": { family: "prismatic", tier: 5 },
  "prismatic-dragon-mature-adult": { family: "prismatic", tier: 6 },
  "prismatic-dragon-old": { family: "prismatic", tier: 7 },
  "prismatic-dragon-very-old": { family: "prismatic", tier: 8 },
  "prismatic-dragon-ancient": { family: "prismatic", tier: 9 },
  "prismatic-dragon-great-wyrm": { family: "prismatic", tier: 11 },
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

  for (const token of BESTIARIO_LOTE47_TOKENS) {
    const cfg = CONFIGS[token.id];
    if (!cfg) throw new Error(`Missing config for ${token.id}`);
    const { root, clips } = buildEpicDragon({ ...cfg, impactCueMs: token.impactCueMs ?? 555 });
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
