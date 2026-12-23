import { creatureInputSchema } from "@/lib/game/gm-campaign/schemas";
import type { CharacterBuild } from "@/lib/rules/types";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { createGmCreature } from "@/lib/server/gm-campaign/store";

type Context = { params: Promise<{ campaignId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, creatureInputSchema);
    return createGmCreature(userId, assertCampaignUuid(campaignId), {
      name: input.name,
      kind: input.kind,
      teamDefault: input.teamDefault,
      monsterOverride: input.monsterOverride,
      classSpec: input.classSpec,
      build: input.build as CharacterBuild | undefined,
      privateNotes: input.privateNotes,
    });
  });
}
