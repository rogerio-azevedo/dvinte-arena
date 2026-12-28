import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  readGmJsonBody,
} from "@/lib/server/gm-campaign/api";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import {
  createDrizzlePeerDelegationService,
  createPeerDelegationOfferChecked,
} from "@/lib/server/gm-campaign/peer-delegation-store";
import type { CombatAction } from "@/lib/rules/types";

type Context = { params: Promise<{ campaignId: string; sessionId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId } = await ctx.params;
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    const url = new URL(request.url);
    const preferredSelectedActorId =
      url.searchParams.get("selectedActorId") ??
      url.searchParams.get("selectedCombatantId") ??
      undefined;
    const service = createDrizzlePeerDelegationService();
    return service.getPlayerSessionView({
      viewerUserId: userId,
      campaignId: cid,
      sessionId: sid,
      preferredSelectedActorId,
    });
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId } = await ctx.params;
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    const raw = await readGmJsonBody(request, 32_768);
    if (!raw || typeof raw !== "object") {
      throw new GmCampaignError("Payload inválido.", 400);
    }
    const body = raw as Record<string, unknown>;
    const service = createDrizzlePeerDelegationService();

    if (body.op === "combat_action") {
      return service.submitCombatAction({
        requesterUserId: userId,
        campaignId: cid,
        sessionId: sid,
        actingAsCombatantId: String(body.actingAsCombatantId ?? ""),
        expectedRevision: Number(body.expectedRevision),
        idempotencyKey: String(body.idempotencyKey ?? ""),
        action: body.action as CombatAction,
      });
    }

    if (body.op === "resolve_roll") {
      return service.resolvePendingRoll({
        requesterUserId: userId,
        campaignId: cid,
        sessionId: sid,
        rollRequestId: String(body.rollRequestId ?? ""),
        expectedRevision: Number(body.expectedRevision),
        ...(body.expectedRollVersion !== undefined
          ? { expectedRollVersion: Number(body.expectedRollVersion) }
          : {}),
        idempotencyKey: String(body.idempotencyKey ?? ""),
      });
    }

    const offerPayload = { ...body };
    delete offerPayload.op;
    return createPeerDelegationOfferChecked({
      requesterUserId: userId,
      campaignId: cid,
      sessionId: sid,
      rawInput: offerPayload,
    });
  });
}
