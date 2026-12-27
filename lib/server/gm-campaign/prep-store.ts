import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { findCompendiumEntry } from "@/lib/data/compendium/query";
import { db } from "@/lib/db/client";
import { applyGmGrantLootToBuild } from "@/lib/game/gm-campaign/loot";
import {
  gmCampaign,
  gmCampaignProfile,
  gmChapter,
  gmEncounter,
  gmHero,
  gmLocation,
  gmMap,
  gmMapRevision,
  gmMember,
  gmNpc,
  gmScene,
  gmSession,
  gmSessionPlan,
  gmSessionRecap,
  gmSettlement,
} from "@/lib/db/schema";
import {
  projectRecapForPlayer,
  projectSceneForPlayer,
  type GmScene,
  type GmScenePlayerView,
  type GmSessionPlan,
  type GmSessionRecap,
  type GmSessionRecapPlayerView,
  type GmSettlement,
  type sceneCreateSchema,
  type scenePatchSchema,
  type sessionPlanCreateSchema,
  type sessionPlanPatchSchema,
  type sessionRecapCreateSchema,
  type sessionSettlementCreateSchema,
} from "@/lib/game/gm-campaign/prep";
import {
  computeSessionSettlementPreview,
  normalizeCampaignAbsenceRewardPolicy,
} from "@/lib/game/gm-campaign/session-participation";
import type { GmMapRef } from "@/lib/game/gm-campaign/types";
import { GmCampaignError } from "./errors";
import { loadSessionParticipationMapTx } from "./participation-store";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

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

async function assertChapterInCampaign(tx: Tx, campaignId: string, chapterId: string | null | undefined) {
  if (!chapterId) return;
  const [row] = await tx
    .select({ id: gmChapter.id })
    .from(gmChapter)
    .where(and(eq(gmChapter.id, chapterId), eq(gmChapter.campaignId, campaignId)));
  if (!row) throw new GmCampaignError("Capítulo não encontrado nesta campanha.", 404);
}

async function assertLocationInCampaign(tx: Tx, campaignId: string, locationId: string | null | undefined) {
  if (!locationId) return;
  const [row] = await tx
    .select({ id: gmLocation.id })
    .from(gmLocation)
    .where(and(eq(gmLocation.id, locationId), eq(gmLocation.campaignId, campaignId)));
  if (!row) throw new GmCampaignError("Localidade não encontrada nesta campanha.", 404);
}

async function assertEncounterInCampaign(tx: Tx, campaignId: string, encounterId: string | null | undefined) {
  if (!encounterId) return;
  const [row] = await tx
    .select({ id: gmEncounter.id })
    .from(gmEncounter)
    .where(and(eq(gmEncounter.id, encounterId), eq(gmEncounter.campaignId, campaignId)));
  if (!row) throw new GmCampaignError("Encontro não encontrado nesta campanha.", 404);
}

async function assertIdsInCampaign(
  tx: Tx,
  campaignId: string,
  ids: string[],
  kind: "npc" | "scene" | "encounter",
) {
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) return;

  if (kind === "npc") {
    const rows = await tx
      .select({ id: gmNpc.id })
      .from(gmNpc)
      .where(and(eq(gmNpc.campaignId, campaignId), inArray(gmNpc.id, uniqueIds)));
    if (rows.length !== uniqueIds.length) {
      throw new GmCampaignError("Um ou mais NPCs vinculados não pertencem a esta campanha.", 400);
    }
  } else if (kind === "scene") {
    const rows = await tx
      .select({ id: gmScene.id })
      .from(gmScene)
      .where(and(eq(gmScene.campaignId, campaignId), inArray(gmScene.id, uniqueIds)));
    if (rows.length !== uniqueIds.length) {
      throw new GmCampaignError("Uma ou mais cenas vinculadas não pertencem a esta campanha.", 400);
    }
  } else {
    const rows = await tx
      .select({ id: gmEncounter.id })
      .from(gmEncounter)
      .where(and(eq(gmEncounter.campaignId, campaignId), inArray(gmEncounter.id, uniqueIds)));
    if (rows.length !== uniqueIds.length) {
      throw new GmCampaignError("Um ou mais encontros vinculados não pertencem a esta campanha.", 400);
    }
  }
}

async function assertMapRefInCampaign(tx: Tx, campaignId: string, mapRef: GmMapRef) {
  if (mapRef.kind !== "custom") return;
  const [mapRow] = await tx
    .select({ id: gmMap.id })
    .from(gmMap)
    .where(and(eq(gmMap.id, mapRef.mapId), eq(gmMap.campaignId, campaignId)));
  if (!mapRow) {
    throw new GmCampaignError("Mapa customizado não encontrado nesta campanha.", 404);
  }
  if (mapRef.revisionId) {
    const [revRow] = await tx
      .select({ id: gmMapRevision.id })
      .from(gmMapRevision)
      .where(
        and(
          eq(gmMapRevision.id, mapRef.revisionId),
          eq(gmMapRevision.mapId, mapRef.mapId),
          eq(gmMapRevision.campaignId, campaignId),
        ),
      );
    if (!revRow) {
      throw new GmCampaignError("Revisão do mapa customizado não encontrada.", 404);
    }
  }
}

function rowToScene(row: typeof gmScene.$inferSelect): GmScene {
  return {
    id: row.id,
    campaignId: row.campaignId,
    chapterId: row.chapterId,
    locationId: row.locationId,
    title: row.title,
    kind: row.kind,
    sortOrder: row.sortOrder,
    status: row.status,
    visibility: row.visibility,
    mapRef: structuredClone(row.mapRef),
    linkedEncounterId: row.linkedEncounterId,
    npcIds: [...(row.npcIds ?? [])],
    publicDescription: row.data.publicDescription ?? "",
    gmNotes: row.data.gmNotes,
    clues: structuredClone(row.data.clues ?? []),
    traps: structuredClone(row.data.traps ?? []),
    cues: structuredClone(row.data.cues ?? []),
    revision: row.revision,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function rowToPlan(row: typeof gmSessionPlan.$inferSelect): GmSessionPlan {
  return {
    id: row.id,
    campaignId: row.campaignId,
    chapterId: row.chapterId,
    title: row.title,
    scheduledForLabel: row.scheduledForLabel,
    status: row.status,
    previousSummary: row.data.previousSummary ?? "",
    playerRecap: row.data.playerRecap ?? "",
    startingPoint: row.data.startingPoint ?? "",
    sceneIds: [...(row.data.sceneIds ?? [])],
    objectives: [...(row.data.objectives ?? [])],
    npcIds: [...(row.data.npcIds ?? [])],
    clues: [...(row.data.clues ?? [])],
    encounterIds: [...(row.data.encounterIds ?? [])],
    proposedRewards: structuredClone(
      row.data.proposedRewards ?? { xpEach: 0, goldGpEach: 0, items: [] },
    ),
    checklist: structuredClone(row.data.checklist ?? []),
    gmNotes: row.data.gmNotes,
    linkedSessionId: row.linkedSessionId,
    revision: row.revision,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function rowToRecap(row: typeof gmSessionRecap.$inferSelect): GmSessionRecap {
  return {
    id: row.id,
    campaignId: row.campaignId,
    sessionId: row.sessionId,
    version: row.version,
    summaryPublic: row.summaryPublic,
    gmNotes: row.gmNotes ?? undefined,
    decisions: [...(row.decisions ?? [])],
    worldChanges: [...(row.worldChanges ?? [])],
    nextSessionHook: row.nextSessionHook,
    chapterId: row.chapterId,
    createdAt: row.createdAt.toISOString(),
  };
}

function rowToSettlement(row: typeof gmSettlement.$inferSelect): GmSettlement {
  return {
    id: row.id,
    campaignId: row.campaignId,
    sessionId: row.sessionId,
    settlementKey: row.settlementKey,
    xpEach: row.xpEach,
    goldGpEach: row.goldGpEach,
    items: [...(row.items ?? [])],
    notes: row.notes,
    appliedToHeroIds: [...(row.appliedToHeroIds ?? [])],
    distribution: row.distribution ? structuredClone(row.distribution) : null,
    createdAt: row.createdAt.toISOString(),
  };
}

// =========================================================================
// Cenas (gm_scene)
// =========================================================================

export async function listCampaignScenes(
  userId: string,
  campaignId: string,
  options?: { includeArchived?: boolean; chapterId?: string },
): Promise<Array<GmScene | GmScenePlayerView>> {
  return db.transaction(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const isGm = member.role === "gm";
      const conds = [eq(gmScene.campaignId, campaignId)];
      if (options?.chapterId) conds.push(eq(gmScene.chapterId, options.chapterId));
      if (!isGm || !options?.includeArchived) conds.push(isNull(gmScene.archivedAt));
      if (!isGm) conds.push(eq(gmScene.visibility, "public"));

      const rows = await tx
        .select()
        .from(gmScene)
        .where(and(...conds))
        .orderBy(asc(gmScene.sortOrder), desc(gmScene.updatedAt));

      if (isGm) return rows.map(rowToScene);
      return rows
        .map((r) => projectSceneForPlayer(rowToScene(r)))
        .filter((s): s is GmScenePlayerView => s !== null);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function createCampaignSceneTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  input: z.infer<typeof sceneCreateSchema>,
): Promise<GmScene> {
  await requireGm(tx, campaignId, userId);
  await assertChapterInCampaign(tx, campaignId, input.chapterId);
  await assertLocationInCampaign(tx, campaignId, input.locationId);
  await assertEncounterInCampaign(tx, campaignId, input.linkedEncounterId);
  await assertIdsInCampaign(tx, campaignId, input.npcIds, "npc");
  await assertMapRefInCampaign(tx, campaignId, input.mapRef);

  const id = randomUUID();
  const now = new Date();
  await tx.insert(gmScene).values({
    id,
    campaignId,
    chapterId: input.chapterId ?? null,
    locationId: input.locationId ?? null,
    title: input.title,
    kind: input.kind,
    sortOrder: input.sortOrder,
    status: input.status,
    visibility: input.visibility,
    mapRef: input.mapRef,
    linkedEncounterId: input.linkedEncounterId ?? null,
    npcIds: input.npcIds,
    data: {
      publicDescription: input.publicDescription,
      gmNotes: input.gmNotes,
      clues: input.clues,
      traps: input.traps,
      cues: input.cues,
    },
    revision: 1,
    createdAt: now,
    updatedAt: now,
  });
  const [created] = await tx.select().from(gmScene).where(eq(gmScene.id, id));
  return rowToScene(created!);
}

export async function createCampaignScene(
  userId: string,
  campaignId: string,
  input: z.infer<typeof sceneCreateSchema>,
): Promise<GmScene> {
  return db.transaction((tx) => createCampaignSceneTx(tx, userId, campaignId, input));
}

export async function updateCampaignSceneTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  sceneId: string,
  input: z.infer<typeof scenePatchSchema>,
  options?: {
    requireExpectedRevision?: boolean;
    rejectArchived?: boolean;
    requireStillDraftAndGmSecret?: boolean;
  },
): Promise<GmScene> {
  await requireGm(tx, campaignId, userId);
  const [existing] = await tx
    .select()
    .from(gmScene)
    .where(and(eq(gmScene.id, sceneId), eq(gmScene.campaignId, campaignId)))
    .for("update");
  if (!existing) throw new GmCampaignError("Cena não encontrada.", 404);
  if (options?.rejectArchived && existing.archivedAt !== null) {
    throw new GmCampaignError(
      "Cena arquivada não pode ser editada pelo Copiloto MCP.",
      409,
      existing.revision,
    );
  }
  if (options?.requireStillDraftAndGmSecret) {
    if (existing.visibility !== "gm-secret") {
      throw new GmCampaignError(
        "ALREADY_VISIBLE_TO_PLAYERS: Esta cena já foi tornada visível aos jogadores pelo mestre e não pode ser alterada via MCP.",
        409,
        existing.revision,
      );
    }
    if (existing.status !== "draft") {
      throw new GmCampaignError(
        `ALREADY_VISIBLE_TO_PLAYERS: Esta cena não está mais em rascunho (status "${existing.status}") e não pode ser alterada via MCP.`,
        409,
        existing.revision,
      );
    }
  }
  if (options?.requireExpectedRevision && input.expectedRevision === undefined) {
    throw new GmCampaignError("expectedRevision é obrigatório para editar esta cena.", 400);
  }
  if (
    input.expectedRevision !== undefined &&
    existing.revision !== input.expectedRevision
  ) {
    throw new GmCampaignError(
      "Esta cena foi alterada em outra aba. Recarregue antes de salvar.",
      409,
      existing.revision,
    );
  }

  if (input.chapterId !== undefined) {
    await assertChapterInCampaign(tx, campaignId, input.chapterId);
  }
  if (input.locationId !== undefined) {
    await assertLocationInCampaign(tx, campaignId, input.locationId);
  }
  if (input.linkedEncounterId !== undefined) {
    await assertEncounterInCampaign(tx, campaignId, input.linkedEncounterId);
  }
  if (input.npcIds !== undefined) {
    await assertIdsInCampaign(tx, campaignId, input.npcIds, "npc");
  }
  if (input.mapRef !== undefined) {
    await assertMapRefInCampaign(tx, campaignId, input.mapRef);
  }

  const nextData = {
    publicDescription: input.publicDescription ?? existing.data.publicDescription,
    gmNotes: input.gmNotes !== undefined ? input.gmNotes : existing.data.gmNotes,
    clues: input.clues ?? existing.data.clues,
    traps: input.traps ?? existing.data.traps,
    cues: input.cues ?? existing.data.cues,
  };

  const now = new Date();
  await tx
    .update(gmScene)
    .set({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.kind !== undefined ? { kind: input.kind } : {}),
      ...(input.chapterId !== undefined ? { chapterId: input.chapterId } : {}),
      ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
      ...(input.mapRef !== undefined ? { mapRef: input.mapRef } : {}),
      ...(input.linkedEncounterId !== undefined
        ? { linkedEncounterId: input.linkedEncounterId }
        : {}),
      ...(input.npcIds !== undefined ? { npcIds: input.npcIds } : {}),
      data: nextData,
      revision: existing.revision + 1,
      updatedAt: now,
    })
    .where(eq(gmScene.id, sceneId));

  const [updated] = await tx.select().from(gmScene).where(eq(gmScene.id, sceneId));
  return rowToScene(updated!);
}

export async function updateCampaignScene(
  userId: string,
  campaignId: string,
  sceneId: string,
  input: z.infer<typeof scenePatchSchema>,
): Promise<GmScene> {
  return db.transaction((tx) =>
    updateCampaignSceneTx(tx, userId, campaignId, sceneId, input),
  );
}

export async function archiveCampaignScene(
  userId: string,
  campaignId: string,
  sceneId: string,
) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmScene)
      .where(and(eq(gmScene.id, sceneId), eq(gmScene.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Cena não encontrada.", 404);
    const now = new Date();
    await tx
      .update(gmScene)
      .set({ archivedAt: now, revision: existing.revision + 1, updatedAt: now })
      .where(eq(gmScene.id, sceneId));
    return { ok: true, id: sceneId, archivedAt: now.toISOString() };
  });
}

export async function restoreCampaignScene(
  userId: string,
  campaignId: string,
  sceneId: string,
): Promise<GmScene> {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmScene)
      .where(and(eq(gmScene.id, sceneId), eq(gmScene.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Cena não encontrada.", 404);
    const now = new Date();
    await tx
      .update(gmScene)
      .set({ archivedAt: null, revision: existing.revision + 1, updatedAt: now })
      .where(eq(gmScene.id, sceneId));
    const [restored] = await tx.select().from(gmScene).where(eq(gmScene.id, sceneId));
    return rowToScene(restored!);
  });
}

// =========================================================================
// Sessões Planejadas (gm_session_plan) — estritamente GM-only
// =========================================================================

export async function listSessionPlans(
  userId: string,
  campaignId: string,
  options?: { includeArchived?: boolean },
): Promise<GmSessionPlan[]> {
  return db.transaction(
    async (tx) => {
      await requireGm(tx, campaignId, userId);
      const rows = await tx
        .select()
        .from(gmSessionPlan)
        .where(
          options?.includeArchived
            ? eq(gmSessionPlan.campaignId, campaignId)
            : and(eq(gmSessionPlan.campaignId, campaignId), isNull(gmSessionPlan.archivedAt)),
        )
        .orderBy(desc(gmSessionPlan.updatedAt));
      return rows.map(rowToPlan);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function createSessionPlanTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  input: z.infer<typeof sessionPlanCreateSchema>,
): Promise<GmSessionPlan> {
  await requireGm(tx, campaignId, userId);
  await assertChapterInCampaign(tx, campaignId, input.chapterId);
  await assertIdsInCampaign(tx, campaignId, input.sceneIds, "scene");
  await assertIdsInCampaign(tx, campaignId, input.npcIds, "npc");
  await assertIdsInCampaign(tx, campaignId, input.encounterIds, "encounter");

  const id = randomUUID();
  const now = new Date();
  await tx.insert(gmSessionPlan).values({
    id,
    campaignId,
    chapterId: input.chapterId ?? null,
    title: input.title,
    scheduledForLabel: input.scheduledForLabel,
    status: input.status,
    data: {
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
    linkedSessionId: null,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  });
  const [created] = await tx
    .select()
    .from(gmSessionPlan)
    .where(eq(gmSessionPlan.id, id));
  return rowToPlan(created!);
}

export async function createSessionPlan(
  userId: string,
  campaignId: string,
  input: z.infer<typeof sessionPlanCreateSchema>,
): Promise<GmSessionPlan> {
  return db.transaction((tx) => createSessionPlanTx(tx, userId, campaignId, input));
}

export async function updateSessionPlanTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  planId: string,
  input: z.infer<typeof sessionPlanPatchSchema>,
  options?: {
    requireExpectedRevision?: boolean;
    rejectArchived?: boolean;
    requireStillDraft?: boolean;
  },
): Promise<GmSessionPlan> {
  await requireGm(tx, campaignId, userId);
  const [existing] = await tx
    .select()
    .from(gmSessionPlan)
    .where(and(eq(gmSessionPlan.id, planId), eq(gmSessionPlan.campaignId, campaignId)))
    .for("update");
  if (!existing) throw new GmCampaignError("Plano de sessão não encontrado.", 404);
  if (options?.rejectArchived && existing.archivedAt !== null) {
    throw new GmCampaignError(
      "Plano de sessão arquivado não pode ser editado pelo Copiloto MCP.",
      409,
      existing.revision,
    );
  }
  if (
    options?.requireStillDraft &&
    (existing.status !== "draft" || existing.linkedSessionId !== null)
  ) {
    throw new GmCampaignError(
      `ALREADY_VISIBLE_TO_PLAYERS: Este plano de sessão não está mais em rascunho (status "${existing.status}") ou já foi vinculado a uma sessão ao vivo e não pode ser alterado via MCP.`,
      409,
      existing.revision,
    );
  }
  if (options?.requireExpectedRevision && input.expectedRevision === undefined) {
    throw new GmCampaignError(
      "expectedRevision é obrigatório para editar este plano de sessão.",
      400,
    );
  }
  if (
    input.expectedRevision !== undefined &&
    existing.revision !== input.expectedRevision
  ) {
    throw new GmCampaignError(
      "Este plano de sessão foi alterado em outra aba. Recarregue antes de salvar.",
      409,
      existing.revision,
    );
  }

  if (input.chapterId !== undefined) {
    await assertChapterInCampaign(tx, campaignId, input.chapterId);
  }
  if (input.sceneIds !== undefined) {
    await assertIdsInCampaign(tx, campaignId, input.sceneIds, "scene");
  }
  if (input.npcIds !== undefined) {
    await assertIdsInCampaign(tx, campaignId, input.npcIds, "npc");
  }
  if (input.encounterIds !== undefined) {
    await assertIdsInCampaign(tx, campaignId, input.encounterIds, "encounter");
  }

  const nextData = {
    previousSummary: input.previousSummary ?? existing.data.previousSummary,
    playerRecap: input.playerRecap ?? existing.data.playerRecap,
    startingPoint: input.startingPoint ?? existing.data.startingPoint,
    sceneIds: input.sceneIds ?? existing.data.sceneIds,
    objectives: input.objectives ?? existing.data.objectives,
    npcIds: input.npcIds ?? existing.data.npcIds,
    clues: input.clues ?? existing.data.clues,
    encounterIds: input.encounterIds ?? existing.data.encounterIds,
    proposedRewards: input.proposedRewards ?? existing.data.proposedRewards,
    checklist: input.checklist ?? existing.data.checklist,
    gmNotes: input.gmNotes !== undefined ? input.gmNotes : existing.data.gmNotes,
  };

  const now = new Date();
  await tx
    .update(gmSessionPlan)
    .set({
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.scheduledForLabel !== undefined
        ? { scheduledForLabel: input.scheduledForLabel }
        : {}),
      ...(input.chapterId !== undefined ? { chapterId: input.chapterId } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      data: nextData,
      revision: existing.revision + 1,
      updatedAt: now,
    })
    .where(eq(gmSessionPlan.id, planId));

  const [updated] = await tx
    .select()
    .from(gmSessionPlan)
    .where(eq(gmSessionPlan.id, planId));
  return rowToPlan(updated!);
}

export async function updateSessionPlan(
  userId: string,
  campaignId: string,
  planId: string,
  input: z.infer<typeof sessionPlanPatchSchema>,
): Promise<GmSessionPlan> {
  return db.transaction((tx) =>
    updateSessionPlanTx(tx, userId, campaignId, planId, input),
  );
}

export async function archiveSessionPlan(
  userId: string,
  campaignId: string,
  planId: string,
) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmSessionPlan)
      .where(and(eq(gmSessionPlan.id, planId), eq(gmSessionPlan.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Plano de sessão não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmSessionPlan)
      .set({ archivedAt: now, revision: existing.revision + 1, updatedAt: now })
      .where(eq(gmSessionPlan.id, planId));
    return { ok: true, id: planId, archivedAt: now.toISOString() };
  });
}

export async function restoreSessionPlan(
  userId: string,
  campaignId: string,
  planId: string,
): Promise<GmSessionPlan> {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmSessionPlan)
      .where(and(eq(gmSessionPlan.id, planId), eq(gmSessionPlan.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Plano de sessão não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmSessionPlan)
      .set({ archivedAt: null, revision: existing.revision + 1, updatedAt: now })
      .where(eq(gmSessionPlan.id, planId));
    const [restored] = await tx
      .select()
      .from(gmSessionPlan)
      .where(eq(gmSessionPlan.id, planId));
    return rowToPlan(restored!);
  });
}

// =========================================================================
// Recap Versionado Pós-Sessão (gm_session_recap) — sessão fechada imutável
// =========================================================================

export async function listSessionRecaps(
  userId: string,
  campaignId: string,
  sessionId: string,
): Promise<Array<GmSessionRecap | GmSessionRecapPlayerView>> {
  return db.transaction(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const [sess] = await tx
        .select({ id: gmSession.id })
        .from(gmSession)
        .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)));
      if (!sess) throw new GmCampaignError("Sessão não encontrada.", 404);

      const rows = await tx
        .select()
        .from(gmSessionRecap)
        .where(
          and(
            eq(gmSessionRecap.campaignId, campaignId),
            eq(gmSessionRecap.sessionId, sessionId),
          ),
        )
        .orderBy(desc(gmSessionRecap.version));

      const recaps = rows.map(rowToRecap);
      return member.role === "gm" ? recaps : recaps.map(projectRecapForPlayer);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function saveSessionRecap(
  userId: string,
  campaignId: string,
  sessionId: string,
  input: z.infer<typeof sessionRecapCreateSchema>,
): Promise<GmSessionRecap> {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [sess] = await tx
      .select({ id: gmSession.id })
      .from(gmSession)
      .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)));
    if (!sess) throw new GmCampaignError("Sessão não encontrada.", 404);

    await assertChapterInCampaign(tx, campaignId, input.chapterId);

    const [maxRow] = await tx
      .select({ maxVer: sql<number>`coalesce(max(${gmSessionRecap.version}), 0)` })
      .from(gmSessionRecap)
      .where(eq(gmSessionRecap.sessionId, sessionId));
    const nextVersion = Number(maxRow?.maxVer ?? 0) + 1;

    const id = randomUUID();
    const now = new Date();
    await tx.insert(gmSessionRecap).values({
      id,
      campaignId,
      sessionId,
      version: nextVersion,
      summaryPublic: input.summaryPublic,
      gmNotes: input.gmNotes ?? null,
      decisions: input.decisions,
      worldChanges: input.worldChanges,
      nextSessionHook: input.nextSessionHook,
      chapterId: input.chapterId ?? null,
      authorId: userId,
      createdAt: now,
    });

    // Atualiza opcionalmente o status do capítulo e "onde estamos" sem mutar a sessão fechada
    if (input.chapterId && input.markChapterStatus) {
      await tx
        .update(gmChapter)
        .set({
          status: input.markChapterStatus,
          revision: sql`${gmChapter.revision} + 1`,
          updatedAt: now,
        })
        .where(and(eq(gmChapter.id, input.chapterId), eq(gmChapter.campaignId, campaignId)));
    }
    if (
      input.updateWhereWeAre !== undefined ||
      input.updateNextSessionNote !== undefined ||
      input.chapterId !== undefined
    ) {
      const [prof] = await tx
        .select()
        .from(gmCampaignProfile)
        .where(eq(gmCampaignProfile.campaignId, campaignId))
        .for("update");
      if (prof) {
        await tx
          .update(gmCampaignProfile)
          .set({
            ...(input.updateWhereWeAre !== undefined
              ? { currentWhereWeAre: input.updateWhereWeAre }
              : {}),
            ...(input.updateNextSessionNote !== undefined
              ? { nextSessionNote: input.updateNextSessionNote }
              : {}),
            ...(input.chapterId ? { currentChapterId: input.chapterId } : {}),
            revision: prof.revision + 1,
            updatedAt: now,
          })
          .where(eq(gmCampaignProfile.campaignId, campaignId));
      }
    }

    const [created] = await tx
      .select()
      .from(gmSessionRecap)
      .where(eq(gmSessionRecap.id, id));
    return rowToRecap(created!);
  });
}

// =========================================================================
// Recompensas / Settlement Idempotente (gm_settlement) — zero duplicação!
// =========================================================================

export async function listSessionSettlements(
  userId: string,
  campaignId: string,
  sessionId: string,
): Promise<GmSettlement[]> {
  return db.transaction(
    async (tx) => {
      await requireActiveMember(tx, campaignId, userId);
      const [sess] = await tx
        .select({ id: gmSession.id })
        .from(gmSession)
        .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)));
      if (!sess) throw new GmCampaignError("Sessão não encontrada.", 404);

      const rows = await tx
        .select()
        .from(gmSettlement)
        .where(
          and(
            eq(gmSettlement.campaignId, campaignId),
            eq(gmSettlement.sessionId, sessionId),
          ),
        )
        .orderBy(desc(gmSettlement.createdAt));

      return rows.map(rowToSettlement);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function applySessionSettlement(
  userId: string,
  campaignId: string,
  sessionId: string,
  input: z.infer<typeof sessionSettlementCreateSchema>,
): Promise<{ settlement: GmSettlement; alreadyApplied: boolean }> {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [sess] = await tx
      .select({ id: gmSession.id })
      .from(gmSession)
      .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)));
    if (!sess) throw new GmCampaignError("Sessão não encontrada.", 404);

    const [camp] = await tx
      .select({ settings: gmCampaign.settings })
      .from(gmCampaign)
      .where(eq(gmCampaign.id, campaignId));
    if (!camp) throw new GmCampaignError("Campanha não encontrada.", 404);

    // Chave única (session_id, settlement_key) impede premiação duplicada!
    const [existing] = await tx
      .select()
      .from(gmSettlement)
      .where(
        and(
          eq(gmSettlement.sessionId, sessionId),
          eq(gmSettlement.settlementKey, input.settlementKey),
        ),
      );
    if (existing) {
      return { settlement: rowToSettlement(existing), alreadyApplied: true };
    }

    const allHeroRows = await tx
      .select()
      .from(gmHero)
      .where(
        and(
          eq(gmHero.campaignId, campaignId),
          eq(gmHero.status, "active"),
          isNull(gmHero.archivedAt),
        ),
      )
      .for("update");

    const heroById = new Map(allHeroRows.map((h) => [h.id, h]));

    if (input.heroIds && input.heroIds.length > 0) {
      const invalid = input.heroIds.some((hid) => !heroById.has(hid));
      if (invalid) {
        throw new GmCampaignError(
          "Um ou mais heróis selecionados não pertencem a esta campanha.",
          400,
        );
      }
    }
    if (input.heroOverrides && input.heroOverrides.length > 0) {
      const invalid = input.heroOverrides.some((ov) => !heroById.has(ov.heroId));
      if (invalid) {
        throw new GmCampaignError(
          "Um ou mais heróis informados nos ajustes individuais não pertencem a esta campanha.",
          400,
        );
      }
    }

    const memberRows = await tx
      .select({ userId: gmMember.userId, alias: gmMember.alias })
      .from(gmMember)
      .where(and(eq(gmMember.campaignId, campaignId), eq(gmMember.status, "active")));
    const aliasByUserId = new Map(memberRows.map((m) => [m.userId, m.alias]));

    const participationByHeroId = await loadSessionParticipationMapTx(tx, {
      campaignId,
      sessionId,
    });
    const campaignPolicy = normalizeCampaignAbsenceRewardPolicy(
      camp.settings?.absenceRewardPolicy,
    );

    const preview = computeSessionSettlementPreview({
      heroes: allHeroRows.map((h) => ({
        heroId: h.id,
        heroName: h.name,
        ownerUserId: h.ownerId,
        ownerAlias: aliasByUserId.get(h.ownerId) ?? "Jogador",
      })),
      participationByHeroId,
      xpEach: input.xpEach,
      goldGpEach: input.goldGpEach,
      campaignPolicy,
      policyOverride: input.policyOverride ?? null,
      heroOverrides: input.heroOverrides,
      explicitHeroIds: input.heroIds,
    });

    if (preview.requiresPolicyConfirmation) {
      throw new GmCampaignError(
        "Esta sessão teve participantes ausentes ou chegada tardia e a campanha ainda não possui política de recompensas configurada. Revise o destino das recompensas e confirme explicitamente.",
        409,
        undefined,
        "ABSENCE_REWARD_POLICY_UNCONFIGURED",
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const canonicalEntries = (input.canonicalItemIds ?? [])
      .map((itemId) => findCompendiumEntry(itemId))
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
    const itemLabels = [
      ...input.items,
      ...canonicalEntries.map((entry) => entry.namePt),
    ];

    const appliedHeroIds: string[] = [];
    for (const entry of preview.distribution.entries) {
      if (entry.excluded) continue;
      const hero = heroById.get(entry.heroId);
      if (!hero) continue;
      let nextBuild = structuredClone(hero.build);
      if (entry.xpAwarded > 0) {
        nextBuild.xp = (nextBuild.xp ?? 0) + entry.xpAwarded;
      }
      if (entry.goldGpAwarded > 0) {
        nextBuild.goldCp = (nextBuild.goldCp ?? 0) + entry.goldGpAwarded * 100;
      }
      if (entry.receivesItems) {
        for (const compEntry of canonicalEntries) {
          try {
            nextBuild = applyGmGrantLootToBuild(nextBuild, {
              campaignId,
              entry: compEntry,
              quantity: 1,
              identified: true,
              note: `Recompensa da sessão (${input.settlementKey})`,
              nowIso,
            }).build;
          } catch {
            // Ignora item incompatível sem abortar a recompensa de XP/PO
          }
        }
      }
      await tx
        .update(gmHero)
        .set({ build: nextBuild, updatedAt: now })
        .where(eq(gmHero.id, hero.id));
      appliedHeroIds.push(hero.id);
    }

    const id = randomUUID();
    await tx.insert(gmSettlement).values({
      id,
      campaignId,
      sessionId,
      settlementKey: input.settlementKey,
      xpEach: input.xpEach,
      goldGpEach: input.goldGpEach,
      items: itemLabels,
      notes: input.notes,
      appliedToHeroIds: appliedHeroIds,
      distribution: preview.distribution,
      confirmedBy: userId,
      createdAt: now,
    });

    const [created] = await tx
      .select()
      .from(gmSettlement)
      .where(eq(gmSettlement.id, id));
    return { settlement: rowToSettlement(created!), alreadyApplied: false };
  });
}
