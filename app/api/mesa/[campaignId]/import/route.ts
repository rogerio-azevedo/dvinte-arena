import { manualImportRequestSchema } from "@/lib/game/gm-campaign/import";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  commitManualImport,
  exportCampaignOrganizerBundle,
  previewManualImport,
} from "@/lib/server/gm-campaign/organizer-store";

type Context = { params: Promise<{ campaignId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    return exportCampaignOrganizerBundle(userId, assertCampaignUuid(campaignId));
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, manualImportRequestSchema, {
      maxBytes: 524_288,
    });
    const cid = assertCampaignUuid(campaignId);
    if (input.mode === "preview") {
      return previewManualImport(userId, cid, input);
    }
    return commitManualImport(userId, cid, input);
  });
}
