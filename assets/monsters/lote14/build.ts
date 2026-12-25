import * as T from "three";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BESTIARIO_LOTE14_TOKENS } from "../../../lib/minis/bestiario-lote14";
import { exportGlb } from "../../../scripts/tokens/export";
import { animateBiped, buildBiped, type BipedConfig } from "../lote11/biped";
import { buildAndAnimateCentipede, type CentipedeConfig } from "./centipede";

const BIPED_CONFIGS: Record<string, BipedConfig> = {
  "hill-giant-dire-wereboar-hybrid-boar-form": {
    id: "hill-giant-dire-wereboar-hybrid-boar-form",
    scale: 1.56,
    headKind: "boar",
    build: "hulking",
    weaponRight: "club",
    offhandLeft: "none",
    tail: "boar",
    palette: {
      skin: 0x5c3828,
      fur: 0x543426,
      snout: 0x76503c,
      hair: 0x261814,
      tunic: 0x4e3222,
      armor: 0x6a4830,
      trim: 0x9c7e58,
      weapon: 0x6c4c2e,
      weaponTrim: 0x523820,
      eye: 0xff4422,
    },
  },
  "cloud-giant": {
    id: "cloud-giant",
    scale: 2.1,
    headKind: "giant",
    build: "bulky",
    weaponRight: "morningstar",
    offhandLeft: "none",
    tail: "none",
    cloak: true,
    palette: {
      skin: 0xa6bed2,
      hair: 0xe6eef6,
      tunic: 0xd8dce4,
      armor: 0x8ea8c6,
      trim: 0xebd068,
      weapon: 0xd4dde8,
      weaponTrim: 0xc29e44,
      eye: 0x72dcff,
      cloak: 0x7490b4,
    },
  },
  ettin: {
    id: "ettin",
    scale: 1.58,
    headKind: "ettin",
    build: "hulking",
    weaponRight: "morningstar",
    offhandLeft: "dagger",
    tail: "none",
    palette: {
      skin: 0x8c7060,
      hair: 0x2c201a,
      tunic: 0x4c3a2c,
      armor: 0x664e3a,
      trim: 0x9a8260,
      weapon: 0xa6b0ba,
      weaponTrim: 0x583c24,
      eye: 0xffa62a,
    },
  },
  "half-giant-1st-level-warrior": {
    id: "half-giant-1st-level-warrior",
    scale: 1.06,
    headKind: "giant",
    build: "bulky",
    weaponRight: "longsword",
    offhandLeft: "none",
    tail: "none",
    cloak: true,
    palette: {
      skin: 0xc28e64,
      hair: 0x36241a,
      tunic: 0x7a5634,
      armor: 0x9c7648,
      trim: 0xd8b458,
      weapon: 0xd6dee6,
      weaponTrim: 0xa88642,
      eye: 0xffcc44,
      cloak: 0x5c3e26,
    },
  },
  "ogre-4th-level-barbarian": {
    id: "ogre-4th-level-barbarian",
    scale: 1.5,
    headKind: "ogre",
    build: "hulking",
    weaponRight: "greataxe",
    offhandLeft: "none",
    tail: "none",
    palette: {
      skin: 0x988864,
      hair: 0x261e18,
      tunic: 0x682420,
      armor: 0x5c422c,
      trim: 0xc49c54,
      weapon: 0xc2cad2,
      weaponTrim: 0x543820,
      eye: 0xff5228,
    },
  },
  "ogre-mage": {
    id: "ogre-mage",
    scale: 1.54,
    headKind: "ogre",
    build: "bulky",
    weaponRight: "longsword",
    offhandLeft: "none",
    tail: "none",
    horns: true,
    cloak: true,
    palette: {
      skin: 0x3274a8,
      hair: 0x161a24,
      tunic: 0x7c1c24,
      armor: 0x98242c,
      trim: 0xebc446,
      weapon: 0xdce4ee,
      weaponTrim: 0xd8b040,
      eye: 0xffe448,
      cloak: 0x4c141c,
    },
  },
  "storm-giant": {
    id: "storm-giant",
    scale: 2.2,
    headKind: "giant",
    build: "bulky",
    weaponRight: "longsword",
    offhandLeft: "none",
    tail: "none",
    helmet: true,
    cloak: true,
    palette: {
      skin: 0x685c82,
      hair: 0x2e2842,
      tunic: 0x243a68,
      armor: 0x3a5a92,
      trim: 0xf0cc52,
      weapon: 0xcce8ff,
      weaponTrim: 0xe6be46,
      eye: 0x6ef6ff,
      cloak: 0x1c2c52,
    },
  },
  "troll-hunter-6th-level-ranger": {
    id: "troll-hunter-6th-level-ranger",
    scale: 1.52,
    headKind: "goblin",
    build: "hunched",
    weaponRight: "claw",
    offhandLeft: "claw",
    tail: "none",
    hood: true,
    cloak: true,
    palette: {
      skin: 0x4c6e3c,
      hair: 0x1e2c1a,
      tunic: 0x364a2a,
      armor: 0x54442e,
      trim: 0x8a724a,
      weapon: 0xe6e0cc,
      weaponTrim: 0x54442e,
      eye: 0xffd22a,
      cloak: 0x2c3c22,
    },
  },
};

const CENTIPEDE_CONFIGS: Record<string, CentipedeConfig> = {
  "monstrous-centipede-large": {
    id: "monstrous-centipede-large",
    scale: 1.15,
    chitin: 0x6a261e,
    plate: 0x9c482c,
    legs: 0x361814,
    eye: 0xffe033,
  },
  "monstrous-centipede-huge": {
    id: "monstrous-centipede-huge",
    scale: 1.58,
    chitin: 0x4e1c24,
    plate: 0xb67428,
    legs: 0x261216,
    eye: 0xff6222,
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

  for (const token of BESTIARIO_LOTE14_TOKENS) {
    let root: T.Group;
    let clips: T.AnimationClip[];
    const bipedCfg = BIPED_CONFIGS[token.id];
    if (bipedCfg) {
      const rig = buildBiped(bipedCfg);
      root = rig.root;
      clips = animateBiped(rig, token.impactCueMs ?? 520);
    } else {
      const built = buildAndAnimateCentipede(CENTIPEDE_CONFIGS[token.id], token.impactCueMs ?? 500);
      root = built.root;
      clips = built.clips;
    }

    const outPath = resolve(outDir, `${token.id}.glb`);
    await exportGlb(root, clips, outPath);

    const bytes = readFileSync(outPath);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    manifest.push({
      id: token.id,
      size: token.size,
      targetHeight: token.targetHeight,
      url: token.url,
      bytes: bytes.length,
      sha256,
      clips: clips.map((c) => ({ name: c.name, duration: Number(c.duration.toFixed(3)) })),
    });
    console.log(
      `Built ${token.id} (${token.size}) -> ${(bytes.length / 1024).toFixed(1)} KB [${clips.map((c) => `${c.name}:${c.duration.toFixed(2)}s`).join(", ")}]`,
    );
  }

  writeFileSync(resolve(process.cwd(), "assets/monsters/lote14/manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
