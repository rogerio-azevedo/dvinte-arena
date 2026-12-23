import type { MonsterToken } from "./monster-tokens";

// The showcase uses the first member (Large). The board scales each canonical
// sheet independently, including Small, Huge and Colossal members.
function creature(
  id: string,
  label: string,
  impactCueMs: number,
  monsterIds: string[] = [id],
  scale = 1,
): MonsterToken {
  return {
    id,
    label,
    url: `/minis/tokens/monsters/${id}.glb`,
    kind: "embedded",
    size: "large",
    footprintLabel: "Grande · 2×2",
    scale,
    targetHeight: 1.5 * scale,
    attack: "melee",
    clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
    attackClips: { natural: "Attack", melee: "Attack" },
    impactCueMs,
    monsterIds,
  };
}
function elemental(family: string, name: string, ms: number) {
  const id = family + "-elemental";
  return creature(
    id,
    name,
    ms,
    ["large", "small", "medium", "huge", "greater", "elder", "primal"].map(
      (rank) => id + "-" + rank,
    ),
  );
}
export const FORGE_TOKENS: MonsterToken[] = [
  creature("shield-guardian", "Guardião de escudo", 550),
  creature(
    "astral-construct",
    "Construto astral",
    400,
    [5, 1, 2, 3, 4, 6, 7, 8, 9].map(
      (n) =>
        n +
        ({ 1: "st", 2: "nd", 3: "rd" }[n] ?? "th") +
        "-level-astral-construct",
    ),
  ),
  creature(
    "stone-golem",
    "Golem de pedra",
    710,
    ["stone-golem", "greater-stone-golem"],
    1.06,
  ),
  creature("iron-golem", "Golem de ferro", 650, ["iron-golem"], 1.12),
  elemental("fire", "Elemental do fogo", 360),
  elemental("water", "Elemental da água", 500),
  elemental("air", "Elemental do ar", 340),
  elemental("earth", "Elemental da terra", 660),
];
