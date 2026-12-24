import type { MonsterToken } from "./monster-tokens";

function giant(
  id: string,
  label: string,
  height: number,
  impactCueMs: number,
  weapon: string,
): MonsterToken {
  return {
    id,
    label,
    monsterIds: [id],
    kind: "embedded",
    url: `/minis/tokens/monsters/${id}.glb`,
    size: "large",
    footprintLabel: "Grande · 2×2",
    scale: height / 1.5,
    targetHeight: height,
    previewYaw: -0.62,
    clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
    attack: "melee",
    attackClips: { melee: "Attack" },
    impactCueMs,
    heavyImpactShake: 0.28,
    notes: weapon + " A ficha executável só oferece ataque corpo a corpo.",
  };
}
export const GIANTS = [
  giant(
    "hill-giant",
    "Gigante das colinas",
    1.62,
    660,
    "Pancada vertical de clava.",
  ),
  giant(
    "stone-giant",
    "Gigante da pedra",
    1.84,
    590,
    "Varredura com clava pétrea.",
  ),
  giant(
    "frost-giant",
    "Gigante do gelo",
    1.87,
    620,
    "Machadada diagonal com as duas mãos.",
  ),
  giant("fire-giant", "Gigante do fogo", 1.76, 540, "Corte de espada grande."),
];
