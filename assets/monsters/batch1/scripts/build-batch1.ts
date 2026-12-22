import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as THREE from "three";
import { exportGlb, loadKaykitClipLibrary } from "./lib/clips";
import { GLB_OUT_DIR, PROD_ROOT } from "./lib/paths";
import { buildAranhaGigante } from "./monsters/aranha-gigante";
import { buildCarnical } from "./monsters/carnical";
import { buildHobgoblinCapataz, type BuiltMonster } from "./monsters/hobgoblin-capataz";

export interface ManifestEntry {
  id: string;
  name: string;
  file: string;
  size: "small" | "medium" | "large";
  footprint: string;
  targetHeight: number;
  boardScale: number;
  attackClip: string;
  impactCueMs: number;
  clips: Record<string, string>;
  clipDurations: Record<string, number>;
  rawDimensions: { x: number; y: number; z: number; minY: number };
  triangles: number;
  meshes: number;
  bytes: number;
  notes: string;
}

async function main(): Promise<void> {
  mkdirSync(GLB_OUT_DIR, { recursive: true });
  const library = await loadKaykitClipLibrary();

  const batch1: BuiltMonster[] = [
    buildHobgoblinCapataz(library),
    buildCarnical(library),
    buildAranhaGigante(),
  ];

  const manifest: ManifestEntry[] = [];

  for (const monster of batch1) {
    monster.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(monster.root);
    const size = box.getSize(new THREE.Vector3());

    const outPath = resolve(GLB_OUT_DIR, monster.fileName);
    const { bytes, triangles, meshes } = await exportGlb(monster.root, monster.clips, outPath);

    const clipDurations: Record<string, number> = {};
    for (const c of monster.clips) clipDurations[c.name] = Number(c.duration.toFixed(3));

    manifest.push({
      id: monster.id,
      name: monster.name,
      file: `glbs/${monster.fileName}`,
      size: monster.spec.size,
      footprint: monster.spec.footprint,
      targetHeight: monster.spec.targetHeight,
      boardScale: monster.spec.boardScale,
      attackClip: monster.spec.attackClip,
      impactCueMs: monster.spec.impactCueMs,
      clips: monster.spec.clips,
      clipDurations,
      rawDimensions: {
        x: Number(size.x.toFixed(3)),
        y: Number(size.y.toFixed(3)),
        z: Number(size.z.toFixed(3)),
        minY: Number(box.min.y.toFixed(4)),
      },
      triangles,
      meshes,
      bytes,
      notes: monster.spec.notes,
    });

    console.log(
      `${monster.fileName.padEnd(24)} | ${(bytes / 1024).toFixed(0).padStart(4)} KB | ` +
        `${String(triangles).padStart(5)} tris | ${String(meshes).padStart(3)} meshes | ` +
        `dim=(${size.x.toFixed(2)}×${size.y.toFixed(2)}×${size.z.toFixed(2)}) | minY=${box.min.y.toFixed(4)} | ` +
        `clips=[${monster.clips.map((c) => `${c.name}:${c.duration.toFixed(2)}s`).join(", ")}]`,
    );
  }

  writeFileSync(
    resolve(PROD_ROOT, "batch1-manifest.json"),
    JSON.stringify({ batch: "Lote 1 — Capítulos 2, 4 e 6", models: manifest }, null, 2),
    "utf8",
  );
  console.log(`\nManifest salvo em ${resolve(PROD_ROOT, "batch1-manifest.json")}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
