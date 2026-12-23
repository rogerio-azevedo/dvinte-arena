import {
  encounterActionSchema,
  encounterDraftSchema,
} from "@/lib/game/gm-campaign/schemas";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  buildGmEncounterDryRun,
  publishGmEncounter,
  saveGmEncounterDraft,
} from "@/lib/server/gm-campaign/store";

type Context = { params: Promise<{ campaignId: string; encounterId: string }> };

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, encounterId } = await ctx.params;
    const draft = await parseGmBody(request, encounterDraftSchema);
    return saveGmEncounterDraft(
      userId,
      assertCampaignUuid(campaignId),
      draft,
      assertEntityUuid(encounterId, "Encontro"),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, encounterId } = await ctx.params;
    const { action, draft } = await parseGmBody(request, encounterActionSchema);
    const cid = assertCampaignUuid(campaignId);
    const eid = assertEntityUuid(encounterId, "Encontro");
    if (action === "publish") {
      return publishGmEncounter(userId, cid, eid, draft);
    }
    return buildGmEncounterDryRun(userId, cid, eid, draft);
  });
}
