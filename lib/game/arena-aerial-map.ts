import type { ArenaMap, Position, TerrainLayout } from "@/lib/rules/types";

export const AERIAL_ARENA_REVISION = "arena-aerial-v1";
export const AERIAL_ARENA_CEILING_FEET = 120;

export const AERIAL_ARENA_LAYOUT: TerrainLayout = {
  version: 1,
  revision: AERIAL_ARENA_REVISION,
  defaultCeilingFeet: AERIAL_ARENA_CEILING_FEET,
  // Arco de pedra baixo no flanco norte (teto 20 pés / 6 m) para testar limite de teto em voo
  ceilings: [
    { cell: "7,2", ceilingFeet: 20 },
    { cell: "8,2", ceilingFeet: 20 },
  ],
  surfaces: [
    // Caixote Oeste (4 pés / 1,2 m)
    { cell: "5,6", elevationFeet: 4, kind: "crate-top", support: "walkable", maxFootprint: 1 },
    // Pilar / Torre Central-Sul (10 pés / 3 m) com acesso por escalada
    { cell: "7,8", elevationFeet: 10, kind: "ledge", support: "walkable", maxFootprint: 1 },
    // Patamar Leste (5 pés / 1,5 m) com rampa
    { cell: "10,3", elevationFeet: 0, kind: "ramp", support: "walkable" },
    { cell: "11,3", elevationFeet: 5, kind: "ledge", support: "walkable" },
    { cell: "12,3", elevationFeet: 5, kind: "ledge", support: "walkable" },
  ],
  solids: [
    { cell: "5,6", bottomFeet: 0, topFeet: 4 },
    { cell: "7,8", bottomFeet: 0, topFeet: 10 },
    { cell: "11,3", bottomFeet: 0, topFeet: 5 },
    { cell: "12,3", bottomFeet: 0, topFeet: 5 },
  ],
  transitions: [
    { id: "air-crate-up-w", from: "4,6", to: "5,6", mode: "climb", traverseFeet: 5, dc: 5 },
    { id: "air-crate-dn-w", from: "5,6", to: "4,6", mode: "climb", traverseFeet: 5, dc: 5 },
    { id: "air-tower-up-w", from: "6,8", to: "7,8", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "air-tower-dn-w", from: "7,8", to: "6,8", mode: "climb", traverseFeet: 5, dc: 10 },
    { id: "air-ramp-up", from: "10,3", to: "11,3", mode: "ramp", traverseFeet: 5 },
    { id: "air-ramp-dn", from: "11,3", to: "10,3", mode: "ramp", traverseFeet: 5 },
  ],
};

export const AERIAL_ARENA_MAP: ArenaMap = {
  width: 16,
  height: 12,
  walls: ["6,1", "6,10"],
  ceilingFeet: AERIAL_ARENA_CEILING_FEET,
  background: "/maps/clareira.jpg",
  scenarioName: "Arena Aérea — Dragão nos Céus (12 m)",
  terrainLayout: AERIAL_ARENA_LAYOUT,
};

export const AERIAL_ARENA_PARTY_SPAWNS: readonly Position[] = [
  { x: 4, y: 5 },
  { x: 4, y: 7 },
  { x: 3, y: 4 },
  { x: 3, y: 8 },
  { x: 2, y: 5 },
  { x: 2, y: 7 },
];

export const AERIAL_ARENA_ENEMY_SPAWNS: readonly {
  position: Position;
  initialElevationFeet?: number;
  headingDeg?: number;
}[] = [
  // Dragão inicia voando a 40 pés (~12 m) de altitude
  { position: { x: 9, y: 5 }, initialElevationFeet: 40, headingDeg: 270 },
];

