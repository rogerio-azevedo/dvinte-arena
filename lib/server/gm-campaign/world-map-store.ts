import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { z } from "zod";
import { db } from "@/lib/db/client";
import {
  gmAsset,
  gmCampaign,
  gmLocation,
  gmMap,
  gmMember,
  gmNpc,
  gmWorldMap,
  gmWorldMapPin,
} from "@/lib/db/schema";
import { normalizeCompareKey } from "@/lib/game/gm-campaign/import";
import {
  projectLocationForViewer,
  projectNpcForViewer,
  type GmLocation,
  type GmNpc,
} from "@/lib/game/gm-campaign/organizer";
import {
  ELATHAR_INITIAL_LOCATIONS_TEMPLATE,
  projectWorldMapDetailForViewer,
  type GmWorldMapAssetOption,
  type GmWorldMapDetail,
  type GmWorldMapPayload,
  type GmWorldMapPin,
  type GmWorldMapVersionSummary,
  type WorldMapImportCandidate,
  type WorldMapImportPreviewItem,
  type WorldMapImportPreviewResult,
  type worldMapCreateSchema,
  type worldMapImportRequestSchema,
  type worldMapPatchSchema,
  type worldMapPinCreateSchema,
  type worldMapPinPatchSchema,
} from "@/lib/game/gm-campaign/world-map";
import { isR2Configured, r2DeleteObject, r2PutObject } from "@/lib/server/storage/r2";
import {
  PILOT_ELATHAR_STORAGE_KEY,
  getLocalPilotElatharMeta,
  isAssetStorageConfigured,
  readLocalPilotElatharBinary,
  readStoredAssetBytes,
} from "./asset-store";
import { readImageDimensions } from "./asset-validation";
import { GmCampaignError } from "./errors";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const WORLD_MAP_IMAGE_KINDS = ["world-map", "map-background", "handout-image"] as const;

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "42P01";
}

async function withWorldMapTx<T>(
  fn: (tx: Tx) => Promise<T>,
  opts?: Parameters<typeof db.transaction>[1],
): Promise<T> {
  try {
    return await db.transaction(fn, opts);
  } catch (err) {
    if (isMissingRelationError(err)) {
      throw new GmCampaignError(
        "Tabelas do Mapa-múndi pendentes de migração (execute npm run db:migrate).",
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
  if (!member) {
    throw new GmCampaignError("Acesso negado a esta campanha.", 403);
  }
  return member;
}

async function requireGm(tx: Tx, campaignId: string, userId: string) {
  const member = await requireActiveMember(tx, campaignId, userId);
  if (member.role !== "gm") {
    throw new GmCampaignError("Apenas o mestre pode editar o mapa-múndi.", 403);
  }
  return member;
}

function rowToPin(row: typeof gmWorldMapPin.$inferSelect): GmWorldMapPin {
  return {
    id: row.id,
    campaignId: row.campaignId,
    worldMapId: row.worldMapId,
    locationId: row.locationId,
    linkedMapId: row.linkedMapId,
    x: row.x,
    y: row.y,
    labelOverride: row.labelOverride,
    pinStyle: row.pinStyle,
    visibility: row.visibility,
    anchorStatus: row.anchorStatus,
    ...(row.notes !== null ? { notes: row.notes } : {}),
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
    ...(row.privateNotes !== null ? { privateNotes: row.privateNotes } : {}),
    tags: row.tags ?? [],
    revision: row.revision,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function rowToNpc(row: typeof gmNpc.$inferSelect): GmNpc {
  return {
    id: row.id,
    campaignId: row.campaignId,
    locationId: row.locationId,
    creatureId: row.creatureId,
    name: row.name,
    titleRole: row.titleRole,
    ...(row.portraitTokenId ? { portraitTokenId: row.portraitTokenId } : {}),
    faction: row.faction,
    attitude: row.attitude,
    status: row.status,
    visibility: row.visibility,
    publicDescription: row.publicDescription,
    ...(row.secrets !== null ? { secrets: row.secrets } : {}),
    ...(row.goals !== null ? { goals: row.goals } : {}),
    ...(row.inventoryNotes !== null ? { inventoryNotes: row.inventoryNotes } : {}),
    tags: row.tags ?? [],
    revision: row.revision,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function buildVersionSummary(
  row: typeof gmWorldMap.$inferSelect,
  counts: { total: number; publicCount: number },
): GmWorldMapVersionSummary {
  return {
    id: row.id,
    campaignId: row.campaignId,
    name: row.name,
    description: row.description,
    assetId: row.assetId,
    imageUrl: `/api/mesa/${row.campaignId}/assets/${row.assetId}/file`,
    imageWidth: row.imageWidth,
    imageHeight: row.imageHeight,
    status: row.status,
    visibility: row.visibility,
    version: row.version,
    revision: row.revision,
    needsAnchorReview: row.needsAnchorReview,
    previousVersionId: row.previousVersionId,
    pinCount: counts.total,
    publicPinCount: counts.publicCount,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function assertCampaignImageAsset(
  tx: Tx,
  campaignId: string,
  assetId: string,
): Promise<typeof gmAsset.$inferSelect> {
  const [asset] = await tx
    .select()
    .from(gmAsset)
    .where(and(eq(gmAsset.id, assetId), eq(gmAsset.campaignId, campaignId)));
  if (
    !asset ||
    asset.archivedAt !== null ||
    !WORLD_MAP_IMAGE_KINDS.includes(asset.kind as (typeof WORLD_MAP_IMAGE_KINDS)[number])
  ) {
    throw new GmCampaignError(
      "Imagem do atlas não encontrada ou indisponível nesta campanha.",
      404,
    );
  }
  return asset;
}

async function assertCampaignLocation(tx: Tx, campaignId: string, locationId: string) {
  const [loc] = await tx
    .select({ id: gmLocation.id, archivedAt: gmLocation.archivedAt })
    .from(gmLocation)
    .where(and(eq(gmLocation.id, locationId), eq(gmLocation.campaignId, campaignId)));
  if (!loc || loc.archivedAt !== null) {
    throw new GmCampaignError("Local não encontrado nesta campanha.", 404);
  }
}

async function assertCampaignTacticalMap(tx: Tx, campaignId: string, mapId: string) {
  const [m] = await tx
    .select({ id: gmMap.id, archivedAt: gmMap.archivedAt })
    .from(gmMap)
    .where(and(eq(gmMap.id, mapId), eq(gmMap.campaignId, campaignId)));
  if (!m || m.archivedAt !== null) {
    throw new GmCampaignError("Mapa tático não encontrado nesta campanha.", 404);
  }
}

/**
 * Reverte visibilidade de um asset de world-map para "gm-secret" caso nenhum outro
 * mapa-múndi publicado na mesma campanha o referencie.
 */
async function syncWorldMapAssetVisibilityIfUnpublished(
  tx: Tx,
  campaignId: string,
  assetId: string,
  now: Date,
) {
  const [asset] = await tx
    .select({ id: gmAsset.id, kind: gmAsset.kind, visibility: gmAsset.visibility })
    .from(gmAsset)
    .where(and(eq(gmAsset.id, assetId), eq(gmAsset.campaignId, campaignId)));
  if (!asset || asset.kind !== "world-map" || asset.visibility !== "public") return;

  const [stillPublished] = await tx
    .select({ id: gmWorldMap.id })
    .from(gmWorldMap)
    .where(
      and(
        eq(gmWorldMap.campaignId, campaignId),
        eq(gmWorldMap.assetId, assetId),
        eq(gmWorldMap.status, "published"),
        eq(gmWorldMap.visibility, "public"),
        isNull(gmWorldMap.archivedAt),
      ),
    )
    .limit(1);

  if (!stillPublished) {
    await tx
      .update(gmAsset)
      .set({ visibility: "gm-secret", updatedAt: now })
      .where(and(eq(gmAsset.id, assetId), eq(gmAsset.campaignId, campaignId)));
  }
}

export async function getCampaignWorldMapPayload(
  userId: string,
  campaignId: string,
  options?: { worldMapId?: string; includeArchived?: boolean },
): Promise<GmWorldMapPayload> {
  const pilotMeta = await getLocalPilotElatharMeta();

  return withWorldMapTx(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const isGm = member.role === "gm";

      const [campaign] = await tx
        .select({ id: gmCampaign.id, title: gmCampaign.title })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, campaignId));
      if (!campaign) {
        throw new GmCampaignError("Campanha indisponível.", 404);
      }

      const mapRows = await tx
        .select()
        .from(gmWorldMap)
        .where(
          isGm
            ? options?.includeArchived
              ? eq(gmWorldMap.campaignId, campaignId)
              : and(eq(gmWorldMap.campaignId, campaignId), isNull(gmWorldMap.archivedAt))
            : and(
                eq(gmWorldMap.campaignId, campaignId),
                eq(gmWorldMap.status, "published"),
                eq(gmWorldMap.visibility, "public"),
                isNull(gmWorldMap.archivedAt),
              ),
        )
        .orderBy(desc(gmWorldMap.version));

      let selectedMapRow: (typeof gmWorldMap.$inferSelect) | undefined;
      if (isGm && options?.worldMapId) {
        selectedMapRow = mapRows.find((r) => r.id === options.worldMapId);
        if (!selectedMapRow) {
          throw new GmCampaignError("Versão do mapa-múndi não encontrada.", 404);
        }
      } else if (isGm) {
        selectedMapRow =
          mapRows.find((r) => r.status === "published" && r.archivedAt === null) ??
          mapRows.find((r) => r.archivedAt === null) ??
          mapRows[0];
      } else {
        selectedMapRow = mapRows[0];
      }

      // Garante que o jogador nunca receba mapa apontando para asset privado ou arquivado
      if (!isGm && selectedMapRow) {
        const [asset] = await tx
          .select({ visibility: gmAsset.visibility, archivedAt: gmAsset.archivedAt })
          .from(gmAsset)
          .where(
            and(
              eq(gmAsset.id, selectedMapRow.assetId),
              eq(gmAsset.campaignId, campaignId),
            ),
          );
        if (!asset || asset.archivedAt !== null || asset.visibility !== "public") {
          selectedMapRow = undefined;
        }
      }

      const locationRows = await tx
        .select()
        .from(gmLocation)
        .where(and(eq(gmLocation.campaignId, campaignId), isNull(gmLocation.archivedAt)))
        .orderBy(asc(gmLocation.name));
      const allLocations = locationRows.map(rowToLocation);
      const allLocationsById = new Map(allLocations.map((l) => [l.id, l]));

      const npcRows = await tx
        .select()
        .from(gmNpc)
        .where(and(eq(gmNpc.campaignId, campaignId), isNull(gmNpc.archivedAt)))
        .orderBy(asc(gmNpc.name));
      const projectedNpcs = npcRows
        .map((r) => projectNpcForViewer(rowToNpc(r), member.role))
        .filter((n): n is GmNpc => n !== null);

      const projectedLocations = allLocations
        .map((loc) => projectLocationForViewer(loc, member.role))
        .filter((l): l is GmLocation => l !== null);

      // Contagem de pins por versão (para o seletor de versões do mestre)
      const mapIds = mapRows.map((m) => m.id);
      const pinCountsByMap = new Map<string, { total: number; publicCount: number }>();
      if (isGm && mapIds.length > 0) {
        const pinSummaryRows = await tx
          .select({
            worldMapId: gmWorldMapPin.worldMapId,
            visibility: gmWorldMapPin.visibility,
            locationId: gmWorldMapPin.locationId,
          })
          .from(gmWorldMapPin)
          .where(
            and(
              eq(gmWorldMapPin.campaignId, campaignId),
              inArray(gmWorldMapPin.worldMapId, mapIds),
              isNull(gmWorldMapPin.archivedAt),
            ),
          );
        for (const row of pinSummaryRows) {
          const entry = pinCountsByMap.get(row.worldMapId) ?? { total: 0, publicCount: 0 };
          entry.total += 1;
          const loc = row.locationId ? allLocationsById.get(row.locationId) : null;
          const isPublic =
            row.visibility === "public" && (!row.locationId || loc?.visibility === "public");
          if (isPublic) entry.publicCount += 1;
          pinCountsByMap.set(row.worldMapId, entry);
        }
      }

      let activeMap: GmWorldMapDetail | null = null;
      if (selectedMapRow) {
        const pinRows = await tx
          .select()
          .from(gmWorldMapPin)
          .where(
            and(
              eq(gmWorldMapPin.campaignId, campaignId),
              eq(gmWorldMapPin.worldMapId, selectedMapRow.id),
              isNull(gmWorldMapPin.archivedAt),
            ),
          )
          .orderBy(asc(gmWorldMapPin.createdAt));

        const pins = pinRows.map(rowToPin);
        const counts = pinCountsByMap.get(selectedMapRow.id) ?? {
          total: pins.length,
          publicCount: pins.filter((p) => p.visibility === "public").length,
        };
        const rawDetail: GmWorldMapDetail = {
          ...buildVersionSummary(selectedMapRow, counts),
          pins,
        };
        activeMap = projectWorldMapDetailForViewer(rawDetail, allLocationsById, member.role);
      }

      let versions: GmWorldMapVersionSummary[] = [];
      let tacticalMaps: Array<{ id: string; title: string; category: string; status: string }> = [];
      let availableAssets: GmWorldMapAssetOption[] = [];

      if (isGm) {
        versions = mapRows.map((row) =>
          buildVersionSummary(
            row,
            pinCountsByMap.get(row.id) ?? { total: 0, publicCount: 0 },
          ),
        );

        const mapList = await tx
          .select({
            id: gmMap.id,
            title: gmMap.title,
            category: gmMap.category,
            status: gmMap.status,
          })
          .from(gmMap)
          .where(and(eq(gmMap.campaignId, campaignId), isNull(gmMap.archivedAt)))
          .orderBy(desc(gmMap.updatedAt))
          .limit(100);
        tacticalMaps = mapList;

        const assetRows = await tx
          .select()
          .from(gmAsset)
          .where(
            and(
              eq(gmAsset.campaignId, campaignId),
              isNull(gmAsset.archivedAt),
              inArray(gmAsset.kind, [...WORLD_MAP_IMAGE_KINDS]),
            ),
          )
          .orderBy(desc(gmAsset.createdAt))
          .limit(60);

        availableAssets = assetRows.map((a) => ({
          id: a.id,
          filename: a.filename,
          mimeType: a.mimeType,
          sizeBytes: a.sizeBytes,
          url: `/api/mesa/${campaignId}/assets/${a.id}/file`,
          kind: a.kind,
          visibility: a.visibility,
          createdAt: a.createdAt.toISOString(),
        }));
      }

      return {
        role: member.role,
        campaignTitle: campaign.title,
        activeMap,
        versions,
        locations: projectedLocations,
        npcs: projectedNpcs,
        tacticalMaps,
        availableAssets,
        r2Configured: isGm ? isAssetStorageConfigured() : false,
        pilotArtAvailable: isGm ? Boolean(pilotMeta?.available) : false,
        pilotArtInfo:
          isGm && pilotMeta
            ? {
                width: pilotMeta.width,
                height: pilotMeta.height,
                filename: pilotMeta.filename,
              }
            : null,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function createCampaignWorldMap(
  userId: string,
  campaignId: string,
  input: z.infer<typeof worldMapCreateSchema>,
): Promise<GmWorldMapDetail> {
  if (input.mode === "pilot-elathar") {
    // Valida permissão GM antes de qualquer leitura/upload de arquivo
    await withWorldMapTx(
      async (tx) => {
        await requireGm(tx, campaignId, userId);
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );

    const pilot = await readLocalPilotElatharBinary();
    const assetId = randomUUID();
    let storageProvider: "r2" | "local-pilot" = "local-pilot";
    let storageKey = PILOT_ELATHAR_STORAGE_KEY;
    let uploadedR2Key: string | null = null;

    if (isR2Configured()) {
      storageProvider = "r2";
      storageKey = `gm-campaigns/${campaignId}/world-map/${assetId}.webp`;
      try {
        await r2PutObject(storageKey, pilot.bytes, pilot.mimeType);
        uploadedR2Key = storageKey;
      } catch (err) {
        throw new GmCampaignError(
          err instanceof Error ? err.message : "Erro ao enviar arte piloto ao Cloudflare R2.",
          502,
        );
      }
    }

    try {
      return await withWorldMapTx(async (tx) => {
        await requireGm(tx, campaignId, userId);
        const now = new Date();
        await tx.insert(gmAsset).values({
          id: assetId,
          campaignId,
          uploadedBy: userId,
          kind: "world-map",
          visibility: "gm-secret",
          filename: pilot.filename,
          mimeType: pilot.mimeType,
          sizeBytes: pilot.bytes.byteLength,
          sha256: pilot.sha256,
          storageProvider,
          storageKey,
          extractedText: null,
          createdAt: now,
          updatedAt: now,
        });

        return insertWorldMapVersionTx(tx, {
          userId,
          campaignId,
          name: input.name,
          description: input.description,
          assetId,
          imageWidth: pilot.width,
          imageHeight: pilot.height,
          now,
        });
      });
    } catch (err) {
      if (uploadedR2Key) {
        await r2DeleteObject(uploadedR2Key);
      }
      throw err;
    }
  }

  // mode === "asset"
  // Primeiro valida GM + asset e detecta dimensões se omitidas
  const assetMeta = await withWorldMapTx(
    async (tx) => {
      await requireGm(tx, campaignId, userId);
      return assertCampaignImageAsset(tx, campaignId, input.assetId);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  let width = input.imageWidth;
  let height = input.imageHeight;
  if (!width || !height) {
    try {
      const bytes = await readStoredAssetBytes(assetMeta.storageProvider, assetMeta.storageKey);
      const dims = readImageDimensions(bytes);
      if (dims) {
        width = width ?? dims.width;
        height = height ?? dims.height;
      }
    } catch {
      // Se não conseguir ler bytes agora, exige dimensões explícitas
    }
  }
  if (!width || !height || width < 64 || height < 64 || width > 16384 || height > 16384) {
    throw new GmCampaignError(
      "Não foi possível detectar as dimensões da imagem; informe largura e altura válidas (64–16384 px).",
      400,
    );
  }

  return withWorldMapTx(async (tx) => {
    await requireGm(tx, campaignId, userId);
    await assertCampaignImageAsset(tx, campaignId, input.assetId);
    return insertWorldMapVersionTx(tx, {
      userId,
      campaignId,
      name: input.name,
      description: input.description,
      assetId: input.assetId,
      imageWidth: width,
      imageHeight: height,
      now: new Date(),
    });
  });
}

async function insertWorldMapVersionTx(
  tx: Tx,
  params: {
    userId: string;
    campaignId: string;
    name: string;
    description: string;
    assetId: string;
    imageWidth: number;
    imageHeight: number;
    now: Date;
  },
): Promise<GmWorldMapDetail> {
  // Lock na linha da campanha para serializar incremento de version
  await tx
    .select({ id: gmCampaign.id })
    .from(gmCampaign)
    .where(eq(gmCampaign.id, params.campaignId))
    .for("update");

  const [maxRow] = await tx
    .select({ maxVersion: sql<number>`coalesce(max(${gmWorldMap.version}), 0)` })
    .from(gmWorldMap)
    .where(eq(gmWorldMap.campaignId, params.campaignId));

  const [latestExisting] = await tx
    .select({ id: gmWorldMap.id })
    .from(gmWorldMap)
    .where(and(eq(gmWorldMap.campaignId, params.campaignId), isNull(gmWorldMap.archivedAt)))
    .orderBy(desc(gmWorldMap.version))
    .limit(1);

  const id = randomUUID();
  const nextVersion = Number(maxRow?.maxVersion ?? 0) + 1;

  await tx.insert(gmWorldMap).values({
    id,
    campaignId: params.campaignId,
    authorId: params.userId,
    name: params.name,
    description: params.description,
    assetId: params.assetId,
    imageWidth: params.imageWidth,
    imageHeight: params.imageHeight,
    status: "draft",
    visibility: "gm-secret",
    version: nextVersion,
    revision: 1,
    needsAnchorReview: false,
    previousVersionId: latestExisting?.id ?? null,
    publishedAt: null,
    archivedAt: null,
    createdAt: params.now,
    updatedAt: params.now,
  });

  const [created] = await tx.select().from(gmWorldMap).where(eq(gmWorldMap.id, id));
  return {
    ...buildVersionSummary(created!, { total: 0, publicCount: 0 }),
    pins: [],
  };
}

export async function updateCampaignWorldMap(
  userId: string,
  campaignId: string,
  input: z.infer<typeof worldMapPatchSchema>,
): Promise<GmWorldMapDetail> {
  // Se for swap-asset sem dimensões, detecta antes de abrir a transação de escrita
  let detectedSwapDims: { width: number; height: number } | null = null;
  if (input.action === "swap-asset") {
    if (!input.assetId) {
      throw new GmCampaignError("Informe assetId para trocar a arte do rascunho.", 400);
    }
    if (!input.imageWidth || !input.imageHeight) {
      const assetMeta = await withWorldMapTx(
        async (tx) => {
          await requireGm(tx, campaignId, userId);
          return assertCampaignImageAsset(tx, campaignId, input.assetId!);
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
      try {
        const bytes = await readStoredAssetBytes(assetMeta.storageProvider, assetMeta.storageKey);
        detectedSwapDims = readImageDimensions(bytes);
      } catch {
        detectedSwapDims = null;
      }
    }
  }

  return withWorldMapTx(async (tx) => {
    await requireGm(tx, campaignId, userId);

    const [existing] = await tx
      .select()
      .from(gmWorldMap)
      .where(and(eq(gmWorldMap.id, input.worldMapId), eq(gmWorldMap.campaignId, campaignId)))
      .for("update");
    if (!existing) {
      throw new GmCampaignError("Mapa-múndi não encontrado nesta campanha.", 404);
    }
    if (existing.revision !== input.expectedRevision) {
      throw new GmCampaignError(
        "Este mapa-múndi foi alterado em outra aba. Recarregue antes de salvar.",
        409,
        existing.revision,
      );
    }

    const now = new Date();
    const action = input.action ?? "update";

    if (action === "publish") {
      if (existing.archivedAt !== null) {
        throw new GmCampaignError("Restaure a versão arquivada antes de publicar.", 400);
      }
      await assertCampaignImageAsset(tx, campaignId, existing.assetId);

      // Rebaixa qualquer outra versão publicada para rascunho (preservando histórico reversível)
      const prevPublished = await tx
        .select()
        .from(gmWorldMap)
        .where(
          and(
            eq(gmWorldMap.campaignId, campaignId),
            eq(gmWorldMap.status, "published"),
            ne(gmWorldMap.id, existing.id),
          ),
        )
        .for("update");

      for (const prev of prevPublished) {
        await tx
          .update(gmWorldMap)
          .set({
            status: "draft",
            visibility: "gm-secret",
            revision: prev.revision + 1,
            updatedAt: now,
          })
          .where(eq(gmWorldMap.id, prev.id));
      }

      await tx
        .update(gmWorldMap)
        .set({
          status: "published",
          visibility: "public",
          publishedAt: now,
          revision: existing.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmWorldMap.id, existing.id));

      // Torna a imagem publicada legível aos membros da campanha
      await tx
        .update(gmAsset)
        .set({ visibility: "public", updatedAt: now })
        .where(and(eq(gmAsset.id, existing.assetId), eq(gmAsset.campaignId, campaignId)));

      for (const prev of prevPublished) {
        if (prev.assetId !== existing.assetId) {
          await syncWorldMapAssetVisibilityIfUnpublished(tx, campaignId, prev.assetId, now);
        }
      }
    } else if (action === "unpublish") {
      await tx
        .update(gmWorldMap)
        .set({
          status: "draft",
          visibility: "gm-secret",
          revision: existing.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmWorldMap.id, existing.id));

      await syncWorldMapAssetVisibilityIfUnpublished(tx, campaignId, existing.assetId, now);
    } else if (action === "archive") {
      await tx
        .update(gmWorldMap)
        .set({
          status: "draft",
          visibility: "gm-secret",
          archivedAt: now,
          revision: existing.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmWorldMap.id, existing.id));

      await syncWorldMapAssetVisibilityIfUnpublished(tx, campaignId, existing.assetId, now);
    } else if (action === "restore") {
      await tx
        .update(gmWorldMap)
        .set({
          status: "draft",
          visibility: "gm-secret",
          archivedAt: null,
          revision: existing.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmWorldMap.id, existing.id));
    } else if (action === "swap-asset") {
      if (existing.status === "published") {
        throw new GmCampaignError(
          "Não troque a imagem diretamente em uma versão publicada. Crie uma nova versão em rascunho para revisar as âncoras sem afetar os jogadores.",
          400,
        );
      }
      if (!input.assetId) {
        throw new GmCampaignError("Informe assetId para trocar a arte.", 400);
      }
      await assertCampaignImageAsset(tx, campaignId, input.assetId);
      const nextWidth = input.imageWidth ?? detectedSwapDims?.width ?? existing.imageWidth;
      const nextHeight = input.imageHeight ?? detectedSwapDims?.height ?? existing.imageHeight;

      const existingPins = await tx
        .select({ id: gmWorldMapPin.id, revision: gmWorldMapPin.revision })
        .from(gmWorldMapPin)
        .where(
          and(
            eq(gmWorldMapPin.worldMapId, existing.id),
            eq(gmWorldMapPin.campaignId, campaignId),
            isNull(gmWorldMapPin.archivedAt),
          ),
        );

      // Troca de imagem exige revisão explícita das âncoras
      if (existingPins.length > 0) {
        await tx
          .update(gmWorldMapPin)
          .set({
            anchorStatus: "needs-review",
            revision: sql`${gmWorldMapPin.revision} + 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(gmWorldMapPin.worldMapId, existing.id),
              eq(gmWorldMapPin.campaignId, campaignId),
              isNull(gmWorldMapPin.archivedAt),
            ),
          );
      }

      await tx
        .update(gmWorldMap)
        .set({
          assetId: input.assetId,
          imageWidth: nextWidth,
          imageHeight: nextHeight,
          needsAnchorReview: existingPins.length > 0,
          revision: existing.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmWorldMap.id, existing.id));
    } else {
      await tx
        .update(gmWorldMap)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.imageWidth !== undefined ? { imageWidth: input.imageWidth } : {}),
          ...(input.imageHeight !== undefined ? { imageHeight: input.imageHeight } : {}),
          ...(input.needsAnchorReview !== undefined
            ? { needsAnchorReview: input.needsAnchorReview }
            : {}),
          revision: existing.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmWorldMap.id, existing.id));
    }

    const [updated] = await tx.select().from(gmWorldMap).where(eq(gmWorldMap.id, existing.id));
    const pinRows = await tx
      .select()
      .from(gmWorldMapPin)
      .where(
        and(
          eq(gmWorldMapPin.campaignId, campaignId),
          eq(gmWorldMapPin.worldMapId, existing.id),
          isNull(gmWorldMapPin.archivedAt),
        ),
      )
      .orderBy(asc(gmWorldMapPin.createdAt));

    const pins = pinRows.map(rowToPin);
    return {
      ...buildVersionSummary(updated!, {
        total: pins.length,
        publicCount: pins.filter((p) => p.visibility === "public").length,
      }),
      pins,
    };
  });
}

export async function createWorldMapPin(
  userId: string,
  campaignId: string,
  input: z.infer<typeof worldMapPinCreateSchema>,
): Promise<{ pin: GmWorldMapPin; createdLocation: GmLocation | null }> {
  return withWorldMapTx(async (tx) => {
    await requireGm(tx, campaignId, userId);

    const [worldMap] = await tx
      .select({ id: gmWorldMap.id, archivedAt: gmWorldMap.archivedAt })
      .from(gmWorldMap)
      .where(and(eq(gmWorldMap.id, input.worldMapId), eq(gmWorldMap.campaignId, campaignId)));
    if (!worldMap || worldMap.archivedAt !== null) {
      throw new GmCampaignError("Mapa-múndi não encontrado nesta campanha.", 404);
    }

    let resolvedLocationId = input.locationId ?? null;
    let createdLocation: GmLocation | null = null;
    const now = new Date();

    if (resolvedLocationId) {
      await assertCampaignLocation(tx, campaignId, resolvedLocationId);
    } else if (input.createLocation) {
      const locId = randomUUID();
      await tx.insert(gmLocation).values({
        id: locId,
        campaignId,
        parentLocationId: null,
        name: input.createLocation.name,
        kind: input.createLocation.kind,
        visibility: input.createLocation.visibility,
        publicDescription: input.createLocation.publicDescription,
        privateNotes: input.createLocation.privateNotes ?? null,
        tags: [],
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
      const [locRow] = await tx.select().from(gmLocation).where(eq(gmLocation.id, locId));
      createdLocation = rowToLocation(locRow!);
      resolvedLocationId = locId;
    }

    if (input.linkedMapId) {
      await assertCampaignTacticalMap(tx, campaignId, input.linkedMapId);
    }

    const pinId = randomUUID();
    await tx.insert(gmWorldMapPin).values({
      id: pinId,
      campaignId,
      worldMapId: input.worldMapId,
      locationId: resolvedLocationId,
      linkedMapId: input.linkedMapId ?? null,
      x: input.x,
      y: input.y,
      labelOverride: input.labelOverride?.trim() || null,
      pinStyle: input.pinStyle,
      visibility: input.visibility,
      anchorStatus: input.anchorStatus,
      notes: input.notes !== undefined ? input.notes : null,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });

    const [createdPin] = await tx.select().from(gmWorldMapPin).where(eq(gmWorldMapPin.id, pinId));
    return {
      pin: rowToPin(createdPin!),
      createdLocation,
    };
  });
}

export async function updateWorldMapPin(
  userId: string,
  campaignId: string,
  pinId: string,
  input: z.infer<typeof worldMapPinPatchSchema>,
): Promise<GmWorldMapPin> {
  return withWorldMapTx(async (tx) => {
    await requireGm(tx, campaignId, userId);

    const [existing] = await tx
      .select()
      .from(gmWorldMapPin)
      .where(and(eq(gmWorldMapPin.id, pinId), eq(gmWorldMapPin.campaignId, campaignId)))
      .for("update");
    if (!existing || existing.archivedAt !== null) {
      throw new GmCampaignError("Ponto do mapa não encontrado.", 404);
    }
    if (existing.revision !== input.expectedRevision) {
      throw new GmCampaignError(
        "Este ponto foi modificado em outra aba. Recarregue antes de salvar.",
        409,
        existing.revision,
      );
    }

    if (input.locationId !== undefined && input.locationId !== null) {
      await assertCampaignLocation(tx, campaignId, input.locationId);
    }
    if (input.linkedMapId !== undefined && input.linkedMapId !== null) {
      await assertCampaignTacticalMap(tx, campaignId, input.linkedMapId);
    }

    const now = new Date();
    await tx
      .update(gmWorldMapPin)
      .set({
        ...(input.x !== undefined ? { x: input.x } : {}),
        ...(input.y !== undefined ? { y: input.y } : {}),
        ...(input.locationId !== undefined ? { locationId: input.locationId } : {}),
        ...(input.linkedMapId !== undefined ? { linkedMapId: input.linkedMapId } : {}),
        ...(input.labelOverride !== undefined
          ? { labelOverride: input.labelOverride ? input.labelOverride.trim() || null : null }
          : {}),
        ...(input.pinStyle !== undefined ? { pinStyle: input.pinStyle } : {}),
        ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
        ...(input.anchorStatus !== undefined ? { anchorStatus: input.anchorStatus } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        revision: existing.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmWorldMapPin.id, pinId));

    const [updated] = await tx.select().from(gmWorldMapPin).where(eq(gmWorldMapPin.id, pinId));
    return rowToPin(updated!);
  });
}

export async function archiveWorldMapPin(
  userId: string,
  campaignId: string,
  pinId: string,
): Promise<{ ok: true; id: string; archivedAt: string }> {
  return withWorldMapTx(async (tx) => {
    await requireGm(tx, campaignId, userId);

    const [existing] = await tx
      .select()
      .from(gmWorldMapPin)
      .where(and(eq(gmWorldMapPin.id, pinId), eq(gmWorldMapPin.campaignId, campaignId)))
      .for("update");
    if (!existing) {
      throw new GmCampaignError("Ponto do mapa não encontrado.", 404);
    }

    const now = new Date();
    await tx
      .update(gmWorldMapPin)
      .set({
        archivedAt: now,
        revision: existing.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmWorldMapPin.id, pinId));

    return { ok: true, id: pinId, archivedAt: now.toISOString() };
  });
}

export async function restoreWorldMapPin(
  userId: string,
  campaignId: string,
  pinId: string,
): Promise<GmWorldMapPin> {
  return withWorldMapTx(async (tx) => {
    await requireGm(tx, campaignId, userId);

    const [existing] = await tx
      .select()
      .from(gmWorldMapPin)
      .where(and(eq(gmWorldMapPin.id, pinId), eq(gmWorldMapPin.campaignId, campaignId)))
      .for("update");
    if (!existing) {
      throw new GmCampaignError("Ponto do mapa não encontrado.", 404);
    }

    const now = new Date();
    await tx
      .update(gmWorldMapPin)
      .set({
        archivedAt: null,
        revision: existing.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmWorldMapPin.id, pinId));

    const [restored] = await tx.select().from(gmWorldMapPin).where(eq(gmWorldMapPin.id, pinId));
    return rowToPin(restored!);
  });
}

function findPossibleDuplicateLocation(
  candidateKey: string,
  existingLocations: ReadonlyArray<{ id: string; name: string; key: string }>,
): { status: "new" | "existing_location" | "possible_duplicate"; match: { id: string; name: string } | null } {
  const exact = existingLocations.find((loc) => loc.key === candidateKey);
  if (exact) {
    return { status: "existing_location", match: { id: exact.id, name: exact.name } };
  }
  const candTokens = new Set(candidateKey.split(" ").filter((t) => t.length >= 3));
  for (const loc of existingLocations) {
    if (
      candidateKey.length >= 5 &&
      (loc.key.includes(candidateKey) || candidateKey.includes(loc.key))
    ) {
      return { status: "possible_duplicate", match: { id: loc.id, name: loc.name } };
    }
    if (candTokens.size > 0) {
      const locTokens = loc.key.split(" ").filter((t) => t.length >= 3);
      const shared = locTokens.filter((t) => candTokens.has(t)).length;
      if (shared >= 1 && shared / Math.max(candTokens.size, locTokens.length) >= 0.6) {
        return { status: "possible_duplicate", match: { id: loc.id, name: loc.name } };
      }
    }
  }
  return { status: "new", match: null };
}

export async function previewOrCommitWorldMapLocationImport(
  userId: string,
  campaignId: string,
  input: z.infer<typeof worldMapImportRequestSchema>,
): Promise<
  | { mode: "preview"; preview: WorldMapImportPreviewResult }
  | {
      mode: "commit";
      createdLocationsCount: number;
      linkedLocationsCount: number;
      createdPinsCount: number;
      skippedCount: number;
    }
> {
  if (input.mode === "preview") {
    return withWorldMapTx(
      async (tx) => {
        await requireGm(tx, campaignId, userId);

        const [worldMap] = await tx
          .select({ id: gmWorldMap.id, archivedAt: gmWorldMap.archivedAt })
          .from(gmWorldMap)
          .where(and(eq(gmWorldMap.id, input.worldMapId), eq(gmWorldMap.campaignId, campaignId)));
        if (!worldMap || worldMap.archivedAt !== null) {
          throw new GmCampaignError("Mapa-múndi não encontrado nesta campanha.", 404);
        }

        const candidates: readonly WorldMapImportCandidate[] =
          input.items && input.items.length > 0
            ? input.items
            : input.preset === "elathar-initial-18"
              ? ELATHAR_INITIAL_LOCATIONS_TEMPLATE
              : [];

        if (candidates.length === 0) {
          throw new GmCampaignError("Informe ao menos um local ou selecione um modelo para prévia.", 400);
        }

        const existingLocRows = await tx
          .select({ id: gmLocation.id, name: gmLocation.name })
          .from(gmLocation)
          .where(and(eq(gmLocation.campaignId, campaignId), isNull(gmLocation.archivedAt)));

        const existingPinRows = await tx
          .select({ locationId: gmWorldMapPin.locationId, labelOverride: gmWorldMapPin.labelOverride })
          .from(gmWorldMapPin)
          .where(
            and(
              eq(gmWorldMapPin.campaignId, campaignId),
              eq(gmWorldMapPin.worldMapId, input.worldMapId),
              isNull(gmWorldMapPin.archivedAt),
            ),
          );

        const pinnedLocationIds = new Set(
          existingPinRows.map((p) => p.locationId).filter((id): id is string => Boolean(id)),
        );
        const pinnedLabelKeys = new Set(
          existingPinRows
            .map((p) => (p.labelOverride ? normalizeCompareKey(p.labelOverride) : ""))
            .filter(Boolean),
        );
        const indexedLocs = existingLocRows.map((l) => ({
          id: l.id,
          name: l.name,
          key: normalizeCompareKey(l.name),
        }));

        const items: WorldMapImportPreviewItem[] = candidates.map((cand) => {
          const key = normalizeCompareKey(cand.name);
          const dup = findPossibleDuplicateLocation(key, indexedLocs);
          const alreadyPinnedOnMap = Boolean(
            (dup.match && pinnedLocationIds.has(dup.match.id)) || pinnedLabelKeys.has(key),
          );
          const suggestedResolution = alreadyPinnedOnMap
            ? "skip"
            : dup.status === "existing_location"
              ? "link_existing_and_pin"
              : "create_and_pin";

          return {
            ...cand,
            matchStatus: dup.status,
            existingLocationId: dup.match?.id ?? null,
            existingLocationName: dup.match?.name ?? null,
            alreadyPinnedOnMap,
            suggestedResolution,
          };
        });

        return {
          mode: "preview" as const,
          preview: {
            worldMapId: input.worldMapId,
            items,
            summary: {
              total: items.length,
              newLocations: items.filter((i) => i.matchStatus === "new").length,
              existingMatches: items.filter((i) => i.matchStatus === "existing_location").length,
              possibleDuplicates: items.filter((i) => i.matchStatus === "possible_duplicate").length,
              alreadyPinned: items.filter((i) => i.alreadyPinnedOnMap).length,
            },
          },
        };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  }

  // mode === "commit"
  const commitItems = input.items ?? [];
  if (commitItems.length === 0) {
    throw new GmCampaignError("Nenhum item selecionado para importação.", 400);
  }

  return withWorldMapTx(async (tx) => {
    await requireGm(tx, campaignId, userId);

    const [worldMap] = await tx
      .select()
      .from(gmWorldMap)
      .where(and(eq(gmWorldMap.id, input.worldMapId), eq(gmWorldMap.campaignId, campaignId)))
      .for("update");
    if (!worldMap || worldMap.archivedAt !== null) {
      throw new GmCampaignError("Mapa-múndi não encontrado nesta campanha.", 404);
    }

    const now = new Date();
    let createdLocationsCount = 0;
    let linkedLocationsCount = 0;
    let createdPinsCount = 0;
    let skippedCount = 0;

    for (const item of commitItems) {
      if (item.resolution === "skip") {
        skippedCount += 1;
        continue;
      }

      let locationId: string | null = null;
      if (item.resolution === "link_existing_and_pin") {
        if (!item.existingLocationId) {
          throw new GmCampaignError(
            `Informe existingLocationId ao vincular "${item.name}".`,
            400,
          );
        }
        await assertCampaignLocation(tx, campaignId, item.existingLocationId);
        locationId = item.existingLocationId;
        linkedLocationsCount += 1;
      } else {
        locationId = randomUUID();
        await tx.insert(gmLocation).values({
          id: locationId,
          campaignId,
          parentLocationId: null,
          name: item.name,
          kind: item.kind,
          visibility: "gm-secret",
          publicDescription: "",
          privateNotes:
            item.notes ??
            "Importado em rascunho pelo Atlas — revisar posição e visibilidade antes de publicar.",
          tags: ["atlas-rascunho"],
          revision: 1,
          createdAt: now,
          updatedAt: now,
        });
        createdLocationsCount += 1;
      }

      await tx.insert(gmWorldMapPin).values({
        id: randomUUID(),
        campaignId,
        worldMapId: worldMap.id,
        locationId,
        linkedMapId: null,
        x: item.x,
        y: item.y,
        labelOverride: null,
        pinStyle: item.pinStyle,
        visibility: "gm-secret",
        anchorStatus: "needs-review",
        notes:
          item.notes ??
          "Âncora aproximada importada em rascunho — arraste até a posição exata na arte.",
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
      createdPinsCount += 1;
    }

    if (createdPinsCount > 0) {
      await tx
        .update(gmWorldMap)
        .set({
          needsAnchorReview: true,
          revision: worldMap.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmWorldMap.id, worldMap.id));
    }

    return {
      mode: "commit" as const,
      createdLocationsCount,
      linkedLocationsCount,
      createdPinsCount,
      skippedCount,
    };
  });
}
