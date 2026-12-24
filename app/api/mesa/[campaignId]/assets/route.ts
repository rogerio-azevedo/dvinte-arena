import { z } from "zod";
import { assertCampaignUuid, gmApi } from "@/lib/server/gm-campaign/api";
import {
  listCampaignAssets,
  uploadCampaignAsset,
} from "@/lib/server/gm-campaign/asset-store";
import type { GmAssetKind } from "@/lib/server/gm-campaign/asset-validation";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";

type Context = { params: Promise<{ campaignId: string }> };

const kindSchema = z.enum([
  "map-background",
  "world-map",
  "document",
  "handout-image",
  "npc-portrait",
]);
const visibilitySchema = z.enum(["public", "gm-secret"]);

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const url = new URL(request.url);
    const kindRaw = url.searchParams.get("kind");
    const kindParsed = kindRaw ? kindSchema.safeParse(kindRaw) : null;
    if (kindRaw && !kindParsed?.success) {
      throw new GmCampaignError("Filtro de tipo de arquivo inválido.", 400);
    }
    const includeArchived = url.searchParams.get("includeArchived") === "true";
    return listCampaignAssets(userId, assertCampaignUuid(campaignId), {
      ...(kindParsed?.success ? { kind: kindParsed.data } : {}),
      includeArchived,
    });
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const cid = assertCampaignUuid(campaignId);

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new GmCampaignError("Envie o arquivo usando multipart/form-data.", 400);
    }

    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new GmCampaignError("Campo 'file' obrigatório.", 400);
    }
    const kindRaw = String(form.get("kind") ?? "document");
    const kindRes = kindSchema.safeParse(kindRaw);
    if (!kindRes.success) {
      throw new GmCampaignError("Tipo de asset inválido.", 400);
    }
    const visRaw = String(
      form.get("visibility") ??
        (kindRes.data === "map-background" ? "public" : "gm-secret"),
    );
    const visRes = visibilitySchema.safeParse(visRaw);
    if (!visRes.success) {
      throw new GmCampaignError("Visibilidade inválida.", 400);
    }

    const linkedMapRaw = form.get("linkedMapId");
    const linkedMapId =
      typeof linkedMapRaw === "string" && linkedMapRaw.trim()
        ? z.uuid().parse(linkedMapRaw.trim())
        : null;
    const linkedEntryRaw = form.get("linkedEntryId");
    const linkedEntryId =
      typeof linkedEntryRaw === "string" && linkedEntryRaw.trim()
        ? z.uuid().parse(linkedEntryRaw.trim())
        : null;

    const bytes = new Uint8Array(await file.arrayBuffer());
    return uploadCampaignAsset(userId, cid, {
      kind: kindRes.data as GmAssetKind,
      visibility: visRes.data,
      filename: file.name || "arquivo",
      bytes,
      linkedMapId,
      linkedEntryId,
    });
  });
}
