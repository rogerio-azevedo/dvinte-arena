import type { MonsterToken } from "./monster-tokens";

function model(
  id: string,
  label: string,
  height: number,
  impactCueMs: number,
): MonsterToken {
  const huge = id === "aboleth";
  return {
    id,
    label,
    kind: "embedded",
    url: `/minis/tokens/monsters/${id}.glb`,
    monsterIds: [id],
    size: huge ? "huge" : "large",
    footprintLabel: huge ? "Enorme · 3×3" : "Grande · 2×2",
    targetHeight: height,
    scale: height / (huge ? 2.15 : 1.5),
    previewYaw: huge ? -0.75 : -0.84,
    attack: "melee",
    clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
    attackClips: { melee: "Attack", natural: "Attack" },
    impactCueMs,
  };
}
export const ABERRATIONS: MonsterToken[] = [
  {
    ...model("aboleth", "Abolete", 1.51, 530),
    attackClips: {
      melee: "Attack",
      natural: "Attack",
      meleeVariants: ["Tentacle_2", "Tentacle_3", "Tentacle_4"],
    },
    notes:
      "Um tentáculo por golpe. Nado visual, sem controle mental, poderes psiônicos ou efeitos de muco.",
  },
  {
    ...model("chuul", "Chuul", 1.49, 510),
    attackClips: {
      melee: "Attack",
      natural: "Attack",
      meleeVariants: ["Claw_Right"],
      byId: { "claw-left": "Attack", "claw-right": "Claw_Right" },
    },
    notes:
      "Pinças alternadas. A paralisia dos tentáculos bucais não é simulada.",
  },
  {
    ...model("otyugh", "Otyugh", 1.47, 555),
    attackClips: {
      melee: "Attack",
      natural: "Attack",
      meleeVariants: ["Tentacle_Right"],
      byId: {
        "tentacle-left": "Attack",
        "tentacle-right": "Tentacle_Right",
        bite: "Otyugh_Bite",
      },
    },
    notes: "Dois tentáculos espinhosos e mordida. A doença não é simulada.",
  },
  {
    ...model("roper", "Enlaçador", 1.72, 580),
    attackClips: { melee: "Attack", rangedContact: "Attack" },
    notes:
      "A ficha executável usa toque à distância. Extensão dos filamentos e mordida só para inspeção. Sem arrasto ou enfraquecimento.",
  },
];
