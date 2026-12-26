import type { CampaignEncounterSpec, CampaignJourneyDefinition } from "./types";
import type { Position, TerrainLayout } from "@/lib/rules/types";

/**
 * Contrato de mídia do Capítulo 11 (Último Sineiro — Campanário de Bronze).
 * Usa fallback real existente em disco + prosa completa enquanto vídeos finais são opcionais.
 */
export const CHAPTER11_MEDIA_CONTRACT = {
  introVideo: "/campaign/valedoria/ch11-intro.mp4",
  poster: "/campaign/valedoria/scenes/ch11-poster.webp",
  confessionPoster: "/campaign/valedoria/scenes/ch11-confession-poster.webp",
  odranPoster: "/campaign/valedoria/scenes/ch11-odran-poster.webp",
  branchBalcony: "/campaign/valedoria/scenes/ch11-branch-balcony.webp",
  branchHall: "/campaign/valedoria/scenes/ch11-branch-hall.webp",
  branchHear: "/campaign/valedoria/scenes/ch11-branch-hear.webp",
  branchSecure: "/campaign/valedoria/scenes/ch11-branch-secure.webp",
} as const;

const CH11_FALLBACK_MEDIA = {
  belfry: "/campaign/valedoria/ground/copper-stone.webp",
  slate: "/campaign/valedoria/ground/crypt-slate.webp",
  ruins: "/maps/ruinas.jpg",
} as const;

// ---------------------------------------------------------------------------
// Encontro 1: Salão dos Autômatos — Guardião de Bronze 2×2 (18×12)
// ---------------------------------------------------------------------------

const bronzeOpaqueWalls: string[] = [
  // Contrafortes de pedra sob a galeria das cordas ao norte
  "5,3", "6,3",
  "11,3", "12,3",
  // Pilares de bronze no salão sul
  "6,8", "7,8",
  "11,8", "12,8",
];

/** Engrenagens partidas e arcas de sino baixas: cobertura sem bloquear visão/luz. */
const bronzeTransparentWalls: string[] = ["4,6", "9,5", "10,6", "13,8"];
const bronzeWalls: string[] = [...bronzeOpaqueWalls, ...bronzeTransparentWalls];

const bronzeTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch11-bronze-v1",
  surfaces: [
    // Rampas da Galeria das Cordas (0 -> 5 pés)
    { cell: "5,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "5,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Galeria das Cordas do Sino (5 pés / 1,5 m)
    { cell: "6,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "6,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    // Púlpito dos Carrilhões (10 pés / 3 m, escalável CD 10)
    { cell: "8,1", elevationFeet: 10, kind: "ledge", support: "walkable", maxFootprint: 1 },
  ],
  solids: [
    { cell: "6,1", bottomFeet: 0, topFeet: 5 },
    { cell: "7,1", bottomFeet: 0, topFeet: 5 },
    { cell: "8,1", bottomFeet: 0, topFeet: 10 },
    { cell: "9,1", bottomFeet: 0, topFeet: 5 },
    { cell: "10,1", bottomFeet: 0, topFeet: 5 },
    { cell: "6,2", bottomFeet: 0, topFeet: 5 },
    { cell: "7,2", bottomFeet: 0, topFeet: 5 },
    { cell: "8,2", bottomFeet: 0, topFeet: 5 },
    { cell: "9,2", bottomFeet: 0, topFeet: 5 },
    { cell: "10,2", bottomFeet: 0, topFeet: 5 },
  ],
  transitions: [
    { id: "brz-ramp-nw-up", from: "5,1", to: "6,1", mode: "ramp", traverseFeet: 5 },
    { id: "brz-ramp-nw-dn", from: "6,1", to: "5,1", mode: "ramp", traverseFeet: 5 },
    { id: "brz-ramp-sw-up", from: "5,2", to: "6,2", mode: "ramp", traverseFeet: 5 },
    { id: "brz-ramp-sw-dn", from: "6,2", to: "5,2", mode: "ramp", traverseFeet: 5 },
    { id: "brz-ramp-ne-up", from: "11,1", to: "10,1", mode: "ramp", traverseFeet: 5 },
    { id: "brz-ramp-ne-dn", from: "10,1", to: "11,1", mode: "ramp", traverseFeet: 5 },
    { id: "brz-ramp-se-up", from: "11,2", to: "10,2", mode: "ramp", traverseFeet: 5 },
    { id: "brz-ramp-se-dn", from: "10,2", to: "11,2", mode: "ramp", traverseFeet: 5 },
    { id: "brz-climb-s1-up", from: "7,3", to: "7,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "brz-climb-s1-dn", from: "7,2", to: "7,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "brz-climb-s2-up", from: "9,3", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "brz-climb-s2-dn", from: "9,2", to: "9,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "brz-chime-w-up", from: "7,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "brz-chime-w-dn", from: "8,1", to: "7,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "brz-chime-e-up", from: "9,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "brz-chime-e-dn", from: "8,1", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "brz-chime-s-up", from: "8,2", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "brz-chime-s-dn", from: "8,1", to: "8,2", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const bronzeHallSpawns: Position[] = [
  { x: 2, y: 5 },
  { x: 2, y: 6 },
  { x: 3, y: 5 },
  { x: 3, y: 7 },
  { x: 1, y: 5 },
  { x: 1, y: 7 },
];

const bronzeBalconySpawns: Position[] = [
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 2, y: 1 },
  { x: 2, y: 2 },
  { x: 4, y: 1 },
  { x: 4, y: 2 },
];

/** Âncoras livres 2×2 para Guardiões de Bronze (Grande). */
const bronzeEnemySpawns: Position[] = [
  { x: 14, y: 4 },
  { x: 14, y: 8 },
  { x: 14, y: 1 },
  { x: 11, y: 4 },
  { x: 15, y: 6 },
  { x: 12, y: 9 },
];

export const BELL_BRONZE_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch11-bronze",
  title: "Salão dos autômatos de bronze",
  objective:
    "Desative os Guardiões de Bronze no salão inferior do campanário para abrir acesso à câmara do sino rachado.",
  recommendedLevel: 8,
  map: {
    width: 18,
    height: 12,
    walls: bronzeWalls,
    transparentWalls: bronzeTransparentWalls,
    terrainLayout: bronzeTerrainLayout,
    initialZones: [
      {
        id: "ch11-bronze-shards",
        kind: "difficult-terrain",
        cells: ["7,5", "8,5", "7,6", "8,6", "8,7"],
        label: "Engrenagens caídas de bronze (terreno difícil)",
      },
    ],
    background: "/maps/masmorra.jpg",
    scenarioName: "Salão dos Autômatos — Campanário de Bronze",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch11-bronze-stair-lantern",
        label: "Lanterna da escada em espiral",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 2, y: 6 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffc170,
      },
      {
        id: "ch11-bronze-gallery-brazier",
        label: "Braseiro da galeria das cordas",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 8, y: 2 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffb357,
      },
      {
        id: "ch11-bronze-rift-spill",
        label: "Reflexo azul da fenda acima",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 14, y: 5 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0x8cc2ff,
      },
    ],
  },
  partySpawns: bronzeHallSpawns,
  partySpawnsByEvent: {
    "bell-bronze-balcony": bronzeBalconySpawns,
    "bell-bronze-hall": bronzeHallSpawns,
  },
  enemySpawns: bronzeEnemySpawns,
  rosterStrategy: "constructs-bell-bronze",
  baseSeed: 11301,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Salão de bronze liberado",
    clueItems: ["Acesso livre às portas superiores da Câmara do Sino Rachado."],
  },
};

// ---------------------------------------------------------------------------
// Encontro 2 (Chefe Dramático): Câmara do Sino Rachado — Odran, o Último Sineiro (20×14)
// ---------------------------------------------------------------------------

const sineiroOpaqueWalls: string[] = [
  // Contrafortes sob o Coro de Bronze ao norte
  "5,3", "6,3",
  "11,3", "12,3",
  // Pilares centrais sustentando o sino gigante (cobertura real contra Pulso de Bronze!)
  "7,6", "11,6",
  // Arcos do coro sul
  "6,9", "7,9",
  "11,9", "12,9",
];

/** Pedestais baixos de sinos e caixas de contrapeso: cobertura sem bloquear visão/luz. */
const sineiroTransparentWalls: string[] = ["5,5", "9,5", "9,8", "14,9", "9,11"];
const sineiroWalls: string[] = [...sineiroOpaqueWalls, ...sineiroTransparentWalls];

const sineiroTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch11-sineiro-v1",
  surfaces: [
    { cell: "4,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "4,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "13,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "13,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Coro de Bronze Norte (5 pés / 1,5 m)
    { cell: "5,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "6,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "11,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "12,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "5,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "6,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "11,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "12,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    // Palanque das Cordas do Sino (10 pés / 3 m)
    { cell: "8,1", elevationFeet: 10, kind: "ledge", support: "walkable", maxFootprint: 1 },
    { cell: "9,1", elevationFeet: 10, kind: "ledge", support: "walkable", maxFootprint: 1 },
  ],
  solids: [
    { cell: "5,1", bottomFeet: 0, topFeet: 5 },
    { cell: "6,1", bottomFeet: 0, topFeet: 5 },
    { cell: "7,1", bottomFeet: 0, topFeet: 5 },
    { cell: "8,1", bottomFeet: 0, topFeet: 10 },
    { cell: "9,1", bottomFeet: 0, topFeet: 10 },
    { cell: "10,1", bottomFeet: 0, topFeet: 5 },
    { cell: "11,1", bottomFeet: 0, topFeet: 5 },
    { cell: "12,1", bottomFeet: 0, topFeet: 5 },
    { cell: "5,2", bottomFeet: 0, topFeet: 5 },
    { cell: "6,2", bottomFeet: 0, topFeet: 5 },
    { cell: "7,2", bottomFeet: 0, topFeet: 5 },
    { cell: "8,2", bottomFeet: 0, topFeet: 5 },
    { cell: "9,2", bottomFeet: 0, topFeet: 5 },
    { cell: "10,2", bottomFeet: 0, topFeet: 5 },
    { cell: "11,2", bottomFeet: 0, topFeet: 5 },
    { cell: "12,2", bottomFeet: 0, topFeet: 5 },
  ],
  transitions: [
    { id: "sin-ramp-nw-up", from: "4,1", to: "5,1", mode: "ramp", traverseFeet: 5 },
    { id: "sin-ramp-nw-dn", from: "5,1", to: "4,1", mode: "ramp", traverseFeet: 5 },
    { id: "sin-ramp-sw-up", from: "4,2", to: "5,2", mode: "ramp", traverseFeet: 5 },
    { id: "sin-ramp-sw-dn", from: "5,2", to: "4,2", mode: "ramp", traverseFeet: 5 },
    { id: "sin-ramp-ne-up", from: "13,1", to: "12,1", mode: "ramp", traverseFeet: 5 },
    { id: "sin-ramp-ne-dn", from: "12,1", to: "13,1", mode: "ramp", traverseFeet: 5 },
    { id: "sin-ramp-se-up", from: "13,2", to: "12,2", mode: "ramp", traverseFeet: 5 },
    { id: "sin-ramp-se-dn", from: "12,2", to: "13,2", mode: "ramp", traverseFeet: 5 },
    { id: "sin-climb-s1-up", from: "7,3", to: "7,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "sin-climb-s1-dn", from: "7,2", to: "7,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "sin-climb-s2-up", from: "10,3", to: "10,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "sin-climb-s2-dn", from: "10,2", to: "10,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "sin-deck-w-up", from: "7,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "sin-deck-w-dn", from: "8,1", to: "7,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "sin-deck-sw-up", from: "8,2", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "sin-deck-sw-dn", from: "8,1", to: "8,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "sin-deck-e-up", from: "10,1", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "sin-deck-e-dn", from: "9,1", to: "10,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "sin-deck-se-up", from: "9,2", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "sin-deck-se-dn", from: "9,1", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const sineiroDoorSpawns: Position[] = [
  { x: 2, y: 6 },
  { x: 2, y: 7 },
  { x: 3, y: 5 },
  { x: 3, y: 7 },
  { x: 1, y: 6 },
  { x: 1, y: 7 },
];

const sineiroChoirSpawns: Position[] = [
  { x: 2, y: 1 },
  { x: 2, y: 2 },
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 1, y: 2 },
  { x: 3, y: 3 },
];

/** Slot 0: Odran, o Último Sineiro (Médio 1×1). Slots 1..5 suportam Guardiões de Bronze (Grande 2×2). */
const sineiroEnemySpawns: Position[] = [
  { x: 15, y: 5 },
  { x: 15, y: 1 },
  { x: 16, y: 9 },
  { x: 13, y: 5 },
  { x: 17, y: 4 },
  { x: 13, y: 10 },
];

export const BELL_SINEIRO_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch11-sineiro",
  title: "Odran, o Último Sineiro",
  objective:
    "Interrompa a influência da décima terceira nota sobre Mestre Odran usando cobertura dos pilares contra seu cetro e desativando os autômatos de guarda.",
  recommendedLevel: 8,
  map: {
    width: 20,
    height: 14,
    walls: sineiroWalls,
    transparentWalls: sineiroTransparentWalls,
    terrainLayout: sineiroTerrainLayout,
    initialZones: [
      {
        id: "ch11-sineiro-shards-west",
        kind: "difficult-terrain",
        cells: ["6,7", "7,7", "8,7"],
        label: "Lascas de bronze partido oeste (terreno difícil)",
      },
      {
        id: "ch11-sineiro-shards-east",
        kind: "difficult-terrain",
        cells: ["11,7", "12,7", "12,6"],
        label: "Lascas de bronze partido leste (terreno difícil)",
      },
    ],
    background: "/maps/masmorra.jpg",
    scenarioName: "Câmara do Sino Rachado — Campanário de Bronze",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch11-sineiro-door-lantern",
        label: "Lanterna de Luan junto à porta",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 2, y: 6 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffc170,
      },
      {
        id: "ch11-sineiro-choir-brazier",
        label: "Braseiro do Coro de Bronze",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 8, y: 2 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffb357,
      },
      {
        id: "ch11-sineiro-cracked-bell",
        label: "Clarão azul da rachadura do sino",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 15, y: 6 } },
        brightFeet: 30,
        dimFeet: 50,
        active: true,
        colorHex: 0x7fb8ff,
      },
    ],
  },
  partySpawns: sineiroDoorSpawns,
  partySpawnsByEvent: {
    "bell-bronze-balcony": sineiroChoirSpawns,
    "bell-bronze-hall": sineiroDoorSpawns,
  },
  enemySpawns: sineiroEnemySpawns,
  rosterStrategy: "boss-bell-sineiro",
  baseSeed: 11303,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Influência da 13ª nota quebrada",
    clueItems: [
      "Sequência completa das Doze Badaladas confirmada no manual do campanário.",
      "Contrachave encaixada para estabilizar a descida aos alicerces sob Valdória.",
    ],
  },
};

export const CHAPTER11_JOURNEY: CampaignJourneyDefinition = {
  firstStageId: "bell-arrival",
  requiredEncounterIds: [BELL_BRONZE_ENCOUNTER.id, BELL_SINEIRO_ENCOUNTER.id],
  stages: [
    {
      id: "bell-arrival",
      kind: "scene",
      title: "Degraus do campanário de bronze",
      posterUrl: CHAPTER11_MEDIA_CONTRACT.poster,
      videoUrl: CHAPTER11_MEDIA_CONTRACT.introVideo,
      prose: [
        "Por trezentos anos o sino de bronze protegeu Valdória. Agora, cada degrau da escada em espiral vibra sob o clarão azul-frio que desce da rachadura no alto.",
        "Luan ergue a lanterna junto à porta do salão intermediário: autômatos antigos de bronze despertaram fora de cadência e bloqueiam o caminho até o campanário superior, onde Mestre Odran ainda espera com seu cetro.",
      ],
      nextStageId: "bell-approach",
    },
    {
      id: "bell-approach",
      kind: "choice",
      title: "Salão dos autômatos de bronze",
      posterUrl: CH11_FALLBACK_MEDIA.slate,
      prose: [
        "No salão adiante, Guardiões de Bronze pesados (porte Grande 2×2, alcance de 3 metros) patrulham entre engrenagens partidas. Por serem construtos blindados, resistem a golpes descuidados — mas sua marcha pesada não alcança facilmente a galeria elevada das cordas.",
        "Vocês podem subir pela Galeria das Cordas ao norte (1,5 m, com púlpito de 3 m) para flanquear os autômatos — ou avançar pelo piso principal usando os pilares de pedra para quebrar o avanço deles.",
      ],
      options: [
        {
          id: "balcony-ropes",
          label: "Subir pela Galeria das Cordas ao norte (Terreno alto)",
          description:
            "Entrar junto às rampas da galeria elevada (1,5 m) — também liberando acesso ao Coro de Bronze na câmara superior.",
          imageUrl: CH11_FALLBACK_MEDIA.belfry,
          routeBadge: "Galeria norte · Vantagem elevada",
          nextStageId: "bell-bronze",
          event: "bell-bronze-balcony",
        },
        {
          id: "hall-direct",
          label: "Avançar em formação pelo salão inferior",
          description:
            "Usar os pilares de pedra e arcas de sino como cobertura firme enquanto enfrenta os Guardiões no solo.",
          imageUrl: CH11_FALLBACK_MEDIA.slate,
          routeBadge: "Salão central · Pilares de cobertura",
          nextStageId: "bell-bronze",
          event: "bell-bronze-hall",
        },
      ],
    },
    {
      id: "bell-bronze",
      kind: "encounter",
      title: "Salão dos autômatos de bronze",
      posterUrl: CH11_FALLBACK_MEDIA.belfry,
      prose: [
        "Os Guardiões de Bronze avançam com estrondos metálicos! Mantenha atenção ao alcance de 3 metros de seus punhos blindados, evite as engrenagens caídas (terreno difícil) e use a Galeria das Cordas ou os pilares para ditar o combate.",
      ],
      encounter: BELL_BRONZE_ENCOUNTER,
      nextStageId: "bell-confession",
      lootStage: 8,
      victoryEvent: "bell-bronze-cleared",
      victoryText:
        "As articulações dos autômatos travam em silêncio e as portas pesadas do último lance de escada se abrem. Luan abre o manual completo de afinação diante do grupo.",
      defeatText:
        "Os autômatos fecharam o salão intermediário. Reorganizem a tática e retomem o combate a partir dos degraus.",
    },
    {
      id: "bell-confession",
      kind: "scene",
      title: "A promessa da décima terceira nota",
      posterUrl: CH11_FALLBACK_MEDIA.ruins,
      prose: [
        "Antes de cruzar as portas sob o grande sino rachado, Luan mostra as páginas riscadas do manual. “Ele não ouviu uma badalada nova. Ouviu uma promessa. A pedra mantinha a afinação e a nota extra a desfez.”",
        "“Mestre Odran tentou criar uma camada a mais de proteção para a cidade — mas a fenda sob os alicerces se alimenta desse décimo terceiro som e agora prende sua vontade. Ele dispara pulsos de ressonância do cetro à distância; usem os pilares do sino como cobertura para neutralizá-lo.”",
      ],
      nextStageId: "bell-sineiro",
    },
    {
      id: "bell-sineiro",
      kind: "encounter",
      title: "Odran, o Último Sineiro",
      posterUrl: CH11_FALLBACK_MEDIA.slate,
      prose: [
        "Sob o sino monumental partido ao meio, Odran ergue o cetro de bronze e cristal glacial: “A cidade precisava de mais proteção... Eu tinha razão... eu devia ter razão.”",
        "Odran dispara ataques de toque à distância com seu cetro (Pulso de Bronze, alvo único) e luta corpo a corpo com o bastão quando encurralado, apoiado por autômatos de guarda. Quebre sua linha de tiro com os pilares, domine o Coro de Bronze ou feche distância para encerrar a influência da fenda.",
      ],
      encounter: BELL_SINEIRO_ENCOUNTER,
      nextStageId: "bell-choice",
      lootStage: 8,
      victoryEvent: "bell-sineiro-defeated",
      victoryText:
        "O cristal do cetro apaga com um estalo seco e Odran cai de joelhos, livre do zumbido azul. A fenda sob o campanário, porém, continua pulsando abaixo das lajes.",
      defeatText:
        "A ressonância do campanário forçou o recuo até a entrada da câmara. Retomem o confronto com a estratégia revisada.",
    },
    {
      id: "bell-choice",
      kind: "choice",
      title: "Diante do último sineiro",
      posterUrl: CH11_FALLBACK_MEDIA.ruins,
      prose: [
        "Com a influência da décima terceira nota quebrada, Odran olha para o sino rachado em silêncio amargo. O manual completo com a sequência exata dos doze toques já está nas mãos do grupo e de Luan.",
        "Vocês podem parar um instante para ouvir o depoimento completo de Odran antes de deixá-lo sob custódia — ou colocá-lo sob vigilância imediata e prosseguir direto para selar a fenda nos alicerces.",
      ],
      options: [
        {
          id: "hear-odran",
          label: "Ouvir o depoimento de Odran antes da custódia",
          description:
            "Registrar o relato do sineiro para o epílogo (sem absolvição automática e sem XP adicional).",
          imageUrl: CH11_FALLBACK_MEDIA.slate,
          routeBadge: "Depoimento · Registro histórico",
          nextStageId: "bell-confession-heard",
          event: "bell-odran-heard",
        },
        {
          id: "secure-odran",
          label: "Colocar Odran sob vigilância imediata e abrir o acesso à fenda",
          description:
            "Prosseguir sem demora com o manual completo já garantido por Luan.",
          imageUrl: CH11_FALLBACK_MEDIA.belfry,
          routeBadge: "Custódia direta · Sem demora",
          nextStageId: "bell-ending",
          event: "bell-odran-secured",
        },
      ],
    },
    {
      id: "bell-confession-heard",
      kind: "scene",
      title: "Doze marcas. Nunca treze.",
      posterUrl: CH11_FALLBACK_MEDIA.slate,
      prose: [
        "Odran apoia a testa contra a pedra fria, aceitando a custódia sem resistência. “Escutei a fenda e confundi sua voz com esperança. São doze marcas. Nunca treze. Não posso desfazer sozinho o que fiz.”",
        "Luan anota o depoimento e confere as doze marcas do manual. “Ele responderá diante da cidade quando o amanhecer chegar. Agora desçam aos alicerces — quando a pedra estiver alinhada lá embaixo, darei doze toques.”",
      ],
      nextStageId: "bell-ending",
    },
    {
      id: "bell-ending",
      kind: "ending",
      title: "O limiar dos alicerces",
      posterUrl: CH11_FALLBACK_MEDIA.belfry,
      prose: [
        "Com Odran sob vigilância segura e o manual confirmando a sequência exata dos doze toques, vocês encaixam a contrachave no anel de bronze junto ao piso do campanário. As placas antigas giram sem violência, estabilizando temporariamente a passagem que desce às fundações de Valdória.",
        "Lá embaixo, na origem da ressonância, algo de bronze partido aguarda no coração da fenda. O desfecho de O Último Sino de Valdória chega no Capítulo 12 — Coração do Abismo.",
      ],
    },
  ],
};
