import { gmHeroBindingActionSchema } from "@/lib/game/gm-campaign/hero-binding";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  bindRosterHeroToMemberAsGm,
  listHeroBindingState,
  previewHeroRosterBinding,
  requireHeroBindingEnabled,
  unlinkCampaignHeroFromMember,
} from "@/lib/server/gm-campaign/hero-binding-store";
import { repairOrphanedEncounterRunsForCampaign } from "@/lib/server/gm-campaign/store";

type Context = { params: Promise<{ campaignId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const cid = assertCampaignUuid(campaignId);
    requireHeroBindingEnabled(cid);
    return listHeroBindingState(userId, cid);
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const cid = assertCampaignUuid(campaignId);
    requireHeroBindingEnabled(cid);
    const input = await parseGmBody(request, gmHeroBindingActionSchema);

    if (input.action === "preview") {
      return previewHeroRosterBinding(userId, cid, {
        targetUserId: input.targetUserId,
        rosterId: input.rosterId,
      });
    }

    if (input.action === "bind") {
      return bindRosterHeroToMemberAsGm(userId, cid, {
        targetUserId: input.targetUserId,
        rosterId: input.rosterId,
        expectedRosterRevision: input.expectedRosterRevision,
        expectedActiveHeroId: input.expectedActiveHeroId,
        expectedActiveHeroRevision: input.expectedActiveHeroRevision,
        preservePreviousHeroAsRoster: input.preservePreviousHeroAsRoster,
        previousHeroArtifactsPolicy: input.previousHeroArtifactsPolicy,
        reason: input.reason,
        idempotencyKey: input.idempotencyKey,
      });
    }

    if (input.action === "repair_orphaned_runs") {
      return repairOrphanedEncounterRunsForCampaign(userId, cid, {
        idempotencyKey: input.idempotencyKey,
        reason: input.reason,
      });
    }

    return unlinkCampaignHeroFromMember(userId, cid, {
      targetUserId: input.targetUserId,
      expectedActiveHeroId: input.expectedActiveHeroId,
      expectedActiveHeroRevision: input.expectedActiveHeroRevision,
      preserveAsRoster: input.preserveAsRoster,
      previousHeroArtifactsPolicy: input.previousHeroArtifactsPolicy,
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
    });
  });
}
