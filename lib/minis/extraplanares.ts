import type { MonsterToken } from "./monster-tokens";

const MONSTER_TOKENS_DIR = "/minis/tokens/monsters";
const BASE_CLIPS = { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" };

export const CAO_INFERNAL_TOKEN: MonsterToken = {
  id: "cao-infernal",
  label: "Cão Infernal",
  displayName: "Cão Infernal",
  url: `${MONSTER_TOKENS_DIR}/cao-infernal.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1 (quadrúpede)",
  scale: 0.74 / 0.9,
  targetHeight: 0.74,
  previewYaw: -0.52,
  attack: "melee",
  clips: BASE_CLIPS,
  attackClips: {
    melee: "Attack",
    natural: "Attack",
    ranged: "Dragon_Breath",
    spell: "Dragon_Breath",
  },
  impactCueMs: 426,
  breathVisual: "fire",
  breathReleaseMs: 480,
  spellReleaseMs: 480,
  projectileSocket: "Spell_Origin",
  walkTimeScale: 1.18,
  monsterIds: ["hellhound"],
  notes:
    "Quadrúpede negro-obsidiana com brasas discretas no dorso e garganta, distinto dos lobos existentes. Ataque principal de mordida flamejante (Attack) e sopro ígneo em cone (Dragon_Breath via Spell_Origin) coerentes com a ficha executável (hellhound-breath, 2d6 fogo, Ref CD 13).",
};

export const BARGHEST_TOKEN: MonsterToken = {
  id: "barghest",
  label: "Barghest",
  displayName: "Barghest",
  url: `${MONSTER_TOKENS_DIR}/barghest.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1 (quadrúpede · Grande 2×2 no Barghest maior)",
  scale: 0.81 / 0.9,
  targetHeight: 0.81,
  previewYaw: -0.54,
  attack: "melee",
  clips: BASE_CLIPS,
  attackClips: { melee: "Attack", natural: "Attack" },
  impactCueMs: 432,
  walkTimeScale: 1.12,
  monsterIds: ["barghest", "greater-barghest"],
  notes:
    "Fera lupina sobrenatural azul-acinzentada com juba eriçada, mandíbula pesada com presas salientes e patas dianteiras garras-mão distintas dos lobos e do Worg. Bote e mordida conforme as fichas do Barghest (Médio 1×1, ND 4) e Barghest maior (Grande 2×2, ND 5). Garras secundárias, poderes similares a magia, devorar e mudar de forma não estão simulados.",
};

export const DIABO_DAS_CORRENTES_TOKEN: MonsterToken = {
  id: "diabo-das-correntes",
  label: "Diabo das Correntes",
  displayName: "Diabo das Correntes",
  url: `${MONSTER_TOKENS_DIR}/diabo-das-correntes.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 1.08 / 0.9,
  targetHeight: 1.08,
  previewYaw: -0.52,
  attack: "melee",
  clips: BASE_CLIPS,
  attackClips: { melee: "Attack" },
  impactCueMs: 444,
  heavyImpactShake: 0.25,
  walkTimeScale: 1.12,
  monsterIds: ["chain-devil"],
  notes:
    "Humanoide infernal envolto em elos forjados com corrente farpada articulada em 4 segmentos e impacto seco de chicotada conforme a ficha (chain, 2d4). Correntes dançantes, olhar perturbador, regeneração e agarrão não estão simulados.",
};

export const VROCK_TOKEN: MonsterToken = {
  id: "vrock",
  label: "Vrock",
  displayName: "Vrock",
  url: `${MONSTER_TOKENS_DIR}/vrock.glb`,
  kind: "embedded",
  size: "large",
  footprintLabel: "Grande · 2×2 (movimento alado visual)",
  scale: 1.78 / 1.5,
  targetHeight: 1.78,
  previewYaw: -0.58,
  embeddedFlight: true,
  attack: "melee",
  clips: BASE_CLIPS,
  attackClips: { melee: "Attack", natural: "Attack", claw: "Attack" },
  impactCueMs: 461,
  heavyImpactShake: 0.35,
  walkTimeScale: 1.08,
  monsterIds: ["vrock"],
  notes:
    "Demônio aviano abutre com asas emplumadas articuladas, colar de plumas e braços longos com garras negras; batida de asas visual no Walk e rasgo de garras no Attack conforme a ficha (claw, 2d6, alcance 3 m). Regras de voo, esporos, guincho atordoante, dança da ruína e invocação não estão simulados.",
};

export const EXTRAPLANARES_TOKENS: MonsterToken[] = [
  CAO_INFERNAL_TOKEN,
  BARGHEST_TOKEN,
  DIABO_DAS_CORRENTES_TOKEN,
  VROCK_TOKEN,
];
