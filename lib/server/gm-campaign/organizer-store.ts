import { createHash, randomInt, randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { db } from "@/lib/db/client";
import {
  gmAsset,
  gmCampaign,
  gmCampaignEntry,
  gmCampaignProfile,
  gmCampaignRoster,
  gmChapter,
  gmCreature,
  gmEncounter,
  gmHero,
  gmImportBatch,
  gmLocation,
  gmMember,
  gmNpc,
  gmSession,
} from "@/lib/db/schema";
import { combatantFromBuild } from "@/lib/game/build-character";
import { generateCharacter } from "@/lib/game/generate-character";
import {
  buildManualImportPreview,
  computeEntryContentHash,
  normalizeCompareKey,
  type ImportPreviewResult,
  type manualImportCommitInputSchema,
  type manualImportPreviewInputSchema,
} from "@/lib/game/gm-campaign/import";
import {
  defaultCampaignProfile,
  npcPortraitUrls,
  projectChapterForViewer,
  projectEntryForViewer,
  projectLocationForViewer,
  projectNpcForViewer,
  projectProfileForViewer,
  projectRosterHeroForViewer,
  type GmCampaignEntry,
  type GmCampaignOverview,
  type GmCampaignProfile,
  type GmChapter,
  type GmChapterData,
  type GmLocation,
  type GmNarrativeHook,
  type GmNpc,
  type GmRosterHero,
  type campaignProfilePatchSchema,
  type chapterCreateSchema,
  type chapterPatchSchema,
  type entryCreateSchema,
  type entryPatchSchema,
  type locationCreateSchema,
  type locationPatchSchema,
  type npcCreateSchema,
  type npcPatchSchema,
  type rosterHeroCreateSchema,
  type rosterHeroPatchSchema,
} from "@/lib/game/gm-campaign/organizer";
import type { CharacterBuild, HeroVitals } from "@/lib/rules/types";
import { GmCampaignError } from "./errors";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function makeInitialVitals(build: CharacterBuild, nowIso: string, overrideHp?: number): HeroVitals {
  const c = combatantFromBuild(build, { x: 0, y: 0 });
  const hp =
    overrideHp !== undefined ? Math.max(-20, Math.min(c.maxHp, overrideHp)) : c.maxHp;
  return {
    currentHp: hp,
    maxHpSnapshot: c.maxHp,
    conditions: [],
    activeEffects: [],
    updatedAt: nowIso,
  };
}

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "42P01";
}

async function withOrganizerTx<T>(
  fn: (tx: Tx) => Promise<T>,
  opts?: Parameters<typeof db.transaction>[1],
): Promise<T> {
  try {
    return await db.transaction(fn, opts);
  } catch (err) {
    if (isMissingRelationError(err)) {
      throw new GmCampaignError(
        "Tabelas do organizador de campanha pendentes de migração (execute npm run db:migrate).",
        503,
      );
    }
    throw err;
  }
}

async function requireActiveMember(tx: Tx, campaignId: string, userId: string) {
  const [member] = await tx
    .select()
    .from(gmMember)
    .where(
      and(
        eq(gmMember.campaignId, campaignId),
        eq(gmMember.userId, userId),
        eq(gmMember.status, "active"),
      ),
    );
  if (!member) throw new GmCampaignError("Acesso indisponível.", 404);
  return member;
}

async function requireGm(tx: Tx, campaignId: string, userId: string) {
  const member = await requireActiveMember(tx, campaignId, userId);
  if (member.role !== "gm") {
    throw new GmCampaignError("Apenas o mestre pode realizar esta ação.", 403);
  }
  return member;
}

async function assertSameCampaignChapter(tx: Tx, campaignId: string, chapterId: string) {
  const [row] = await tx
    .select({ id: gmChapter.id })
    .from(gmChapter)
    .where(and(eq(gmChapter.id, chapterId), eq(gmChapter.campaignId, campaignId)));
  if (!row) throw new GmCampaignError("Capítulo não encontrado nesta campanha.", 404);
}

async function assertSameCampaignLocation(tx: Tx, campaignId: string, locationId: string) {
  const [row] = await tx
    .select({ id: gmLocation.id })
    .from(gmLocation)
    .where(and(eq(gmLocation.id, locationId), eq(gmLocation.campaignId, campaignId)));
  if (!row) throw new GmCampaignError("Local não encontrado nesta campanha.", 404);
}

async function assertSameCampaignCreature(tx: Tx, campaignId: string, creatureId: string) {
  const [row] = await tx
    .select({ id: gmCreature.id })
    .from(gmCreature)
    .where(and(eq(gmCreature.id, creatureId), eq(gmCreature.campaignId, campaignId)));
  if (!row) throw new GmCampaignError("Criatura não encontrada nesta campanha.", 404);
}

async function assertSameCampaignEncounters(
  tx: Tx,
  campaignId: string,
  encounterIds: readonly string[],
) {
  const uniqueIds = [...new Set(encounterIds)];
  if (uniqueIds.length === 0) return;
  const rows = await tx
    .select({ id: gmEncounter.id })
    .from(gmEncounter)
    .where(and(eq(gmEncounter.campaignId, campaignId), inArray(gmEncounter.id, uniqueIds)));
  if (rows.length !== uniqueIds.length) {
    throw new GmCampaignError(
      "Um ou mais encontros vinculados não pertencem a esta campanha.",
      404,
    );
  }
}

async function assertSameCampaignPortraitAsset(tx: Tx, campaignId: string, assetId: string) {
  const [row] = await tx
    .select({ id: gmAsset.id, kind: gmAsset.kind, archivedAt: gmAsset.archivedAt })
    .from(gmAsset)
    .where(and(eq(gmAsset.id, assetId), eq(gmAsset.campaignId, campaignId)));
  if (!row || row.archivedAt !== null) {
    throw new GmCampaignError("Retrato não encontrado nesta campanha.", 404);
  }
  if (row.kind !== "npc-portrait") {
    throw new GmCampaignError("O arquivo selecionado não é um retrato de NPC válido.", 400);
  }
}

async function syncNpcPortraitAssetVisibility(
  tx: Tx,
  campaignId: string,
  assetId: string | null | undefined,
) {
  if (!assetId) return;
  const [asset] = await tx
    .select({ id: gmAsset.id, kind: gmAsset.kind, visibility: gmAsset.visibility })
    .from(gmAsset)
    .where(and(eq(gmAsset.id, assetId), eq(gmAsset.campaignId, campaignId)));
  if (!asset || asset.kind !== "npc-portrait") return;

  const [publicOwner] = await tx
    .select({ id: gmNpc.id })
    .from(gmNpc)
    .where(
      and(
        eq(gmNpc.campaignId, campaignId),
        eq(gmNpc.portraitAssetId, assetId),
        eq(gmNpc.visibility, "public"),
        isNull(gmNpc.archivedAt),
      ),
    )
    .limit(1);

  const desiredVisibility = publicOwner ? "public" : "gm-secret";
  if (asset.visibility !== desiredVisibility) {
    await tx
      .update(gmAsset)
      .set({ visibility: desiredVisibility, updatedAt: new Date() })
      .where(eq(gmAsset.id, assetId));
  }
}

function rowToProfile(
  campaignId: string,
  row: typeof gmCampaignProfile.$inferSelect | undefined,
  nowIso: string,
): GmCampaignProfile {
  if (!row) return defaultCampaignProfile(campaignId, nowIso);
  return {
    campaignId: row.campaignId,
    mode: row.mode,
    worldName: row.worldName,
    ...(row.premisePrivate ? { premisePrivate: row.premisePrivate } : {}),
    rulesVariant: row.rulesVariant,
    progressionMethod: row.progressionMethod,
    startingLevel: row.startingLevel,
    currentChapterId: row.currentChapterId,
    currentWhereWeAre: row.currentWhereWeAre,
    nextSessionNote: row.nextSessionNote,
    narrativePending: row.narrativePending ?? [],
    revision: row.revision,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function rowToChapter(
  row: typeof gmChapter.$inferSelect,
  currentChapterId: string | null,
): GmChapter {
  const d = row.data;
  return {
    id: row.id,
    campaignId: row.campaignId,
    chapterNumber: row.chapterNumber,
    sortOrder: row.sortOrder,
    title: row.title,
    status: row.status,
    visibility: row.visibility,
    objective: d.objective ?? "",
    publicNotes: d.publicNotes ?? "",
    ...(d.privateNotes ? { privateNotes: d.privateNotes } : {}),
    approxDateLabel: d.approxDateLabel ?? "",
    recap: d.recap ?? "",
    completedObjectives: d.completedObjectives ?? [],
    branches: d.branches ?? [],
    hooks: d.hooks ?? [],
    linkedEncounterIds: d.linkedEncounterIds ?? [],
    ...(d.endingNote ? { endingNote: d.endingNote } : {}),
    isCurrent: currentChapterId === row.id,
    revision: row.revision,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function rowToLocation(row: typeof gmLocation.$inferSelect): GmLocation {
  return {
    id: row.id,
    campaignId: row.campaignId,
    parentLocationId: row.parentLocationId,
    name: row.name,
    kind: row.kind,
    visibility: row.visibility,
    publicDescription: row.publicDescription,
    ...(row.privateNotes ? { privateNotes: row.privateNotes } : {}),
    tags: row.tags ?? [],
    revision: row.revision,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function rowToNpc(
  row: typeof gmNpc.$inferSelect,
  options?: { validPortraitAssetId?: string | null; allowedLocationId?: string | null },
): GmNpc {
  const effectivePortraitAssetId =
    options && "validPortraitAssetId" in options
      ? options.validPortraitAssetId ?? null
      : row.portraitAssetId ?? null;
  const portraitUrls = npcPortraitUrls(row.campaignId, effectivePortraitAssetId);
  const effectiveLocationId =
    options && "allowedLocationId" in options
      ? options.allowedLocationId ?? null
      : row.locationId;
  return {
    id: row.id,
    campaignId: row.campaignId,
    locationId: effectiveLocationId,
    creatureId: row.creatureId,
    name: row.name,
    titleRole: row.titleRole,
    ...(row.portraitTokenId ? { portraitTokenId: row.portraitTokenId } : {}),
    portraitAssetId: effectivePortraitAssetId,
    portraitUrl: portraitUrls?.portraitUrl ?? null,
    portraitThumbUrl: portraitUrls?.portraitThumbUrl ?? null,
    faction: row.faction,
    attitude: row.attitude,
    status: row.status,
    visibility: row.visibility,
    publicDescription: row.publicDescription,
    ...(row.secrets ? { secrets: row.secrets } : {}),
    ...(row.goals ? { goals: row.goals } : {}),
    ...(row.inventoryNotes ? { inventoryNotes: row.inventoryNotes } : {}),
    tags: row.tags ?? [],
    revision: row.revision,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function buildNpcViewsForViewer(
  tx: Tx,
  campaignId: string,
  rows: Array<typeof gmNpc.$inferSelect>,
  role: "gm" | "player",
): Promise<GmNpc[]> {
  if (rows.length === 0) return [];

  const portraitIds = Array.from(
    new Set(rows.map((r) => r.portraitAssetId).filter((id): id is string => Boolean(id))),
  );
  const validPortraitIds = new Set<string>();
  if (portraitIds.length > 0) {
    const assetRows = await tx
      .select({
        id: gmAsset.id,
        visibility: gmAsset.visibility,
        archivedAt: gmAsset.archivedAt,
        kind: gmAsset.kind,
      })
      .from(gmAsset)
      .where(
        and(
          eq(gmAsset.campaignId, campaignId),
          inArray(gmAsset.id, portraitIds),
          isNull(gmAsset.archivedAt),
        ),
      );
    for (const a of assetRows) {
      if (a.kind !== "npc-portrait") continue;
      if (role === "gm" || a.visibility === "public") {
        validPortraitIds.add(a.id);
      }
    }
  }

  let publicLocationIds: Set<string> | null = null;
  if (role !== "gm") {
    const locIds = Array.from(
      new Set(rows.map((r) => r.locationId).filter((id): id is string => Boolean(id))),
    );
    publicLocationIds = new Set<string>();
    if (locIds.length > 0) {
      const locRows = await tx
        .select({ id: gmLocation.id })
        .from(gmLocation)
        .where(
          and(
            eq(gmLocation.campaignId, campaignId),
            inArray(gmLocation.id, locIds),
            eq(gmLocation.visibility, "public"),
            isNull(gmLocation.archivedAt),
          ),
        );
      for (const loc of locRows) publicLocationIds.add(loc.id);
    }
  }

  return rows
    .map((r) => {
      const validPortraitAssetId =
        r.portraitAssetId && validPortraitIds.has(r.portraitAssetId)
          ? r.portraitAssetId
          : null;
      const allowedLocationId =
        role === "gm"
          ? r.locationId
          : r.locationId && publicLocationIds?.has(r.locationId)
            ? r.locationId
            : null;
      return projectNpcForViewer(
        rowToNpc(r, { validPortraitAssetId, allowedLocationId }),
        role,
      );
    })
    .filter((n): n is GmNpc => n !== null);
}

function rowToEntry(row: typeof gmCampaignEntry.$inferSelect): GmCampaignEntry {
  return {
    id: row.id,
    campaignId: row.campaignId,
    chapterId: row.chapterId,
    kind: row.kind,
    title: row.title,
    approxDateLabel: row.approxDateLabel,
    visibility: row.visibility,
    body: row.body,
    ...(row.privateNotes ? { privateNotes: row.privateNotes } : {}),
    sourceFormat: row.sourceFormat,
    ...(row.sourceFilename ? { sourceFilename: row.sourceFilename } : {}),
    tags: row.tags ?? [],
    contentHash: row.contentHash,
    revision: row.revision,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function rowToRosterHero(row: typeof gmCampaignRoster.$inferSelect): GmRosterHero {
  return {
    id: row.id,
    campaignId: row.campaignId,
    name: row.name,
    playerLabel: row.playerLabel,
    raceId: row.raceId,
    classId: row.classId,
    level: row.level,
    build: row.build,
    vitals: row.vitals,
    publicSummary: row.publicSummary,
    ...(row.privateNotes ? { privateNotes: row.privateNotes } : {}),
    claimedByUserId: row.claimedByUserId,
    linkedHeroId: row.linkedHeroId,
    revision: row.revision,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function ensureProfileRow(tx: Tx, campaignId: string) {
  const [existing] = await tx
    .select()
    .from(gmCampaignProfile)
    .where(eq(gmCampaignProfile.campaignId, campaignId))
    .for("update");
  if (existing) return existing;

  const [camp] = await tx
    .select({ id: gmCampaign.id })
    .from(gmCampaign)
    .where(eq(gmCampaign.id, campaignId));
  if (!camp) throw new GmCampaignError("Campanha indisponível.", 404);

  const now = new Date();
  await tx.insert(gmCampaignProfile).values({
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
    createdAt: now,
    updatedAt: now,
  });
  const [created] = await tx
    .select()
    .from(gmCampaignProfile)
    .where(eq(gmCampaignProfile.campaignId, campaignId))
    .for("update");
  return created!;
}

// =========================================================================
// Visão Geral e Perfil da Campanha
// =========================================================================

export async function getCampaignOverview(
  userId: string,
  campaignId: string,
): Promise<GmCampaignOverview> {
  return withOrganizerTx(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const isGm = member.role === "gm";
      const nowIso = new Date().toISOString();

      const [profileRow] = await tx
        .select()
        .from(gmCampaignProfile)
        .where(eq(gmCampaignProfile.campaignId, campaignId));
      const rawProfile = rowToProfile(campaignId, profileRow, nowIso);
      const profile = projectProfileForViewer(rawProfile, member.role);

      const chapterRows = await tx
        .select()
        .from(gmChapter)
        .where(and(eq(gmChapter.campaignId, campaignId), isNull(gmChapter.archivedAt)))
        .orderBy(asc(gmChapter.sortOrder), asc(gmChapter.chapterNumber));

      const visibleChapters = chapterRows
        .map((r) => projectChapterForViewer(rowToChapter(r, rawProfile.currentChapterId), member.role))
        .filter((c): c is GmChapter => c !== null);

      const progress = {
        totalChapters: visibleChapters.length,
        notStarted: visibleChapters.filter((c) => c.status === "not_started").length,
        inProgress: visibleChapters.filter((c) => c.status === "in_progress").length,
        completed: visibleChapters.filter((c) => c.status === "completed").length,
      };

      const currentChapterObj =
        visibleChapters.find((c) => c.id === rawProfile.currentChapterId) ??
        visibleChapters.find((c) => c.status === "in_progress") ??
        null;

      const rosterRows = await tx
        .select()
        .from(gmCampaignRoster)
        .where(and(eq(gmCampaignRoster.campaignId, campaignId), isNull(gmCampaignRoster.archivedAt)))
        .orderBy(asc(gmCampaignRoster.createdAt));
      const roster = rosterRows
        .map((r) => projectRosterHeroForViewer(rowToRosterHero(r), member.role))
        .filter((r): r is GmRosterHero => r !== null);

      const [locCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(gmLocation)
        .where(
          and(
            eq(gmLocation.campaignId, campaignId),
            isNull(gmLocation.archivedAt),
            ...(isGm ? [] : [eq(gmLocation.visibility, "public")]),
          ),
        );
      const [npcCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(gmNpc)
        .where(
          and(
            eq(gmNpc.campaignId, campaignId),
            isNull(gmNpc.archivedAt),
            ...(isGm ? [] : [eq(gmNpc.visibility, "public")]),
          ),
        );
      const [entryCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(gmCampaignEntry)
        .where(
          and(
            eq(gmCampaignEntry.campaignId, campaignId),
            isNull(gmCampaignEntry.archivedAt),
            ...(isGm ? [] : [eq(gmCampaignEntry.visibility, "public")]),
          ),
        );
      const [heroCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(gmHero)
        .where(
          and(
            eq(gmHero.campaignId, campaignId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        );
      const [creatureCount] = isGm
        ? await tx
            .select({ count: sql<number>`count(*)::int` })
            .from(gmCreature)
            .where(eq(gmCreature.campaignId, campaignId))
        : [{ count: 0 }];
      const [encounterCount] = isGm
        ? await tx
            .select({ count: sql<number>`count(*)::int` })
            .from(gmEncounter)
            .where(eq(gmEncounter.campaignId, campaignId))
        : [{ count: 0 }];
      const [sessionCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(gmSession)
        .where(eq(gmSession.campaignId, campaignId));

      return {
        profile: {
          ...profile,
          currentChapterId: currentChapterObj ? currentChapterObj.id : null,
        },
        progress,
        currentChapter: currentChapterObj
          ? {
              id: currentChapterObj.id,
              chapterNumber: currentChapterObj.chapterNumber,
              title: currentChapterObj.title,
              status: currentChapterObj.status,
              objective: currentChapterObj.objective,
              approxDateLabel: currentChapterObj.approxDateLabel,
            }
          : null,
        counts: {
          chapters: visibleChapters.length,
          locations: locCount?.count ?? 0,
          npcs: npcCount?.count ?? 0,
          entries: entryCount?.count ?? 0,
          rosterHeroes: roster.length,
          joinedHeroes: heroCount?.count ?? 0,
          creatures: creatureCount?.count ?? 0,
          encounters: encounterCount?.count ?? 0,
          sessions: sessionCount?.count ?? 0,
        },
        roster,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function upsertCampaignProfile(
  userId: string,
  campaignId: string,
  input: z.infer<typeof campaignProfilePatchSchema>,
): Promise<GmCampaignProfile> {
  return withOrganizerTx(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const existing = await ensureProfileRow(tx, campaignId);
    if (
      input.expectedRevision !== undefined &&
      existing.revision !== input.expectedRevision
    ) {
      throw new GmCampaignError(
        "O perfil da campanha foi atualizado em outra aba. Recarregue antes de salvar.",
        409,
        existing.revision,
      );
    }
    if (input.currentChapterId) {
      await assertSameCampaignChapter(tx, campaignId, input.currentChapterId);
    }

    const now = new Date();
    const nextRevision = existing.revision + 1;
    await tx
      .update(gmCampaignProfile)
      .set({
        ...(input.mode !== undefined ? { mode: input.mode } : {}),
        ...(input.worldName !== undefined ? { worldName: input.worldName } : {}),
        ...(input.premisePrivate !== undefined ? { premisePrivate: input.premisePrivate } : {}),
        ...(input.rulesVariant !== undefined ? { rulesVariant: input.rulesVariant } : {}),
        ...(input.progressionMethod !== undefined
          ? { progressionMethod: input.progressionMethod }
          : {}),
        ...(input.startingLevel !== undefined ? { startingLevel: input.startingLevel } : {}),
        ...(input.currentChapterId !== undefined
          ? { currentChapterId: input.currentChapterId }
          : {}),
        ...(input.currentWhereWeAre !== undefined
          ? { currentWhereWeAre: input.currentWhereWeAre }
          : {}),
        ...(input.nextSessionNote !== undefined ? { nextSessionNote: input.nextSessionNote } : {}),
        ...(input.narrativePending !== undefined
          ? { narrativePending: input.narrativePending }
          : {}),
        revision: nextRevision,
        updatedAt: now,
      })
      .where(eq(gmCampaignProfile.campaignId, campaignId));

    const [updated] = await tx
      .select()
      .from(gmCampaignProfile)
      .where(eq(gmCampaignProfile.campaignId, campaignId));
    return rowToProfile(campaignId, updated, now.toISOString());
  });
}

// =========================================================================
// Capítulos (gm_chapter)
// =========================================================================

export async function listCampaignChapters(
  userId: string,
  campaignId: string,
  options?: { includeArchived?: boolean },
): Promise<GmChapter[]> {
  return withOrganizerTx(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const [profileRow] = await tx
        .select({ currentChapterId: gmCampaignProfile.currentChapterId })
        .from(gmCampaignProfile)
        .where(eq(gmCampaignProfile.campaignId, campaignId));
      const currentId = profileRow?.currentChapterId ?? null;

      const includeArchived = member.role === "gm" && Boolean(options?.includeArchived);
      const rows = await tx
        .select()
        .from(gmChapter)
        .where(
          includeArchived
            ? eq(gmChapter.campaignId, campaignId)
            : and(eq(gmChapter.campaignId, campaignId), isNull(gmChapter.archivedAt)),
        )
        .orderBy(asc(gmChapter.sortOrder), asc(gmChapter.chapterNumber), asc(gmChapter.createdAt));

      return rows
        .map((r) => projectChapterForViewer(rowToChapter(r, currentId), member.role))
        .filter((c): c is GmChapter => c !== null);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function createCampaignChapterTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  input: z.infer<typeof chapterCreateSchema>,
  options?: { validateEncounterLinks?: boolean },
): Promise<GmChapter> {
  await requireGm(tx, campaignId, userId);
  if (options?.validateEncounterLinks && input.linkedEncounterIds.length > 0) {
    await assertSameCampaignEncounters(tx, campaignId, input.linkedEncounterIds);
  }
  const profile = await ensureProfileRow(tx, campaignId);
  const [orderRow] = await tx
    .select({ maxSort: sql<number>`coalesce(max(${gmChapter.sortOrder}), -1)::int` })
    .from(gmChapter)
    .where(eq(gmChapter.campaignId, campaignId));

  const id = randomUUID();
  const now = new Date();
  const sortOrder = input.sortOrder ?? (orderRow?.maxSort ?? -1) + 1;
  const data: GmChapterData = {
    schemaVersion: 1,
    objective: input.objective,
    publicNotes: input.publicNotes,
    ...(input.privateNotes ? { privateNotes: input.privateNotes } : {}),
    approxDateLabel: input.approxDateLabel,
    recap: input.recap,
    completedObjectives: input.completedObjectives,
    branches: input.branches,
    hooks: input.hooks,
    linkedEncounterIds: input.linkedEncounterIds,
    ...(input.endingNote ? { endingNote: input.endingNote } : {}),
  };

  await tx.insert(gmChapter).values({
    id,
    campaignId,
    chapterNumber: input.chapterNumber,
    sortOrder,
    title: input.title,
    status: input.status,
    visibility: input.visibility,
    data,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  });

  let currentId = profile.currentChapterId;
  if (input.markAsCurrent) {
    currentId = id;
    await tx
      .update(gmCampaignProfile)
      .set({
        currentChapterId: id,
        revision: profile.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmCampaignProfile.campaignId, campaignId));
  }

  const [created] = await tx.select().from(gmChapter).where(eq(gmChapter.id, id));
  return rowToChapter(created!, currentId);
}

export async function createCampaignChapter(
  userId: string,
  campaignId: string,
  input: z.infer<typeof chapterCreateSchema>,
): Promise<GmChapter> {
  return withOrganizerTx((tx) => createCampaignChapterTx(tx, userId, campaignId, input));
}

export async function updateCampaignChapterTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  chapterId: string,
  input: z.infer<typeof chapterPatchSchema>,
  options?: {
    requireExpectedRevision?: boolean;
    rejectArchived?: boolean;
    requireStillGmSecret?: boolean;
    validateEncounterLinks?: boolean;
  },
): Promise<GmChapter> {
  await requireGm(tx, campaignId, userId);
  const [existing] = await tx
    .select()
    .from(gmChapter)
    .where(and(eq(gmChapter.id, chapterId), eq(gmChapter.campaignId, campaignId)))
    .for("update");
  if (!existing) throw new GmCampaignError("Capítulo não encontrado.", 404);
  if (options?.rejectArchived && existing.archivedAt !== null) {
    throw new GmCampaignError(
      "Capítulo arquivado não pode ser editado pelo Copiloto MCP.",
      409,
      existing.revision,
    );
  }
  if (options?.requireStillGmSecret && existing.visibility !== "gm-secret") {
    throw new GmCampaignError(
      "ALREADY_VISIBLE_TO_PLAYERS: Este capítulo já foi tornado visível aos jogadores pelo mestre e não pode ser alterado via MCP.",
      409,
      existing.revision,
    );
  }
  if (options?.requireExpectedRevision && input.expectedRevision === undefined) {
    throw new GmCampaignError("expectedRevision é obrigatório para editar este capítulo.", 400);
  }
  if (
    input.expectedRevision !== undefined &&
    existing.revision !== input.expectedRevision
  ) {
    throw new GmCampaignError(
      "Este capítulo foi modificado em outra aba. Recarregue antes de salvar.",
      409,
      existing.revision,
    );
  }
  if (options?.validateEncounterLinks && input.linkedEncounterIds !== undefined) {
    await assertSameCampaignEncounters(tx, campaignId, input.linkedEncounterIds);
  }

  const now = new Date();
  const nextData: GmChapterData = {
    schemaVersion: 1,
    objective: input.objective ?? existing.data.objective ?? "",
    publicNotes: input.publicNotes ?? existing.data.publicNotes ?? "",
    ...(input.privateNotes !== undefined
      ? input.privateNotes
        ? { privateNotes: input.privateNotes }
        : {}
      : existing.data.privateNotes
        ? { privateNotes: existing.data.privateNotes }
        : {}),
    approxDateLabel: input.approxDateLabel ?? existing.data.approxDateLabel ?? "",
    recap: input.recap ?? existing.data.recap ?? "",
    completedObjectives: input.completedObjectives ?? existing.data.completedObjectives ?? [],
    branches: input.branches ?? existing.data.branches ?? [],
    hooks: input.hooks ?? existing.data.hooks ?? [],
    linkedEncounterIds: input.linkedEncounterIds ?? existing.data.linkedEncounterIds ?? [],
    ...(input.endingNote !== undefined
      ? input.endingNote
        ? { endingNote: input.endingNote }
        : {}
      : existing.data.endingNote
        ? { endingNote: existing.data.endingNote }
        : {}),
  };

  await tx
    .update(gmChapter)
    .set({
      ...(input.chapterNumber !== undefined ? { chapterNumber: input.chapterNumber } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
      data: nextData,
      revision: existing.revision + 1,
      updatedAt: now,
    })
    .where(eq(gmChapter.id, chapterId));

  const profile = await ensureProfileRow(tx, campaignId);
  let currentId = profile.currentChapterId;
  if (input.markAsCurrent === true) {
    currentId = chapterId;
    await tx
      .update(gmCampaignProfile)
      .set({
        currentChapterId: chapterId,
        revision: profile.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmCampaignProfile.campaignId, campaignId));
  } else if (input.markAsCurrent === false && currentId === chapterId) {
    currentId = null;
    await tx
      .update(gmCampaignProfile)
      .set({
        currentChapterId: null,
        revision: profile.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmCampaignProfile.campaignId, campaignId));
  }

  const [updated] = await tx.select().from(gmChapter).where(eq(gmChapter.id, chapterId));
  return rowToChapter(updated!, currentId);
}

export async function updateCampaignChapter(
  userId: string,
  campaignId: string,
  chapterId: string,
  input: z.infer<typeof chapterPatchSchema>,
): Promise<GmChapter> {
  return withOrganizerTx((tx) =>
    updateCampaignChapterTx(tx, userId, campaignId, chapterId, input),
  );
}

export async function setCurrentCampaignChapter(
  userId: string,
  campaignId: string,
  chapterId: string,
) {
  return withOrganizerTx(async (tx) => {
    await requireGm(tx, campaignId, userId);
    await assertSameCampaignChapter(tx, campaignId, chapterId);
    const profile = await ensureProfileRow(tx, campaignId);
    const now = new Date();
    await tx
      .update(gmCampaignProfile)
      .set({
        currentChapterId: chapterId,
        revision: profile.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmCampaignProfile.campaignId, campaignId));
    return { ok: true, currentChapterId: chapterId };
  });
}

export async function archiveCampaignChapter(
  userId: string,
  campaignId: string,
  chapterId: string,
) {
  return withOrganizerTx(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmChapter)
      .where(and(eq(gmChapter.id, chapterId), eq(gmChapter.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Capítulo não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmChapter)
      .set({ archivedAt: now, revision: existing.revision + 1, updatedAt: now })
      .where(eq(gmChapter.id, chapterId));

    const [profile] = await tx
      .select()
      .from(gmCampaignProfile)
      .where(eq(gmCampaignProfile.campaignId, campaignId))
      .for("update");
    if (profile && profile.currentChapterId === chapterId) {
      await tx
        .update(gmCampaignProfile)
        .set({ currentChapterId: null, revision: profile.revision + 1, updatedAt: now })
        .where(eq(gmCampaignProfile.campaignId, campaignId));
    }
    return { ok: true, id: chapterId, archivedAt: now.toISOString() };
  });
}

export async function restoreCampaignChapter(
  userId: string,
  campaignId: string,
  chapterId: string,
): Promise<GmChapter> {
  return withOrganizerTx(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmChapter)
      .where(and(eq(gmChapter.id, chapterId), eq(gmChapter.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Capítulo não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmChapter)
      .set({ archivedAt: null, revision: existing.revision + 1, updatedAt: now })
      .where(eq(gmChapter.id, chapterId));
    const [profile] = await tx
      .select({ currentChapterId: gmCampaignProfile.currentChapterId })
      .from(gmCampaignProfile)
      .where(eq(gmCampaignProfile.campaignId, campaignId));
    const [restored] = await tx.select().from(gmChapter).where(eq(gmChapter.id, chapterId));
    return rowToChapter(restored!, profile?.currentChapterId ?? null);
  });
}

// =========================================================================
// Locais (gm_location)
// =========================================================================

export async function listCampaignLocations(
  userId: string,
  campaignId: string,
  options?: { includeArchived?: boolean },
): Promise<GmLocation[]> {
  return withOrganizerTx(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const includeArchived = member.role === "gm" && Boolean(options?.includeArchived);
      const rows = await tx
        .select()
        .from(gmLocation)
        .where(
          includeArchived
            ? eq(gmLocation.campaignId, campaignId)
            : and(eq(gmLocation.campaignId, campaignId), isNull(gmLocation.archivedAt)),
        )
        .orderBy(asc(gmLocation.name));
      return rows
        .map((r) => projectLocationForViewer(rowToLocation(r), member.role))
        .filter((l): l is GmLocation => l !== null);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function createCampaignLocationTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  input: z.infer<typeof locationCreateSchema>,
): Promise<GmLocation> {
  await requireGm(tx, campaignId, userId);
  if (input.parentLocationId) {
    await assertSameCampaignLocation(tx, campaignId, input.parentLocationId);
  }
  const id = randomUUID();
  const now = new Date();
  await tx.insert(gmLocation).values({
    id,
    campaignId,
    parentLocationId: input.parentLocationId ?? null,
    name: input.name,
    kind: input.kind,
    visibility: input.visibility,
    publicDescription: input.publicDescription,
    privateNotes: input.privateNotes ?? null,
    tags: input.tags,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  });
  const [created] = await tx.select().from(gmLocation).where(eq(gmLocation.id, id));
  return rowToLocation(created!);
}

export async function createCampaignLocation(
  userId: string,
  campaignId: string,
  input: z.infer<typeof locationCreateSchema>,
): Promise<GmLocation> {
  return withOrganizerTx((tx) => createCampaignLocationTx(tx, userId, campaignId, input));
}

export async function updateCampaignLocationTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  locationId: string,
  input: z.infer<typeof locationPatchSchema>,
  options?: {
    requireExpectedRevision?: boolean;
    rejectArchived?: boolean;
    requireStillGmSecret?: boolean;
  },
): Promise<GmLocation> {
  await requireGm(tx, campaignId, userId);
  const [existing] = await tx
    .select()
    .from(gmLocation)
    .where(and(eq(gmLocation.id, locationId), eq(gmLocation.campaignId, campaignId)))
    .for("update");
  if (!existing) throw new GmCampaignError("Local não encontrado.", 404);
  if (options?.rejectArchived && existing.archivedAt !== null) {
    throw new GmCampaignError(
      "Local arquivado não pode ser editado pelo Copiloto MCP.",
      409,
      existing.revision,
    );
  }
  if (options?.requireStillGmSecret && existing.visibility !== "gm-secret") {
    throw new GmCampaignError(
      "ALREADY_VISIBLE_TO_PLAYERS: Este local já foi tornado visível aos jogadores pelo mestre e não pode ser alterado via MCP.",
      409,
      existing.revision,
    );
  }
  if (options?.requireExpectedRevision && input.expectedRevision === undefined) {
    throw new GmCampaignError("expectedRevision é obrigatório para editar este local.", 400);
  }
  if (
    input.expectedRevision !== undefined &&
    existing.revision !== input.expectedRevision
  ) {
    throw new GmCampaignError(
      "Este local foi modificado em outra aba. Recarregue antes de salvar.",
      409,
      existing.revision,
    );
  }
  if (input.parentLocationId === locationId) {
    throw new GmCampaignError("Um local não pode ser pai de si mesmo.", 400);
  }
  if (input.parentLocationId) {
    await assertSameCampaignLocation(tx, campaignId, input.parentLocationId);
  }
  const now = new Date();
  await tx
    .update(gmLocation)
    .set({
      ...(input.parentLocationId !== undefined
        ? { parentLocationId: input.parentLocationId }
        : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.kind !== undefined ? { kind: input.kind } : {}),
      ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
      ...(input.publicDescription !== undefined
        ? { publicDescription: input.publicDescription }
        : {}),
      ...(input.privateNotes !== undefined ? { privateNotes: input.privateNotes } : {}),
      ...(input.tags !== undefined ? { tags: input.tags } : {}),
      revision: existing.revision + 1,
      updatedAt: now,
    })
    .where(eq(gmLocation.id, locationId));
  const [updated] = await tx.select().from(gmLocation).where(eq(gmLocation.id, locationId));
  return rowToLocation(updated!);
}

export async function updateCampaignLocation(
  userId: string,
  campaignId: string,
  locationId: string,
  input: z.infer<typeof locationPatchSchema>,
): Promise<GmLocation> {
  return withOrganizerTx((tx) =>
    updateCampaignLocationTx(tx, userId, campaignId, locationId, input),
  );
}

export async function archiveCampaignLocation(
  userId: string,
  campaignId: string,
  locationId: string,
) {
  return withOrganizerTx(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmLocation)
      .where(and(eq(gmLocation.id, locationId), eq(gmLocation.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Local não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmLocation)
      .set({ archivedAt: now, revision: existing.revision + 1, updatedAt: now })
      .where(eq(gmLocation.id, locationId));
    return { ok: true, id: locationId, archivedAt: now.toISOString() };
  });
}

export async function restoreCampaignLocation(
  userId: string,
  campaignId: string,
  locationId: string,
): Promise<GmLocation> {
  return withOrganizerTx(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmLocation)
      .where(and(eq(gmLocation.id, locationId), eq(gmLocation.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Local não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmLocation)
      .set({ archivedAt: null, revision: existing.revision + 1, updatedAt: now })
      .where(eq(gmLocation.id, locationId));
    const [restored] = await tx.select().from(gmLocation).where(eq(gmLocation.id, locationId));
    return rowToLocation(restored!);
  });
}

// =========================================================================
// NPCs (gm_npc — referencia gm_creature sem duplicar ficha tática)
// =========================================================================

export async function listCampaignNpcs(
  userId: string,
  campaignId: string,
  options?: { includeArchived?: boolean },
): Promise<GmNpc[]> {
  return withOrganizerTx(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const includeArchived = member.role === "gm" && Boolean(options?.includeArchived);
      const rows = await tx
        .select()
        .from(gmNpc)
        .where(
          includeArchived
            ? eq(gmNpc.campaignId, campaignId)
            : and(eq(gmNpc.campaignId, campaignId), isNull(gmNpc.archivedAt)),
        )
        .orderBy(asc(gmNpc.name));
      return buildNpcViewsForViewer(tx, campaignId, rows, member.role);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function getCampaignNpc(
  userId: string,
  campaignId: string,
  npcId: string,
): Promise<GmNpc> {
  return withOrganizerTx(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const [row] = await tx
        .select()
        .from(gmNpc)
        .where(and(eq(gmNpc.id, npcId), eq(gmNpc.campaignId, campaignId)));
      if (!row) throw new GmCampaignError("NPC não encontrado.", 404);
      const [projected] = await buildNpcViewsForViewer(tx, campaignId, [row], member.role);
      if (!projected) throw new GmCampaignError("NPC não encontrado.", 404);
      return projected;
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function createCampaignNpcTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  input: z.infer<typeof npcCreateSchema>,
): Promise<GmNpc> {
  await requireGm(tx, campaignId, userId);
  if (input.locationId) {
    await assertSameCampaignLocation(tx, campaignId, input.locationId);
  }
  if (input.creatureId) {
    await assertSameCampaignCreature(tx, campaignId, input.creatureId);
  }
  if (input.portraitAssetId) {
    await assertSameCampaignPortraitAsset(tx, campaignId, input.portraitAssetId);
  }
  const id = randomUUID();
  const now = new Date();
  await tx.insert(gmNpc).values({
    id,
    campaignId,
    locationId: input.locationId ?? null,
    creatureId: input.creatureId ?? null,
    name: input.name,
    titleRole: input.titleRole,
    portraitTokenId: input.portraitTokenId ?? null,
    portraitAssetId: input.portraitAssetId ?? null,
    faction: input.faction,
    attitude: input.attitude,
    status: input.status,
    visibility: input.visibility,
    publicDescription: input.publicDescription,
    secrets: input.secrets ?? null,
    goals: input.goals ?? null,
    inventoryNotes: input.inventoryNotes ?? null,
    tags: input.tags,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  });
  await syncNpcPortraitAssetVisibility(tx, campaignId, input.portraitAssetId);
  const [created] = await tx.select().from(gmNpc).where(eq(gmNpc.id, id));
  const [view] = await buildNpcViewsForViewer(tx, campaignId, [created!], "gm");
  return view!;
}

export async function createCampaignNpc(
  userId: string,
  campaignId: string,
  input: z.infer<typeof npcCreateSchema>,
): Promise<GmNpc> {
  return withOrganizerTx((tx) => createCampaignNpcTx(tx, userId, campaignId, input));
}

export async function updateCampaignNpcTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  npcId: string,
  input: z.infer<typeof npcPatchSchema>,
  options?: { requireExpectedRevision?: boolean; rejectArchived?: boolean },
): Promise<GmNpc> {
  await requireGm(tx, campaignId, userId);
  const [existing] = await tx
    .select()
    .from(gmNpc)
    .where(and(eq(gmNpc.id, npcId), eq(gmNpc.campaignId, campaignId)))
    .for("update");
  if (!existing) throw new GmCampaignError("NPC não encontrado.", 404);
  if (options?.rejectArchived && existing.archivedAt !== null) {
    throw new GmCampaignError(
      "NPC arquivado não pode ser editado pelo Copiloto MCP.",
      409,
      existing.revision,
    );
  }
  if (options?.requireExpectedRevision && input.expectedRevision === undefined) {
    throw new GmCampaignError(
      "expectedRevision é obrigatório para editar este NPC.",
      400,
    );
  }
  if (
    input.expectedRevision !== undefined &&
    existing.revision !== input.expectedRevision
  ) {
    throw new GmCampaignError(
      "Este NPC foi modificado em outra aba. Recarregue antes de salvar.",
      409,
      existing.revision,
    );
  }
  if (input.locationId) {
    await assertSameCampaignLocation(tx, campaignId, input.locationId);
  }
  if (input.creatureId) {
    await assertSameCampaignCreature(tx, campaignId, input.creatureId);
  }
  if (input.portraitAssetId) {
    await assertSameCampaignPortraitAsset(tx, campaignId, input.portraitAssetId);
  }
  const previousPortraitAssetId = existing.portraitAssetId;
  const now = new Date();
  await tx
    .update(gmNpc)
    .set({
      ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
      ...(input.creatureId !== undefined ? { creatureId: input.creatureId } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.titleRole !== undefined ? { titleRole: input.titleRole } : {}),
      ...(input.portraitTokenId !== undefined
        ? { portraitTokenId: input.portraitTokenId || null }
        : {}),
      ...(input.portraitAssetId !== undefined
        ? { portraitAssetId: input.portraitAssetId }
        : {}),
      ...(input.faction !== undefined ? { faction: input.faction } : {}),
      ...(input.attitude !== undefined ? { attitude: input.attitude } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
      ...(input.publicDescription !== undefined
        ? { publicDescription: input.publicDescription }
        : {}),
      ...(input.secrets !== undefined ? { secrets: input.secrets } : {}),
      ...(input.goals !== undefined ? { goals: input.goals } : {}),
      ...(input.inventoryNotes !== undefined ? { inventoryNotes: input.inventoryNotes } : {}),
      ...(input.tags !== undefined ? { tags: input.tags } : {}),
      revision: existing.revision + 1,
      updatedAt: now,
    })
    .where(eq(gmNpc.id, npcId));
  const [updated] = await tx.select().from(gmNpc).where(eq(gmNpc.id, npcId));
  await syncNpcPortraitAssetVisibility(tx, campaignId, updated?.portraitAssetId);
  if (
    previousPortraitAssetId &&
    previousPortraitAssetId !== updated?.portraitAssetId
  ) {
    await syncNpcPortraitAssetVisibility(tx, campaignId, previousPortraitAssetId);
  }
  const [view] = await buildNpcViewsForViewer(tx, campaignId, [updated!], "gm");
  return view!;
}

export async function updateCampaignNpc(
  userId: string,
  campaignId: string,
  npcId: string,
  input: z.infer<typeof npcPatchSchema>,
): Promise<GmNpc> {
  return withOrganizerTx((tx) => updateCampaignNpcTx(tx, userId, campaignId, npcId, input));
}

export async function archiveCampaignNpc(userId: string, campaignId: string, npcId: string) {
  return withOrganizerTx(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmNpc)
      .where(and(eq(gmNpc.id, npcId), eq(gmNpc.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("NPC não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmNpc)
      .set({ archivedAt: now, revision: existing.revision + 1, updatedAt: now })
      .where(eq(gmNpc.id, npcId));
    await syncNpcPortraitAssetVisibility(tx, campaignId, existing.portraitAssetId);
    return { ok: true, id: npcId, archivedAt: now.toISOString() };
  });
}

export async function restoreCampaignNpc(
  userId: string,
  campaignId: string,
  npcId: string,
): Promise<GmNpc> {
  return withOrganizerTx(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmNpc)
      .where(and(eq(gmNpc.id, npcId), eq(gmNpc.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("NPC não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmNpc)
      .set({ archivedAt: null, revision: existing.revision + 1, updatedAt: now })
      .where(eq(gmNpc.id, npcId));
    await syncNpcPortraitAssetVisibility(tx, campaignId, existing.portraitAssetId);
    const [restored] = await tx.select().from(gmNpc).where(eq(gmNpc.id, npcId));
    const [view] = await buildNpcViewsForViewer(tx, campaignId, [restored!], "gm");
    return view!;
  });
}

// =========================================================================
// Diário Histórico & Notas (gm_campaign_entry)
// =========================================================================

export async function listCampaignEntries(
  userId: string,
  campaignId: string,
  options?: { includeArchived?: boolean },
): Promise<GmCampaignEntry[]> {
  return withOrganizerTx(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const includeArchived = member.role === "gm" && Boolean(options?.includeArchived);
      const rows = await tx
        .select()
        .from(gmCampaignEntry)
        .where(
          includeArchived
            ? eq(gmCampaignEntry.campaignId, campaignId)
            : and(eq(gmCampaignEntry.campaignId, campaignId), isNull(gmCampaignEntry.archivedAt)),
        )
        .orderBy(desc(gmCampaignEntry.updatedAt));
      return rows
        .map((r) => projectEntryForViewer(rowToEntry(r), member.role))
        .filter((e): e is GmCampaignEntry => e !== null);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function createCampaignEntryTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  input: z.infer<typeof entryCreateSchema>,
): Promise<GmCampaignEntry> {
  await requireGm(tx, campaignId, userId);
  if (input.chapterId) {
    await assertSameCampaignChapter(tx, campaignId, input.chapterId);
  }
  const id = randomUUID();
  const now = new Date();
  const contentHash = computeEntryContentHash(input.title, input.body);
  await tx.insert(gmCampaignEntry).values({
    id,
    campaignId,
    chapterId: input.chapterId ?? null,
    kind: input.kind,
    title: input.title,
    approxDateLabel: input.approxDateLabel,
    visibility: input.visibility,
    body: input.body,
    privateNotes: input.privateNotes ?? null,
    sourceFormat: input.sourceFormat,
    sourceFilename: input.sourceFilename ?? null,
    tags: input.tags,
    contentHash,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  });
  const [created] = await tx.select().from(gmCampaignEntry).where(eq(gmCampaignEntry.id, id));
  return rowToEntry(created!);
}

export async function createCampaignEntry(
  userId: string,
  campaignId: string,
  input: z.infer<typeof entryCreateSchema>,
): Promise<GmCampaignEntry> {
  return withOrganizerTx((tx) => createCampaignEntryTx(tx, userId, campaignId, input));
}

export async function updateCampaignEntryTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  entryId: string,
  input: z.infer<typeof entryPatchSchema>,
  options?: {
    requireExpectedRevision?: boolean;
    rejectArchived?: boolean;
    requireStillGmSecret?: boolean;
  },
): Promise<GmCampaignEntry> {
  await requireGm(tx, campaignId, userId);
  const [existing] = await tx
    .select()
    .from(gmCampaignEntry)
    .where(and(eq(gmCampaignEntry.id, entryId), eq(gmCampaignEntry.campaignId, campaignId)))
    .for("update");
  if (!existing) throw new GmCampaignError("Registro de diário não encontrado.", 404);
  if (options?.rejectArchived && existing.archivedAt !== null) {
    throw new GmCampaignError(
      "Registro arquivado não pode ser editado pelo Copiloto MCP.",
      409,
      existing.revision,
    );
  }
  if (options?.requireStillGmSecret && existing.visibility !== "gm-secret") {
    throw new GmCampaignError(
      "ALREADY_VISIBLE_TO_PLAYERS: Esta anotação já foi tornada visível aos jogadores pelo mestre e não pode ser alterada via MCP.",
      409,
      existing.revision,
    );
  }
  if (options?.requireExpectedRevision && input.expectedRevision === undefined) {
    throw new GmCampaignError("expectedRevision é obrigatório para editar este registro.", 400);
  }
  if (
    input.expectedRevision !== undefined &&
    existing.revision !== input.expectedRevision
  ) {
    throw new GmCampaignError(
      "Este registro foi modificado em outra aba. Recarregue antes de salvar.",
      409,
      existing.revision,
    );
  }
  if (input.chapterId) {
    await assertSameCampaignChapter(tx, campaignId, input.chapterId);
  }
  const nextTitle = input.title ?? existing.title;
  const nextBody = input.body ?? existing.body;
  const now = new Date();
  await tx
    .update(gmCampaignEntry)
    .set({
      ...(input.chapterId !== undefined ? { chapterId: input.chapterId } : {}),
      ...(input.kind !== undefined ? { kind: input.kind } : {}),
      title: nextTitle,
      ...(input.approxDateLabel !== undefined
        ? { approxDateLabel: input.approxDateLabel }
        : {}),
      ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
      body: nextBody,
      ...(input.privateNotes !== undefined ? { privateNotes: input.privateNotes } : {}),
      ...(input.tags !== undefined ? { tags: input.tags } : {}),
      contentHash: computeEntryContentHash(nextTitle, nextBody),
      revision: existing.revision + 1,
      updatedAt: now,
    })
    .where(eq(gmCampaignEntry.id, entryId));
  const [updated] = await tx
    .select()
    .from(gmCampaignEntry)
    .where(eq(gmCampaignEntry.id, entryId));
  return rowToEntry(updated!);
}

export async function updateCampaignEntry(
  userId: string,
  campaignId: string,
  entryId: string,
  input: z.infer<typeof entryPatchSchema>,
): Promise<GmCampaignEntry> {
  return withOrganizerTx((tx) =>
    updateCampaignEntryTx(tx, userId, campaignId, entryId, input),
  );
}

export async function archiveCampaignEntry(
  userId: string,
  campaignId: string,
  entryId: string,
) {
  return withOrganizerTx(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmCampaignEntry)
      .where(and(eq(gmCampaignEntry.id, entryId), eq(gmCampaignEntry.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Registro de diário não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmCampaignEntry)
      .set({ archivedAt: now, revision: existing.revision + 1, updatedAt: now })
      .where(eq(gmCampaignEntry.id, entryId));
    return { ok: true, id: entryId, archivedAt: now.toISOString() };
  });
}

export async function restoreCampaignEntry(
  userId: string,
  campaignId: string,
  entryId: string,
): Promise<GmCampaignEntry> {
  return withOrganizerTx(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmCampaignEntry)
      .where(and(eq(gmCampaignEntry.id, entryId), eq(gmCampaignEntry.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Registro de diário não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmCampaignEntry)
      .set({ archivedAt: null, revision: existing.revision + 1, updatedAt: now })
      .where(eq(gmCampaignEntry.id, entryId));
    const [restored] = await tx
      .select()
      .from(gmCampaignEntry)
      .where(eq(gmCampaignEntry.id, entryId));
    return rowToEntry(restored!);
  });
}

// =========================================================================
// Elenco Pré-cadastrado / Reivindicável (gm_campaign_roster)
// =========================================================================

export async function listCampaignRoster(
  userId: string,
  campaignId: string,
  options?: { includeArchived?: boolean },
): Promise<GmRosterHero[]> {
  return withOrganizerTx(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const includeArchived = member.role === "gm" && Boolean(options?.includeArchived);
      const rows = await tx
        .select()
        .from(gmCampaignRoster)
        .where(
          includeArchived
            ? eq(gmCampaignRoster.campaignId, campaignId)
            : and(eq(gmCampaignRoster.campaignId, campaignId), isNull(gmCampaignRoster.archivedAt)),
        )
        .orderBy(asc(gmCampaignRoster.createdAt));
      return rows
        .map((r) => projectRosterHeroForViewer(rowToRosterHero(r), member.role))
        .filter((h): h is GmRosterHero => h !== null);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function createRosterHeroTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  input: z.infer<typeof rosterHeroCreateSchema> & { validatedBuild?: CharacterBuild },
): Promise<GmRosterHero> {
  await requireGm(tx, campaignId, userId);
  const id = randomUUID();
  const now = new Date();
  const nowIso = now.toISOString();

  const build: CharacterBuild = input.validatedBuild
    ? {
        ...structuredClone(input.validatedBuild),
        id,
        name: input.name,
        ownerId: undefined,
      }
    : {
        ...generateCharacter({
          classId: input.classId,
          raceId: input.raceId,
          level: input.level,
          name: input.name,
          seed: input.seed ?? randomInt(1, 2147483647),
        }),
        id,
        name: input.name,
        ownerId: undefined,
      };

  const vitals = makeInitialVitals(build, nowIso, input.currentHp);

  await tx.insert(gmCampaignRoster).values({
    id,
    campaignId,
    name: build.name,
    playerLabel: input.playerLabel,
    raceId: build.raceId,
    classId: build.classId,
    level: build.level,
    build,
    vitals,
    publicSummary: input.publicSummary,
    privateNotes: input.privateNotes ?? null,
    claimedByUserId: null,
    linkedHeroId: null,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  });
  const [created] = await tx
    .select()
    .from(gmCampaignRoster)
    .where(eq(gmCampaignRoster.id, id));
  return rowToRosterHero(created!);
}

export async function createRosterHero(
  userId: string,
  campaignId: string,
  input: z.infer<typeof rosterHeroCreateSchema>,
): Promise<GmRosterHero> {
  return withOrganizerTx((tx) => createRosterHeroTx(tx, userId, campaignId, input));
}

export async function updateRosterHeroTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  rosterId: string,
  input: z.infer<typeof rosterHeroPatchSchema> & { validatedBuild?: CharacterBuild },
  options?: {
    requireExpectedRevision?: boolean;
    rejectArchived?: boolean;
    rejectClaimed?: boolean;
  },
): Promise<GmRosterHero> {
  await requireGm(tx, campaignId, userId);
  const [existing] = await tx
    .select()
    .from(gmCampaignRoster)
    .where(and(eq(gmCampaignRoster.id, rosterId), eq(gmCampaignRoster.campaignId, campaignId)))
    .for("update");
  if (!existing) throw new GmCampaignError("Personagem do elenco não encontrado.", 404);
  if (options?.rejectArchived && existing.archivedAt !== null) {
    throw new GmCampaignError(
      "Personagem do elenco arquivado não pode ser revisado pelo Copiloto MCP.",
      409,
      existing.revision,
    );
  }
  if (
    options?.rejectClaimed &&
    (existing.claimedByUserId !== null || existing.linkedHeroId !== null)
  ) {
    throw new GmCampaignError(
      "Este herói já foi assumido por um jogador e não pode ser alterado pelo Copiloto MCP.",
      409,
      existing.revision,
    );
  }
  if (options?.requireExpectedRevision && input.expectedRevision === undefined) {
    throw new GmCampaignError(
      "expectedRevision é obrigatório para atualizar este herói pré-cadastrado.",
      400,
    );
  }
  if (
    input.expectedRevision !== undefined &&
    existing.revision !== input.expectedRevision
  ) {
    throw new GmCampaignError(
      "Este personagem foi modificado em outra aba. Recarregue antes de salvar.",
      409,
      existing.revision,
    );
  }

  const now = new Date();
  const nowIso = now.toISOString();
  let nextName = input.name ?? existing.name;
  let nextClass = input.classId ?? existing.classId;
  let nextRace = input.raceId ?? existing.raceId;
  let nextLevel = input.level ?? existing.level;

  let nextBuild = structuredClone(existing.build);
  let nextVitals = structuredClone(existing.vitals);

  if (input.validatedBuild) {
    nextName = input.name ?? input.validatedBuild.name;
    nextBuild = {
      ...structuredClone(input.validatedBuild),
      id: existing.id,
      name: nextName,
      ownerId: undefined,
    };
    nextRace = nextBuild.raceId;
    nextClass = nextBuild.classId;
    nextLevel = nextBuild.level;
    nextVitals = makeInitialVitals(nextBuild, nowIso, input.currentHp);
  } else if (
    nextClass !== existing.classId ||
    nextLevel !== existing.level ||
    nextRace !== existing.raceId
  ) {
    const regen = generateCharacter({
      classId: nextClass,
      raceId: nextRace,
      level: nextLevel,
      name: nextName,
      seed: randomInt(1, 2147483647),
    });
    nextBuild = { ...regen, id: existing.id, name: nextName, ownerId: undefined };
    nextVitals = makeInitialVitals(nextBuild, nowIso, input.currentHp);
  } else {
    nextBuild.name = nextName;
    if (input.currentHp !== undefined) {
      nextVitals = {
        ...nextVitals,
        currentHp: Math.max(-20, Math.min(nextVitals.maxHpSnapshot ?? 999, input.currentHp)),
        updatedAt: nowIso,
      };
    }
  }

  let claimedByUserId = existing.claimedByUserId;
  let linkedHeroId = existing.linkedHeroId;
  if (input.linkedHeroId !== undefined) {
    if (input.linkedHeroId === null) {
      linkedHeroId = null;
      claimedByUserId = null;
    } else {
      const [heroRow] = await tx
        .select({ id: gmHero.id, ownerId: gmHero.ownerId })
        .from(gmHero)
        .where(
          and(
            eq(gmHero.id, input.linkedHeroId),
            eq(gmHero.campaignId, campaignId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        );
      if (!heroRow) {
        throw new GmCampaignError("Herói da campanha não encontrado para vínculo.", 404);
      }
      linkedHeroId = heroRow.id;
      claimedByUserId = heroRow.ownerId;
    }
  }

  await tx
    .update(gmCampaignRoster)
    .set({
      name: nextName,
      ...(input.playerLabel !== undefined ? { playerLabel: input.playerLabel } : {}),
      raceId: nextRace,
      classId: nextClass,
      level: nextLevel,
      build: nextBuild,
      vitals: nextVitals,
      ...(input.publicSummary !== undefined ? { publicSummary: input.publicSummary } : {}),
      ...(input.privateNotes !== undefined ? { privateNotes: input.privateNotes } : {}),
      claimedByUserId,
      linkedHeroId,
      revision: existing.revision + 1,
      updatedAt: now,
    })
    .where(eq(gmCampaignRoster.id, rosterId));

  const [updated] = await tx
    .select()
    .from(gmCampaignRoster)
    .where(eq(gmCampaignRoster.id, rosterId));
  return rowToRosterHero(updated!);
}

export async function updateRosterHero(
  userId: string,
  campaignId: string,
  rosterId: string,
  input: z.infer<typeof rosterHeroPatchSchema>,
): Promise<GmRosterHero> {
  return withOrganizerTx((tx) => updateRosterHeroTx(tx, userId, campaignId, rosterId, input));
}

export async function archiveRosterHero(
  userId: string,
  campaignId: string,
  rosterId: string,
) {
  return withOrganizerTx(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmCampaignRoster)
      .where(and(eq(gmCampaignRoster.id, rosterId), eq(gmCampaignRoster.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Personagem do elenco não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmCampaignRoster)
      .set({ archivedAt: now, revision: existing.revision + 1, updatedAt: now })
      .where(eq(gmCampaignRoster.id, rosterId));
    return { ok: true, id: rosterId, archivedAt: now.toISOString() };
  });
}

export async function restoreRosterHero(
  userId: string,
  campaignId: string,
  rosterId: string,
): Promise<GmRosterHero> {
  return withOrganizerTx(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmCampaignRoster)
      .where(and(eq(gmCampaignRoster.id, rosterId), eq(gmCampaignRoster.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Personagem do elenco não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmCampaignRoster)
      .set({ archivedAt: null, revision: existing.revision + 1, updatedAt: now })
      .where(eq(gmCampaignRoster.id, rosterId));
    const [restored] = await tx
      .select()
      .from(gmCampaignRoster)
      .where(eq(gmCampaignRoster.id, rosterId));
    return rowToRosterHero(restored!);
  });
}

// =========================================================================
// Importação Manual com Rascunho, Deduplicação Assistida e Idempotência
// =========================================================================

export async function previewManualImport(
  userId: string,
  campaignId: string,
  input: z.infer<typeof manualImportPreviewInputSchema>,
): Promise<ImportPreviewResult> {
  return withOrganizerTx(
    async (tx) => {
      await requireGm(tx, campaignId, userId);

      const chapters = await tx
        .select({
          id: gmChapter.id,
          title: gmChapter.title,
          chapterNumber: gmChapter.chapterNumber,
        })
        .from(gmChapter)
        .where(and(eq(gmChapter.campaignId, campaignId), isNull(gmChapter.archivedAt)));
      const locations = await tx
        .select({ id: gmLocation.id, name: gmLocation.name })
        .from(gmLocation)
        .where(and(eq(gmLocation.campaignId, campaignId), isNull(gmLocation.archivedAt)));
      const npcs = await tx
        .select({ id: gmNpc.id, name: gmNpc.name })
        .from(gmNpc)
        .where(and(eq(gmNpc.campaignId, campaignId), isNull(gmNpc.archivedAt)));
      const entries = await tx
        .select({
          id: gmCampaignEntry.id,
          title: gmCampaignEntry.title,
          contentHash: gmCampaignEntry.contentHash,
        })
        .from(gmCampaignEntry)
        .where(and(eq(gmCampaignEntry.campaignId, campaignId), isNull(gmCampaignEntry.archivedAt)));
      const roster = await tx
        .select({ id: gmCampaignRoster.id, name: gmCampaignRoster.name })
        .from(gmCampaignRoster)
        .where(and(eq(gmCampaignRoster.campaignId, campaignId), isNull(gmCampaignRoster.archivedAt)));

      try {
        return buildManualImportPreview({
          format: input.format,
          rawText: input.rawText,
          filename: input.filename,
          defaultVisibility: input.defaultVisibility,
          existing: { chapters, locations, npcs, entries, roster },
        });
      } catch (err) {
        throw new GmCampaignError(
          err instanceof Error ? err.message : "Falha ao analisar arquivo para importação.",
          400,
        );
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function commitManualImport(
  userId: string,
  campaignId: string,
  input: z.infer<typeof manualImportCommitInputSchema>,
) {
  const payloadHash = sha256(
    JSON.stringify({
      profilePatch: input.profilePatch,
      hooks: input.hooks,
      chapters: input.chapters,
      locations: input.locations,
      npcs: input.npcs,
      entries: input.entries,
      roster: input.roster,
    }),
  );

  return withOrganizerTx(async (tx) => {
    await requireGm(tx, campaignId, userId);

    const [prior] = await tx
      .select()
      .from(gmImportBatch)
      .where(
        and(
          eq(gmImportBatch.campaignId, campaignId),
          eq(gmImportBatch.actorId, userId),
          eq(gmImportBatch.idempotencyKey, input.idempotencyKey),
        ),
      );
    if (prior) {
      if (prior.payloadHash !== payloadHash) {
        throw new GmCampaignError(
          "Chave de idempotência de importação reutilizada com conteúdo diferente.",
          409,
        );
      }
      return prior.receipt;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const profile = await ensureProfileRow(tx, campaignId);

    const summary = {
      chaptersCreated: 0,
      chaptersUpdated: 0,
      locationsCreated: 0,
      locationsUpdated: 0,
      npcsCreated: 0,
      npcsUpdated: 0,
      entriesCreated: 0,
      entriesUpdated: 0,
      rosterCreated: 0,
      rosterUpdated: 0,
      hooksAdded: 0,
      skipped: 0,
    };

    // 1) Capítulos (nunca gera XP ou encontros obrigatórios)
    const [orderRow] = await tx
      .select({ maxSort: sql<number>`coalesce(max(${gmChapter.sortOrder}), -1)::int` })
      .from(gmChapter)
      .where(eq(gmChapter.campaignId, campaignId));
    let nextSort = (orderRow?.maxSort ?? -1) + 1;
    let markedCurrentChapterId: string | null = null;

    for (const item of input.chapters) {
      if (item.resolution === "skip") {
        summary.skipped += 1;
        continue;
      }
      const p = item.payload;
      const chapterData: GmChapterData = {
        schemaVersion: 1,
        objective: p.objective,
        publicNotes: p.publicNotes,
        ...(p.privateNotes ? { privateNotes: p.privateNotes } : {}),
        approxDateLabel: p.approxDateLabel,
        recap: p.recap,
        completedObjectives: p.completedObjectives,
        branches: p.branches,
        hooks: p.hooks,
        linkedEncounterIds: p.linkedEncounterIds,
        ...(p.endingNote ? { endingNote: p.endingNote } : {}),
      };
      if (item.resolution === "update" && item.existingMatchId) {
        const [ex] = await tx
          .select()
          .from(gmChapter)
          .where(and(eq(gmChapter.id, item.existingMatchId), eq(gmChapter.campaignId, campaignId)))
          .for("update");
        if (ex) {
          await tx
            .update(gmChapter)
            .set({
              chapterNumber: p.chapterNumber,
              title: p.title,
              status: p.status,
              visibility: p.visibility,
              data: chapterData,
              revision: ex.revision + 1,
              updatedAt: now,
            })
            .where(eq(gmChapter.id, ex.id));
          if (p.markAsCurrent) markedCurrentChapterId = ex.id;
          summary.chaptersUpdated += 1;
          continue;
        }
      }
      const id = randomUUID();
      await tx.insert(gmChapter).values({
        id,
        campaignId,
        chapterNumber: p.chapterNumber,
        sortOrder: p.sortOrder ?? nextSort++,
        title: p.title,
        status: p.status,
        visibility: p.visibility,
        data: chapterData,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
      if (p.markAsCurrent) markedCurrentChapterId = id;
      summary.chaptersCreated += 1;
    }

    // 2) Locais
    for (const item of input.locations) {
      if (item.resolution === "skip") {
        summary.skipped += 1;
        continue;
      }
      const p = item.payload;
      if (item.resolution === "update" && item.existingMatchId) {
        const [ex] = await tx
          .select()
          .from(gmLocation)
          .where(and(eq(gmLocation.id, item.existingMatchId), eq(gmLocation.campaignId, campaignId)))
          .for("update");
        if (ex) {
          await tx
            .update(gmLocation)
            .set({
              name: p.name,
              kind: p.kind,
              visibility: p.visibility,
              publicDescription: p.publicDescription,
              privateNotes: p.privateNotes ?? ex.privateNotes,
              tags: p.tags,
              revision: ex.revision + 1,
              updatedAt: now,
            })
            .where(eq(gmLocation.id, ex.id));
          summary.locationsUpdated += 1;
          continue;
        }
      }
      await tx.insert(gmLocation).values({
        id: randomUUID(),
        campaignId,
        parentLocationId: null,
        name: p.name,
        kind: p.kind,
        visibility: p.visibility,
        publicDescription: p.publicDescription,
        privateNotes: p.privateNotes ?? null,
        tags: p.tags,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
      summary.locationsCreated += 1;
    }

    // 3) NPCs
    for (const item of input.npcs) {
      if (item.resolution === "skip") {
        summary.skipped += 1;
        continue;
      }
      const p = item.payload;
      if (item.resolution === "update" && item.existingMatchId) {
        const [ex] = await tx
          .select()
          .from(gmNpc)
          .where(and(eq(gmNpc.id, item.existingMatchId), eq(gmNpc.campaignId, campaignId)))
          .for("update");
        if (ex) {
          await tx
            .update(gmNpc)
            .set({
              name: p.name,
              titleRole: p.titleRole || ex.titleRole,
              faction: p.faction || ex.faction,
              attitude: p.attitude,
              status: p.status,
              visibility: p.visibility,
              publicDescription: p.publicDescription || ex.publicDescription,
              secrets: p.secrets ?? ex.secrets,
              goals: p.goals ?? ex.goals,
              inventoryNotes: p.inventoryNotes ?? ex.inventoryNotes,
              tags: p.tags.length > 0 ? p.tags : ex.tags,
              revision: ex.revision + 1,
              updatedAt: now,
            })
            .where(eq(gmNpc.id, ex.id));
          summary.npcsUpdated += 1;
          continue;
        }
      }
      await tx.insert(gmNpc).values({
        id: randomUUID(),
        campaignId,
        locationId: null,
        creatureId: null,
        name: p.name,
        titleRole: p.titleRole,
        portraitTokenId: p.portraitTokenId ?? null,
        faction: p.faction,
        attitude: p.attitude,
        status: p.status,
        visibility: p.visibility,
        publicDescription: p.publicDescription,
        secrets: p.secrets ?? null,
        goals: p.goals ?? null,
        inventoryNotes: p.inventoryNotes ?? null,
        tags: p.tags,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
      summary.npcsCreated += 1;
    }

    // 4) Entradas de Diário
    for (const item of input.entries) {
      if (item.resolution === "skip") {
        summary.skipped += 1;
        continue;
      }
      const p = item.payload;
      const hash = computeEntryContentHash(p.title, p.body);
      if (item.resolution === "update" && item.existingMatchId) {
        const [ex] = await tx
          .select()
          .from(gmCampaignEntry)
          .where(
            and(
              eq(gmCampaignEntry.id, item.existingMatchId),
              eq(gmCampaignEntry.campaignId, campaignId),
            ),
          )
          .for("update");
        if (ex) {
          await tx
            .update(gmCampaignEntry)
            .set({
              kind: p.kind,
              title: p.title,
              approxDateLabel: p.approxDateLabel || ex.approxDateLabel,
              visibility: p.visibility,
              body: p.body,
              privateNotes: p.privateNotes ?? ex.privateNotes,
              tags: p.tags.length > 0 ? p.tags : ex.tags,
              contentHash: hash,
              revision: ex.revision + 1,
              updatedAt: now,
            })
            .where(eq(gmCampaignEntry.id, ex.id));
          summary.entriesUpdated += 1;
          continue;
        }
      }
      await tx.insert(gmCampaignEntry).values({
        id: randomUUID(),
        campaignId,
        chapterId: null,
        kind: p.kind,
        title: p.title,
        approxDateLabel: p.approxDateLabel,
        visibility: p.visibility,
        body: p.body,
        privateNotes: p.privateNotes ?? null,
        sourceFormat: p.sourceFormat,
        sourceFilename: p.sourceFilename ?? null,
        tags: p.tags,
        contentHash: hash,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
      summary.entriesCreated += 1;
    }

    // 5) Elenco pré-cadastrado (sem resetar gm_hero existente!)
    for (const item of input.roster) {
      if (item.resolution === "skip") {
        summary.skipped += 1;
        continue;
      }
      const p = item.payload;
      if (item.resolution === "update" && item.existingMatchId) {
        const [ex] = await tx
          .select()
          .from(gmCampaignRoster)
          .where(
            and(
              eq(gmCampaignRoster.id, item.existingMatchId),
              eq(gmCampaignRoster.campaignId, campaignId),
            ),
          )
          .for("update");
        if (ex) {
          await tx
            .update(gmCampaignRoster)
            .set({
              name: p.name,
              playerLabel: p.playerLabel || ex.playerLabel,
              publicSummary: p.publicSummary || ex.publicSummary,
              privateNotes: p.privateNotes ?? ex.privateNotes,
              revision: ex.revision + 1,
              updatedAt: now,
            })
            .where(eq(gmCampaignRoster.id, ex.id));
          summary.rosterUpdated += 1;
          continue;
        }
      }
      const id = randomUUID();
      const gen = generateCharacter({
        classId: p.classId,
        level: p.level,
        seed: p.seed ?? randomInt(1, 2147483647),
      });
      const build: CharacterBuild = {
        ...gen,
        id,
        name: p.name,
        raceId: p.raceId,
        ownerId: undefined,
      };
      const vitals = makeInitialVitals(build, nowIso, p.currentHp);
      await tx.insert(gmCampaignRoster).values({
        id,
        campaignId,
        name: p.name,
        playerLabel: p.playerLabel,
        raceId: p.raceId,
        classId: p.classId,
        level: p.level,
        build,
        vitals,
        publicSummary: p.publicSummary,
        privateNotes: p.privateNotes ?? null,
        claimedByUserId: null,
        linkedHeroId: null,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
      summary.rosterCreated += 1;
    }

    // 6) Perfil e ganchos narrativos
    const existingHooks: GmNarrativeHook[] = [...(profile.narrativePending ?? [])];
    const existingHookKeys = new Set(existingHooks.map((h) => normalizeCompareKey(h.text)));
    for (const hook of input.hooks) {
      const key = normalizeCompareKey(hook.text);
      if (!key || existingHookKeys.has(key)) continue;
      if (existingHooks.length >= 30) break;
      existingHookKeys.add(key);
      existingHooks.push({
        id: `hook-${randomUUID().slice(0, 8)}`,
        text: hook.text,
        resolved: hook.resolved,
        visibility: hook.visibility,
      });
      summary.hooksAdded += 1;
    }

    if (
      input.profilePatch ||
      markedCurrentChapterId ||
      summary.hooksAdded > 0
    ) {
      const patch = input.profilePatch;
      await tx
        .update(gmCampaignProfile)
        .set({
          ...(patch?.mode !== undefined ? { mode: patch.mode } : {}),
          ...(patch?.worldName !== undefined ? { worldName: patch.worldName } : {}),
          ...(patch?.premisePrivate !== undefined ? { premisePrivate: patch.premisePrivate } : {}),
          ...(patch?.rulesVariant !== undefined ? { rulesVariant: patch.rulesVariant } : {}),
          ...(patch?.progressionMethod !== undefined
            ? { progressionMethod: patch.progressionMethod }
            : {}),
          ...(patch?.startingLevel !== undefined ? { startingLevel: patch.startingLevel } : {}),
          ...(patch?.currentWhereWeAre !== undefined
            ? { currentWhereWeAre: patch.currentWhereWeAre }
            : {}),
          ...(patch?.nextSessionNote !== undefined
            ? { nextSessionNote: patch.nextSessionNote }
            : {}),
          ...(markedCurrentChapterId ? { currentChapterId: markedCurrentChapterId } : {}),
          narrativePending: existingHooks,
          revision: profile.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmCampaignProfile.campaignId, campaignId));
    }

    const receipt: Record<string, unknown> = {
      ok: true,
      summary,
      importedAt: nowIso,
    };

    await tx.insert(gmImportBatch).values({
      id: randomUUID(),
      campaignId,
      actorId: userId,
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      receipt,
      createdAt: now,
    });

    return receipt;
  });
}

export async function exportCampaignOrganizerBundle(userId: string, campaignId: string) {
  return withOrganizerTx(
    async (tx) => {
      await requireGm(tx, campaignId, userId);
      const nowIso = new Date().toISOString();
      const [profileRow] = await tx
        .select()
        .from(gmCampaignProfile)
        .where(eq(gmCampaignProfile.campaignId, campaignId));
      const profile = rowToProfile(campaignId, profileRow, nowIso);

      const chapters = await tx
        .select()
        .from(gmChapter)
        .where(and(eq(gmChapter.campaignId, campaignId), isNull(gmChapter.archivedAt)))
        .orderBy(asc(gmChapter.sortOrder), asc(gmChapter.chapterNumber));
      const locations = await tx
        .select()
        .from(gmLocation)
        .where(and(eq(gmLocation.campaignId, campaignId), isNull(gmLocation.archivedAt)))
        .orderBy(asc(gmLocation.name));
      const npcs = await tx
        .select()
        .from(gmNpc)
        .where(and(eq(gmNpc.campaignId, campaignId), isNull(gmNpc.archivedAt)))
        .orderBy(asc(gmNpc.name));
      const entries = await tx
        .select()
        .from(gmCampaignEntry)
        .where(and(eq(gmCampaignEntry.campaignId, campaignId), isNull(gmCampaignEntry.archivedAt)))
        .orderBy(desc(gmCampaignEntry.updatedAt));
      const roster = await tx
        .select()
        .from(gmCampaignRoster)
        .where(and(eq(gmCampaignRoster.campaignId, campaignId), isNull(gmCampaignRoster.archivedAt)))
        .orderBy(asc(gmCampaignRoster.createdAt));

      return {
        schemaVersion: 1 as const,
        exportedAt: nowIso,
        profile: {
          mode: profile.mode,
          worldName: profile.worldName,
          ...(profile.premisePrivate ? { premisePrivate: profile.premisePrivate } : {}),
          rulesVariant: profile.rulesVariant,
          progressionMethod: profile.progressionMethod,
          startingLevel: profile.startingLevel,
          currentWhereWeAre: profile.currentWhereWeAre,
          nextSessionNote: profile.nextSessionNote,
        },
        hooks: profile.narrativePending,
        chapters: chapters.map((c) => {
          const obj = rowToChapter(c, profile.currentChapterId);
          return {
            chapterNumber: obj.chapterNumber,
            sortOrder: obj.sortOrder,
            title: obj.title,
            status: obj.status,
            visibility: obj.visibility,
            objective: obj.objective,
            publicNotes: obj.publicNotes,
            ...(obj.privateNotes ? { privateNotes: obj.privateNotes } : {}),
            approxDateLabel: obj.approxDateLabel,
            recap: obj.recap,
            completedObjectives: obj.completedObjectives,
            branches: obj.branches,
            hooks: obj.hooks,
            linkedEncounterIds: obj.linkedEncounterIds,
            ...(obj.endingNote ? { endingNote: obj.endingNote } : {}),
            markAsCurrent: obj.isCurrent,
          };
        }),
        locations: locations.map((l) => {
          const obj = rowToLocation(l);
          return {
            name: obj.name,
            kind: obj.kind,
            visibility: obj.visibility,
            publicDescription: obj.publicDescription,
            ...(obj.privateNotes ? { privateNotes: obj.privateNotes } : {}),
            tags: obj.tags,
          };
        }),
        npcs: npcs.map((n) => {
          const obj = rowToNpc(n);
          return {
            name: obj.name,
            titleRole: obj.titleRole,
            ...(obj.portraitTokenId ? { portraitTokenId: obj.portraitTokenId } : {}),
            faction: obj.faction,
            attitude: obj.attitude,
            status: obj.status,
            visibility: obj.visibility,
            publicDescription: obj.publicDescription,
            ...(obj.secrets ? { secrets: obj.secrets } : {}),
            ...(obj.goals ? { goals: obj.goals } : {}),
            ...(obj.inventoryNotes ? { inventoryNotes: obj.inventoryNotes } : {}),
            tags: obj.tags,
          };
        }),
        entries: entries.map((e) => {
          const obj = rowToEntry(e);
          return {
            kind: obj.kind,
            title: obj.title,
            approxDateLabel: obj.approxDateLabel,
            visibility: obj.visibility,
            body: obj.body,
            ...(obj.privateNotes ? { privateNotes: obj.privateNotes } : {}),
            sourceFormat: obj.sourceFormat,
            ...(obj.sourceFilename ? { sourceFilename: obj.sourceFilename } : {}),
            tags: obj.tags,
          };
        }),
        roster: roster.map((r) => {
          const obj = rowToRosterHero(r);
          return {
            name: obj.name,
            playerLabel: obj.playerLabel,
            raceId: obj.raceId,
            classId: obj.classId,
            level: obj.level,
            currentHp: obj.vitals.currentHp,
            publicSummary: obj.publicSummary,
            ...(obj.privateNotes ? { privateNotes: obj.privateNotes } : {}),
          };
        }),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
