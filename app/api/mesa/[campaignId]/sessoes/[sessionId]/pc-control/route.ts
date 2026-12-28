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
import {
  createAbsentPcCopilotLeaseAsGm,
  isMcpAbsentPlayerCopilotAllowedForUser,
  listAuthorizedAbsentPcCopilotClientsForCampaign,
} from "@/lib/server/gm-copilot/absent-player-delegation";

type Context = { params: Promise<{ campaignId: string; sessionId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId, email }) => {
    const { campaignId, sessionId } = await ctx.params;
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    const base = await listSessionPcControlLeases(userId, cid, sid);
    const absentPcCopilotEnabled = isMcpAbsentPlayerCopilotAllowedForUser(userId, email);
    const authorizedAbsentPcClients = absentPcCopilotEnabled
      ? await listAuthorizedAbsentPcCopilotClientsForCampaign(userId, cid)
      : [];
    return {
      ...base,
      absentPcCopilotEnabled,
      authorizedAbsentPcClients,
    };
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId, email }) => {
    const { campaignId, sessionId } = await ctx.params;
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    const rawInput = await readGmJsonBody(request, 8192);
    if (
      rawInput &&
      typeof rawInput === "object" &&
      (rawInput as { controller?: unknown }).controller === "copilot"
    ) {
      const copilotPayload = { ...(rawInput as Record<string, unknown>) };
      delete copilotPayload.controller;
      return createAbsentPcCopilotLeaseAsGm({
        gmUserId: userId,
        gmEmail: email,
        campaignId: cid,
        sessionId: sid,
        rawInput: copilotPayload,
      });
    }
    return createPcControlLeaseAsGm({
      gmUserId: userId,
      campaignId: cid,
      sessionId: sid,
      rawInput,
    });
  });
}
