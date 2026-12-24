import { z } from "zod";
import { delegationDirectiveSchema } from "@/lib/game/gm-copilot/delegation";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import { controlDelegationAsGm } from "@/lib/server/gm-copilot/session-delegation";

const controlDelegationBodySchema = z
  .object({
    action: z.enum([
      "pause",
      "resume",
      "revoke",
      "remove_combatant",
      "update_directive",
      "fallback_local_turn",
    ]),
    combatantId: z.string().trim().min(1).max(80).optional(),
    delegatedCombatantIds: z
      .array(z.string().trim().min(1).max(80))
      .min(1)
      .max(16)
      .optional(),
    directive: delegationDirectiveSchema.optional(),
    reason: z.string().trim().max(240).optional(),
  })
  .strict();

export async function POST(
  request: Request,
  context: {
    params: Promise<{
      campaignId: string;
      sessionId: string;
      delegationId: string;
    }>;
  },
) {
  const { campaignId, sessionId, delegationId } = await context.params;
  return gmApi(request, async (identity) => {
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    const did = assertEntityUuid(delegationId, "Delegação");
    const body = await parseGmBody(request, controlDelegationBodySchema);
    return controlDelegationAsGm({
      userId: identity.userId,
      email: identity.email,
      campaignId: cid,
      sessionId: sid,
      delegationId: did,
      action: body.action,
      combatantId: body.combatantId,
      delegatedCombatantIds: body.delegatedCombatantIds,
      directive: body.directive,
      reason: body.reason,
      origin: request.headers.get("origin"),
    });
  });
}
