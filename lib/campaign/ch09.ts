import type { CampaignEncounterSpec, CampaignJourneyDefinition } from "./types";
import type { Position, TerrainLayout } from "@/lib/rules/types";

/**
 * Contrato de mídia do Capítulo 9 (Passagem Inundada — Aquedutos Submersos).
 * Usa fallback real existente em disco + prosa completa enquanto os vídeos Flow são produzidos em paralelo.
 */
export const CHAPTER09_MEDIA_CONTRACT = {
  introVideo: "/campaign/valedoria/ch09-intro.mp4",
  poster: "/campaign/valedoria/scenes/ch09-poster.webp",
  tavioChoiceVideo: "/campaign/valedoria/ch09-tavio.mp4",
  tavioPoster: "/campaign/valedoria/scenes/ch09-tavio-poster.webp",
  markersPoster: "/campaign/valedoria/scenes/ch09-markers-poster.webp",
  cubePoster: "/campaign/valedoria/scenes/ch09-cube-poster.webp",
  branchCatwalk: "/campaign/valedoria/scenes/ch09-branch-catwalk.webp",
  branchChannel: "/campaign/valedoria/scenes/ch09-branch-channel.webp",
  branchMark: "/campaign/valedoria/scenes/ch09-branch-mark.webp",
  branchPressOn: "/campaign/valedoria/scenes/ch09-branch-press-on.webp",
} as const;

const CH09_FALLBACK_MEDIA = {
  aqueduct: "/campaign/valedoria/ground/aqueduct-wet-stone.webp",
  dungeon: "/maps/masmorra.jpg",
  swamp: "/maps/pantano.jpg",
} as const;

// ---------------------------------------------------------------------------
// Encontro 1: Câmara de Manutenção — Gelatina Ocre (18×12)
// ---------------------------------------------------------------------------

const ochreOpaqueWalls: string[] = [
  // Pilares de tijolo sob a passarela seca norte (brecha central x=7..10 em y=3)
  "5,3", "6,3",
  "11,3", "12,3",
  // Contrafortes dos canais sul
  "6,8", "7,8",
  "11,8", "12,8",
];

/** Grades de comporta e caixas de ferramentas baixas: cobertura sem bloquear visão/luz. */
const ochreTransparentWalls: string[] = ["4,6", "9,5", "10,6", "13,8"];
const ochreWalls: string[] = [...ochreOpaqueWalls, ...ochreTransparentWalls];

const ochreTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch09-ochre-v1",
  surfaces: [
    // Rampas dos zeladores subindo à Passarela Seca Norte (0 -> 5 pés)
    { cell: "5,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "5,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Passarela Seca Norte (5 pés / 1,5 m)
    { cell: "6,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "6,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    // Plataforma das Comportas (10 pés / 3 m, escalável CD 10)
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
    { id: "ochre-ramp-nw-up", from: "5,1", to: "6,1", mode: "ramp", traverseFeet: 5 },
    { id: "ochre-ramp-nw-dn", from: "6,1", to: "5,1", mode: "ramp", traverseFeet: 5 },
    { id: "ochre-ramp-sw-up", from: "5,2", to: "6,2", mode: "ramp", traverseFeet: 5 },
    { id: "ochre-ramp-sw-dn", from: "6,2", to: "5,2", mode: "ramp", traverseFeet: 5 },
    { id: "ochre-ramp-ne-up", from: "11,1", to: "10,1", mode: "ramp", traverseFeet: 5 },
    { id: "ochre-ramp-ne-dn", from: "10,1", to: "11,1", mode: "ramp", traverseFeet: 5 },
    { id: "ochre-ramp-se-up", from: "11,2", to: "10,2", mode: "ramp", traverseFeet: 5 },
    { id: "ochre-ramp-se-dn", from: "10,2", to: "11,2", mode: "ramp", traverseFeet: 5 },
    // Escalada pela parede sul da passarela (0 -> 5 pés, CD 10)
    { id: "ochre-climb-s1-up", from: "7,3", to: "7,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ochre-climb-s1-dn", from: "7,2", to: "7,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ochre-climb-s2-up", from: "9,3", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ochre-climb-s2-dn", from: "9,2", to: "9,3", mode: "climb", traverseFeet: 5, dc: 10 },
    // Escalada à Plataforma das Comportas (5 -> 10 pés, CD 10)
    { id: "ochre-valve-w-up", from: "7,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ochre-valve-w-dn", from: "8,1", to: "7,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ochre-valve-e-up", from: "9,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ochre-valve-e-dn", from: "8,1", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ochre-valve-s-up", from: "8,2", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ochre-valve-s-dn", from: "8,1", to: "8,2", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const ochreFloorSpawns: Position[] = [
  { x: 2, y: 5 },
  { x: 2, y: 6 },
  { x: 3, y: 5 },
  { x: 3, y: 7 },
  { x: 1, y: 5 },
  { x: 1, y: 7 },
];

const ochreCatwalkSpawns: Position[] = [
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 2, y: 1 },
  { x: 2, y: 2 },
  { x: 4, y: 1 },
  { x: 4, y: 2 },
];

/** Âncoras amplas sem sobreposição para Gelatinas Ocres (Grande 2×2). */
const ochreEnemySpawns: Position[] = [
  { x: 14, y: 4 },
  { x: 14, y: 8 },
  { x: 14, y: 1 },
  { x: 11, y: 4 },
  { x: 15, y: 6 },
  { x: 12, y: 9 },
];

export const AQUEDUCT_OCHRE_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch09-ochre",
  title: "Câmara de manutenção",
  objective:
    "Atravesse a câmara de manutenção dos aquedutos mantendo distância do agarrar da Gelatina Ocre pelos canais rasos e pela passarela seca.",
  recommendedLevel: 6,
  map: {
    width: 18,
    height: 12,
    walls: ochreWalls,
    transparentWalls: ochreTransparentWalls,
    terrainLayout: ochreTerrainLayout,
    initialZones: [
      {
        id: "ch09-ochre-shallow-center",
        kind: "difficult-terrain",
        cells: ["7,5", "8,5", "7,6", "8,6", "8,7"],
        label: "Lodo e água rasa do canal central (terreno difícil)",
      },
      {
        id: "ch09-ochre-shallow-south",
        kind: "difficult-terrain",
        cells: ["7,10", "8,10", "9,10", "10,10"],
        label: "Escoadouro raso sul (terreno difícil)",
      },
    ],
    background: "/maps/masmorra.jpg",
    scenarioName: "Câmara de Manutenção — Aquedutos Submersos",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch09-ochre-west-torch",
        label: "Arandela da porta baixa oeste",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 2, y: 6 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffbc68,
      },
      {
        id: "ch09-ochre-catwalk-lantern",
        label: "Lanterna da passarela dos zeladores",
        kind: "lantern-hooded",
        anchor: { kind: "cell", position: { x: 8, y: 2 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xc2e6d5,
      },
      {
        id: "ch09-ochre-east-sconce",
        label: "Braseiro da comporta leste",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 15, y: 5 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffb357,
      },
    ],
  },
  partySpawns: ochreFloorSpawns,
  partySpawnsByEvent: {
    "aqueduct-ochre-catwalk": ochreCatwalkSpawns,
    "aqueduct-ochre-floor": ochreFloorSpawns,
  },
  enemySpawns: ochreEnemySpawns,
  rosterStrategy: "oozes-aqueduct-ochre",
  baseSeed: 9301,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Câmara de manutenção",
    clueItems: ["Passagem livre até a ponte seca do zelador Tavio."],
  },
};

// ---------------------------------------------------------------------------
// Encontro 2 (Assinatura Enorme 3×3): Reservatório do Cubo Gelatinoso (20×14)
// ---------------------------------------------------------------------------

const cubeOpaqueWalls: string[] = [
  // Pilares sob a Passarela Seca Norte (brecha larga x=7..11 em y=3)
  "5,3", "6,3",
  "12,3", "13,3",
  // Duas colunas espaçadas no tanque (preservam corredores livres >= 3×3 para o Cubo Enorme!)
  "7,7", "11,10",
  // Segmentos do muro das comportas sul
  "5,10", "6,10",
  "15,10", "16,10",
];

/** Tampas de escotilha e pedras baixas: cobertura sem bloquear visão/luz nem o porte 3×3 do Cubo. */
const cubeTransparentWalls: string[] = ["4,6", "9,5", "10,9", "13,12"];
const cubeWalls: string[] = [...cubeOpaqueWalls, ...cubeTransparentWalls];

const cubeTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch09-cube-v1",
  surfaces: [
    // Rampas da Passarela Seca Norte (0 -> 5 pés; largura 2 casas impede o Cubo 3×3 de subir!)
    { cell: "4,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "4,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "14,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "14,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Passarela Seca Norte (5 pés / 1,5 m)
    { cell: "5,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "6,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "11,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "12,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "13,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "5,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "6,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "11,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "12,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "13,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    // Plataforma das Doze Comportas (10 pés / 3 m, escalável CD 10)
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
    { cell: "13,1", bottomFeet: 0, topFeet: 5 },
    { cell: "5,2", bottomFeet: 0, topFeet: 5 },
    { cell: "6,2", bottomFeet: 0, topFeet: 5 },
    { cell: "7,2", bottomFeet: 0, topFeet: 5 },
    { cell: "8,2", bottomFeet: 0, topFeet: 5 },
    { cell: "9,2", bottomFeet: 0, topFeet: 5 },
    { cell: "10,2", bottomFeet: 0, topFeet: 5 },
    { cell: "11,2", bottomFeet: 0, topFeet: 5 },
    { cell: "12,2", bottomFeet: 0, topFeet: 5 },
    { cell: "13,2", bottomFeet: 0, topFeet: 5 },
  ],
  transitions: [
    { id: "cube-ramp-nw-up", from: "4,1", to: "5,1", mode: "ramp", traverseFeet: 5 },
    { id: "cube-ramp-nw-dn", from: "5,1", to: "4,1", mode: "ramp", traverseFeet: 5 },
    { id: "cube-ramp-sw-up", from: "4,2", to: "5,2", mode: "ramp", traverseFeet: 5 },
    { id: "cube-ramp-sw-dn", from: "5,2", to: "4,2", mode: "ramp", traverseFeet: 5 },
    { id: "cube-ramp-ne-up", from: "14,1", to: "13,1", mode: "ramp", traverseFeet: 5 },
    { id: "cube-ramp-ne-dn", from: "13,1", to: "14,1", mode: "ramp", traverseFeet: 5 },
    { id: "cube-ramp-se-up", from: "14,2", to: "13,2", mode: "ramp", traverseFeet: 5 },
    { id: "cube-ramp-se-dn", from: "13,2", to: "14,2", mode: "ramp", traverseFeet: 5 },
    // Escalada pela face sul da passarela seca (0 -> 5 pés, CD 10)
    { id: "cube-climb-s1-up", from: "8,3", to: "8,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "cube-climb-s1-dn", from: "8,2", to: "8,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "cube-climb-s2-up", from: "10,3", to: "10,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "cube-climb-s2-dn", from: "10,2", to: "10,3", mode: "climb", traverseFeet: 5, dc: 10 },
    // Escalada à Plataforma das Doze Comportas (5 -> 10 pés, CD 10)
    { id: "cube-plat-w-up", from: "7,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "cube-plat-w-dn", from: "8,1", to: "7,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "cube-plat-sw-up", from: "8,2", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "cube-plat-sw-dn", from: "8,1", to: "8,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "cube-plat-e-up", from: "10,1", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "cube-plat-e-dn", from: "9,1", to: "10,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "cube-plat-se-up", from: "9,2", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "cube-plat-se-dn", from: "9,1", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const cubeWalkwaySpawns: Position[] = [
  { x: 2, y: 6 },
  { x: 2, y: 7 },
  { x: 3, y: 5 },
  { x: 3, y: 7 },
  { x: 1, y: 6 },
  { x: 1, y: 7 },
];

const cubeCatwalkSpawns: Position[] = [
  { x: 2, y: 1 },
  { x: 2, y: 2 },
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 1, y: 2 },
  { x: 3, y: 3 },
];

/** Slot 0: Cubo do Reservatório (Enorme 3×3, ocupa 14,5..16,7). Demais slots suportam Gelatina Ocre (2×2). */
const cubeEnemySpawns: Position[] = [
  { x: 14, y: 5 },
  { x: 15, y: 1 },
  { x: 12, y: 9 },
  { x: 17, y: 5 },
  { x: 17, y: 8 },
  { x: 15, y: 11 },
];

export const AQUEDUCT_CUBE_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch09-cube",
  title: "Cubo do Reservatório",
  objective:
    "Derrote o Cubo Gelatinoso Enorme (3×3) no reservatório dos aquedutos usando a passarela seca elevada e ataques coordenados para abrir a escada até Valdória.",
  recommendedLevel: 6,
  map: {
    width: 20,
    height: 14,
    walls: cubeWalls,
    transparentWalls: cubeTransparentWalls,
    terrainLayout: cubeTerrainLayout,
    initialZones: [
      {
        id: "ch09-cube-spillway-west",
        kind: "difficult-terrain",
        cells: ["5,7", "6,7", "6,8", "5,8"],
        label: "Vertedouro raso oeste (terreno difícil)",
      },
      {
        id: "ch09-cube-spillway-east",
        kind: "difficult-terrain",
        cells: ["11,7", "12,7", "12,8", "11,8"],
        label: "Vertedouro raso leste (terreno difícil)",
      },
    ],
    background: "/maps/masmorra.jpg",
    scenarioName: "Reservatório do Cubo — Aquedutos Submersos",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch09-cube-west-sconce",
        label: "Arandela da entrada oeste",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 2, y: 6 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffbc68,
      },
      {
        id: "ch09-cube-catwalk-light",
        label: "Lanterna da passarela das doze comportas",
        kind: "lantern-hooded",
        anchor: { kind: "cell", position: { x: 9, y: 2 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xc2e6d5,
      },
      {
        id: "ch09-cube-cistern-glow",
        label: "Braseiro da escada para Valdória",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 16, y: 6 } },
        brightFeet: 30,
        dimFeet: 50,
        active: true,
        colorHex: 0x9ce2b8,
      },
    ],
  },
  partySpawns: cubeWalkwaySpawns,
  partySpawnsByEvent: {
    "aqueduct-path-marked": cubeCatwalkSpawns,
    "aqueduct-path-unmarked": cubeWalkwaySpawns,
  },
  enemySpawns: cubeEnemySpawns,
  rosterStrategy: "oozes-aqueduct-cube",
  baseSeed: 9303,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Encaixe das doze marcas decifrado",
    clueItems: [
      "Entalhe de bronze na parede dos dutos coincide com as doze marcas do manual e da contrachave.",
    ],
  },
};

export const CHAPTER09_JOURNEY: CampaignJourneyDefinition = {
  firstStageId: "aqueduct-arrival",
  requiredEncounterIds: [AQUEDUCT_OCHRE_ENCOUNTER.id, AQUEDUCT_CUBE_ENCOUNTER.id],
  stages: [
    {
      id: "aqueduct-arrival",
      kind: "scene",
      title: "Sob os canais antigos da serra",
      posterUrl: CHAPTER09_MEDIA_CONTRACT.poster,
      videoUrl: CHAPTER09_MEDIA_CONTRACT.introVideo,
      prose: [
        "Envolta em pano grosso dentro do alforje do grupo, a contrachave segue intacta e segura. Com a estrada principal bloqueada após a queda de Racha-Pedra, a planta no verso do manual guia vocês até uma porta baixa de ferro que desce aos Aquedutos Submersos.",
        "Água corrente murmura pelos canais laterais enquanto passarelas de pedra seca serpenteiam sob abóbadas gotejantes. Nas câmaras de manutenção adiante, massas âmbar translúcidas despertadas pela ressonância arrastam-se lentamente pelas lajes.",
      ],
      nextStageId: "aqueduct-approach",
    },
    {
      id: "aqueduct-approach",
      kind: "choice",
      title: "Câmara de manutenção inundada",
      posterUrl: CH09_FALLBACK_MEDIA.dungeon,
      prose: [
        "Uma Gelatina Ocre enorme bloqueia o centro da câmara de manutenção. Apesar do deslocamento lento (3 m), seus pseudópodes agarram e esmagam quem fica encurralado nos vertedouros rasos.",
        "Vocês podem subir pela passarela seca dos zeladores ao norte (1,5 m de altura, com acesso a uma plataforma de comportas de 3 m) para manter terreno firme e ângulo limpo — ou avançar pelo piso baixo junto aos pilares oeste para cercar o trecho.",
      ],
      options: [
        {
          id: "catwalk-dry",
          label: "Subir pela passarela seca dos zeladores ao norte",
          description:
            "Entrar junto às rampas da passarela elevada (1,5 m) para evitar o lodo central e explorar a lentidão da Gelatina Ocre.",
          imageUrl: CH09_FALLBACK_MEDIA.aqueduct,
          routeBadge: "Passarela norte · Piso seco 1,5 m",
          nextStageId: "aqueduct-ochre",
          event: "aqueduct-ochre-catwalk",
        },
        {
          id: "channel-flank",
          label: "Avançar pelo corredor dos pilares a oeste",
          description:
            "Usar os pilares e grades baixas como cobertura enquanto contorna os trechos de água rasa.",
          imageUrl: CH09_FALLBACK_MEDIA.dungeon,
          routeBadge: "Piso baixo · Pilares de pedra",
          nextStageId: "aqueduct-ochre",
          event: "aqueduct-ochre-floor",
        },
      ],
    },
    {
      id: "aqueduct-ochre",
      kind: "encounter",
      title: "Câmara de manutenção",
      posterUrl: CH09_FALLBACK_MEDIA.aqueduct,
      prose: [
        "A Gelatina Ocre ondula sobre as pedras úmidas estendendo pseudópodes lentos, porém capazes de agarrar e esmagar. Evite o lodo dos canais rasos (terreno difícil) e use distância, pilares e a passarela seca norte para controlar o espaço.",
      ],
      encounter: AQUEDUCT_OCHRE_ENCOUNTER,
      nextStageId: "aqueduct-choice",
      lootStage: 6,
      victoryEvent: "aqueduct-ochre-cleared",
      victoryText:
        "A massa âmbar perde forma e escoa pelas grelhas do dreno. No entroncamento seguinte, um homem adulto de avental encerado e giz na mão acena de cima de uma ponte seca.",
      defeatText:
        "O limo bloqueou a passagem da câmara de manutenção. Retomem o encontro a partir da entrada seca do túnel.",
    },
    {
      id: "aqueduct-choice",
      kind: "choice",
      title: "Tavio e a rota seca dos evacuados",
      posterUrl: CH09_FALLBACK_MEDIA.dungeon,
      prose: [
        "Tavio, zelador adulto dos aquedutos de Valdória, examina a contrachave com alívio contido antes de apontar os corredores secos. “A água não segue o caminho antigo. Se deixarem marcas de carvão no trecho seco, quem fugir da cidade poderá seguir por ele em segurança.”",
        "Ele aponta a escada de ferro trancada que dá acesso direto à passarela superior do grande reservatório adiante. “Se me ajudarem a marcar a saída agora, destranco a passarela alta para vocês — um cubo transparente imenso tomou o piso do reservatório. Se tiverem pressa, a passagem inferior continua aberta.”",
      ],
      options: [
        {
          id: "mark-passage",
          label: "Marcar o trecho seco com carvão para Tavio e usar a passarela alta",
          description:
            "Registrar a rota de evacuação para o epílogo (sem XP adicional) e iniciar o confronto no reservatório junto às rampas da Passarela Seca Norte (1,5 m).",
          imageUrl: CH09_FALLBACK_MEDIA.aqueduct,
          routeBadge: "Rota marcada · Passarela alta",
          nextStageId: "aqueduct-markers",
          event: "aqueduct-path-marked",
        },
        {
          id: "press-on",
          label: "Seguir imediatamente pela passarela inferior do reservatório",
          description:
            "Avançar direto sem atraso. O encaixe das doze marcas e a escada para Valdória permanecem garantidos na vitória.",
          imageUrl: CH09_FALLBACK_MEDIA.swamp,
          routeBadge: "Passagem direta · Piso do tanque",
          nextStageId: "aqueduct-cube",
          event: "aqueduct-path-unmarked",
        },
      ],
    },
    {
      id: "aqueduct-markers",
      kind: "scene",
      title: "Sinais de carvão na pedra seca",
      posterUrl: CH09_FALLBACK_MEDIA.aqueduct,
      prose: [
        "Em poucos minutos, setas claras de carvão ligam as passarelas firmes entre os drenos até a saída segura. Tavio limpa as mãos e gira a chave da comporta superior: “Agora a saída tem sinal. Acima, o sino ainda está rachado.”",
        "Antes de vocês avançarem para o reservatório, ele dá um aviso valioso: “O cubo transparente ocupa três lajes inteiras de largura e engolfa quem ficar parado no seu caminho — mas a passarela elevada ao norte é estreita demais para ele subir.”",
      ],
      nextStageId: "aqueduct-cube",
    },
    {
      id: "aqueduct-cube",
      kind: "encounter",
      title: "Cubo do Reservatório",
      posterUrl: CH09_FALLBACK_MEDIA.swamp,
      prose: [
        "Um brilho esverdeado quase invisível desliza pelo reservatório amplo: o Cubo do Reservatório, uma massa gelatinosa Enorme (3×3) com alcance de 3 metros capaz de engolfar alvos lentos no piso do tanque.",
        "Use a Passarela Seca Norte (1,5 m / 3 m — estreita demais para o porte 3×3 do Cubo), os pilares centrais e ataques coordenados para desobstruir a escada rumo a Valdória.",
      ],
      encounter: AQUEDUCT_CUBE_ENCOUNTER,
      nextStageId: "aqueduct-ending",
      lootStage: 7,
      victoryEvent: "aqueduct-tuning-slot-found",
      victoryText:
        "A membrana translúcida se rompe num estalo abafado e a escadaria de pedra sob os bairros baixos enfim fica desimpedida.",
      defeatText:
        "O cubo fechou a passagem do reservatório. Retomem o confronto a partir da passarela firme.",
    },
    {
      id: "aqueduct-ending",
      kind: "ending",
      title: "O encaixe das doze marcas",
      posterUrl: CH09_FALLBACK_MEDIA.aqueduct,
      prose: [
        "Junto à base da escada de saída, vocês encontram um antigo entalhe de bronze gravado na parede dos dutos: exatamente doze sulcos dispostos em círculo, espelhando o desenho do manual de Racha-Pedra e o formato da contrachave intacta que vocês carregam.",
        "Agora não resta dúvida de como alinhar a pedra ao bronze — mas, do alto da grade que dá para a praça baixa de Valdória, chegam gritos de alerta e passos arrastados. A cidade está sitiada. O retorno culmina no Capítulo 10.",
      ],
    },
  ],
};
