import type { MonsterToken } from "./monster-tokens";

function beast(
  id: string,
  label: string,
  size: "large" | "huge",
  targetHeight: number,
  impactCueMs: number,
  embeddedFlight = false,
): MonsterToken {
  const huge = size === "huge";
  return {
    id,
    label,
    url: `/minis/tokens/monsters/${id}.glb`,
    monsterIds: [id],
    kind: "embedded",
    size,
    footprintLabel: huge ? "Enorme · 3×3" : "Grande · 2×2",
    previewYaw: id === "five-headed-hydra" || id === "chimera" ? -1.02 : -0.49,
    targetHeight,
    scale: targetHeight / (huge ? 2.15 : 1.5),
    attack: "melee",
    clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
    attackClips:
      id === "five-headed-hydra"
        ? {
            melee: "Attack",
            meleeVariants: [
              "Attack_Head1",
              "Attack_Head5",
              "Attack_Head2",
              "Attack_Head4",
            ],
          }
        : { melee: "Attack", natural: "Attack" },
    impactCueMs,
    ...(embeddedFlight ? { embeddedFlight: true } : {}),
  };
}
export const LEGENDARY_BEASTS: MonsterToken[] = [
  beast("five-headed-hydra", "Hidra de cinco cabeças", "huge", 2.15, 520),
  beast("chimera", "Quimera", "large", 1.56, 465, true),
  beast("wyvern", "Viverna", "large", 1.57, 590, true),
  beast("bulette", "Bulette", "huge", 1.64, 640),
];
