import { artifactInstanceCreateSchema } from "@/lib/game/gm-campaign/artifacts";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import { createCampaignArtifactInstance } from "@/lib/server/gm-campaign/artifacts-store";

type Context = { params: Promise<{ campaignId: string; artifactId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, artifactId } = await ctx.params;
    const input = await parseGmBody(request, artifactInstanceCreateSchema);
    return createCampaignArtifactInstance(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(artifactId, "Artefato"),
      input,
    );
  });
}
