import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import * as THREE from "three";
import { dressArqueiro } from "./classes/arqueiro";
import { dressClerigo } from "./classes/clerigo";
import { dressGuerreiro } from "./classes/guerreiro";
import { dressLadino } from "./classes/ladino";
import { dressMago } from "./classes/mago";
import {
  addPositionTrack,
  addRotationTrack,
  loadKaykitClipLibrary,
  pickClips,
  renameClip,
} from "./clips";
import { exportGlb } from "./export";
import { createKaykitRig } from "./rig";

const OUT = resolve("public/minis/tokens/heroes");

const BASE_CLIPS = ["Idle_A", "Walking_A", "Hit_A", "Death_A", "Dodge_Backward"];

interface TokenJob {
  id: string;
  dress: (rig: THREE.Object3D) => void;
  clips: string[];
  extras?: (clips: THREE.AnimationClip[]) => void;
}

function capeIdle(clips: THREE.AnimationClip[]): void {
  const idle = clips.find((clip) => clip.name === "Idle_A");
  if (!idle) return;
  addRotationTrack(
    idle,
    "Cape_Sway",
    [0, idle.duration / 2, idle.duration],
    [
      [0.04, 0, 0],
      [-0.06, 0.03, 0],
      [0.04, 0, 0],
    ],
  );
}

function bookBob(clips: THREE.AnimationClip[]): void {
  const idle = clips.find((clip) => clip.name === "Idle_A");
  if (!idle) return;
  addPositionTrack(
    idle,
    "Grimorio",
    [0, idle.duration / 2, idle.duration],
    [
      [0.2, 0.08, 0.12],
      [0.2, 0.12, 0.12],
      [0.2, 0.08, 0.12],
    ],
  );
}

function bowString(clips: THREE.AnimationClip[]): void {
  for (const name of ["Ranged_Bow_Draw", "Ranged_Bow_Release"]) {
    const clip = clips.find((item) => item.name === name);
    if (!clip) continue;
    addPositionTrack(
      clip,
      "BowString",
      [0, clip.duration * 0.45, clip.duration],
      [
        [0.02, 0.12, 0],
        [-0.08, 0.12, 0],
        [0.02, 0.12, 0],
      ],
    );
  }
}

const JOBS: TokenJob[] = [
  {
    id: "dvinte-guerreiro",
    dress: dressGuerreiro,
    clips: [
      ...BASE_CLIPS,
      "Melee_1H_Attack_Slice_Horizontal",
      "Melee_1H_Attack_Chop",
      "Melee_1H_Attack_Stab",
      "Melee_2H_Attack_Chop",
      "Ranged_Bow_Release",
      "Ranged_2H_Shoot",
    ],
  },
  {
    id: "dvinte-clerigo",
    dress: dressClerigo,
    clips: [
      ...BASE_CLIPS,
      "Melee_1H_Attack_Chop",
      "Melee_1H_Attack_Slice_Horizontal",
      "Melee_1H_Attack_Stab",
      "Ranged_Magic_Shoot",
    ],
  },
  {
    id: "dvinte-ladino",
    dress: dressLadino,
    clips: [
      ...BASE_CLIPS,
      "Melee_1H_Attack_Stab",
      "Melee_Dualwield_Attack_Slice",
      "Melee_1H_Attack_Slice_Horizontal",
      "Ranged_Bow_Release",
      "Ranged_2H_Shoot",
    ],
  },
  {
    id: "dvinte-mago",
    dress: dressMago,
    clips: [...BASE_CLIPS, "Melee_2H_Attack_Chop", "Ranged_Magic_Shoot"],
    extras: (clips) => {
      capeIdle(clips);
      bookBob(clips);
      const shoot = clips.find((clip) => clip.name === "Ranged_Magic_Shoot");
      if (shoot) clips.push(renameClip(shoot, "Spell_Cast"));
    },
  },
  {
    id: "dvinte-arqueiro",
    dress: dressArqueiro,
    clips: [
      ...BASE_CLIPS,
      "Melee_1H_Attack_Stab",
      "Ranged_Bow_Draw",
      "Ranged_Bow_Release",
      "Ranged_2H_Shoot",
    ],
    extras: (clips) => {
      capeIdle(clips);
      bowString(clips);
    },
  },
];

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const library = await loadKaykitClipLibrary();
  for (const job of JOBS) {
    const rig = createKaykitRig();
    const root = new THREE.Group();
    root.name = job.id;
    root.add(rig);
    job.dress(rig);
    const clips = pickClips(library, job.clips);
    job.extras?.(clips);
    const path = resolve(OUT, `${job.id}.glb`);
    const bytes = await exportGlb(root, clips, path);
    console.log(`${job.id}: ${(bytes / 1024).toFixed(0)} KB`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
