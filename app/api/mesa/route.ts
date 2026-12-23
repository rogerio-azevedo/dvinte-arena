import { createCampaignInputSchema } from "@/lib/game/gm-campaign/schemas";
import { gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { createGmCampaign, listMyGmCampaigns } from "@/lib/server/gm-campaign/store";

export function GET(request: Request) {
  return gmApi(request, ({ userId }) => listMyGmCampaigns(userId));
}

export function POST(request: Request) {
  return gmApi(request, async ({ userId, name }) => {
    const input = await parseGmBody(request, createCampaignInputSchema);
    return createGmCampaign(userId, {
      ...input,
      alias: input.alias || name || "Mestre",
    });
  });
}
