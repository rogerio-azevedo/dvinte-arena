import { TRANSFORMATION_TOKENS } from "./transformacoes";
import { ABERRATIONS } from "./aberracoes";
import { BESTIARIO_LOTE01_TOKENS } from "./bestiario-lote01";
import { BESTIARIO_LOTE02_TOKENS } from "./bestiario-lote02";
import { BESTIARIO_LOTE03_TOKENS } from "./bestiario-lote03";
import { BESTIARIO_LOTE04_TOKENS } from "./bestiario-lote04";
import { BESTIARIO_LOTE05_TOKENS } from "./bestiario-lote05";
import { BESTIARIO_LOTE06_TOKENS } from "./bestiario-lote06";
import { BESTIARIO_LOTE07_TOKENS } from "./bestiario-lote07";
import { BESTIARIO_LOTE08_TOKENS } from "./bestiario-lote08";
import { BESTIARIO_LOTE09_TOKENS } from "./bestiario-lote09";
import { BESTIARIO_LOTE10_TOKENS } from "./bestiario-lote10";
import { BESTIARIO_LOTE11_TOKENS } from "./bestiario-lote11";
import { BESTIARIO_LOTE12_TOKENS } from "./bestiario-lote12";
import { BESTIARIO_LOTE13_TOKENS } from "./bestiario-lote13";
import { BESTIARIO_LOTE14_TOKENS } from "./bestiario-lote14";
import { BESTIARIO_LOTE15_TOKENS } from "./bestiario-lote15";
import { BESTIARIO_LOTE16_TOKENS } from "./bestiario-lote16";
import { BESTIARIO_LOTE17_TOKENS } from "./bestiario-lote17";
import { BESTIARIO_LOTE18_TOKENS } from "./bestiario-lote18";
import { BESTIARIO_LOTE19_TOKENS } from "./bestiario-lote19";
import { BESTIARIO_LOTE20_TOKENS } from "./bestiario-lote20";
import { BESTIARIO_LOTE21_TOKENS } from "./bestiario-lote21";
import { BESTIARIO_LOTE22_TOKENS } from "./bestiario-lote22";
import { BESTIARIO_LOTE23_TOKENS } from "./bestiario-lote23";
import { BESTIARIO_LOTE24_TOKENS } from "./bestiario-lote24";
import { BESTIARIO_LOTE25_TOKENS } from "./bestiario-lote25";
import { BESTIARIO_LOTE26_TOKENS } from "./bestiario-lote26";
import { BESTIARIO_LOTE27_TOKENS } from "./bestiario-lote27";
import { BESTIARIO_LOTE28_TOKENS } from "./bestiario-lote28";
import { BESTIARIO_LOTE29_TOKENS } from "./bestiario-lote29";
import { BESTIARIO_LOTE30_TOKENS } from "./bestiario-lote30";
import { BESTIARIO_LOTE31_TOKENS } from "./bestiario-lote31";
import { BESTIARIO_LOTE32_TOKENS } from "./bestiario-lote32";
import { BESTIARIO_LOTE33_TOKENS } from "./bestiario-lote33";
import { BESTIARIO_LOTE34_TOKENS } from "./bestiario-lote34";
import { BESTIARIO_LOTE35_TOKENS } from "./bestiario-lote35";
import { BESTIARIO_LOTE36_TOKENS } from "./bestiario-lote36";
import { BESTIARIO_LOTE37_TOKENS } from "./bestiario-lote37";
import { BESTIARIO_LOTE38_TOKENS } from "./bestiario-lote38";
import { BESTIARIO_LOTE39_TOKENS } from "./bestiario-lote39";
import { BESTIARIO_LOTE40_TOKENS } from "./bestiario-lote40";
import { BESTIARIO_LOTE41_TOKENS } from "./bestiario-lote41";
import { BESTIARIO_LOTE42_TOKENS } from "./bestiario-lote42";
import { BESTIARIO_LOTE43_TOKENS } from "./bestiario-lote43";
import { BESTIARIO_LOTE44_TOKENS } from "./bestiario-lote44";
import { BESTIARIO_LOTE45_TOKENS } from "./bestiario-lote45";
import { BESTIARIO_LOTE46_TOKENS } from "./bestiario-lote46";
import { BESTIARIO_LOTE47_TOKENS } from "./bestiario-lote47";
import { BESTIARIO_LOTE48_TOKENS } from "./bestiario-lote48";
import { CRIATURAS_MITICAS_TOKENS } from "./criaturas-miticas";
import { EXTRAPLANARES_TOKENS } from "./extraplanares";
import { LEGENDARY_BEASTS } from "./feras";
import { FORGE_TOKENS } from "./forja";
import { GIANTS } from "./gigantes";
import { MORTOS_VIVOS_TOKENS } from "./mortos-vivos";
import type { BreathVisual } from "./fx/fire-breath";
import type { Size } from "@/lib/rules/types";

export const MONSTER_TOKENS_DIR = "/minis/tokens/monsters";

export type MonsterAttackVisual = "melee" | "bow" | "spell";

export interface MonsterTokenClips {
  idle: string;
  walk: string;
  hit?: string;
  death?: string;
}

export interface MonsterAttackClips {
  melee: string;
  /** Alternativas visuais do mesmo golpe, com duração e impacto idênticos. */
  meleeVariants?: readonly string[];
  byId?: Readonly<Record<string, string>>;
  /** Gesto de toque à distância sem projétil ou magia. */
  rangedContact?: string;
  natural?: string;
  claw?: string;
  tail?: string;
  ranged?: string;
  rangedDraw?: string;
  spell?: string;
}

/**
 * Registro declarativo de miniaturas próprias de monstros (GLB autocontido).
 * Estrutura compatível com o registro paralelo de dragões da branch `main`
 * para facilitar conciliação futura sem sobrescrever tokens existentes.
 */
export interface MonsterToken {
  id: string;
  label: string;
  displayName?: string;
  url: string;
  kind: "embedded";
  size: Size;
  footprintLabel: string;
  /** Multiplicador sobre sizeScale(size) para normalização visual no tabuleiro. */
  scale: number;
  /** Altura visual aproximada no tabuleiro (1 casa = 1,0 unidade). */
  targetHeight: number;
  /** Elevação visual acima da base no chão (ex.: voo), sem alterar colisão ou alcance. */
  elevation?: number;
  /** Voo já embutido no clipe Walk, sem elevar a figura inteira. */
  embeddedFlight?: boolean;
  /** Modelos com superfície animada precisam de bounds pela pose real e ordem de mistura. */
  alphaLayers?: Readonly<Record<string, number>>;
  facingOffsetRad?: number;
  /** Ângulo inicial da câmera de inspeção, em radianos. */
  previewYaw?: number;
  attack: MonsterAttackVisual;
  clips: MonsterTokenClips;
  attackClips: MonsterAttackClips;
  /** Instante do impacto/mordida em milissegundos dentro do clipe de ataque. */
  impactCueMs?: number;
  walkTimeScale?: number;
  /** Nó/socket 3D de saída do projétil no GLB (ex.: arco ou cajado). */
  projectileSocket?: string;
  projectileReleaseMs?: number;
  /** Instante de saída da magia visual da miniatura (não é o impacto no alvo). */
  spellReleaseMs?: number;
  heavyImpactShake?: number;
  breathReleaseMs?: number;
  breathVisual?: BreathVisual;
  /** Segundo sopro dos metálicos, somente para inspeção da miniatura. */
  alternateBreath?: BreathVisual;
  /** Clipes da inspeção do Bestiário, não são estados do combate. */
  inspection?: { disguise: string; reveal: string; revealCueMs: number; framingHeight?: number };
  /** Arte de campanha avulsa, sem ficha SRD nem porte de regras associado. */
  artOnly?: true;
  /** IDs canônicos e aliases SRD resolvidos para este token. */
  monsterIds: readonly string[];
  notes?: string;
}

export const WOLF_TOKEN: MonsterToken = {
  id: "lobo-cinzento",
  label: "Lobo Cinzento",
  displayName: "Lobo Cinzento",
  url: `${MONSTER_TOKENS_DIR}/lobo.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1 (quadrúpede)",
  scale: 0.78,
  targetHeight: 0.702,
  attack: "melee",
  clips: {
    idle: "Idle",
    walk: "Walk",
    hit: "Hit",
    death: "Death",
  },
  attackClips: {
    melee: "Attack",
    natural: "Attack",
  },
  impactCueMs: 380,
  walkTimeScale: 1.15,
  monsterIds: ["wolf"],
  notes: "Quadrúpede com bote e mordida (~0,38 s), sem deslocamento global acumulado.",
};

export const LOBO_ALFA_TOKEN: MonsterToken = {
  ...WOLF_TOKEN,
  id: "lobo-alfa",
  label: "Lobo Alfa da Estrada",
  displayName: "Lobo Alfa da Estrada",
  url: `${MONSTER_TOKENS_DIR}/lobo-alfa.glb`,
  footprintLabel: "Médio · 1×1 (aparência da campanha)",
  scale: 0.87 / 0.9,
  targetHeight: 0.87,
  monsterIds: [],
  notes: "Juba branca e peitoral reforçado. Variante visual exclusiva do Alfa nomeado do capítulo 1; preserva a ficha do Lobo.",
};

/** Resolve a arte de um ator nomeado sem reescrever fichas ou saves da campanha. */
export function combatantVisualMiniId(actor: {
  id: string; name: string; team: string; miniId?: string;
}): string | undefined {
  if (
    actor.team === "monsters" &&
    actor.miniId === "wolf" &&
    actor.name === LOBO_ALFA_TOKEN.displayName &&
    /^valdoria-ch01-wolves-enemy-[1-6]$/.test(actor.id)
  ) return LOBO_ALFA_TOKEN.id;
  if (
    actor.team === "monsters" &&
    actor.miniId === "kobold-1st-level-warrior" &&
    actor.id === "valdoria-ch03-ronda-enemy-1" &&
    (actor.name === CONTRAMESTRE_KOBOLD_TOKEN.label || actor.name === `${CONTRAMESTRE_KOBOLD_TOKEN.label} 1`)
  ) return CONTRAMESTRE_KOBOLD_TOKEN.id;
  if (
    actor.team === "monsters" &&
    actor.miniId === "goblin-1st-level-warrior" &&
    // A equipe adaptativa pode chamar os guardas apenas de "Goblin".
    /^valdoria-ch02-capataz-enemy-[1-9]\d*$/.test(actor.id)
  ) return GOBLIN_GUARDA_TOKEN.id;
  if (
    actor.team === "monsters" &&
    actor.miniId === "kobold-1st-level-warrior" &&
    /^valdoria-(?:ch02-tome|ch03-(?:patrol|ronda|guardian))-enemy-[1-9]\d*$/.test(actor.id) &&
    /^Kobold (?:de Elite|Veterano|Ancestral)(?: \d+)?$/.test(actor.name)
  ) return KOBOLD_ELITE_TOKEN.id;
  if (
    actor.team === "monsters" &&
    actor.id === "valdoria-ch06-predator-enemy-1" &&
    (actor.miniId === "monstrous-spider-large" || actor.miniId === "predadora-da-floresta") &&
    /^(?:A )?Tecelã das Raízes(?: 1)?$/.test(actor.name)
  ) return TECELA_DAS_RAIZES_TOKEN.id;
  if (actor.team === "monsters" && actor.miniId === "orc-1st-level-warrior") {
    if (/^valdoria-ch05-(camp|gallery)-enemy-[1-9]\d*$/.test(actor.id)) return ORC_BATEDOR_TOKEN.id;
    if (/^valdoria-ch05-captain-enemy-[1-9]\d*$/.test(actor.id)) return ORC_GUARDA_TOKEN.id;
    // In the blockade the adaptive roster can also name a weaker scout.
    if (/^valdoria-ch05-blockade-enemy-[1-9]\d*$/.test(actor.id) && /^Orc Batedor\b/.test(actor.name))
      return ORC_BATEDOR_TOKEN.id;
  }
  return actor.miniId;
}

export const LOBO_ATROZ_TOKEN: MonsterToken = {
  ...WOLF_TOKEN,
  id: "lobo-atroz",
  label: "Lobo Atroz",
  displayName: "Lobo Atroz",
  url: `${MONSTER_TOKENS_DIR}/lobo-atroz.glb`,
  size: "large",
  footprintLabel: "Grande · 2×2 (quadrúpede)",
  scale: 1.14 / 1.5,
  targetHeight: 1.14,
  impactCueMs: 512,
  walkTimeScale: 1.05,
  monsterIds: ["dire-wolf"],
  notes: "Nuca arqueada, pelagem escura e presas longas. Bote pesado com a mesma ficha Grande do Lobo Atroz.",
};

const LORD_WOLF_TOKEN: MonsterToken = {
  ...LOBO_ATROZ_TOKEN,
  id: "werewolf-lord-dire-wolf-form",
  label: "Senhor lobisomem em forma de lobo atroz",
  displayName: "Senhor lobisomem em forma de lobo atroz",
  url: `${MONSTER_TOKENS_DIR}/werewolf-lord-dire-wolf-form.glb`,
  targetHeight: 1.32,
  scale: 1.32 / 1.5,
  previewYaw: -0.72,
  monsterIds: ["werewolf-lord-dire-wolf-form"],
  notes: "Juba negra, marcas rubras e mordida pesada aos 512 ms. Variante quadrúpede Grande.",
};

export const ESQUELETO_DA_VIGILIA_TOKEN: MonsterToken = {
  id: "esqueleto-da-vigilia",
  label: "Esqueleto da Vigília",
  url: `${MONSTER_TOKENS_DIR}/esqueleto-da-vigilia.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 1.02 / 0.9,
  targetHeight: 1.02,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack", natural: "Claw", claw: "Claw" },
  impactCueMs: 420,
  monsterIds: ["human-warrior-skeleton"],
  notes: "Guarda da Cripta com cimitarra, escudo e morrião de bronze oxidado. A garra também tem clipe próprio, sem adicionar ataque à ficha.",
};

export const GOBLIN_SUCATEIRO_TOKEN: MonsterToken = {
  id: "goblin-sucateiro",
  label: "Goblin Sucateiro",
  displayName: "Goblin Sucateiro",
  url: `${MONSTER_TOKENS_DIR}/goblin-sucateiro.glb`,
  kind: "embedded",
  size: "small",
  footprintLabel: "Pequeno · 1×1",
  // SIZE_SPECS.small.height = 0.72 -> 0.72 * 1.04 ≈ 0.75 u
  scale: 1.04,
  targetHeight: 0.75,
  attack: "melee",
  clips: {
    idle: "Idle",
    walk: "Walk",
    hit: "Hit",
    death: "Death",
  },
  attackClips: {
    melee: "Attack",
  },
  impactCueMs: 460,
  walkTimeScale: 1.25,
  monsterIds: ["goblin-1st-level-warrior", "goblin"],
  notes: "Batedor do moinho com capuz, óculos de sucata, maça de espinhos e broquel.",
};

export const GOBLIN_GUARDA_TOKEN: MonsterToken = {
  ...GOBLIN_SUCATEIRO_TOKEN,
  id: "goblin-guarda",
  label: "Goblin Guarda",
  displayName: "Goblin Guarda",
  url: `${MONSTER_TOKENS_DIR}/goblin-guarda.glb`,
  monsterIds: [],
  notes: "Guarda do moinho com elmo de crista, escudo octogonal e maça de espinhos.",
};

export const KOBOLD_TOKEN: MonsterToken = {
  id: "kobold-escama-de-cobre",
  label: "Kobold Escama de Cobre",
  displayName: "Kobold Escama de Cobre",
  url: `${MONSTER_TOKENS_DIR}/kobold.glb`,
  kind: "embedded",
  size: "small",
  footprintLabel: "Pequeno · 1×1",
  // SIZE_SPECS.small.height = 0.72 -> 0.72 * 1.17 ≈ 0.84 u
  scale: 1.17,
  targetHeight: 0.84,
  attack: "melee",
  clips: {
    idle: "Idle_A",
    walk: "Walking_A",
    hit: "Hit_A",
    death: "Death_A",
  },
  attackClips: {
    melee: "Spear_Thrust",
  },
  impactCueMs: 640,
  walkTimeScale: 1.5,
  monsterIds: ["kobold-1st-level-warrior", "kobold"],
  notes: "Estocada com lança de sílex (Spear_Thrust).",
};

export const KOBOLD_ELITE_TOKEN: MonsterToken = {
  ...KOBOLD_TOKEN,
  id: "kobold-elite",
  label: "Kobold de Elite",
  displayName: "Kobold de Elite",
  url: `${MONSTER_TOKENS_DIR}/kobold-elite.glb`,
  monsterIds: [],
  notes: "Lanceiro de elite com escamas de obsidiana, ombreiras de bronze e crista dourada.",
};

export const ORC_GUERREIRO_TOKEN: MonsterToken = {
  id: "orc-guerreiro",
  label: "Orc Guerreiro (Quebra-Ferro)",
  displayName: "Quebra-Ferro · Orc Guerreiro",
  url: `${MONSTER_TOKENS_DIR}/orc-guerreiro.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 1.17,
  targetHeight: 1.053,
  attack: "melee",
  clips: {
    idle: "Idle_A",
    walk: "Walking_A",
    hit: "Hit_A",
    death: "Death_A",
  },
  attackClips: {
    melee: "Axe_Heavy_Chop",
  },
  impactCueMs: 720,
  walkTimeScale: 1.45,
  monsterIds: ["orc-1st-level-warrior", "orc"],
  notes: "Normalizado para 1,053 unidades; golpe pesado de machado (Axe_Heavy_Chop). Distinto do arqueiro.",
};

export const ORC_BATEDOR_TOKEN: MonsterToken = {
  ...ORC_GUERREIRO_TOKEN,
  id: "orc-batedor",
  label: "Orc Batedor",
  displayName: "Orc Batedor",
  url: `${MONSTER_TOKENS_DIR}/orc-batedor.glb`,
  monsterIds: [],
  notes: "Batedor da ponte com faixa ocre, couraça de couro e machado de guerra.",
};

export const ORC_GUARDA_TOKEN: MonsterToken = {
  ...ORC_GUERREIRO_TOKEN,
  id: "orc-guarda",
  label: "Orc da Guarda",
  displayName: "Orc da Guarda",
  url: `${MONSTER_TOKENS_DIR}/orc-guarda.glb`,
  monsterIds: [],
  notes: "Guarda do capitão com elmo de aço, ombreiras e tabardo azul.",
};

/**
 * Olho-de-Breu: token dedicado de Orc Arqueiro.
 * NUNCA compartilha os IDs `orc` ou `orc-1st-level-warrior` com o Orc Guerreiro.
 */
export const ORC_ARQUEIRO_TOKEN: MonsterToken = {
  id: "orc-arqueiro",
  label: "Orc Arqueiro (Olho-de-Breu)",
  displayName: "Olho-de-Breu · Orc Arqueiro",
  url: `${MONSTER_TOKENS_DIR}/orc-arqueiro.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1 (à distância)",
  scale: 1.15,
  targetHeight: 1.035,
  attack: "bow",
  clips: {
    idle: "Idle_A",
    walk: "Walking_A",
    hit: "Hit_A",
    death: "Death_A",
  },
  attackClips: {
    melee: "Ranged_Bow_Release",
    rangedDraw: "Ranged_Bow_Draw",
    ranged: "Ranged_Bow_Release",
  },
  projectileSocket: "Arco_de_osso",
  projectileReleaseMs: 260,
  walkTimeScale: 1.45,
  monsterIds: ["orc-archer"],
  notes:
    "ID/estilo dedicado (orc-arqueiro / orc-archer), distinto de orc-1st-level-warrior. Puxada e soltura de arco com flecha real saindo do socket Arco_de_osso até o alvo.",
};

export const MORCEGO_ATROZ_TOKEN: MonsterToken = {
  id: "morcego-atroz",
  label: "Morcego Atroz",
  displayName: "Morcego Atroz",
  url: `${MONSTER_TOKENS_DIR}/morcego-atroz.glb`,
  kind: "embedded",
  size: "large",
  footprintLabel: "Grande · 2×2 (voo visual)",
  // SIZE_SPECS.large.height = 1.50; raw bbox X=2.169, Y=0.625 -> 1.50 * 0.378 = 0.567 u (envergadura ~1.97 u)
  scale: 0.378,
  targetHeight: 0.567,
  elevation: 0.48,
  attack: "melee",
  clips: {
    idle: "Idle",
    walk: "Walk",
    hit: "Hit",
    death: "Death",
  },
  attackClips: {
    melee: "Attack",
    natural: "Attack",
  },
  impactCueMs: 550,
  walkTimeScale: 1.1,
  monsterIds: ["dire-bat"],
  notes:
    "Separação visual entre voo (elevação 0,48) e base no chão sem alterar colisão, alcance ou regras; mergulho com cue ~0,55 s.",
};

export const OGRO_RACHA_PEDRA_TOKEN: MonsterToken = {
  id: "ogro-racha-pedra",
  label: "Ogro Racha-Pedra",
  displayName: "Racha-Pedra · Ogro",
  url: `${MONSTER_TOKENS_DIR}/ogro-racha-pedra.glb`,
  kind: "embedded",
  size: "large",
  footprintLabel: "Grande · 2×2",
  // README: normalizar ogro para 1,755 (~1,67× o orc de 1,053) -> SIZE_SPECS.large.height 1.50 * 1.17 = 1.755
  scale: 1.17,
  targetHeight: 1.755,
  attack: "melee",
  clips: {
    idle: "Idle_A",
    walk: "Walking_A",
    hit: "Hit_A",
    death: "Death_A",
  },
  attackClips: {
    melee: "Club_Heavy_Smash",
  },
  impactCueMs: 950,
  heavyImpactShake: 0.45,
  walkTimeScale: 1.2,
  monsterIds: ["ogre"],
  notes: "Normalizado para 1,755 unidades (~1,67× o Orc Guerreiro), porte 2×2 e golpe pesado Club_Heavy_Smash.",
};

/** Modelos autorais do lote 1 do bestiário, sem alteração das fichas SRD. */
export const HOBGOBLIN_CAPATAZ_TOKEN: MonsterToken = {
  id: "hobgoblin-capataz",
  label: "Hobgoblin Capataz",
  displayName: "Hobgoblin Capataz",
  url: `${MONSTER_TOKENS_DIR}/hobgoblin-capataz.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 1.267,
  targetHeight: 1.14,
  attack: "melee",
  clips: { idle: "Idle_A", walk: "Walking_A", hit: "Hit_A", death: "Death_A" },
  attackClips: { melee: "Sword_Shield_Slash" },
  impactCueMs: 630,
  monsterIds: ["hobgoblin-1st-level-warrior", "hobgoblin"],
  notes: "Espada militar e escudo hexagonal; ataque autoral Sword_Shield_Slash.",
};

export const CARNICAL_TOKEN: MonsterToken = {
  id: "carnical",
  label: "Carniçal",
  displayName: "Carniçal",
  url: `${MONSTER_TOKENS_DIR}/carnical.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 1.067,
  targetHeight: 0.96,
  attack: "melee",
  clips: { idle: "Idle_A", walk: "Walking_A", hit: "Hit_A", death: "Death_A" },
  attackClips: {
    melee: "Claw_Swipe",
    natural: "Claw_Swipe",
    claw: "Claw_Swipe",
    byId: { bite: "Ghoul_Bite", "claw-left": "Ghoul_Left", "claw-right": "Claw_Swipe" },
  },
  impactCueMs: 600,
  monsterIds: ["ghoul"],
  notes: "Caçador da cripta com garras longas e mandíbula articulada. O golpe segue a ação da ficha.",
};

export const ARANHA_GIGANTE_TOKEN: MonsterToken = {
  id: "aranha-gigante",
  label: "Aranha Gigante",
  displayName: "Aranha Gigante",
  url: `${MONSTER_TOKENS_DIR}/aranha-gigante.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  // Mantém a normalização usada pela ficha Média antes da Predadora.
  scale: 0.533,
  targetHeight: 0.48,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack", natural: "Attack" },
  impactCueMs: 460,
  monsterIds: ["monstrous-spider-medium"],
  notes: "Batedora com losango âmbar, marcha alternada de oito patas e bote.",
};

export const PREDADORA_DA_FLORESTA_TOKEN: MonsterToken = {
  id: "predadora-da-floresta",
  label: "Predadora da Floresta",
  url: `${MONSTER_TOKENS_DIR}/predadora-da-floresta.glb`,
  kind: "embedded",
  size: "large",
  footprintLabel: "Grande · 2×2",
  scale: 0.985 / 1.5,
  targetHeight: 0.985,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack", natural: "Attack" },
  impactCueMs: 546,
  monsterIds: ["monstrous-spider-large"],
  notes: "Carapaça espinhosa, oito patas articuladas e mordida. Sem teia, veneno ou alteração de regra adicionados pela arte.",
};

export const TECELA_DAS_RAIZES_TOKEN: MonsterToken = {
  ...PREDADORA_DA_FLORESTA_TOKEN,
  id: "tecela-das-raizes",
  label: "Tecelã das Raízes",
  displayName: "Tecelã das Raízes",
  url: `${MONSTER_TOKENS_DIR}/tecela-das-raizes.glb`,
  monsterIds: [],
  notes: "Variante da Predadora Grande do capítulo 6. Coroa ramificada, olhos turquesa e bote alto.",
};

const OOZE_CLIPS = { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" };
const OOZE_ATTACK_CLIPS = { melee: "Attack", natural: "Attack" };

export const GARGULA_TOKEN: MonsterToken = {
  id: "gargula",
  label: "Gárgula",
  url: `${MONSTER_TOKENS_DIR}/gargula.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 1.06 / 0.9,
  targetHeight: 1.06,
  embeddedFlight: true,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack", natural: "Attack", claw: "Attack" },
  impactCueMs: 834,
  monsterIds: ["gargoyle"],
  notes: "Voo articulado em Walk e mergulho com garras em Attack, sem elevação adicional.",
};

export const CUBO_GELATINOSO_TOKEN: MonsterToken = {
  id: "cubo-gelatinoso",
  label: "Cubo Gelatinoso",
  url: `${MONSTER_TOKENS_DIR}/cubo-gelatinoso.glb`,
  kind: "embedded",
  size: "huge",
  footprintLabel: "Enorme · 3×3 (ficha vigente neste jogo)",
  // Mantém os 1,64 u na arte Grande e usa 2,35 u no porte Enorme da ficha importada.
  scale: 1.64 / 1.5,
  targetHeight: 2.35,
  alphaLayers: {
    CubeSkin: 2,
    "Língua de gel translúcida": 3,
    BrilhoSuperior: 4,
    BrilhoQuina: 4,
    BrilhoLateral: 4,
  },
  attack: "melee",
  clips: OOZE_CLIPS,
  attackClips: OOZE_ATTACK_CLIPS,
  impactCueMs: 678,
  monsterIds: ["gelatinous-cube"],
  notes: "Gel verde translúcido, ondulação e pseudópode. A ficha vigente mantém porte Enorme/3×3; o cubo base do SRD 3.5 é Grande/2×2.",
};

export const GELATINA_OCRE_TOKEN: MonsterToken = {
  id: "gelatina-ocre",
  label: "Gelatina Ocre",
  url: `${MONSTER_TOKENS_DIR}/gelatina-ocre.glb`,
  kind: "embedded",
  size: "large",
  footprintLabel: "Grande · 2×2",
  scale: 0.78 / 1.5,
  targetHeight: 0.78,
  alphaLayers: {
    "Borda de resina": 1,
    JellySkin: 2,
    "Camada baixa da crista": 3,
    "Onda rasteira de geleia": 4,
  },
  attack: "melee",
  clips: OOZE_CLIPS,
  attackClips: OOZE_ATTACK_CLIPS,
  impactCueMs: 742,
  monsterIds: ["ochre-jelly"],
  notes: "Gel âmbar assimétrico e rasteiro, com uma onda baixa de pseudópode no ataque.",
};

const BATCH3_CLIPS = { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" };
const BATCH3_ATTACK = { melee: "Attack" };

export const GUARDIAO_KOBOLD_TOKEN: MonsterToken = {
  id: "guardiao-kobold",
  label: "Guardião Kobold",
  url: `${MONSTER_TOKENS_DIR}/guardiao-kobold.glb`,
  kind: "embedded",
  size: "small",
  footprintLabel: "Pequeno · 1×1",
  scale: 0.86 / 0.72,
  targetHeight: 0.86,
  attack: "melee",
  clips: BATCH3_CLIPS,
  attackClips: BATCH3_ATTACK,
  impactCueMs: 640,
  monsterIds: [],
  notes: "Variante visual opcional: elmo de vigia e lança de sílex. Não substitui a miniatura original do Kobold.",
};

export const CONTRAMESTRE_KOBOLD_TOKEN: MonsterToken = {
  id: "contramestre-kobold",
  label: "Contramestre Kobold",
  url: `${MONSTER_TOKENS_DIR}/contramestre-kobold.glb`,
  kind: "embedded",
  size: "small",
  footprintLabel: "Pequeno · 1×1 (aparência da campanha)",
  scale: 0.81 / 0.72,
  targetHeight: 0.81,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack" },
  impactCueMs: 640,
  monsterIds: [],
  notes: "Oficial da Ronda das Minas de Cobre com faixa carmim, lanterna e lança de ferro. Mesma ficha e estocada da família, sem mudar o encontro.",
};

export const CAPITAO_ORC_TOKEN: MonsterToken = {
  id: "capitao-orc",
  label: "Capitão Orc",
  url: `${MONSTER_TOKENS_DIR}/capitao-orc.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 1.13 / 0.9,
  targetHeight: 1.13,
  attack: "melee",
  clips: BATCH3_CLIPS,
  attackClips: BATCH3_ATTACK,
  impactCueMs: 840,
  monsterIds: [],
  notes: "Variante visual opcional: corselete, meia-capa e machadada pesada. Não substitui o Orc Guerreiro ou o Orc Arqueiro.",
};

export const ZUMBI_HUMANO_TOKEN: MonsterToken = {
  id: "zumbi-humano",
  label: "Zumbi Humano",
  url: `${MONSTER_TOKENS_DIR}/zumbi-humano.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 0.94 / 0.9,
  targetHeight: 0.94,
  attack: "melee",
  clips: BATCH3_CLIPS,
  attackClips: { melee: "Attack", natural: "Attack" },
  impactCueMs: 875,
  monsterIds: ["human-commoner-zombie"],
  notes: "Passada pesada, ataque lento e derrota animada. Miniatura do Zumbi de plebeu humano na ficha SRD.",
};

export const ESPECTRO_TOKEN: MonsterToken = {
  id: "espectro",
  label: "Espectro",
  url: `${MONSTER_TOKENS_DIR}/espectro.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 1 / 0.9,
  targetHeight: 1,
  elevation: 0.22,
  alphaLayers: {
    "Manto costurado": 1,
    "Manto que vira névoa": 1,
    "Rastro enevoado": 2,
    "Abertura do capuz": 3,
  },
  attack: "melee",
  clips: BATCH3_CLIPS,
  attackClips: { melee: "Attack", natural: "Attack" },
  impactCueMs: 770,
  monsterIds: ["spectre"],
  notes: "Manto translúcido, levitação sobre a base e animação de toque. A elevação visual não muda o porte ou as regras SRD.",
};

const BATCH4_CLIPS = { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" };

export const SINEIRO_CORROMPIDO_TOKEN: MonsterToken = {
  id: "sineiro-corrompido",
  label: "Sineiro Corrompido",
  url: `${MONSTER_TOKENS_DIR}/sineiro-corrompido.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1 sugerido",
  scale: 1.18 / 0.9,
  targetHeight: 1.18,
  attack: "spell",
  clips: BATCH4_CLIPS,
  attackClips: { melee: "Attack", spell: "Attack" },
  projectileSocket: "Spell_Origin",
  spellReleaseMs: 928,
  artOnly: true,
  monsterIds: [],
  notes: "Arte autoral da campanha (Cap. 11). Cetro de bronze e cristal glacial, com saída visual da magia em 928 ms. Sem ficha SRD.",
};

export const GUARDIAO_DE_BRONZE_TOKEN: MonsterToken = {
  id: "guardiao-de-bronze",
  label: "Guardião de Bronze",
  url: `${MONSTER_TOKENS_DIR}/guardiao-de-bronze.glb`,
  kind: "embedded",
  size: "large",
  footprintLabel: "Grande · 2×2 sugerido",
  scale: 1.68 / 1.5,
  targetHeight: 1.68,
  attack: "melee",
  clips: BATCH4_CLIPS,
  attackClips: { melee: "Attack", natural: "Attack" },
  impactCueMs: 1015,
  artOnly: true,
  monsterIds: [],
  notes: "Arte autoral da campanha (Cap. 11). Autômato de bronze com couraça de sino e pancada de punho blindado. Sem ficha SRD.",
};

export const GUARDIAO_DO_ABISMO_TOKEN: MonsterToken = {
  id: "guardiao-do-abismo",
  label: "Guardião do Abismo",
  url: `${MONSTER_TOKENS_DIR}/guardiao-do-abismo.glb`,
  kind: "embedded",
  size: "huge",
  footprintLabel: "Enorme · 3×3 sugerido",
  scale: 2.57 / 2.15,
  targetHeight: 2.57,
  attack: "melee",
  clips: BATCH4_CLIPS,
  attackClips: { melee: "Attack", natural: "Attack" },
  impactCueMs: 1434,
  artOnly: true,
  monsterIds: [],
  notes: "Arte autoral da campanha (Cap. 12). Ataque com onda de ressonância apenas visual; não define área, acerto ou dano. Sem ficha SRD.",
};

export const MIMICO_CAIXOTE_TOKEN: MonsterToken = {
  id: "mimico-caixote",
  label: "Mímico de Caixote",
  url: `${MONSTER_TOKENS_DIR}/mimico-caixote.glb`,
  kind: "embedded",
  size: "large",
  footprintLabel: "Grande · 2×2",
  // Arte original 1×1 no caixote, ampliada só visualmente para o adulto.
  scale: 1.45 / 1.5,
  targetHeight: 1.45,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack", natural: "Attack" },
  impactCueMs: 638,
  inspection: { disguise: "Disguise", reveal: "Reveal", revealCueMs: 628, framingHeight: 2.75 },
  monsterIds: ["mimic"],
  notes: "Mordida de animação aos 638 ms. Disfarce e revelação são clipes da ficha no Bestiário; nenhuma regra ou encontro foi alterado.",
};

export const BATCH6_TOKENS: MonsterToken[] = [
  {
    id: "worg",
    label: "Worg da Mata",
    url: `${MONSTER_TOKENS_DIR}/worg.glb`,
    kind: "embedded",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    scale: 0.78 / 0.9,
    targetHeight: 0.78,
    attack: "melee",
    clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
    attackClips: { melee: "Attack", natural: "Attack" },
    impactCueMs: 420,
    monsterIds: ["worg"],
    notes: "Bote e mordida. Pelagem de ardósia, juba em lâminas e cicatriz de âmbar.",
  },
  {
    id: "ankheg",
    label: "Ankheg dos Túneis",
    url: `${MONSTER_TOKENS_DIR}/ankheg.glb`,
    kind: "embedded",
    size: "large",
    footprintLabel: "Grande · 2×2",
    scale: 1.26 / 1.5,
    targetHeight: 1.26,
    attack: "melee",
    clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
    attackClips: { melee: "Attack", natural: "Attack" },
    impactCueMs: 510,
    monsterIds: ["ankheg"],
    notes: "Marcha em tripés alternados. Mandíbulas de quitina fecham na mordida.",
  },
  {
    id: "griffon",
    label: "Grifo das Escarpas",
    url: `${MONSTER_TOKENS_DIR}/griffon.glb`,
    kind: "embedded",
    size: "large",
    footprintLabel: "Grande · 2×2",
    scale: 1.57 / 1.5,
    targetHeight: 1.57,
    embeddedFlight: true,
    attack: "melee",
    clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
    attackClips: { melee: "Attack", natural: "Attack" },
    impactCueMs: 480,
    monsterIds: ["griffon"],
    notes: "Golpe de bico. Decolagem e pouso apenas visuais.",
  },
  {
    id: "basilisk",
    label: "Basilisco das Ruínas",
    url: `${MONSTER_TOKENS_DIR}/basilisk.glb`,
    kind: "embedded",
    size: "medium",
    footprintLabel: "Médio · 1×1",
    scale: 0.61 / 0.9,
    targetHeight: 0.61,
    attack: "melee",
    clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
    attackClips: { melee: "Attack", natural: "Attack" },
    impactCueMs: 440,
    monsterIds: ["basilisk"],
    notes: "Oito patas, crista de quartzo e mordida.",
  },
  {
    id: "manticore",
    label: "Mantícora do Desfiladeiro",
    url: `${MONSTER_TOKENS_DIR}/manticore.glb`,
    kind: "embedded",
    size: "large",
    footprintLabel: "Grande · 2×2",
    scale: 1.63 / 1.5,
    targetHeight: 1.63,
    embeddedFlight: true,
    attack: "melee",
    clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
    attackClips: { melee: "Attack", natural: "Attack", claw: "Attack" },
    impactCueMs: 550,
    monsterIds: ["manticore"],
    notes: "Garra dianteira. Voo apenas visual e cauda espinhosa ornamental.",
  },
];

export const BUGBEAR_MERCENARIO_TOKEN: MonsterToken = {
  id: "bugbear-mercenario",
  label: "Bugbear Mercenário",
  displayName: "Bugbear Mercenário",
  url: `${MONSTER_TOKENS_DIR}/bugbear-mercenario.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 1.16 / 0.9,
  targetHeight: 1.16,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack" },
  impactCueMs: 467,
  walkTimeScale: 1.15,
  monsterIds: ["bugbear"],
  notes:
    "Humanoide peludo de armadura de couro, maça-estrela e escudo leve de madeira. A ficha executável expõe apenas a maça-estrela; o dardo do texto SRD não é disparado.",
};

export const ETTERCAP_DAS_TEIAS_TOKEN: MonsterToken = {
  id: "ettercap-das-teias",
  label: "Ettercap das Teias",
  displayName: "Ettercap das Teias",
  url: `${MONSTER_TOKENS_DIR}/ettercap-das-teias.glb`,
  kind: "embedded",
  size: "medium",
  footprintLabel: "Médio · 1×1",
  scale: 0.98 / 0.9,
  targetHeight: 0.98,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack", natural: "Attack" },
  impactCueMs: 440,
  walkTimeScale: 1.18,
  monsterIds: ["ettercap"],
  notes:
    "Aberrante aracnídeo bípede com abdômen dorsal e quelíceras articuladas; ataque de mordida. Garras secundárias, veneno, teia e escalada da ficha SRD não estão implementados.",
};

export const TROLL_DAS_RUINAS_TOKEN: MonsterToken = {
  id: "troll-das-ruinas",
  label: "Troll das Ruínas",
  displayName: "Troll das Ruínas",
  url: `${MONSTER_TOKENS_DIR}/troll-das-ruinas.glb`,
  kind: "embedded",
  size: "large",
  footprintLabel: "Grande · 2×2",
  scale: 1.84 / 1.5,
  targetHeight: 1.84,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack", natural: "Attack", claw: "Attack" },
  impactCueMs: 464,
  heavyImpactShake: 0.35,
  walkTimeScale: 1.12,
  monsterIds: ["troll"],
  notes:
    "Costas arqueadas, braços longos e mãos enormes com garras em arco, distinto do Ogro. Dilacerar, mordida secundária e regeneração da ficha SRD não estão simulados.",
};

export const MINOTAURO_DA_PASSAGEM_TOKEN: MonsterToken = {
  id: "minotauro-da-passagem",
  label: "Minotauro da Passagem",
  displayName: "Minotauro da Passagem",
  url: `${MONSTER_TOKENS_DIR}/minotauro-da-passagem.glb`,
  kind: "embedded",
  size: "large",
  footprintLabel: "Grande · 2×2",
  scale: 1.78 / 1.5,
  targetHeight: 1.78,
  attack: "melee",
  clips: { idle: "Idle", walk: "Walk", hit: "Hit", death: "Death" },
  attackClips: { melee: "Attack" },
  impactCueMs: 486,
  heavyImpactShake: 0.45,
  walkTimeScale: 1.1,
  monsterIds: ["minotaur"],
  notes:
    "Cabeça bovina, chifres amplos, cascos e machado grande a duas mãos. A ficha executável reconhece apenas o machado grande; chifrada e investida poderosa seguem apenas no texto SRD.",
};

export const EXPANSAO_VALDORIA_TOKENS: MonsterToken[] = [
  BUGBEAR_MERCENARIO_TOKEN,
  ETTERCAP_DAS_TEIAS_TOKEN,
  TROLL_DAS_RUINAS_TOKEN,
  MINOTAURO_DA_PASSAGEM_TOKEN,
];

export const CAMPAIGN_MONSTER_TOKENS: MonsterToken[] = [
  WOLF_TOKEN,
  LOBO_ALFA_TOKEN,
  LOBO_ATROZ_TOKEN,
  LORD_WOLF_TOKEN,
  GOBLIN_SUCATEIRO_TOKEN,
  GOBLIN_GUARDA_TOKEN,
  KOBOLD_TOKEN,
  KOBOLD_ELITE_TOKEN,
  ORC_GUERREIRO_TOKEN,
  ORC_BATEDOR_TOKEN,
  ORC_GUARDA_TOKEN,
  ORC_ARQUEIRO_TOKEN,
  MORCEGO_ATROZ_TOKEN,
  OGRO_RACHA_PEDRA_TOKEN,
  HOBGOBLIN_CAPATAZ_TOKEN,
  CARNICAL_TOKEN,
  ESQUELETO_DA_VIGILIA_TOKEN,
  ARANHA_GIGANTE_TOKEN,
  PREDADORA_DA_FLORESTA_TOKEN,
  TECELA_DAS_RAIZES_TOKEN,
  GARGULA_TOKEN,
  CUBO_GELATINOSO_TOKEN,
  GELATINA_OCRE_TOKEN,
  GUARDIAO_KOBOLD_TOKEN,
  CONTRAMESTRE_KOBOLD_TOKEN,
  CAPITAO_ORC_TOKEN,
  ZUMBI_HUMANO_TOKEN,
  ESPECTRO_TOKEN,
  SINEIRO_CORROMPIDO_TOKEN,
  GUARDIAO_DE_BRONZE_TOKEN,
  GUARDIAO_DO_ABISMO_TOKEN,
  MIMICO_CAIXOTE_TOKEN,
  ...BATCH6_TOKENS,
  ...EXPANSAO_VALDORIA_TOKENS,
  ...FORGE_TOKENS,
  ...GIANTS,
  ...ABERRATIONS,
  ...LEGENDARY_BEASTS,
  ...CRIATURAS_MITICAS_TOKENS,
  ...MORTOS_VIVOS_TOKENS,
  ...EXTRAPLANARES_TOKENS,
  ...BESTIARIO_LOTE01_TOKENS,
  ...BESTIARIO_LOTE02_TOKENS,
  ...BESTIARIO_LOTE03_TOKENS,
  ...BESTIARIO_LOTE04_TOKENS,
  ...BESTIARIO_LOTE05_TOKENS,
  ...BESTIARIO_LOTE06_TOKENS,
  ...BESTIARIO_LOTE07_TOKENS,
  ...BESTIARIO_LOTE08_TOKENS,
  ...BESTIARIO_LOTE09_TOKENS,
  ...BESTIARIO_LOTE10_TOKENS,
  ...BESTIARIO_LOTE11_TOKENS,
  ...BESTIARIO_LOTE12_TOKENS,
  ...BESTIARIO_LOTE13_TOKENS,
  ...BESTIARIO_LOTE14_TOKENS,
  ...BESTIARIO_LOTE15_TOKENS,
  ...BESTIARIO_LOTE16_TOKENS,
  ...BESTIARIO_LOTE17_TOKENS,
  ...BESTIARIO_LOTE18_TOKENS,
  ...BESTIARIO_LOTE19_TOKENS,
  ...BESTIARIO_LOTE20_TOKENS,
  ...BESTIARIO_LOTE21_TOKENS,
  ...BESTIARIO_LOTE22_TOKENS,
  ...BESTIARIO_LOTE23_TOKENS,
  ...BESTIARIO_LOTE24_TOKENS,
  ...BESTIARIO_LOTE25_TOKENS,
  ...BESTIARIO_LOTE26_TOKENS,
  ...BESTIARIO_LOTE27_TOKENS,
  ...BESTIARIO_LOTE28_TOKENS,
  ...BESTIARIO_LOTE29_TOKENS,
  ...BESTIARIO_LOTE30_TOKENS,
  ...BESTIARIO_LOTE31_TOKENS,
  ...BESTIARIO_LOTE32_TOKENS,
  ...BESTIARIO_LOTE33_TOKENS,
  ...BESTIARIO_LOTE34_TOKENS,
  ...BESTIARIO_LOTE35_TOKENS,
  ...BESTIARIO_LOTE36_TOKENS,
  ...BESTIARIO_LOTE37_TOKENS,
  ...BESTIARIO_LOTE38_TOKENS,
  ...BESTIARIO_LOTE39_TOKENS,
  ...BESTIARIO_LOTE40_TOKENS,
  ...BESTIARIO_LOTE41_TOKENS,
  ...BESTIARIO_LOTE42_TOKENS,
  ...BESTIARIO_LOTE43_TOKENS,
  ...BESTIARIO_LOTE44_TOKENS,
  ...BESTIARIO_LOTE45_TOKENS,
  ...BESTIARIO_LOTE46_TOKENS,
  ...BESTIARIO_LOTE47_TOKENS,
  ...BESTIARIO_LOTE48_TOKENS,
  ...TRANSFORMATION_TOKENS,
];
