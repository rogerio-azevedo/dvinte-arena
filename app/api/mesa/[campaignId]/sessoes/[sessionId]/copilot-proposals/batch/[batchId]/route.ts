import { z } from "zod";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import { resolveBatchProposalsAsGm } from "@/lib/server/gm-copilot/session-proposals";

const resolveBatchSchema = z.object({
  action: z.enum(["approve", "reject"]),
  excludeProposalIds: z.array(z.uuid()).max(10).optional(),
  confirmStale: z.boolean().optional(),
});

export async function POST(
  request: Request,
  context: {
    params: Promise<{
      campaignId: string;
      sessionId: string;
      batchId: string;
    }>;
  },
) {
  const { campaignId, sessionId, batchId } = await context.params;
  return gmApi(request, async (identity) => {
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    const bid = assertEntityUuid(batchId, "Pacote");
    const body = await parseGmBody(request, resolveBatchSchema);
    return resolveBatchProposalsAsGm({
      userId: identity.userId,
      campaignId: cid,
      sessionId: sid,
      batchId: bid,
      action: body.action,
      excludeProposalIds: body.excludeProposalIds,
      confirmStale: body.confirmStale,
      origin: request.headers.get("origin"),
    });
  });
}
