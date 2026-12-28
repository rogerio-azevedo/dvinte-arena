import { z } from "zod";
import { mapRefSchema } from "./schemas";
import type { GmContentVisibility } from "./organizer";
import {
  gmCampaignAbsenceRewardPolicySchema,
  settlementHeroOverrideSchema,
  type GmSettlementDistributionSnapshot,
} from "./session-participation";
import type { GmMapRef } from "./types";

// =========================================================================
// Cenas (gm_scene) — narrativas, exploração, combate, sociais ou interlúdio
// =========================================================================

export type GmSceneKind = "narrative" | "exploration" | "combat" | "social" | "interlude";
export type GmSceneStatus = "draft" | "ready" | "played" | "skipped";

export interface GmSceneClue {
  id: string;
  title: string;
  text: string;
  checkLabel?: string; // ex.: "Procurar CD 15"
  cell?: string; // ex.: "5,4" — quando definido, aparece como marcador 3D clicável na Cena
  revealed: boolean;
}

export interface GmSceneTrap {
  id: string;
  name: string;
  cell?: string; // ex.: "4,5"
  trigger: string;
  detectionDc: number;
  saveOrSkill: string; // ex.: "Reflexos CD 14" ou "Desativar Mecanismo CD 16"
  damageOrEffect: string;
  hidden: boolean;
  triggered: boolean;
  notes?: string;
}

export interface GmSceneCue {
  id: string;
  label: string;
  kind: "read-aloud" | "ambient" | "cue";
  text: string;
}

export interface GmSceneData {
  publicDescription: string;
  gmNotes?: string;
  clues: GmSceneClue[];
  traps: GmSceneTrap[];
  cues: GmSceneCue[];
}

export interface GmScene {
  id: string;
  campaignId: string;
  chapterId: string | null;
  locationId: string | null;
  title: string;
  kind: GmSceneKind;
  sortOrder: number;
  status: GmSceneStatus;
  visibility: GmContentVisibility;
  mapRef: GmMapRef;
  linkedEncounterId: string | null;
  npcIds: string[];
  publicDescription: string;
  gmNotes?: string;
  clues: GmSceneClue[];
  traps: GmSceneTrap[];
  cues: GmSceneCue[];
  revision: number;
  archivedAt: string | null;
  updatedAt: string;
}

export interface GmScenePlayerView {
  id: string;
  campaignId: string;
  chapterId: string | null;
  locationId: string | null;
  title: string;
  kind: GmSceneKind;
  status: GmSceneStatus;
  publicDescription: string;
  clues: Array<{ id: string; title: string; text: string; cell?: string }>;
  traps: Array<{ id: string; name: string; cell?: string; triggered: boolean }>;
  updatedAt: string;
}

// =========================================================================
// Sessão Planejada (gm_session_plan) — GM-only até abrir ao vivo
// =========================================================================

export type GmSessionPlanStatus = "draft" | "ready" | "live" | "closed" | "cancelled";

export interface GmPlanChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface GmProposedRewards {
  xpEach: number;
  goldGpEach: number;
  items: string[];
  notes?: string;
}

export interface GmSessionPlanData {
  previousSummary: string;
  playerRecap: string;
  startingPoint: string;
  sceneIds: string[];
  objectives: string[];
  npcIds: string[];
  clues: string[];
  encounterIds: string[];
  proposedRewards: GmProposedRewards;
  checklist: GmPlanChecklistItem[];
  gmNotes?: string;
}

export interface GmSessionPlan {
  id: string;
  campaignId: string;
  chapterId: string | null;
  title: string;
  scheduledForLabel: string;
  status: GmSessionPlanStatus;
  previousSummary: string;
  playerRecap: string;
  startingPoint: string;
  sceneIds: string[];
  objectives: string[];
  npcIds: string[];
  clues: string[];
  encounterIds: string[];
  proposedRewards: GmProposedRewards;
  checklist: GmPlanChecklistItem[];
  gmNotes?: string;
  linkedSessionId: string | null;
  revision: number;
  archivedAt: string | null;
  updatedAt: string;
}

// =========================================================================
// Recap Versionado Pós-Sessão (gm_session_recap) — sessão fechada imutável
// =========================================================================

export interface GmSessionRecap {
  id: string;
  campaignId: string;
  sessionId: string;
  version: number;
  summaryPublic: string;
  gmNotes?: string;
  decisions: string[];
  worldChanges: string[];
  nextSessionHook: string;
  chapterId: string | null;
  createdAt: string;
}

export interface GmSessionRecapPlayerView {
  id: string;
  sessionId: string;
  version: number;
  summaryPublic: string;
  decisions: string[];
  worldChanges: string[];
  nextSessionHook: string;
  createdAt: string;
}

// =========================================================================
// Recompensa / Settlement Idempotente (gm_settlement)
// =========================================================================

export interface GmSettlement {
  id: string;
  campaignId: string;
  sessionId: string;
  settlementKey: string;
  xpEach: number;
  goldGpEach: number;
  items: string[];
  notes: string;
  appliedToHeroIds: string[];
  distribution?: GmSettlementDistributionSnapshot | null;
  createdAt: string;
}

// =========================================================================
// Zod Schemas
// =========================================================================

const visibilitySchema = z.enum(["public", "gm-secret"]);
const cellKeySchema = z.string().regex(/^\d+,\d+$/, "Célula deve estar no formato x,y");

export const sceneClueSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(120),
  text: z.string().trim().min(1).max(1500),
  checkLabel: z.string().trim().max(120).optional(),
  cell: cellKeySchema.optional(),
  revealed: z.boolean().default(false),
});

export const sceneTrapSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(120),
  cell: cellKeySchema.optional(),
  trigger: z.string().trim().min(1).max(300),
  detectionDc: z.number().int().min(0).max(40).default(15),
  saveOrSkill: z.string().trim().min(1).max(160),
  damageOrEffect: z.string().trim().min(1).max(400),
  hidden: z.boolean().default(true),
  triggered: z.boolean().default(false),
  notes: z.string().max(1000).optional(),
});

export const sceneCueSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(100),
  kind: z.enum(["read-aloud", "ambient", "cue"]).default("read-aloud"),
  text: z.string().trim().min(1).max(2000),
});

export const sceneCreateSchema = z.object({
  title: z.string().trim().min(2).max(120),
  kind: z.enum(["narrative", "exploration", "combat", "social", "interlude"]).default("exploration"),
  chapterId: z.uuid().nullable().optional(),
  locationId: z.uuid().nullable().optional(),
  sortOrder: z.number().int().min(0).max(999).default(0),
  status: z.enum(["draft", "ready", "played", "skipped"]).default("draft"),
  visibility: visibilitySchema.default("gm-secret"),
  mapRef: mapRefSchema.default({
    kind: "blank",
    mode: "theater",
    title: "Espaço livre (sem mapa)",
  }),
  linkedEncounterId: z.uuid().nullable().optional(),
  npcIds: z.array(z.uuid()).max(40).default([]),
  publicDescription: z.string().max(4000).default(""),
  gmNotes: z.string().max(6000).optional(),
  clues: z.array(sceneClueSchema).max(30).default([]),
  traps: z.array(sceneTrapSchema).max(20).default([]),
  cues: z.array(sceneCueSchema).max(20).default([]),
});

export const scenePatchSchema = sceneCreateSchema.partial().extend({
  expectedRevision: z.number().int().min(1).optional(),
});

export const proposedRewardsSchema = z.object({
  xpEach: z.number().int().min(0).max(100_000).default(0),
  goldGpEach: z.number().int().min(0).max(1_000_000).default(0),
  items: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  notes: z.string().max(1000).optional(),
});

export const checklistItemSchema = z.object({
  id: z.string().trim().min(1).max(80),
  text: z.string().trim().min(1).max(240),
  done: z.boolean().default(false),
});

export const sessionPlanCreateSchema = z.object({
  title: z.string().trim().min(2).max(140),
  scheduledForLabel: z.string().trim().max(120).default(""),
  chapterId: z.uuid().nullable().optional(),
  status: z.enum(["draft", "ready", "live", "closed", "cancelled"]).default("draft"),
  previousSummary: z.string().max(4000).default(""),
  playerRecap: z.string().max(4000).default(""),
  startingPoint: z.string().max(1000).default(""),
  sceneIds: z.array(z.uuid()).max(40).default([]),
  objectives: z.array(z.string().trim().min(1).max(240)).max(20).default([]),
  npcIds: z.array(z.uuid()).max(40).default([]),
  clues: z.array(z.string().trim().min(1).max(400)).max(30).default([]),
  encounterIds: z.array(z.uuid()).max(20).default([]),
  proposedRewards: proposedRewardsSchema.default({
    xpEach: 0,
    goldGpEach: 0,
    items: [],
  }),
  checklist: z.array(checklistItemSchema).max(30).default([]),
  gmNotes: z.string().max(6000).optional(),
});

export const sessionPlanPatchSchema = sessionPlanCreateSchema.partial().extend({
  expectedRevision: z.number().int().min(1).optional(),
});

export const sessionRecapCreateSchema = z.object({
  summaryPublic: z.string().trim().min(1).max(8000),
  gmNotes: z.string().max(8000).optional(),
  decisions: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
  worldChanges: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
  nextSessionHook: z.string().max(1000).default(""),
  chapterId: z.uuid().nullable().optional(),
  markChapterStatus: z.enum(["not_started", "in_progress", "completed"]).optional(),
  updateWhereWeAre: z.string().trim().max(600).optional(),
  updateNextSessionNote: z.string().trim().max(300).optional(),
});

export const sessionSettlementCreateSchema = z.object({
  settlementKey: z.string().trim().min(4).max(120),
  xpEach: z.number().int().min(0).max(100_000).default(0),
  goldGpEach: z.number().int().min(0).max(1_000_000).default(0),
  items: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  canonicalItemIds: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  notes: z.string().max(1000).default(""),
  heroIds: z.array(z.uuid()).max(20).optional(),
  policyOverride: gmCampaignAbsenceRewardPolicySchema.optional(),
  heroOverrides: z.array(settlementHeroOverrideSchema).max(20).optional(),
});

// =========================================================================
// Projeções estritas anti-vazamento (allowlist)
// =========================================================================

export function projectSceneForPlayer(scene: GmScene): GmScenePlayerView | null {
  if (scene.archivedAt || scene.visibility !== "public") return null;
  return {
    id: scene.id,
    campaignId: scene.campaignId,
    chapterId: scene.chapterId,
    locationId: scene.locationId,
    title: scene.title,
    kind: scene.kind,
    status: scene.status,
    publicDescription: scene.publicDescription,
    clues: scene.clues
      .filter((c) => c.revealed)
      .map((c) => ({ id: c.id, title: c.title, text: c.text })),
    traps: scene.traps
      .filter((t) => !t.hidden)
      .map((t) => ({
        id: t.id,
        name: t.name,
        ...(t.cell ? { cell: t.cell } : {}),
        triggered: t.triggered,
      })),
    updatedAt: scene.updatedAt,
  };
}

export function projectRecapForPlayer(recap: GmSessionRecap): GmSessionRecapPlayerView {
  return {
    id: recap.id,
    sessionId: recap.sessionId,
    version: recap.version,
    summaryPublic: recap.summaryPublic,
    decisions: [...recap.decisions],
    worldChanges: [...recap.worldChanges],
    nextSessionHook: recap.nextSessionHook,
    createdAt: recap.createdAt,
  };
}
