import { z } from "zod";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import { resolveSingleProposalAsGm } from "@/lib/server/gm-copilot/session-proposals";

const resolveSingleSchema = z.object({
  action: z.enum(["approve", "reject"]),
  confirmStale: z.boolean().optional(),
});

export async function POST(
  request: Request,
  context: {
    params: Promise<{
      campaignId: string;
      sessionId: string;
      proposalId: string;
    }>;
  },
) {
  const { campaignId, sessionId, proposalId } = await context.params;
  return gmApi(request, async (identity) => {
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    const pid = assertEntityUuid(proposalId, "Proposta");
    const body = await parseGmBody(request, resolveSingleSchema);
    return resolveSingleProposalAsGm({
      userId: identity.userId,
      campaignId: cid,
      sessionId: sid,
      proposalId: pid,
      action: body.action,
      confirmStale: body.confirmStale,
      origin: request.headers.get("origin"),
    });
  });
}
