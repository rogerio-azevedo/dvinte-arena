import {
  npcPatchSchema,
  organizerEntityActionSchema,
} from "@/lib/game/gm-campaign/organizer";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  archiveCampaignNpc,
  getCampaignNpc,
  restoreCampaignNpc,
  updateCampaignNpc,
} from "@/lib/server/gm-campaign/organizer-store";

type Context = { params: Promise<{ campaignId: string; npcId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, npcId } = await ctx.params;
    return getCampaignNpc(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(npcId, "NPC"),
    );
  });
}

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, npcId } = await ctx.params;
    const input = await parseGmBody(request, npcPatchSchema);
    return updateCampaignNpc(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(npcId, "NPC"),
      input,
    );
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, npcId } = await ctx.params;
    return archiveCampaignNpc(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(npcId, "NPC"),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, npcId } = await ctx.params;
    await parseGmBody(request, organizerEntityActionSchema);
    return restoreCampaignNpc(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(npcId, "NPC"),
    );
  });
}
