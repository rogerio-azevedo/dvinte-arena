import type { CampaignEncounterSpec, CampaignJourneyDefinition, CampaignSaveV1 } from "./types";
import type { Position, TerrainLayout } from "@/lib/rules/types";

/**
 * Contrato de mídia do Capítulo 12 (Coração do Abismo — Fenda Sob Valdória).
 * Usa fallback real existente em disco + prosa completa enquanto vídeos finais são opcionais.
 */
export const CHAPTER12_MEDIA_CONTRACT = {
  introVideo: "/campaign/valedoria/ch12-intro.mp4",
  epilogueVideo: "/campaign/valedoria/ch12-epilogue.mp4",
  poster: "/campaign/valedoria/scenes/ch12-poster.webp",
  guardianPoster: "/campaign/valedoria/scenes/ch12-guardian-poster.webp",
  sealPoster: "/campaign/valedoria/scenes/ch12-seal-poster.webp",
  branchRidge: "/campaign/valedoria/scenes/ch12-branch-ridge.webp",
  branchArch: "/campaign/valedoria/scenes/ch12-branch-arch.webp",
  branchTruth: "/campaign/valedoria/scenes/ch12-branch-truth.webp",
  branchVigil: "/campaign/valedoria/scenes/ch12-branch-vigil.webp",
} as const;

const CH12_FALLBACK_MEDIA = {
  abyssSlate: "/campaign/valedoria/ground/crypt-slate.webp",
  bronzeRim: "/campaign/valedoria/ground/copper-stone.webp",
  dawnSquare: "/campaign/valedoria/ground/valdoria-siege-square.webp",
  dungeon: "/maps/masmorra.jpg",
} as const;

// ---------------------------------------------------------------------------
// Encontro 1: Limiar dos Alicerces — Sombras da Fenda (18×12, combate aéreo + arco 20 pés)
// ---------------------------------------------------------------------------

const shadesOpaqueWalls: string[] = [
  // Contrafortes sob o Terraço dos Alicerces ao norte
  "5,3", "6,3",
  "11,3", "12,3",
  // Pilares do Arco Antigo ao sul (enquadrando teto de 20 pés / 6 m)
  "6,8", "7,8",
  "10,8", "11,8",
];

/** Lascas de pedra e arcos de bronze caídos: cobertura sem bloquear visão/luz. */
const shadesTransparentWalls: string[] = ["4,6", "9,5", "10,6", "13,8"];
const shadesWalls: string[] = [...shadesOpaqueWalls, ...shadesTransparentWalls];

const shadesTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch12-shades-v1",
  surfaces: [
    { cell: "5,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "5,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Terraço dos Alicerces Norte (5 pés / 1,5 m)
    { cell: "6,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "6,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    // Monólito de Bronze (10 pés / 3 m, escalável CD 10)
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
  ceilings: [
    // Arco Antigo Sul (teto de 20 pés / 6 m, obrigando espectros voadores a baixar)
    { cell: "7,9", ceilingFeet: 20 },
    { cell: "8,9", ceilingFeet: 20 },
    { cell: "9,9", ceilingFeet: 20 },
    { cell: "10,9", ceilingFeet: 20 },
    { cell: "7,10", ceilingFeet: 20 },
    { cell: "8,10", ceilingFeet: 20 },
    { cell: "9,10", ceilingFeet: 20 },
    { cell: "10,10", ceilingFeet: 20 },
    { cell: "7,11", ceilingFeet: 20 },
    { cell: "8,11", ceilingFeet: 20 },
    { cell: "9,11", ceilingFeet: 20 },
    { cell: "10,11", ceilingFeet: 20 },
  ],
  transitions: [
    { id: "shd-ramp-nw-up", from: "5,1", to: "6,1", mode: "ramp", traverseFeet: 5 },
    { id: "shd-ramp-nw-dn", from: "6,1", to: "5,1", mode: "ramp", traverseFeet: 5 },
    { id: "shd-ramp-sw-up", from: "5,2", to: "6,2", mode: "ramp", traverseFeet: 5 },
    { id: "shd-ramp-sw-dn", from: "6,2", to: "5,2", mode: "ramp", traverseFeet: 5 },
    { id: "shd-ramp-ne-up", from: "11,1", to: "10,1", mode: "ramp", traverseFeet: 5 },
    { id: "shd-ramp-ne-dn", from: "10,1", to: "11,1", mode: "ramp", traverseFeet: 5 },
    { id: "shd-ramp-se-up", from: "11,2", to: "10,2", mode: "ramp", traverseFeet: 5 },
    { id: "shd-ramp-se-dn", from: "10,2", to: "11,2", mode: "ramp", traverseFeet: 5 },
    { id: "shd-climb-s1-up", from: "7,3", to: "7,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "shd-climb-s1-dn", from: "7,2", to: "7,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "shd-climb-s2-up", from: "9,3", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "shd-climb-s2-dn", from: "9,2", to: "9,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "shd-mono-w-up", from: "7,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "shd-mono-w-dn", from: "8,1", to: "7,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "shd-mono-e-up", from: "9,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "shd-mono-e-dn", from: "8,1", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "shd-mono-s-up", from: "8,2", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "shd-mono-s-dn", from: "8,1", to: "8,2", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const shadesArchSpawns: Position[] = [
  { x: 2, y: 9 },
  { x: 2, y: 10 },
  { x: 3, y: 9 },
  { x: 3, y: 10 },
  { x: 1, y: 9 },
  { x: 1, y: 10 },
];

const shadesRidgeSpawns: Position[] = [
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 2, y: 1 },
  { x: 2, y: 2 },
  { x: 4, y: 1 },
  { x: 4, y: 2 },
];

const shadesEnemySpawns: Position[] = [
  { x: 14, y: 4 },
  { x: 14, y: 7 },
  { x: 15, y: 2 },
  { x: 15, y: 9 },
  { x: 13, y: 5 },
  { x: 16, y: 5 },
];

export const ABYSS_SHADES_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch12-shades",
  title: "Sombras do limiar da fenda",
  objective:
    "Dissipe os Espectros da Fenda e os carniçais despertados nos alicerces antigos para alcançar o coração da ressonância.",
  recommendedLevel: 9,
  map: {
    width: 18,
    height: 12,
    walls: shadesWalls,
    transparentWalls: shadesTransparentWalls,
    terrainLayout: shadesTerrainLayout,
    ceilingFeet: 90,
    initialZones: [
      {
        id: "ch12-shades-fissure",
        kind: "difficult-terrain",
        cells: ["7,5", "8,5", "7,6", "8,6", "8,7"],
        label: "Fendas trincadas dos alicerces (terreno difícil)",
      },
    ],
    background: "/maps/masmorra.jpg",
    scenarioName: "Limiar dos Alicerces — Fenda Sob Valdória",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch12-shades-step-brazier",
        label: "Braseiro dos degraus de acesso",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 2, y: 6 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffba63,
      },
      {
        id: "ch12-shades-arch-glow",
        label: "Runa antiga sob o arco sul",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 8, y: 10 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0x8cc2ff,
      },
      {
        id: "ch12-shades-rift-east",
        label: "Clarão azul da fenda",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 14, y: 5 } },
        brightFeet: 30,
        dimFeet: 50,
        active: true,
        colorHex: 0x74b2ff,
      },
    ],
  },
  partySpawns: shadesArchSpawns,
  partySpawnsByEvent: {
    "abyss-shades-ridge": shadesRidgeSpawns,
    "abyss-shades-arch": shadesArchSpawns,
  },
  enemySpawns: shadesEnemySpawns,
  enemyInitialElevationFeet: [10, 0, 10, 0, 10, 0],
  rosterStrategy: "undead-abyss-shades",
  baseSeed: 12301,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Limiar dos alicerces aberto",
    clueItems: ["Acesso direto à câmara do Coração do Abismo sob o sino."],
  },
};

// ---------------------------------------------------------------------------
// Encontro 2 (Chefe Final da Campanha): Coração do Abismo — Guardião do Abismo (Enorme 3×3, 20×14)
// ---------------------------------------------------------------------------

const guardianOpaqueWalls: string[] = [
  // Contrafortes sob o Anel de Bronze Norte (brecha larga x=7..11 para o tabuleiro)
  "5,3", "6,3",
  "12,3", "13,3",
  // Duas colunas monumentais espaçadas (corredores largos >= 3×3 para porte Enorme 3×3!)
  "7,7", "11,10",
  // Contrafortes da galeria sul
  "5,10", "6,10",
  "15,10", "16,10",
];

/** Fragmentos baixos de bronze partido: cobertura sem bloquear visão/luz. */
const guardianTransparentWalls: string[] = ["4,6", "9,5", "10,9", "13,12"];
const guardianWalls: string[] = [...guardianOpaqueWalls, ...guardianTransparentWalls];

const guardianTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch12-guardian-v1",
  surfaces: [
    // Rampas do Anel de Bronze Norte (0 -> 5 pés)
    { cell: "4,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "4,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "13,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "13,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Anel de Bronze Norte (5 pés / 1,5 m; estreito com 2 filas para heróis, inacessível a porte 3×3)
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
    // Estrado das Doze Marcas (10 pés / 3 m, escalável CD 10)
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
    { id: "aby-ramp-nw-up", from: "4,1", to: "5,1", mode: "ramp", traverseFeet: 5 },
    { id: "aby-ramp-nw-dn", from: "5,1", to: "4,1", mode: "ramp", traverseFeet: 5 },
    { id: "aby-ramp-sw-up", from: "4,2", to: "5,2", mode: "ramp", traverseFeet: 5 },
    { id: "aby-ramp-sw-dn", from: "5,2", to: "4,2", mode: "ramp", traverseFeet: 5 },
    { id: "aby-ramp-ne-up", from: "13,1", to: "12,1", mode: "ramp", traverseFeet: 5 },
    { id: "aby-ramp-ne-dn", from: "12,1", to: "13,1", mode: "ramp", traverseFeet: 5 },
    { id: "aby-ramp-se-up", from: "13,2", to: "12,2", mode: "ramp", traverseFeet: 5 },
    { id: "aby-ramp-se-dn", from: "12,2", to: "13,2", mode: "ramp", traverseFeet: 5 },
    { id: "aby-climb-s1-up", from: "7,3", to: "7,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "aby-climb-s1-dn", from: "7,2", to: "7,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "aby-climb-s2-up", from: "11,3", to: "11,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "aby-climb-s2-dn", from: "11,2", to: "11,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "aby-dais-w-up", from: "7,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "aby-dais-w-dn", from: "8,1", to: "7,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "aby-dais-sw-up", from: "8,2", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "aby-dais-sw-dn", from: "8,1", to: "8,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "aby-dais-e-up", from: "10,1", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "aby-dais-e-dn", from: "9,1", to: "10,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "aby-dais-se-up", from: "9,2", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "aby-dais-se-dn", from: "9,1", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const guardianCavernSpawns: Position[] = [
  { x: 2, y: 5 },
  { x: 2, y: 7 },
  { x: 3, y: 5 },
  { x: 3, y: 8 },
  { x: 1, y: 6 },
  { x: 1, y: 7 },
];

const guardianRingSpawns: Position[] = [
  { x: 2, y: 1 },
  { x: 2, y: 2 },
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 1, y: 2 },
  { x: 3, y: 3 },
];

/** Slot 0: Guardião do Abismo (Enorme 3×3 em x=15..17, y=5..7). Slots 1..5: Espectros (1×1) apenas em grupos maiores. */
const guardianEnemySpawns: Position[] = [
  { x: 15, y: 5 },
  { x: 15, y: 1 },
  { x: 17, y: 9 },
  { x: 14, y: 4 },
  { x: 17, y: 2 },
  { x: 14, y: 11 },
];

export const ABYSS_GUARDIAN_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch12-guardian",
  title: "O Guardião do Abismo",
  objective:
    "Derrote o Guardião do Abismo (porte Enorme 3×3, alcance 3 m) na câmara dos alicerces para alinhar as doze marcas e fechar a fenda.",
  recommendedLevel: 9,
  map: {
    width: 20,
    height: 14,
    walls: guardianWalls,
    transparentWalls: guardianTransparentWalls,
    terrainLayout: guardianTerrainLayout,
    ceilingFeet: 90,
    initialZones: [
      {
        id: "ch12-guardian-fissure-west",
        kind: "difficult-terrain",
        cells: ["5,7", "5,8", "6,7", "6,8"],
        label: "Fissuras de bronze partido oeste (terreno difícil)",
      },
      {
        id: "ch12-guardian-fissure-east",
        kind: "difficult-terrain",
        cells: ["12,6", "12,7", "13,6", "13,7"],
        label: "Fissuras de bronze partido leste (terreno difícil)",
      },
    ],
    background: "/maps/masmorra.jpg",
    scenarioName: "Coração do Abismo — Fenda Sob Valdória",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch12-guardian-entry-brazier",
        label: "Braseiro da escada dos alicerces",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 2, y: 6 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffba63,
      },
      {
        id: "ch12-guardian-ring-brazier",
        label: "Braseiro do Anel das Doze Marcas",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 8, y: 2 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffb357,
      },
      {
        id: "ch12-guardian-abyss-core",
        label: "Fenda azul no coração do abismo",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 16, y: 6 } },
        brightFeet: 35,
        dimFeet: 55,
        active: true,
        colorHex: 0x6eaeff,
      },
    ],
  },
  partySpawns: guardianCavernSpawns,
  partySpawnsByEvent: {
    "abyss-shades-ridge": guardianRingSpawns,
    "abyss-shades-arch": guardianCavernSpawns,
  },
  enemySpawns: guardianEnemySpawns,
  enemyInitialElevationFeet: [0, 10, 10, 10, 10, 10],
  rosterStrategy: "boss-abyss-guardian",
  baseSeed: 12303,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Guardião do Abismo derrotado",
    clueItems: ["Caminho livre para alinhar as Doze Marcas e selar a fenda sob Valdória."],
  },
};

export const CHAPTER12_JOURNEY: CampaignJourneyDefinition = {
  firstStageId: "abyss-arrival",
  requiredEncounterIds: [ABYSS_SHADES_ENCOUNTER.id, ABYSS_GUARDIAN_ENCOUNTER.id],
  stages: [
    {
      id: "abyss-arrival",
      kind: "scene",
      title: "A descida aos alicerces de Valdória",
      posterUrl: CHAPTER12_MEDIA_CONTRACT.poster,
      videoUrl: CHAPTER12_MEDIA_CONTRACT.introVideo,
      prose: [
        "A contrachave voltou ao anel de bronze no piso do campanário, estabilizando os degraus antigos que descem abaixo das fundações da cidade. Doze marcas gravadas acompanham o contorno da pedra enquanto um clarão azul frio sobe das profundezas.",
        "Odran não criou o abismo — apenas o abriu. No limiar adiante, a ressonância da décima terceira nota inquietou os mortos e despertou sentinelas muito mais antigas que as muralhas de Valdória.",
      ],
      nextStageId: "abyss-approach",
    },
    {
      id: "abyss-approach",
      kind: "choice",
      title: "O limiar da fenda",
      posterUrl: CH12_FALLBACK_MEDIA.bronzeRim,
      prose: [
        "No salão de entrada dos alicerces, Espectros da Fenda flutuam acima das fissuras enquanto carniçais avançam entre os pilares de pedra.",
        "Vocês podem subir pelo Terraço dos Alicerces ao norte (1,5 m, com Monólito escalável de 3 m — também garantindo acesso ao Anel de Bronze elevado na câmara final) ou avançar sob o Arco Antigo ao sul (teto de 6 m que força criaturas voadoras a baixar).",
      ],
      options: [
        {
          id: "ridge-foundation",
          label: "Subir pelo Terraço dos Alicerces ao norte (Terreno alto)",
          description:
            "Entrar junto às rampas elevadas e garantir acesso ao Anel de Bronze norte na batalha final.",
          imageUrl: CH12_FALLBACK_MEDIA.bronzeRim,
          routeBadge: "Terraço norte · Anel de Bronze",
          nextStageId: "abyss-shades",
          event: "abyss-shades-ridge",
        },
        {
          id: "fissure-direct",
          label: "Avançar sob o Arco Antigo ao sul (Teto de 6 metros)",
          description:
            "Usar o teto baixo de pedra para limitar os voos dos espectros e lutar em formação firme.",
          imageUrl: CH12_FALLBACK_MEDIA.abyssSlate,
          routeBadge: "Arco sul · Teto 6 m",
          nextStageId: "abyss-shades",
          event: "abyss-shades-arch",
        },
      ],
    },
    {
      id: "abyss-shades",
      kind: "encounter",
      title: "Sombras do limiar da fenda",
      posterUrl: CH12_FALLBACK_MEDIA.abyssSlate,
      prose: [
        "Os Espectros da Fenda descem das abóbadas com toque incorpóreo acompanhados de carniçais! Usem o teto baixo do Arco Antigo ao sul ou o terreno alto do Terraço dos Alicerces para abrir caminho até o coração da fenda.",
      ],
      encounter: ABYSS_SHADES_ENCOUNTER,
      nextStageId: "abyss-guardian",
      lootStage: 8,
      victoryEvent: "abyss-shades-cleared",
      victoryText:
        "As sombras se dissipam em poeira fria e o arco central se abre para uma caverna monumental onde o bronze antigo vibra sob luz azul.",
      defeatText:
        "A ressonância das sombras fechou o limiar dos alicerces. Retomem a descida a partir do checkpoint.",
    },
    {
      id: "abyss-guardian",
      kind: "encounter",
      title: "O Guardião do Abismo",
      posterUrl: CH12_FALLBACK_MEDIA.dungeon,
      prose: [
        "No centro das ruínas anteriores à cidade, a ressonância da décima terceira nota tomou corpo em bronze partido: o Guardião do Abismo ergue-se em porte Enorme (3×3), com alcance de 3 metros e golpes de ressonância glacial.",
        "O impacto visual de seu golpe concentra-se num único alvo corpo a corpo (sem dano em área nem repulsão). Ele não consegue subir ao estreito Anel de Bronze ao norte (1,5 m / 3 m) e precisa contornar os grandes pilares centrais — usem mobilidade, alcance e o terreno a seu favor!",
      ],
      encounter: ABYSS_GUARDIAN_ENCOUNTER,
      nextStageId: "abyss-seal",
      lootStage: 8,
      victoryEvent: "abyss-guardian-defeated",
      victoryText:
        "Com um último estalo metálico, o Guardião do Abismo desmorona em placas silenciosas de bronze. O encaixe das doze marcas brilha desimpedido no coração dos alicerces.",
      defeatText:
        "O Guardião do Abismo repeliu o avanço na câmara final. Reorganizem o grupo e retomem o confronto decisivo.",
    },
    {
      id: "abyss-seal",
      kind: "scene",
      title: "Doze badaladas. Não uma a mais.",
      posterUrl: CH12_FALLBACK_MEDIA.dawnSquare,
      prose: [
        "Com a câmara silenciosa, vocês alinham o anel das doze marcas junto à contrachave de pedra. Nenhum feitiço especial, fogo ou artifício é exigido — apenas o encaixe preciso que os antigos construtores deixaram gravado no bronze.",
        "Lá no alto do campanário, Luan sente o anel travar e cumpre sua promessa: “Quando a pedra estiver alinhada, darei doze toques. Não um a mais.” A primeira badalada limpa ressoa pelos alicerces, seguida de mais onze — e, no décimo segundo toque, a fenda azul se fecha por inteiro.",
      ],
      nextStageId: "abyss-choice",
      event: "abyss-sealed",
    },
    {
      id: "abyss-choice",
      kind: "choice",
      title: "Como Valdória se lembrará desta noite",
      posterUrl: CH12_FALLBACK_MEDIA.dawnSquare,
      prose: [
        "Quando vocês sobem dos alicerces, o primeiro clarão do amanhecer toca as muralhas e o rio. A cidade volta a respirar em paz depois da longa noite do décimo terceiro toque.",
        "Luan segura o manual completo dos doze toques e pergunta como o grupo deseja registrar o ocorrido para as próximas gerações de Valdória.",
      ],
      options: [
        {
          id: "record-truth",
          label: "Publicar memorial aberto com a verdade e os nomes",
          description:
            "“Que se saiba o que custou a décima terceira nota. Talvez ninguém ouse repeti-la.” (Sem alterar saque ou XP.)",
          imageUrl: CH12_FALLBACK_MEDIA.dawnSquare,
          routeBadge: "Memorial aberto · Verdade pública",
          nextStageId: "abyss-ending-truth",
          event: "abyss-truth-recorded",
        },
        {
          id: "preserve-vigil",
          label: "Entregar os registros aos guardiões e às famílias em vigília discreta",
          description:
            "“Guardaremos o manual, mas não esconderemos o erro. As famílias saberão.” (Sem ocultar o ocorrido nem alterar saque.)",
          imageUrl: CH12_FALLBACK_MEDIA.bronzeRim,
          routeBadge: "Vigília sóbria · Manual guardado",
          nextStageId: "abyss-ending-vigil",
          event: "abyss-vigil-recorded",
        },
      ],
    },
    {
      id: "abyss-ending-truth",
      kind: "ending",
      title: "O memorial das doze badaladas",
      posterUrl: CH12_FALLBACK_MEDIA.dawnSquare,
      prose: [
        "A luz da manhã alcança o bronze estabilizado no alto do campanário. Na praça reconstruída, um marco de pedra traz gravados os nomes dos que se perderam e o relato inteiro da décima terceira nota, para que nenhuma promessa fácil volte a romper a concordância.",
        "“Valdória não esqueceu o décimo terceiro toque. Aprendeu que a proteção não mora apenas no bronze, mas também nas escolhas daqueles que o guardam.”",
      ],
    },
    {
      id: "abyss-ending-vigil",
      kind: "ending",
      title: "A vigília preservada",
      posterUrl: CH12_FALLBACK_MEDIA.dawnSquare,
      prose: [
        "A luz da manhã alcança o bronze estabilizado no alto do campanário. Luan confia o manual íntegro aos novos guardiões e entrega o relato sem omissões às famílias do vale — uma lembrança serena de que a vigília exige memória e humildade.",
        "“Valdória não esqueceu o décimo terceiro toque. Aprendeu que a proteção não mora apenas no bronze, mas também nas escolhas daqueles que o guardam.”",
      ],
    },
  ],
};

export interface CampaignEpilogueVignette {
  id: string;
  title: string;
  text: string;
}

const EPILOGUE_VIGNETTE_RULES: ReadonlyArray<{
  eventId: string;
  title: string;
  text: string;
}> = [
  {
    eventId: "tome-rescued",
    title: "Moinho Abandonado",
    text: "Mara reencontrou Tomé em segurança no vale; a estrada da colina voltou a ser passagem de gente viva.",
  },
  {
    eventId: "copper-truce",
    title: "Minas de Cobre",
    text: "A trégua firmada nas galerias permitiu que mineiros livres retornassem ao vale sem novo derramamento de sangue.",
  },
  {
    eventId: "crypt-names-kept",
    title: "Cripta sem Descanso",
    text: "Com o livro dos nomes preservado, Irmã Celina leu cada nome diante das famílias de Valdória.",
  },
  {
    eventId: "bridge-refugees-helped",
    title: "Ponte dos Exilados",
    text: "Brena retornou à travessia do Rio Cinzento trazendo a salvo os viajantes que escaparam da noite do cerco.",
  },
  {
    eventId: "forest-healer-rescued",
    title: "Floresta Esquecida",
    text: "O curandeiro Nilo voltou aos cuidados dos feridos do vale após ser resgatado na Mata Antiga.",
  },
  {
    eventId: "gorge-runes-copied",
    title: "Desfiladeiro",
    text: "As cópias das doze runas feitas junto a Eron orientaram os pedreiros no reforço das antigas sentinelas da garganta.",
  },
  {
    eventId: "tower-manifest-kept",
    title: "Torre de Racha-Pedra",
    text: "O manifesto recolhido com Silva identificou quem contratou a escolta e distinguiu os trabalhadores coagidos durante a investigação da cidade.",
  },
  {
    eventId: "aqueduct-path-marked",
    title: "Passagem Inundada",
    text: "As marcas de carvão deixadas com Tavio guiaram moradores pelas passarelas secas dos aquedutos durante o amanhecer.",
  },
  {
    eventId: "city-refuge-warned",
    title: "Cidade Sitiada",
    text: "O aviso coordenado com Capitã Maíra levou os refugiados do pátio lateral aos abrigos antes que a névoa fechasse a praça.",
  },
  {
    eventId: "bell-odran-heard",
    title: "Campanário de Bronze",
    text: "O erro de Mestre Odran ficou registrado junto de seu próprio depoimento; ele responde diante da cidade pelo que fez.",
  },
  {
    eventId: "bell-odran-secured",
    title: "Campanário de Bronze",
    text: "Mantido sob vigilância imediata, Mestre Odran responde diante da cidade com base no manual e nos relatos preservados por Luan.",
  },
  {
    eventId: "abyss-truth-recorded",
    title: "Memorial de Valdória",
    text: "O memorial aberto na praça preserva os nomes e o aviso da décima terceira nota à vista de todos.",
  },
  {
    eventId: "abyss-vigil-recorded",
    title: "Vigília de Valdória",
    text: "O manual completo e o relato sem omissões permanecem confiados aos guardiões e às famílias sob doze badaladas firmes.",
  },
];

/**
 * Monta apenas as vinhetas de epílogo cujos eventos foram comprovadamente registrados no save.
 * Nunca afirma resgates, marcas ou avisos que não ocorreram na jornada do jogador.
 */
export function buildCampaignEpilogueVignettes(save: CampaignSaveV1): CampaignEpilogueVignette[] {
  const recorded = new Set<string>();
  for (const progress of Object.values(save.journeys ?? {})) {
    for (const eventId of progress.events) {
      recorded.add(eventId);
    }
  }
  return EPILOGUE_VIGNETTE_RULES.filter((rule) => recorded.has(rule.eventId)).map((rule) => ({
    id: rule.eventId,
    title: rule.title,
    text: rule.text,
  }));
}
