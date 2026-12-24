import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { db } from "@/lib/db/client";
import { gmAsset, gmMap, gmMapRevision, gmMember } from "@/lib/db/schema";
import {
  compileMapDraftToArenaMap,
  createBlankMapDraft,
  generateMapThumbnailSvg,
  isSafeMapBackgroundUrl,
  mapDraftFromPreset,
  projectMapVisualForViewer,
  resolvedMapFromRevision,
  type GmCustomMapDetail,
  type GmCustomMapSummary,
  type GmMapCategory,
  type GmMapDraft,
  type GmMapRevisionData,
  type mapCreateSchema,
  type mapPatchSchema,
} from "@/lib/game/gm-campaign/map-draft";
import type { ResolvedGmMap } from "@/lib/game/gm-campaign/map-ref";
import { GmCampaignError } from "./errors";

export type MapStoreTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Tx = MapStoreTx;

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
    throw new GmCampaignError("Apenas o mestre pode gerenciar a biblioteca de mapas.", 403);
  }
  return member;
}

/**
 * Valida e canoniza a imagem de fundo do rascunho contra cross-tenant / URLs externas arbitrárias.
 */
async function sanitizeMapBackgroundTx(
  tx: Tx,
  campaignId: string,
  draft: GmMapDraft,
  options?: { stripInvalid?: boolean },
): Promise<void> {
  const assetId = draft.floor.backgroundAssetId?.trim();
  if (assetId) {
    const [asset] = await tx
      .select({ id: gmAsset.id, kind: gmAsset.kind, archivedAt: gmAsset.archivedAt })
      .from(gmAsset)
      .where(and(eq(gmAsset.id, assetId), eq(gmAsset.campaignId, campaignId)));
    if (
      !asset ||
      asset.archivedAt !== null ||
      (asset.kind !== "map-background" && asset.kind !== "handout-image")
    ) {
      if (options?.stripInvalid) {
        delete draft.floor.backgroundAssetId;
        delete draft.floor.backgroundUrl;
        delete draft.floor.backgroundTransform;
        return;
      }
      throw new GmCampaignError(
        "Imagem de fundo vinculada não encontrada ou indisponível nesta campanha.",
        400,
      );
    }
    draft.floor.backgroundAssetId = asset.id;
    draft.floor.backgroundUrl = `/api/mesa/${campaignId}/assets/${asset.id}/file`;
    return;
  }

  if (draft.floor.backgroundUrl) {
    if (!isSafeMapBackgroundUrl(draft.floor.backgroundUrl, campaignId)) {
      if (options?.stripInvalid) {
        delete draft.floor.backgroundUrl;
        delete draft.floor.backgroundTransform;
        return;
      }
      throw new GmCampaignError(
        "URL de imagem de fundo inválida ou pertencente a outra campanha.",
        400,
      );
    }
  }
}

function rowToSummary(row: typeof gmMap.$inferSelect): GmCustomMapSummary {
  return {
    id: row.id,
    campaignId: row.campaignId,
    title: row.title,
    description: row.description,
    category: row.category,
    status: row.status,
    favorite: row.favorite,
    sourcePresetId: row.sourcePresetId,
    tags: row.tags ?? [],
    width: row.draft.width,
    height: row.draft.height,
    hasVerticality: (row.draft.elevations?.length ?? 0) > 0,
    thumbnailSvg: row.thumbnailSvg,
    latestRevisionId: row.latestRevisionId,
    latestRevisionNumber: row.latestRevisionNumber,
    revision: row.revision,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function rowToDetail(row: typeof gmMap.$inferSelect): GmCustomMapDetail {
  return {
    ...rowToSummary(row),
    draft: structuredClone(row.draft),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listCampaignMaps(
  userId: string,
  campaignId: string,
  options?: { includeArchived?: boolean },
): Promise<GmCustomMapSummary[]> {
  return db.transaction(
    async (tx) => {
      await requireGm(tx, campaignId, userId);
      const rows = await tx
        .select()
        .from(gmMap)
        .where(
          options?.includeArchived
            ? eq(gmMap.campaignId, campaignId)
            : and(eq(gmMap.campaignId, campaignId), isNull(gmMap.archivedAt)),
        )
        .orderBy(desc(gmMap.favorite), desc(gmMap.updatedAt));
      return rows.map(rowToSummary);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function getCampaignMapDetail(
  userId: string,
  campaignId: string,
  mapId: string,
) {
  return db.transaction(
    async (tx) => {
      await requireGm(tx, campaignId, userId);
      const [row] = await tx
        .select()
        .from(gmMap)
        .where(and(eq(gmMap.id, mapId), eq(gmMap.campaignId, campaignId)));
      if (!row) throw new GmCampaignError("Mapa não encontrado.", 404);

      const revisions = await tx
        .select({
          id: gmMapRevision.id,
          revisionNumber: gmMapRevision.revisionNumber,
          publishedAt: gmMapRevision.publishedAt,
        })
        .from(gmMapRevision)
        .where(and(eq(gmMapRevision.mapId, mapId), eq(gmMapRevision.campaignId, campaignId)))
        .orderBy(desc(gmMapRevision.revisionNumber))
        .limit(20);

      return {
        ...rowToDetail(row),
        revisions: revisions.map((r) => ({
          id: r.id,
          revisionNumber: r.revisionNumber,
          publishedAt: r.publishedAt.toISOString(),
        })),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function getCampaignMapRevision(
  userId: string,
  campaignId: string,
  mapId: string,
  revisionId: string,
): Promise<{
  id: string;
  mapId: string;
  revisionNumber: number;
  publishedAt: string;
  data: GmMapRevisionData;
}> {
  return db.transaction(
    async (tx) => {
      await requireGm(tx, campaignId, userId);
      const [row] = await tx
        .select()
        .from(gmMapRevision)
        .where(
          and(
            eq(gmMapRevision.id, revisionId),
            eq(gmMapRevision.mapId, mapId),
            eq(gmMapRevision.campaignId, campaignId),
          ),
        );
      if (!row) throw new GmCampaignError("Revisão de mapa não encontrada.", 404);
      return {
        id: row.id,
        mapId: row.mapId,
        revisionNumber: row.revisionNumber,
        publishedAt: row.publishedAt.toISOString(),
        data: row.data,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function createCampaignMapTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  input: z.infer<typeof mapCreateSchema>,
): Promise<GmCustomMapDetail> {
  await requireGm(tx, campaignId, userId);

  let draft: GmMapDraft;
  let category: GmMapCategory = input.category;
  let description = input.description;
  let sourcePresetId: string | null = null;
  let tags = input.tags;

  if (input.mode === "from_preset") {
    if (!input.sourcePresetId) {
      throw new GmCampaignError("Informe sourcePresetId para copiar um modelo.", 400);
    }
    try {
      const cloned = mapDraftFromPreset(input.sourcePresetId, input.title);
      draft = cloned.draft;
      category = input.category || cloned.category;
      description = description || cloned.description;
      sourcePresetId = input.sourcePresetId;
    } catch (err) {
      throw new GmCampaignError(
        err instanceof Error ? err.message : "Modelo de mapa inválido.",
        400,
      );
    }
  } else if (input.mode === "duplicate") {
    if (!input.sourceMapId) {
      throw new GmCampaignError("Informe sourceMapId para duplicar um mapa.", 400);
    }
    const [orig] = await tx
      .select()
      .from(gmMap)
      .where(and(eq(gmMap.id, input.sourceMapId), eq(gmMap.campaignId, campaignId)));
    if (!orig) throw new GmCampaignError("Mapa de origem não encontrado nesta campanha.", 404);
    draft = structuredClone(orig.draft);
    draft.title = input.title?.trim() || `${orig.title} (Cópia)`;
    category = orig.category;
    description = description || orig.description;
    sourcePresetId = orig.sourcePresetId;
    tags = tags.length > 0 ? tags : [...(orig.tags ?? [])];
  } else if (input.mode === "import_json") {
    if (!input.draft) {
      throw new GmCampaignError("Informe o documento draft validado para importação.", 400);
    }
    draft = structuredClone(input.draft);
    if (input.title?.trim()) draft.title = input.title.trim();
  } else {
    draft = createBlankMapDraft({
      title: input.title,
      width: input.width,
      height: input.height,
      floorStyle: input.floorStyle,
      ambientLight: input.ambientLight,
    });
  }

  await sanitizeMapBackgroundTx(tx, campaignId, draft, {
    stripInvalid: input.mode === "import_json",
  });

  const compiled = compileMapDraftToArenaMap(draft);
  if (compiled.errors.length > 0 && input.mode === "import_json") {
    throw new GmCampaignError(compiled.errors[0]!, 400);
  }

  const id = randomUUID();
  const now = new Date();
  const thumbnailSvg = generateMapThumbnailSvg(draft);

  await tx.insert(gmMap).values({
    id,
    campaignId,
    authorId: userId,
    title: draft.title,
    description,
    category,
    status: "draft",
    favorite: false,
    sourcePresetId,
    tags,
    draft,
    thumbnailSvg,
    latestRevisionId: null,
    latestRevisionNumber: 0,
    revision: 1,
    createdAt: now,
    updatedAt: now,
  });

  const [created] = await tx.select().from(gmMap).where(eq(gmMap.id, id));
  return rowToDetail(created!);
}

export async function createCampaignMap(
  userId: string,
  campaignId: string,
  input: z.infer<typeof mapCreateSchema>,
): Promise<GmCustomMapDetail> {
  return db.transaction((tx) => createCampaignMapTx(tx, userId, campaignId, input));
}

export async function updateCampaignMapTx(
  tx: Tx,
  userId: string,
  campaignId: string,
  mapId: string,
  input: z.infer<typeof mapPatchSchema>,
  options?: { validateCompiled?: boolean; requireExpectedRevision?: boolean },
): Promise<GmCustomMapDetail> {
  await requireGm(tx, campaignId, userId);
  const [existing] = await tx
    .select()
    .from(gmMap)
    .where(and(eq(gmMap.id, mapId), eq(gmMap.campaignId, campaignId)))
    .for("update");
  if (!existing) throw new GmCampaignError("Mapa não encontrado.", 404);
  if (options?.requireExpectedRevision && input.expectedRevision === undefined) {
    throw new GmCampaignError("Informe expectedRevision para atualizar o mapa.", 400);
  }
  if (
    input.expectedRevision !== undefined &&
    existing.revision !== input.expectedRevision
  ) {
    throw new GmCampaignError(
      "Este mapa foi modificado em outra aba. Recarregue antes de salvar.",
      409,
      existing.revision,
    );
  }

  const nextDraft = input.draft
    ? structuredClone(input.draft)
    : structuredClone(existing.draft);
  if (input.title !== undefined) {
    nextDraft.title = input.title;
  }
  const nextTitle = input.title ?? nextDraft.title ?? existing.title;
  nextDraft.title = nextTitle;

  await sanitizeMapBackgroundTx(tx, campaignId, nextDraft);

  if (options?.validateCompiled) {
    const compiled = compileMapDraftToArenaMap(nextDraft);
    if (compiled.errors.length > 0) {
      throw new GmCampaignError(compiled.errors[0]!, 400);
    }
  }

  const thumbnailSvg = generateMapThumbnailSvg(nextDraft);
  const now = new Date();

  await tx
    .update(gmMap)
    .set({
      title: nextTitle,
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.favorite !== undefined ? { favorite: input.favorite } : {}),
      ...(input.tags !== undefined ? { tags: input.tags } : {}),
      draft: nextDraft,
      thumbnailSvg,
      revision: existing.revision + 1,
      updatedAt: now,
    })
    .where(eq(gmMap.id, mapId));

  const [updated] = await tx.select().from(gmMap).where(eq(gmMap.id, mapId));
  return rowToDetail(updated!);
}

export async function updateCampaignMap(
  userId: string,
  campaignId: string,
  mapId: string,
  input: z.infer<typeof mapPatchSchema>,
): Promise<GmCustomMapDetail> {
  return db.transaction((tx) => updateCampaignMapTx(tx, userId, campaignId, mapId, input));
}

export async function publishCampaignMap(
  userId: string,
  campaignId: string,
  mapId: string,
  options?: { draft?: GmMapDraft; expectedRevision?: number },
): Promise<{
  map: GmCustomMapDetail;
  revisionId: string;
  revisionNumber: number;
  revisionData: GmMapRevisionData;
}> {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmMap)
      .where(and(eq(gmMap.id, mapId), eq(gmMap.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Mapa não encontrado.", 404);
    if (
      options?.expectedRevision !== undefined &&
      existing.revision !== options.expectedRevision
    ) {
      throw new GmCampaignError(
        "Este mapa foi modificado em outra aba. Recarregue antes de publicar.",
        409,
        existing.revision,
      );
    }

    const effectiveDraft = options?.draft
      ? structuredClone(options.draft)
      : structuredClone(existing.draft);
    await sanitizeMapBackgroundTx(tx, campaignId, effectiveDraft);
    const nextRevisionNumber = existing.latestRevisionNumber + 1;
    const compiled = compileMapDraftToArenaMap(effectiveDraft, {
      revisionTag: `map:${mapId}:v${nextRevisionNumber}`,
    });
    if (compiled.errors.length > 0) {
      throw new GmCampaignError(compiled.errors[0]!, 400);
    }

    const now = new Date();
    const revisionId = randomUUID();
    const revisionData: GmMapRevisionData = {
      schemaVersion: 1,
      mapId,
      revisionNumber: nextRevisionNumber,
      publishedAt: now.toISOString(),
      draft: effectiveDraft,
      compiledMap: compiled.map,
      publicVisual: projectMapVisualForViewer(effectiveDraft, "player"),
      partySpawns: compiled.partySpawns,
      enemySpawns: compiled.enemySpawns,
    };

    await tx.insert(gmMapRevision).values({
      id: revisionId,
      campaignId,
      mapId,
      revisionNumber: nextRevisionNumber,
      data: revisionData,
      publishedAt: now,
    });

    const thumbnailSvg = generateMapThumbnailSvg(effectiveDraft);
    await tx
      .update(gmMap)
      .set({
        title: effectiveDraft.title,
        status: "published",
        draft: effectiveDraft,
        thumbnailSvg,
        latestRevisionId: revisionId,
        latestRevisionNumber: nextRevisionNumber,
        revision: existing.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmMap.id, mapId));

    const [updated] = await tx.select().from(gmMap).where(eq(gmMap.id, mapId));
    return {
      map: rowToDetail(updated!),
      revisionId,
      revisionNumber: nextRevisionNumber,
      revisionData,
    };
  });
}

export async function archiveCampaignMap(
  userId: string,
  campaignId: string,
  mapId: string,
) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmMap)
      .where(and(eq(gmMap.id, mapId), eq(gmMap.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Mapa não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmMap)
      .set({
        status: "archived",
        archivedAt: now,
        revision: existing.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmMap.id, mapId));
    return { ok: true, id: mapId, archivedAt: now.toISOString() };
  });
}

export async function restoreCampaignMap(
  userId: string,
  campaignId: string,
  mapId: string,
): Promise<GmCustomMapDetail> {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmMap)
      .where(and(eq(gmMap.id, mapId), eq(gmMap.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Mapa não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmMap)
      .set({
        status: existing.latestRevisionId ? "published" : "draft",
        archivedAt: null,
        revision: existing.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmMap.id, mapId));
    const [restored] = await tx.select().from(gmMap).where(eq(gmMap.id, mapId));
    return rowToDetail(restored!);
  });
}

/**
 * Resolve uma referência `MapRef { kind: "custom" }` contra as revisões imutáveis no Postgres.
 * Nunca faz fallback silencioso para presets ou Arena Vertical.
 */
export async function resolveCampaignCustomMapTx(
  tx: Tx,
  campaignId: string,
  mapId: string,
  revisionId?: string,
): Promise<ResolvedGmMap | null> {
  if (revisionId) {
    const [rev] = await tx
      .select()
      .from(gmMapRevision)
      .where(
        and(
          eq(gmMapRevision.id, revisionId),
          eq(gmMapRevision.mapId, mapId),
          eq(gmMapRevision.campaignId, campaignId),
        ),
      );
    if (!rev) return null;
    return resolvedMapFromRevision(mapId, rev.id, rev.data);
  }

  const [mapRow] = await tx
    .select()
    .from(gmMap)
    .where(
      and(
        eq(gmMap.id, mapId),
        eq(gmMap.campaignId, campaignId),
        isNull(gmMap.archivedAt),
      ),
    );
  if (!mapRow || !mapRow.latestRevisionId) return null;

  const [rev] = await tx
    .select()
    .from(gmMapRevision)
    .where(
      and(
        eq(gmMapRevision.id, mapRow.latestRevisionId),
        eq(gmMapRevision.campaignId, campaignId),
      ),
    );
  if (!rev) return null;
  return resolvedMapFromRevision(mapId, rev.id, rev.data);
}
