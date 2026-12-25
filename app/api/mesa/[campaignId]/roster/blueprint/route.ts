import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  commitGmRosterBlueprint,
  previewGmRosterBlueprint,
  rosterBlueprintImportRequestSchema,
} from "@/lib/server/gm-campaign/roster-blueprint-import";

type Context = { params: Promise<{ campaignId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const cid = assertCampaignUuid(campaignId);
    const input = await parseGmBody(request, rosterBlueprintImportRequestSchema, {
      maxBytes: 262_144,
    });

    if (input.mode === "preview") {
      return previewGmRosterBlueprint(userId, cid, input);
    }
    return commitGmRosterBlueprint(userId, cid, input);
  });
}
