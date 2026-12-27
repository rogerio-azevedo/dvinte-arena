import type { CampaignEncounterSpec, CampaignJourneyDefinition } from "./types";
import type { Position, TerrainLayout } from "@/lib/rules/types";

/**
 * Contrato de mídia do Capítulo 6 (Floresta Esquecida).
 * Todas as 9 etapas usam artes narrativas WebP existentes em `public/campaign/valedoria/scenes/`
 * (`CHAPTER06_MEDIA_CONTRACT.poster` + `CHAPTER06_DECISION_MEDIA`).
 * Vídeos Flow adicionais e retratos/pôsteres dedicados ainda ausentes em disco
 * (`daraChoiceVideo`, `daraPoster`, `niloPoster`, `tecelaPoster`) seguem pendentes.
 */
export const CHAPTER06_MEDIA_CONTRACT = {
  introVideo: "/campaign/valedoria/ch06-intro.mp4",
  poster: "/campaign/valedoria/scenes/ch06-poster.webp",
  daraChoiceVideo: "/campaign/valedoria/ch06-dara.mp4",
  daraPoster: "/campaign/valedoria/scenes/ch06-dara-poster.webp",
  niloPoster: "/campaign/valedoria/scenes/ch06-nilo-poster.webp",
  tecelaPoster: "/campaign/valedoria/scenes/ch06-tecela-poster.webp",
  branchFlank: "/campaign/valedoria/scenes/ch06-branch-flank.webp",
  branchSafe: "/campaign/valedoria/scenes/ch06-branch-safe.webp",
  branchRescue: "/campaign/valedoria/scenes/ch06-branch-rescue.webp",
  branchTrail: "/campaign/valedoria/scenes/ch06-branch-trail.webp",
  branchRidge: "/campaign/valedoria/scenes/ch06-branch-ridge.webp",
  branchCorridor: "/campaign/valedoria/scenes/ch06-branch-corridor.webp",
} as const;

export const CHAPTER06_DECISION_MEDIA = {
  approachRoots: "/campaign/valedoria/scenes/ch06-approach-roots.webp",
  routeNorthRidge: "/campaign/valedoria/scenes/ch06-route-north-ridge.webp",
  routeWestTrail: "/campaign/valedoria/scenes/ch06-route-west-trail.webp",
  daraCrossroads: "/campaign/valedoria/scenes/ch06-dara-crossroads.webp",
  routeNiloShelter: "/campaign/valedoria/scenes/ch06-route-nilo-shelter.webp",
  routeStoneGorge: "/campaign/valedoria/scenes/ch06-route-stone-gorge.webp",
  nestClue: "/campaign/valedoria/scenes/ch06-nest-clue.webp",
  routeNestRidge: "/campaign/valedoria/scenes/ch06-route-nest-ridge.webp",
  routeNestCorridor: "/campaign/valedoria/scenes/ch06-route-nest-corridor.webp",
} as const;

// ---------------------------------------------------------------------------
// Encontro 1: Trilha das Raízes — Emboscada (18×12)
// ---------------------------------------------------------------------------

const scoutsOpaqueWalls: string[] = [
  // Troncos maciços e raízes altas separando a crista norte e os flancos
  "5,3", "6,3",
  "11,3", "12,3",
  "6,8", "7,8",
  "12,8", "13,8",
];

/** Raízes baixas tombadas e rochedos musgosos: bloqueiam movimento e dão cobertura sem bloquear visão/luz. */
const scoutsTransparentWalls: string[] = ["5,6", "9,5", "9,6", "10,9"];
const scoutsWalls: string[] = [...scoutsOpaqueWalls, ...scoutsTransparentWalls];

const scoutsTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch06-scouts-v1",
  surfaces: [
    // Rampas naturais de raiz subindo até a crista elevada norte (0 -> 5 pés sem teste de Escalar)
    { cell: "6,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "6,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Crista de raízes elevada (5 pés / 1,5 m) — terreno firme sem teias, vantagem tática
    { cell: "7,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
  ],
  solids: [
    { cell: "7,1", bottomFeet: 0, topFeet: 5 },
    { cell: "8,1", bottomFeet: 0, topFeet: 5 },
    { cell: "9,1", bottomFeet: 0, topFeet: 5 },
    { cell: "10,1", bottomFeet: 0, topFeet: 5 },
    { cell: "7,2", bottomFeet: 0, topFeet: 5 },
    { cell: "8,2", bottomFeet: 0, topFeet: 5 },
    { cell: "9,2", bottomFeet: 0, topFeet: 5 },
    { cell: "10,2", bottomFeet: 0, topFeet: 5 },
  ],
  transitions: [
    { id: "scouts-ramp-nw-up", from: "6,1", to: "7,1", mode: "ramp", traverseFeet: 5 },
    { id: "scouts-ramp-nw-dn", from: "7,1", to: "6,1", mode: "ramp", traverseFeet: 5 },
    { id: "scouts-ramp-sw-up", from: "6,2", to: "7,2", mode: "ramp", traverseFeet: 5 },
    { id: "scouts-ramp-sw-dn", from: "7,2", to: "6,2", mode: "ramp", traverseFeet: 5 },
    { id: "scouts-ramp-ne-up", from: "11,1", to: "10,1", mode: "ramp", traverseFeet: 5 },
    { id: "scouts-ramp-ne-dn", from: "10,1", to: "11,1", mode: "ramp", traverseFeet: 5 },
    { id: "scouts-ramp-se-up", from: "11,2", to: "10,2", mode: "ramp", traverseFeet: 5 },
    { id: "scouts-ramp-se-dn", from: "10,2", to: "11,2", mode: "ramp", traverseFeet: 5 },
    // Atalho de escalada pelo talude sul da crista (CD 10)
    { id: "scouts-climb-w-up", from: "8,3", to: "8,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "scouts-climb-w-dn", from: "8,2", to: "8,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "scouts-climb-e-up", from: "9,3", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "scouts-climb-e-dn", from: "9,2", to: "9,3", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const scoutsSafeSpawns: Position[] = [
  { x: 2, y: 5 },
  { x: 2, y: 6 },
  { x: 3, y: 5 },
  { x: 3, y: 7 },
  { x: 1, y: 5 },
  { x: 1, y: 7 },
];

const scoutsFlankSpawns: Position[] = [
  { x: 5, y: 1 },
  { x: 5, y: 2 },
  { x: 4, y: 1 },
  { x: 4, y: 2 },
  { x: 3, y: 2 },
  { x: 4, y: 3 },
];

const scoutsEnemySpawns: Position[] = [
  { x: 13, y: 5 },
  { x: 14, y: 6 },
  { x: 11, y: 7 },
  { x: 14, y: 2 },
  { x: 11, y: 9 },
  { x: 15, y: 5 },
];

export const FOREST_SCOUTS_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch06-scouts",
  title: "Trilha das raízes",
  objective:
    "Rompa a emboscada das aranhas batedoras, contornando as teias densas ou dominando a crista de raízes ao norte.",
  recommendedLevel: 4,
  map: {
    width: 18,
    height: 12,
    walls: scoutsWalls,
    transparentWalls: scoutsTransparentWalls,
    terrainLayout: scoutsTerrainLayout,
    initialZones: [
      {
        id: "ch06-scouts-web-center",
        kind: "web",
        cells: ["7,5", "8,5", "8,6", "7,6", "8,7"],
        label: "Teias densas das raízes (terreno difícil)",
      },
    ],
    background: "/maps/clareira.jpg",
    scenarioName: "Trilha das Raízes — Emboscada na Mata Antiga",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch06-scouts-glade-west",
        label: "Fresta de luz na trilha oeste",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 2, y: 6 } },
        brightFeet: 15,
        dimFeet: 25,
        active: true,
        colorHex: 0xd8c99b,
      },
      {
        id: "ch06-scouts-ridge-shaft",
        label: "Clareira na crista de raízes",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 8, y: 2 } },
        brightFeet: 15,
        dimFeet: 25,
        active: true,
        colorHex: 0xd8c99b,
      },
      {
        id: "ch06-scouts-glade-east",
        label: "Abertura de copa leste",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 14, y: 5 } },
        brightFeet: 15,
        dimFeet: 25,
        active: true,
        colorHex: 0xd8c99b,
      },
    ],
  },
  partySpawns: scoutsSafeSpawns,
  partySpawnsByEvent: {
    "forest-scouts-flank": scoutsFlankSpawns,
    "forest-scouts-safe": scoutsSafeSpawns,
  },
  enemySpawns: scoutsEnemySpawns,
  rosterStrategy: "spiders-forest-scouts",
  baseSeed: 6301,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Trilha das raízes",
    clueItems: ["A trilha da Mata Antiga bifurca perto dos postes entalhados de Dara."],
  },
};

// ---------------------------------------------------------------------------
// Encontro 2 (Opcional): Abrigo de Nilo — Clareira das Ervas (18×12)
// ---------------------------------------------------------------------------

const rescueOpaqueWalls: string[] = [
  // Tronco-muralha central dividindo a passarela elevada norte da baixada sul
  "6,5", "7,5", "8,5", "9,5", "10,5",
  // Laterais do abrigo de ervas a leste
  "13,2", "13,3",
  "13,8", "13,9",
];

/** Caixas de ervas, barris e pedras musgosas: cobertura baixa transparente à visão/luz. */
const rescueTransparentWalls: string[] = ["5,8", "9,8", "11,6", "15,4"];
const rescueWalls: string[] = [...rescueOpaqueWalls, ...rescueTransparentWalls];

const rescueTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch06-rescue-v1",
  surfaces: [
    // Passarela elevada de raízes ao norte (rota seca sem teias, 5 pés)
    { cell: "5,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "5,3", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,3", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "6,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "6,3", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,3", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,3", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,3", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,3", elevationFeet: 5, kind: "ledge", support: "walkable" },
  ],
  solids: [
    { cell: "6,2", bottomFeet: 0, topFeet: 5 },
    { cell: "7,2", bottomFeet: 0, topFeet: 5 },
    { cell: "8,2", bottomFeet: 0, topFeet: 5 },
    { cell: "9,2", bottomFeet: 0, topFeet: 5 },
    { cell: "10,2", bottomFeet: 0, topFeet: 5 },
    { cell: "6,3", bottomFeet: 0, topFeet: 5 },
    { cell: "7,3", bottomFeet: 0, topFeet: 5 },
    { cell: "8,3", bottomFeet: 0, topFeet: 5 },
    { cell: "9,3", bottomFeet: 0, topFeet: 5 },
    { cell: "10,3", bottomFeet: 0, topFeet: 5 },
  ],
  transitions: [
    { id: "rescue-ramp-nw-up", from: "5,2", to: "6,2", mode: "ramp", traverseFeet: 5 },
    { id: "rescue-ramp-nw-dn", from: "6,2", to: "5,2", mode: "ramp", traverseFeet: 5 },
    { id: "rescue-ramp-sw-up", from: "5,3", to: "6,3", mode: "ramp", traverseFeet: 5 },
    { id: "rescue-ramp-sw-dn", from: "6,3", to: "5,3", mode: "ramp", traverseFeet: 5 },
    { id: "rescue-ramp-ne-up", from: "11,2", to: "10,2", mode: "ramp", traverseFeet: 5 },
    { id: "rescue-ramp-ne-dn", from: "10,2", to: "11,2", mode: "ramp", traverseFeet: 5 },
    { id: "rescue-ramp-se-up", from: "11,3", to: "10,3", mode: "ramp", traverseFeet: 5 },
    { id: "rescue-ramp-se-dn", from: "10,3", to: "11,3", mode: "ramp", traverseFeet: 5 },
    { id: "rescue-climb-mid-up", from: "8,4", to: "8,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "rescue-climb-mid-dn", from: "8,3", to: "8,4", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const rescuePartySpawns: Position[] = [
  { x: 2, y: 4 },
  { x: 2, y: 6 },
  { x: 3, y: 3 },
  { x: 3, y: 7 },
  { x: 1, y: 5 },
  { x: 2, y: 7 },
];

const rescueEnemySpawns: Position[] = [
  { x: 13, y: 5 },
  { x: 12, y: 2 },
  { x: 11, y: 8 },
  { x: 14, y: 6 },
  { x: 12, y: 9 },
  { x: 15, y: 6 },
];

export const FOREST_RESCUE_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch06-rescue",
  title: "Abrigo do curandeiro",
  objective:
    "Libere o abrigo de Nilo usando a passarela elevada de raízes ao norte ou o flanco da baixada ao sul.",
  recommendedLevel: 4,
  map: {
    width: 18,
    height: 12,
    walls: rescueWalls,
    transparentWalls: rescueTransparentWalls,
    terrainLayout: rescueTerrainLayout,
    initialZones: [
      {
        id: "ch06-rescue-web-south",
        kind: "web",
        cells: ["7,7", "8,7", "8,8", "7,8"],
        label: "Teias na baixada das raízes (terreno difícil)",
      },
    ],
    background: "/maps/clareira.jpg",
    scenarioName: "Abrigo do Curandeiro — Clareira das Ervas",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch06-rescue-shelter-lantern",
        label: "Lanterna do abrigo de Nilo",
        kind: "lantern-hooded",
        anchor: { kind: "cell", position: { x: 15, y: 5 } },
        brightFeet: 30,
        dimFeet: 60,
        active: true,
        colorHex: 0xffc66e,
      },
      {
        id: "ch06-rescue-west-glade",
        label: "Abertura de copa oeste",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 2, y: 5 } },
        brightFeet: 15,
        dimFeet: 25,
        active: true,
        colorHex: 0xd8c99b,
      },
    ],
  },
  partySpawns: rescuePartySpawns,
  enemySpawns: rescueEnemySpawns,
  rosterStrategy: "spiders-forest-rescue",
  baseSeed: 6302,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Abrigo do curandeiro",
    clueItems: ["Nilo ouviu os guardas mencionarem a Torre de Racha-Pedra além da garganta."],
  },
};

// ---------------------------------------------------------------------------
// Encontro 3 (Assinatura Semichefe): Ninho da Tecelã das Raízes (20×14)
// ---------------------------------------------------------------------------

const predatorOpaqueWalls: string[] = [
  // Raízes maciças sustentando o terraço norte (deixam brecha central de 3 casas x=8..10)
  "6,3", "7,3",
  "11,3", "12,3",
  // Pilares de raízes gigantes no salão central (cobertura real contra Teia 15 m, corredores largos para porte 2×2)
  "7,6", "11,6",
  // Divisória sul criando o corredor de patrulha das ajudantes (brechas largas x=7..9 e x=12..14)
  "5,9", "6,9",
  "10,9", "11,9",
  "15,9",
];

/** Raízes baixas e rochas cobertas de musgo: cobertura sem bloquear linha de visão/luz. */
const predatorTransparentWalls: string[] = ["5,5", "9,5", "9,8", "13,10", "8,11"];
const predatorWalls: string[] = [...predatorOpaqueWalls, ...predatorTransparentWalls];

const predatorTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch06-predator-v1",
  surfaces: [
    // Rampas caminháveis em ambas as pontas do terraço norte (0 -> 5 pés)
    { cell: "5,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "5,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "13,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "13,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Terraço elevado norte (7×2 células a 5 pés — terreno firme sem teias, ideal para tiro/flanco)
    { cell: "6,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "11,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "12,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "6,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "11,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "12,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
  ],
  solids: [
    { cell: "6,1", bottomFeet: 0, topFeet: 5 },
    { cell: "7,1", bottomFeet: 0, topFeet: 5 },
    { cell: "8,1", bottomFeet: 0, topFeet: 5 },
    { cell: "9,1", bottomFeet: 0, topFeet: 5 },
    { cell: "10,1", bottomFeet: 0, topFeet: 5 },
    { cell: "11,1", bottomFeet: 0, topFeet: 5 },
    { cell: "12,1", bottomFeet: 0, topFeet: 5 },
    { cell: "6,2", bottomFeet: 0, topFeet: 5 },
    { cell: "7,2", bottomFeet: 0, topFeet: 5 },
    { cell: "8,2", bottomFeet: 0, topFeet: 5 },
    { cell: "9,2", bottomFeet: 0, topFeet: 5 },
    { cell: "10,2", bottomFeet: 0, topFeet: 5 },
    { cell: "11,2", bottomFeet: 0, topFeet: 5 },
    { cell: "12,2", bottomFeet: 0, topFeet: 5 },
  ],
  transitions: [
    { id: "pred-ramp-nw-up", from: "5,1", to: "6,1", mode: "ramp", traverseFeet: 5 },
    { id: "pred-ramp-nw-dn", from: "6,1", to: "5,1", mode: "ramp", traverseFeet: 5 },
    { id: "pred-ramp-sw-up", from: "5,2", to: "6,2", mode: "ramp", traverseFeet: 5 },
    { id: "pred-ramp-sw-dn", from: "6,2", to: "5,2", mode: "ramp", traverseFeet: 5 },
    { id: "pred-ramp-ne-up", from: "13,1", to: "12,1", mode: "ramp", traverseFeet: 5 },
    { id: "pred-ramp-ne-dn", from: "12,1", to: "13,1", mode: "ramp", traverseFeet: 5 },
    { id: "pred-ramp-se-up", from: "13,2", to: "12,2", mode: "ramp", traverseFeet: 5 },
    { id: "pred-ramp-se-dn", from: "12,2", to: "13,2", mode: "ramp", traverseFeet: 5 },
    // Escalada rápida no centro do terraço (CD 10)
    { id: "pred-climb-mid-up", from: "9,3", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "pred-climb-mid-dn", from: "9,2", to: "9,3", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const predatorDefaultSpawns: Position[] = [
  { x: 2, y: 6 },
  { x: 2, y: 7 },
  { x: 3, y: 5 },
  { x: 3, y: 7 },
  { x: 1, y: 6 },
  { x: 1, y: 7 },
];

const predatorRidgeSpawns: Position[] = [
  { x: 3, y: 2 },
  { x: 3, y: 3 },
  { x: 2, y: 2 },
  { x: 2, y: 4 },
  { x: 4, y: 2 },
  { x: 4, y: 3 },
];

const predatorFlankSpawns: Position[] = [
  { x: 3, y: 10 },
  { x: 3, y: 11 },
  { x: 2, y: 10 },
  { x: 2, y: 11 },
  { x: 4, y: 10 },
  { x: 4, y: 11 },
];

const predatorEnemySpawns: Position[] = [
  // Index 0: A Tecelã das Raízes (Grande 2×2 — ocupa 14,5..15,6, terreno aberto sem paredes/teias)
  { x: 14, y: 5 },
  // Ajudantes em patrulha com funções e ângulos distintos
  { x: 11, y: 11 },
  { x: 15, y: 2 },
  { x: 16, y: 10 },
  { x: 17, y: 6 },
  { x: 17, y: 3 },
];

export const FOREST_PREDATOR_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch06-predator",
  title: "A Tecelã das Raízes",
  objective:
    "Derrote a Tecelã das Raízes e sua ninhada no oco ancestral para abrir a passagem rumo ao Desfiladeiro.",
  recommendedLevel: 4,
  map: {
    width: 20,
    height: 14,
    walls: predatorWalls,
    transparentWalls: predatorTransparentWalls,
    terrainLayout: predatorTerrainLayout,
    initialZones: [
      {
        id: "ch06-predator-web-west",
        kind: "web",
        cells: ["6,7", "7,7", "8,7", "8,6"],
        label: "Ninho de teias oeste (terreno difícil)",
      },
      {
        id: "ch06-predator-web-east",
        kind: "web",
        cells: ["11,7", "12,7", "12,6", "12,5", "11,5"],
        label: "Ninho de teias leste (terreno difícil)",
      },
    ],
    background: "/maps/pantano.jpg",
    scenarioName: "Ninho da Tecelã das Raízes — Mata Antiga",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch06-predator-entry-glade",
        label: "Abertura de entrada oeste",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 2, y: 6 } },
        brightFeet: 15,
        dimFeet: 25,
        active: true,
        colorHex: 0xd5c79e,
      },
      {
        id: "ch06-predator-ridge-opening",
        label: "Fresta no terraço de raízes",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 9, y: 2 } },
        brightFeet: 15,
        dimFeet: 25,
        active: true,
        colorHex: 0xd5c79e,
      },
      {
        id: "ch06-predator-nest-shaft",
        label: "Facho pálido sobre o ninho",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 14, y: 6 } },
        brightFeet: 20,
        dimFeet: 30,
        active: true,
        colorHex: 0xc7d6be,
      },
    ],
  },
  partySpawns: predatorDefaultSpawns,
  partySpawnsByEvent: {
    "forest-boss-approach-ridge": predatorRidgeSpawns,
    "forest-boss-approach-flank": predatorFlankSpawns,
  },
  enemySpawns: predatorEnemySpawns,
  rosterStrategy: "spiders-forest-predator",
  baseSeed: 6303,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "A Tecelã das Raízes",
    clueItems: ["Marca na rocha além do ninho: o comboio subiu pela Garganta de Pedra rumo à Torre de Racha-Pedra."],
  },
};

export const CHAPTER06_JOURNEY: CampaignJourneyDefinition = {
  firstStageId: "forest-arrival",
  requiredEncounterIds: [FOREST_SCOUTS_ENCOUNTER.id, FOREST_PREDATOR_ENCOUNTER.id],
  stages: [
    {
      id: "forest-arrival",
      kind: "scene",
      title: "Sob as raízes da mata antiga",
      posterUrl: CHAPTER06_MEDIA_CONTRACT.poster,
      videoUrl: CHAPTER06_MEDIA_CONTRACT.introVideo,
      prose: [
        "Além do Rio Cinzento, a estrada do manifesto desaparece sob troncos monumentais. A luz do dia mal atravessa as copas altas; raízes grossas rasgam a terra úmida em corredores estreitos e fios de teia cintilam entre os galhos.",
        "Junto à borda de uma raiz caída repousa um alforje de ervas abandonado, ainda úmido de orvalho. Mais adiante, os sulcos pesados da carroça desviam abruptamente do trecho mais estreito da trilha — onde algo aguarda sob a penumbra.",
      ],
      nextStageId: "forest-approach",
    },
    {
      id: "forest-approach",
      kind: "choice",
      title: "Emboscada na trilha das raízes",
      posterUrl: CHAPTER06_DECISION_MEDIA.approachRoots,
      prose: [
        "À frente, o chão no centro da trilha está tomado por teias espessas entre raízes tombadas. Aranhas batedoras vigiam o gargalo principal sob a penumbra das copas.",
        "Vocês podem contornar pela crista elevada de raízes ao norte — entrando em flanco com acesso imediato ao terreno alto — ou avançar em formação fechada pelo trilho firme a oeste, evitando pisar nas teias centrais.",
      ],
      options: [
        {
          id: "flank-roots",
          label: "Contornar pela crista de raízes ao norte (Flanco tático)",
          description:
            "Entrar próximo às rampas da crista elevada (1,5 m) para ganhar linha de tiro e contornar o centro enredado.",
          imageUrl: CHAPTER06_DECISION_MEDIA.routeNorthRidge,
          routeBadge: "Flanco elevado · Terreno alto",
          nextStageId: "forest-scouts",
          event: "forest-scouts-flank",
        },
        {
          id: "safe-trail",
          label: "Avançar em formação firme pelo trilho oeste (Rota segura)",
          description:
            "Manter o grupo unido em chão firme e cobertura mútua, forçando as aranhas a cruzar a clareira.",
          imageUrl: CHAPTER06_DECISION_MEDIA.routeWestTrail,
          routeBadge: "Trilho firme · Cobertura mútua",
          nextStageId: "forest-scouts",
          event: "forest-scouts-safe",
        },
      ],
    },
    {
      id: "forest-scouts",
      kind: "encounter",
      title: "Trilha das raízes",
      posterUrl: CHAPTER06_DECISION_MEDIA.approachRoots,
      prose: [
        "As aranhas batedoras emergem das frestas entre os troncos. As manchas prateadas de teia no centro custam o dobro de movimento; a crista elevada ao norte e a trilha sul oferecem piso firme e cobertura contra disparos de teia.",
        "Use terreno, cobertura e alcance para quebrar a emboscada sem ficar enredado no meio da clareira.",
      ],
      encounter: FOREST_SCOUTS_ENCOUNTER,
      nextStageId: "forest-choice",
      lootStage: 4,
      victoryEvent: "forest-scouts-cleared",
      victoryText:
        "As batedoras recuam pelas copas ou tombam entre as raízes. Na bifurcação adiante, postes de madeira entalhada marcam três caminhos — e uma figura armada com cajado de trilha sai da sombra das árvores.",
      defeatText:
        "O mato e as teias fecharam o caminho. Retomem o encontro a partir da passagem firme com a estratégia revisada.",
    },
    {
      id: "forest-choice",
      kind: "choice",
      title: "Dara e o curandeiro isolado",
      posterUrl: CHAPTER06_DECISION_MEDIA.daraCrossroads,
      prose: [
        "Dara, guardiã adulta das trilhas, aponta os postes de madeira entalhados com uma folha, uma pedra e um ramo de erva. “A mata conhece os passos de quem não deveria estar aqui. Vi sulcos de roda na terra e a marca da torre numa pedra da trilha.”",
        "Ela abaixa a voz, olhando para o abrigo coberto de hera ao lado do caminho. “Nilo, nosso curandeiro, não voltou. Ouvi sua voz perto do abrigo. Se forem buscá-lo, posso indicar o caminho — há uma passarela de raízes ao norte e uma baixada ao sul. Se precisarem seguir direto, sigam a marca da pedra até a saída da garganta.”",
      ],
      options: [
        {
          id: "rescue-healer",
          label: "Seguir a marca da erva para resgatar Nilo (Missão opcional)",
          description:
            "Desviar até o abrigo de ervas cercado por aranhas. Vitória concede saque único e o relato completo de Nilo; é possível recuar sem recompensa.",
          imageUrl: CHAPTER06_DECISION_MEDIA.routeNiloShelter,
          routeBadge: "Opcional · Abrigo de Nilo",
          nextStageId: "forest-rescue",
          event: "forest-rescue-accepted",
        },
        {
          id: "follow-trail",
          label: "Seguir a marca da pedra direto rumo à saída da mata",
          description:
            "Seguir os sulcos da carroça até a encosta da garganta. A pista principal permanece garantida.",
          imageUrl: CHAPTER06_DECISION_MEDIA.routeStoneGorge,
          routeBadge: "Rota principal · Rumo à garganta",
          nextStageId: "forest-nest-clue",
          event: "forest-rescue-declined",
        },
      ],
    },
    {
      id: "forest-rescue",
      kind: "encounter",
      title: "Abrigo do curandeiro",
      posterUrl: CHAPTER06_DECISION_MEDIA.routeNiloShelter,
      prose: [
        "A lanterna de Nilo ainda brilha junto à entrada do abrigo de madeira, mas aranhas patrulham a clareira. Um tronco colossal divide o acesso em duas rotas táticas: a passarela seca de raízes elevadas ao norte (sem teias) e a baixada larga ao sul (com teias no atalho central e cobertura de rochas).",
        "Escolham como dividir ou concentrar o avanço para limpar o abrigo e libertar Nilo.",
      ],
      encounter: FOREST_RESCUE_ENCOUNTER,
      nextStageId: "forest-healer",
      lootStage: 4,
      victoryEvent: "forest-healer-rescued",
      optional: {
        skipToStageId: "forest-nest-clue",
        event: "forest-rescue-abandoned",
      },
      victoryText:
        "A última aranha cai diante da lanterna. A porta de tábuas range ao abrir, revelando Nilo ileso com seus maços de ervas.",
      defeatText:
        "As aranhas cercaram a clareira do abrigo. Retomem o resgate do checkpoint ou abandonem o desvio para seguir pela trilha principal.",
    },
    {
      id: "forest-healer",
      kind: "scene",
      title: "O relato de Nilo",
      // Pendente retrato/cena dedicado de Nilo (CHAPTER06_MEDIA_CONTRACT.niloPoster); usa a arte real do abrigo de ervas.
      posterUrl: CHAPTER06_DECISION_MEDIA.routeNiloShelter,
      prose: [
        "Nilo, curandeiro adulto de olhar atento, recolhe o alforje de ervas e agradece com firmeza. “Um carro de lona passou enquanto eu recolhia plantas. Ouvi um guarda dizer: ‘A pedra vai para Racha-Pedra.’ Fiquem atentos; a garganta não perdoa distrações.”",
        "Antes de retornar com Dara por um trilho seguro, ele deixa um aviso tático: “A saída para o desfiladeiro foi tomada pela Tecelã das Raízes. O centro do oco está coberto de teias grossas e crias patrulham o corredor sul — mas as raízes ao norte formam um terraço seco elevado.”",
      ],
      nextStageId: "forest-nest-clue",
    },
    {
      id: "forest-nest-clue",
      kind: "choice",
      title: "À beira do ninho da Tecelã",
      posterUrl: CHAPTER06_DECISION_MEDIA.nestClue,
      prose: [
        "A saída da floresta desce para um oco colossal entre raízes ancestrais. Um facho pálido corta a copa sobre o centro do ninho, revelando uma predadora imensa de carapaça espinhosa — A Tecelã das Raízes — capaz de golpear a 3 metros com veneno e disparar teias a longa distância.",
        "Duas manchas densas de teia dividem o salão central, enquanto crias mais ágeis rondam o corredor sul e as raízes elevadas ao norte formam um terraço livre de teias. Escolha como posicionar o grupo antes de iniciar o confronto.",
      ],
      options: [
        {
          id: "approach-high-roots",
          label: "Entrar pelo terraço de raízes ao norte (Terreno alto e alcance)",
          description:
            "Posicionar o grupo junto às rampas do terraço elevado (1,5 m) para atacar de cima, manter distância das presas da Tecelã e evitar o pântano de teias.",
          imageUrl: CHAPTER06_DECISION_MEDIA.routeNestRidge,
          routeBadge: "Terraço norte · +1 terreno elevado",
          nextStageId: "forest-predator",
          event: "forest-boss-approach-ridge",
        },
        {
          id: "approach-firm-flank",
          label: "Avançar pelo corredor firme ao sul (Interceptar ajudantes)",
          description:
            "Usar as raízes maciças do sul como cobertura contra as teias da Tecelã enquanto neutraliza as patrulhas menores primeiro.",
          imageUrl: CHAPTER06_DECISION_MEDIA.routeNestCorridor,
          routeBadge: "Corredor sul · Cobertura e flanco",
          nextStageId: "forest-predator",
          event: "forest-boss-approach-flank",
        },
      ],
    },
    {
      id: "forest-predator",
      kind: "encounter",
      title: "A Tecelã das Raízes",
      // Pendente pôster dedicado da criatura (CHAPTER06_MEDIA_CONTRACT.tecelaPoster); usa a arte real do oco do ninho.
      posterUrl: CHAPTER06_DECISION_MEDIA.nestClue,
      prose: [
        "A Tecelã das Raízes ergue as patas dianteiras sob o facho pálido do oco ancestral. Com porte Grande (2×2), alcance de 3 metros, veneno debilitante e teias de longo alcance, ela tenta prender o grupo nos trechos enredados enquanto suas crias flanqueiam pelos corredores laterais.",
        "Use os pilares de raiz como cobertura contra teias, controle a prioridade das ajudantes e aproveite o terraço norte ou o corredor firme ao sul para vencer o encontro.",
      ],
      encounter: FOREST_PREDATOR_ENCOUNTER,
      nextStageId: "forest-ending",
      lootStage: 5,
      victoryEvent: "forest-gorge-route-found",
      victoryText:
        "A Tecelã das Raízes tomba entre os fios rompidos, e a saída leste da Mata Antiga finalmente se abre rumo às escarpas.",
      defeatText:
        "A Tecelã das Raízes fechou a saída da floresta. Reorganizem a estratégia e retomem o combate a partir do checkpoint do ninho.",
    },
    {
      id: "forest-ending",
      kind: "ending",
      title: "A marca da garganta",
      posterUrl: CHAPTER06_DECISION_MEDIA.routeStoneGorge,
      prose: [
        "Com a saída livre, vocês encontram na rocha junto à encosta a marca entalhada de uma torre ao lado de um risco apontando diretamente para o Desfiladeiro. O comboio que transporta a contrachave deixou a mata e subiu rumo à Garganta de Pedra e à Torre de Racha-Pedra.",
        "Dara acena da linha das árvores enquanto a névoa fria das montanhas anuncia o próximo trecho da jornada. Se Nilo foi resgatado, segue em segurança de volta ao abrigo com ela; o caminho até o Capítulo 7 (Desfiladeiro) está traçado.",
      ],
    },
  ],
};
