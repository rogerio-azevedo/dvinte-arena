import { z } from "zod";
import type { CharacterBuild, HeroVitals } from "@/lib/rules/types";

export const GM_ORGANIZER_SCHEMA_VERSION = 1 as const;

export type GmCampaignMode = "fresh" | "resumed";
export type GmProgressionMethod = "xp" | "milestone" | "hybrid";
export type GmContentVisibility = "public" | "gm-secret";
export type GmChapterStatus = "not_started" | "in_progress" | "completed";
export type GmLocationKind =
  | "region"
  | "settlement"
  | "dungeon"
  | "landmark"
  | "faction-hq"
  | "other";
export type GmNpcAttitude =
  | "ally"
  | "friendly"
  | "neutral"
  | "suspicious"
  | "hostile"
  | "unknown";
export type GmNpcStatus = "alive" | "missing" | "dead" | "unknown";
export type GmEntryKind =
  | "past_session"
  | "prologue"
  | "recap"
  | "lore"
  | "handout"
  | "imported_note";
export type GmEntrySourceFormat = "manual" | "markdown" | "text" | "json";

export interface GmNarrativeHook {
  id: string;
  text: string;
  resolved: boolean;
  visibility: GmContentVisibility;
}

export interface GmChapterBranch {
  id: string;
  label: string;
  condition?: string;
  notes?: string;
}

export interface GmChapterData {
  schemaVersion: 1;
  objective: string;
  publicNotes: string;
  privateNotes?: string;
  approxDateLabel: string;
  recap: string;
  completedObjectives: string[];
  branches: GmChapterBranch[];
  hooks: GmNarrativeHook[];
  linkedEncounterIds: string[];
  endingNote?: string;
}

export interface GmCampaignProfile {
  campaignId: string;
  mode: GmCampaignMode;
  worldName: string;
  premisePrivate?: string;
  rulesVariant: string;
  progressionMethod: GmProgressionMethod;
  startingLevel: number;
  currentChapterId: string | null;
  currentWhereWeAre: string;
  nextSessionNote: string;
  narrativePending: GmNarrativeHook[];
  revision: number;
  updatedAt: string;
}

export interface GmChapter {
  id: string;
  campaignId: string;
  chapterNumber: number;
  sortOrder: number;
  title: string;
  status: GmChapterStatus;
  visibility: GmContentVisibility;
  objective: string;
  publicNotes: string;
  privateNotes?: string;
  approxDateLabel: string;
  recap: string;
  completedObjectives: string[];
  branches: GmChapterBranch[];
  hooks: GmNarrativeHook[];
  linkedEncounterIds: string[];
  endingNote?: string;
  isCurrent: boolean;
  revision: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GmLocation {
  id: string;
  campaignId: string;
  parentLocationId: string | null;
  name: string;
  kind: GmLocationKind;
  visibility: GmContentVisibility;
  publicDescription: string;
  privateNotes?: string;
  tags: string[];
  revision: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GmNpc {
  id: string;
  campaignId: string;
  locationId: string | null;
  creatureId: string | null;
  name: string;
  titleRole: string;
  portraitTokenId?: string;
  portraitAssetId?: string | null;
  portraitUrl?: string | null;
  portraitThumbUrl?: string | null;
  faction: string;
  attitude: GmNpcAttitude;
  status: GmNpcStatus;
  visibility: GmContentVisibility;
  publicDescription: string;
  secrets?: string;
  goals?: string;
  inventoryNotes?: string;
  tags: string[];
  revision: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function npcPortraitUrls(
  campaignId: string,
  portraitAssetId: string | null | undefined,
): { portraitUrl: string; portraitThumbUrl: string } | null {
  if (!portraitAssetId) return null;
  const base = `/api/mesa/${campaignId}/assets/${portraitAssetId}/file`;
  return {
    portraitUrl: base,
    portraitThumbUrl: `${base}?variant=thumb`,
  };
}

export interface GmCampaignEntry {
  id: string;
  campaignId: string;
  chapterId: string | null;
  kind: GmEntryKind;
  title: string;
  approxDateLabel: string;
  visibility: GmContentVisibility;
  body: string;
  privateNotes?: string;
  sourceFormat: GmEntrySourceFormat;
  sourceFilename?: string;
  tags: string[];
  contentHash: string;
  revision: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GmRosterHero {
  id: string;
  campaignId: string;
  name: string;
  playerLabel: string;
  raceId: string;
  classId: string;
  level: number;
  build: CharacterBuild;
  vitals: HeroVitals;
  publicSummary: string;
  privateNotes?: string;
  claimedByUserId: string | null;
  linkedHeroId: string | null;
  revision: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GmCampaignOverview {
  profile: GmCampaignProfile;
  progress: {
    totalChapters: number;
    notStarted: number;
    inProgress: number;
    completed: number;
  };
  currentChapter: {
    id: string;
    chapterNumber: number;
    title: string;
    status: GmChapterStatus;
    objective: string;
    approxDateLabel: string;
  } | null;
  counts: {
    chapters: number;
    locations: number;
    npcs: number;
    entries: number;
    rosterHeroes: number;
    joinedHeroes: number;
    creatures: number;
    encounters: number;
    sessions: number;
  };
  roster: GmRosterHero[];
}

// =========================================================================
// Zod Schemas
// =========================================================================

export const contentVisibilitySchema = z.enum(["public", "gm-secret"]);

export const narrativeHookSchema = z.object({
  id: z.string().trim().min(1).max(80),
  text: z.string().trim().min(1).max(300),
  resolved: z.boolean().default(false),
  visibility: contentVisibilitySchema.default("gm-secret"),
});

export const chapterBranchSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(160),
  condition: z.string().trim().max(240).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const campaignProfilePatchSchema = z.object({
  mode: z.enum(["fresh", "resumed"]).optional(),
  worldName: z.string().trim().max(100).optional(),
  premisePrivate: z.string().max(6000).optional(),
  rulesVariant: z.string().trim().min(1).max(80).optional(),
  progressionMethod: z.enum(["xp", "milestone", "hybrid"]).optional(),
  startingLevel: z.number().int().min(1).max(20).optional(),
  currentChapterId: z.uuid().nullable().optional(),
  currentWhereWeAre: z.string().trim().max(800).optional(),
  nextSessionNote: z.string().trim().max(400).optional(),
  narrativePending: z.array(narrativeHookSchema).max(30).optional(),
  expectedRevision: z.number().int().min(1).optional(),
});

export const chapterCreateSchema = z.object({
  chapterNumber: z.number().int().min(0).max(999).default(1),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  title: z.string().trim().min(2).max(100),
  status: z.enum(["not_started", "in_progress", "completed"]).default("not_started"),
  visibility: contentVisibilitySchema.default("gm-secret"),
  objective: z.string().trim().max(500).default(""),
  publicNotes: z.string().max(8000).default(""),
  privateNotes: z.string().max(12000).optional(),
  approxDateLabel: z.string().trim().max(100).default(""),
  recap: z.string().max(12000).default(""),
  completedObjectives: z.array(z.string().trim().min(1).max(240)).max(40).default([]),
  branches: z.array(chapterBranchSchema).max(20).default([]),
  hooks: z.array(narrativeHookSchema).max(30).default([]),
  linkedEncounterIds: z.array(z.uuid()).max(20).default([]),
  endingNote: z.string().trim().max(1000).optional(),
  markAsCurrent: z.boolean().optional(),
});

export const chapterPatchSchema = chapterCreateSchema.partial().extend({
  expectedRevision: z.number().int().min(1).optional(),
});

export const locationCreateSchema = z.object({
  parentLocationId: z.uuid().nullable().optional(),
  name: z.string().trim().min(2).max(100),
  kind: z
    .enum(["region", "settlement", "dungeon", "landmark", "faction-hq", "other"])
    .default("settlement"),
  visibility: contentVisibilitySchema.default("public"),
  publicDescription: z.string().max(4000).default(""),
  privateNotes: z.string().max(8000).optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).default([]),
});

export const locationPatchSchema = locationCreateSchema.partial().extend({
  expectedRevision: z.number().int().min(1).optional(),
});

const npcBaseShape = {
  locationId: z.uuid().nullable(),
  creatureId: z.uuid().nullable(),
  name: z.string().trim().min(2).max(80),
  titleRole: z.string().trim().max(100),
  portraitTokenId: z.string().trim().max(100),
  portraitAssetId: z.uuid().nullable(),
  faction: z.string().trim().max(80),
  attitude: z.enum(["ally", "friendly", "neutral", "suspicious", "hostile", "unknown"]),
  status: z.enum(["alive", "missing", "dead", "unknown"]),
  visibility: contentVisibilitySchema,
  publicDescription: z.string().max(4000),
  secrets: z.string().max(8000),
  goals: z.string().max(4000),
  inventoryNotes: z.string().max(4000),
  tags: z.array(z.string().trim().min(1).max(32)).max(12),
};

export const npcCreateSchema = z.object({
  locationId: npcBaseShape.locationId.optional(),
  creatureId: npcBaseShape.creatureId.optional(),
  name: npcBaseShape.name,
  titleRole: npcBaseShape.titleRole.default(""),
  portraitTokenId: npcBaseShape.portraitTokenId.optional(),
  portraitAssetId: npcBaseShape.portraitAssetId.optional(),
  faction: npcBaseShape.faction.default(""),
  attitude: npcBaseShape.attitude.default("neutral"),
  status: npcBaseShape.status.default("alive"),
  visibility: npcBaseShape.visibility.default("public"),
  publicDescription: npcBaseShape.publicDescription.default(""),
  secrets: npcBaseShape.secrets.optional(),
  goals: npcBaseShape.goals.optional(),
  inventoryNotes: npcBaseShape.inventoryNotes.optional(),
  tags: npcBaseShape.tags.default([]),
});

export const npcPatchSchema = z.object({
  locationId: npcBaseShape.locationId.optional(),
  creatureId: npcBaseShape.creatureId.optional(),
  name: npcBaseShape.name.optional(),
  titleRole: npcBaseShape.titleRole.optional(),
  portraitTokenId: npcBaseShape.portraitTokenId.optional(),
  portraitAssetId: npcBaseShape.portraitAssetId.optional(),
  faction: npcBaseShape.faction.optional(),
  attitude: npcBaseShape.attitude.optional(),
  status: npcBaseShape.status.optional(),
  visibility: npcBaseShape.visibility.optional(),
  publicDescription: npcBaseShape.publicDescription.optional(),
  secrets: npcBaseShape.secrets.optional(),
  goals: npcBaseShape.goals.optional(),
  inventoryNotes: npcBaseShape.inventoryNotes.optional(),
  tags: npcBaseShape.tags.optional(),
  expectedRevision: z.number().int().min(1).optional(),
});

export const entryCreateSchema = z.object({
  chapterId: z.uuid().nullable().optional(),
  kind: z
    .enum(["past_session", "prologue", "recap", "lore", "handout", "imported_note"])
    .default("recap"),
  title: z.string().trim().min(2).max(120),
  approxDateLabel: z.string().trim().max(80).default(""),
  visibility: contentVisibilitySchema.default("gm-secret"),
  body: z.string().max(40000).default(""),
  privateNotes: z.string().max(12000).optional(),
  sourceFormat: z.enum(["manual", "markdown", "text", "json"]).default("manual"),
  sourceFilename: z.string().trim().max(160).optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(12).default([]),
});

export const entryPatchSchema = entryCreateSchema.partial().extend({
  expectedRevision: z.number().int().min(1).optional(),
});

export const rosterHeroCreateSchema = z.object({
  name: z.string().trim().min(2).max(60),
  playerLabel: z.string().trim().max(40).default(""),
  raceId: z.string().trim().min(1).max(40).default("human"),
  classId: z.string().trim().min(1).max(40).default("fighter"),
  level: z.number().int().min(1).max(20).default(1),
  currentHp: z.number().int().min(-20).max(2000).optional(),
  publicSummary: z.string().trim().max(500).default(""),
  privateNotes: z.string().max(4000).optional(),
  seed: z.number().int().optional(),
});

export const rosterHeroPatchSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  playerLabel: z.string().trim().max(40).optional(),
  raceId: z.string().trim().min(1).max(40).optional(),
  classId: z.string().trim().min(1).max(40).optional(),
  level: z.number().int().min(1).max(20).optional(),
  currentHp: z.number().int().min(-20).max(2000).optional(),
  publicSummary: z.string().trim().max(500).optional(),
  privateNotes: z.string().max(4000).optional(),
  linkedHeroId: z.uuid().nullable().optional(),
  expectedRevision: z.number().int().min(1).optional(),
});

export const organizerEntityActionSchema = z.object({
  action: z.enum(["restore", "set_current"]),
});

// =========================================================================
// Projeções por allowlist anti-vazamento (Jogador nunca vê segredos do GM)
// =========================================================================

export function defaultCampaignProfile(campaignId: string, nowIso: string): GmCampaignProfile {
  return {
    campaignId,
    mode: "fresh",
    worldName: "",
    rulesVariant: "D&D 3.5 SRD",
    progressionMethod: "milestone",
    startingLevel: 1,
    currentChapterId: null,
    currentWhereWeAre: "",
    nextSessionNote: "",
    narrativePending: [],
    revision: 1,
    updatedAt: nowIso,
  };
}

export function projectProfileForViewer(
  profile: GmCampaignProfile,
  role: "gm" | "player",
): GmCampaignProfile {
  if (role === "gm") return structuredClone(profile);
  return {
    campaignId: profile.campaignId,
    mode: profile.mode,
    worldName: profile.worldName,
    rulesVariant: profile.rulesVariant,
    progressionMethod: profile.progressionMethod,
    startingLevel: profile.startingLevel,
    currentChapterId: profile.currentChapterId,
    currentWhereWeAre: profile.currentWhereWeAre,
    nextSessionNote: profile.nextSessionNote,
    narrativePending: profile.narrativePending
      .filter((h) => h.visibility === "public")
      .map((h) => ({ ...h })),
    revision: profile.revision,
    updatedAt: profile.updatedAt,
  };
}

export function projectChapterForViewer(
  chapter: GmChapter,
  role: "gm" | "player",
): GmChapter | null {
  if (role === "gm") return structuredClone(chapter);
  if (chapter.archivedAt !== null || chapter.visibility === "gm-secret") return null;
  return {
    id: chapter.id,
    campaignId: chapter.campaignId,
    chapterNumber: chapter.chapterNumber,
    sortOrder: chapter.sortOrder,
    title: chapter.title,
    status: chapter.status,
    visibility: "public",
    objective: chapter.objective,
    publicNotes: chapter.publicNotes,
    approxDateLabel: chapter.approxDateLabel,
    recap: chapter.recap,
    completedObjectives: [...chapter.completedObjectives],
    branches: [],
    hooks: chapter.hooks
      .filter((h) => h.visibility === "public")
      .map((h) => ({ ...h })),
    linkedEncounterIds: [],
    ...(chapter.endingNote ? { endingNote: chapter.endingNote } : {}),
    isCurrent: chapter.isCurrent,
    revision: chapter.revision,
    archivedAt: null,
    createdAt: chapter.createdAt,
    updatedAt: chapter.updatedAt,
  };
}

export function projectLocationForViewer(
  location: GmLocation,
  role: "gm" | "player",
): GmLocation | null {
  if (role === "gm") return structuredClone(location);
  if (location.archivedAt !== null || location.visibility === "gm-secret") return null;
  return {
    id: location.id,
    campaignId: location.campaignId,
    parentLocationId: location.parentLocationId,
    name: location.name,
    kind: location.kind,
    visibility: "public",
    publicDescription: location.publicDescription,
    tags: [...location.tags],
    revision: location.revision,
    archivedAt: null,
    createdAt: location.createdAt,
    updatedAt: location.updatedAt,
  };
}

export function projectNpcForViewer(
  npc: GmNpc,
  role: "gm" | "player",
): GmNpc | null {
  if (role === "gm") return structuredClone(npc);
  if (npc.archivedAt !== null || npc.visibility === "gm-secret") return null;
  const portraitUrls = npc.portraitAssetId
    ? npcPortraitUrls(npc.campaignId, npc.portraitAssetId)
    : null;
  return {
    id: npc.id,
    campaignId: npc.campaignId,
    locationId: npc.locationId,
    creatureId: null,
    name: npc.name,
    titleRole: npc.titleRole,
    ...(npc.portraitAssetId && portraitUrls
      ? {
          portraitAssetId: npc.portraitAssetId,
          portraitUrl: npc.portraitUrl ?? portraitUrls.portraitUrl,
          portraitThumbUrl: npc.portraitThumbUrl ?? portraitUrls.portraitThumbUrl,
        }
      : {
          portraitAssetId: null,
          portraitUrl: null,
          portraitThumbUrl: null,
        }),
    faction: "",
    attitude: "unknown",
    status: "unknown",
    visibility: "public",
    publicDescription: npc.publicDescription,
    tags: [],
    revision: npc.revision,
    archivedAt: null,
    createdAt: npc.createdAt,
    updatedAt: npc.updatedAt,
  };
}

export function projectEntryForViewer(
  entry: GmCampaignEntry,
  role: "gm" | "player",
): GmCampaignEntry | null {
  if (role === "gm") return structuredClone(entry);
  if (entry.archivedAt !== null || entry.visibility === "gm-secret") return null;
  return {
    id: entry.id,
    campaignId: entry.campaignId,
    chapterId: entry.chapterId,
    kind: entry.kind,
    title: entry.title,
    approxDateLabel: entry.approxDateLabel,
    visibility: "public",
    body: entry.body,
    sourceFormat: entry.sourceFormat,
    ...(entry.sourceFilename ? { sourceFilename: entry.sourceFilename } : {}),
    tags: [...entry.tags],
    contentHash: entry.contentHash,
    revision: entry.revision,
    archivedAt: null,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

export function projectRosterHeroForViewer(
  hero: GmRosterHero,
  role: "gm" | "player",
): GmRosterHero | null {
  if (role === "gm") return structuredClone(hero);
  if (hero.archivedAt !== null) return null;
  return {
    id: hero.id,
    campaignId: hero.campaignId,
    name: hero.name,
    playerLabel: hero.playerLabel,
    raceId: hero.raceId,
    classId: hero.classId,
    level: hero.level,
    build: structuredClone(hero.build),
    vitals: structuredClone(hero.vitals),
    publicSummary: hero.publicSummary,
    claimedByUserId: hero.claimedByUserId,
    linkedHeroId: hero.linkedHeroId,
    revision: hero.revision,
    archivedAt: null,
    createdAt: hero.createdAt,
    updatedAt: hero.updatedAt,
  };
}
