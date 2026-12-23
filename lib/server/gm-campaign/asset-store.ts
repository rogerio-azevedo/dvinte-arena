import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { gmAsset, gmCampaignEntry, gmMap, gmMember } from "@/lib/db/schema";
import type { GmContentVisibility } from "@/lib/game/gm-campaign/organizer";
import { isR2Configured, r2DeleteObject, r2GetObject, r2PutObject } from "@/lib/server/storage/r2";
import {
  validateAssetBinary,
  type GmAssetKind,
} from "./asset-validation";
import { GmCampaignError } from "./errors";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface GmAssetView {
  id: string;
  campaignId: string;
  kind: GmAssetKind;
  visibility: GmContentVisibility;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  extractedText: string | null;
  linkedMapId: string | null;
  linkedEntryId: string | null;
  archivedAt: string | null;
  createdAt: string;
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
    throw new GmCampaignError("Apenas o mestre pode gerenciar arquivos desta campanha.", 403);
  }
  return member;
}

function rowToView(row: typeof gmAsset.$inferSelect): GmAssetView {
  return {
    id: row.id,
    campaignId: row.campaignId,
    kind: row.kind,
    visibility: row.visibility,
    filename: row.filename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    url: `/api/mesa/${row.campaignId}/assets/${row.id}/file`,
    extractedText: row.extractedText,
    linkedMapId: row.linkedMapId,
    linkedEntryId: row.linkedEntryId,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listCampaignAssets(
  userId: string,
  campaignId: string,
  options?: { kind?: GmAssetKind; includeArchived?: boolean },
): Promise<{ r2Configured: boolean; items: GmAssetView[] }> {
  return db.transaction(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const isGm = member.role === "gm";
      const conditions = [eq(gmAsset.campaignId, campaignId)];
      if (options?.kind) conditions.push(eq(gmAsset.kind, options.kind));
      if (!isGm || !options?.includeArchived) {
        conditions.push(isNull(gmAsset.archivedAt));
      }
      if (!isGm) {
        conditions.push(eq(gmAsset.visibility, "public"));
      }

      const rows = await tx
        .select()
        .from(gmAsset)
        .where(and(...conditions))
        .orderBy(desc(gmAsset.createdAt))
        .limit(100);

      return {
        r2Configured: isR2Configured(),
        items: rows.map(rowToView),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function uploadCampaignAsset(
  userId: string,
  campaignId: string,
  input: {
    kind: GmAssetKind;
    visibility: GmContentVisibility;
    filename: string;
    bytes: Uint8Array;
    linkedMapId?: string | null;
    linkedEntryId?: string | null;
  },
): Promise<GmAssetView> {
  if (!isR2Configured()) {
    throw new GmCampaignError(
      "Storage Cloudflare R2 não configurado no servidor. Defina R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_ACCESS_SECRET_KEY e R2_BUCKET_NAME.",
      503,
    );
  }

  let validated;
  try {
    validated = validateAssetBinary({
      kind: input.kind,
      filename: input.filename,
      bytes: input.bytes,
    });
  } catch (err) {
    throw new GmCampaignError(
      err instanceof Error ? err.message : "Arquivo inválido.",
      400,
    );
  }

  // Valida permissões e FKs cross-tenant ANTES de subir ao R2
  await db.transaction(
    async (tx) => {
      await requireGm(tx, campaignId, userId);
      if (input.linkedMapId) {
        const [m] = await tx
          .select({ id: gmMap.id })
          .from(gmMap)
          .where(and(eq(gmMap.id, input.linkedMapId), eq(gmMap.campaignId, campaignId)));
        if (!m) throw new GmCampaignError("Mapa vinculado não encontrado nesta campanha.", 404);
      }
      if (input.linkedEntryId) {
        const [e] = await tx
          .select({ id: gmCampaignEntry.id })
          .from(gmCampaignEntry)
          .where(
            and(
              eq(gmCampaignEntry.id, input.linkedEntryId),
              eq(gmCampaignEntry.campaignId, campaignId),
            ),
          );
        if (!e) throw new GmCampaignError("Registro de diário não encontrado nesta campanha.", 404);
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  const id = randomUUID();
  const storageKey = `gm-campaigns/${campaignId}/${input.kind}/${id}.${validated.extension}`;
  let sha256: string;
  try {
    const uploaded = await r2PutObject(storageKey, input.bytes, validated.mimeType);
    sha256 = uploaded.sha256;
  } catch (err) {
    throw new GmCampaignError(
      err instanceof Error ? err.message : "Erro ao armazenar arquivo no Cloudflare R2.",
      502,
    );
  }

  try {
    return await db.transaction(async (tx) => {
      await requireGm(tx, campaignId, userId);
      const now = new Date();
      await tx.insert(gmAsset).values({
        id,
        campaignId,
        uploadedBy: userId,
        kind: input.kind,
        visibility: input.visibility,
        filename: validated.sanitizedFilename,
        mimeType: validated.mimeType,
        sizeBytes: input.bytes.length,
        sha256,
        storageProvider: "r2",
        storageKey,
        extractedText: validated.extractedText,
        linkedMapId: input.linkedMapId ?? null,
        linkedEntryId: input.linkedEntryId ?? null,
        createdAt: now,
        updatedAt: now,
      });
      const [created] = await tx.select().from(gmAsset).where(eq(gmAsset.id, id));
      return rowToView(created!);
    });
  } catch (err) {
    // Rollback do objeto no R2 caso a gravação no banco falhe
    await r2DeleteObject(storageKey);
    throw err;
  }
}

export async function updateCampaignAssetVisibility(
  userId: string,
  campaignId: string,
  assetId: string,
  visibility: GmContentVisibility,
): Promise<GmAssetView> {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmAsset)
      .where(and(eq(gmAsset.id, assetId), eq(gmAsset.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Arquivo não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmAsset)
      .set({ visibility, updatedAt: now })
      .where(eq(gmAsset.id, assetId));
    const [updated] = await tx.select().from(gmAsset).where(eq(gmAsset.id, assetId));
    return rowToView(updated!);
  });
}

export async function archiveCampaignAsset(
  userId: string,
  campaignId: string,
  assetId: string,
) {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmAsset)
      .where(and(eq(gmAsset.id, assetId), eq(gmAsset.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Arquivo não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmAsset)
      .set({ archivedAt: now, updatedAt: now })
      .where(eq(gmAsset.id, assetId));
    return { ok: true, id: assetId, archivedAt: now.toISOString() };
  });
}

export async function restoreCampaignAsset(
  userId: string,
  campaignId: string,
  assetId: string,
): Promise<GmAssetView> {
  return db.transaction(async (tx) => {
    await requireGm(tx, campaignId, userId);
    const [existing] = await tx
      .select()
      .from(gmAsset)
      .where(and(eq(gmAsset.id, assetId), eq(gmAsset.campaignId, campaignId)))
      .for("update");
    if (!existing) throw new GmCampaignError("Arquivo não encontrado.", 404);
    const now = new Date();
    await tx
      .update(gmAsset)
      .set({ archivedAt: null, updatedAt: now })
      .where(eq(gmAsset.id, assetId));
    const [restored] = await tx.select().from(gmAsset).where(eq(gmAsset.id, assetId));
    return rowToView(restored!);
  });
}

export async function readCampaignAssetBinary(
  userId: string,
  campaignId: string,
  assetId: string,
): Promise<{
  bytes: Uint8Array;
  mimeType: string;
  filename: string;
  inline: boolean;
}> {
  const row = await db.transaction(
    async (tx) => {
      const member = await requireActiveMember(tx, campaignId, userId);
      const isGm = member.role === "gm";
      const [found] = await tx
        .select()
        .from(gmAsset)
        .where(and(eq(gmAsset.id, assetId), eq(gmAsset.campaignId, campaignId)));
      if (!found) throw new GmCampaignError("Arquivo indisponível.", 404);
      if (!isGm && (found.archivedAt !== null || found.visibility === "gm-secret")) {
        throw new GmCampaignError("Arquivo indisponível.", 404);
      }
      return found;
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  let fetched;
  try {
    fetched = await r2GetObject(row.storageKey);
  } catch (err) {
    throw new GmCampaignError(
      err instanceof Error ? err.message : "Falha ao recuperar arquivo do storage.",
      502,
    );
  }

  const inline =
    row.mimeType.startsWith("image/") ||
    row.mimeType === "application/pdf" ||
    row.mimeType.startsWith("text/");

  return {
    bytes: fetched.body,
    mimeType: row.mimeType,
    filename: row.filename,
    inline,
  };
}
