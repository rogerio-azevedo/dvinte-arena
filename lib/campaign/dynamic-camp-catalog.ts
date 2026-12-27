import { CAMPFIRE_CELL, CAMPFIRE_CLEARING_MAP } from "@/lib/tabletop/scene";
import { LIGHT_SOURCE_PRESETS } from "@/lib/rules/vision";
import type { Position } from "@/lib/rules/types";
import {
  CAMP_BIOME_NARRATIVE_IMAGE,
  CAMP_NARRATIVE_MEDIA,
  getCampNarrativeImageForBiome,
  isLegacyCampMapImageUrl,
  resolveCampBannerImageUrl,
  type DynamicCampBannerStateLike,
} from "./dynamic-camp-media";
import type { CampaignEncounterSpec } from "./types";

export {
  CAMP_BIOME_NARRATIVE_IMAGE,
  CAMP_NARRATIVE_MEDIA,
  getCampNarrativeImageForBiome,
  isLegacyCampMapImageUrl,
  type DynamicCampBannerStateLike,
};

export type CampBiomeId =
  | "forest-road"
  | "mill-ruins"
  | "mine-cavern"
  | "crypt"
  | "river-bridge"
  | "deep-forest"
  | "mountain-gorge"
  | "fortress-ruins"
  | "aqueduct-river"
  | "besieged-city"
  | "bell-tower"
  | "abyss-ruins";

export type CampSafetyTier = "safe" | "wild" | "hostile";

export type DynamicCampEventKind = "quiet" | "threat" | "hazard" | "social";

export interface DynamicCampChoiceSpec {
  id: string;
  labelPt: string;
  descriptionPt: string;
  /** Perícia real da ficha usada para resolver esta alternativa (ausente = escolha direta sem rolagem). */
  skillId?:
    | "survival"
    | "listen"
    | "spot"
    | "hide"
    | "move-silently"
    | "intimidate"
    | "diplomacy"
    | "bluff"
    | "sense-motive"
    | "disable-device"
    | "search"
    | "knowledge"
    | "climb"
    | "swim"
    | "escape-artist"
    | "handle-animal";
  baseDc?: number;
  /** Se true, esta opção entra diretamente no combate tático noturno. */
  triggersCombat?: boolean;
  /** Tempo extra consumido em minutos (ex.: esperar tempestade passar sem combate). */
  extraDelayMinutes?: number;
  /** Em caso de falha num teste de risco/ameaça, escala para combate (apenas para eventos `threat`). */
  escalateToCombatOnFail?: boolean;
  /** Dano leve opcional em falha de perigo ambiental (nunca letal a 0 automático, respeita PV reais). */
  hazardFailDamageDice?: string;
  /** Texto honesto de sucesso. */
  successTextPt: string;
  /** Texto honesto de falha. */
  failureTextPt: string;
}

export interface DynamicCampEventSpec {
  id: string;
  titlePt: string;
  kind: DynamicCampEventKind;
  biomes: readonly CampBiomeId[];
  /** Nível mínimo recomendado para aparecer (evita descompasso temático). */
  minPartyLevel?: number;
  /** Peso relativo de sorteio dentro dos eventos elegíveis do bioma. */
  weight: number;
  /** Imagem realista de cena (verificada em public/). */
  sceneImageUrl: string;
  /** Texto do sinal noturno exibido antes da resolução (sem spoiler). */
  signalPromptPt: string;
  /** Descrição sensorial acessível para modo texto/legendas. */
  accessibleCuePt: string;
  /** CD base de Percepção (Ouvir/Observar) dos vigias para detectar antes de surpresa. */
  watchStealthDc?: number;
  /** Estratégia e especificação de combate tático (somente para eventos `threat`). */
  combatEncounter?: CampaignEncounterSpec;
  /** Alternativas legais (evitar, negociar, proteger suprimentos, recuar ou combater). */
  choices: readonly DynamicCampChoiceSpec[];
}

export interface ChapterCampContextSpec {
  chapterId: string;
  locationLabelPt: string;
  biome: CampBiomeId;
  safetyTier: CampSafetyTier;
  sceneImageUrl: string;
  /** Opção de recuo para local mais seguro próximo sem perder progresso da missão. */
  retreatOption?: {
    labelPt: string;
    safetyTier: CampSafetyTier;
    biome: CampBiomeId;
    travelMinutes: number;
    sceneImageUrl: string;
  };
}

export const CAMP_SAFETY_BANDS: Readonly<
  Record<CampSafetyTier, { labelPt: string; baseChancePct: number; bandLabelPt: string }>
> = {
  safe: { labelPt: "Abrigo seguro", baseChancePct: 5, bandLabelPt: "0–10%" },
  wild: { labelPt: "Terreno selvagem", baseChancePct: 25, bandLabelPt: "20–30%" },
  hostile: { labelPt: "Território hostil", baseChancePct: 42, bandLabelPt: "35–50%" },
};

export const CHAPTER_CAMP_CONTEXTS: Readonly<Record<string, ChapterCampContextSpec>> = {
  "ch01-caravana-perdida": {
    chapterId: "ch01-caravana-perdida",
    locationLabelPt: "Clareira da Estrada Real",
    biome: "forest-road",
    safetyTier: "wild",
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.forest,
    retreatOption: {
      labelPt: "Recuar até o posto da estrada (30 min)",
      safetyTier: "safe",
      biome: "forest-road",
      travelMinutes: 30,
      sceneImageUrl: "/campaign/valedoria/ch01-poster.webp",
    },
  },
  "ch02-moinho-abandonado": {
    chapterId: "ch02-moinho-abandonado",
    locationLabelPt: "Arredores do Moinho Abandonado",
    biome: "mill-ruins",
    safetyTier: "wild",
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.ruins,
    retreatOption: {
      labelPt: "Recuar até a clareira fora do moinho (30 min)",
      safetyTier: "safe",
      biome: "forest-road",
      travelMinutes: 30,
      sceneImageUrl: CAMP_NARRATIVE_MEDIA.forest,
    },
  },
  "ch03-minas-de-cobre": {
    chapterId: "ch03-minas-de-cobre",
    locationLabelPt: "Galerias das Minas de Cobre",
    biome: "mine-cavern",
    safetyTier: "hostile",
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.cavern,
    retreatOption: {
      labelPt: "Recuar até a boca externa das minas (30 min)",
      safetyTier: "wild",
      biome: "forest-road",
      travelMinutes: 30,
      sceneImageUrl: "/campaign/valedoria/scenes/ch03-poster.webp",
    },
  },
  "ch04-cripta-sem-descanso": {
    chapterId: "ch04-cripta-sem-descanso",
    locationLabelPt: "Catacumbas da Cripta",
    biome: "crypt",
    safetyTier: "hostile",
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.cavern,
    retreatOption: {
      labelPt: "Recuar até a capela externa de Irmã Celina (30 min)",
      safetyTier: "safe",
      biome: "forest-road",
      travelMinutes: 30,
      sceneImageUrl: "/campaign/valedoria/scenes/ch04-irma-celina-poster.webp",
    },
  },
  "ch05-ponte-dos-exilados": {
    chapterId: "ch05-ponte-dos-exilados",
    locationLabelPt: "Margem da Ponte dos Exilados",
    biome: "river-bridge",
    safetyTier: "wild",
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.river,
    retreatOption: {
      labelPt: "Recuar ao abrigo dos refugiados de Brena (30 min)",
      safetyTier: "safe",
      biome: "river-bridge",
      travelMinutes: 30,
      sceneImageUrl: "/campaign/valedoria/scenes/ch05-brena-ponte-poster.webp",
    },
  },
  "ch06-floresta-esquecida": {
    chapterId: "ch06-floresta-esquecida",
    locationLabelPt: "Trilha da Floresta Esquecida",
    biome: "deep-forest",
    safetyTier: "wild",
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.forest,
    retreatOption: {
      labelPt: "Recuar até o abrigo de Nilo na orla (30 min)",
      safetyTier: "safe",
      biome: "forest-road",
      travelMinutes: 30,
      sceneImageUrl: CAMP_NARRATIVE_MEDIA.ch06NiloShelter,
    },
  },
  "ch07-desfiladeiro": {
    chapterId: "ch07-desfiladeiro",
    locationLabelPt: "Desfiladeiro da Garganta de Pedra",
    biome: "mountain-gorge",
    safetyTier: "hostile",
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.gorge,
    retreatOption: {
      labelPt: "Recuar até o abrigo rochoso da entrada (30 min)",
      safetyTier: "wild",
      biome: "mountain-gorge",
      travelMinutes: 30,
      sceneImageUrl: "/campaign/valedoria/scenes/ch07-poster.webp",
    },
  },
  "ch08-torre-de-racha-pedra": {
    chapterId: "ch08-torre-de-racha-pedra",
    locationLabelPt: "Arredores da Torre de Racha-Pedra",
    biome: "fortress-ruins",
    safetyTier: "hostile",
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.ruins,
    retreatOption: {
      labelPt: "Recuar à mata protegida além da muralha (30 min)",
      safetyTier: "wild",
      biome: "forest-road",
      travelMinutes: 30,
      sceneImageUrl: "/campaign/valedoria/scenes/ch08-poster.webp",
    },
  },
  "ch09-passagem-inundada": {
    chapterId: "ch09-passagem-inundada",
    locationLabelPt: "Passagem Inundada do Aqueduto",
    biome: "aqueduct-river",
    safetyTier: "hostile",
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.river,
    retreatOption: {
      labelPt: "Recuar até a plataforma seca de Tavio (30 min)",
      safetyTier: "wild",
      biome: "river-bridge",
      travelMinutes: 30,
      sceneImageUrl: "/campaign/valedoria/scenes/ch09-poster.webp",
    },
  },
  "ch10-cidade-sitiada": {
    chapterId: "ch10-cidade-sitiada",
    locationLabelPt: "Ruas da Cidade Sitiada",
    biome: "besieged-city",
    safetyTier: "hostile",
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.cityAbyss,
    retreatOption: {
      labelPt: "Recuar ao abrigo guarnecido da Capitã Maíra (30 min)",
      safetyTier: "safe",
      biome: "besieged-city",
      travelMinutes: 30,
      sceneImageUrl: "/campaign/valedoria/scenes/ch10-poster.webp",
    },
  },
  "ch11-ultimo-sineiro": {
    chapterId: "ch11-ultimo-sineiro",
    locationLabelPt: "Acesso ao Campanário de Valdória",
    biome: "bell-tower",
    safetyTier: "hostile",
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.cityAbyss,
    retreatOption: {
      labelPt: "Recuar à guarita externa do pátio (30 min)",
      safetyTier: "wild",
      biome: "besieged-city",
      travelMinutes: 30,
      sceneImageUrl: "/campaign/valedoria/scenes/ch11-poster.webp",
    },
  },
  "ch12-coracao-do-abismo": {
    chapterId: "ch12-coracao-do-abismo",
    locationLabelPt: "Alicerces sob Valdória",
    biome: "abyss-ruins",
    safetyTier: "hostile",
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.cityAbyss,
    retreatOption: {
      labelPt: "Recuar até o vestíbulo dos alicerces (30 min)",
      safetyTier: "wild",
      biome: "bell-tower",
      travelMinutes: 30,
      sceneImageUrl: "/campaign/valedoria/scenes/ch12-poster.webp",
    },
  },
};

const CAMP_PARTY_SPAWNS: Position[] = [
  { x: 6, y: 4 },
  { x: 8, y: 4 },
  { x: 5, y: 5 },
  { x: 9, y: 5 },
  { x: 6, y: 6 },
  { x: 8, y: 6 },
];

const CAMP_ENEMY_SPAWNS: Position[] = [
  { x: 5, y: 0 },
  { x: 9, y: 0 },
  { x: 12, y: 1 },
  { x: 3, y: 1 },
  { x: 14, y: 4 },
  { x: 1, y: 4 },
];

const campfirePreset = LIGHT_SOURCE_PRESETS.campfire;

function makeNightCampEncounter(spec: {
  id: string;
  title: string;
  objective: string;
  background: string;
  scenarioName: string;
  rosterStrategy: CampaignEncounterSpec["rosterStrategy"];
  baseSeed: number;
  recommendedLevel: number;
}): CampaignEncounterSpec {
  return {
    id: spec.id,
    title: spec.title,
    objective: spec.objective,
    recommendedLevel: spec.recommendedLevel,
    map: {
      width: CAMPFIRE_CLEARING_MAP.width,
      height: CAMPFIRE_CLEARING_MAP.height,
      walls: [...CAMPFIRE_CLEARING_MAP.walls],
      transparentWalls: [...(CAMPFIRE_CLEARING_MAP.transparentWalls ?? [])],
      background: spec.background,
      scenarioName: spec.scenarioName,
    },
    vision: {
      enabled: true,
      mode: "party",
      ambientLight: "darkness",
      lightSources: [
        {
          id: `${spec.id}-campfire`,
          label: campfirePreset.label,
          kind: "campfire",
          anchor: { kind: "cell", position: { ...CAMPFIRE_CELL } },
          brightFeet: campfirePreset.brightFeet,
          dimFeet: campfirePreset.dimFeet,
          active: true,
          colorHex: campfirePreset.colorHex,
        },
      ],
    },
    partySpawns: CAMP_PARTY_SPAWNS,
    enemySpawns: CAMP_ENEMY_SPAWNS,
    rosterStrategy: spec.rosterStrategy,
    baseSeed: spec.baseSeed,
    pilotRewards: {
      storyXpEach: 0,
      milestoneTitle: spec.title,
      clueItems: [],
    },
  };
}

export const QUIET_NIGHT_EVENT: DynamicCampEventSpec = {
  id: "camp-quiet-night",
  titlePt: "Noite tranquila sob vigília",
  kind: "quiet",
  biomes: [
    "forest-road",
    "mill-ruins",
    "mine-cavern",
    "crypt",
    "river-bridge",
    "deep-forest",
    "mountain-gorge",
    "fortress-ruins",
    "aqueduct-river",
    "besieged-city",
    "bell-tower",
    "abyss-ruins",
  ],
  weight: 0,
  sceneImageUrl: CAMP_NARRATIVE_MEDIA.forest,
  signalPromptPt:
    "As brasas crepitam baixo enquanto os turnos de vigília se sucedem sem ameaças. O silêncio da noite permite um repouso completo.",
  accessibleCuePt: "Noite silenciosa e sem incidentes ao redor do acampamento.",
  choices: [],
};

/**
 * Catálogo completo dos 12 encontros noturnos reutilizáveis (Fatias D + E):
 * - Protótipos D (1–3): camp-wolf-ring, camp-goblin-thieves, camp-storm
 * - Lote E1 (4–6): camp-orc-patrol, camp-spider-web, camp-undead-watch
 * - Lote E2 (7–9): camp-bat-roost, camp-river-flood, camp-ruin-sentinel
 * - Lote E3 (10–12): camp-travelers, camp-predator, camp-cult-watch
 */
export const DYNAMIC_CAMP_EVENTS: readonly DynamicCampEventSpec[] = [
  // 1) camp-wolf-ring (Fatia D — protótipo vertical #1)
  {
    id: "camp-wolf-ring",
    titlePt: "Cerco da Matilha na Clareira",
    kind: "threat",
    biomes: ["forest-road", "deep-forest", "mill-ruins", "river-bridge"],
    weight: 10,
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.forest,
    signalPromptPt:
      "Uivos curtos ecoam em semicírculo além do limite da fogueira. Olhos pálidos brilham entre os arbustos úmidos enquanto a matilha testa o perímetro.",
    accessibleCuePt: "Uivos próximos e passos leves circulando a clareira além das chamas.",
    watchStealthDc: 12,
    combatEncounter: makeNightCampEncounter({
      id: "valdoria-camp-wolf-ring",
      title: "Cerco da Matilha na Clareira",
      objective: "Afaste ou derrote a matilha que cercou o acampamento noturno.",
      background: "/maps/clareira.jpg",
      scenarioName: "Clareira Noturna — Cerco de Lobos",
      rosterStrategy: "wolves-caravan-ch01",
      baseSeed: 8101,
      recommendedLevel: 2,
    }),
    choices: [
      {
        id: "deter-fire-food",
        labelPt: "Afastar provisões e erguer tochas (Sobrevivência)",
        descriptionPt:
          "Protege os suprimentos, agita brasas no perímetro e intimida a matilha para que busque presa mais fácil.",
        skillId: "survival",
        baseDc: 13,
        escalateToCombatOnFail: true,
        successTextPt:
          "As faíscas e o grito firme rompem a investida: o lobo alfa recua para a mata e a matilha se dispersa sem ferir ninguém.",
        failureTextPt:
          "Famintos demais para recuar, os lobos avançam pelo lado escuro da clareira!",
      },
      {
        id: "douse-and-withdraw",
        labelPt: "Apagar a fogueira e recuar em silêncio (Furtividade)",
        descriptionPt:
          "Cobrir as brasas com terra e deslocar o grupo para uma elevação segura (+30 min).",
        skillId: "move-silently",
        baseDc: 13,
        extraDelayMinutes: 30,
        escalateToCombatOnFail: true,
        successTextPt:
          "O grupo se afasta em silêncio antes que a matilha feche o cerco e monta vigília em terreno seguro.",
        failureTextPt:
          "Um galho estala sob as botas — os lobos fecham a distância imediatamente!",
      },
      {
        id: "defend-camp",
        labelPt: "Defender o acampamento em combate",
        descriptionPt: "Sacar armas e enfrentar a matilha no perímetro iluminado pela fogueira.",
        triggersCombat: true,
        successTextPt: "O grupo entra em posição de combate na clareira.",
        failureTextPt: "O grupo entra em posição de combate na clareira.",
      },
    ],
  },

  // 2) camp-goblin-thieves (Fatia D — protótipo vertical #2)
  {
    id: "camp-goblin-thieves",
    titlePt: "Batedores na Sombra das Mochilas",
    kind: "threat",
    biomes: ["forest-road", "mill-ruins", "river-bridge", "fortress-ruins"],
    weight: 10,
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.ruins,
    signalPromptPt:
      "Uma fivela metálica range junto às mochilas empilhadas perto das pedras. Silhuetas baixas rastejam tentando arrastar provisões sem acordar o acampamento.",
    accessibleCuePt: "Ruído de mochila sendo mexida e passos apressados atrás das pedras.",
    watchStealthDc: 13,
    combatEncounter: makeNightCampEncounter({
      id: "valdoria-camp-goblin-thieves",
      title: "Batedores Goblins no Acampamento",
      objective: "Intercepte os batedores goblins antes que saqueiem o grupo.",
      background: "/maps/ruinas.jpg",
      scenarioName: "Acampamento nas Ruínas — Batedores Goblins",
      rosterStrategy: "goblins-mill-ambush",
      baseSeed: 8102,
      recommendedLevel: 2,
    }),
    choices: [
      {
        id: "catch-and-intimidate",
        labelPt: "Flagrar e intimidar os ladrões (Intimidar)",
        descriptionPt:
          "Gritar o alerta e cercar a rota de fuga para forçá-los a largar as mochilas e fugir.",
        skillId: "intimidate",
        baseDc: 13,
        escalateToCombatOnFail: true,
        successTextPt:
          "Assustados ao serem flagrados de frente, os batedores soltam a mochila intacta e fogem na escuridão sem luta.",
        failureTextPt:
          "Um dos goblins assobia chamando os outros da sombra — as lâminas curtas brilham!",
      },
      {
        id: "spot-and-intercept",
        labelPt: "Cortar a fuga e recuperar os bens (Observar)",
        descriptionPt:
          "Identificar o segundo batedor escondido e cercar o saque antes que escapem (+15 min).",
        skillId: "spot",
        baseDc: 14,
        extraDelayMinutes: 15,
        escalateToCombatOnFail: false,
        successTextPt:
          "Você localiza o batedor oculto na pedra; sem surpresa, o bando abandona o roubo e desaparece pela estrada.",
        failureTextPt:
          "Os goblins fogem apressados ao ouvir o alarme; vocês salvam o equipamento principal, mas perdem tempo reorganizando o acampamento.",
      },
      {
        id: "fight-thieves",
        labelPt: "Enfrentar os batedores em combate",
        descriptionPt: "Bloquear a saída das ruínas e resolver a incursão no tabuleiro 3D.",
        triggersCombat: true,
        successTextPt: "O grupo cerca os invasores no perímetro do acampamento.",
        failureTextPt: "O grupo cerca os invasores no perímetro do acampamento.",
      },
    ],
  },

  // 3) camp-storm (Fatia D — protótipo vertical #3: noite interrompida SEM inimigo!)
  {
    id: "camp-storm",
    titlePt: "Tempestade na Encosta",
    kind: "hazard",
    biomes: ["forest-road", "mountain-gorge", "river-bridge", "deep-forest", "fortress-ruins"],
    weight: 9,
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.storm,
    signalPromptPt:
      "Rajadas geladas varrem a encosta acompanhadas de trovões secos e chuva forte. A lona ameaça rasgar e a fogueira chia sob o aguaceiro — não há inimigos, mas o descanso está em risco.",
    accessibleCuePt: "Vento forte, trovões e chuva intensa apagando a fogueira.",
    choices: [
      {
        id: "fortify-shelter",
        labelPt: "Reforçar o abrigo e proteger mantimentos (Sobrevivência)",
        descriptionPt:
          "Ancorar lonas, abrir valeta de drenagem e salvar o descanso com mínimo atraso (+30 min).",
        skillId: "survival",
        baseDc: 13,
        extraDelayMinutes: 30,
        hazardFailDamageDice: "1d4",
        successTextPt:
          "A valeta desvia a enxurrada e o abrigo resiste firme ao vendaval. O grupo seca o equipamento e pode retomar o sono.",
        failureTextPt:
          "A rajada derruba uma estaca e encharca parte da vigília, causando escoriações leves antes de estabilizarem o abrigo.",
      },
      {
        id: "wait-out-storm",
        labelPt: "Recolher equipamentos e aguardar a passagem (+2h)",
        descriptionPt:
          "Sem arriscar ferimentos: prioriza segurança dos mantimentos e aceita atraso de 2 horas no relógio.",
        extraDelayMinutes: 120,
        successTextPt:
          "Vocês abrigam as mochilas sob a rocha até a tempestade diminuir após duas horas, sem danos ao grupo.",
        failureTextPt:
          "Vocês aguardam a tempestade diminuir após duas horas.",
      },
    ],
  },

  // 4) camp-orc-patrol (Lote E1)
  {
    id: "camp-orc-patrol",
    titlePt: "Patrulha Orc pela Estrada de Pedras",
    kind: "threat",
    biomes: ["river-bridge", "fortress-ruins", "mountain-gorge", "forest-road"],
    weight: 9,
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.ruins,
    signalPromptPt:
      "Botas pesadas e ordens guturais aproximam-se em cadência militar pela estrada de pedras. Uma patrulha hostil rastreia fumaça na redondeza.",
    accessibleCuePt: "Passos cadenciados de patrulha armada e vozes ásperas na estrada próxima.",
    watchStealthDc: 11,
    combatEncounter: makeNightCampEncounter({
      id: "valdoria-camp-orc-patrol",
      title: "Patrulha Orc Noturna",
      objective: "Contenha a patrulha orc antes que chame reforços.",
      background: "/maps/ruinas.jpg",
      scenarioName: "Estrada de Pedras — Patrulha Orc",
      rosterStrategy: "orcs-bridge-camp",
      baseSeed: 8104,
      recommendedLevel: 4,
    }),
    choices: [
      {
        id: "hide-patrol",
        labelPt: "Cobrir as brasas e ocultar o grupo (Esconder-se)",
        descriptionPt: "Manter silêncio absoluto atrás dos muros baixos até a patrulha passar (+20 min).",
        skillId: "hide",
        baseDc: 14,
        extraDelayMinutes: 20,
        escalateToCombatOnFail: true,
        successTextPt:
          "A patrulha passa a poucos metros sem notar o abrigo encoberto e segue adiante pela estrada.",
        failureTextPt:
          "Um braseiro mal apagado denuncia o abrigo — o líder da patrulha ergue o machado!",
      },
      {
        id: "parley-bluff",
        labelPt: "Desviar a patrulha com blefe de falsa ronda (Blefar)",
        descriptionPt:
          "Simular escolta numerosa ou enviar um falso rastro sonoro para afastar os batedores.",
        skillId: "bluff",
        baseDc: 14,
        escalateToCombatOnFail: true,
        successTextPt:
          "Os orcs hesitam diante da impressão de uma tropa maior e recuam pela encosta sem combate.",
        failureTextPt:
          "A patrulha percebe o estratagema e fecha cerco sobre o acampamento!",
      },
      {
        id: "fight-patrol",
        labelPt: "Interceptar e conter a patrulha em combate",
        descriptionPt: "Atacar antes que eles organizem reforços no terreno iluminado.",
        triggersCombat: true,
        successTextPt: "O grupo intercepta a patrulha em combate tático.",
        failureTextPt: "O grupo intercepta a patrulha em combate tático.",
      },
    ],
  },

  // 5) camp-spider-web (Lote E1)
  {
    id: "camp-spider-web",
    titlePt: "Fios Silenciosos entre as Árvores",
    kind: "threat",
    biomes: ["deep-forest", "mine-cavern", "crypt"],
    weight: 9,
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.forest,
    signalPromptPt:
      "O bosque cai em silêncio súbito. Sob o reflexo da fogueira, fios espessos de teia descem dos galhos fechando a saída norte do acampamento.",
    accessibleCuePt: "Silêncio anormal no bosque e fios espessos balançando sob a luz da fogueira.",
    watchStealthDc: 14,
    combatEncounter: makeNightCampEncounter({
      id: "valdoria-camp-spider-web",
      title: "Caçadoras de Teia no Bosque",
      objective: "Rompa o cerco das aranhas monstruosas e proteja o perímetro.",
      background: "/maps/clareira.jpg",
      scenarioName: "Bosque Fechado — Teias Noturnas",
      rosterStrategy: "spiders-forest-scouts",
      baseSeed: 8105,
      recommendedLevel: 4,
    }),
    choices: [
      {
        id: "cut-web-escape",
        labelPt: "Cortar rota limpa e recolher aliados (Sobrevivência)",
        descriptionPt:
          "Abrir passagem segura antes que as aranhas desçam das copas e deslocar o acampamento (+30 min).",
        skillId: "survival",
        baseDc: 14,
        extraDelayMinutes: 30,
        escalateToCombatOnFail: true,
        successTextPt:
          "Vocês cortam os fios mestres com tochas e lâminas, recuando para terreno limpo sem sofrer emboscada.",
        failureTextPt:
          "Ao romper o fio principal, as aranhas descem de imediato sobre a clareira!",
      },
      {
        id: "fight-spiders",
        labelPt: "Proteger a fogueira e enfrentar as aranhas",
        descriptionPt: "Manter posição junto ao fogo e combater as caçadoras.",
        triggersCombat: true,
        successTextPt: "O grupo assume formação defensiva contra as aranhas.",
        failureTextPt: "O grupo assume formação defensiva contra as aranhas.",
      },
    ],
  },

  // 6) camp-undead-watch (Lote E1 — estritamente restrito a biomas sombrios/cripta!)
  {
    id: "camp-undead-watch",
    titlePt: "Raspagem de Ossos na Escuridão",
    kind: "threat",
    biomes: ["crypt", "besieged-city", "abyss-ruins"],
    weight: 10,
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.cavern,
    signalPromptPt:
      "Um frio súbito invade o corredor de pedra acompanhado pela raspagem ritmada de ossos e lâminas enferrujadas arrastando-se no escuro.",
    accessibleCuePt: "Raspagem metálica e estalos secos de ossos avançando pela penumbra.",
    watchStealthDc: 12,
    combatEncounter: makeNightCampEncounter({
      id: "valdoria-camp-undead-watch",
      title: "Vigília dos Mortos-Vivos",
      objective: "Repila ou destrua os mortos-vivos que rondam o abrigo.",
      background: "/maps/masmorra.jpg",
      scenarioName: "Catacumba Noturna — Ronda de Esqueletos",
      rosterStrategy: "undead-crypt-skeletons",
      baseSeed: 8106,
      recommendedLevel: 3,
    }),
    choices: [
      {
        id: "holy-ward-withdraw",
        labelPt: "Erguer sinal sagrado e recuar pela lateral (Conhecimento)",
        descriptionPt:
          "Reconhecer o padrão cego da ronda de mortos-vivos e guiar o grupo para fora da rota (+25 min).",
        skillId: "knowledge",
        baseDc: 13,
        extraDelayMinutes: 25,
        escalateToCombatOnFail: true,
        successTextPt:
          "Você identifica o trajeto mecânico da ronda e conduz o grupo em segurança por um nicho lateral.",
        failureTextPt:
          "Os mortos-vivos percebem o calor da fogueira e avançam implacáveis!",
      },
      {
        id: "douse-and-hide",
        labelPt: "Apagar luzes e permanecer imóvel (Furtividade)",
        descriptionPt: "Evitar atrair a ronda no corredor escuro (+20 min).",
        skillId: "move-silently",
        baseDc: 14,
        extraDelayMinutes: 20,
        escalateToCombatOnFail: true,
        successTextPt: "A ronda arrasta-se adiante na escuridão sem descobrir o grupo.",
        failureTextPt: "Um passo ecoa na pedra fria — os esqueletos viram-se em direção ao abrigo!",
      },
      {
        id: "fight-undead",
        labelPt: "Enfrentar os mortos-vivos em combate",
        descriptionPt: "Combater a ronda (Expulsar Mortos-Vivos e armas de impacto são decisivos).",
        triggersCombat: true,
        successTextPt: "O grupo prepara armas e símbolos sagrados para o confronto.",
        failureTextPt: "O grupo prepara armas e símbolos sagrados para o confronto.",
      },
    ],
  },

  // 7) camp-bat-roost (Lote E2)
  {
    id: "camp-bat-roost",
    titlePt: "Asas Inquietas no Teto da Caverna",
    kind: "threat",
    biomes: ["mine-cavern", "mountain-gorge", "crypt"],
    weight: 9,
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.cavern,
    signalPromptPt:
      "Guinchos agudos e o bater pesado de asas ecoam das fendas acima do acampamento. A fumaça da fogueira começa a agitar um poleiro de morcegos atrozes.",
    accessibleCuePt: "Guinchos agudos e revoada de asas pesadas no alto das rochas.",
    watchStealthDc: 13,
    combatEncounter: makeNightCampEncounter({
      id: "valdoria-camp-bat-roost",
      title: "Poleiro de Morcegos Atrozes",
      objective: "Proteja o abrigo e afaste os morcegos atrozes em voo.",
      background: "/maps/masmorra.jpg",
      scenarioName: "Abrigo Rochoso — Poleiro Noturno",
      rosterStrategy: "bats-gorge-swarm",
      baseSeed: 8107,
      recommendedLevel: 4,
    }),
    choices: [
      {
        id: "douse-lantern-quiet",
        labelPt: "Abafar a fumaça e reduzir luzes em silêncio (Furtividade)",
        descriptionPt:
          "Evitar perturbar o poleiro acima, protegendo lanternas e aguardando a revoada acalmar (+25 min).",
        skillId: "move-silently",
        baseDc: 13,
        extraDelayMinutes: 25,
        escalateToCombatOnFail: true,
        successTextPt:
          "Com a fumaça contida e silêncio firme, as criaturas voltam a se acomodar nas fendas altas.",
        failureTextPt:
          "Um clarão súbito espanta o poleiro inteiro — os morcegos mergulham em ataque!",
      },
      {
        id: "fight-bats",
        labelPt: "Defender a rota e enfrentar os morcegos atrozes",
        descriptionPt: "Manter as lanternas protegidas e combater os atacantes aéreos.",
        triggersCombat: true,
        successTextPt: "O grupo ergue armas e escudos contra o mergulho dos morcegos.",
        failureTextPt: "O grupo ergue armas e escudos contra o mergulho dos morcegos.",
      },
    ],
  },

  // 8) camp-river-flood (Lote E2 — perigo ambiental SEM combate obrigatório!)
  {
    id: "camp-river-flood",
    titlePt: "Cheia Súbita na Margem do Rio",
    kind: "hazard",
    biomes: ["river-bridge", "aqueduct-river", "deep-forest"],
    weight: 9,
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.river,
    signalPromptPt:
      "O murmúrio do rio vira estrondo grave enquanto a água barrenta sobe rápido pela margem, ameaçando alagar mochilas e apagar o acampamento.",
    accessibleCuePt: "Som crescente de correnteza invadindo a margem e umedecendo o solo do acampamento.",
    choices: [
      {
        id: "evacuate-gear",
        labelPt: "Evacuar equipamentos e alcançar o barranco alto (Sobrevivência)",
        descriptionPt:
          "Identificar a rota seca rapidamente, resgatar mantimentos e remontar abrigo no alto (+35 min).",
        skillId: "survival",
        baseDc: 13,
        extraDelayMinutes: 35,
        hazardFailDamageDice: "1d4",
        successTextPt:
          "Vocês recolhem tudo antes da onda principal e alcançam um platô seco onde o descanso pode prosseguir.",
        failureTextPt:
          "A água lamacenta derruba parte do grupo na subida, causando contusões leves antes de alcançarem o terreno seco.",
      },
      {
        id: "cross-high-bank",
        labelPt: "Recuar com calma carregando todos os aliados (+90 min)",
        descriptionPt:
          "Priorizar segurança total sem pressa nem risco de ferimentos, aceitando atraso maior no relógio.",
        extraDelayMinutes: 90,
        successTextPt:
          "Com cautela e cordas de apoio, todos cruzam para a margem elevada sem perdas nem ferimentos.",
        failureTextPt:
          "Todos alcançam a margem elevada com segurança.",
      },
    ],
  },

  // 9) camp-ruin-sentinel (Lote E2)
  {
    id: "camp-ruin-sentinel",
    titlePt: "Mecanismo Desperto nas Ruínas",
    kind: "threat",
    biomes: ["mill-ruins", "fortress-ruins", "bell-tower", "abyss-ruins"],
    minPartyLevel: 3,
    weight: 8,
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.ruins,
    signalPromptPt:
      "Um estalo de pedra e contrapeso ressoa na parede antiga ao lado do acampamento. Uma figura esculpida desprende-se do arco de pedra em alerta.",
    accessibleCuePt: "Estalo mecânico de pedra antiga e movimento pesado no arco das ruínas.",
    watchStealthDc: 13,
    combatEncounter: makeNightCampEncounter({
      id: "valdoria-camp-ruin-sentinel",
      title: "Sentinela das Ruínas",
      objective: "Desative ou derrote a sentinela guardiã desperta pelo mecanismo.",
      background: "/maps/ruinas.jpg",
      scenarioName: "Ruína de Pedra — Sentinela Guardiã",
      rosterStrategy: "gargoyles-gorge-sentinels",
      baseSeed: 8109,
      recommendedLevel: 4,
    }),
    choices: [
      {
        id: "disable-mechanism",
        labelPt: "Interromper o gatilho de pedra (Operar Mecanismo)",
        descriptionPt: "Travar o contrapeso da placa antiga antes que a sentinela complete a ativação.",
        skillId: "disable-device",
        baseDc: 15,
        escalateToCombatOnFail: true,
        successTextPt:
          "O contrapeso trava no encaixe original: a sentinela recua ao nicho de pedra e o silêncio retorna.",
        failureTextPt:
          "O mecanismo dispara por completo — a sentinela de pedra salta sobre a clareira!",
      },
      {
        id: "bypass-perimeter",
        labelPt: "Estudar o alcance do vigia e afastar-se (Procurar)",
        descriptionPt: "Identificar a linha de gatilho no piso e acampar fora da zona vigiada (+30 min).",
        skillId: "search",
        baseDc: 14,
        extraDelayMinutes: 30,
        escalateToCombatOnFail: true,
        successTextPt:
          "Você localiza as marcas de fronteira no ladrilho; fora do perímetro, a sentinela volta à imobilidade.",
        failureTextPt:
          "Um passo aciona outra placa de pressão e a sentinela parte ao ataque!",
      },
      {
        id: "fight-sentinel",
        labelPt: "Enfrentar a sentinela guardiã em combate",
        descriptionPt: "Preparar formação tática e destruir a ameaça nas ruínas.",
        triggersCombat: true,
        successTextPt: "O grupo enfrenta a sentinela das ruínas.",
        failureTextPt: "O grupo enfrenta a sentinela das ruínas.",
      },
    ],
  },

  // 10) camp-travelers (Lote E3 — encontro SOCIAL honesto, sem pressupor traição!)
  {
    id: "camp-travelers",
    titlePt: "Viajantes na Encruzilhada",
    kind: "social",
    biomes: ["forest-road", "mill-ruins", "river-bridge", "besieged-city"],
    weight: 9,
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.forest,
    signalPromptPt:
      "Duas figuras cansadas com capas de chuva aproximam-se de mãos erguidas pela estrada, pedindo abrigo perto do fogo até a chuva fina passar.",
    accessibleCuePt: "Vozes humanas calmas chamando da estrada e pedindo permissão para se aproximar da fogueira.",
    choices: [
      {
        id: "share-fire-rumor",
        labelPt: "Oferecer lugar junto ao fogo e conversar (Diplomacia)",
        descriptionPt:
          "Receber os viajantes com cordialidade, trocar notícias seguras sobre a estrada e revezar atenção (+20 min).",
        skillId: "diplomacy",
        baseDc: 11,
        extraDelayMinutes: 20,
        successTextPt:
          "Eram mercadores atrasados de uma aldeia vizinha. Gratos pelo calor da fogueira, compartilham notícias úteis sobre os desvios da estrada e partem em paz antes do amanhecer.",
        failureTextPt:
          "Os viajantes agradecem em silêncio, aquecem-se rapidamente e seguem caminho sem causar problemas.",
      },
      {
        id: "verify-intentions",
        labelPt: "Observar postura e intenções antes de convidar (Sentir Motivação)",
        descriptionPt:
          "Avaliar honestamente se carregam armas ocultas ou se são apenas viajantes exaustos (+15 min).",
        skillId: "sense-motive",
        baseDc: 12,
        extraDelayMinutes: 15,
        successTextPt:
          "Você confirma que são apenas viajantes exaustos sem intenções hostis. A companhia serena ajuda a manter o turno de vigília alerta.",
        failureTextPt:
          "Apesar da cautela, eles respeitam a distância pedida e montam abrigo próprio mais adiante na estrada.",
      },
      {
        id: "polite-refusal",
        labelPt: "Recusar educadamente e manter perímetro fechado",
        descriptionPt:
          "Indicar a direção do posto mais próximo e manter a vigília sem deixar desconhecidos entrarem.",
        extraDelayMinutes: 10,
        successTextPt:
          "Os viajantes compreendem a prudência nos tempos atuais, agradecem a indicação e seguem viagem sem incidente.",
        failureTextPt:
          "Os viajantes seguem viagem sem incidente.",
      },
    ],
  },

  // 11) camp-predator (Lote E3)
  {
    id: "camp-predator",
    titlePt: "Rastro de Predador Junto à Água",
    kind: "threat",
    biomes: ["deep-forest", "aqueduct-river", "forest-road"],
    weight: 8,
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.river,
    signalPromptPt:
      "Garradas frescas marcam a lama junto à água escura e um rosnado grave vibra nos juncos. Um predador territorial ronda a margem farejando o cheiro de ferimentos.",
    accessibleCuePt: "Rosnado grave entre os juncos úmidos e água agitada próxima à margem.",
    watchStealthDc: 13,
    combatEncounter: makeNightCampEncounter({
      id: "valdoria-camp-predator",
      title: "Predador da Margem",
      objective: "Proteja os feridos e afaste o predador territorial da margem.",
      background: "/maps/pantano.jpg",
      scenarioName: "Margem Úmida — Predador Noturno",
      rosterStrategy: "wolves-caravan-ch01",
      baseSeed: 8111,
      recommendedLevel: 3,
    }),
    choices: [
      {
        id: "lure-away-trail",
        labelPt: "Desviar o rastro do predador (Sobrevivência)",
        descriptionPt:
          "Atrair a atenção da fera para longe dos feridos usando isca e vento a favor (+25 min).",
        skillId: "survival",
        baseDc: 14,
        extraDelayMinutes: 25,
        escalateToCombatOnFail: true,
        successTextPt:
          "O predador segue a pista desviada para dentro do pântano, deixando o acampamento em paz.",
        failureTextPt:
          "A fera ignora o desvio e avança direto pelos juncos contra o perímetro!",
      },
      {
        id: "fight-predator",
        labelPt: "Proteger os feridos e enfrentar o predador",
        descriptionPt: "Manter linha firme à frente dos aliados vulneráveis em combate.",
        triggersCombat: true,
        successTextPt: "O grupo posiciona-se entre o predador e os aliados feridos.",
        failureTextPt: "O grupo posiciona-se entre o predador e os aliados feridos.",
      },
    ],
  },

  // 12) camp-cult-watch (Lote E3 — Valdória tardia, ZERO spoiler da história!)
  {
    id: "camp-cult-watch",
    titlePt: "Vozes Baixas e Lanterna Velada",
    kind: "threat",
    biomes: ["bell-tower", "abyss-ruins", "besieged-city", "crypt"],
    minPartyLevel: 5,
    weight: 8,
    sceneImageUrl: CAMP_NARRATIVE_MEDIA.cityAbyss,
    signalPromptPt:
      "Um feixe fraco de lanterna velada atravessa os arcos escuros das ruínas acompanhado de sussurros cadenciados. Batedores hostis vasculham o setor à noite.",
    accessibleCuePt: "Luz encoberta de lanterna movendo-se entre os arcos e sussurros distantes.",
    watchStealthDc: 14,
    combatEncounter: makeNightCampEncounter({
      id: "valdoria-camp-cult-watch",
      title: "Ronda Velada nas Ruínas",
      objective: "Interrompa a ronda noturna ou abra rota de retirada segura.",
      background: "/maps/ruinas.jpg",
      scenarioName: "Ruínas de Valdória — Ronda Noturna",
      rosterStrategy: "undead-city-gate",
      baseSeed: 8112,
      recommendedLevel: 6,
    }),
    choices: [
      {
        id: "investigate-and-slip",
        labelPt: "Observar a ronda à distância e recuar sem alarme (Observar)",
        descriptionPt:
          "Anotar o horário da ronda nas ruínas e manter o abrigo oculto até a luz afastar-se (+30 min).",
        skillId: "spot",
        baseDc: 15,
        extraDelayMinutes: 30,
        escalateToCombatOnFail: true,
        successTextPt:
          "Vocês acompanham o trajeto da lanterna velada sem serem vistos e retomam a vigília com vantagem tática.",
        failureTextPt:
          "A luz da lanterna varre o arco onde vocês se abrigavam — a ronda fecha o cerco!",
      },
      {
        id: "disrupt-signal",
        labelPt: "Dispersar a ronda com alerta intimidador (Intimidar)",
        descriptionPt: "Interromper a vigília rival antes que consolidem posição.",
        skillId: "intimidate",
        baseDc: 15,
        escalateToCombatOnFail: true,
        successTextPt:
          "Surpreendidos pela reação coordenada, os vultos apagam a lanterna e recuam pelas vielas.",
        failureTextPt:
          "A ronda não recua e avança sobre o acampamento!",
      },
      {
        id: "fight-cult-watch",
        labelPt: "Interromper a ronda em combate",
        descriptionPt: "Enfrentar a patrulha noturna diretamente no tabuleiro tático.",
        triggersCombat: true,
        successTextPt: "O grupo intercepta a ronda noturna.",
        failureTextPt: "O grupo intercepta a ronda noturna.",
      },
    ],
  },
];

const LEGACY_CHAPTER_CAMP_ID_ALIASES: Readonly<Record<string, string>> = {
  "ch07-garganta-de-pedra": "ch07-desfiladeiro",
  "ch11-campanario-de-valdoria": "ch11-ultimo-sineiro",
};

function findChapterCampContext(chapterId: string): ChapterCampContextSpec | undefined {
  const canonicalId = LEGACY_CHAPTER_CAMP_ID_ALIASES[chapterId] ?? chapterId;
  return CHAPTER_CAMP_CONTEXTS[canonicalId];
}

export function getChapterCampContext(chapterId: string): ChapterCampContextSpec {
  return (
    findChapterCampContext(chapterId) ??
    CHAPTER_CAMP_CONTEXTS["ch01-caravana-perdida"]!
  );
}

export function getDynamicCampEventById(eventId: string): DynamicCampEventSpec | undefined {
  if (eventId === QUIET_NIGHT_EVENT.id) return QUIET_NIGHT_EVENT;
  return DYNAMIC_CAMP_EVENTS.find((e) => e.id === eventId);
}

export function listEligibleDynamicCampEvents(
  biome: CampBiomeId,
  partyAvgLevel: number,
): DynamicCampEventSpec[] {
  return DYNAMIC_CAMP_EVENTS.filter(
    (ev) =>
      ev.biomes.includes(biome) &&
      (ev.minPartyLevel === undefined || partyAvgLevel >= ev.minPartyLevel),
  );
}

export function resolveDynamicCampSceneImageUrl(
  camp: DynamicCampBannerStateLike,
  revealedEvent?: DynamicCampEventSpec,
): string {
  const chapterCtx = findChapterCampContext(camp.chapterId);
  const event =
    camp.phase !== "planning" && camp.revealedEventId
      ? (revealedEvent ?? getDynamicCampEventById(camp.revealedEventId))
      : undefined;
  return resolveCampBannerImageUrl(camp, chapterCtx, event);
}
