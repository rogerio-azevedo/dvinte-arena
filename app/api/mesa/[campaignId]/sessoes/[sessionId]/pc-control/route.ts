import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  readGmJsonBody,
} from "@/lib/server/gm-campaign/api";
import {
  createPcControlLeaseAsGm,
  listSessionPcControlLeases,
} from "@/lib/server/gm-campaign/pc-control-store";

type Context = { params: Promise<{ campaignId: string; sessionId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId } = await ctx.params;
    return listSessionPcControlLeases(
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
    return createPcControlLeaseAsGm({
      gmUserId: userId,
      campaignId: assertCampaignUuid(campaignId),
      sessionId: assertEntityUuid(sessionId, "Sessão"),
      rawInput,
    });
  });
}
