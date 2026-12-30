import { scorpion } from "../artropodes/scorpion";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BESTIARIO_LOTE15_TOKENS } from "../../../lib/minis/bestiario-lote15";
import { exportGlb } from "../../../scripts/tokens/export";
import { buildAndAnimateCentipede, type CentipedeConfig } from "../lote14/centipede";

interface ScorpionConfig {
  id: string;
  scale: number;
  chitin: number;
  plate: number;
  claws: number;
  stinger: number;
  eye: number;
}

const CENTIPEDES: Record<string, CentipedeConfig> = {
  "monstrous-centipede-gargantuan": {
    id: "monstrous-centipede-gargantuan",
    scale: 2.08,
    chitin: 0x241c20,
    plate: 0xc24822,
    legs: 0x161214,
    eye: 0xffb822,
  },
  "monstrous-centipede-colossal": {
    id: "monstrous-centipede-colossal",
    scale: 2.75,
    chitin: 0x2a1834,
    plate: 0xdca432,
    legs: 0x1a1020,
    eye: 0xff4433,
  },
};

const SCORPIONS: Record<string, ScorpionConfig> = {
  "monstrous-scorpion-medium": {
    id: "monstrous-scorpion-medium",
    scale: 0.86,
    chitin: 0x7c4624,
    plate: 0xb47434,
    claws: 0x5c2e16,
    stinger: 0xffe044,
    eye: 0xff5222,
  },
  "monstrous-scorpion-large": {
    id: "monstrous-scorpion-large",
    scale: 1.32,
    chitin: 0x58341c,
    plate: 0x9c6628,
    claws: 0x3e2212,
    stinger: 0xffb822,
    eye: 0xff4422,
  },
  "monstrous-scorpion-huge": {
    id: "monstrous-scorpion-huge",
    scale: 1.82,
    chitin: 0x3c1c1c,
    plate: 0xb68638,
    claws: 0x5c221e,
    stinger: 0xff6222,
    eye: 0xffd02a,
  },
  "monstrous-scorpion-gargantuan": {
    id: "monstrous-scorpion-gargantuan",
    scale: 2.4,
    chitin: 0x222024,
    plate: 0xd67c22,
    claws: 0x36241c,
    stinger: 0x58ff66,
    eye: 0xffa622,
  },
  "monstrous-scorpion-colossal": {
    id: "monstrous-scorpion-colossal",
    scale: 3.12,
    chitin: 0x1c1418,
    plate: 0xaa2420,
    claws: 0x2e1818,
    stinger: 0xff3822,
    eye: 0xffe433,
  },
};

async function main() {
  const outDir = resolve(process.cwd(), "public/minis/tokens/monsters");
  const manifest: {
    id: string;
    size: string;
    targetHeight: number;
    url: string;
    bytes: number;
    sha256: string;
    clips: { name: string; duration: number }[];
  }[] = [];

  for (const token of BESTIARIO_LOTE15_TOKENS) {
    if (token.id.startsWith("monstrous-spider-")) {
      const { buildSpider } = await import("../batch5/scripts/build-predadora-da-floresta.mjs");
      const { id, label, size, targetHeight, url } = token;
      const { meta, verts } = await buildSpider({
        id, label, monsterIds: [id], large: true, targetHeight, cue: token.impactCueMs,
      });
      writeFileSync(resolve(outDir, id + ".glb"), verts);
      manifest.push({
        id, size, targetHeight, url, bytes: verts.length, sha256: meta.sha256,
        clips: meta.clips.map(([name, duration]: [string, number]) => ({ name, duration })),
      });
      continue;
    }
    const built = CENTIPEDES[token.id]
      ? buildAndAnimateCentipede(CENTIPEDES[token.id], token.impactCueMs ?? 580)
      : scorpion(SCORPIONS[token.id], token.impactCueMs ?? 520);

    const outPath = resolve(outDir, `${token.id}.glb`);
    await exportGlb(built.root, built.clips, outPath);

    const bytes = readFileSync(outPath);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    manifest.push({
      id: token.id,
      size: token.size,
      targetHeight: token.targetHeight,
      url: token.url,
      bytes: bytes.length,
      sha256,
      clips: built.clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(3)) })),
    });
    console.log(
      `Built ${token.id} (${token.size}) -> ${(bytes.length / 1024).toFixed(1)} KB [${built.clips.map((c) => `${c.name}:${c.duration.toFixed(2)}s`).join(", ")}]`,
    );
  }

  writeFileSync(resolve(process.cwd(), "assets/monsters/lote15/manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
