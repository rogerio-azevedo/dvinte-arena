import {
  entryPatchSchema,
  organizerEntityActionSchema,
} from "@/lib/game/gm-campaign/organizer";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  archiveCampaignEntry,
  restoreCampaignEntry,
  updateCampaignEntry,
} from "@/lib/server/gm-campaign/organizer-store";

type Context = { params: Promise<{ campaignId: string; entryId: string }> };

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, entryId } = await ctx.params;
    const input = await parseGmBody(request, entryPatchSchema, { maxBytes: 262_144 });
    return updateCampaignEntry(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(entryId, "Registro"),
      input,
    );
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, entryId } = await ctx.params;
    return archiveCampaignEntry(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(entryId, "Registro"),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, entryId } = await ctx.params;
    await parseGmBody(request, organizerEntityActionSchema);
    return restoreCampaignEntry(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(entryId, "Registro"),
    );
  });
}
