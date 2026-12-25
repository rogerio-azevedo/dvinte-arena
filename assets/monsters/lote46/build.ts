import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as T from "three";
import { exportGlb } from "../../../scripts/tokens/export";
import { sculpt, joint } from "../forja/sculpt";
import { optimizeBipedGeometry } from "../lote11/biped";
import { bakeUndeadClips } from "../lote17/undead";
import { BESTIARIO_LOTE46_TOKENS } from "../../../lib/minis/bestiario-lote46";
import { buildEpicDragon } from "./epic-dragon";

const OUT_DIR = resolve(process.cwd(), "public/minis/tokens/monsters");
const MANIFEST_PATH = resolve(process.cwd(), "assets/monsters/lote46/manifest.json");
const { sin, cos, PI } = Math;
const smooth = (v: number) => T.MathUtils.smoothstep(v, 0, 1);
const bell = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / (b - a)) * smooth((c - t) / (c - b));

function groundRootBox(root: T.Group, lift = 0) {
  root.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(root);
  if (Number.isFinite(box.min.y)) {
    const dy = lift - box.min.y;
    for (const c of root.children) c.position.y += dy;
  }
}

// 1. RUIN SWARM — Tiny CR 23 devouring vortex cloud of 28 tiny obsidian-crimson winged scarab-locusts in 3 counter-rotating rings!
function buildRuinSwarm(impactCueMs: number) {
  const { rock, lit, finish } = sculpt();
  const chitin = 0x1c1418;
  const wing = 0x8f2428;
  const ochre = 0xb8742c;
  const eye = lit(0xff5228);

  const root = new T.Group();
  root.name = "Root";
  const body = joint(root, "Body", [0, 0.34, 0]);

  const rings = [
    { y: -0.14, r: 0.34, count: 10, dir: 1 },
    { y: 0.06, r: 0.28, count: 10, dir: -1 },
    { y: 0.24, r: 0.2, count: 8, dir: 1 },
  ].map((cfg, ri) => {
    const rg = joint(body, `SwarmRing${ri}`, [0, cfg.y, 0]);
    for (let i = 0; i < cfg.count; i++) {
      const a = (i / cfg.count) * PI * 2 + ri * 0.4;
      const rad = cfg.r * (0.78 + (i % 3) * 0.14);
      const bx = cos(a) * rad;
      const bz = sin(a) * rad;
      const by = ((i % 2) * 2 - 1) * 0.055;
      rock(rg, i % 3 === 0 ? ochre : chitin, [bx, by, bz], [0.036, 0.022, 0.052], [0, -a, 0], false);
      rock(rg, wing, [bx, by + 0.018, bz], [0.075, 0.008, 0.024], [0, -a, 0.22], false);
      if (i % 2 === 0) rock(rg, eye, [bx, by + 0.006, bz + 0.025], [0.014, 0.014, 0.014], [0, 0, 0], false);
    }
    return { ...cfg, rg };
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

    body.position.set(0, 0.34 * (1 - 0.58 * fall), strike * 0.42 - load * 0.14 - flinch * 0.1);
    body.rotation.set(strike * 0.18 - load * 0.14 - flinch * 0.2, 0, 0);
    body.scale.set(1 + 0.18 * fall, 1 - 0.74 * fall, 1 + 0.18 * fall);
    for (const r of rings) {
      r.rg.rotation.y = r.dir * (u + strike * 2.2 + (walk ? u : 0));
      r.rg.position.y = r.y * (1 - 0.65 * fall) + (idle || walk ? sin(u * 2 + r.dir) * 0.025 : 0);
    }
    const lift = idle ? (1 - cos(u)) * 0.05 : walk ? 0.16 + sin(u * 2) * 0.05 : attack ? strike * 0.08 : 0;
    groundRootBox(root, lift);
  }

  return {
    root,
    clips: bakeUndeadClips(root, pose, {
      Idle: 1.9,
      Walk: 0.9,
      Attack: Number(Math.max(0.86, (impactCueMs / 1000) * 2).toFixed(3)),
      Hit: 0.55,
      Death: 1.1,
    }),
  };
}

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
        ? buildRuinSwarm(cue)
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
