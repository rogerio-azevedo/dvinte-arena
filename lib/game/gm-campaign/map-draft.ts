import { z } from "zod";
import { validateTerrainLayout } from "@/lib/rules/terrain";
import type {
  ArenaMap,
  Position,
  TerrainEdge,
  TerrainLayout,
  TerrainSolid,
  TerrainSurface,
} from "@/lib/rules/types";
import {
  DEFAULT_BLANK_GRID_HEIGHT,
  DEFAULT_BLANK_GRID_WIDTH,
  MAX_BLANK_MAP_DIMENSION,
  MIN_BLANK_MAP_DIMENSION,
  type ResolvedGmMap,
} from "./map-ref";
import { defaultGridSpawns, findGmMapPreset } from "./presets";

export const GM_MAP_DRAFT_SCHEMA_VERSION = 1 as const;

export type GmMapCategory =
  | "dungeon"
  | "forest"
  | "ruin"
  | "town"
  | "cave"
  | "interior"
  | "camp"
  | "arena"
  | "other";

export type GmMapStatus = "draft" | "published" | "archived";
export type GmMapFloorStyle = "stone" | "earth" | "wood" | "grass" | "slate" | "sand";
export type GmMapAmbientLight = "bright" | "dim" | "darkness";
export type GmMapDoorState = "closed" | "open" | "locked" | "secret";
export type GmMapVisibility = "public" | "gm-secret";
export type GmMapElevationKind = "ledge" | "crate-top" | "ramp" | "stairs";
export type GmMapCardinal = "n" | "s" | "e" | "w";

export type MapPropKind =
  | "chest"
  | "crate"
  | "crates-stack"
  | "barrel"
  | "barrels-stack"
  | "pillar"
  | "column"
  | "wall-arch"
  | "wall-broken"
  | "rubble"
  | "table-broken"
  | "shelf"
  | "candles"
  | "sack"
  | "wheelbarrow"
  | "fence-wood"
  | "fence-stone"
  | "tree-a"
  | "tree-b"
  | "rock-a"
  | "rock-b";

export interface MapPropCatalogEntry {
  kind: MapPropKind;
  label: string;
  group: "interactive" | "structure" | "nature" | "decor";
  /** Arquivo real em public/campaign/valedoria/scenery/ (KayKit CC0). */
  asset: string;
  defaultBlocksMovement: boolean;
  defaultBlocksVision: boolean;
  footprintWidth: number;
  footprintDepth: number;
  maxHeight: number;
  fallbackColor: number;
  fallbackShape: "box" | "tree" | "rock" | "pillar" | "chest" | "fence";
  glyph: string;
}

export const MAP_PROP_CATALOG: readonly MapPropCatalogEntry[] = [
  {
    kind: "chest",
    label: "Baú",
    group: "interactive",
    asset: "chest.glb",
    defaultBlocksMovement: true,
    defaultBlocksVision: false,
    footprintWidth: 0.78,
    footprintDepth: 0.58,
    maxHeight: 0.56,
    fallbackColor: 0x9b6b37,
    fallbackShape: "chest",
    glyph: "B",
  },
  {
    kind: "crate",
    label: "Caixote",
    group: "interactive",
    asset: "crate_A_big.gltf",
    defaultBlocksMovement: true,
    defaultBlocksVision: false,
    footprintWidth: 0.84,
    footprintDepth: 0.84,
    maxHeight: 0.78,
    fallbackColor: 0x7c5434,
    fallbackShape: "box",
    glyph: "C",
  },
  {
    kind: "crates-stack",
    label: "Pilha de caixotes",
    group: "structure",
    asset: "crates_stacked.gltf.glb",
    defaultBlocksMovement: true,
    defaultBlocksVision: true,
    footprintWidth: 0.9,
    footprintDepth: 0.9,
    maxHeight: 1.25,
    fallbackColor: 0x6f4a2d,
    fallbackShape: "box",
    glyph: "C+",
  },
  {
    kind: "barrel",
    label: "Barril",
    group: "interactive",
    asset: "barrel.gltf",
    defaultBlocksMovement: true,
    defaultBlocksVision: false,
    footprintWidth: 0.68,
    footprintDepth: 0.68,
    maxHeight: 0.74,
    fallbackColor: 0x7a5233,
    fallbackShape: "box",
    glyph: "O",
  },
  {
    kind: "barrels-stack",
    label: "Barris empilhados",
    group: "decor",
    asset: "barrel_small_stack.gltf.glb",
    defaultBlocksMovement: true,
    defaultBlocksVision: false,
    footprintWidth: 0.82,
    footprintDepth: 0.82,
    maxHeight: 0.95,
    fallbackColor: 0x6e472a,
    fallbackShape: "box",
    glyph: "O+",
  },
  {
    kind: "pillar",
    label: "Pilar de pedra",
    group: "structure",
    asset: "pillar.gltf.glb",
    defaultBlocksMovement: true,
    defaultBlocksVision: true,
    footprintWidth: 0.84,
    footprintDepth: 0.84,
    maxHeight: 1.9,
    fallbackColor: 0x756d63,
    fallbackShape: "pillar",
    glyph: "P",
  },
  {
    kind: "column",
    label: "Coluna",
    group: "structure",
    asset: "column.gltf.glb",
    defaultBlocksMovement: true,
    defaultBlocksVision: true,
    footprintWidth: 0.78,
    footprintDepth: 0.78,
    maxHeight: 2.0,
    fallbackColor: 0x847b70,
    fallbackShape: "pillar",
    glyph: "I",
  },
  {
    kind: "wall-arch",
    label: "Arco decorativo",
    group: "structure",
    asset: "wall_arched.gltf.glb",
    defaultBlocksMovement: false,
    defaultBlocksVision: false,
    footprintWidth: 0.96,
    footprintDepth: 0.44,
    maxHeight: 1.85,
    fallbackColor: 0x686158,
    fallbackShape: "fence",
    glyph: "A",
  },
  {
    kind: "wall-broken",
    label: "Mureta partida",
    group: "structure",
    asset: "wall_broken.gltf.glb",
    defaultBlocksMovement: true,
    defaultBlocksVision: false,
    footprintWidth: 0.92,
    footprintDepth: 0.48,
    maxHeight: 0.88,
    fallbackColor: 0x6f675d,
    fallbackShape: "fence",
    glyph: "M",
  },
  {
    kind: "rubble",
    label: "Escombros",
    group: "structure",
    asset: "rubble_large.gltf.glb",
    defaultBlocksMovement: true,
    defaultBlocksVision: false,
    footprintWidth: 0.88,
    footprintDepth: 0.88,
    maxHeight: 0.65,
    fallbackColor: 0x6b645c,
    fallbackShape: "rock",
    glyph: "E",
  },
  {
    kind: "table-broken",
    label: "Mesa",
    group: "decor",
    asset: "table_medium_broken.gltf.glb",
    defaultBlocksMovement: true,
    defaultBlocksVision: false,
    footprintWidth: 0.92,
    footprintDepth: 0.64,
    maxHeight: 0.62,
    fallbackColor: 0x6d4a2f,
    fallbackShape: "box",
    glyph: "T",
  },
  {
    kind: "shelf",
    label: "Estante / Altar",
    group: "decor",
    asset: "shelf_small_candles.gltf.glb",
    defaultBlocksMovement: true,
    defaultBlocksVision: true,
    footprintWidth: 0.86,
    footprintDepth: 0.56,
    maxHeight: 1.3,
    fallbackColor: 0x66442b,
    fallbackShape: "box",
    glyph: "S",
  },
  {
    kind: "candles",
    label: "Velas (decor)",
    group: "decor",
    asset: "candle_triple.gltf.glb",
    defaultBlocksMovement: false,
    defaultBlocksVision: false,
    footprintWidth: 0.42,
    footprintDepth: 0.42,
    maxHeight: 0.45,
    fallbackColor: 0xd9a84e,
    fallbackShape: "box",
    glyph: "*",
  },
  {
    kind: "sack",
    label: "Sacos (decor)",
    group: "decor",
    asset: "sack.gltf",
    defaultBlocksMovement: false,
    defaultBlocksVision: false,
    footprintWidth: 0.56,
    footprintDepth: 0.56,
    maxHeight: 0.46,
    fallbackColor: 0x8f7958,
    fallbackShape: "box",
    glyph: "s",
  },
  {
    kind: "wheelbarrow",
    label: "Carroça / Carrinho",
    group: "decor",
    asset: "wheelbarrow.gltf",
    defaultBlocksMovement: true,
    defaultBlocksVision: false,
    footprintWidth: 0.9,
    footprintDepth: 0.72,
    maxHeight: 0.66,
    fallbackColor: 0x735035,
    fallbackShape: "box",
    glyph: "W",
  },
  {
    kind: "fence-wood",
    label: "Cerca de madeira",
    group: "structure",
    asset: "fence_wood_straight.gltf",
    defaultBlocksMovement: true,
    defaultBlocksVision: false,
    footprintWidth: 0.92,
    footprintDepth: 0.34,
    maxHeight: 0.76,
    fallbackColor: 0x7a5738,
    fallbackShape: "fence",
    glyph: "=",
  },
  {
    kind: "fence-stone",
    label: "Mureta de pedra",
    group: "structure",
    asset: "fence_stone_straight.gltf",
    defaultBlocksMovement: true,
    defaultBlocksVision: false,
    footprintWidth: 0.92,
    footprintDepth: 0.36,
    maxHeight: 0.8,
    fallbackColor: 0x797268,
    fallbackShape: "fence",
    glyph: "#",
  },
  {
    kind: "tree-a",
    label: "Árvore",
    group: "nature",
    asset: "tree_single_A.gltf",
    defaultBlocksMovement: true,
    defaultBlocksVision: true,
    footprintWidth: 0.94,
    footprintDepth: 0.94,
    maxHeight: 2.4,
    fallbackColor: 0x3b6336,
    fallbackShape: "tree",
    glyph: "♣",
  },
  {
    kind: "tree-b",
    label: "Árvore copada",
    group: "nature",
    asset: "tree_single_B.gltf",
    defaultBlocksMovement: true,
    defaultBlocksVision: true,
    footprintWidth: 0.94,
    footprintDepth: 0.94,
    maxHeight: 2.6,
    fallbackColor: 0x2f542d,
    fallbackShape: "tree",
    glyph: "♠",
  },
  {
    kind: "rock-a",
    label: "Rocha grande",
    group: "nature",
    asset: "rock_single_A.gltf",
    defaultBlocksMovement: true,
    defaultBlocksVision: true,
    footprintWidth: 0.9,
    footprintDepth: 0.9,
    maxHeight: 1.15,
    fallbackColor: 0x6c6a63,
    fallbackShape: "rock",
    glyph: "▲",
  },
  {
    kind: "rock-b",
    label: "Pedra baixa",
    group: "nature",
    asset: "rock_single_B.gltf",
    defaultBlocksMovement: true,
    defaultBlocksVision: false,
    footprintWidth: 0.82,
    footprintDepth: 0.82,
    maxHeight: 0.65,
    fallbackColor: 0x7b776e,
    fallbackShape: "rock",
    glyph: "△",
  },
];

const PROP_CATALOG_MAP = new Map<MapPropKind, MapPropCatalogEntry>(
  MAP_PROP_CATALOG.map((entry) => [entry.kind, entry]),
);

export function getMapPropEntry(kind: MapPropKind): MapPropCatalogEntry {
  return PROP_CATALOG_MAP.get(kind) ?? MAP_PROP_CATALOG[0]!;
}

export const MAP_CATEGORY_LABELS: Record<GmMapCategory, string> = {
  dungeon: "Masmorra",
  forest: "Floresta",
  ruin: "Ruína",
  town: "Cidade / Vilarejo",
  cave: "Caverna",
  interior: "Interior / Taverna",
  camp: "Acampamento",
  arena: "Arena",
  other: "Outro",
};

export const FLOOR_STYLE_COLORS: Record<GmMapFloorStyle, string> = {
  stone: "#4f4a43",
  earth: "#5d4c3b",
  wood: "#63462f",
  grass: "#4a5c39",
  slate: "#3e4249",
  sand: "#857150",
};

export interface GmMapBackgroundTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
  rotationDeg: number;
  extendEdgeColor?: string;
}

export interface GmMapFloorSpec {
  color: string;
  style: GmMapFloorStyle;
  /** Preenchido na Onda C2 com Cloudflare R2 privado. */
  backgroundAssetId?: string;
  backgroundUrl?: string;
  backgroundTransform?: GmMapBackgroundTransform;
}

export interface GmMapDoor {
  id: string;
  cell: string;
  orientation: "h" | "v";
  state: GmMapDoorState;
  label?: string;
  visibility: GmMapVisibility;
}

export interface GmMapProp {
  id: string;
  kind: MapPropKind;
  label?: string;
  cell: string;
  scale: number;
  rotationDeg: number;
  blocksMovement: boolean;
  blocksVision: boolean;
  visibility: GmMapVisibility;
  notes?: string;
}

export interface GmMapElevation {
  cell: string;
  elevationFeet: number;
  kind: GmMapElevationKind;
  rampDirection?: GmMapCardinal;
  climbDc?: number;
}

export interface GmMapSpawn {
  id: string;
  kind: "party" | "enemy" | "npc";
  cell: string;
  label?: string;
}

export interface GmMapSecretZone {
  id: string;
  label: string;
  cells: string[];
  notes?: string;
}

export interface GmMapNote {
  id: string;
  cell: string;
  text: string;
  visibility: GmMapVisibility;
}

export interface GmMapDraft {
  schemaVersion: 1;
  title: string;
  width: number;
  height: number;
  cellMeters: number;
  /** Altura máxima livre do teto do mapa em pés (opcional; ausente = espaço aberto/legado). */
  ceilingFeet?: number;
  floor: GmMapFloorSpec;
  ambientLight: GmMapAmbientLight;
  walls: string[];
  doors: GmMapDoor[];
  props: GmMapProp[];
  elevations: GmMapElevation[];
  spawns: GmMapSpawn[];
  secretZones: GmMapSecretZone[];
  notes: GmMapNote[];
}

export interface GmMapVisualSpec {
  width: number;
  height: number;
  floorColor: string;
  floorStyle: GmMapFloorStyle;
  ambientLight: GmMapAmbientLight;
  backgroundUrl?: string;
  backgroundTransform?: GmMapBackgroundTransform;
  walls: string[];
  doors: GmMapDoor[];
  props: GmMapProp[];
  spawns: GmMapSpawn[];
}

const SAFE_STATIC_BG_RE = /^\/(?:maps|campaign)\/[a-zA-Z0-9._/-]+$/;
const UUID_SEGMENT_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Garante que uma URL de fundo de mapa aponte apenas para texturas estáticas locais
 * (`/maps/...`, `/campaign/...`) ou para um asset autenticado da PRÓPRIA campanha.
 */
export function isSafeMapBackgroundUrl(url: string, campaignId: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.includes("..") || trimmed.includes("\\")) return false;
  if (SAFE_STATIC_BG_RE.test(trimmed)) return true;
  const prefix = `/api/mesa/${campaignId}/assets/`;
  if (!trimmed.startsWith(prefix) || !trimmed.endsWith("/file")) return false;
  const assetId = trimmed.slice(prefix.length, -"/file".length);
  return UUID_SEGMENT_RE.test(assetId);
}

export interface GmMapRevisionData {
  schemaVersion: 1;
  mapId: string;
  revisionNumber: number;
  publishedAt: string;
  draft: GmMapDraft;
  compiledMap: ArenaMap;
  publicVisual: GmMapVisualSpec;
  partySpawns: Position[];
  enemySpawns: Position[];
}

export interface GmCustomMapSummary {
  id: string;
  campaignId: string;
  title: string;
  description: string;
  category: GmMapCategory;
  status: GmMapStatus;
  favorite: boolean;
  sourcePresetId: string | null;
  tags: string[];
  width: number;
  height: number;
  hasVerticality: boolean;
  thumbnailSvg: string | null;
  latestRevisionId: string | null;
  latestRevisionNumber: number;
  revision: number;
  archivedAt: string | null;
  updatedAt: string;
}

export interface GmCustomMapDetail extends GmCustomMapSummary {
  draft: GmMapDraft;
  createdAt: string;
}

// =========================================================================
// Zod Schemas
// =========================================================================

const cellKeySchema = z.string().regex(/^\d+,\d+$/, "Célula deve estar no formato x,y");
const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor deve ser hexadecimal (#RRGGBB)");

export const mapPropKindSchema = z.enum([
  "chest",
  "crate",
  "crates-stack",
  "barrel",
  "barrels-stack",
  "pillar",
  "column",
  "wall-arch",
  "wall-broken",
  "rubble",
  "table-broken",
  "shelf",
  "candles",
  "sack",
  "wheelbarrow",
  "fence-wood",
  "fence-stone",
  "tree-a",
  "tree-b",
  "rock-a",
  "rock-b",
]);

export const mapCategorySchema = z.enum([
  "dungeon",
  "forest",
  "ruin",
  "town",
  "cave",
  "interior",
  "camp",
  "arena",
  "other",
]);

export const mapFloorSpecSchema = z.object({
  color: hexColorSchema.default("#4f4a43"),
  style: z.enum(["stone", "earth", "wood", "grass", "slate", "sand"]).default("stone"),
  backgroundAssetId: z.string().trim().max(120).optional(),
  backgroundUrl: z.string().trim().max(400).optional(),
  backgroundTransform: z
    .object({
      scale: z.number().min(0.25).max(8).default(1),
      offsetX: z.number().min(-40).max(40).default(0),
      offsetY: z.number().min(-40).max(40).default(0),
      rotationDeg: z.number().min(-180).max(180).default(0),
      extendEdgeColor: hexColorSchema.optional(),
    })
    .optional(),
});

export const mapDoorSchema = z.object({
  id: z.string().trim().min(1).max(80),
  cell: cellKeySchema,
  orientation: z.enum(["h", "v"]).default("h"),
  state: z.enum(["closed", "open", "locked", "secret"]).default("closed"),
  label: z.string().trim().max(80).optional(),
  visibility: z.enum(["public", "gm-secret"]).default("public"),
});

export const mapPropSchema = z.object({
  id: z.string().trim().min(1).max(80),
  kind: mapPropKindSchema,
  label: z.string().trim().max(80).optional(),
  cell: cellKeySchema,
  scale: z.number().min(0.4).max(2.5).default(1),
  rotationDeg: z.number().min(0).max(359).default(0),
  blocksMovement: z.boolean().default(true),
  blocksVision: z.boolean().default(false),
  visibility: z.enum(["public", "gm-secret"]).default("public"),
  notes: z.string().max(500).optional(),
});

export const mapElevationSchema = z.object({
  cell: cellKeySchema,
  elevationFeet: z.number().int().min(0).max(30),
  kind: z.enum(["ledge", "crate-top", "ramp", "stairs"]),
  rampDirection: z.enum(["n", "s", "e", "w"]).optional(),
  climbDc: z.number().int().min(0).max(30).optional(),
});

export const mapSpawnSchema = z.object({
  id: z.string().trim().min(1).max(80),
  kind: z.enum(["party", "enemy", "npc"]),
  cell: cellKeySchema,
  label: z.string().trim().max(80).optional(),
});

export const mapSecretZoneSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(80),
  cells: z.array(cellKeySchema).max(200),
  notes: z.string().max(1000).optional(),
});

export const mapNoteSchema = z.object({
  id: z.string().trim().min(1).max(80),
  cell: cellKeySchema,
  text: z.string().trim().min(1).max(500),
  visibility: z.enum(["public", "gm-secret"]).default("gm-secret"),
});

export const mapDraftSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  title: z.string().trim().min(2).max(100),
  width: z.number().int().min(MIN_BLANK_MAP_DIMENSION).max(MAX_BLANK_MAP_DIMENSION),
  height: z.number().int().min(MIN_BLANK_MAP_DIMENSION).max(MAX_BLANK_MAP_DIMENSION),
  cellMeters: z.number().min(0.5).max(5).default(1.5),
  ceilingFeet: z.number().int().min(10).max(600).optional(),
  floor: mapFloorSpecSchema.default({ color: "#4f4a43", style: "stone" }),
  ambientLight: z.enum(["bright", "dim", "darkness"]).default("bright"),
  walls: z.array(cellKeySchema).max(1600).default([]),
  doors: z.array(mapDoorSchema).max(120).default([]),
  props: z.array(mapPropSchema).max(300).default([]),
  elevations: z.array(mapElevationSchema).max(600).default([]),
  spawns: z.array(mapSpawnSchema).max(60).default([]),
  secretZones: z.array(mapSecretZoneSchema).max(40).default([]),
  notes: z.array(mapNoteSchema).max(120).default([]),
});

export const mapCreateSchema = z.object({
  mode: z.enum(["blank", "from_preset", "duplicate", "import_json"]).default("blank"),
  title: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(600).default(""),
  category: mapCategorySchema.default("dungeon"),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).default([]),
  width: z.number().int().min(MIN_BLANK_MAP_DIMENSION).max(MAX_BLANK_MAP_DIMENSION).optional(),
  height: z.number().int().min(MIN_BLANK_MAP_DIMENSION).max(MAX_BLANK_MAP_DIMENSION).optional(),
  floorStyle: z.enum(["stone", "earth", "wood", "grass", "slate", "sand"]).optional(),
  ambientLight: z.enum(["bright", "dim", "darkness"]).optional(),
  sourcePresetId: z.string().trim().min(1).max(80).optional(),
  sourceMapId: z.uuid().optional(),
  draft: mapDraftSchema.optional(),
});

export const mapPatchSchema = z.object({
  title: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(600).optional(),
  category: mapCategorySchema.optional(),
  favorite: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).optional(),
  draft: mapDraftSchema.optional(),
  expectedRevision: z.number().int().min(1).optional(),
});

export const mapActionSchema = z.object({
  action: z.enum(["publish", "restore", "duplicate"]),
  draft: mapDraftSchema.optional(),
  title: z.string().trim().min(2).max(100).optional(),
  expectedRevision: z.number().int().min(1).optional(),
});

export const mapPortableExportSchema = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal("dvinte-gm-map"),
  category: mapCategorySchema.default("dungeon"),
  description: z.string().max(600).default(""),
  tags: z.array(z.string().max(32)).max(12).default([]),
  draft: mapDraftSchema,
});

// =========================================================================
// Builders (em branco / cópia independente de modelo global)
// =========================================================================

export function createBlankMapDraft(options?: {
  title?: string;
  width?: number;
  height?: number;
  floorStyle?: GmMapFloorStyle;
  ambientLight?: GmMapAmbientLight;
}): GmMapDraft {
  const style: GmMapFloorStyle = options?.floorStyle ?? "stone";
  return {
    schemaVersion: 1,
    title: options?.title?.trim() || "Novo Mapa",
    width: options?.width ?? DEFAULT_BLANK_GRID_WIDTH,
    height: options?.height ?? DEFAULT_BLANK_GRID_HEIGHT,
    cellMeters: 1.5,
    floor: {
      color: FLOOR_STYLE_COLORS[style],
      style,
    },
    ambientLight: options?.ambientLight ?? "bright",
    walls: [],
    doors: [],
    props: [],
    elevations: [],
    spawns: [],
    secretZones: [],
    notes: [],
  };
}

function parseCell(cell: string): Position | null {
  const m = /^(\d+),(\d+)$/.exec(cell);
  if (!m) return null;
  return { x: Number(m[1]), y: Number(m[2]) };
}

function directionBetween(from: Position, to: Position): GmMapCardinal | undefined {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 1 && dy === 0) return "e";
  if (dx === -1 && dy === 0) return "w";
  if (dx === 0 && dy === 1) return "s";
  if (dx === 0 && dy === -1) return "n";
  return undefined;
}

export function mapDraftFromPreset(
  presetId: string,
  customTitle?: string,
): { draft: GmMapDraft; category: GmMapCategory; description: string } {
  const preset = findGmMapPreset(presetId);
  if (!preset) {
    throw new Error(`Modelo de mapa desconhecido: "${presetId}".`);
  }

  const category: GmMapCategory =
    preset.category === "camp"
      ? "camp"
      : preset.category === "arena" || preset.category === "vertical"
        ? "arena"
        : presetId.includes("ch03") || presetId.includes("ch04")
          ? "dungeon"
          : "ruin";

  const floorStyle: GmMapFloorStyle =
    preset.category === "camp"
      ? "grass"
      : presetId.includes("ch04")
        ? "slate"
        : presetId.includes("ch03")
          ? "earth"
          : "stone";

  const elevations: GmMapElevation[] = [];
  if (preset.map.terrainLayout) {
    for (const surface of preset.map.terrainLayout.surfaces) {
      if (surface.support !== "walkable") continue;
      if (surface.kind === "ground" && surface.elevationFeet === 0) continue;
      let rampDirection: GmMapCardinal | undefined;
      if (surface.kind === "ramp") {
        const rampEdge = preset.map.terrainLayout.transitions.find(
          (e) => e.from === surface.cell && e.mode === "ramp",
        );
        const fromPos = parseCell(surface.cell);
        const toPos = rampEdge ? parseCell(rampEdge.to) : null;
        if (fromPos && toPos) rampDirection = directionBetween(fromPos, toPos);
      }
      const climbEdge = preset.map.terrainLayout.transitions.find(
        (e) => e.to === surface.cell && e.mode === "climb",
      );
      elevations.push({
        cell: surface.cell,
        elevationFeet: surface.elevationFeet,
        kind: surface.kind === "ground" ? "ledge" : surface.kind,
        ...(rampDirection ? { rampDirection } : {}),
        ...(climbEdge?.dc !== undefined ? { climbDc: climbEdge.dc } : {}),
      });
    }
  }

  const spawns: GmMapSpawn[] = [
    ...preset.defaultPartySpawns.slice(0, 6).map((pos, idx) => ({
      id: `sp-p-${idx + 1}`,
      kind: "party" as const,
      cell: `${pos.x},${pos.y}`,
      label: `Herói ${idx + 1}`,
    })),
    ...preset.defaultEnemySpawns.slice(0, 6).map((pos, idx) => ({
      id: `sp-e-${idx + 1}`,
      kind: "enemy" as const,
      cell: `${pos.x},${pos.y}`,
      label: `Inimigo ${idx + 1}`,
    })),
  ];

  const draft: GmMapDraft = {
    schemaVersion: 1,
    title: customTitle?.trim() || `${preset.name} (Cópia)`,
    width: preset.map.width,
    height: preset.map.height,
    cellMeters: 1.5,
    floor: {
      color: FLOOR_STYLE_COLORS[floorStyle],
      style: floorStyle,
      ...(preset.map.background ? { backgroundUrl: preset.map.background } : {}),
    },
    ambientLight: preset.defaultAmbientLight ?? "bright",
    walls: [...preset.map.walls],
    doors: [],
    props: [],
    elevations,
    spawns,
    secretZones: [],
    notes: [],
  };

  return { draft, category, description: preset.description };
}

// =========================================================================
// Compilador MapDraft → ArenaMap (com validação de colisões e TerrainLayout)
// =========================================================================

const ORTHO_DELTAS: ReadonlyArray<{ dir: GmMapCardinal; dx: number; dy: number }> = [
  { dir: "n", dx: 0, dy: -1 },
  { dir: "s", dx: 0, dy: 1 },
  { dir: "e", dx: 1, dy: 0 },
  { dir: "w", dx: -1, dy: 0 },
];

function inBoundsKey(cell: string, width: number, height: number): boolean {
  const pos = parseCell(cell);
  return Boolean(pos && pos.x >= 0 && pos.y >= 0 && pos.x < width && pos.y < height);
}

export function compileMapDraftToArenaMap(
  draft: GmMapDraft,
  options?: { revisionTag?: string },
): {
  map: ArenaMap;
  visual: GmMapVisualSpec;
  partySpawns: Position[];
  enemySpawns: Position[];
  errors: string[];
} {
  const errors: string[] = [];
  const { width, height } = draft;

  const wallSet = new Set<string>();
  const visionBlockedSet = new Set<string>();
  const transparentWallSet = new Set<string>();

  for (const cell of draft.walls) {
    if (!inBoundsKey(cell, width, height)) {
      errors.push(`Parede fora dos limites do mapa: ${cell}`);
      continue;
    }
    wallSet.add(cell);
    visionBlockedSet.add(cell);
  }

  // Portas (baseadas em célula): fechada/trancada/secreta bloqueia passo e visão; aberta libera passagem.
  const doorCells = new Set<string>();
  for (const door of draft.doors) {
    if (!inBoundsKey(door.cell, width, height)) {
      errors.push(`Porta fora dos limites do mapa: ${door.cell}`);
      continue;
    }
    if (doorCells.has(door.cell)) {
      errors.push(`Mais de uma porta na mesma célula: ${door.cell}`);
    }
    doorCells.add(door.cell);
    if (door.state !== "open") {
      wallSet.add(door.cell);
      visionBlockedSet.add(door.cell);
    } else {
      // Se uma porta aberta foi colocada em cima de uma parede, ela abre passagem!
      wallSet.delete(door.cell);
      visionBlockedSet.delete(door.cell);
    }
  }

  // Props: separação explícita entre decoração e colisor (blocksMovement / blocksVision)
  for (const prop of draft.props) {
    if (!inBoundsKey(prop.cell, width, height)) {
      errors.push(`Objeto "${prop.label ?? prop.kind}" fora dos limites: ${prop.cell}`);
      continue;
    }
    if (!PROP_CATALOG_MAP.has(prop.kind)) {
      errors.push(`Tipo de objeto desconhecido: ${prop.kind}`);
      continue;
    }
    if (prop.blocksMovement) {
      wallSet.add(prop.cell);
      if (prop.blocksVision) {
        visionBlockedSet.add(prop.cell);
        transparentWallSet.delete(prop.cell);
      } else if (!visionBlockedSet.has(prop.cell)) {
        transparentWallSet.add(prop.cell);
      }
    } else if (prop.blocksVision) {
      visionBlockedSet.add(prop.cell);
    }
  }

  // Elevação / Terreno 3D -> TerrainLayout v1
  let terrainLayout: TerrainLayout | undefined;
  if (draft.elevations.length > 0) {
    const elevByCell = new Map<string, GmMapElevation>();
    for (const el of draft.elevations) {
      if (!inBoundsKey(el.cell, width, height)) {
        errors.push(`Elevação fora dos limites: ${el.cell}`);
        continue;
      }
      if (wallSet.has(el.cell)) {
        errors.push(`Célula ${el.cell} não pode ter elevação caminhável e bloqueio/parede ao mesmo tempo.`);
        continue;
      }
      if (elevByCell.has(el.cell)) {
        errors.push(`Elevação duplicada em ${el.cell}.`);
        continue;
      }
      elevByCell.set(el.cell, el);
    }

    const surfaces: TerrainSurface[] = [];
    const solids: TerrainSolid[] = [];
    const transitions: TerrainEdge[] = [];
    const seenTransitions = new Set<string>();
    let edgeSeq = 1;

    const addTransition = (edge: Omit<TerrainEdge, "id">) => {
      const triple = `${edge.from}|${edge.to}|${edge.mode}`;
      if (seenTransitions.has(triple)) return;
      seenTransitions.add(triple);
      transitions.push({ id: `e-${edgeSeq++}`, ...edge });
    };

    const elevOf = (cell: string): number => elevByCell.get(cell)?.elevationFeet ?? 0;

    for (const el of elevByCell.values()) {
      const surfaceElev = el.kind === "ramp" ? 0 : el.elevationFeet;
      surfaces.push({
        cell: el.cell,
        elevationFeet: surfaceElev,
        kind: el.kind,
        support: "walkable",
      });
      if (el.kind !== "ramp" && surfaceElev > 0) {
        solids.push({
          cell: el.cell,
          bottomFeet: 0,
          topFeet: surfaceElev,
        });
      }
    }

    // 1) Rampas e Escadas geram transições caminháveis bidirecionais
    for (const el of elevByCell.values()) {
      const pos = parseCell(el.cell)!;
      if (el.kind === "ramp") {
        let targetCell: string | null = null;
        if (el.rampDirection) {
          const d = ORTHO_DELTAS.find((o) => o.dir === el.rampDirection)!;
          const cand = `${pos.x + d.dx},${pos.y + d.dy}`;
          if (inBoundsKey(cand, width, height) && !wallSet.has(cand) && elevOf(cand) > 0) {
            targetCell = cand;
          }
        }
        if (!targetCell) {
          for (const d of ORTHO_DELTAS) {
            const cand = `${pos.x + d.dx},${pos.y + d.dy}`;
            if (inBoundsKey(cand, width, height) && !wallSet.has(cand) && elevOf(cand) > 0) {
              targetCell = cand;
              break;
            }
          }
        }
        if (!targetCell) {
          errors.push(`Rampa em ${el.cell} precisa estar adjacente a uma plataforma elevada.`);
        } else {
          addTransition({ from: el.cell, to: targetCell, mode: "ramp", traverseFeet: 5 });
          addTransition({ from: targetCell, to: el.cell, mode: "ramp", traverseFeet: 5 });
        }
      } else if (el.kind === "stairs") {
        let connected = false;
        for (const d of ORTHO_DELTAS) {
          const cand = `${pos.x + d.dx},${pos.y + d.dy}`;
          if (!inBoundsKey(cand, width, height) || wallSet.has(cand)) continue;
          const candElev = elevOf(cand);
          if (candElev !== el.elevationFeet) {
            addTransition({ from: el.cell, to: cand, mode: "stairs", traverseFeet: 5 });
            addTransition({ from: cand, to: el.cell, mode: "stairs", traverseFeet: 5 });
            connected = true;
          }
        }
        if (!connected && el.elevationFeet === 0) {
          errors.push(
            `Escada em ${el.cell} precisa tocar pelo menos uma plataforma elevada (ou ter elevação > 0).`,
          );
        }
      }
    }

    // 2) Bordas livres de plataformas elevadas (<= 10 pés de degrau) aceitam Escalar (climb)
    const walkablePairs = new Set(
      transitions.map((t) => `${t.from}|${t.to}`),
    );
    for (const el of elevByCell.values()) {
      if (el.kind !== "ledge" && el.kind !== "crate-top") continue;
      if (el.elevationFeet <= 0) continue;
      const pos = parseCell(el.cell)!;
      for (const d of ORTHO_DELTAS) {
        const adj = `${pos.x + d.dx},${pos.y + d.dy}`;
        if (!inBoundsKey(adj, width, height) || wallSet.has(adj)) continue;
        const adjElev = elevOf(adj);
        const diff = el.elevationFeet - adjElev;
        if (diff <= 0 || diff > 10) continue;
        if (walkablePairs.has(`${adj}|${el.cell}`)) continue;
        const dc = el.climbDc ?? (diff <= 5 ? 5 : 10);
        addTransition({ from: adj, to: el.cell, mode: "climb", traverseFeet: 10, dc });
        addTransition({ from: el.cell, to: adj, mode: "climb", traverseFeet: 5, dc: 5 });
      }
    }

    if (surfaces.length > 0) {
      terrainLayout = {
        version: 1,
        revision: options?.revisionTag ?? `custom-${width}x${height}-${surfaces.length}`,
        ...(draft.ceilingFeet !== undefined ? { defaultCeilingFeet: draft.ceilingFeet } : {}),
        surfaces,
        solids,
        transitions,
      };
    }
  }

  // Spawns
  const partySpawns: Position[] = [];
  const enemySpawns: Position[] = [];
  for (const sp of draft.spawns) {
    const pos = parseCell(sp.cell);
    if (!pos || !inBoundsKey(sp.cell, width, height)) {
      errors.push(`Ponto de spawn fora dos limites: ${sp.cell}`);
      continue;
    }
    if (wallSet.has(sp.cell)) {
      errors.push(`Ponto de spawn ${sp.cell} está sobre uma parede ou obstáculo bloqueante.`);
      continue;
    }
    if (sp.kind === "party") partySpawns.push(pos);
    else if (sp.kind === "enemy") enemySpawns.push(pos);
  }

  const walls = Array.from(wallSet).sort();
  const transparentWalls = Array.from(transparentWallSet).sort();
  const visionWalls = Array.from(visionBlockedSet).sort();

  const map: ArenaMap = {
    width,
    height,
    walls,
    ...(draft.ceilingFeet !== undefined ? { ceilingFeet: draft.ceilingFeet } : {}),
    ...(transparentWalls.length > 0 ? { transparentWalls } : {}),
    ...(visionWalls.length > 0 ? { visionWalls } : {}),
    ...(draft.floor.backgroundUrl ? { background: draft.floor.backgroundUrl } : {}),
    scenarioName: draft.title,
    ...(terrainLayout ? { terrainLayout } : {}),
  };

  const terrainErrors = validateTerrainLayout(map);
  errors.push(...terrainErrors);

  const fallbackParty =
    partySpawns.length > 0 ? partySpawns : defaultGridSpawns(width, height, walls, "left");
  const fallbackEnemy =
    enemySpawns.length > 0 ? enemySpawns : defaultGridSpawns(width, height, walls, "right");

  const visual: GmMapVisualSpec = {
    width,
    height,
    floorColor: draft.floor.color,
    floorStyle: draft.floor.style,
    ambientLight: draft.ambientLight,
    ...(draft.floor.backgroundUrl ? { backgroundUrl: draft.floor.backgroundUrl } : {}),
    ...(draft.floor.backgroundTransform
      ? { backgroundTransform: { ...draft.floor.backgroundTransform } }
      : {}),
    walls: [...draft.walls],
    doors: structuredClone(draft.doors),
    props: structuredClone(draft.props),
    spawns: structuredClone(draft.spawns),
  };

  return {
    map,
    visual,
    partySpawns: fallbackParty,
    enemySpawns: fallbackEnemy,
    errors,
  };
}

export function validateMapDraft(draft: GmMapDraft): string[] {
  return compileMapDraftToArenaMap(draft).errors;
}

// =========================================================================
// Projeção segura anti-vazamento (nunca expõe segredos ao jogador)
// =========================================================================

export function projectMapDraftForPlayer(draft: GmMapDraft): GmMapDraft {
  return {
    schemaVersion: 1,
    title: draft.title,
    width: draft.width,
    height: draft.height,
    cellMeters: draft.cellMeters,
    floor: structuredClone(draft.floor),
    ambientLight: draft.ambientLight,
    walls: [
      ...draft.walls,
      // Portas secretas fechadas aparecem como parede comum para o jogador!
      ...draft.doors
        .filter((d) => d.state === "secret" || d.visibility === "gm-secret")
        .map((d) => d.cell),
    ],
    doors: draft.doors
      .filter((d) => d.state !== "secret" && d.visibility === "public")
      .map((d) => ({ ...d })),
    props: draft.props
      .filter((p) => p.visibility === "public")
      .map((p) => {
        const clean = { ...p };
        delete clean.notes;
        return clean;
      }),
    elevations: draft.elevations.map((e) => ({ ...e })),
    spawns: draft.spawns.filter((s) => s.kind === "party").map((s) => ({ ...s })),
    secretZones: [],
    notes: draft.notes
      .filter((n) => n.visibility === "public")
      .map((n) => ({ ...n })),
  };
}

export function projectMapVisualForViewer(
  draft: GmMapDraft,
  role: "gm" | "player",
): GmMapVisualSpec {
  const effective = role === "gm" ? draft : projectMapDraftForPlayer(draft);
  return {
    width: effective.width,
    height: effective.height,
    floorColor: effective.floor.color,
    floorStyle: effective.floor.style,
    ambientLight: effective.ambientLight,
    ...(effective.floor.backgroundUrl ? { backgroundUrl: effective.floor.backgroundUrl } : {}),
    ...(effective.floor.backgroundTransform
      ? { backgroundTransform: { ...effective.floor.backgroundTransform } }
      : {}),
    walls: [...effective.walls],
    doors: structuredClone(effective.doors),
    props: structuredClone(effective.props),
    spawns: role === "gm" ? structuredClone(effective.spawns) : [],
  };
}

export function filterCustomVisualForPlayer(visual: GmMapVisualSpec): GmMapVisualSpec {
  const secretDoorCells = visual.doors
    .filter((d) => d.state === "secret" || d.visibility === "gm-secret")
    .map((d) => d.cell);
  return {
    width: visual.width,
    height: visual.height,
    floorColor: visual.floorColor,
    floorStyle: visual.floorStyle,
    ambientLight: visual.ambientLight,
    ...(visual.backgroundUrl ? { backgroundUrl: visual.backgroundUrl } : {}),
    ...(visual.backgroundTransform
      ? { backgroundTransform: { ...visual.backgroundTransform } }
      : {}),
    walls: Array.from(new Set([...visual.walls, ...secretDoorCells])),
    doors: visual.doors
      .filter((d) => d.state !== "secret" && d.visibility === "public")
      .map((d) => ({ ...d })),
    props: visual.props
      .filter((p) => p.visibility === "public")
      .map((p) => {
        const clean = { ...p };
        delete clean.notes;
        return clean;
      }),
    spawns: [],
  };
}

export function resolvedMapFromRevision(
  mapId: string,
  revisionId: string,
  rev: GmMapRevisionData,
): ResolvedGmMap {
  return {
    ref: { kind: "custom", mapId, revisionId },
    legacyMapPresetId: `custom:${mapId}:${revisionId}`,
    title: rev.draft.title,
    description: `Mapa próprio (${rev.draft.width}×${rev.draft.height}) · Revisão v${rev.revisionNumber}`,
    sceneMode: "tactical",
    hasVerticality: Boolean(rev.compiledMap.terrainLayout),
    map: structuredClone(rev.compiledMap),
    customVisual: projectMapVisualForViewer(rev.draft, "gm"),
    defaultAmbientLight: rev.draft.ambientLight,
    defaultLightSources: [],
    defaultPartySpawns: rev.partySpawns.map((p) => ({ ...p })),
    defaultEnemySpawns: rev.enemySpawns.map((p) => ({ ...p })),
  };
}

// =========================================================================
// Gerador determinístico de Thumbnail SVG (leve, seguro e sem XSS)
// =========================================================================

export function generateMapThumbnailSvg(draft: GmMapDraft): string {
  const cellPx = 14;
  const wPx = draft.width * cellPx;
  const hPx = draft.height * cellPx;
  const floorHex = /^#[0-9a-fA-F]{6}$/.test(draft.floor.color) ? draft.floor.color : "#4f4a43";

  const rects: string[] = [];
  rects.push(`<rect width="${wPx}" height="${hPx}" fill="${floorHex}"/>`);

  // Grid discreto
  const gridLines: string[] = [];
  for (let x = 1; x < draft.width; x += 1) {
    gridLines.push(`M${x * cellPx} 0V${hPx}`);
  }
  for (let y = 1; y < draft.height; y += 1) {
    gridLines.push(`M0 ${y * cellPx}H${wPx}`);
  }
  if (gridLines.length > 0) {
    rects.push(
      `<path d="${gridLines.join("")}" stroke="#ffffff" stroke-opacity="0.14" stroke-width="0.6"/>`,
    );
  }

  // Elevações
  for (const el of draft.elevations) {
    const pos = parseCell(el.cell);
    if (!pos) continue;
    const fill =
      el.kind === "ramp"
        ? "#a68b5b"
        : el.kind === "stairs"
          ? "#c9a459"
          : el.elevationFeet >= 10
            ? "#8c7d6b"
            : "#756756";
    rects.push(
      `<rect x="${pos.x * cellPx + 1}" y="${pos.y * cellPx + 1}" width="${cellPx - 2}" height="${cellPx - 2}" rx="1.5" fill="${fill}" stroke="#f3e6d0" stroke-opacity="0.35" stroke-width="0.7"/>`,
    );
  }

  // Paredes
  for (const cell of draft.walls) {
    const pos = parseCell(cell);
    if (!pos) continue;
    rects.push(
      `<rect x="${pos.x * cellPx}" y="${pos.y * cellPx}" width="${cellPx}" height="${cellPx}" fill="#1f1611" stroke="#3a2a1c" stroke-width="0.6"/>`,
    );
  }

  // Portas públicas
  for (const door of draft.doors) {
    if (door.state === "secret" || door.visibility === "gm-secret") continue;
    const pos = parseCell(door.cell);
    if (!pos) continue;
    const fill = door.state === "open" ? "#5c8c50" : "#c45c26";
    rects.push(
      `<rect x="${pos.x * cellPx + 2}" y="${pos.y * cellPx + 2}" width="${cellPx - 4}" height="${cellPx - 4}" rx="2" fill="${fill}"/>`,
    );
  }

  // Props públicos
  for (const prop of draft.props) {
    if (prop.visibility === "gm-secret") continue;
    const pos = parseCell(prop.cell);
    if (!pos) continue;
    const meta = getMapPropEntry(prop.kind);
    const hex = `#${meta.fallbackColor.toString(16).padStart(6, "0")}`;
    rects.push(
      `<circle cx="${pos.x * cellPx + cellPx / 2}" cy="${pos.y * cellPx + cellPx / 2}" r="${cellPx * 0.34}" fill="${hex}" stroke="#140f0c" stroke-width="0.8"/>`,
    );
  }

  // Spawns (heróis azul, inimigos laranja)
  for (const sp of draft.spawns) {
    const pos = parseCell(sp.cell);
    if (!pos) continue;
    const fill = sp.kind === "party" ? "#38bdf8" : sp.kind === "enemy" ? "#f97316" : "#a3e635";
    rects.push(
      `<circle cx="${pos.x * cellPx + cellPx / 2}" cy="${pos.y * cellPx + cellPx / 2}" r="${cellPx * 0.24}" fill="${fill}"/>`,
    );
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wPx} ${hPx}" preserveAspectRatio="xMidYMid slice">${rects.join("")}</svg>`;
}
