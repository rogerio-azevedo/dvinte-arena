import { z } from "zod";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  listSessionRecapDraftsForGm,
  updateSessionRecapDraftStatusAsGm,
} from "@/lib/server/gm-copilot/session-proposals";

const updateRecapDraftSchema = z.object({
  draftId: z.uuid("draftId deve ser um UUID válido."),
  action: z.enum(["mark_loaded", "dismiss"]),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ campaignId: string; sessionId: string }> },
) {
  const { campaignId, sessionId } = await context.params;
  return gmApi(request, async (identity) => {
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    const drafts = await listSessionRecapDraftsForGm(identity.userId, cid, sid);
    return { drafts };
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ campaignId: string; sessionId: string }> },
) {
  const { campaignId, sessionId } = await context.params;
  return gmApi(request, async (identity) => {
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    const body = await parseGmBody(request, updateRecapDraftSchema);
    return updateSessionRecapDraftStatusAsGm({
      userId: identity.userId,
      campaignId: cid,
      sessionId: sid,
      draftId: body.draftId,
      action: body.action,
    });
  });
}
