import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  readGmJsonBody,
} from "@/lib/server/gm-campaign/api";
import {
  getSessionParticipationDetails,
  mutateSessionParticipationAsGm,
} from "@/lib/server/gm-campaign/participation-store";

type Context = { params: Promise<{ campaignId: string; sessionId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId } = await ctx.params;
    return getSessionParticipationDetails(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(sessionId, "Sessão"),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId } = await ctx.params;
    const rawInput = await readGmJsonBody(request, 8192);
    return mutateSessionParticipationAsGm({
      gmUserId: userId,
      campaignId: assertCampaignUuid(campaignId),
      sessionId: assertEntityUuid(sessionId, "Sessão"),
      rawInput,
    });
  });
}
