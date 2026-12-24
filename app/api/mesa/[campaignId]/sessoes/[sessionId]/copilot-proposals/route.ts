import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
} from "@/lib/server/gm-campaign/api";
import { listSessionProposalsForGm } from "@/lib/server/gm-copilot/session-proposals";

export async function GET(
  request: Request,
  context: { params: Promise<{ campaignId: string; sessionId: string }> },
) {
  const { campaignId, sessionId } = await context.params;
  return gmApi(request, async (identity) => {
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    const url = new URL(request.url);
    const includeResolved = url.searchParams.get("includeResolved") === "1";
    return listSessionProposalsForGm(identity.userId, cid, sid, {
      includeResolved,
    });
  });
}
