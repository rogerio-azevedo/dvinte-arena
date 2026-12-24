import { artifactRevelationCommandSchema } from "@/lib/game/gm-campaign/artifacts";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import { manageArtifactRevelation } from "@/lib/server/gm-campaign/artifacts-store";

type Context = { params: Promise<{ campaignId: string; instanceId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, instanceId } = await ctx.params;
    const input = await parseGmBody(request, artifactRevelationCommandSchema);
    return manageArtifactRevelation(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(instanceId, "Instância de artefato"),
      input,
    );
  });
}
