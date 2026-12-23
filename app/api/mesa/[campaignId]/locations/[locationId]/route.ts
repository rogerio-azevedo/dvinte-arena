import {
  locationPatchSchema,
  organizerEntityActionSchema,
} from "@/lib/game/gm-campaign/organizer";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  archiveCampaignLocation,
  restoreCampaignLocation,
  updateCampaignLocation,
} from "@/lib/server/gm-campaign/organizer-store";

type Context = { params: Promise<{ campaignId: string; locationId: string }> };

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, locationId } = await ctx.params;
    const input = await parseGmBody(request, locationPatchSchema);
    return updateCampaignLocation(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(locationId, "Local"),
      input,
    );
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, locationId } = await ctx.params;
    return archiveCampaignLocation(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(locationId, "Local"),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, locationId } = await ctx.params;
    await parseGmBody(request, organizerEntityActionSchema);
    return restoreCampaignLocation(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(locationId, "Local"),
    );
  });
}
