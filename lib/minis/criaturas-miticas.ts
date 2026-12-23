import type { MonsterToken } from "./monster-tokens";

const MONSTER_TOKENS_DIR = "/minis/tokens/monsters";
const BASE_CLIPS = { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" };

export const CORUJA_URSO_TOKEN: MonsterToken = {
  id: "coruja-urso",
  label: "Coruja-urso",
  displayName: "Coruja-urso",
  url: `${MONSTER_TOKENS_DIR}/coruja-urso.glb`,
  kind: "embedded",
  size: "large",
  footprintLabel: "Grande · 2×2",
  scale: 1.66 / 1.5,
  targetHeight: 1.66,
  attack: "melee",
  clips: BASE_CLIPS,
  attackClips: { melee: "Attack", natural: "Attack", claw: "Attack" },
  impactCueMs: 441,
  heavyImpactShake: 0.35,
  walkTimeScale: 1.12,
  monsterIds: ["owlbear"],
  notes:
    "Tronco pesado de urso, manto de plumas e cabeça de coruja com bico curvo; golpe principal de garras. Mordida secundária, Agarrar Melhorado e Faro da ficha SRD não estão simulados.",
};

export const HARPIA_TOKEN: MonsterToken = {
  id: "harpia",
  label: "Harpia",
  displayName: "Harpia",
  url: `${MONSTER_TOKENS_DIR}/harpia.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1 (voo visual)",
  scale: 1.04 / 0.9,
  targetHeight: 1.04,
  embeddedFlight: true,
  attack: "melee",
  clips: BASE_CLIPS,
  attackClips: { melee: "Attack" },
  impactCueMs: 424,
  walkTimeScale: 1.05,
  monsterIds: ["harpy"],
  notes:
    "Silhueta humanoide alada com garras de ave e clava nodosa conforme a ficha; voo/hover visual no clipe Walk sem alterar regras. Garras secundárias e Canto Cativante não estão simulados.",
};

export const MEDUSA_TOKEN: MonsterToken = {
  id: "medusa",
  label: "Medusa",
  displayName: "Medusa",
  url: `${MONSTER_TOKENS_DIR}/medusa.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1 (à distância)",
  scale: 1.02 / 0.9,
  targetHeight: 1.02,
  attack: "bow",
  clips: BASE_CLIPS,
  attackClips: { melee: "Attack", ranged: "Attack" },
  projectileSocket: "Arrow_Origin",
  projectileReleaseMs: 565,
  walkTimeScale: 1.15,
  monsterIds: ["medusa"],
  notes:
    "Sete serpentes articuladas na cabeça e arco curto com flecha lançada do socket Arrow_Origin conforme a ficha executável. Olhar Petrificante, veneno, adaga e mordida das serpentes não estão simulados.",
};

export const MONTE_AMBULANTE_TOKEN: MonsterToken = {
  id: "monte-ambulante",
  label: "Monte ambulante",
  displayName: "Monte ambulante",
  url: `${MONSTER_TOKENS_DIR}/monte-ambulante.glb`,
  kind: "embedded",
  size: "large",
  footprintLabel: "Grande · 2×2",
  scale: 1.72 / 1.5,
  targetHeight: 1.72,
  attack: "melee",
  clips: BASE_CLIPS,
  attackClips: { melee: "Attack", natural: "Attack" },
  impactCueMs: 519,
  heavyImpactShake: 0.45,
  walkTimeScale: 1.08,
  monsterIds: ["shambling-mound"],
  notes:
    "Massa de raízes trançadas, musgo, cipós e folhagens com braços vegetais pesados no golpe de pancada (alcance 3 m). Agarrar Melhorado, Constrição, natação e resistências de planta não estão simulados.",
};

export const CRIATURAS_MITICAS_TOKENS: MonsterToken[] = [
  CORUJA_URSO_TOKEN,
  HARPIA_TOKEN,
  MEDUSA_TOKEN,
  MONTE_AMBULANTE_TOKEN,
];
