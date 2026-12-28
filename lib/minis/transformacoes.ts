import type { MonsterToken } from "./monster-tokens";

// Visual selectors only. A form and its companion must not share the same miniId.
function shape(
  id: string,
  label: string,
  height: number,
  troll = false,
): MonsterToken {
  return {
    id,
    label,
    kind: "embedded",
    artOnly: true,
    monsterIds: [],
    url: `/minis/tokens/monsters/${id}.glb`,
    size: troll ? "large" : "medium",
    footprintLabel: troll ? "Grande · 2×2" : "Médio · 1×1",
    targetHeight: height,
    scale: height / (troll ? 1.5 : 0.9),
    previewYaw: troll ? -0.56 : -0.93,
    clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
    attack: "melee",
    attackClips: {
      melee: "Attack",
      natural: "Attack",
      claw: "Attack",
      ...(!troll ? { tail: "Tail" } : {}),
      byId: {
        "claw-right": "Attack",
        "claw-left": "Claw_Left",
        bite: "Bite",
        ...(troll ? (id === "war-troll" ? {} : { rend: "Rend" }) : { tail: "Tail", rake: "Rake" }),
      },
    },
    impactCueMs: troll ? 570 : 380,
    notes: id === "war-troll"
      ? "Troll de Guerra original, pele oliva, ombreiras decorativas e mãos livres."
      : troll
      ? "Modelo de transformação independente do Troll das Ruínas."
      : "Modelo bípede com garras, mordida, cauda e rasgo. Sem efeitos de regras.",
  };
}
export const TRANSFORMATION_TOKENS = [
  shape("fleshraker", "Fleshraker", 0.88),
  shape("fleshraker-dino", "Dino Sauro", 0.83),
  shape("cave-troll", "Troll das Cavernas", 1.69, true),
  shape("war-troll", "Troll de Guerra", 1.83, true),
];
