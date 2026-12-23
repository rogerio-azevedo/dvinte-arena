import { z } from "zod";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  archiveCampaignAsset,
  restoreCampaignAsset,
  updateCampaignAssetVisibility,
} from "@/lib/server/gm-campaign/asset-store";

type Context = { params: Promise<{ campaignId: string; assetId: string }> };

const patchAssetSchema = z.object({
  visibility: z.enum(["public", "gm-secret"]),
});

const restoreAssetSchema = z.object({
  action: z.literal("restore"),
});

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, assetId } = await ctx.params;
    const { visibility } = await parseGmBody(request, patchAssetSchema);
    return updateCampaignAssetVisibility(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(assetId, "Arquivo"),
      visibility,
    );
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, assetId } = await ctx.params;
    return archiveCampaignAsset(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(assetId, "Arquivo"),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, assetId } = await ctx.params;
    await parseGmBody(request, restoreAssetSchema);
    return restoreCampaignAsset(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(assetId, "Arquivo"),
    );
  });
}
