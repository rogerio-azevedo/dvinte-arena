import { z } from "zod";
import { delegationDirectiveSchema } from "@/lib/game/gm-copilot/delegation";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  createOrUpdateDelegationAsGm,
  DEFAULT_DELEGATION_TTL_MINUTES,
  getSessionDelegationForGm,
  MAX_DELEGATION_TTL_MINUTES,
} from "@/lib/server/gm-copilot/session-delegation";

const createDelegationBodySchema = z
  .object({
    allowedClientId: z.string().trim().min(2).max(300),
    delegatedCombatantIds: z.array(z.string().trim().min(1).max(80)).min(1).max(16),
    directive: delegationDirectiveSchema,
    ttlMinutes: z
      .number()
      .int()
      .min(10)
      .max(MAX_DELEGATION_TTL_MINUTES)
      .default(DEFAULT_DELEGATION_TTL_MINUTES),
  })
  .strict();

export async function GET(
  request: Request,
  context: { params: Promise<{ campaignId: string; sessionId: string }> },
) {
  const { campaignId, sessionId } = await context.params;
  return gmApi(request, async (identity) => {
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    return getSessionDelegationForGm(identity.userId, identity.email, cid, sid);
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
    const body = await parseGmBody(request, createDelegationBodySchema);
    return createOrUpdateDelegationAsGm({
      userId: identity.userId,
      email: identity.email,
      campaignId: cid,
      sessionId: sid,
      allowedClientId: body.allowedClientId,
      delegatedCombatantIds: body.delegatedCombatantIds,
      directive: body.directive,
      ttlMinutes: body.ttlMinutes,
      origin: request.headers.get("origin"),
    });
  });
}
