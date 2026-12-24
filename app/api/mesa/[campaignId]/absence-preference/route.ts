import { updateMemberAbsencePreferenceSchema } from "@/lib/game/gm-campaign/pc-control";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { updateMyCampaignAbsencePreference } from "@/lib/server/gm-campaign/pc-control-store";

type Context = { params: Promise<{ campaignId: string }> };

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, updateMemberAbsencePreferenceSchema, {
      maxBytes: 4096,
    });
    return updateMyCampaignAbsencePreference(userId, assertCampaignUuid(campaignId), input);
  });
}
