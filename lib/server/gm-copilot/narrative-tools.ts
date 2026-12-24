import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import {
  gmCampaignEntry,
  gmCampaignProfile,
  gmChapter,
  gmLocation,
  gmScene,
  gmSessionPlan,
} from "@/lib/db/schema";
import { foldSearchText } from "@/lib/data/compendium/glossary";
import {
  chapterBranchSchema,
  type GmCampaignEntry,
  type GmChapter,
  type GmLocation,
} from "@/lib/game/gm-campaign/organizer";
import {
  checklistItemSchema,
  proposedRewardsSchema,
  sceneCueSchema,
  type GmScene,
  type GmSessionPlan,
} from "@/lib/game/gm-campaign/prep";
import { hasGmMapPreset } from "@/lib/game/gm-campaign/presets";
import { mapRefSchema } from "@/lib/game/gm-campaign/schemas";
import type { GmMapRef } from "@/lib/game/gm-campaign/types";
import {
  createCampaignChapterTx,
  createCampaignEntryTx,
  createCampaignLocationTx,
  updateCampaignChapterTx,
  updateCampaignEntryTx,
  updateCampaignLocationTx,
} from "@/lib/server/gm-campaign/organizer-store";
import {
  createCampaignSceneTx,
  createSessionPlanTx,
  updateCampaignSceneTx,
  updateSessionPlanTx,
} from "@/lib/server/gm-campaign/prep-store";
import { assertSafeNarrativeString } from "./character-build";
import { getCanonicalAppOrigin } from "./config";
import {
  requireAuthorizedCampaignGrant,
  runAuthorizedIdempotentWriteTx,
  writeCopilotAuditLog,
  type VerifiedMcpPrincipal,
} from "./grants";
import {
  McpDomainValidationError,
  UNTRUSTED_DATA_NOTICE,
  handleToolException,
  hashPayload,
  idempotencyKeySchema,
  sanitizedErrorResult,
  truncateText,
  type ToolOutcome,
} from "./tools";

// =========================================================================
// Helpers de link profundo e sanitização narrativa
// =========================================================================

export function chapterEditUrl(campaignId: string, chapterId: string) {
  const editUrl = `/mesa/${campaignId}?section=chapters&chapterId=${chapterId}`;
  return { editUrl, absoluteEditUrl: `${getCanonicalAppOrigin()}${editUrl}` };
}

export function locationEditUrl(campaignId: string, locationId: string) {
  const editUrl = `/mesa/${campaignId}?section=world&locationId=${locationId}`;
  return { editUrl, absoluteEditUrl: `${getCanonicalAppOrigin()}${editUrl}` };
}

export function sceneEditUrl(campaignId: string, sceneId: string) {
  const editUrl = `/mesa/${campaignId}?section=maps&view=scenes&sceneId=${sceneId}`;
  return { editUrl, absoluteEditUrl: `${getCanonicalAppOrigin()}${editUrl}` };
}

export function sessionPlanEditUrl(campaignId: string, planId: string) {
  const editUrl = `/mesa/${campaignId}?section=session-prep&planId=${planId}`;
  return { editUrl, absoluteEditUrl: `${getCanonicalAppOrigin()}${editUrl}` };
}

export function entryEditUrl(campaignId: string, entryId: string) {
  const editUrl = `/mesa/${campaignId}?section=journal&entryId=${entryId}`;
  return { editUrl, absoluteEditUrl: `${getCanonicalAppOrigin()}${editUrl}` };
}

function assertSafeTexts(checks: Array<[string, string | null | undefined]>): void {
  for (const [label, value] of checks) {
    if (!value) continue;
    const problem = assertSafeNarrativeString(value, label);
    if (problem) {
      throw new McpDomainValidationError("UNSAFE_TEXT", problem);
    }
  }
}

function assertSafeStringArray(label: string, values: readonly string[] | undefined): void {
  if (!values) return;
  for (let i = 0; i < values.length; i++) {
    const problem = assertSafeNarrativeString(values[i]!, `${label}[${i}]`);
    if (problem) {
      throw new McpDomainValidationError("UNSAFE_TEXT", problem);
    }
  }
}

function assertValidMcpMapRef(mapRef: GmMapRef | undefined): void {
  if (!mapRef) return;
  if (mapRef.kind === "preset" && !hasGmMapPreset(mapRef.presetId)) {
    throw new McpDomainValidationError(
      "INVALID_MAP_PRESET",
      `Preset de mapa "${mapRef.presetId}" não existe no catálogo do DVinte.`,
    );
  }
  if (mapRef.kind === "blank" && mapRef.title) {
    assertSafeTexts([["mapRef.title", mapRef.title]]);
  }
}

function parseCursor(cursor: string | undefined): number {
  if (!cursor) return 0;
  const n = Number.parseInt(cursor, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

// =========================================================================
// Sub-schemas seguros (sem campos de exposição pública/revelação)
// =========================================================================

const mcpChapterHookSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    text: z.string().trim().min(1).max(300),
    resolved: z.boolean().default(false),
  })
  .strict();

const mcpChapterBranchSchema = chapterBranchSchema.strict();

const mcpLocationKindSchema = z.enum([
  "region",
  "settlement",
  "dungeon",
  "landmark",
  "faction-hq",
  "other",
]);

const mcpSceneKindSchema = z.enum([
  "narrative",
  "exploration",
  "combat",
  "social",
  "interlude",
]);

const cellKeySchema = z.string().regex(/^\d+,\d+$/, "Célula deve estar no formato x,y");

const mcpSceneClueSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    title: z.string().trim().min(1).max(120),
    text: z.string().trim().min(1).max(1500),
    checkLabel: z.string().trim().max(120).optional(),
  })
  .strict();

const mcpSceneTrapSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(120),
    cell: cellKeySchema.optional(),
    trigger: z.string().trim().min(1).max(300),
    detectionDc: z.number().int().min(0).max(40).default(15),
    saveOrSkill: z.string().trim().min(1).max(160),
    damageOrEffect: z.string().trim().min(1).max(400),
    notes: z.string().max(1000).optional(),
  })
  .strict();

const mcpSceneCueSchema = sceneCueSchema.strict();

const mcpNoteKindSchema = z.enum([
  "lore",
  "recap",
  "imported_note",
  "handout",
  "prologue",
]);

const mcpTagArraySchema = z.array(z.string().trim().min(1).max(32)).max(12);

// =========================================================================
// Schemas Zod estritos — Leitura (summaries = campaign:read; details = campaign:narrative:read)
// =========================================================================

export const listCampaignChaptersInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    status: z.enum(["not_started", "in_progress", "completed"]).optional(),
    cursor: z.string().regex(/^\d+$/).optional(),
    limit: z.number().int().min(1).max(25).default(15),
  })
  .strict();

export const getCampaignChapterInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    chapterId: z.uuid("chapterId deve ser um UUID válido."),
  })
  .strict();

export const listCampaignLocationsInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    kind: mcpLocationKindSchema.optional(),
    search: z.string().trim().max(80).optional(),
    cursor: z.string().regex(/^\d+$/).optional(),
    limit: z.number().int().min(1).max(25).default(15),
  })
  .strict();

export const getCampaignLocationInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    locationId: z.uuid("locationId deve ser um UUID válido."),
  })
  .strict();

export const listCampaignScenesInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    chapterId: z.uuid("chapterId deve ser um UUID válido.").optional(),
    kind: mcpSceneKindSchema.optional(),
    status: z.enum(["draft", "ready", "played", "skipped"]).optional(),
    cursor: z.string().regex(/^\d+$/).optional(),
    limit: z.number().int().min(1).max(25).default(15),
  })
  .strict();

export const getCampaignSceneInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    sceneId: z.uuid("sceneId deve ser um UUID válido."),
  })
  .strict();

export const listSessionPlansInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    chapterId: z.uuid("chapterId deve ser um UUID válido.").optional(),
    status: z.enum(["draft", "ready", "live", "closed", "cancelled"]).optional(),
    cursor: z.string().regex(/^\d+$/).optional(),
    limit: z.number().int().min(1).max(25).default(15),
  })
  .strict();

export const getSessionPlanInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    planId: z.uuid("planId deve ser um UUID válido."),
  })
  .strict();

export const listCampaignEntriesInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    chapterId: z.uuid("chapterId deve ser um UUID válido.").optional(),
    kind: z
      .enum(["past_session", "prologue", "recap", "lore", "handout", "imported_note"])
      .optional(),
    search: z.string().trim().max(80).optional(),
    cursor: z.string().regex(/^\d+$/).optional(),
    limit: z.number().int().min(1).max(25).default(15),
  })
  .strict();

export const getCampaignEntryInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    entryId: z.uuid("entryId deve ser um UUID válido."),
  })
  .strict();

// =========================================================================
// Schemas Zod estritos — Escrita privada (escopo campaign:narrative:draft)
// Nenhum schema aceita visibility, status publicado, markAsCurrent,
// revealed=true, hidden=false ou triggered=true.
// =========================================================================

export const createChapterDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    idempotencyKey: idempotencyKeySchema,
    chapterNumber: z.number().int().min(0).max(999).default(1),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    title: z.string().trim().min(2).max(100),
    objective: z.string().trim().max(500).default(""),
    publicNotes: z.string().max(8000).default(""),
    privateNotes: z.string().max(12000).optional(),
    approxDateLabel: z.string().trim().max(100).default(""),
    recap: z.string().max(12000).default(""),
    completedObjectives: z.array(z.string().trim().min(1).max(240)).max(40).default([]),
    branches: z.array(mcpChapterBranchSchema).max(20).default([]),
    hooks: z.array(mcpChapterHookSchema).max(30).default([]),
    linkedEncounterIds: z.array(z.uuid()).max(20).default([]),
    endingNote: z.string().trim().max(1000).optional(),
  })
  .strict();

export const reviseChapterDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    chapterId: z.uuid("chapterId deve ser um UUID válido."),
    expectedRevision: z
      .number()
      .int()
      .min(1, "expectedRevision é obrigatório para evitar sobrescrever edições manuais."),
    idempotencyKey: idempotencyKeySchema,
    chapterNumber: z.number().int().min(0).max(999).optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    title: z.string().trim().min(2).max(100).optional(),
    objective: z.string().trim().max(500).optional(),
    publicNotes: z.string().max(8000).optional(),
    privateNotes: z.string().max(12000).optional(),
    approxDateLabel: z.string().trim().max(100).optional(),
    recap: z.string().max(12000).optional(),
    completedObjectives: z.array(z.string().trim().min(1).max(240)).max(40).optional(),
    branches: z.array(mcpChapterBranchSchema).max(20).optional(),
    hooks: z.array(mcpChapterHookSchema).max(30).optional(),
    linkedEncounterIds: z.array(z.uuid()).max(20).optional(),
    endingNote: z.string().trim().max(1000).optional(),
  })
  .strict();

export const createLocationDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    idempotencyKey: idempotencyKeySchema,
    parentLocationId: z.uuid("parentLocationId deve ser um UUID válido.").nullable().optional(),
    name: z.string().trim().min(2).max(100),
    kind: mcpLocationKindSchema.default("settlement"),
    publicDescription: z.string().max(4000).default(""),
    privateNotes: z.string().max(8000).optional(),
    tags: mcpTagArraySchema.default([]),
  })
  .strict();

export const reviseLocationDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    locationId: z.uuid("locationId deve ser um UUID válido."),
    expectedRevision: z
      .number()
      .int()
      .min(1, "expectedRevision é obrigatório para evitar sobrescrever edições manuais."),
    idempotencyKey: idempotencyKeySchema,
    parentLocationId: z.uuid("parentLocationId deve ser um UUID válido.").nullable().optional(),
    name: z.string().trim().min(2).max(100).optional(),
    kind: mcpLocationKindSchema.optional(),
    publicDescription: z.string().max(4000).optional(),
    privateNotes: z.string().max(8000).optional(),
    tags: mcpTagArraySchema.optional(),
  })
  .strict();

export const createSceneDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    idempotencyKey: idempotencyKeySchema,
    title: z.string().trim().min(2).max(120),
    kind: mcpSceneKindSchema.default("exploration"),
    chapterId: z.uuid("chapterId deve ser um UUID válido.").nullable().optional(),
    locationId: z.uuid("locationId deve ser um UUID válido.").nullable().optional(),
    sortOrder: z.number().int().min(0).max(999).default(0),
    mapRef: mapRefSchema.default({
      kind: "blank",
      mode: "theater",
      title: "Espaço livre (sem mapa)",
    }),
    linkedEncounterId: z.uuid("linkedEncounterId deve ser um UUID válido.").nullable().optional(),
    npcIds: z.array(z.uuid()).max(40).default([]),
    publicDescription: z.string().max(4000).default(""),
    gmNotes: z.string().max(6000).optional(),
    clues: z.array(mcpSceneClueSchema).max(30).default([]),
    traps: z.array(mcpSceneTrapSchema).max(20).default([]),
    cues: z.array(mcpSceneCueSchema).max(20).default([]),
  })
  .strict();

export const reviseSceneDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    sceneId: z.uuid("sceneId deve ser um UUID válido."),
    expectedRevision: z
      .number()
      .int()
      .min(1, "expectedRevision é obrigatório para evitar sobrescrever edições manuais."),
    idempotencyKey: idempotencyKeySchema,
    title: z.string().trim().min(2).max(120).optional(),
    kind: mcpSceneKindSchema.optional(),
    chapterId: z.uuid("chapterId deve ser um UUID válido.").nullable().optional(),
    locationId: z.uuid("locationId deve ser um UUID válido.").nullable().optional(),
    sortOrder: z.number().int().min(0).max(999).optional(),
    mapRef: mapRefSchema.optional(),
    linkedEncounterId: z.uuid("linkedEncounterId deve ser um UUID válido.").nullable().optional(),
    npcIds: z.array(z.uuid()).max(40).optional(),
    publicDescription: z.string().max(4000).optional(),
    gmNotes: z.string().max(6000).optional(),
    clues: z.array(mcpSceneClueSchema).max(30).optional(),
    traps: z.array(mcpSceneTrapSchema).max(20).optional(),
    cues: z.array(mcpSceneCueSchema).max(20).optional(),
  })
  .strict();

export const createSessionPlanDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    idempotencyKey: idempotencyKeySchema,
    title: z.string().trim().min(2).max(140),
    scheduledForLabel: z.string().trim().max(120).default(""),
    chapterId: z.uuid("chapterId deve ser um UUID válido.").nullable().optional(),
    previousSummary: z.string().max(4000).default(""),
    playerRecap: z.string().max(4000).default(""),
    startingPoint: z.string().max(1000).default(""),
    sceneIds: z.array(z.uuid()).max(40).default([]),
    objectives: z.array(z.string().trim().min(1).max(240)).max(20).default([]),
    npcIds: z.array(z.uuid()).max(40).default([]),
    clues: z.array(z.string().trim().min(1).max(400)).max(30).default([]),
    encounterIds: z.array(z.uuid()).max(20).default([]),
    proposedRewards: proposedRewardsSchema.strict().default({
      xpEach: 0,
      goldGpEach: 0,
      items: [],
    }),
    checklist: z.array(checklistItemSchema.strict()).max(30).default([]),
    gmNotes: z.string().max(6000).optional(),
  })
  .strict();

export const reviseSessionPlanDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    planId: z.uuid("planId deve ser um UUID válido."),
    expectedRevision: z
      .number()
      .int()
      .min(1, "expectedRevision é obrigatório para evitar sobrescrever edições manuais."),
    idempotencyKey: idempotencyKeySchema,
    title: z.string().trim().min(2).max(140).optional(),
    scheduledForLabel: z.string().trim().max(120).optional(),
    chapterId: z.uuid("chapterId deve ser um UUID válido.").nullable().optional(),
    previousSummary: z.string().max(4000).optional(),
    playerRecap: z.string().max(4000).optional(),
    startingPoint: z.string().max(1000).optional(),
    sceneIds: z.array(z.uuid()).max(40).optional(),
    objectives: z.array(z.string().trim().min(1).max(240)).max(20).optional(),
    npcIds: z.array(z.uuid()).max(40).optional(),
    clues: z.array(z.string().trim().min(1).max(400)).max(30).optional(),
    encounterIds: z.array(z.uuid()).max(20).optional(),
    proposedRewards: proposedRewardsSchema.strict().optional(),
    checklist: z.array(checklistItemSchema.strict()).max(30).optional(),
    gmNotes: z.string().max(6000).optional(),
  })
  .strict();

export const createNotePrivateInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    idempotencyKey: idempotencyKeySchema,
    chapterId: z.uuid("chapterId deve ser um UUID válido.").nullable().optional(),
    kind: mcpNoteKindSchema.default("lore"),
    title: z.string().trim().min(2).max(120),
    approxDateLabel: z.string().trim().max(80).default(""),
    body: z.string().max(40000).default(""),
    privateNotes: z.string().max(12000).optional(),
    tags: mcpTagArraySchema.default([]),
  })
  .strict();

export const reviseNotePrivateInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    entryId: z.uuid("entryId deve ser um UUID válido."),
    expectedRevision: z
      .number()
      .int()
      .min(1, "expectedRevision é obrigatório para evitar sobrescrever edições manuais."),
    idempotencyKey: idempotencyKeySchema,
    chapterId: z.uuid("chapterId deve ser um UUID válido.").nullable().optional(),
    kind: mcpNoteKindSchema.optional(),
    title: z.string().trim().min(2).max(120).optional(),
    approxDateLabel: z.string().trim().max(80).optional(),
    body: z.string().max(40000).optional(),
    privateNotes: z.string().max(12000).optional(),
    tags: mcpTagArraySchema.optional(),
  })
  .strict();

// =========================================================================
// Validadores de texto narrativo por entidade
// =========================================================================

function assertSafeChapterTexts(input: {
  title?: string;
  objective?: string;
  publicNotes?: string;
  privateNotes?: string;
  approxDateLabel?: string;
  recap?: string;
  endingNote?: string;
  completedObjectives?: readonly string[];
  branches?: ReadonlyArray<{ id: string; label: string; condition?: string; notes?: string }>;
  hooks?: ReadonlyArray<{ id: string; text: string }>;
}): void {
  assertSafeTexts([
    ["title", input.title],
    ["objective", input.objective],
    ["publicNotes", input.publicNotes],
    ["privateNotes", input.privateNotes],
    ["approxDateLabel", input.approxDateLabel],
    ["recap", input.recap],
    ["endingNote", input.endingNote],
  ]);
  assertSafeStringArray("completedObjectives", input.completedObjectives);
  for (const b of input.branches ?? []) {
    assertSafeTexts([
      [`branch(${b.id}).label`, b.label],
      [`branch(${b.id}).condition`, b.condition],
      [`branch(${b.id}).notes`, b.notes],
    ]);
  }
  for (const h of input.hooks ?? []) {
    assertSafeTexts([[`hook(${h.id}).text`, h.text]]);
  }
}

function assertSafeSceneTexts(input: {
  title?: string;
  publicDescription?: string;
  gmNotes?: string;
  clues?: ReadonlyArray<{ id: string; title: string; text: string; checkLabel?: string }>;
  traps?: ReadonlyArray<{
    id: string;
    name: string;
    trigger: string;
    saveOrSkill: string;
    damageOrEffect: string;
    notes?: string;
  }>;
  cues?: ReadonlyArray<{ id: string; label: string; text: string }>;
}): void {
  assertSafeTexts([
    ["title", input.title],
    ["publicDescription", input.publicDescription],
    ["gmNotes", input.gmNotes],
  ]);
  for (const c of input.clues ?? []) {
    assertSafeTexts([
      [`clue(${c.id}).title`, c.title],
      [`clue(${c.id}).text`, c.text],
      [`clue(${c.id}).checkLabel`, c.checkLabel],
    ]);
  }
  for (const t of input.traps ?? []) {
    assertSafeTexts([
      [`trap(${t.id}).name`, t.name],
      [`trap(${t.id}).trigger`, t.trigger],
      [`trap(${t.id}).saveOrSkill`, t.saveOrSkill],
      [`trap(${t.id}).damageOrEffect`, t.damageOrEffect],
      [`trap(${t.id}).notes`, t.notes],
    ]);
  }
  for (const cue of input.cues ?? []) {
    assertSafeTexts([
      [`cue(${cue.id}).label`, cue.label],
      [`cue(${cue.id}).text`, cue.text],
    ]);
  }
}

function assertSafeSessionPlanTexts(input: {
  title?: string;
  scheduledForLabel?: string;
  previousSummary?: string;
  playerRecap?: string;
  startingPoint?: string;
  gmNotes?: string;
  objectives?: readonly string[];
  clues?: readonly string[];
  proposedRewards?: { items: readonly string[]; notes?: string };
  checklist?: ReadonlyArray<{ id: string; text: string }>;
}): void {
  assertSafeTexts([
    ["title", input.title],
    ["scheduledForLabel", input.scheduledForLabel],
    ["previousSummary", input.previousSummary],
    ["playerRecap", input.playerRecap],
    ["startingPoint", input.startingPoint],
    ["gmNotes", input.gmNotes],
    ["proposedRewards.notes", input.proposedRewards?.notes],
  ]);
  assertSafeStringArray("objectives", input.objectives);
  assertSafeStringArray("clues", input.clues);
  assertSafeStringArray("proposedRewards.items", input.proposedRewards?.items);
  for (const item of input.checklist ?? []) {
    assertSafeTexts([[`checklist(${item.id}).text`, item.text]]);
  }
}

// =========================================================================
// Implementações — Leitura resumida (campaign:read) e detalhada (campaign:narrative:read)
// =========================================================================

export async function runListCampaignChapters(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof listCampaignChaptersInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:read",
      "read",
    );

    const [profileRow] = await db
      .select({ currentChapterId: gmCampaignProfile.currentChapterId })
      .from(gmCampaignProfile)
      .where(eq(gmCampaignProfile.campaignId, grant.campaignId));
    const currentId = profileRow?.currentChapterId ?? null;

    const conds = [
      eq(gmChapter.campaignId, grant.campaignId),
      isNull(gmChapter.archivedAt),
    ];
    if (input.status) conds.push(eq(gmChapter.status, input.status));

    const rows = await db
      .select()
      .from(gmChapter)
      .where(and(...conds))
      .orderBy(asc(gmChapter.sortOrder), asc(gmChapter.chapterNumber), asc(gmChapter.createdAt));

    const offset = parseCursor(input.cursor);
    const pageRows = rows.slice(offset, offset + input.limit);
    const nextCursor = offset + pageRows.length < rows.length ? String(offset + pageRows.length) : null;

    const chapters = pageRows.map((row) => ({
      chapterId: row.id,
      chapterNumber: row.chapterNumber,
      sortOrder: row.sortOrder,
      title: row.title,
      status: row.status,
      visibility: row.visibility,
      isCurrent: row.id === currentId,
      objective: truncateText(row.data.objective, 200),
      approxDateLabel: row.data.approxDateLabel ?? "",
      linkedEncounterCount: (row.data.linkedEncounterIds ?? []).length,
      revision: row.revision,
      editableByMcp: row.visibility === "gm-secret",
      ...chapterEditUrl(grant.campaignId, row.id),
    }));

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.list_campaign_chapters",
      origin: principal.origin,
      resourceId: null,
      outcome: "ok",
    });

    return {
      text: `${chapters.length} de ${rows.length} capítulo(s) listado(s) em "${grant.campaignTitle}". Use get_campaign_chapter (campaign:narrative:read) para ler notas privadas, ramificações e ganchos.`,
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        total: rows.length,
        nextCursor,
        chapters,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.list_campaign_chapters",
      origin: principal.origin,
      resourceId: null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runGetCampaignChapter(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getCampaignChapterInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:narrative:read",
      "read",
    );

    const [[row], [profileRow]] = await Promise.all([
      db
        .select()
        .from(gmChapter)
        .where(
          and(
            eq(gmChapter.id, input.chapterId),
            eq(gmChapter.campaignId, grant.campaignId),
            isNull(gmChapter.archivedAt),
          ),
        ),
      db
        .select({ currentChapterId: gmCampaignProfile.currentChapterId })
        .from(gmCampaignProfile)
        .where(eq(gmCampaignProfile.campaignId, grant.campaignId)),
    ]);

    if (!row) {
      await writeCopilotAuditLog({
        correlationId: principal.correlationId,
        userId: principal.userId,
        clientId: principal.clientId,
        campaignId: grant.campaignId,
        action: "mcp.read.get_campaign_chapter",
        origin: principal.origin,
        resourceId: input.chapterId,
        outcome: "error",
        errorCode: "NOT_FOUND",
      });
      return sanitizedErrorResult("NOT_FOUND", "Capítulo não encontrado nesta campanha.");
    }

    const chapter: GmChapter = {
      id: row.id,
      campaignId: row.campaignId,
      chapterNumber: row.chapterNumber,
      sortOrder: row.sortOrder,
      title: row.title,
      status: row.status,
      visibility: row.visibility,
      objective: row.data.objective ?? "",
      publicNotes: row.data.publicNotes ?? "",
      privateNotes: row.data.privateNotes,
      approxDateLabel: row.data.approxDateLabel ?? "",
      recap: row.data.recap ?? "",
      completedObjectives: row.data.completedObjectives ?? [],
      branches: row.data.branches ?? [],
      hooks: row.data.hooks ?? [],
      linkedEncounterIds: row.data.linkedEncounterIds ?? [],
      endingNote: row.data.endingNote,
      isCurrent: row.id === (profileRow?.currentChapterId ?? null),
      revision: row.revision,
      archivedAt: null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.get_campaign_chapter",
      origin: principal.origin,
      resourceId: chapter.id,
      outcome: "ok",
    });

    const links = chapterEditUrl(grant.campaignId, chapter.id);
    return {
      text: `Capítulo ${chapter.chapterNumber}: "${chapter.title}" (${chapter.status}, ${chapter.visibility}, rev ${chapter.revision}).`,
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        chapter: {
          ...chapter,
          editableByMcp: chapter.visibility === "gm-secret",
          ...links,
        },
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.get_campaign_chapter",
      origin: principal.origin,
      resourceId: input.chapterId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runListCampaignLocations(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof listCampaignLocationsInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:read",
      "read",
    );

    const conds = [
      eq(gmLocation.campaignId, grant.campaignId),
      isNull(gmLocation.archivedAt),
    ];
    if (input.kind) conds.push(eq(gmLocation.kind, input.kind));

    const rows = await db
      .select()
      .from(gmLocation)
      .where(and(...conds))
      .orderBy(asc(gmLocation.name));

    const q = input.search ? foldSearchText(input.search) : "";
    const filtered = q
      ? rows.filter((r) =>
          foldSearchText(`${r.name} ${r.publicDescription} ${(r.tags ?? []).join(" ")}`).includes(q),
        )
      : rows;

    const offset = parseCursor(input.cursor);
    const pageRows = filtered.slice(offset, offset + input.limit);
    const nextCursor =
      offset + pageRows.length < filtered.length ? String(offset + pageRows.length) : null;

    const locations = pageRows.map((row) => ({
      locationId: row.id,
      parentLocationId: row.parentLocationId,
      name: row.name,
      kind: row.kind,
      visibility: row.visibility,
      publicDescription: truncateText(row.publicDescription, 240),
      tags: row.tags ?? [],
      revision: row.revision,
      editableByMcp: row.visibility === "gm-secret",
      ...locationEditUrl(grant.campaignId, row.id),
    }));

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.list_campaign_locations",
      origin: principal.origin,
      resourceId: null,
      outcome: "ok",
    });

    return {
      text: `${locations.length} de ${filtered.length} local(is) listado(s) em "${grant.campaignTitle}". Use get_campaign_location (campaign:narrative:read) para notas privadas.`,
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        total: filtered.length,
        nextCursor,
        locations,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.list_campaign_locations",
      origin: principal.origin,
      resourceId: null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runGetCampaignLocation(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getCampaignLocationInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:narrative:read",
      "read",
    );

    const [row] = await db
      .select()
      .from(gmLocation)
      .where(
        and(
          eq(gmLocation.id, input.locationId),
          eq(gmLocation.campaignId, grant.campaignId),
          isNull(gmLocation.archivedAt),
        ),
      );
    if (!row) {
      await writeCopilotAuditLog({
        correlationId: principal.correlationId,
        userId: principal.userId,
        clientId: principal.clientId,
        campaignId: grant.campaignId,
        action: "mcp.read.get_campaign_location",
        origin: principal.origin,
        resourceId: input.locationId,
        outcome: "error",
        errorCode: "NOT_FOUND",
      });
      return sanitizedErrorResult("NOT_FOUND", "Local não encontrado nesta campanha.");
    }

    const location: GmLocation = {
      id: row.id,
      campaignId: row.campaignId,
      parentLocationId: row.parentLocationId,
      name: row.name,
      kind: row.kind,
      visibility: row.visibility,
      publicDescription: row.publicDescription,
      privateNotes: row.privateNotes ?? undefined,
      tags: row.tags ?? [],
      revision: row.revision,
      archivedAt: null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.get_campaign_location",
      origin: principal.origin,
      resourceId: location.id,
      outcome: "ok",
    });

    return {
      text: `Local "${location.name}" (${location.kind}, ${location.visibility}, rev ${location.revision}).`,
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        location: {
          ...location,
          editableByMcp: location.visibility === "gm-secret",
          ...locationEditUrl(grant.campaignId, location.id),
        },
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.get_campaign_location",
      origin: principal.origin,
      resourceId: input.locationId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runListCampaignScenes(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof listCampaignScenesInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:read",
      "read",
    );

    const conds = [
      eq(gmScene.campaignId, grant.campaignId),
      isNull(gmScene.archivedAt),
    ];
    if (input.chapterId) conds.push(eq(gmScene.chapterId, input.chapterId));
    if (input.kind) conds.push(eq(gmScene.kind, input.kind));
    if (input.status) conds.push(eq(gmScene.status, input.status));

    const rows = await db
      .select()
      .from(gmScene)
      .where(and(...conds))
      .orderBy(asc(gmScene.sortOrder), desc(gmScene.updatedAt));

    const offset = parseCursor(input.cursor);
    const pageRows = rows.slice(offset, offset + input.limit);
    const nextCursor = offset + pageRows.length < rows.length ? String(offset + pageRows.length) : null;

    const scenes = pageRows.map((row) => ({
      sceneId: row.id,
      title: row.title,
      kind: row.kind,
      chapterId: row.chapterId,
      locationId: row.locationId,
      sortOrder: row.sortOrder,
      status: row.status,
      visibility: row.visibility,
      mapRef: row.mapRef,
      linkedEncounterId: row.linkedEncounterId,
      npcCount: (row.npcIds ?? []).length,
      clueCount: (row.data.clues ?? []).length,
      trapCount: (row.data.traps ?? []).length,
      cueCount: (row.data.cues ?? []).length,
      revision: row.revision,
      editableByMcp: row.visibility === "gm-secret" && row.status === "draft",
      ...sceneEditUrl(grant.campaignId, row.id),
    }));

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.list_campaign_scenes",
      origin: principal.origin,
      resourceId: null,
      outcome: "ok",
    });

    return {
      text: `${scenes.length} de ${rows.length} cena(s) listada(s) em "${grant.campaignTitle}". Use get_campaign_scene (campaign:narrative:read) para ler pistas, armadilhas, cues e notas do mestre.`,
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        total: rows.length,
        nextCursor,
        scenes,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.list_campaign_scenes",
      origin: principal.origin,
      resourceId: null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runGetCampaignScene(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getCampaignSceneInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:narrative:read",
      "read",
    );

    const [row] = await db
      .select()
      .from(gmScene)
      .where(
        and(
          eq(gmScene.id, input.sceneId),
          eq(gmScene.campaignId, grant.campaignId),
          isNull(gmScene.archivedAt),
        ),
      );
    if (!row) {
      await writeCopilotAuditLog({
        correlationId: principal.correlationId,
        userId: principal.userId,
        clientId: principal.clientId,
        campaignId: grant.campaignId,
        action: "mcp.read.get_campaign_scene",
        origin: principal.origin,
        resourceId: input.sceneId,
        outcome: "error",
        errorCode: "NOT_FOUND",
      });
      return sanitizedErrorResult("NOT_FOUND", "Cena não encontrada nesta campanha.");
    }

    const scene: GmScene = {
      id: row.id,
      campaignId: row.campaignId,
      chapterId: row.chapterId,
      locationId: row.locationId,
      title: row.title,
      kind: row.kind,
      sortOrder: row.sortOrder,
      status: row.status,
      visibility: row.visibility,
      mapRef: row.mapRef,
      linkedEncounterId: row.linkedEncounterId,
      npcIds: row.npcIds ?? [],
      publicDescription: row.data.publicDescription ?? "",
      gmNotes: row.data.gmNotes,
      clues: row.data.clues ?? [],
      traps: row.data.traps ?? [],
      cues: row.data.cues ?? [],
      revision: row.revision,
      archivedAt: null,
      updatedAt: row.updatedAt.toISOString(),
    };

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.get_campaign_scene",
      origin: principal.origin,
      resourceId: scene.id,
      outcome: "ok",
    });

    return {
      text:
        `Cena "${scene.title}" (${scene.kind}, ${scene.status}, ${scene.visibility}, rev ${scene.revision}): ` +
        `${scene.clues.length} pista(s), ${scene.traps.length} armadilha(s), ${scene.cues.length} cue(s).`,
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        scene: {
          ...scene,
          editableByMcp: scene.visibility === "gm-secret" && scene.status === "draft",
          ...sceneEditUrl(grant.campaignId, scene.id),
        },
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.get_campaign_scene",
      origin: principal.origin,
      resourceId: input.sceneId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runListSessionPlans(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof listSessionPlansInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:read",
      "read",
    );

    const conds = [
      eq(gmSessionPlan.campaignId, grant.campaignId),
      isNull(gmSessionPlan.archivedAt),
    ];
    if (input.chapterId) conds.push(eq(gmSessionPlan.chapterId, input.chapterId));
    if (input.status) conds.push(eq(gmSessionPlan.status, input.status));

    const rows = await db
      .select()
      .from(gmSessionPlan)
      .where(and(...conds))
      .orderBy(desc(gmSessionPlan.updatedAt));

    const offset = parseCursor(input.cursor);
    const pageRows = rows.slice(offset, offset + input.limit);
    const nextCursor = offset + pageRows.length < rows.length ? String(offset + pageRows.length) : null;

    const plans = pageRows.map((row) => ({
      planId: row.id,
      title: row.title,
      scheduledForLabel: row.scheduledForLabel,
      chapterId: row.chapterId,
      status: row.status,
      linkedSessionId: row.linkedSessionId,
      sceneCount: (row.data.sceneIds ?? []).length,
      encounterCount: (row.data.encounterIds ?? []).length,
      npcCount: (row.data.npcIds ?? []).length,
      revision: row.revision,
      editableByMcp: row.status === "draft" && row.linkedSessionId === null,
      ...sessionPlanEditUrl(grant.campaignId, row.id),
    }));

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.list_session_plans",
      origin: principal.origin,
      resourceId: null,
      outcome: "ok",
    });

    return {
      text: `${plans.length} de ${rows.length} plano(s) de sessão listado(s) em "${grant.campaignTitle}". Use get_session_plan (campaign:narrative:read) para ler roteiro completo e notas privadas.`,
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        total: rows.length,
        nextCursor,
        plans,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.list_session_plans",
      origin: principal.origin,
      resourceId: null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runGetSessionPlan(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getSessionPlanInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:narrative:read",
      "read",
    );

    const [row] = await db
      .select()
      .from(gmSessionPlan)
      .where(
        and(
          eq(gmSessionPlan.id, input.planId),
          eq(gmSessionPlan.campaignId, grant.campaignId),
          isNull(gmSessionPlan.archivedAt),
        ),
      );
    if (!row) {
      await writeCopilotAuditLog({
        correlationId: principal.correlationId,
        userId: principal.userId,
        clientId: principal.clientId,
        campaignId: grant.campaignId,
        action: "mcp.read.get_session_plan",
        origin: principal.origin,
        resourceId: input.planId,
        outcome: "error",
        errorCode: "NOT_FOUND",
      });
      return sanitizedErrorResult("NOT_FOUND", "Plano de sessão não encontrado nesta campanha.");
    }

    const plan: GmSessionPlan = {
      id: row.id,
      campaignId: row.campaignId,
      chapterId: row.chapterId,
      title: row.title,
      scheduledForLabel: row.scheduledForLabel,
      status: row.status,
      previousSummary: row.data.previousSummary ?? "",
      playerRecap: row.data.playerRecap ?? "",
      startingPoint: row.data.startingPoint ?? "",
      sceneIds: row.data.sceneIds ?? [],
      objectives: row.data.objectives ?? [],
      npcIds: row.data.npcIds ?? [],
      clues: row.data.clues ?? [],
      encounterIds: row.data.encounterIds ?? [],
      proposedRewards: row.data.proposedRewards ?? { xpEach: 0, goldGpEach: 0, items: [] },
      checklist: row.data.checklist ?? [],
      gmNotes: row.data.gmNotes,
      linkedSessionId: row.linkedSessionId,
      revision: row.revision,
      archivedAt: null,
      updatedAt: row.updatedAt.toISOString(),
    };

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.get_session_plan",
      origin: principal.origin,
      resourceId: plan.id,
      outcome: "ok",
    });

    return {
      text: `Plano de sessão "${plan.title}" (${plan.status}, rev ${plan.revision}): ${plan.sceneIds.length} cena(s), ${plan.encounterIds.length} encontro(s).`,
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        plan: {
          ...plan,
          editableByMcp: plan.status === "draft" && plan.linkedSessionId === null,
          ...sessionPlanEditUrl(grant.campaignId, plan.id),
        },
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.get_session_plan",
      origin: principal.origin,
      resourceId: input.planId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runListCampaignEntries(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof listCampaignEntriesInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:read",
      "read",
    );

    const conds = [
      eq(gmCampaignEntry.campaignId, grant.campaignId),
      isNull(gmCampaignEntry.archivedAt),
    ];
    if (input.chapterId) conds.push(eq(gmCampaignEntry.chapterId, input.chapterId));
    if (input.kind) conds.push(eq(gmCampaignEntry.kind, input.kind));

    const rows = await db
      .select()
      .from(gmCampaignEntry)
      .where(and(...conds))
      .orderBy(desc(gmCampaignEntry.updatedAt));

    const q = input.search ? foldSearchText(input.search) : "";
    const filtered = q
      ? rows.filter((r) =>
          foldSearchText(`${r.title} ${r.approxDateLabel} ${(r.tags ?? []).join(" ")}`).includes(q),
        )
      : rows;

    const offset = parseCursor(input.cursor);
    const pageRows = filtered.slice(offset, offset + input.limit);
    const nextCursor =
      offset + pageRows.length < filtered.length ? String(offset + pageRows.length) : null;

    const entries = pageRows.map((row) => ({
      entryId: row.id,
      chapterId: row.chapterId,
      kind: row.kind,
      title: row.title,
      approxDateLabel: row.approxDateLabel,
      visibility: row.visibility,
      tags: row.tags ?? [],
      revision: row.revision,
      editableByMcp: row.visibility === "gm-secret",
      ...entryEditUrl(grant.campaignId, row.id),
    }));

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.list_campaign_entries",
      origin: principal.origin,
      resourceId: null,
      outcome: "ok",
    });

    return {
      text: `${entries.length} de ${filtered.length} nota(s)/entrada(s) listada(s) em "${grant.campaignTitle}". Use get_campaign_entry (campaign:narrative:read) para ler o corpo completo.`,
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        total: filtered.length,
        nextCursor,
        entries,
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.list_campaign_entries",
      origin: principal.origin,
      resourceId: null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runGetCampaignEntry(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getCampaignEntryInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "campaign:narrative:read",
      "read",
    );

    const [row] = await db
      .select()
      .from(gmCampaignEntry)
      .where(
        and(
          eq(gmCampaignEntry.id, input.entryId),
          eq(gmCampaignEntry.campaignId, grant.campaignId),
          isNull(gmCampaignEntry.archivedAt),
        ),
      );
    if (!row) {
      await writeCopilotAuditLog({
        correlationId: principal.correlationId,
        userId: principal.userId,
        clientId: principal.clientId,
        campaignId: grant.campaignId,
        action: "mcp.read.get_campaign_entry",
        origin: principal.origin,
        resourceId: input.entryId,
        outcome: "error",
        errorCode: "NOT_FOUND",
      });
      return sanitizedErrorResult("NOT_FOUND", "Nota/entrada de diário não encontrada nesta campanha.");
    }

    const entry: GmCampaignEntry = {
      id: row.id,
      campaignId: row.campaignId,
      chapterId: row.chapterId,
      kind: row.kind,
      title: row.title,
      approxDateLabel: row.approxDateLabel,
      visibility: row.visibility,
      body: row.body,
      privateNotes: row.privateNotes ?? undefined,
      sourceFormat: row.sourceFormat,
      sourceFilename: row.sourceFilename ?? undefined,
      tags: row.tags ?? [],
      contentHash: row.contentHash,
      revision: row.revision,
      archivedAt: null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.get_campaign_entry",
      origin: principal.origin,
      resourceId: entry.id,
      outcome: "ok",
    });

    return {
      text: `Entrada "${entry.title}" (${entry.kind}, ${entry.visibility}, rev ${entry.revision}).`,
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        entry: {
          ...entry,
          editableByMcp: entry.visibility === "gm-secret",
          ...entryEditUrl(grant.campaignId, entry.id),
        },
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.get_campaign_entry",
      origin: principal.origin,
      resourceId: input.entryId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

// =========================================================================
// Implementações — Escrita privada (escopo campaign:narrative:draft)
// =========================================================================

export async function runCreateChapterDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof createChapterDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeChapterTexts(input);
    const payloadHash = hashPayload({
      chapterNumber: input.chapterNumber,
      sortOrder: input.sortOrder ?? null,
      title: input.title,
      objective: input.objective,
      publicNotes: input.publicNotes,
      privateNotes: input.privateNotes ?? null,
      approxDateLabel: input.approxDateLabel,
      recap: input.recap,
      completedObjectives: input.completedObjectives,
      branches: input.branches,
      hooks: input.hooks,
      linkedEncounterIds: input.linkedEncounterIds,
      endingNote: input.endingNote ?? null,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:narrative:draft",
      operation: "create_chapter_draft",
      auditAction: "mcp.write.create_chapter_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const chapter = await createCampaignChapterTx(
          tx,
          principal.userId,
          grant.campaignId,
          {
            chapterNumber: input.chapterNumber,
            sortOrder: input.sortOrder,
            title: input.title,
            status: "not_started",
            visibility: "gm-secret",
            objective: input.objective,
            publicNotes: input.publicNotes,
            privateNotes: input.privateNotes,
            approxDateLabel: input.approxDateLabel,
            recap: input.recap,
            completedObjectives: input.completedObjectives,
            branches: input.branches,
            hooks: input.hooks.map((h) => ({ ...h, visibility: "gm-secret" as const })),
            linkedEncounterIds: input.linkedEncounterIds,
            endingNote: input.endingNote,
            markAsCurrent: false,
          },
          { validateEncounterLinks: true },
        );

        const links = chapterEditUrl(grant.campaignId, chapter.id);
        return {
          resourceId: chapter.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            chapterId: chapter.id,
            chapterNumber: chapter.chapterNumber,
            title: chapter.title,
            status: chapter.status,
            visibility: chapter.visibility,
            revision: chapter.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Capítulo privado criado: Cap. ${String(p.chapterNumber)} "${String(p.title)}" (rev ${String(p.revision)}, gm-secret)` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.create_chapter_draft",
      origin: principal.origin,
      resourceId: null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runReviseChapterDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof reviseChapterDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeChapterTexts(input);
    const payloadHash = hashPayload({
      chapterId: input.chapterId,
      expectedRevision: input.expectedRevision,
      chapterNumber: input.chapterNumber,
      sortOrder: input.sortOrder,
      title: input.title,
      objective: input.objective,
      publicNotes: input.publicNotes,
      privateNotes: input.privateNotes,
      approxDateLabel: input.approxDateLabel,
      recap: input.recap,
      completedObjectives: input.completedObjectives,
      branches: input.branches,
      hooks: input.hooks,
      linkedEncounterIds: input.linkedEncounterIds,
      endingNote: input.endingNote,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:narrative:draft",
      operation: "revise_chapter_draft",
      auditAction: "mcp.write.revise_chapter_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const chapter = await updateCampaignChapterTx(
          tx,
          principal.userId,
          grant.campaignId,
          input.chapterId,
          {
            expectedRevision: input.expectedRevision,
            ...(input.chapterNumber !== undefined ? { chapterNumber: input.chapterNumber } : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.objective !== undefined ? { objective: input.objective } : {}),
            ...(input.publicNotes !== undefined ? { publicNotes: input.publicNotes } : {}),
            ...(input.privateNotes !== undefined ? { privateNotes: input.privateNotes } : {}),
            ...(input.approxDateLabel !== undefined
              ? { approxDateLabel: input.approxDateLabel }
              : {}),
            ...(input.recap !== undefined ? { recap: input.recap } : {}),
            ...(input.completedObjectives !== undefined
              ? { completedObjectives: input.completedObjectives }
              : {}),
            ...(input.branches !== undefined ? { branches: input.branches } : {}),
            ...(input.hooks !== undefined
              ? { hooks: input.hooks.map((h) => ({ ...h, visibility: "gm-secret" as const })) }
              : {}),
            ...(input.linkedEncounterIds !== undefined
              ? { linkedEncounterIds: input.linkedEncounterIds }
              : {}),
            ...(input.endingNote !== undefined ? { endingNote: input.endingNote } : {}),
          },
          {
            requireExpectedRevision: true,
            rejectArchived: true,
            requireStillGmSecret: true,
            validateEncounterLinks: true,
          },
        );

        const links = chapterEditUrl(grant.campaignId, chapter.id);
        return {
          resourceId: chapter.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            chapterId: chapter.id,
            chapterNumber: chapter.chapterNumber,
            title: chapter.title,
            status: chapter.status,
            visibility: chapter.visibility,
            revision: chapter.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Capítulo privado atualizado: "${String(p.title)}" (rev ${String(p.revision)}, gm-secret)` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.revise_chapter_draft",
      origin: principal.origin,
      resourceId: input.chapterId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runCreateLocationDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof createLocationDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeTexts([
      ["name", input.name],
      ["publicDescription", input.publicDescription],
      ["privateNotes", input.privateNotes],
    ]);
    assertSafeStringArray("tags", input.tags);

    const payloadHash = hashPayload({
      parentLocationId: input.parentLocationId ?? null,
      name: input.name,
      kind: input.kind,
      publicDescription: input.publicDescription,
      privateNotes: input.privateNotes ?? null,
      tags: input.tags,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:narrative:draft",
      operation: "create_location_draft",
      auditAction: "mcp.write.create_location_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const location = await createCampaignLocationTx(
          tx,
          principal.userId,
          grant.campaignId,
          {
            parentLocationId: input.parentLocationId ?? null,
            name: input.name,
            kind: input.kind,
            visibility: "gm-secret",
            publicDescription: input.publicDescription,
            privateNotes: input.privateNotes,
            tags: input.tags,
          },
        );
        const links = locationEditUrl(grant.campaignId, location.id);
        return {
          resourceId: location.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            locationId: location.id,
            parentLocationId: location.parentLocationId,
            name: location.name,
            kind: location.kind,
            visibility: location.visibility,
            revision: location.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Local privado criado: "${String(p.name)}" (${String(p.kind)}, rev ${String(p.revision)}, gm-secret)` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.create_location_draft",
      origin: principal.origin,
      resourceId: null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runReviseLocationDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof reviseLocationDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeTexts([
      ["name", input.name],
      ["publicDescription", input.publicDescription],
      ["privateNotes", input.privateNotes],
    ]);
    assertSafeStringArray("tags", input.tags);

    const payloadHash = hashPayload({
      locationId: input.locationId,
      expectedRevision: input.expectedRevision,
      parentLocationId: input.parentLocationId,
      name: input.name,
      kind: input.kind,
      publicDescription: input.publicDescription,
      privateNotes: input.privateNotes,
      tags: input.tags,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:narrative:draft",
      operation: "revise_location_draft",
      auditAction: "mcp.write.revise_location_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const location = await updateCampaignLocationTx(
          tx,
          principal.userId,
          grant.campaignId,
          input.locationId,
          {
            expectedRevision: input.expectedRevision,
            ...(input.parentLocationId !== undefined
              ? { parentLocationId: input.parentLocationId }
              : {}),
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.kind !== undefined ? { kind: input.kind } : {}),
            ...(input.publicDescription !== undefined
              ? { publicDescription: input.publicDescription }
              : {}),
            ...(input.privateNotes !== undefined ? { privateNotes: input.privateNotes } : {}),
            ...(input.tags !== undefined ? { tags: input.tags } : {}),
          },
          {
            requireExpectedRevision: true,
            rejectArchived: true,
            requireStillGmSecret: true,
          },
        );
        const links = locationEditUrl(grant.campaignId, location.id);
        return {
          resourceId: location.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            locationId: location.id,
            parentLocationId: location.parentLocationId,
            name: location.name,
            kind: location.kind,
            visibility: location.visibility,
            revision: location.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Local privado atualizado: "${String(p.name)}" (rev ${String(p.revision)}, gm-secret)` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.revise_location_draft",
      origin: principal.origin,
      resourceId: input.locationId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runCreateSceneDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof createSceneDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeSceneTexts(input);
    assertValidMcpMapRef(input.mapRef);

    const payloadHash = hashPayload({
      title: input.title,
      kind: input.kind,
      chapterId: input.chapterId ?? null,
      locationId: input.locationId ?? null,
      sortOrder: input.sortOrder,
      mapRef: input.mapRef,
      linkedEncounterId: input.linkedEncounterId ?? null,
      npcIds: input.npcIds,
      publicDescription: input.publicDescription,
      gmNotes: input.gmNotes ?? null,
      clues: input.clues,
      traps: input.traps,
      cues: input.cues,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:narrative:draft",
      operation: "create_scene_draft",
      auditAction: "mcp.write.create_scene_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const scene = await createCampaignSceneTx(
          tx,
          principal.userId,
          grant.campaignId,
          {
            title: input.title,
            kind: input.kind,
            chapterId: input.chapterId ?? null,
            locationId: input.locationId ?? null,
            sortOrder: input.sortOrder,
            status: "draft",
            visibility: "gm-secret",
            mapRef: input.mapRef,
            linkedEncounterId: input.linkedEncounterId ?? null,
            npcIds: input.npcIds,
            publicDescription: input.publicDescription,
            gmNotes: input.gmNotes,
            clues: input.clues.map((c) => ({ ...c, revealed: false })),
            traps: input.traps.map((t) => ({ ...t, hidden: true, triggered: false })),
            cues: input.cues,
          },
        );

        const links = sceneEditUrl(grant.campaignId, scene.id);
        return {
          resourceId: scene.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            sceneId: scene.id,
            title: scene.title,
            kind: scene.kind,
            status: scene.status,
            visibility: scene.visibility,
            chapterId: scene.chapterId,
            locationId: scene.locationId,
            linkedEncounterId: scene.linkedEncounterId,
            mapRef: scene.mapRef,
            npcCount: scene.npcIds.length,
            clueCount: scene.clues.length,
            trapCount: scene.traps.length,
            cueCount: scene.cues.length,
            revision: scene.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Cena privada em rascunho criada: "${String(p.title)}" (${String(p.kind)}, rev ${String(p.revision)}, ` +
        `${String(p.clueCount)} pista(s) oculta(s), ${String(p.trapCount)} armadilha(s) oculta(s), ${String(p.cueCount)} cue(s))` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.create_scene_draft",
      origin: principal.origin,
      resourceId: null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runReviseSceneDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof reviseSceneDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeSceneTexts(input);
    assertValidMcpMapRef(input.mapRef);

    const payloadHash = hashPayload({
      sceneId: input.sceneId,
      expectedRevision: input.expectedRevision,
      title: input.title,
      kind: input.kind,
      chapterId: input.chapterId,
      locationId: input.locationId,
      sortOrder: input.sortOrder,
      mapRef: input.mapRef,
      linkedEncounterId: input.linkedEncounterId,
      npcIds: input.npcIds,
      publicDescription: input.publicDescription,
      gmNotes: input.gmNotes,
      clues: input.clues,
      traps: input.traps,
      cues: input.cues,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:narrative:draft",
      operation: "revise_scene_draft",
      auditAction: "mcp.write.revise_scene_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const scene = await updateCampaignSceneTx(
          tx,
          principal.userId,
          grant.campaignId,
          input.sceneId,
          {
            expectedRevision: input.expectedRevision,
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.kind !== undefined ? { kind: input.kind } : {}),
            ...(input.chapterId !== undefined ? { chapterId: input.chapterId } : {}),
            ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
            ...(input.mapRef !== undefined ? { mapRef: input.mapRef } : {}),
            ...(input.linkedEncounterId !== undefined
              ? { linkedEncounterId: input.linkedEncounterId }
              : {}),
            ...(input.npcIds !== undefined ? { npcIds: input.npcIds } : {}),
            ...(input.publicDescription !== undefined
              ? { publicDescription: input.publicDescription }
              : {}),
            ...(input.gmNotes !== undefined ? { gmNotes: input.gmNotes } : {}),
            ...(input.clues !== undefined
              ? { clues: input.clues.map((c) => ({ ...c, revealed: false })) }
              : {}),
            ...(input.traps !== undefined
              ? { traps: input.traps.map((t) => ({ ...t, hidden: true, triggered: false })) }
              : {}),
            ...(input.cues !== undefined ? { cues: input.cues } : {}),
          },
          {
            requireExpectedRevision: true,
            rejectArchived: true,
            requireStillDraftAndGmSecret: true,
          },
        );

        const links = sceneEditUrl(grant.campaignId, scene.id);
        return {
          resourceId: scene.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            sceneId: scene.id,
            title: scene.title,
            kind: scene.kind,
            status: scene.status,
            visibility: scene.visibility,
            chapterId: scene.chapterId,
            locationId: scene.locationId,
            linkedEncounterId: scene.linkedEncounterId,
            mapRef: scene.mapRef,
            npcCount: scene.npcIds.length,
            clueCount: scene.clues.length,
            trapCount: scene.traps.length,
            cueCount: scene.cues.length,
            revision: scene.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Cena privada atualizada: "${String(p.title)}" (rev ${String(p.revision)}, draft / gm-secret)` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.revise_scene_draft",
      origin: principal.origin,
      resourceId: input.sceneId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runCreateSessionPlanDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof createSessionPlanDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeSessionPlanTexts(input);

    const payloadHash = hashPayload({
      title: input.title,
      scheduledForLabel: input.scheduledForLabel,
      chapterId: input.chapterId ?? null,
      previousSummary: input.previousSummary,
      playerRecap: input.playerRecap,
      startingPoint: input.startingPoint,
      sceneIds: input.sceneIds,
      objectives: input.objectives,
      npcIds: input.npcIds,
      clues: input.clues,
      encounterIds: input.encounterIds,
      proposedRewards: input.proposedRewards,
      checklist: input.checklist,
      gmNotes: input.gmNotes ?? null,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:narrative:draft",
      operation: "create_session_plan_draft",
      auditAction: "mcp.write.create_session_plan_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const plan = await createSessionPlanTx(
          tx,
          principal.userId,
          grant.campaignId,
          {
            title: input.title,
            scheduledForLabel: input.scheduledForLabel,
            chapterId: input.chapterId ?? null,
            status: "draft",
            previousSummary: input.previousSummary,
            playerRecap: input.playerRecap,
            startingPoint: input.startingPoint,
            sceneIds: input.sceneIds,
            objectives: input.objectives,
            npcIds: input.npcIds,
            clues: input.clues,
            encounterIds: input.encounterIds,
            proposedRewards: input.proposedRewards,
            checklist: input.checklist,
            gmNotes: input.gmNotes,
          },
        );

        const links = sessionPlanEditUrl(grant.campaignId, plan.id);
        return {
          resourceId: plan.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            planId: plan.id,
            title: plan.title,
            status: plan.status,
            chapterId: plan.chapterId,
            sceneCount: plan.sceneIds.length,
            encounterCount: plan.encounterIds.length,
            npcCount: plan.npcIds.length,
            revision: plan.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Plano de sessão em rascunho criado: "${String(p.title)}" (rev ${String(p.revision)}, ` +
        `${String(p.sceneCount)} cena(s), ${String(p.encounterCount)} encontro(s))` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.create_session_plan_draft",
      origin: principal.origin,
      resourceId: null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runReviseSessionPlanDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof reviseSessionPlanDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeSessionPlanTexts(input);

    const payloadHash = hashPayload({
      planId: input.planId,
      expectedRevision: input.expectedRevision,
      title: input.title,
      scheduledForLabel: input.scheduledForLabel,
      chapterId: input.chapterId,
      previousSummary: input.previousSummary,
      playerRecap: input.playerRecap,
      startingPoint: input.startingPoint,
      sceneIds: input.sceneIds,
      objectives: input.objectives,
      npcIds: input.npcIds,
      clues: input.clues,
      encounterIds: input.encounterIds,
      proposedRewards: input.proposedRewards,
      checklist: input.checklist,
      gmNotes: input.gmNotes,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:narrative:draft",
      operation: "revise_session_plan_draft",
      auditAction: "mcp.write.revise_session_plan_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const plan = await updateSessionPlanTx(
          tx,
          principal.userId,
          grant.campaignId,
          input.planId,
          {
            expectedRevision: input.expectedRevision,
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.scheduledForLabel !== undefined
              ? { scheduledForLabel: input.scheduledForLabel }
              : {}),
            ...(input.chapterId !== undefined ? { chapterId: input.chapterId } : {}),
            ...(input.previousSummary !== undefined
              ? { previousSummary: input.previousSummary }
              : {}),
            ...(input.playerRecap !== undefined ? { playerRecap: input.playerRecap } : {}),
            ...(input.startingPoint !== undefined ? { startingPoint: input.startingPoint } : {}),
            ...(input.sceneIds !== undefined ? { sceneIds: input.sceneIds } : {}),
            ...(input.objectives !== undefined ? { objectives: input.objectives } : {}),
            ...(input.npcIds !== undefined ? { npcIds: input.npcIds } : {}),
            ...(input.clues !== undefined ? { clues: input.clues } : {}),
            ...(input.encounterIds !== undefined ? { encounterIds: input.encounterIds } : {}),
            ...(input.proposedRewards !== undefined
              ? { proposedRewards: input.proposedRewards }
              : {}),
            ...(input.checklist !== undefined ? { checklist: input.checklist } : {}),
            ...(input.gmNotes !== undefined ? { gmNotes: input.gmNotes } : {}),
          },
          {
            requireExpectedRevision: true,
            rejectArchived: true,
            requireStillDraft: true,
          },
        );

        const links = sessionPlanEditUrl(grant.campaignId, plan.id);
        return {
          resourceId: plan.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            planId: plan.id,
            title: plan.title,
            status: plan.status,
            chapterId: plan.chapterId,
            sceneCount: plan.sceneIds.length,
            encounterCount: plan.encounterIds.length,
            npcCount: plan.npcIds.length,
            revision: plan.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Plano de sessão atualizado: "${String(p.title)}" (rev ${String(p.revision)}, draft)` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.revise_session_plan_draft",
      origin: principal.origin,
      resourceId: input.planId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runCreateNotePrivate(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof createNotePrivateInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeTexts([
      ["title", input.title],
      ["approxDateLabel", input.approxDateLabel],
      ["body", input.body],
      ["privateNotes", input.privateNotes],
    ]);
    assertSafeStringArray("tags", input.tags);

    const payloadHash = hashPayload({
      chapterId: input.chapterId ?? null,
      kind: input.kind,
      title: input.title,
      approxDateLabel: input.approxDateLabel,
      body: input.body,
      privateNotes: input.privateNotes ?? null,
      tags: input.tags,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:narrative:draft",
      operation: "create_note_private",
      auditAction: "mcp.write.create_note_private",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const entry = await createCampaignEntryTx(
          tx,
          principal.userId,
          grant.campaignId,
          {
            chapterId: input.chapterId ?? null,
            kind: input.kind,
            title: input.title,
            approxDateLabel: input.approxDateLabel,
            visibility: "gm-secret",
            body: input.body,
            privateNotes: input.privateNotes,
            sourceFormat: "manual",
            tags: input.tags,
          },
        );
        const links = entryEditUrl(grant.campaignId, entry.id);
        return {
          resourceId: entry.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            entryId: entry.id,
            chapterId: entry.chapterId,
            kind: entry.kind,
            title: entry.title,
            visibility: entry.visibility,
            revision: entry.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Nota privada criada: "${String(p.title)}" (${String(p.kind)}, rev ${String(p.revision)}, gm-secret)` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.create_note_private",
      origin: principal.origin,
      resourceId: null,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runReviseNotePrivate(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof reviseNotePrivateInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    assertSafeTexts([
      ["title", input.title],
      ["approxDateLabel", input.approxDateLabel],
      ["body", input.body],
      ["privateNotes", input.privateNotes],
    ]);
    assertSafeStringArray("tags", input.tags);

    const payloadHash = hashPayload({
      entryId: input.entryId,
      expectedRevision: input.expectedRevision,
      chapterId: input.chapterId,
      kind: input.kind,
      title: input.title,
      approxDateLabel: input.approxDateLabel,
      body: input.body,
      privateNotes: input.privateNotes,
      tags: input.tags,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "campaign:narrative:draft",
      operation: "revise_note_private",
      auditAction: "mcp.write.revise_note_private",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const entry = await updateCampaignEntryTx(
          tx,
          principal.userId,
          grant.campaignId,
          input.entryId,
          {
            expectedRevision: input.expectedRevision,
            ...(input.chapterId !== undefined ? { chapterId: input.chapterId } : {}),
            ...(input.kind !== undefined ? { kind: input.kind } : {}),
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.approxDateLabel !== undefined
              ? { approxDateLabel: input.approxDateLabel }
              : {}),
            ...(input.body !== undefined ? { body: input.body } : {}),
            ...(input.privateNotes !== undefined ? { privateNotes: input.privateNotes } : {}),
            ...(input.tags !== undefined ? { tags: input.tags } : {}),
          },
          {
            requireExpectedRevision: true,
            rejectArchived: true,
            requireStillGmSecret: true,
          },
        );
        const links = entryEditUrl(grant.campaignId, entry.id);
        return {
          resourceId: entry.id,
          payload: {
            ok: true,
            visibleToPlayers: false,
            published: false,
            campaignId: grant.campaignId,
            entryId: entry.id,
            chapterId: entry.chapterId,
            kind: entry.kind,
            title: entry.title,
            visibility: entry.visibility,
            revision: entry.revision,
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Nota privada atualizada: "${String(p.title)}" (rev ${String(p.revision)}, gm-secret)` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Revisar em: ${String(p.editUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.revise_note_private",
      origin: principal.origin,
      resourceId: input.entryId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}
