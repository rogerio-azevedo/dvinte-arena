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
  x: number;
  y: number;
  labelOverride: string | null;
  pinStyle: GmWorldMapPinStyle;
  visibility: GmContentVisibility;
  anchorStatus: GmWorldMapAnchorStatus;
  notes?: string;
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

export interface GmWorldMapPayload {
  role: "gm" | "player";
  campaignTitle: string;
  activeMap: GmWorldMapDetail | null;
  versions: GmWorldMapVersionSummary[];
  locations: GmLocation[];
  npcs: GmNpc[];
  tacticalMaps: GmWorldMapTacticalOption[];
  availableAssets: GmWorldMapAssetOption[];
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

export const worldMapCreateSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("asset"),
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(2000).default(""),
    assetId: z.uuid(),
    imageWidth: z.number().int().min(64).max(16384).optional(),
    imageHeight: z.number().int().min(64).max(16384).optional(),
  }),
  z.object({
    mode: z.literal("pilot-elathar"),
    name: z.string().trim().min(2).max(120).default("Atlas de Elathar (Rascunho)"),
    description: z.string().trim().max(2000).default(""),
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
    labelOverride: z.string().trim().max(100).nullable().optional(),
    pinStyle: worldMapPinStyleSchema.default("city"),
    visibility: contentVisibilitySchema.default("gm-secret"),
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
  labelOverride: z.string().trim().max(100).nullable().optional(),
  pinStyle: worldMapPinStyleSchema.optional(),
  visibility: contentVisibilitySchema.optional(),
  anchorStatus: worldMapAnchorStatusSchema.optional(),
  notes: z.string().max(4000).nullable().optional(),
});

export const worldMapPinRestoreSchema = z.object({
  action: z.literal("restore"),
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

export function projectWorldMapPinForViewer(
  pin: GmWorldMapPin,
  locationById: ReadonlyMap<string, Pick<GmLocation, "id" | "visibility" | "archivedAt">>,
  role: "gm" | "player",
): GmWorldMapPin | null {
  if (role === "gm") return structuredClone(pin);
  if (pin.archivedAt !== null || pin.visibility !== "public") return null;

  if (pin.locationId) {
    const loc = locationById.get(pin.locationId);
    if (!loc || loc.archivedAt !== null || loc.visibility !== "public") {
      return null;
    }
  }

  return {
    id: pin.id,
    campaignId: pin.campaignId,
    worldMapId: pin.worldMapId,
    locationId: pin.locationId,
    linkedMapId: null,
    x: pin.x,
    y: pin.y,
    labelOverride: pin.labelOverride,
    pinStyle: pin.pinStyle === "secret" ? "landmark" : pin.pinStyle,
    visibility: "public",
    anchorStatus: "confirmed",
    revision: pin.revision,
    archivedAt: null,
    createdAt: pin.createdAt,
    updatedAt: pin.updatedAt,
  };
}

export function projectWorldMapDetailForViewer(
  map: GmWorldMapDetail,
  locationById: ReadonlyMap<string, Pick<GmLocation, "id" | "visibility" | "archivedAt">>,
  role: "gm" | "player",
): GmWorldMapDetail | null {
  if (role === "gm") return structuredClone(map);
  if (map.archivedAt !== null || map.status !== "published" || map.visibility !== "public") {
    return null;
  }

  const visiblePins = map.pins
    .map((pin) => projectWorldMapPinForViewer(pin, locationById, "player"))
    .filter((pin): pin is GmWorldMapPin => pin !== null);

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
  };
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
