import type { MonsterToken } from "./monster-tokens";

const MONSTER_TOKENS_DIR = "/minis/tokens/monsters";
const BASE_CLIPS = { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" };

export const MUMIA_TOKEN: MonsterToken = {
  id: "mumia",
  label: "Múmia",
  displayName: "Múmia",
  url: `${MONSTER_TOKENS_DIR}/mumia.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 1.04 / 0.9,
  targetHeight: 1.04,
  attack: "melee",
  clips: BASE_CLIPS,
  attackClips: { melee: "Attack", natural: "Attack" },
  impactCueMs: 509,
  heavyImpactShake: 0.3,
  walkTimeScale: 1.05,
  monsterIds: ["mummy"],
  notes:
    "Faixas de linho envelhecidas, colar e braceletes funerários discretos e punhos pesados no golpe slam (For 24). Desespero já está ativo na ficha curada; Podridão da Múmia permanece pendente no motor.",
};

export const WIGHT_TOKEN: MonsterToken = {
  id: "wight",
  label: "Wight",
  displayName: "Wight",
  url: `${MONSTER_TOKENS_DIR}/wight.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 1.02 / 0.9,
  targetHeight: 1.02,
  attack: "melee",
  clips: BASE_CLIPS,
  attackClips: { melee: "Attack", natural: "Attack" },
  impactCueMs: 417,
  walkTimeScale: 1.18,
  monsterIds: ["wight"],
  notes:
    "Antigo guerreiro de túmulo em armadura oxidada, manto em farrapos, pele acinzentada e olhos gélidos; golpe desarmado slam conforme a ficha (sem espada). Dreno de energia e criar crias não estão simulados.",
};

export const BODAK_TOKEN: MonsterToken = {
  id: "bodak",
  label: "Bodak",
  displayName: "Bodak",
  url: `${MONSTER_TOKENS_DIR}/bodak.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 1.06 / 0.9,
  targetHeight: 1.06,
  attack: "melee",
  clips: BASE_CLIPS,
  attackClips: { melee: "Attack", natural: "Attack" },
  impactCueMs: 412,
  walkTimeScale: 1.08,
  monsterIds: ["bodak"],
  notes:
    "Humanoide cadavérico sem pelos, face deformada estilizada e olhos escuros discretamente luminosos (estritamente visuais); marcha errática e golpe slam. Olhar mortal, resistências e vulnerabilidade à luz solar não estão automatizados.",
};

export const MOHRG_TOKEN: MonsterToken = {
  id: "mohrg",
  label: "Mohrg",
  displayName: "Mohrg",
  url: `${MONSTER_TOKENS_DIR}/mohrg.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 1.07 / 0.9,
  targetHeight: 1.07,
  attack: "melee",
  clips: BASE_CLIPS,
  attackClips: { melee: "Attack", natural: "Attack" },
  impactCueMs: 412,
  heavyImpactShake: 0.3,
  walkTimeScale: 1.18,
  monsterIds: ["mohrg"],
  notes:
    "Esqueleto arqueado entrelaçado por gavinhas estilizadas púrpuras e língua roxa articulada em 3 segmentos; ataque principal slam conforme a ficha. Língua de toque, paralisia, agarrar melhorado e criar crias não estão simulados.",
};

export const MORTOS_VIVOS_TOKENS: MonsterToken[] = [
  MUMIA_TOKEN,
  WIGHT_TOKEN,
  BODAK_TOKEN,
  MOHRG_TOKEN,
];
