import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { gmAsset, gmCampaignEntry, gmMap, gmMember, gmNpc } from "@/lib/db/schema";
import type { GmContentVisibility } from "@/lib/game/gm-campaign/organizer";
import { isR2Configured, r2DeleteObject, r2GetObject, r2PutObject } from "@/lib/server/storage/r2";
import {
  readImageDimensions,
  validateAssetBinary,
  type GmAssetKind,
} from "./asset-validation";
import { GmCampaignError } from "./errors";

export const PILOT_ELATHAR_STORAGE_KEY = "elathar-atlas-4k.webp";

function getPilotElatharAbsolutePath(): string {
  return path.resolve(process.cwd(), "assets", "world", "elathar", PILOT_ELATHAR_STORAGE_KEY);
}

function getLocalDevAssetRoot(): string | null {
  if (process.env.NODE_ENV === "production") return null;
  const dir = process.env.GM_LOCAL_ASSET_STORAGE_DIR?.trim();
  if (!dir) return null;
  return path.resolve(dir);
}

function resolveSafeLocalDevPath(rootDir: string, storageKey: string): string {
  const normalized = storageKey.replace(/^\/+/, "");
  const resolved = path.resolve(rootDir, normalized);
  if (!resolved.startsWith(rootDir + path.sep)) {
    throw new GmCampaignError("Chave de armazenamento local inválida.", 400);
  }
  return resolved;
}

export function isAssetStorageConfigured(): boolean {
  return isR2Configured() || getLocalDevAssetRoot() !== null;
}

export async function getLocalPilotElatharMeta(): Promise<{
  available: boolean;
  width: number;
  height: number;
  filename: string;
} | null> {
  const absPath = getPilotElatharAbsolutePath();
  if (!existsSync(absPath)) return null;
  try {
    const buf = new Uint8Array(await readFile(/*turbopackIgnore: true*/ absPath));
    const dims = readImageDimensions(buf);
    if (!dims) return null;
    return {
      available: true,
      width: dims.width,
      height: dims.height,
      filename: PILOT_ELATHAR_STORAGE_KEY,
    };
  } catch {
    return null;
  }
}

export async function readLocalPilotElatharBinary(): Promise<{
  bytes: Uint8Array;
  sha256: string;
  mimeType: string;
  width: number;
  height: number;
  filename: string;
}> {
  const absPath = getPilotElatharAbsolutePath();
  if (!existsSync(absPath)) {
    throw new GmCampaignError(
      "Arte piloto local de Elathar não encontrada neste ambiente.",
      404,
    );
  }
  const bytes = new Uint8Array(await readFile(/*turbopackIgnore: true*/ absPath));
  const validated = validateAssetBinary({
    kind: "world-map",
    filename: PILOT_ELATHAR_STORAGE_KEY,
    bytes,
  });
  if (!validated.dimensions) {
    throw new GmCampaignError("Não foi possível ler as dimensões da arte piloto.", 400);
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return {
    bytes,
    sha256,
    mimeType: validated.mimeType,
    width: validated.dimensions.width,
    height: validated.dimensions.height,
    filename: validated.sanitizedFilename,
  };
}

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
  detectedDimensions?: { width: number; height: number } | null;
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
        r2Configured: isAssetStorageConfigured(),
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
  const localDevRoot = getLocalDevAssetRoot();
  if (!isR2Configured() && !localDevRoot) {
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
  const storageProvider = isR2Configured() ? "r2" : "local-dev";
  let sha256: string;
  if (storageProvider === "r2") {
    try {
      const uploaded = await r2PutObject(storageKey, input.bytes, validated.mimeType);
      sha256 = uploaded.sha256;
    } catch (err) {
      throw new GmCampaignError(
        err instanceof Error ? err.message : "Erro ao armazenar arquivo no Cloudflare R2.",
        502,
      );
    }
  } else {
    const absPath = resolveSafeLocalDevPath(localDevRoot!, storageKey);
    await mkdir(path.dirname(absPath), { recursive: true });
    await writeFile(absPath, input.bytes);
    sha256 = createHash("sha256").update(input.bytes).digest("hex");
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
        storageProvider,
        storageKey,
        extractedText: validated.extractedText,
        linkedMapId: input.linkedMapId ?? null,
        linkedEntryId: input.linkedEntryId ?? null,
        createdAt: now,
        updatedAt: now,
      });
      const [created] = await tx.select().from(gmAsset).where(eq(gmAsset.id, id));
      return {
        ...rowToView(created!),
        detectedDimensions: validated.dimensions,
      };
    });
  } catch (err) {
    // Rollback do objeto no storage caso a gravação no banco falhe
    if (storageProvider === "r2") {
      await r2DeleteObject(storageKey);
    } else if (localDevRoot) {
      await unlink(resolveSafeLocalDevPath(localDevRoot, storageKey)).catch(() => undefined);
    }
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
      if (!isGm && found.kind === "npc-portrait") {
        const [publicOwner] = await tx
          .select({ id: gmNpc.id })
          .from(gmNpc)
          .where(
            and(
              eq(gmNpc.campaignId, campaignId),
              eq(gmNpc.portraitAssetId, found.id),
              eq(gmNpc.visibility, "public"),
              isNull(gmNpc.archivedAt),
            ),
          )
          .limit(1);
        if (!publicOwner) {
          throw new GmCampaignError("Arquivo indisponível.", 404);
        }
      }
      return found;
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  const bytes = await readStoredAssetBytes(row.storageProvider, row.storageKey);

  const inline =
    row.mimeType.startsWith("image/") ||
    row.mimeType === "application/pdf" ||
    row.mimeType.startsWith("text/");

  return {
    bytes,
    mimeType: row.mimeType,
    filename: row.filename,
    inline,
  };
}

export async function readStoredAssetBytes(
  storageProvider: string,
  storageKey: string,
): Promise<Uint8Array> {
  if (storageProvider === "local-pilot") {
    if (storageKey !== PILOT_ELATHAR_STORAGE_KEY) {
      throw new GmCampaignError("Arquivo piloto indisponível.", 404);
    }
    const pilot = await readLocalPilotElatharBinary();
    return pilot.bytes;
  }

  if (storageProvider === "local-dev") {
    const root = getLocalDevAssetRoot();
    if (!root) {
      throw new GmCampaignError("Storage local de desenvolvimento indisponível.", 503);
    }
    const absPath = resolveSafeLocalDevPath(root, storageKey);
    try {
      return new Uint8Array(await readFile(/*turbopackIgnore: true*/ absPath));
    } catch {
      throw new GmCampaignError("Arquivo indisponível no storage local.", 404);
    }
  }

  try {
    const fetched = await r2GetObject(storageKey);
    return fetched.body;
  } catch (err) {
    throw new GmCampaignError(
      err instanceof Error ? err.message : "Falha ao recuperar arquivo do storage.",
      502,
    );
  }
}
