import type { CampaignEncounterSpec, CampaignJourneyDefinition } from "./types";
import type { Position, TerrainLayout } from "@/lib/rules/types";

/**
 * Contrato de mídia do Capítulo 10 (Cidade Sitiada — Praças de Valdória).
 * Usa fallback real existente em disco + prosa completa enquanto os vídeos Flow são produzidos em paralelo.
 */
export const CHAPTER10_MEDIA_CONTRACT = {
  introVideo: "/campaign/valedoria/ch10-intro.mp4",
  poster: "/campaign/valedoria/scenes/ch10-poster.webp",
  mairaChoiceVideo: "/campaign/valedoria/ch10-maira.mp4",
  mairaPoster: "/campaign/valedoria/scenes/ch10-maira-poster.webp",
  refugePoster: "/campaign/valedoria/scenes/ch10-refuge-poster.webp",
  spectrePoster: "/campaign/valedoria/scenes/ch10-spectre-poster.webp",
  luanEndingPoster: "/campaign/valedoria/scenes/ch10-luan-poster.webp",
  branchBalcony: "/campaign/valedoria/scenes/ch10-branch-balcony.webp",
  branchStreet: "/campaign/valedoria/scenes/ch10-branch-street.webp",
  branchWarn: "/campaign/valedoria/scenes/ch10-branch-warn.webp",
  branchTower: "/campaign/valedoria/scenes/ch10-branch-tower.webp",
} as const;

const CH10_FALLBACK_MEDIA = {
  square: "/campaign/valedoria/ground/valdoria-siege-square.webp",
  ruins: "/maps/ruinas.jpg",
  crypt: "/campaign/valedoria/ground/crypt-slate.webp",
} as const;

// ---------------------------------------------------------------------------
// Encontro 1: Barricada do Bairro Baixo — Carniçais e Zumbis (18×12)
// ---------------------------------------------------------------------------

const gateOpaqueWalls: string[] = [
  // Fachadas de pedra sob a passarela de vigia dos guardas ao norte
  "5,3", "6,3",
  "11,3", "12,3",
  // Esquinas de casas fechadas ao sul formando o pátio lateral
  "6,8", "7,8",
  "11,8", "12,8",
];

/** Barricadas baixas de barris e carroças tombadas: cobertura sem bloquear visão/luz. */
const gateTransparentWalls: string[] = ["4,5", "9,5", "9,7", "14,6"];
const gateWalls: string[] = [...gateOpaqueWalls, ...gateTransparentWalls];

const gateTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch10-gate-v1",
  surfaces: [
    // Rampas da barricada dos guardas subindo à Passarela Norte (0 -> 5 pés)
    { cell: "5,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "5,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Passarela dos Guardas (5 pés / 1,5 m)
    { cell: "6,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,1", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "6,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "7,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    // Guarita de Sino do Bairro Baixo (10 pés / 3 m, escalável CD 10)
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
    { id: "gate-ramp-nw-up", from: "5,1", to: "6,1", mode: "ramp", traverseFeet: 5 },
    { id: "gate-ramp-nw-dn", from: "6,1", to: "5,1", mode: "ramp", traverseFeet: 5 },
    { id: "gate-ramp-sw-up", from: "5,2", to: "6,2", mode: "ramp", traverseFeet: 5 },
    { id: "gate-ramp-sw-dn", from: "6,2", to: "5,2", mode: "ramp", traverseFeet: 5 },
    { id: "gate-ramp-ne-up", from: "11,1", to: "10,1", mode: "ramp", traverseFeet: 5 },
    { id: "gate-ramp-ne-dn", from: "10,1", to: "11,1", mode: "ramp", traverseFeet: 5 },
    { id: "gate-ramp-se-up", from: "11,2", to: "10,2", mode: "ramp", traverseFeet: 5 },
    { id: "gate-ramp-se-dn", from: "10,2", to: "11,2", mode: "ramp", traverseFeet: 5 },
    // Escalada pela rua até a passarela dos guardas (0 -> 5 pés, CD 10)
    { id: "gate-climb-s1-up", from: "7,3", to: "7,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "gate-climb-s1-dn", from: "7,2", to: "7,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "gate-climb-s2-up", from: "9,3", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "gate-climb-s2-dn", from: "9,2", to: "9,3", mode: "climb", traverseFeet: 5, dc: 10 },
    // Escalada à guarita de vigia (5 -> 10 pés, CD 10)
    { id: "gate-watch-w-up", from: "7,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "gate-watch-w-dn", from: "8,1", to: "7,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "gate-watch-e-up", from: "9,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "gate-watch-e-dn", from: "8,1", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "gate-watch-s-up", from: "8,2", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "gate-watch-s-dn", from: "8,1", to: "8,2", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const gateStreetSpawns: Position[] = [
  { x: 2, y: 5 },
  { x: 2, y: 6 },
  { x: 3, y: 5 },
  { x: 3, y: 7 },
  { x: 1, y: 5 },
  { x: 1, y: 7 },
];

const gateBalconySpawns: Position[] = [
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 2, y: 1 },
  { x: 2, y: 2 },
  { x: 4, y: 1 },
  { x: 4, y: 2 },
];

const gateEnemySpawns: Position[] = [
  { x: 13, y: 5 },
  { x: 14, y: 7 },
  { x: 12, y: 9 },
  { x: 14, y: 2 },
  { x: 15, y: 5 },
  { x: 15, y: 9 },
];

export const CITY_GATE_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch10-gate",
  title: "Barricada do bairro baixo",
  objective:
    "Rompa o avanço dos mortos-vivos nas ruas fechadas de Valdória para abrir passagem até a linha de Capitã Maíra.",
  recommendedLevel: 7,
  map: {
    width: 18,
    height: 12,
    walls: gateWalls,
    transparentWalls: gateTransparentWalls,
    terrainLayout: gateTerrainLayout,
    initialZones: [
      {
        id: "ch10-gate-debris",
        kind: "difficult-terrain",
        cells: ["7,5", "8,5", "7,6", "8,6", "8,7"],
        label: "Barricada despedaçada na avenida (terreno difícil)",
      },
    ],
    background: "/maps/ruinas.jpg",
    scenarioName: "Barricada do Bairro Baixo — Valdória Sitiada",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch10-gate-aqueduct-lantern",
        label: "Lanterna da escada dos aquedutos",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 2, y: 6 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffbc68,
      },
      {
        id: "ch10-gate-watch-brazier",
        label: "Braseiro da passarela dos guardas",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 8, y: 2 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffb357,
      },
      {
        id: "ch10-gate-square-beacon",
        label: "Lampião da esquina leste",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 14, y: 5 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xc2d5f0,
      },
    ],
  },
  partySpawns: gateStreetSpawns,
  partySpawnsByEvent: {
    "city-gate-balcony": gateBalconySpawns,
    "city-gate-street": gateStreetSpawns,
  },
  enemySpawns: gateEnemySpawns,
  rosterStrategy: "undead-city-gate",
  baseSeed: 10301,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Rua do bairro baixo liberada",
    clueItems: ["Acesso aberto até o posto da Capitã Maíra na avenida do campanário."],
  },
};

// ---------------------------------------------------------------------------
// Encontro 2 (Assinatura Aéreo/Incorpóreo): Praça do Campanário — Espectro do Campanário (20×14)
// ---------------------------------------------------------------------------

const spectresOpaqueWalls: string[] = [
  // Contrafortes dos Degraus do Campanário ao norte
  "5,3", "6,3",
  "11,3", "12,3",
  // Monumentos centrais da praça (quebram linha de visão; Espectro não atravessa paredes!)
  "7,6", "11,6",
  // Arcos da Galeria do Mercado ao sul (teto baixo 20 pés / 6 m)
  "6,9", "7,9",
  "11,9", "12,9",
];

/** Bancos de pedra tombados e barricadas baixas: cobertura sem bloquear visão/luz. */
const spectresTransparentWalls: string[] = ["5,5", "9,5", "9,8", "14,9", "9,12"];
const spectresWalls: string[] = [...spectresOpaqueWalls, ...spectresTransparentWalls];

const spectresTerrainLayout: TerrainLayout = {
  version: 1,
  revision: "valdoria-ch10-spectres-v1",
  defaultCeilingFeet: 90,
  // Arcada Coberta do Mercado ao sul (teto 20 pés / 6 m): mantém o Espectro baixo se entrar na galeria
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
    // Rampas dos Degraus do Campanário (0 -> 5 pés)
    { cell: "4,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "4,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "13,1", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "13,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Patamar dos Degraus do Campanário (5 pés / 1,5 m)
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
    // Plinto Duplo do Campanário (10 pés / 3 m — alcance vertical direto contra o Espectro pairando!)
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
    { id: "spec-ramp-nw-up", from: "4,1", to: "5,1", mode: "ramp", traverseFeet: 5 },
    { id: "spec-ramp-nw-dn", from: "5,1", to: "4,1", mode: "ramp", traverseFeet: 5 },
    { id: "spec-ramp-sw-up", from: "4,2", to: "5,2", mode: "ramp", traverseFeet: 5 },
    { id: "spec-ramp-sw-dn", from: "5,2", to: "4,2", mode: "ramp", traverseFeet: 5 },
    { id: "spec-ramp-ne-up", from: "13,1", to: "12,1", mode: "ramp", traverseFeet: 5 },
    { id: "spec-ramp-ne-dn", from: "12,1", to: "13,1", mode: "ramp", traverseFeet: 5 },
    { id: "spec-ramp-se-up", from: "13,2", to: "12,2", mode: "ramp", traverseFeet: 5 },
    { id: "spec-ramp-se-dn", from: "12,2", to: "13,2", mode: "ramp", traverseFeet: 5 },
    // Escalada aos Degraus do Campanário (0 -> 5 pés, CD 10)
    { id: "spec-climb-s1-up", from: "7,3", to: "7,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "spec-climb-s1-dn", from: "7,2", to: "7,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "spec-climb-s2-up", from: "10,3", to: "10,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "spec-climb-s2-dn", from: "10,2", to: "10,3", mode: "climb", traverseFeet: 5, dc: 10 },
    // Escalada ao Plinto Duplo do Campanário (5 -> 10 pés, CD 10)
    { id: "spec-plinth-w-up", from: "7,1", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "spec-plinth-w-dn", from: "8,1", to: "7,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "spec-plinth-sw-up", from: "8,2", to: "8,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "spec-plinth-sw-dn", from: "8,1", to: "8,2", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "spec-plinth-e-up", from: "10,1", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "spec-plinth-e-dn", from: "9,1", to: "10,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "spec-plinth-se-up", from: "9,2", to: "9,1", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "spec-plinth-se-dn", from: "9,1", to: "9,2", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

const spectresAvenueSpawns: Position[] = [
  { x: 2, y: 7 },
  { x: 2, y: 8 },
  { x: 3, y: 7 },
  { x: 3, y: 9 },
  { x: 1, y: 8 },
  { x: 2, y: 10 },
];

const spectresStepsSpawns: Position[] = [
  { x: 2, y: 1 },
  { x: 2, y: 2 },
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 1, y: 2 },
  { x: 3, y: 3 },
];

/** Slot 0: Espectro do Campanário (inicia pairando a 10 pés!). Demais slots: Carniçais e Zumbis no solo. */
const spectresEnemySpawns: Position[] = [
  { x: 15, y: 5 },
  { x: 13, y: 6 },
  { x: 15, y: 9 },
  { x: 14, y: 2 },
  { x: 17, y: 5 },
  { x: 14, y: 11 },
];

export const CITY_SPECTRES_ENCOUNTER: CampaignEncounterSpec = {
  id: "valdoria-ch10-spectres",
  title: "Praça do Campanário",
  objective:
    "Derrote o Espectro do Campanário e os mortos-vivos diante do portão interior para alcançar o aprendiz Luan e o acesso ao sino.",
  recommendedLevel: 7,
  map: {
    width: 20,
    height: 14,
    walls: spectresWalls,
    transparentWalls: spectresTransparentWalls,
    terrainLayout: spectresTerrainLayout,
    ceilingFeet: 90,
    initialZones: [
      {
        id: "ch10-spectres-rubble-west",
        kind: "difficult-terrain",
        cells: ["6,7", "7,7", "8,7"],
        label: "Estilhaços e pedras caídas oeste (terreno difícil)",
      },
      {
        id: "ch10-spectres-rubble-east",
        kind: "difficult-terrain",
        cells: ["11,7", "12,7", "12,6"],
        label: "Estilhaços e pedras caídas leste (terreno difícil)",
      },
    ],
    background: "/maps/ruinas.jpg",
    scenarioName: "Praça do Campanário — Valdória Sitiada",
  },
  vision: {
    enabled: true,
    mode: "party",
    ambientLight: "dim",
    lightSources: [
      {
        id: "ch10-spectres-west-lantern",
        label: "Lampião da entrada da praça",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 2, y: 7 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffbc68,
      },
      {
        id: "ch10-spectres-steps-brazier",
        label: "Braseiro dos degraus do campanário",
        kind: "brazier",
        anchor: { kind: "cell", position: { x: 8, y: 2 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0xffc475,
      },
      {
        id: "ch10-spectres-belfry-glow",
        label: "Clarão frio sob o sino rachado",
        kind: "custom",
        anchor: { kind: "cell", position: { x: 15, y: 6 } },
        brightFeet: 25,
        dimFeet: 45,
        active: true,
        colorHex: 0x8cc2ff,
      },
    ],
  },
  partySpawns: spectresAvenueSpawns,
  partySpawnsByEvent: {
    "city-refuge-warned": spectresStepsSpawns,
    "city-tower-prioritized": spectresAvenueSpawns,
  },
  enemySpawns: spectresEnemySpawns,
  enemyInitialElevationFeet: [10],
  rosterStrategy: "undead-city-spectres",
  baseSeed: 10303,
  pilotRewards: {
    storyXpEach: 0,
    milestoneTitle: "Portão do Campanário aberto",
    clueItems: [
      "Depoimento de Luan: Mestre Odran estudava uma décima terceira nota e subiu ao campanário antes do toque proibido.",
    ],
  },
};

export const CHAPTER10_JOURNEY: CampaignJourneyDefinition = {
  firstStageId: "city-arrival",
  requiredEncounterIds: [CITY_GATE_ENCOUNTER.id, CITY_SPECTRES_ENCOUNTER.id],
  stages: [
    {
      id: "city-arrival",
      kind: "scene",
      title: "Retorno à cidade sitiada",
      posterUrl: CHAPTER10_MEDIA_CONTRACT.poster,
      videoUrl: CHAPTER10_MEDIA_CONTRACT.introVideo,
      prose: [
        "Os degraus dos aquedutos emergem no crepúsculo cinzento da praça baixa de Valdória. A contrachave permanece protegida junto ao grupo, mas a cidade que vocês juraram defender está sob cerco: janelas trancadas, barricadas improvisadas e guardas exaustos segurando as esquinas.",
        "Acima dos telhados, a silhueta do campanário rachado pulsa com um clarão azul-frio. Nas ruas adiante, zumbis e carniçais avançam lentamente em direção às barricadas — é preciso abrir caminho até o sino.",
      ],
      nextStageId: "city-approach",
    },
    {
      id: "city-approach",
      kind: "choice",
      title: "Barricada do bairro baixo",
      posterUrl: CH10_FALLBACK_MEDIA.ruins,
      prose: [
        "Os mortos pressionam a barricada improvisada do bairro baixo. Zumbis lentos e resistentes mantêm o centro enquanto carniçais ágeis tentam flanquear pelas esquinas.",
        "Vocês podem subir pela passarela elevada dos guardas ao norte (1,5 m, com guarita escalável de 3 m) para focar os carniçais de cima — ou reforçar diretamente a avenida calçada atrás dos barris da barricada.",
      ],
      options: [
        {
          id: "barricade-high",
          label: "Subir pela passarela dos guardas ao norte (Terreno alto)",
          description:
            "Entrar junto às rampas da passarela elevada (1,5 m) para controlar os carniçais e evitar a barricada despedaçada no centro.",
          imageUrl: CH10_FALLBACK_MEDIA.square,
          routeBadge: "Passarela norte · Vantagem elevada",
          nextStageId: "city-gate",
          event: "city-gate-balcony",
        },
        {
          id: "street-hold",
          label: "Avançar pela avenida calçada junto à barricada",
          description:
            "Manter formação firme atrás dos barris e carroças tombadas para segurar o avanço frontal dos mortos.",
          imageUrl: CH10_FALLBACK_MEDIA.crypt,
          routeBadge: "Avenida oeste · Barricada firme",
          nextStageId: "city-gate",
          event: "city-gate-street",
        },
      ],
    },
    {
      id: "city-gate",
      kind: "encounter",
      title: "Barricada do bairro baixo",
      posterUrl: CH10_FALLBACK_MEDIA.square,
      prose: [
        "Zumbis humanos e carniçais invadem o cruzamento sob o clarão frio do crepúsculo. Evite ser cercado sobre os destroços da barricada central (terreno difícil) e priorize neutralizar os carniçais mais rápidos antes que flanqueiem o grupo.",
      ],
      encounter: CITY_GATE_ENCOUNTER,
      nextStageId: "city-choice",
      lootStage: 7,
      victoryEvent: "city-gate-cleared",
      victoryText:
        "A última ameaça cai sobre o calçamento. De trás de uma barricada lateral avança uma oficial de armadura marcada por golpes — Capitã Maíra, da guarda de Valdória.",
      defeatText:
        "Os mortos retomaram a barricada do bairro baixo. Reorganizem o avanço a partir do acesso dos aquedutos.",
    },
    {
      id: "city-choice",
      kind: "choice",
      title: "Capitã Maíra e o pátio dos refugiados",
      posterUrl: CH10_FALLBACK_MEDIA.ruins,
      prose: [
        "Capitã Maíra apoia a espada contra a barricada e observa a contrachave com esperança renovada. “Vocês trouxeram a pedra de volta. Mas a Praça do Campanário foi tomada por um espectro frio e sua corte de mortos.”",
        "Ela aponta o pátio lateral fechado onde moradores adultos aguardam sinal seguro. “Se alguém avisar o pátio agora, as pessoas poderão chegar aos abrigos enquanto vocês avançam — e meus guardas abrem o portão lateral direto para os degraus altos do campanário. Se precisarem ir já, a avenida principal segue aberta.”",
      ],
      options: [
        {
          id: "warn-civilians",
          label: "Avisar os refugiados no pátio lateral e avançar pelos degraus altos",
          description:
            "Orientar os civis aos abrigos (sem XP adicional, registrado para o epílogo) e iniciar o confronto na praça junto às rampas dos Degraus do Campanário (1,5 m).",
          imageUrl: CH10_FALLBACK_MEDIA.square,
          routeBadge: "Refugiados avisados · Degraus norte",
          nextStageId: "city-refuge",
          event: "city-refuge-warned",
        },
        {
          id: "reach-tower",
          label: "Seguir direto pela avenida até o portão do campanário",
          description:
            "Avançar imediatamente pela praça central ao lado da Arcada Coberta (teto 6 m). O acesso ao campanário e a Luan permanece garantido.",
          imageUrl: CH10_FALLBACK_MEDIA.crypt,
          routeBadge: "Avenida direta · Arcada teto 6 m",
          nextStageId: "city-spectres",
          event: "city-tower-prioritized",
        },
      ],
    },
    {
      id: "city-refuge",
      kind: "scene",
      title: "Caminho aberto para os abrigos",
      posterUrl: CH10_FALLBACK_MEDIA.square,
      prose: [
        "Vocês abrem o portão lateral e orientam os moradores adultos em calma rumo aos abrigos guardados (e às rotas secas dos aquedutos, para quem seguiu o sinal de Tavio). Capitã Maíra assente com firmeza: “A rua estará livre para os que conseguirem partir. Agora sigam ao campanário.”",
        "Os guardas destrancam o acesso elevado aos Degraus do Campanário: “O espectro paira sobre a praça e não pode ser agarrado nem derrubado — mas não atravessa pedra sólida. Do plinto de três metros ou sob a arcada coberta ao sul, vocês podem encerrá-lo.”",
      ],
      nextStageId: "city-spectres",
    },
    {
      id: "city-spectres",
      kind: "encounter",
      title: "Praça do Campanário",
      posterUrl: CH10_FALLBACK_MEDIA.crypt,
      prose: [
        "Sob o clarão azul-frio do sino rachado, o Espectro do Campanário flutua a 3 metros do chão cercado por carniçais e zumbis. Incorpóreo (imune a agarrar e derrubar) e capaz de voar, ele ataca por toque etéreo — mas não atravessa paredes nem pode ganhar altitude sob a Arcada do Mercado ao sul (teto 6 m).",
        "Use os Degraus do Campanário (1,5 m), o Plinto Duplo (3 m) ou a Arcada Coberta ao sul para derrubar o espectro e liberar o portão interior.",
      ],
      encounter: CITY_SPECTRES_ENCOUNTER,
      nextStageId: "city-ending",
      lootStage: 7,
      victoryEvent: "city-bellkeeper-testimony",
      victoryText:
        "O Espectro do Campanário se desfaz em névoa fria sob o sino rachado. A porta maciça da torre range e entreabre: um jovem aprendiz adulto de lanterna erguida sai ao encontro do grupo.",
      defeatText:
        "A praça permanece tomada pela névoa fria. Retomem o confronto a partir da entrada da Praça do Campanário.",
    },
    {
      id: "city-ending",
      kind: "ending",
      title: "O depoimento de Luan",
      posterUrl: CH10_FALLBACK_MEDIA.ruins,
      prose: [
        "Luan, aprendiz adulto do sineiro de Valdória, fecha o portão interior atrás de vocês com as mãos trêmulas, os olhos fixos na contrachave intacta. “Mestre Odran estudava uma nota que não existia nos registros do sino. Subiu só, antes do décimo terceiro toque. Nunca mais o vi.”",
        "A peça que ligava o selo do campanário, as doze sentinelas e o manual de afinação enfim faz sentido — mas o próprio mestre do sino ainda aguarda lá em cima, sob o bronze partido. A escalada final da campanha continua no Capítulo 11 (Último Sineiro).",
      ],
    },
  ],
};
