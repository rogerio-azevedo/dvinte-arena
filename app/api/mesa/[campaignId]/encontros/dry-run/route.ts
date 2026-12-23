import { encounterDraftSchema } from "@/lib/game/gm-campaign/schemas";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { buildGmEncounterDryRunFromDraft } from "@/lib/server/gm-campaign/store";

type Context = { params: Promise<{ campaignId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const draft = await parseGmBody(request, encounterDraftSchema);
    return buildGmEncounterDryRunFromDraft(
      userId,
      assertCampaignUuid(campaignId),
      draft,
    );
  });
}
