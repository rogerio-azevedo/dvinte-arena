import type { CampaignEncounterSpec, CampaignJourneyDefinition } from "./types";
import type { Position, TerrainLayout } from "@/lib/rules/types";

/**
 * Contrato de mídia do Capítulo 8 (Torre de Racha-Pedra).
 * As cenas usam fallback real existente em disco (texturas/mapas autorais) + prosa completa
 * enquanto os vídeos Flow e ilustrações dedicadas são produzidos em paralelo.
 */
export const CHAPTER08_MEDIA_CONTRACT = {
  introVideo: "/campaign/valedoria/ch08-intro.mp4",
  poster: "/campaign/valedoria/scenes/ch08-poster.webp",
  silvaChoiceVideo: "/campaign/valedoria/ch08-silva.mp4",
  silvaPoster: "/campaign/valedoria/scenes/ch08-silva-poster.webp",
  manifestPoster: "/campaign/valedoria/scenes/ch08-manifest-poster.webp",
  rachaPedraPoster: "/campaign/valedoria/scenes/ch08-ogre-poster.webp",
  branchRampart: "/campaign/valedoria/scenes/ch08-branch-rampart.webp",
  branchGate: "/campaign/valedoria/scenes/ch08-branch-gate.webp",
  branchManifest: "/campaign/valedoria/scenes/ch08-branch-manifest.webp",
  branchDirect: "/campaign/valedoria/scenes/ch08-branch-direct.webp",
} as const;

const CH08_FALLBACK_MEDIA = {
  keep: "/campaign/valedoria/ground/fortress-cobble-keep.webp",
  ruins: "/maps/ruinas.jpg",
  stone: "/campaign/valedoria/ground/mill-ochre-stone.webp",
} as const;

// ---------------------------------------------------------------------------
// Encontro 1: Pátio da Fortaleza — Orcs Guerreiros e Arqueiros (18×12)
// ---------------------------------------------------------------------------

const orcsOpaqueWalls: string[] = [
  // Contrafortes de pedra sob a muralha elevada norte (brecha central x=7..10 em y=3)
  "5,3", "6,3",
  "11,3", "12,3",
  // Baluartes sul dividindo o pátio do corredor de carga sul
  "6,8", "7,8",
  "11,8", "12,8",
];

/** Caixotes de carga e paliçadas baixas: cobertura real contra flechas sem bloquear visão/luz. */
const orcsTransparentWalls: string[] = ["4,5", "9,5", "9,7", "14,6"];
const orcsWalls: string[] = [...orcsOpaqueWalls, ...orcsTransparentWalls];

const orcsTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch08-orcs-v1",
  surfaces: [
    // Rampas de alvenaria subindo para a Muralha Norte (0 -> 5 pés sem teste de Escalar)
    { cell: "5,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "5,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Passarela da Muralha Norte (5 pés / 1,5 m — posição de tiro dos Orcs Arqueiros!)
    { cell: "6,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "6,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    // Guarita de vigia escalável (10 pés / 3 m)
    { cell: "9,1", elevationFeet: 10, kind: "ledge", support: "walkable", maxFootprint: 1 },
  ],
  solids: [
    { cell: "6,1", bottomFeet: 0, topFeet: 5 },
    { cell: "7,1", bottomFeet: 0, topFeet: 5 },
    { cell: "8,1", bottomFeet: 0, topFeet: 5 },
    { cell: "9,1", bottomFeet: 0, topFeet: 10 },
    { cell: "10,1", bottomFeet: 0, topFeet: 5 },
    { cell: "6,2", bottomFeet: 0, topFeet: 5 },
    { cell: "7,2", bottomFeet: 0, topFeet: 5 },
    { cell: "8,2", bottomFeet: 0, topFeet: 5 },
    { cell: "9,2", bottomFeet: 0, topFeet: 5 },
    { cell: "10,2", bottomFeet: 0, topFeet: 5 },
  ],
  transitions: [
    { id: "orcs-ramp-nw-up", from: "5,1", to: "6,1", mode: "ramp", traverseFeet: 5 },
    { id: "orcs-ramp-nw-dn", from: "6,1", to: "5,1", mode: "ramp", traverseFeet: 5 },
    { id: "orcs-ramp-sw-up", from: "5,2", to: "6,2", mode: "ramp", traverseFeet: 5 },
    { id: "orcs-ramp-sw-dn", from: "6,2", to: "5,2", mode: "ramp", traverseFeet: 5 },
    { id: "orcs-ramp-ne-up", from: "11,1", to: "10,1", mode: "ramp", traverseFeet: 5 },
    { id: "orcs-ramp-ne-dn", from: "10,1", to: "11,1", mode: "ramp", traverseFeet: 5 },
    { id: "orcs-ramp-se-up", from: "11,2", to: "10,2", mode: "ramp", traverseFeet: 5 },
    { id: "orcs-ramp-se-dn", from: "10,2", to: "11,2", mode: "ramp", traverseFeet: 5 },
    // Escalada pelo pátio para a muralha norte (0 -> 5 pés, CD 10)
    { id: "orcs-climb-s1-up", from: "7,3", to: "7,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "orcs-climb-s1-dn", from: "7,2", to: "7,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "orcs-climb-s2-up", from: "9,3", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "orcs-climb-s2-dn", from: "9,2", to: "9,3", mode: "climb", traverseFeet: 5, dc: 10 },
    // Escalada à guarita de vigia (5 -> 10 pés, CD 10)
    { id: "orcs-tower-w-up", from: "8,1", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "orcs-tower-w-dn", from: "9,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "orcs-tower-e-up", from: "10,1", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "orcs-tower-e-dn", from: "9,1", to: "10,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "orcs-tower-s-up", from: "9,2", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "orcs-tower-s-dn", from: "9,1", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const orcsGateSpawns: Position[] = [
  { x: 2, y: 5 },
  { x: 2, y: 6 },
  { x: 3, y: 5 },
  { x: 3, y: 7 },
  { x: 1, y: 5 },
  { x: 1, y: 7 },
];

const orcsRampartSpawns: Position[] = [
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 2, y: 1 },
  { x: 2, y: 2 },
  { x: 4, y: 1 },
  { x: 4, y: 2 },
];

/** Slot 1 (10,1) e Slot 3 (10,2) ficam sobre a Muralha Norte (5 pés) para os Orcs Arqueiros! */
const orcsEnemySpawns: Position[] = [
  { x: 13, y: 5 },
  { x: 10, y: 1 },
  { x: 13, y: 9 },
  { x: 10, y: 2 },
  { x: 15, y: 6 },
  { x: 15, y: 9 },
];

export const TOWER_ORCS_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch08-orcs",
  title: "Pátio da Fortaleza",
  objective:
    "Conquiste o pátio da Torre de Racha-Pedra neutralizando os orcs guerreiros e os arqueiros na muralha norte.",
  recommendedLevel: 6,
  map: {
    width: 18,
    height: 12,
    walls: orcsWalls,
    transparentWalls: orcsTransparentWalls,
    terrainLayout: orcsTerrainLayout,
    initialZones: [
      {
        id: "ch08-orcs-rubble",
        kind: "difficult-terrain",
        cells: ["7,5", "8,5", "7,6", "8,6", "8,7"],
        label: "Destroços e lama do pátio (terreno difícil)",
      },
    ],
    background: "/maps/ruinas.jpg",
    scenarioName: "Pátio da Fortaleza — Torre de Racha-Pedra",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch08-orcs-gate-brazier",
        label: "Braseiro do portão exterior",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 2, y: 6 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffb85c,
      },
      {
        id: "ch08-orcs-rampart-lantern",
        label: "Lanterna da muralha norte",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 9, y: 2 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffc06a,
      },
      {
        id: "ch08-orcs-keep-brazier",
        label: "Braseiro da entrada da torre",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 14, y: 5 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffb85c,
      },
    ],
  },
  partySpawns: orcsGateSpawns,
  partySpawnsByEvent: {
    "tower-orcs-rampart": orcsRampartSpawns,
    "tower-orcs-gate": orcsGateSpawns,
  },
  enemySpawns: orcsEnemySpawns,
  rosterStrategy: "orcs-tower-courtyard",
  baseSeed: 8301,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Pátio da Fortaleza",
    clueItems: ["Acesso liberado até o depósito de carga e a escada da câmara alta."],
  },
};

// ---------------------------------------------------------------------------
// Encontro 2 (Chefe Assinatura): Câmara de Racha-Pedra — Ogro 2×2 + Guarda Orc (20×14)
// ---------------------------------------------------------------------------

const ogreOpaqueWalls: string[] = [
  // Contrafortes sob a Galeria de Serviço Norte (brecha central x=7..10 em y=3)
  "5,3", "6,3",
  "11,3", "12,3",
  // Pilares maciços do salão abobadado (corredores largos >= 3 casas para o Ogro 2×2 e cobertura real contra flechas)
  "7,6", "11,6",
  // Arcos da Alcova de Guarda ao sul
  "6,9", "7,9",
  "11,9", "12,9",
];

/** Caixas de carga, bancadas e arcas baixas: cobertura sem bloquear visão/luz. */
const ogreTransparentWalls: string[] = ["5,5", "9,5", "9,8", "14,9", "9,11"];
const ogreWalls: string[] = [...ogreOpaqueWalls, ...ogreTransparentWalls];

const ogreTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch08-ogre-v1",
  surfaces: [
    // Rampas de serviço nas duas pontas da Galeria Norte (0 -> 5 pés)
    { cell: "4,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "4,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "13,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "13,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Galeria de Serviço Norte (5 pés / 1,5 m)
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
    // Balcão do Guindaste de Carga (10 pés / 3 m)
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
    { id: "ogre-ramp-nw-up", from: "4,1", to: "5,1", mode: "ramp", traverseFeet: 5 },
    { id: "ogre-ramp-nw-dn", from: "5,1", to: "4,1", mode: "ramp", traverseFeet: 5 },
    { id: "ogre-ramp-sw-up", from: "4,2", to: "5,2", mode: "ramp", traverseFeet: 5 },
    { id: "ogre-ramp-sw-dn", from: "5,2", to: "4,2", mode: "ramp", traverseFeet: 5 },
    { id: "ogre-ramp-ne-up", from: "13,1", to: "12,1", mode: "ramp", traverseFeet: 5 },
    { id: "ogre-ramp-ne-dn", from: "12,1", to: "13,1", mode: "ramp", traverseFeet: 5 },
    { id: "ogre-ramp-se-up", from: "13,2", to: "12,2", mode: "ramp", traverseFeet: 5 },
    { id: "ogre-ramp-se-dn", from: "12,2", to: "13,2", mode: "ramp", traverseFeet: 5 },
    // Escalada pela face sul da galeria (0 -> 5 pés, CD 10)
    { id: "ogre-climb-s1-up", from: "7,3", to: "7,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ogre-climb-s1-dn", from: "7,2", to: "7,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ogre-climb-s2-up", from: "10,3", to: "10,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ogre-climb-s2-dn", from: "10,2", to: "10,3", mode: "climb", traverseFeet: 5, dc: 10 },
    // Escalada ao Balcão do Guindaste (5 -> 10 pés, CD 10)
    { id: "ogre-hoist-w-up", from: "7,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ogre-hoist-w-dn", from: "8,1", to: "7,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ogre-hoist-sw-up", from: "8,2", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ogre-hoist-sw-dn", from: "8,1", to: "8,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ogre-hoist-e-up", from: "10,1", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ogre-hoist-e-dn", from: "9,1", to: "10,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ogre-hoist-se-up", from: "9,2", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ogre-hoist-se-dn", from: "9,1", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const ogreDoorSpawns: Position[] = [
  { x: 2, y: 6 },
  { x: 2, y: 7 },
  { x: 3, y: 5 },
  { x: 3, y: 7 },
  { x: 1, y: 6 },
  { x: 1, y: 7 },
];

const ogreGallerySpawns: Position[] = [
  { x: 2, y: 1 },
  { x: 2, y: 2 },
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 1, y: 2 },
  { x: 3, y: 3 },
];

/** Slot 0: Racha-Pedra (Grande 2×2, ocupa 14,5..15,6). Slot 1 (11,1): Orc Arqueiro na Galeria Norte (5 pés). */
const ogreEnemySpawns: Position[] = [
  { x: 14, y: 5 },
  { x: 11, y: 1 },
  { x: 15, y: 10 },
  { x: 16, y: 2 },
  { x: 17, y: 6 },
  { x: 13, y: 11 },
];

export const TOWER_OGRE_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch08-ogre",
  title: "Racha-Pedra",
  objective:
    "Derrote o ogro Racha-Pedra e sua escolta na câmara alta para recuperar a contrachave de Valdória intacta.",
  recommendedLevel: 6,
  map: {
    width: 20,
    height: 14,
    walls: ogreWalls,
    transparentWalls: ogreTransparentWalls,
    terrainLayout: ogreTerrainLayout,
    initialZones: [
      {
        id: "ch08-ogre-rubble-west",
        kind: "difficult-terrain",
        cells: ["6,7", "7,7", "8,7"],
        label: "Lajes partidas oeste (terreno difícil)",
      },
      {
        id: "ch08-ogre-rubble-east",
        kind: "difficult-terrain",
        cells: ["11,7", "12,7", "12,6"],
        label: "Lajes partidas leste (terreno difícil)",
      },
    ],
    background: "/maps/ruinas.jpg",
    scenarioName: "Câmara de Racha-Pedra — Fortaleza da Serra",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch08-ogre-door-brazier",
        label: "Braseiro da porta da câmara",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 2, y: 6 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffb85c,
      },
      {
        id: "ch08-ogre-gallery-brazier",
        label: "Tocha da galeria de serviço",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 8, y: 2 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffc06a,
      },
      {
        id: "ch08-ogre-pedestal-brazier",
        label: "Braseiro do pedestal da contrachave",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 15, y: 6 } },
        brightFeet: 30,
        dimFeet: 50,
        active: true,
        colorHex: 0xffaa4d,
      },
    ],
  },
  partySpawns: ogreDoorSpawns,
  partySpawnsByEvent: {
    "tower-manifest-kept": ogreGallerySpawns,
    "tower-manifest-left": ogreDoorSpawns,
  },
  enemySpawns: ogreEnemySpawns,
  rosterStrategy: "ogre-tower-boss",
  baseSeed: 8303,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Contrachave recuperada de Racha-Pedra",
    clueItems: [
      "Contrachave de Valdória recuperada intacta no pedestal da torre.",
      "Manual de Afinação (parcial): o sino exige a pedra alinhada ao bronze; mapa indica retorno pelos Aquedutos Submersos.",
    ],
  },
};

export const CHAPTER08_JOURNEY: CampaignJourneyDefinition = {
  firstStageId: "tower-arrival",
  requiredEncounterIds: [TOWER_ORCS_ENCOUNTER.id, TOWER_OGRE_ENCOUNTER.id],
  stages: [
    {
      id: "tower-arrival",
      kind: "scene",
      title: "Aos portões da fortaleza da serra",
      posterUrl: CHAPTER08_MEDIA_CONTRACT.poster,
      videoUrl: CHAPTER08_MEDIA_CONTRACT.introVideo,
      prose: [
        "Depois de estradas, minas, criptas e escarpas, a carga da caravana enfim parou dentro de uma fortaleza antiga fincada sobre a serra. Caixotes empilhados e marcas fundas de arrasto denunciam a entrada recente do comboio pelo portão aberto.",
        "Mercenários orcs patrulham o pátio entre braseiros acesos, com arqueiros vigiando a muralha norte — e, atrás das portas pesadas reforçadas com faixas de bronze no alto da torre, aguarda o ogro Racha-Pedra.",
      ],
      nextStageId: "tower-approach",
    },
    {
      id: "tower-approach",
      kind: "choice",
      title: "Assalto ao pátio de Racha-Pedra",
      posterUrl: CH08_FALLBACK_MEDIA.keep,
      prose: [
        "No pátio adiante, guerreiros orcs fecham a passagem central sobre destroços de carroças enquanto arqueiros posicionados na muralha norte (1,5 m) cobrem o chão descoberto.",
        "Vocês podem esgueirar-se por uma brecha lateral junto às rampas da muralha norte para silenciar os arqueiros rapidamente — ou avançar unidos pelo portão principal usando os caixotes empilhados como cobertura contra flechas.",
      ],
      options: [
        {
          id: "breach-rampart",
          label: "Entrar pela brecha lateral até a rampa da muralha norte",
          description:
            "Posicionar o grupo junto às rampas da muralha elevada (1,5 m) para neutralizar os Orcs Arqueiros no terreno alto.",
          imageUrl: CH08_FALLBACK_MEDIA.keep,
          routeBadge: "Brecha norte · Assalto à muralha",
          nextStageId: "tower-orcs",
          event: "tower-orcs-rampart",
        },
        {
          id: "charge-gate",
          label: "Avançar em formação pelo portão principal",
          description:
            "Manter o grupo protegido pelos caixotes e paliçadas do pátio oeste enquanto rompe a linha dos guerreiros orcs.",
          imageUrl: CH08_FALLBACK_MEDIA.stone,
          routeBadge: "Portão oeste · Cobertura de caixotes",
          nextStageId: "tower-orcs",
          event: "tower-orcs-gate",
        },
      ],
    },
    {
      id: "tower-orcs",
      kind: "encounter",
      title: "Pátio da Fortaleza",
      posterUrl: CH08_FALLBACK_MEDIA.keep,
      prose: [
        "A guarnição orc soa o alarme entre os braseiros! Guerreiros avançam pela alvenaria enquanto arqueiros disparam do alto da muralha norte.",
        "Use caixotes como cobertura contra flechas, evite a faixa central de destroços (terreno difícil) e domine as rampas ou a guarita de 3 metros para limpar o pátio.",
      ],
      encounter: TOWER_ORCS_ENCOUNTER,
      nextStageId: "tower-choice",
      lootStage: 6,
      victoryEvent: "tower-courtyard-cleared",
      victoryText:
        "O pátio silencia sob o crepitar dos braseiros. De trás de uma pilha de engradados no depósito lateral surge um homem adulto de mãos erguidas segurando um livro de registros encadernado em couro.",
      defeatText:
        "A guarnição orc retomou o pátio. Reorganizem a abordagem e retomem o combate a partir do portão exterior.",
    },
    {
      id: "tower-choice",
      kind: "choice",
      title: "Silva e o livro da escolta",
      posterUrl: CH08_FALLBACK_MEDIA.stone,
      prose: [
        "Silva, intendente adulto coagido a catalogar os carregamentos da serra, fala baixo enquanto indica a escadaria da torre. “A carga está na câmara do ogro. Racha-Pedra não é o mandante de nada — guardou a pedra porque prometeram ouro em troca.”",
        "Ele estende um registro pesado. “Há um livro aqui que prova quem comprou a escolta. Se o levarem, talvez não culpem os homens que foram forçados a trabalhar aqui — e posso abrir a porta de serviço da galeria alta da câmara. Se preferirem não perder tempo, a porta principal fica logo adiante.”",
      ],
      options: [
        {
          id: "take-manifest",
          label: "Recolher o livro de registros de Silva e subir pela galeria de serviço",
          description:
            "Guardar a prova para o epílogo (sem XP adicional) e iniciar o combate contra Racha-Pedra junto às rampas da Galeria Norte (1,5 m).",
          imageUrl: CH08_FALLBACK_MEDIA.stone,
          routeBadge: "Manifesto · Galeria elevada",
          nextStageId: "tower-manifest",
          event: "tower-manifest-kept",
        },
        {
          id: "leave-manifest",
          label: "Seguir direto pelas portas principais da câmara do ogro",
          description:
            "Avançar imediatamente em formação pelo salão central. A contrachave e o manual permanecem garantidos na vitória.",
          imageUrl: CH08_FALLBACK_MEDIA.ruins,
          routeBadge: "Portas centrais · Salão principal",
          nextStageId: "tower-ogre",
          event: "tower-manifest-left",
        },
      ],
    },
    {
      id: "tower-manifest",
      kind: "scene",
      title: "O selo do campanário",
      posterUrl: CH08_FALLBACK_MEDIA.stone,
      prose: [
        "Vocês guardam o livro de carga com cuidado. Nas páginas finais, recibos de escolta assinados às pressas não trazem nome próprio — apenas um carimbo lacrado. Silva murmura: “O mensageiro trazia o selo do campanário.”",
        "O intendente destranca a escada estreita dos carregadores que dá acesso à Galeria de Serviço Norte da câmara alta: “Cuidado com a clava de Racha-Pedra — ele alcança a três metros. Do alto da galeria vocês podem silenciar o arqueiro de guarda e usar os pilares centrais para não ficarem cercados.”",
      ],
      nextStageId: "tower-ogre",
    },
    {
      id: "tower-ogre",
      kind: "encounter",
      title: "Racha-Pedra",
      posterUrl: CH08_FALLBACK_MEDIA.ruins,
      prose: [
        "Diante do pedestal de bronze onde repousa a contrachave escura, o ogro Racha-Pedra ergue sua clava monumental com um rugido grave: “Prometeram-me ouro pelo que guardo. Se querem a pedra, passem por mim.”",
        "Com porte Grande (2×2) e alcance de 3 metros, Racha-Pedra domina o centro do salão enquanto sua escolta orc tenta cobrir os flancos e a galeria norte. Use os pilares centrais, o terreno difícil das lajes partidas e a Galeria de Serviço (1,5 m / 3 m) para ditar o ritmo da luta.",
      ],
      encounter: TOWER_OGRE_ENCOUNTER,
      nextStageId: "tower-ending",
      lootStage: 6,
      victoryEvent: "tower-stone-recovered",
      victoryText:
        "A clava pesada cai com um estrondo que sacode as lajes, e Racha-Pedra tomba diante do pedestal. A contrachave escura permanece intacta — finalmente em mãos seguras.",
      defeatText:
        "Racha-Pedra expulsou o grupo do salão abobadado. Retomem o confronto a partir da porta da câmara com a estratégia revisada.",
    },
    {
      id: "tower-ending",
      kind: "ending",
      title: "A contrachave recuperada",
      posterUrl: CH08_FALLBACK_MEDIA.keep,
      prose: [
        "Vocês retiram a contrachave intacta do pedestal de bronze e recolhem o fragmento do Manual de Afinação deixado sobre a mesa do depósito. As anotações confirmam o que as doze sentinelas indicaram: o sino de Valdória só fecha a ressonância quando a pedra é encaixada em alinhamento exato com o bronze.",
        "Lá fora, um desmoronamento e patrulhas fecham a estrada principal de volta ao vale — mas a planta desenhada no verso do manual indica uma passagem antiga sob a serra: os Aquedutos Submersos. Com a pedra protegida em segurança, começa o retorno a Valdória no Capítulo 9.",
      ],
    },
  ],
};
