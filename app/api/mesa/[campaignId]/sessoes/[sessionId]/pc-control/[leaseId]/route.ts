import { controlPcLeaseActionSchema } from "@/lib/game/gm-campaign/pc-control";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import { revokeOrReclaimPcControlLease } from "@/lib/server/gm-campaign/pc-control-store";

type Context = {
  params: Promise<{ campaignId: string; sessionId: string; leaseId: string }>;
};

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId, leaseId } = await ctx.params;
    const input = await parseGmBody(request, controlPcLeaseActionSchema, {
      maxBytes: 4096,
    });
    return revokeOrReclaimPcControlLease({
      userId,
      campaignId: assertCampaignUuid(campaignId),
      sessionId: assertEntityUuid(sessionId, "Sessão"),
      leaseId: assertEntityUuid(leaseId, "Concessão"),
      action: input.action,
      reason: input.reason,
    });
  });
}
