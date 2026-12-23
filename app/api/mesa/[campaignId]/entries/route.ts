import { entryCreateSchema } from "@/lib/game/gm-campaign/organizer";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  createCampaignEntry,
  listCampaignEntries,
} from "@/lib/server/gm-campaign/organizer-store";

type Context = { params: Promise<{ campaignId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("includeArchived") === "true";
    return listCampaignEntries(userId, assertCampaignUuid(campaignId), { includeArchived });
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, entryCreateSchema, { maxBytes: 262_144 });
    return createCampaignEntry(userId, assertCampaignUuid(campaignId), input);
  });
}
