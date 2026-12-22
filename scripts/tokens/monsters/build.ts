import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import * as THREE from "three";
import { exportGlb } from "../export";
import { createRedDragonClips, createRedDragonModel } from "./dragao-vermelho";

const OUT = resolve("public/minis/tokens/monsters");

interface MonsterJob {
  id: string;
  build: () => THREE.Group;
  clips: () => THREE.AnimationClip[];
}

const JOBS: MonsterJob[] = [
  {
    id: "dragao-vermelho",
    build: createRedDragonModel,
    clips: createRedDragonClips,
  },
];

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  for (const job of JOBS) {
    const model = job.build();
    const clips = job.clips();
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const path = resolve(OUT, `${job.id}.glb`);
    const bytes = await exportGlb(model, clips, path);
    console.log(
      `${job.id}: ${(bytes / 1024).toFixed(0)} KB | ${clips.length} clipes | ` +
        `dim=(${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)}) | ` +
        `minY=${box.min.y.toFixed(3)}`,
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
