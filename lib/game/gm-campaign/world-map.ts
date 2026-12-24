import { z } from "zod";
import type {
  GmContentVisibility,
  GmLocation,
  GmLocationKind,
  GmNpc,
} from "./organizer";
import { contentVisibilitySchema } from "./organizer";

export const GM_WORLD_MAP_SCHEMA_VERSION = 1 as const;

export type GmWorldMapStatus = "draft" | "published";
export type GmWorldMapAnchorStatus = "confirmed" | "needs-review";
export type GmWorldMapScale = "world" | "region" | "city" | "dungeon";
export type GmWorldMapRevealScope = "gm-secret" | "public" | "party" | "members";
export type GmWorldMapExplorationStatus = "unexplored" | "discovered" | "visited";
export type GmWorldMapRouteTravelType =
  | "road"
  | "trail"
  | "river"
  | "sea"
  | "air"
  | "underground"
  | "wilderness"
  | "portal";
export type GmWorldMapRouteStatus = "draft" | "planned" | "active" | "completed";
export type GmWorldMapJourneyEventKind =
  | "departure"
  | "arrival"
  | "camp"
  | "encounter"
  | "event"
  | "discovery"
  | "party_move"
  | "note";

export interface GmWorldMapPoint {
  x: number;
  y: number;
}

export const WORLD_MAP_SCALE_LABELS: Record<GmWorldMapScale, string> = {
  world: "Mapa-múndi / Continente",
  region: "Região (Submapa)",
  city: "Cidade / Assentamento (Submapa)",
  dungeon: "Masmorra / Ruína (Submapa)",
};

export const WORLD_MAP_REVEAL_SCOPE_LABELS: Record<GmWorldMapRevealScope, string> = {
  "gm-secret": "Oculto (Só Mestre)",
  public: "Público (todos na campanha)",
  party: "Descoberto pelo grupo",
  members: "Descoberto por membros específicos",
};

export const WORLD_MAP_EXPLORATION_LABELS: Record<GmWorldMapExplorationStatus, string> = {
  unexplored: "Inexplorado",
  discovered: "Descoberto",
  visited: "Visitado",
};

export const WORLD_MAP_ROUTE_TRAVEL_META: Record<
  GmWorldMapRouteTravelType,
  { label: string; dashArray: string; defaultColor: string }
> = {
  road: { label: "Estrada", dashArray: "", defaultColor: "#e0a958" },
  trail: { label: "Trilha / Caminho", dashArray: "8 6", defaultColor: "#d6b37c" },
  river: { label: "Rio / Navegação fluvial", dashArray: "10 4 2 4", defaultColor: "#38bdf8" },
  sea: { label: "Rota marítima", dashArray: "6 6", defaultColor: "#0ea5e9" },
  air: { label: "Rota aérea / Cidadela", dashArray: "3 6", defaultColor: "#67e8f9" },
  underground: { label: "Passagem subterrânea", dashArray: "4 4", defaultColor: "#c084fc" },
  wilderness: { label: "Ermos / Sem estrada", dashArray: "2 6", defaultColor: "#a3e635" },
  portal: { label: "Portal / Travessia arcana", dashArray: "2 4 8 4", defaultColor: "#e879f9" },
};

export const WORLD_MAP_ROUTE_STATUS_LABELS: Record<GmWorldMapRouteStatus, string> = {
  draft: "Rascunho (Só GM)",
  planned: "Planejada",
  active: "Em viagem",
  completed: "Concluída",
};

export const WORLD_MAP_JOURNEY_KIND_META: Record<
  GmWorldMapJourneyEventKind,
  { label: string; glyph: string }
> = {
  departure: { label: "Partida", glyph: "⚑" },
  arrival: { label: "Chegada", glyph: "★" },
  camp: { label: "Acampamento", glyph: "⛺" },
  encounter: { label: "Encontro preparado", glyph: "⚔" },
  event: { label: "Evento na estrada", glyph: "✦" },
  discovery: { label: "Descoberta", glyph: "◈" },
  party_move: { label: "Parada do grupo", glyph: "❖" },
  note: { label: "Registro de diário", glyph: "✎" },
};

export type GmWorldMapPinStyle =
  | "capital"
  | "city"
  | "village"
  | "region"
  | "ruin"
  | "floating"
  | "volcano"
  | "swamp"
  | "forest"
  | "island"
  | "port"
  | "landmark"
  | "secret";

export interface GmWorldMapPinStyleMeta {
  label: string;
  shortGlyph: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  priority: number;
}

export const WORLD_MAP_PIN_STYLE_META: Record<GmWorldMapPinStyle, GmWorldMapPinStyleMeta> = {
  capital: {
    label: "Capital / Cidadela",
    shortGlyph: "★",
    accentBg: "#7c2d12",
    accentBorder: "#f5c469",
    accentText: "#fef3c7",
    priority: 100,
  },
  floating: {
    label: "Cidade Flutuante",
    shortGlyph: "❖",
    accentBg: "#0f3d4c",
    accentBorder: "#67e8f9",
    accentText: "#cffafe",
    priority: 95,
  },
  city: {
    label: "Cidade",
    shortGlyph: "◆",
    accentBg: "#4a2511",
    accentBorder: "#e0a958",
    accentText: "#fde68a",
    priority: 85,
  },
  volcano: {
    label: "Região Vulcânica / Forja",
    shortGlyph: "▲",
    accentBg: "#6b1d15",
    accentBorder: "#fb923c",
    accentText: "#ffedd5",
    priority: 80,
  },
  ruin: {
    label: "Ruínas / Masmorra",
    shortGlyph: "⛨",
    accentBg: "#3b2338",
    accentBorder: "#d8b4fe",
    accentText: "#f3e8ff",
    priority: 75,
  },
  region: {
    label: "Região / Território",
    shortGlyph: "◈",
    accentBg: "#2e241b",
    accentBorder: "#c9a675",
    accentText: "#f5e6cf",
    priority: 70,
  },
  forest: {
    label: "Floresta / Bosque",
    shortGlyph: "♣",
    accentBg: "#1b3a24",
    accentBorder: "#86efac",
    accentText: "#dcfce7",
    priority: 65,
  },
  swamp: {
    label: "Pântano / Brejo",
    shortGlyph: "≈",
    accentBg: "#253429",
    accentBorder: "#a3e635",
    accentText: "#ecfccb",
    priority: 65,
  },
  island: {
    label: "Ilha / Arquipélago",
    shortGlyph: "◎",
    accentBg: "#133544",
    accentBorder: "#7dd3fc",
    accentText: "#e0f2fe",
    priority: 60,
  },
  port: {
    label: "Porto / Costa",
    shortGlyph: "⚓",
    accentBg: "#173042",
    accentBorder: "#93c5fd",
    accentText: "#dbeafe",
    priority: 60,
  },
  village: {
    label: "Vilarejo / Assentamento",
    shortGlyph: "●",
    accentBg: "#3d2a1c",
    accentBorder: "#d4a054",
    accentText: "#f3e6d0",
    priority: 55,
  },
  landmark: {
    label: "Marco / Ponto de Interesse",
    shortGlyph: "✦",
    accentBg: "#352619",
    accentBorder: "#eab308",
    accentText: "#fef9c3",
    priority: 50,
  },
  secret: {
    label: "Local Secreto (GM)",
    shortGlyph: "◈",
    accentBg: "#3b1754",
    accentBorder: "#c084fc",
    accentText: "#f3e8ff",
    priority: 40,
  },
};

export interface GmWorldMapPin {
  id: string;
  campaignId: string;
  worldMapId: string;
  locationId: string | null;
  linkedMapId: string | null;
  linkedMapVisibleToPlayers?: boolean;
  linkedChapterIds?: string[];
  linkedAssetIds?: string[];
  linkedEncounterIds?: string[];
  childWorldMapId?: string | null;
  x: number;
  y: number;
  labelOverride: string | null;
  pinStyle: GmWorldMapPinStyle;
  visibility: GmContentVisibility;
  revealScope?: GmWorldMapRevealScope;
  revealedToUserIds?: string[];
  explorationStatus?: GmWorldMapExplorationStatus;
  revealRadius?: number;
  discoveredAt?: string | null;
  visitedAt?: string | null;
  anchorStatus: GmWorldMapAnchorStatus;
  notes?: string;
  revision: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GmWorldMapRoute {
  id: string;
  campaignId: string;
  worldMapId: string;
  name: string;
  fromPinId: string | null;
  toPinId: string | null;
  waypoints: GmWorldMapPoint[];
  distanceValue: number | null;
  distanceUnit: string;
  durationDays: number | null;
  travelType: GmWorldMapRouteTravelType;
  status: GmWorldMapRouteStatus;
  visibility: GmContentVisibility;
  revealScope: GmWorldMapRevealScope;
  revealedToUserIds: string[];
  color: string;
  publicNotes: string;
  privateHazards?: string;
  privateNotes?: string;
  isCurrentRoute: boolean;
  revision: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GmWorldMapPartyState {
  worldMapId: string;
  campaignId: string;
  x: number;
  y: number;
  currentPinId: string | null;
  activeRouteId: string | null;
  label: string;
  statusNote: string;
  visibility: GmContentVisibility;
  revision: number;
  updatedAt: string;
}

export interface GmWorldMapJourneyEvent {
  id: string;
  campaignId: string;
  worldMapId: string;
  routeId: string | null;
  pinId: string | null;
  chapterId: string | null;
  encounterId?: string | null;
  kind: GmWorldMapJourneyEventKind;
  title: string;
  dayLabel: string;
  publicSummary: string;
  privateNotes?: string;
  x: number | null;
  y: number | null;
  visibility: GmContentVisibility;
  revealScope: GmWorldMapRevealScope;
  revealedToUserIds: string[];
  sortOrder: number;
  occurredAt: string;
  revision: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GmWorldMapVersionSummary {
  id: string;
  campaignId: string;
  name: string;
  description: string;
  assetId: string;
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  status: GmWorldMapStatus;
  visibility: GmContentVisibility;
  mapScale?: GmWorldMapScale;
  parentPinId?: string | null;
  fogEnabled?: boolean;
  version: number;
  revision: number;
  needsAnchorReview: boolean;
  previousVersionId: string | null;
  pinCount: number;
  publicPinCount: number;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GmWorldMapDetail extends GmWorldMapVersionSummary {
  pins: GmWorldMapPin[];
  routes?: GmWorldMapRoute[];
  partyState?: GmWorldMapPartyState | null;
  journeyEvents?: GmWorldMapJourneyEvent[];
}

export interface GmWorldMapChapterSummary {
  id: string;
  chapterNumber: number;
  title: string;
  status: "not_started" | "in_progress" | "completed";
  visibility: GmContentVisibility;
  objective: string;
  approxDateLabel: string;
  sceneLocationIds: string[];
}

export interface GmWorldMapMemberOption {
  userId: string;
  alias: string;
  role: "gm" | "player";
}

export interface GmWorldMapAssetOption {
  id: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  kind: string;
  visibility: GmContentVisibility;
  createdAt: string;
}

export interface GmWorldMapTacticalOption {
  id: string;
  title: string;
  category: string;
  status: string;
}

export interface GmWorldMapEncounterOption {
  id: string;
  title: string;
  draftRevision: number;
  publishedVersion: number;
  unitCount: number;
}

export interface GmWorldMapPayload {
  role: "gm" | "player";
  viewerUserId?: string;
  campaignTitle: string;
  activeMap: GmWorldMapDetail | null;
  versions: GmWorldMapVersionSummary[];
  locations: GmLocation[];
  npcs: GmNpc[];
  chapters?: GmWorldMapChapterSummary[];
  members?: GmWorldMapMemberOption[];
  tacticalMaps: GmWorldMapTacticalOption[];
  encounters?: GmWorldMapEncounterOption[];
  availableAssets: GmWorldMapAssetOption[];
  pinAssets?: GmWorldMapAssetOption[];
  r2Configured: boolean;
  pilotArtAvailable: boolean;
  pilotArtInfo: { width: number; height: number; filename: string } | null;
}

export interface WorldMapImportCandidate {
  tempId: string;
  name: string;
  kind: GmLocationKind;
  pinStyle: GmWorldMapPinStyle;
  x: number;
  y: number;
  notes?: string;
}

export interface WorldMapImportPreviewItem extends WorldMapImportCandidate {
  matchStatus: "new" | "existing_location" | "possible_duplicate";
  existingLocationId: string | null;
  existingLocationName: string | null;
  alreadyPinnedOnMap: boolean;
  suggestedResolution: "create_and_pin" | "link_existing_and_pin" | "skip";
}

export interface WorldMapImportPreviewResult {
  worldMapId: string;
  items: WorldMapImportPreviewItem[];
  summary: {
    total: number;
    newLocations: number;
    existingMatches: number;
    possibleDuplicates: number;
    alreadyPinned: number;
  };
}

// =========================================================================
// Zod Schemas
// =========================================================================

export const normalizedCoordSchema = z
  .number()
  .refine((v) => Number.isFinite(v), { message: "Coordenada deve ser um número finito." })
  .min(0, "Coordenada deve estar entre 0 e 1.")
  .max(1, "Coordenada deve estar entre 0 e 1.");

export const worldMapPinStyleSchema = z.enum([
  "capital",
  "city",
  "village",
  "region",
  "ruin",
  "floating",
  "volcano",
  "swamp",
  "forest",
  "island",
  "port",
  "landmark",
  "secret",
]);

export const worldMapAnchorStatusSchema = z.enum(["confirmed", "needs-review"]);
export const worldMapScaleSchema = z.enum(["world", "region", "city", "dungeon"]);
export const worldMapRevealScopeSchema = z.enum(["gm-secret", "public", "party", "members"]);
export const worldMapExplorationStatusSchema = z.enum([
  "unexplored",
  "discovered",
  "visited",
]);
export const worldMapRouteTravelTypeSchema = z.enum([
  "road",
  "trail",
  "river",
  "sea",
  "air",
  "underground",
  "wilderness",
  "portal",
]);
export const worldMapRouteStatusSchema = z.enum(["draft", "planned", "active", "completed"]);
export const worldMapJourneyEventKindSchema = z.enum([
  "departure",
  "arrival",
  "camp",
  "encounter",
  "event",
  "discovery",
  "party_move",
  "note",
]);
export const worldMapPointSchema = z.object({
  x: normalizedCoordSchema,
  y: normalizedCoordSchema,
});
export const worldMapRevealRadiusSchema = z
  .number()
  .refine((v) => Number.isFinite(v), { message: "Raio de revelação inválido." })
  .min(0.03)
  .max(0.45);
const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Informe uma cor hexadecimal (#RRGGBB).");

export const worldMapCreateSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("asset"),
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(2000).default(""),
    assetId: z.uuid(),
    imageWidth: z.number().int().min(64).max(16384).optional(),
    imageHeight: z.number().int().min(64).max(16384).optional(),
    mapScale: worldMapScaleSchema.default("world"),
    parentPinId: z.uuid().nullable().optional(),
  }),
  z.object({
    mode: z.literal("pilot-elathar"),
    name: z.string().trim().min(2).max(120).default("Atlas de Elathar (Rascunho)"),
    description: z.string().trim().max(2000).default(""),
    mapScale: worldMapScaleSchema.default("world"),
    parentPinId: z.uuid().nullable().optional(),
  }),
]);

export const worldMapPatchSchema = z.object({
  worldMapId: z.uuid(),
  expectedRevision: z.number().int().min(1),
  action: z
    .enum(["update", "publish", "unpublish", "archive", "restore", "swap-asset"])
    .default("update"),
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  assetId: z.uuid().optional(),
  imageWidth: z.number().int().min(64).max(16384).optional(),
  imageHeight: z.number().int().min(64).max(16384).optional(),
  needsAnchorReview: z.boolean().optional(),
  fogEnabled: z.boolean().optional(),
  mapScale: worldMapScaleSchema.optional(),
});

const inlineLocationCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  kind: z
    .enum(["region", "settlement", "dungeon", "landmark", "faction-hq", "other"])
    .default("settlement"),
  visibility: contentVisibilitySchema.default("gm-secret"),
  publicDescription: z.string().max(4000).default(""),
  privateNotes: z.string().max(8000).optional(),
});

export const worldMapPinCreateSchema = z
  .object({
    worldMapId: z.uuid(),
    x: normalizedCoordSchema,
    y: normalizedCoordSchema,
    locationId: z.uuid().nullable().optional(),
    createLocation: inlineLocationCreateSchema.optional(),
    linkedMapId: z.uuid().nullable().optional(),
    linkedMapVisibleToPlayers: z.boolean().default(false),
    linkedChapterIds: z.array(z.uuid()).max(20).default([]),
    linkedAssetIds: z.array(z.uuid()).max(20).default([]),
    linkedEncounterIds: z.array(z.uuid()).max(20).default([]),
    childWorldMapId: z.uuid().nullable().optional(),
    labelOverride: z.string().trim().max(100).nullable().optional(),
    pinStyle: worldMapPinStyleSchema.default("city"),
    visibility: contentVisibilitySchema.default("gm-secret"),
    revealScope: worldMapRevealScopeSchema.optional(),
    revealedToUserIds: z.array(z.string().trim().min(1).max(128)).max(50).optional(),
    explorationStatus: worldMapExplorationStatusSchema.default("unexplored"),
    revealRadius: worldMapRevealRadiusSchema.default(0.12),
    anchorStatus: worldMapAnchorStatusSchema.default("confirmed"),
    notes: z.string().max(4000).optional(),
  })
  .refine((v) => !(v.locationId && v.createLocation), {
    message: "Informe locationId ou createLocation, não ambos.",
    path: ["locationId"],
  });

export const worldMapPinPatchSchema = z.object({
  expectedRevision: z.number().int().min(1),
  x: normalizedCoordSchema.optional(),
  y: normalizedCoordSchema.optional(),
  locationId: z.uuid().nullable().optional(),
  linkedMapId: z.uuid().nullable().optional(),
  linkedMapVisibleToPlayers: z.boolean().optional(),
  linkedChapterIds: z.array(z.uuid()).max(20).optional(),
  linkedAssetIds: z.array(z.uuid()).max(20).optional(),
  linkedEncounterIds: z.array(z.uuid()).max(20).optional(),
  childWorldMapId: z.uuid().nullable().optional(),
  labelOverride: z.string().trim().max(100).nullable().optional(),
  pinStyle: worldMapPinStyleSchema.optional(),
  visibility: contentVisibilitySchema.optional(),
  revealScope: worldMapRevealScopeSchema.optional(),
  revealedToUserIds: z.array(z.string().trim().min(1).max(128)).max(50).optional(),
  explorationStatus: worldMapExplorationStatusSchema.optional(),
  revealRadius: worldMapRevealRadiusSchema.optional(),
  anchorStatus: worldMapAnchorStatusSchema.optional(),
  notes: z.string().max(4000).nullable().optional(),
});

export const worldMapPinRevealSchema = z.object({
  expectedRevision: z.number().int().min(1),
  revealScope: worldMapRevealScopeSchema,
  revealedToUserIds: z.array(z.string().trim().min(1).max(128)).max(50).default([]),
  explorationStatus: worldMapExplorationStatusSchema.optional(),
  revealRadius: worldMapRevealRadiusSchema.optional(),
  alsoPublishLocation: z.boolean().default(false),
  recordDiscoveryEvent: z.boolean().default(false),
  dayLabel: z.string().trim().max(80).default(""),
});

export const worldMapPinRestoreSchema = z.object({
  action: z.literal("restore"),
});

export const worldMapRouteCreateSchema = z.object({
  worldMapId: z.uuid(),
  name: z.string().trim().min(2).max(120),
  fromPinId: z.uuid().nullable().optional(),
  toPinId: z.uuid().nullable().optional(),
  waypoints: z
    .array(worldMapPointSchema)
    .min(2, "Uma rota precisa de ao menos 2 pontos no mapa.")
    .max(60),
  distanceValue: z
    .number()
    .refine((v) => Number.isFinite(v) && v >= 0 && v <= 100000, {
      message: "Distância fictícia deve ser um número entre 0 e 100000.",
    })
    .nullable()
    .optional(),
  distanceUnit: z.string().trim().max(40).default(""),
  durationDays: z
    .number()
    .refine((v) => Number.isFinite(v) && v >= 0 && v <= 3650, {
      message: "Duração em dias deve estar entre 0 e 3650.",
    })
    .nullable()
    .optional(),
  travelType: worldMapRouteTravelTypeSchema.default("road"),
  status: worldMapRouteStatusSchema.default("draft"),
  visibility: contentVisibilitySchema.default("gm-secret"),
  revealScope: worldMapRevealScopeSchema.optional(),
  revealedToUserIds: z.array(z.string().trim().min(1).max(128)).max(50).default([]),
  color: hexColorSchema.optional(),
  publicNotes: z.string().max(4000).default(""),
  privateHazards: z.string().max(4000).nullable().optional(),
  privateNotes: z.string().max(4000).nullable().optional(),
  isCurrentRoute: z.boolean().default(false),
});

export const worldMapRoutePatchSchema = z.object({
  expectedRevision: z.number().int().min(1),
  name: z.string().trim().min(2).max(120).optional(),
  fromPinId: z.uuid().nullable().optional(),
  toPinId: z.uuid().nullable().optional(),
  waypoints: z.array(worldMapPointSchema).min(2).max(60).optional(),
  distanceValue: z
    .number()
    .refine((v) => Number.isFinite(v) && v >= 0 && v <= 100000)
    .nullable()
    .optional(),
  distanceUnit: z.string().trim().max(40).optional(),
  durationDays: z
    .number()
    .refine((v) => Number.isFinite(v) && v >= 0 && v <= 3650)
    .nullable()
    .optional(),
  travelType: worldMapRouteTravelTypeSchema.optional(),
  status: worldMapRouteStatusSchema.optional(),
  visibility: contentVisibilitySchema.optional(),
  revealScope: worldMapRevealScopeSchema.optional(),
  revealedToUserIds: z.array(z.string().trim().min(1).max(128)).max(50).optional(),
  color: hexColorSchema.optional(),
  publicNotes: z.string().max(4000).optional(),
  privateHazards: z.string().max(4000).nullable().optional(),
  privateNotes: z.string().max(4000).nullable().optional(),
  isCurrentRoute: z.boolean().optional(),
});

export const worldMapPartyStateUpsertSchema = z.object({
  worldMapId: z.uuid(),
  expectedRevision: z.number().int().min(1).optional(),
  x: normalizedCoordSchema,
  y: normalizedCoordSchema,
  currentPinId: z.uuid().nullable().optional(),
  activeRouteId: z.uuid().nullable().optional(),
  label: z.string().trim().min(1).max(80).default("Grupo"),
  statusNote: z.string().trim().max(500).default(""),
  visibility: contentVisibilitySchema.default("public"),
  markPinVisited: z.boolean().default(false),
  recordHistory: z.boolean().default(true),
  historyTitle: z.string().trim().max(120).optional(),
  historyDayLabel: z.string().trim().max(80).default(""),
  historyKind: worldMapJourneyEventKindSchema.default("party_move"),
});

export const worldMapJourneyEventCreateSchema = z.object({
  worldMapId: z.uuid(),
  routeId: z.uuid().nullable().optional(),
  pinId: z.uuid().nullable().optional(),
  chapterId: z.uuid().nullable().optional(),
  encounterId: z.uuid().nullable().optional(),
  kind: worldMapJourneyEventKindSchema.default("event"),
  title: z.string().trim().min(2).max(140),
  dayLabel: z.string().trim().max(80).default(""),
  publicSummary: z.string().max(4000).default(""),
  privateNotes: z.string().max(4000).nullable().optional(),
  x: normalizedCoordSchema.nullable().optional(),
  y: normalizedCoordSchema.nullable().optional(),
  visibility: contentVisibilitySchema.default("gm-secret"),
  revealScope: worldMapRevealScopeSchema.optional(),
  revealedToUserIds: z.array(z.string().trim().min(1).max(128)).max(50).default([]),
  sortOrder: z.number().int().min(0).max(100000).optional(),
  occurredAt: z.iso.datetime().optional(),
});

export const worldMapJourneyEventPatchSchema = z.object({
  expectedRevision: z.number().int().min(1),
  routeId: z.uuid().nullable().optional(),
  pinId: z.uuid().nullable().optional(),
  chapterId: z.uuid().nullable().optional(),
  encounterId: z.uuid().nullable().optional(),
  kind: worldMapJourneyEventKindSchema.optional(),
  title: z.string().trim().min(2).max(140).optional(),
  dayLabel: z.string().trim().max(80).optional(),
  publicSummary: z.string().max(4000).optional(),
  privateNotes: z.string().max(4000).nullable().optional(),
  x: normalizedCoordSchema.nullable().optional(),
  y: normalizedCoordSchema.nullable().optional(),
  visibility: contentVisibilitySchema.optional(),
  revealScope: worldMapRevealScopeSchema.optional(),
  revealedToUserIds: z.array(z.string().trim().min(1).max(128)).max(50).optional(),
  sortOrder: z.number().int().min(0).max(100000).optional(),
  occurredAt: z.iso.datetime().optional(),
});

export const worldMapImportItemSchema = z.object({
  tempId: z.string().trim().min(1).max(64),
  name: z.string().trim().min(2).max(100),
  kind: z
    .enum(["region", "settlement", "dungeon", "landmark", "faction-hq", "other"])
    .default("settlement"),
  pinStyle: worldMapPinStyleSchema.default("city"),
  x: normalizedCoordSchema,
  y: normalizedCoordSchema,
  notes: z.string().max(1000).optional(),
  resolution: z
    .enum(["create_and_pin", "link_existing_and_pin", "skip"])
    .default("create_and_pin"),
  existingLocationId: z.uuid().nullable().optional(),
});

export const worldMapImportRequestSchema = z.object({
  mode: z.enum(["preview", "commit"]),
  worldMapId: z.uuid(),
  preset: z.enum(["elathar-initial-18"]).optional(),
  items: z.array(worldMapImportItemSchema).max(60).optional(),
});

// =========================================================================
// Projeções anti-vazamento (Jogador nunca recebe rascunho nem dados GM)
// =========================================================================

export function resolvePinDisplayLabel(
  pin: Pick<GmWorldMapPin, "labelOverride" | "locationId">,
  locationById: ReadonlyMap<string, Pick<GmLocation, "name">>,
): string {
  const override = pin.labelOverride?.trim();
  if (override) return override;
  if (pin.locationId) {
    const loc = locationById.get(pin.locationId);
    if (loc?.name.trim()) return loc.name.trim();
  }
  return "Ponto sem nome";
}

export interface WorldMapViewerProjectionContext {
  viewerUserId?: string | null;
  permittedTacticalMapIds?: ReadonlySet<string>;
  visibleSubmapIds?: ReadonlySet<string>;
  visibleChapterIds?: ReadonlySet<string>;
  visibleAssetIds?: ReadonlySet<string>;
}

export function resolveEffectiveRevealScope(
  revealScope: GmWorldMapRevealScope | undefined,
  visibility: GmContentVisibility,
): GmWorldMapRevealScope {
  if (revealScope) return revealScope;
  return visibility === "public" ? "public" : "gm-secret";
}

export function isRevealScopeVisibleToViewer(
  revealScope: GmWorldMapRevealScope | undefined,
  visibility: GmContentVisibility,
  revealedToUserIds: readonly string[] | undefined,
  role: "gm" | "player",
  viewerUserId?: string | null,
): boolean {
  if (role === "gm") return true;
  const scope = resolveEffectiveRevealScope(revealScope, visibility);
  if (scope === "gm-secret") return false;
  if (scope === "public") return visibility === "public";
  if (scope === "party") return true;
  if (scope === "members") {
    if (!viewerUserId) return false;
    return Array.isArray(revealedToUserIds) && revealedToUserIds.includes(viewerUserId);
  }
  return false;
}

export function normalizeVisibilityForRevealScope(
  revealScope: GmWorldMapRevealScope | undefined,
  visibility: GmContentVisibility | undefined,
): { revealScope: GmWorldMapRevealScope; visibility: GmContentVisibility } {
  if (revealScope) {
    return {
      revealScope,
      visibility: revealScope === "gm-secret" ? "gm-secret" : "public",
    };
  }
  const vis = visibility ?? "gm-secret";
  return {
    revealScope: vis === "public" ? "public" : "gm-secret",
    visibility: vis,
  };
}

export function projectWorldMapPinForViewer(
  pin: GmWorldMapPin,
  locationById: ReadonlyMap<string, Pick<GmLocation, "id" | "visibility" | "archivedAt">>,
  role: "gm" | "player",
  ctx?: WorldMapViewerProjectionContext,
): GmWorldMapPin | null {
  if (role === "gm") return structuredClone(pin);
  if (pin.archivedAt !== null) return null;

  const scope = resolveEffectiveRevealScope(pin.revealScope, pin.visibility);
  if (
    !isRevealScopeVisibleToViewer(
      scope,
      pin.visibility,
      pin.revealedToUserIds,
      "player",
      ctx?.viewerUserId,
    )
  ) {
    return null;
  }

  if (pin.locationId) {
    const loc = locationById.get(pin.locationId);
    if (!loc || loc.archivedAt !== null) {
      return null;
    }
    // Regra anti-vazamento Fatia 1: pin "public" vinculado a local "gm-secret" continua oculto.
    // Somente revelação explícita "party" ou "members" pode exibir descoberta controlada.
    if (scope === "public" && loc.visibility !== "public") {
      return null;
    }
  }

  const permittedLinkedMapId =
    pin.linkedMapId &&
    pin.linkedMapVisibleToPlayers === true &&
    (!ctx?.permittedTacticalMapIds || ctx.permittedTacticalMapIds.has(pin.linkedMapId))
      ? pin.linkedMapId
      : null;

  const visibleChapters = (pin.linkedChapterIds ?? []).filter(
    (id) => !ctx?.visibleChapterIds || ctx.visibleChapterIds.has(id),
  );
  const visibleAssets = (pin.linkedAssetIds ?? []).filter(
    (id) => !ctx?.visibleAssetIds || ctx.visibleAssetIds.has(id),
  );
  const visibleChildSubmapId =
    pin.childWorldMapId &&
    (!ctx?.visibleSubmapIds || ctx.visibleSubmapIds.has(pin.childWorldMapId))
      ? pin.childWorldMapId
      : null;

  return {
    id: pin.id,
    campaignId: pin.campaignId,
    worldMapId: pin.worldMapId,
    locationId: pin.locationId,
    linkedMapId: permittedLinkedMapId,
    linkedMapVisibleToPlayers: permittedLinkedMapId !== null,
    linkedChapterIds: visibleChapters,
    linkedAssetIds: visibleAssets,
    childWorldMapId: visibleChildSubmapId,
    x: pin.x,
    y: pin.y,
    labelOverride: pin.labelOverride,
    pinStyle: pin.pinStyle === "secret" ? "landmark" : pin.pinStyle,
    visibility: "public",
    revealScope: scope,
    revealedToUserIds: [],
    explorationStatus: pin.explorationStatus ?? "unexplored",
    revealRadius: pin.revealRadius ?? 0.12,
    discoveredAt: pin.discoveredAt ?? null,
    visitedAt: pin.visitedAt ?? null,
    anchorStatus: "confirmed",
    revision: pin.revision,
    archivedAt: null,
    createdAt: pin.createdAt,
    updatedAt: pin.updatedAt,
  };
}

export function projectWorldMapRouteForViewer(
  route: GmWorldMapRoute,
  role: "gm" | "player",
  visiblePinIds: ReadonlySet<string>,
  viewerUserId?: string | null,
): GmWorldMapRoute | null {
  if (role === "gm") return structuredClone(route);
  if (route.archivedAt !== null || route.status === "draft") return null;
  if (
    !isRevealScopeVisibleToViewer(
      route.revealScope,
      route.visibility,
      route.revealedToUserIds,
      "player",
      viewerUserId,
    )
  ) {
    return null;
  }

  return {
    id: route.id,
    campaignId: route.campaignId,
    worldMapId: route.worldMapId,
    name: route.name,
    fromPinId: route.fromPinId && visiblePinIds.has(route.fromPinId) ? route.fromPinId : null,
    toPinId: route.toPinId && visiblePinIds.has(route.toPinId) ? route.toPinId : null,
    waypoints: route.waypoints.map((pt) => ({ x: pt.x, y: pt.y })),
    distanceValue: route.distanceValue,
    distanceUnit: route.distanceUnit,
    durationDays: route.durationDays,
    travelType: route.travelType,
    status: route.status,
    visibility: "public",
    revealScope: route.revealScope,
    revealedToUserIds: [],
    color: route.color,
    publicNotes: route.publicNotes,
    isCurrentRoute: route.isCurrentRoute,
    revision: route.revision,
    archivedAt: null,
    createdAt: route.createdAt,
    updatedAt: route.updatedAt,
  };
}

export function projectWorldMapPartyStateForViewer(
  partyState: GmWorldMapPartyState | null | undefined,
  role: "gm" | "player",
  visiblePinIds: ReadonlySet<string>,
  visibleRouteIds: ReadonlySet<string>,
): GmWorldMapPartyState | null {
  if (!partyState) return null;
  if (role === "gm") return structuredClone(partyState);
  if (partyState.visibility !== "public") return null;

  return {
    worldMapId: partyState.worldMapId,
    campaignId: partyState.campaignId,
    x: partyState.x,
    y: partyState.y,
    currentPinId:
      partyState.currentPinId && visiblePinIds.has(partyState.currentPinId)
        ? partyState.currentPinId
        : null,
    activeRouteId:
      partyState.activeRouteId && visibleRouteIds.has(partyState.activeRouteId)
        ? partyState.activeRouteId
        : null,
    label: partyState.label,
    statusNote: partyState.statusNote,
    visibility: "public",
    revision: partyState.revision,
    updatedAt: partyState.updatedAt,
  };
}

export function projectWorldMapJourneyEventForViewer(
  event: GmWorldMapJourneyEvent,
  role: "gm" | "player",
  visiblePinIds: ReadonlySet<string>,
  visibleRouteIds: ReadonlySet<string>,
  visibleChapterIds?: ReadonlySet<string>,
  viewerUserId?: string | null,
): GmWorldMapJourneyEvent | null {
  if (role === "gm") return structuredClone(event);
  if (event.archivedAt !== null) return null;
  if (
    !isRevealScopeVisibleToViewer(
      event.revealScope,
      event.visibility,
      event.revealedToUserIds,
      "player",
      viewerUserId,
    )
  ) {
    return null;
  }

  return {
    id: event.id,
    campaignId: event.campaignId,
    worldMapId: event.worldMapId,
    routeId: event.routeId && visibleRouteIds.has(event.routeId) ? event.routeId : null,
    pinId: event.pinId && visiblePinIds.has(event.pinId) ? event.pinId : null,
    chapterId:
      event.chapterId && (!visibleChapterIds || visibleChapterIds.has(event.chapterId))
        ? event.chapterId
        : null,
    kind: event.kind,
    title: event.title,
    dayLabel: event.dayLabel,
    publicSummary: event.publicSummary,
    x: event.x,
    y: event.y,
    visibility: "public",
    revealScope: event.revealScope,
    revealedToUserIds: [],
    sortOrder: event.sortOrder,
    occurredAt: event.occurredAt,
    revision: event.revision,
    archivedAt: null,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
  };
}

export function projectWorldMapDetailForViewer(
  map: GmWorldMapDetail,
  locationById: ReadonlyMap<string, Pick<GmLocation, "id" | "visibility" | "archivedAt">>,
  role: "gm" | "player",
  ctx?: WorldMapViewerProjectionContext,
): GmWorldMapDetail | null {
  if (role === "gm") return structuredClone(map);
  if (map.archivedAt !== null || map.status !== "published" || map.visibility !== "public") {
    return null;
  }

  const visiblePins = map.pins
    .map((pin) => projectWorldMapPinForViewer(pin, locationById, "player", ctx))
    .filter((pin): pin is GmWorldMapPin => pin !== null);
  const visiblePinIds = new Set(visiblePins.map((p) => p.id));

  const visibleRoutes = (map.routes ?? [])
    .map((r) => projectWorldMapRouteForViewer(r, "player", visiblePinIds, ctx?.viewerUserId))
    .filter((r): r is GmWorldMapRoute => r !== null);
  const visibleRouteIds = new Set(visibleRoutes.map((r) => r.id));

  const visiblePartyState = projectWorldMapPartyStateForViewer(
    map.partyState,
    "player",
    visiblePinIds,
    visibleRouteIds,
  );

  const visibleJourneyEvents = (map.journeyEvents ?? [])
    .map((ev) =>
      projectWorldMapJourneyEventForViewer(
        ev,
        "player",
        visiblePinIds,
        visibleRouteIds,
        ctx?.visibleChapterIds,
        ctx?.viewerUserId,
      ),
    )
    .filter((ev): ev is GmWorldMapJourneyEvent => ev !== null);

  return {
    id: map.id,
    campaignId: map.campaignId,
    name: map.name,
    description: map.description,
    assetId: map.assetId,
    imageUrl: map.imageUrl,
    imageWidth: map.imageWidth,
    imageHeight: map.imageHeight,
    status: "published",
    visibility: "public",
    mapScale: map.mapScale ?? "world",
    parentPinId: null,
    fogEnabled: Boolean(map.fogEnabled),
    version: map.version,
    revision: map.revision,
    needsAnchorReview: false,
    previousVersionId: null,
    pinCount: visiblePins.length,
    publicPinCount: visiblePins.length,
    publishedAt: map.publishedAt,
    archivedAt: null,
    createdAt: map.createdAt,
    updatedAt: map.updatedAt,
    pins: visiblePins,
    routes: visibleRoutes,
    partyState: visiblePartyState,
    journeyEvents: visibleJourneyEvents,
  };
}

export function formatRouteMetricLabel(
  route: Pick<GmWorldMapRoute, "distanceValue" | "distanceUnit" | "durationDays">,
): string {
  const parts: string[] = [];
  if (route.distanceValue !== null && route.distanceValue !== undefined) {
    const unit = route.distanceUnit.trim();
    parts.push(unit ? `${route.distanceValue} ${unit}` : `${route.distanceValue}`);
  }
  if (route.durationDays !== null && route.durationDays !== undefined) {
    parts.push(route.durationDays === 1 ? "1 dia" : `${route.durationDays} dias`);
  }
  return parts.join(" · ");
}

// =========================================================================
// Template opcional (opt-in exclusivo do GM) — 18 locais iniciais de Elathar
// Coordenadas normalizadas aproximadas do legado, sempre marcadas como
// rascunho + needs-review para o mestre posicionar sobre a nova arte.
// =========================================================================

export const ELATHAR_INITIAL_LOCATIONS_TEMPLATE: readonly WorldMapImportCandidate[] = [
  {
    tempId: "elathar-01",
    name: "Pedravale",
    kind: "region",
    pinStyle: "region",
    x: 0.08,
    y: 0.23,
    notes: "Coordenada aproximada do mapa legado — revisar âncora sobre a nova arte.",
  },
  {
    tempId: "elathar-02",
    name: "Thalenor",
    kind: "settlement",
    pinStyle: "city",
    x: 0.16,
    y: 0.32,
    notes: "Coordenada aproximada do mapa legado — revisar âncora sobre a nova arte.",
  },
  {
    tempId: "elathar-03",
    name: "Halwyn",
    kind: "region",
    pinStyle: "region",
    x: 0.08,
    y: 0.45,
    notes: "Coordenada aproximada do mapa legado — revisar âncora sobre a nova arte.",
  },
  {
    tempId: "elathar-04",
    name: "Floresta Merithal",
    kind: "region",
    pinStyle: "forest",
    x: 0.34,
    y: 0.4,
    notes: "Coordenada aproximada do mapa legado — revisar âncora sobre a nova arte.",
  },
  {
    tempId: "elathar-05",
    name: "Tiraan",
    kind: "dungeon",
    pinStyle: "volcano",
    x: 0.4,
    y: 0.23,
    notes: "Cidade/ruínas e forja de Tiraan — revisar âncora sobre a nova arte.",
  },
  {
    tempId: "elathar-06",
    name: "Trakgar",
    kind: "settlement",
    pinStyle: "city",
    x: 0.54,
    y: 0.26,
    notes: "Coordenada aproximada do mapa legado — revisar âncora sobre a nova arte.",
  },
  {
    tempId: "elathar-07",
    name: "Tir Na’khor",
    kind: "dungeon",
    pinStyle: "ruin",
    x: 0.76,
    y: 0.22,
    notes: "Grafia do prólogo (Tir Na’khor) — revisar âncora sobre a nova arte.",
  },
  {
    tempId: "elathar-08",
    name: "Lotharan",
    kind: "settlement",
    pinStyle: "floating",
    x: 0.63,
    y: 0.36,
    notes: "Cidade flutuante (estrada a Neruun) — manter distinta de Lóthamar até confirmação.",
  },
  {
    tempId: "elathar-09",
    name: "Pântano de Neruun",
    kind: "region",
    pinStyle: "swamp",
    x: 0.46,
    y: 0.5,
    notes: "Coordenada aproximada do mapa legado — revisar âncora sobre a nova arte.",
  },
  {
    tempId: "elathar-10",
    name: "Pantano Nubladas",
    kind: "region",
    pinStyle: "swamp",
    x: 0.74,
    y: 0.5,
    notes: "Grafia a revisar com o mestre — revisar âncora sobre a nova arte.",
  },
  {
    tempId: "elathar-11",
    name: "Chifre Quebrado",
    kind: "region",
    pinStyle: "region",
    x: 0.56,
    y: 0.63,
    notes: "Coordenada aproximada do mapa legado — revisar âncora sobre a nova arte.",
  },
  {
    tempId: "elathar-12",
    name: "Galdar",
    kind: "region",
    pinStyle: "region",
    x: 0.25,
    y: 0.68,
    notes: "Coordenada aproximada do mapa legado — revisar âncora sobre a nova arte.",
  },
  {
    tempId: "elathar-13",
    name: "Windfall Grove",
    kind: "settlement",
    pinStyle: "forest",
    x: 0.13,
    y: 0.79,
    notes: "Floresta/assentamento — revisar âncora sobre a nova arte.",
  },
  {
    tempId: "elathar-14",
    name: "Ilha Rasca",
    kind: "region",
    pinStyle: "island",
    x: 0.91,
    y: 0.65,
    notes: "Coordenada aproximada do mapa legado — revisar âncora sobre a nova arte.",
  },
  {
    tempId: "elathar-15",
    name: "Crete ao Mar",
    kind: "region",
    pinStyle: "port",
    x: 0.33,
    y: 0.91,
    notes: "Península — revisar âncora sobre a nova arte.",
  },
  {
    tempId: "elathar-16",
    name: "Leta de Apueses",
    kind: "region",
    pinStyle: "island",
    x: 0.51,
    y: 0.87,
    notes: "Arquipélago — grafia original a revisar.",
  },
  {
    tempId: "elathar-17",
    name: "Iela de Seu",
    kind: "region",
    pinStyle: "island",
    x: 0.69,
    y: 0.9,
    notes: "Ilha — grafia original a revisar.",
  },
  {
    tempId: "elathar-18",
    name: "Kael Torah",
    kind: "region",
    pinStyle: "region",
    x: 0.93,
    y: 0.87,
    notes: "Coordenada aproximada do mapa legado — revisar âncora sobre a nova arte.",
  },
];
