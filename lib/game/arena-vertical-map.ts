import type { ArenaMap, Position, TerrainLayout } from "@/lib/rules/types";

export const VERTICAL_ARENA_REVISION = "arena-vertical-v1";

export const VERTICAL_ARENA_LAYOUT: TerrainLayout = {
  version: 1,
  revision: VERTICAL_ARENA_REVISION,
  surfaces: [
    // Caixote Oeste (4 pés / 1,2 m) — acesso imediato ao lado do spawn inicial
    { cell: "5,6", elevationFeet: 4, kind: "crate-top", support: "walkable", maxFootprint: 1 },
    // Caixote Central (4 pés / 1,2 m) — posição contestável no meio da arena
    { cell: "7,5", elevationFeet: 4, kind: "crate-top", support: "walkable", maxFootprint: 1 },
    // Rampas caminháveis de acesso ao patamar nordeste (0 -> 5 pés sem rolagem de Escalar)
    { cell: "7,2", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "7,3", elevationFeet: 0, kind: "ramp", support: "walkable" },
    // Patamar Nordeste (5 pés / 1,5 m) — 3×2 suporta criaturas Médias e Grandes
    { cell: "8,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,2", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "8,3", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "9,3", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "10,3", elevationFeet: 5, kind: "ledge", support: "walkable" },
    // Platô / Torre Sudeste (10 pés / 3 m) — fora do alcance melee 5 pés do chão; queda 1d6 na descida falha
    { cell: "10,8", elevationFeet: 10, kind: "ledge", support: "walkable", maxFootprint: 1 },
  ],
  solids: [
    { cell: "5,6", bottomFeet: 0, topFeet: 4 },
    { cell: "7,5", bottomFeet: 0, topFeet: 4 },
    { cell: "8,2", bottomFeet: 0, topFeet: 5 },
    { cell: "9,2", bottomFeet: 0, topFeet: 5 },
    { cell: "10,2", bottomFeet: 0, topFeet: 5 },
    { cell: "8,3", bottomFeet: 0, topFeet: 5 },
    { cell: "9,3", bottomFeet: 0, topFeet: 5 },
    { cell: "10,3", bottomFeet: 0, topFeet: 5 },
    { cell: "10,8", bottomFeet: 0, topFeet: 10 },
  ],
  transitions: [
    // Caixote Oeste (4 pés, CD 5)
    { id: "crate-w-up-west", from: "4,6", to: "5,6", mode: "climb", traverseFeet: 5, dc: 5 },
    { id: "crate-w-down-west", from: "5,6", to: "4,6", mode: "climb", traverseFeet: 5, dc: 5 },
    { id: "crate-w-up-south", from: "5,7", to: "5,6", mode: "climb", traverseFeet: 5, dc: 5 },
    { id: "crate-w-down-south", from: "5,6", to: "5,7", mode: "climb", traverseFeet: 5, dc: 5 },
    // Caixote Central (4 pés, CD 5)
    { id: "crate-c-up-west", from: "6,5", to: "7,5", mode: "climb", traverseFeet: 5, dc: 5 },
    { id: "crate-c-down-west", from: "7,5", to: "6,5", mode: "climb", traverseFeet: 5, dc: 5 },
    { id: "crate-c-up-south", from: "7,6", to: "7,5", mode: "climb", traverseFeet: 5, dc: 5 },
    { id: "crate-c-down-south", from: "7,5", to: "7,6", mode: "climb", traverseFeet: 5, dc: 5 },
    // Rampas caminháveis para o Patamar 5 pés (sem rolagem de Escalar)
    { id: "ramp-n-up", from: "7,2", to: "8,2", mode: "ramp", traverseFeet: 5 },
    { id: "ramp-n-down", from: "8,2", to: "7,2", mode: "ramp", traverseFeet: 5 },
    { id: "ramp-s-up", from: "7,3", to: "8,3", mode: "ramp", traverseFeet: 5 },
    { id: "ramp-s-down", from: "8,3", to: "7,3", mode: "ramp", traverseFeet: 5 },
    // Atalho de escalada na borda sul do Patamar 5 pés (CD 10)
    { id: "ledge-up-south", from: "9,4", to: "9,3", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "ledge-down-south", from: "9,3", to: "9,4", mode: "climb", traverseFeet: 5, dc: 10 },
    // Platô / Torre 10 pés (CD 10)
    { id: "tower-up-west", from: "9,8", to: "10,8", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "tower-down-west", from: "10,8", to: "9,8", mode: "climb", traverseFeet: 5, dc: 10 },
  ],
};

export const VERTICAL_ARENA_MAP: ArenaMap = {
  width: 14,
  height: 11,
  walls: ["6,1", "6,9"],
  background: "/maps/clareira.jpg",
  scenarioName: "Arena Vertical — Caixotes, Patamar e Rampa",
  terrainLayout: VERTICAL_ARENA_LAYOUT,
};

export const VERTICAL_ARENA_PARTY_SPAWNS: readonly Position[] = [
  { x: 4, y: 6 },
  { x: 4, y: 7 },
  { x: 3, y: 5 },
  { x: 3, y: 7 },
  { x: 3, y: 4 },
  { x: 3, y: 8 },
];

export const VERTICAL_ARENA_ENEMY_SPAWNS: readonly Position[] = [
  { x: 8, y: 6 },
  { x: 9, y: 2 },
  { x: 10, y: 3 },
];


/** Cenário novo e opt-in, conserva o layout vertical V1 e acrescenta dois degraus de salto. */
export const VERTICAL_HOP_ARENA_MAP: ArenaMap = {
  ...VERTICAL_ARENA_MAP,
  scenarioName: "Arena Vertical — Treino de Salto Curto",
  terrainLayout: {
    ...VERTICAL_ARENA_LAYOUT,
    revision: "arena-vertical-hop-v1",
    surfaces: [
      ...VERTICAL_ARENA_LAYOUT.surfaces,
      { cell: "4,5", elevationFeet: 2, kind: "ledge", support: "walkable", maxFootprint: 1 },
      { cell: "4,8", elevationFeet: 1, kind: "ledge", support: "walkable", maxFootprint: 1 },
    ],
    solids: [
      ...VERTICAL_ARENA_LAYOUT.solids,
      { cell: "4,5", bottomFeet: 0, topFeet: 2 },
      { cell: "4,8", bottomFeet: 0, topFeet: 1 },
    ],
    transitions: [
      ...VERTICAL_ARENA_LAYOUT.transitions,
      { id: "hop-medium-up", from: "4,6", to: "4,5", mode: "hop", traverseFeet: 10, dc: 10, allowedSizes: ["medium"] },
      { id: "hop-medium-down", from: "4,5", to: "4,6", mode: "climb", traverseFeet: 5, dc: 5 },
      { id: "hop-small-up", from: "4,7", to: "4,8", mode: "hop", traverseFeet: 10, dc: 10, allowedSizes: ["small", "medium"] },
      { id: "hop-small-down", from: "4,8", to: "4,7", mode: "climb", traverseFeet: 5, dc: 5 },
    ],
  },
};


/** Nova revisão apenas para novos treinos de salto, inclui descida pela torre. */
export const VERTICAL_JUMP_ARENA_MAP: ArenaMap = {
  ...VERTICAL_HOP_ARENA_MAP,
  scenarioName: "Arena Vertical — Saltos de subida e descida",
  terrainLayout: {
    ...VERTICAL_HOP_ARENA_MAP.terrainLayout!,
    revision: "arena-vertical-hop-v2",
    transitions: [
      ...VERTICAL_HOP_ARENA_MAP.terrainLayout!.transitions,
      { id: "tower-jump-down-west", from: "10,8", to: "9,8", mode: "drop", traverseFeet: 15, dc: 15, allowedSizes: ["small", "medium"] },
    ],
  },
};

/** Pista apoiada de salto horizontal, opt-in para novos treinos apenas. */
export const VERTICAL_LONG_JUMP_ARENA_MAP: ArenaMap = {
  ...VERTICAL_JUMP_ARENA_MAP,
  scenarioName: "Arena Vertical — Saltos e pista irregular",
  terrainLayout: {
    ...VERTICAL_JUMP_ARENA_MAP.terrainLayout!,
    revision: "arena-vertical-hop-v3",
    surfaces: [
      ...VERTICAL_JUMP_ARENA_MAP.terrainLayout!.surfaces,
      { cell: "5,3", elevationFeet: 0, kind: "ground", support: "walkable", roughTerrain: true },
    ],
    transitions: [
      ...VERTICAL_JUMP_ARENA_MAP.terrainLayout!.transitions,
      { id: "long-jump-east", from: "4,3", to: "6,3", mode: "long-jump", traverseFeet: 10, dc: 10, allowedSizes: ["small", "medium"] },
      { id: "long-jump-west", from: "6,3", to: "4,3", mode: "long-jump", traverseFeet: 10, dc: 10, allowedSizes: ["small", "medium"] },
    ],
  },
};

/** Paredes com apoios e patamares reais: não há posições fictícias suspensas. */
export const VERTICAL_HANDHOLD_ARENA_MAP: ArenaMap = {
  ...VERTICAL_LONG_JUMP_ARENA_MAP,
  scenarioName: "Arena Vertical — Saltos e parede com apoios",
  terrainLayout: {
    ...VERTICAL_LONG_JUMP_ARENA_MAP.terrainLayout!,
    revision: "arena-vertical-hop-v4",
    surfaces: [
      ...VERTICAL_LONG_JUMP_ARENA_MAP.terrainLayout!.surfaces,
      { cell: "11,5", elevationFeet: 5, kind: "ledge", support: "walkable", maxFootprint: 1 },
      { cell: "12,5", elevationFeet: 10, kind: "ledge", support: "walkable", maxFootprint: 1 },
      { cell: "13,5", elevationFeet: 15, kind: "ledge", support: "walkable", maxFootprint: 1 },
    ],
    solids: [
      ...VERTICAL_LONG_JUMP_ARENA_MAP.terrainLayout!.solids,
      { cell: "11,5", bottomFeet: 0, topFeet: 5 },
      { cell: "12,5", bottomFeet: 0, topFeet: 10 },
      { cell: "13,5", bottomFeet: 0, topFeet: 15 },
    ],
    transitions: [
      ...VERTICAL_LONG_JUMP_ARENA_MAP.terrainLayout!.transitions,
      { id: "handhold-up-1", from: "10,5", to: "11,5", mode: "climb", traverseFeet: 5, dc: 15, requiresFreeHands: true },
      { id: "handhold-down-1", from: "11,5", to: "10,5", mode: "climb", traverseFeet: 5, dc: 15, requiresFreeHands: true },
      { id: "handhold-up-2", from: "11,5", to: "12,5", mode: "climb", traverseFeet: 5, dc: 15, requiresFreeHands: true },
      { id: "handhold-down-2", from: "12,5", to: "11,5", mode: "climb", traverseFeet: 5, dc: 15, requiresFreeHands: true },
      { id: "handhold-up-3", from: "12,5", to: "13,5", mode: "climb", traverseFeet: 5, dc: 15, requiresFreeHands: true },
      { id: "handhold-down-3", from: "13,5", to: "12,5", mode: "climb", traverseFeet: 5, dc: 15, requiresFreeHands: true },
      { id: "handhold-up-south", from: "12,6", to: "12,5", mode: "climb", traverseFeet: 10, dc: 15, requiresFreeHands: true },
      { id: "handhold-down-south", from: "12,5", to: "12,6", mode: "climb", traverseFeet: 10, dc: 15, requiresFreeHands: true },
    ],
  },
};
