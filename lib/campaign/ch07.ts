import type { CampaignEncounterSpec, CampaignJourneyDefinition } from "./types";
import type { Position, TerrainLayout } from "@/lib/rules/types";

/**
 * Contrato de mídia do Capítulo 7 (Desfiladeiro).
 * As cenas usam fallback real existente em disco (texturas/mapas autorais) + prosa completa
 * enquanto os vídeos Flow e ilustrações dedicadas são produzidos em paralelo.
 */
export const CHAPTER07_MEDIA_CONTRACT = {
  introVideo: "/campaign/valedoria/ch07-intro.mp4",
  poster: "/campaign/valedoria/scenes/ch07-poster.webp",
  eronChoiceVideo: "/campaign/valedoria/ch07-eron.mp4",
  eronPoster: "/campaign/valedoria/scenes/ch07-eron-poster.webp",
  runesPoster: "/campaign/valedoria/scenes/ch07-runes-poster.webp",
  sentinelPoster: "/campaign/valedoria/scenes/ch07-sentinel-poster.webp",
  branchArch: "/campaign/valedoria/scenes/ch07-branch-arch.webp",
  branchShelf: "/campaign/valedoria/scenes/ch07-branch-shelf.webp",
  branchCopyRunes: "/campaign/valedoria/scenes/ch07-branch-copy-runes.webp",
  branchAdvance: "/campaign/valedoria/scenes/ch07-branch-advance.webp",
} as const;

const CH07_FALLBACK_MEDIA = {
  pass: "/campaign/valedoria/ground/gorge-slate-pass.webp",
  ruins: "/maps/ruinas.jpg",
  slate: "/campaign/valedoria/ground/crypt-slate.webp",
} as const;

// ---------------------------------------------------------------------------
// Encontro 1: Passagem dos Ecos — Morcegos Atrozes (18×12, teto 24 m / arco 6 m)
// ---------------------------------------------------------------------------

const batsOpaqueWalls: string[] = [
  // Contrafortes de ardósia sob o patamar norte (deixam brecha central x=7..10 em y=3)
  "5,3", "6,3",
  "11,3", "12,3",
  // Pilares do Arco de Pedra ao sul (enquadram a passagem baixa de teto 20 pés / 6 m)
  "6,8", "7,8",
  "10,8", "11,8",
];

/** Blocos baixos de ardósia tombada: bloqueiam movimento e oferecem cobertura sem bloquear visão/luz. */
const batsTransparentWalls: string[] = ["4,6", "9,5", "10,6", "13,8"];
const batsWalls: string[] = [...batsOpaqueWalls, ...batsTransparentWalls];

const batsTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch07-bats-v1",
  defaultCeilingFeet: 80,
  // Arco natural de pedra no flanco sul (teto 20 pés / 6 m): obriga voadores Grandes (10 pés de altura) a descerem a <= 10 pés!
  ceilings: [
    { cell: "6,9", ceilingFeet: 20 },
    { cell: "7,9", ceilingFeet: 20 },
    { cell: "8,9", ceilingFeet: 20 },
    { cell: "9,9", ceilingFeet: 20 },
    { cell: "10,9", ceilingFeet: 20 },
    { cell: "11,9", ceilingFeet: 20 },
    { cell: "6,10", ceilingFeet: 20 },
    { cell: "7,10", ceilingFeet: 20 },
    { cell: "8,10", ceilingFeet: 20 },
    { cell: "9,10", ceilingFeet: 20 },
    { cell: "10,10", ceilingFeet: 20 },
    { cell: "11,10", ceilingFeet: 20 },
  ],
  surfaces: [
    // Rampas caminháveis de pedra em ambas as extremidades do patamar norte (0 -> 5 pés)
    { cell: "5,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "5,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Patamar elevado de ardósia (5 pés / 1,5 m)
    { cell: "6,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "6,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    // Esporão de vigia escalável (10 pés / 3 m — dá alcance corpo a corpo contra alvos a 15 pés!)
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
    { id: "bats-ramp-nw-up", from: "5,1", to: "6,1", mode: "ramp", traverseFeet: 5 },
    { id: "bats-ramp-nw-dn", from: "6,1", to: "5,1", mode: "ramp", traverseFeet: 5 },
    { id: "bats-ramp-sw-up", from: "5,2", to: "6,2", mode: "ramp", traverseFeet: 5 },
    { id: "bats-ramp-sw-dn", from: "6,2", to: "5,2", mode: "ramp", traverseFeet: 5 },
    { id: "bats-ramp-ne-up", from: "11,1", to: "10,1", mode: "ramp", traverseFeet: 5 },
    { id: "bats-ramp-ne-dn", from: "10,1", to: "11,1", mode: "ramp", traverseFeet: 5 },
    { id: "bats-ramp-se-up", from: "11,2", to: "10,2", mode: "ramp", traverseFeet: 5 },
    { id: "bats-ramp-se-dn", from: "10,2", to: "11,2", mode: "ramp", traverseFeet: 5 },
    // Escalada rápida pelo paredão sul do patamar (0 -> 5 pés, CD 10)
    { id: "bats-climb-s1-up", from: "7,3", to: "7,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "bats-climb-s1-dn", from: "7,2", to: "7,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "bats-climb-s2-up", from: "9,3", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "bats-climb-s2-dn", from: "9,2", to: "9,3", mode: "climb", traverseFeet: 5, dc: 10 },
    // Escalada ao esporão de vigia (5 -> 10 pés, CD 10)
    { id: "bats-crag-w-up", from: "7,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "bats-crag-w-dn", from: "8,1", to: "7,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "bats-crag-e-up", from: "9,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "bats-crag-e-dn", from: "8,1", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "bats-crag-s-up", from: "8,2", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "bats-crag-s-dn", from: "8,1", to: "8,2", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const batsArchSpawns: Position[] = [
  { x: 2, y: 9 },
  { x: 2, y: 10 },
  { x: 3, y: 9 },
  { x: 3, y: 10 },
  { x: 1, y: 9 },
  { x: 1, y: 10 },
];

const batsShelfSpawns: Position[] = [
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 2, y: 1 },
  { x: 2, y: 2 },
  { x: 4, y: 1 },
  { x: 4, y: 2 },
];

/** Âncoras amplas e sem sobreposição para Morcegos Atrozes (Grande 2×2). */
const batsEnemySpawns: Position[] = [
  { x: 14, y: 4 },
  { x: 14, y: 8 },
  { x: 14, y: 1 },
  { x: 11, y: 4 },
  { x: 15, y: 6 },
  { x: 12, y: 9 },
];

export const GORGE_BATS_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch07-bats",
  title: "Passagem dos ecos",
  objective:
    "Rompa o bando de morcegos atrozes no Desfiladeiro, aproveitando o arco baixo de pedra (teto 6 m) ou o esporão elevado ao norte.",
  recommendedLevel: 5,
  map: {
    width: 18,
    height: 12,
    walls: batsWalls,
    transparentWalls: batsTransparentWalls,
    terrainLayout: batsTerrainLayout,
    ceilingFeet: 80,
    initialZones: [
      {
        id: "ch07-bats-scree",
        kind: "difficult-terrain",
        cells: ["7,5", "8,5", "7,6", "8,6", "8,7"],
        label: "Cascalho solto da garganta (terreno difícil)",
      },
    ],
    background: "/maps/ruinas.jpg",
    scenarioName: "Passagem dos Ecos — Garganta de Pedra",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch07-bats-west-rift",
        label: "Claridade nublada da entrada oeste",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 2, y: 5 } },
        brightFeet: 20,
        dimFeet: 35,
        active: true,
        colorHex: 0xc2d1e0,
      },
      {
        id: "ch07-bats-ridge-sky",
        label: "Abertura de nuvens sobre o esporão norte",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 8, y: 2 } },
        brightFeet: 20,
        dimFeet: 35,
        active: true,
        colorHex: 0xc2d1e0,
      },
      {
        id: "ch07-bats-east-gorge",
        label: "Fresta do desfiladeiro a leste",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 15, y: 5 } },
        brightFeet: 20,
        dimFeet: 35,
        active: true,
        colorHex: 0xc2d1e0,
      },
    ],
  },
  partySpawns: batsArchSpawns,
  partySpawnsByEvent: {
    "gorge-bats-arch-cover": batsArchSpawns,
    "gorge-bats-high-shelf": batsShelfSpawns,
  },
  enemySpawns: batsEnemySpawns,
  enemyInitialElevationFeet: [15, 15, 10, 15, 10, 10],
  rosterStrategy: "bats-gorge-swarm",
  baseSeed: 7301,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Passagem dos ecos",
    clueItems: ["A trilha da garganta se abre até o posto do pedreiro Eron e as antigas sentinelas."],
  },
};

// ---------------------------------------------------------------------------
// Encontro 2 (Assinatura Chefe): Altar das Doze Sentinelas — Sentinela da Garganta (20×14)
// ---------------------------------------------------------------------------

const gargoylesOpaqueWalls: string[] = [
  // Contrafortes sob o Terraço dos Pedreiros ao norte (brecha central x=7..10 em y=3)
  "5,3", "6,3",
  "11,3", "12,3",
  // Monólitos centrais de cobertura na calçada das sentinelas
  "7,6", "11,6",
  // Arcos da Galeria Coberta ao sul (teto baixo 20 pés / 6 m em y=10..11)
  "6,9", "7,9",
  "11,9", "12,9",
];

/** Pedestais quebrados e muretas baixas: cobertura sem bloquear visão/luz. */
const gargoylesTransparentWalls: string[] = ["5,5", "9,5", "9,8", "14,9", "9,12"];
const gargoylesWalls: string[] = [...gargoylesOpaqueWalls, ...gargoylesTransparentWalls];

const gargoylesTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch07-gargoyles-v1",
  defaultCeilingFeet: 90,
  // Galeria de Pedra Coberta no flanco sul (teto 20 pés / 6 m): obriga gárgulas e morcegos a lutarem baixo
  ceilings: [
    { cell: "6,10", ceilingFeet: 20 },
    { cell: "7,10", ceilingFeet: 20 },
    { cell: "8,10", ceilingFeet: 20 },
    { cell: "9,10", ceilingFeet: 20 },
    { cell: "10,10", ceilingFeet: 20 },
    { cell: "11,10", ceilingFeet: 20 },
    { cell: "12,10", ceilingFeet: 20 },
    { cell: "6,11", ceilingFeet: 20 },
    { cell: "7,11", ceilingFeet: 20 },
    { cell: "8,11", ceilingFeet: 20 },
    { cell: "9,11", ceilingFeet: 20 },
    { cell: "10,11", ceilingFeet: 20 },
    { cell: "11,11", ceilingFeet: 20 },
    { cell: "12,11", ceilingFeet: 20 },
  ],
  surfaces: [
    // Rampas dos pedreiros subindo para o Terraço Norte (0 -> 5 pés sem teste de Escalar)
    { cell: "4,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "4,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "13,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "13,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Terraço dos Pedreiros (5 pés / 1,5 m)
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
    // Pedestal Duplo das Sentinelas (10 pés / 3 m — alcance vertical direto sobre a arena!)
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
    { id: "garg-ramp-nw-up", from: "4,1", to: "5,1", mode: "ramp", traverseFeet: 5 },
    { id: "garg-ramp-nw-dn", from: "5,1", to: "4,1", mode: "ramp", traverseFeet: 5 },
    { id: "garg-ramp-sw-up", from: "4,2", to: "5,2", mode: "ramp", traverseFeet: 5 },
    { id: "garg-ramp-sw-dn", from: "5,2", to: "4,2", mode: "ramp", traverseFeet: 5 },
    { id: "garg-ramp-ne-up", from: "13,1", to: "12,1", mode: "ramp", traverseFeet: 5 },
    { id: "garg-ramp-ne-dn", from: "12,1", to: "13,1", mode: "ramp", traverseFeet: 5 },
    { id: "garg-ramp-se-up", from: "13,2", to: "12,2", mode: "ramp", traverseFeet: 5 },
    { id: "garg-ramp-se-dn", from: "12,2", to: "13,2", mode: "ramp", traverseFeet: 5 },
    // Escalada pela face sul do Terraço dos Pedreiros (0 -> 5 pés, CD 10)
    { id: "garg-climb-s1-up", from: "7,3", to: "7,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "garg-climb-s1-dn", from: "7,2", to: "7,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "garg-climb-s2-up", from: "10,3", to: "10,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "garg-climb-s2-dn", from: "10,2", to: "10,3", mode: "climb", traverseFeet: 5, dc: 10 },
    // Escalada ao Pedestal das Sentinelas (5 -> 10 pés, CD 10)
    { id: "garg-ped-w-up", from: "7,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "garg-ped-w-dn", from: "8,1", to: "7,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "garg-ped-sw-up", from: "8,2", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "garg-ped-sw-dn", from: "8,1", to: "8,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "garg-ped-e-up", from: "10,1", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "garg-ped-e-dn", from: "9,1", to: "10,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "garg-ped-se-up", from: "9,2", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "garg-ped-se-dn", from: "9,1", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const gargoylesDefaultSpawns: Position[] = [
  { x: 2, y: 7 },
  { x: 2, y: 8 },
  { x: 3, y: 7 },
  { x: 3, y: 9 },
  { x: 1, y: 8 },
  { x: 2, y: 10 },
];

const gargoylesMasonSpawns: Position[] = [
  { x: 2, y: 1 },
  { x: 2, y: 2 },
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 1, y: 2 },
  { x: 3, y: 3 },
];

/** Slot 0: Sentinela da Garganta (Médio 1×1). Demais slots suportam Gárgula (1×1) ou Morcego Atroz (2×2). */
const gargoylesEnemySpawns: Position[] = [
  { x: 15, y: 5 },
  { x: 15, y: 1 },
  { x: 16, y: 9 },
  { x: 13, y: 5 },
  { x: 17, y: 4 },
  { x: 13, y: 10 },
];

export const GORGE_GARGOYLES_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch07-gargoyles",
  title: "Sentinela da Garganta",
  objective:
    "Derrote a Sentinela da Garganta e sua guarda alada usando a galeria coberta ao sul (teto 6 m) ou o Terraço dos Pedreiros ao norte.",
  recommendedLevel: 5,
  map: {
    width: 20,
    height: 14,
    walls: gargoylesWalls,
    transparentWalls: gargoylesTransparentWalls,
    terrainLayout: gargoylesTerrainLayout,
    ceilingFeet: 90,
    initialZones: [
      {
        id: "ch07-gargoyles-scree-west",
        kind: "difficult-terrain",
        cells: ["6,7", "7,7", "8,7"],
        label: "Desmoronamento de lajes oeste (terreno difícil)",
      },
      {
        id: "ch07-gargoyles-scree-east",
        kind: "difficult-terrain",
        cells: ["11,7", "12,7", "12,6"],
        label: "Desmoronamento de lajes leste (terreno difícil)",
      },
    ],
    background: "/maps/ruinas.jpg",
    scenarioName: "Altar das Doze Sentinelas — Garganta de Pedra",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch07-gargoyles-west-brazier",
        label: "Claridade da garganta a oeste",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 2, y: 7 } },
        brightFeet: 20,
        dimFeet: 35,
        active: true,
        colorHex: 0xc2d1e0,
      },
      {
        id: "ch07-gargoyles-pedestal-sky",
        label: "Facho frio sobre o Pedestal das Sentinelas",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 8, y: 2 } },
        brightFeet: 20,
        dimFeet: 35,
        active: true,
        colorHex: 0xc6d5e6,
      },
      {
        id: "ch07-gargoyles-altar-beacon",
        label: "Braseiro antigo do altar leste",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 15, y: 6 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xe7b46a,
      },
    ],
  },
  partySpawns: gargoylesDefaultSpawns,
  partySpawnsByEvent: {
    "gorge-runes-copied": gargoylesMasonSpawns,
    "gorge-runes-skipped": gargoylesDefaultSpawns,
  },
  enemySpawns: gargoylesEnemySpawns,
  enemyInitialElevationFeet: [15, 15, 10, 15, 10, 10],
  rosterStrategy: "gargoyles-gorge-sentinels",
  baseSeed: 7303,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Sentinela da Garganta",
    clueItems: [
      "Inscrição das Doze Sentinelas: 'O bronze mantém a vigília; a pedra mantém a concordância.'",
    ],
  },
};

export const CHAPTER07_JOURNEY: CampaignJourneyDefinition = {
  firstStageId: "gorge-arrival",
  requiredEncounterIds: [GORGE_BATS_ENCOUNTER.id, GORGE_GARGOYLES_ENCOUNTER.id],
  stages: [
    {
      id: "gorge-arrival",
      kind: "scene",
      title: "Ecos na garganta de pedra",
      posterUrl: CHAPTER07_MEDIA_CONTRACT.poster,
      videoUrl: CHAPTER07_MEDIA_CONTRACT.introVideo,
      prose: [
        "A mata antiga cede lugar a escarpas cinzentas de ardósia. O vento canalizado pelo Desfiladeiro carrega ecos metálicos que lembram badaladas rachadas — a mesma ressonância que partiu o sino de Valdória.",
        "No alto das nuvens baixas, grandes silhuetas aladas circulam sobre a passagem das caravanas enquanto, além da garganta, a silhueta maciça da Torre de Racha-Pedra se recorta contra a serra.",
      ],
      nextStageId: "gorge-approach",
    },
    {
      id: "gorge-approach",
      kind: "choice",
      title: "Asas sobre a passagem estreita",
      posterUrl: CH07_FALLBACK_MEDIA.ruins,
      prose: [
        "Morcegos atrozes enlouquecidos pela ressonância rondam o ar a quatro metros do chão acima do cascalho solto no centro da trilha. A passagem firme oferece duas abordagens bem distintas para heróis em solo.",
        "Ao sul, um arco de pedra natural com teto baixo de 6 metros impede criaturas voadoras grandes de ganhar altitude — forçando-as a descer ao alcance das armas. Ao norte, rampas talhadas levam a um patamar de 1,5 m e a um esporão escalável de 3 metros com linha limpa contra o céu.",
      ],
      options: [
        {
          id: "approach-stone-arch",
          label: "Avançar sob o Arco de Pedra ao sul (Teto baixo 6 m)",
          description:
            "Usar o teto natural de 6 metros para limitar a altitude dos morcegos atrozes e forçar o confronto em alcance curto.",
          imageUrl: CH07_FALLBACK_MEDIA.slate,
          routeBadge: "Arco sul · Teto baixo 6 m",
          nextStageId: "gorge-bats",
          event: "gorge-bats-arch-cover",
        },
        {
          id: "approach-high-shelf",
          label: "Subir pelo patamar de ardósia ao norte (Esporão 3 m)",
          description:
            "Entrar junto às rampas do patamar elevado (1,5 m) com acesso escalável ao esporão de vigia (3 m) para dominar o combate vertical.",
          imageUrl: CH07_FALLBACK_MEDIA.pass,
          routeBadge: "Patamar norte · Terreno alto",
          nextStageId: "gorge-bats",
          event: "gorge-bats-high-shelf",
        },
      ],
    },
    {
      id: "gorge-bats",
      kind: "encounter",
      title: "Passagem dos ecos",
      posterUrl: CH07_FALLBACK_MEDIA.pass,
      prose: [
        "Os morcegos atrozes mergulham da neblina alta com guinchos agudos. Eles iniciam em voo a 3–4,5 metros de altitude e precisam baixar para morder — use o arco de teto baixo ao sul, ataques à distância ou o esporão escalável de 3 metros ao norte para virar a verticalidade a favor do grupo.",
        "Evite ficar preso no cascalho solto central, que dobra o custo de deslocamento.",
      ],
      encounter: GORGE_BATS_ENCOUNTER,
      nextStageId: "gorge-choice",
      lootStage: 5,
      victoryEvent: "gorge-bats-cleared",
      victoryText:
        "O último morcego atroz cai sobre a ardósia ou foge para as nuvens. No recuo protegido junto à escarpa, um pedreiro de barba grisalha ergue a lanterna de óleo e sinaliza para o grupo.",
      defeatText:
        "Os rasantes fecharam a trilha da garganta. Retomem a passagem a partir da plataforma inicial com a estratégia revisada.",
    },
    {
      id: "gorge-choice",
      kind: "choice",
      title: "Eron e as doze marcas das sentinelas",
      posterUrl: CH07_FALLBACK_MEDIA.ruins,
      prose: [
        "Eron, pedreiro adulto responsável pela manutenção das estradas da serra, apoia o cinzel contra um pilar entalhado. “As pedras daqui foram talhadas para guardar o caminho, não para caçar gente. Desde o toque rachado, as gárgulas deixaram os pedestais e confundem viajantes com invasores.”",
        "Ele aponta os entalhes simétricos na pedra e a trilha elevada dos canteiros. “Copiem os sinais comigo se tiverem tempo — mostro o acesso de serviço dos pedreiros para o terraço alto do altar. Se preferirem avançar direto pelo vão seco coberto ao sul, a torre fica logo além das sentinelas.”",
      ],
      options: [
        {
          id: "copy-runes",
          label: "Copiar as doze runas com Eron e subir pelo acesso dos pedreiros",
          description:
            "Registrar as inscrições antigas para o epílogo (sem XP adicional) e iniciar o confronto nas rampas do Terraço dos Pedreiros ao norte.",
          imageUrl: CH07_FALLBACK_MEDIA.pass,
          routeBadge: "Runas de Eron · Terraço norte",
          nextStageId: "gorge-runes",
          event: "gorge-runes-copied",
        },
        {
          id: "advance-gorge",
          label: "Seguir direto pelo vão seco da galeria coberta ao sul",
          description:
            "Avançar imediatamente pela galeria coberta de teto 6 m — negando altitude às gárgulas; a inscrição essencial continua garantida após a vitória.",
          imageUrl: CH07_FALLBACK_MEDIA.slate,
          routeBadge: "Vão seco · Galeria teto 6 m",
          nextStageId: "gorge-gargoyles",
          event: "gorge-runes-skipped",
        },
      ],
    },
    {
      id: "gorge-runes",
      kind: "scene",
      title: "Doze marcas. Sempre doze.",
      posterUrl: CH07_FALLBACK_MEDIA.slate,
      prose: [
        "Enquanto vocês transferem os entalhes para o diário de viagem, Eron passa os dedos sobre o décimo segundo traço. “Doze marcas. Sempre doze. Os antigos pedreiros não talharam a pedra de Valdória como arma — ela mantém o bronze estável em concordância. Sem ela, qualquer nota extra parte o metal.”",
        "Antes de permanecer abrigado no recuo, o pedreiro indica os degraus laterais que levam diretamente às rampas do Terraço Norte: “Do alto do pedestal das sentinelas, até espadas alcançam quem tentar pairar baixo. E, se precisarem de cobertura, a galeria sul tem teto baixo de seis metros.”",
      ],
      nextStageId: "gorge-gargoyles",
    },
    {
      id: "gorge-gargoyles",
      kind: "encounter",
      title: "Sentinela da Garganta",
      posterUrl: CH07_FALLBACK_MEDIA.ruins,
      prose: [
        "A Sentinela da Garganta despega do altar de pedra com um ranger de granito, acompanhada de sua guarda alada. Gárgulas voam com agilidade e atacam com garras, mordida e chifres quando pousam — mas não conseguem manter altitude sob os arcos da Galeria Coberta ao sul (teto 6 m).",
        "Aproveite os monólitos para quebrar investidas, use o Terraço dos Pedreiros (1,5 m) e o Pedestal das Sentinelas (3 m) ao norte ou atraia as sentinelas para dentro da galeria coberta.",
      ],
      encounter: GORGE_GARGOYLES_ENCOUNTER,
      nextStageId: "gorge-ending",
      lootStage: 5,
      victoryEvent: "gorge-key-purpose-found",
      victoryText:
        "A Sentinela da Garganta estilhaça contra a laje do altar, silenciando o zumbido de pedra na passagem. Sob a poeira cinzenta, a inscrição original da travessia volta a ficar completamente legível.",
      defeatText:
        "As sentinelas de pedra fecharam o altar. Retomem o combate a partir da entrada da passagem com a tática ajustada.",
    },
    {
      id: "gorge-ending",
      kind: "ending",
      title: "A concordância da pedra",
      posterUrl: CH07_FALLBACK_MEDIA.pass,
      prose: [
        "A inscrição preservada sob o altar confirma a natureza verdadeira da relíquia roubada na caravana: “O bronze mantém a vigília; a pedra mantém a concordância.” A contrachave não foi feita para destruir — ela é o contrapeso que estabiliza as doze badaladas do sino de Valdória.",
        "Além da saída leste da Garganta de Pedra, as nuvens se abrem o suficiente para revelar a subida íngreme até os portões da Torre de Racha-Pedra. A passagem está segura e o caminho para o Capítulo 8 está aberto.",
      ],
    },
  ],
};
