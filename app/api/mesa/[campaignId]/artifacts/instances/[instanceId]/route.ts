import { artifactInstancePatchSchema } from "@/lib/game/gm-campaign/artifacts";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import { patchCampaignArtifactInstance } from "@/lib/server/gm-campaign/artifacts-store";

type Context = { params: Promise<{ campaignId: string; instanceId: string }> };

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, instanceId } = await ctx.params;
    const input = await parseGmBody(request, artifactInstancePatchSchema);
    return patchCampaignArtifactInstance(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(instanceId, "Instância de artefato"),
      input,
    );
  });
}
