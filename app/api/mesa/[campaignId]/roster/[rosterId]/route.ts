import {
  organizerEntityActionSchema,
  rosterHeroPatchSchema,
} from "@/lib/game/gm-campaign/organizer";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  archiveRosterHero,
  restoreRosterHero,
  updateRosterHero,
} from "@/lib/server/gm-campaign/organizer-store";

type Context = { params: Promise<{ campaignId: string; rosterId: string }> };

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, rosterId } = await ctx.params;
    const input = await parseGmBody(request, rosterHeroPatchSchema);
    return updateRosterHero(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(rosterId, "Personagem"),
      input,
    );
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, rosterId } = await ctx.params;
    return archiveRosterHero(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(rosterId, "Personagem"),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, rosterId } = await ctx.params;
    await parseGmBody(request, organizerEntityActionSchema);
    return restoreRosterHero(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(rosterId, "Personagem"),
    );
  });
}
