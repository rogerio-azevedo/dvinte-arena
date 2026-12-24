import {
  artifactDefinitionCreateSchema,
} from "@/lib/game/gm-campaign/artifacts";
import {
  assertCampaignUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  createCampaignArtifactDefinition,
  getCampaignArtifactsPayload,
} from "@/lib/server/gm-campaign/artifacts-store";

type Context = { params: Promise<{ campaignId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    return getCampaignArtifactsPayload(userId, assertCampaignUuid(campaignId));
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, artifactDefinitionCreateSchema);
    return createCampaignArtifactDefinition(userId, assertCampaignUuid(campaignId), input);
  });
}
