import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
} from "@/lib/server/gm-campaign/api";
import { getCampaignMapRevision } from "@/lib/server/gm-campaign/map-store";

type Context = {
  params: Promise<{ campaignId: string; mapId: string; revisionId: string }>;
};

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, mapId, revisionId } = await ctx.params;
    return getCampaignMapRevision(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(mapId, "Mapa"),
      assertEntityUuid(revisionId, "Revisão"),
    );
  });
}
