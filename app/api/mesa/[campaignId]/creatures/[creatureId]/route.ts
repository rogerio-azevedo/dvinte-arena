import { z } from "zod";
import { monsterOverrideSchema } from "@/lib/game/gm-campaign/schemas";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import { deleteGmCreature, updateGmCreature } from "@/lib/server/gm-campaign/store";

type Context = { params: Promise<{ campaignId: string; creatureId: string }> };

const patchCreatureSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  teamDefault: z.enum(["monsters", "party"]).optional(),
  monsterOverride: monsterOverrideSchema.optional(),
  build: z.record(z.string(), z.unknown()).optional(),
  privateNotes: z.string().max(4000).optional(),
  expectedRevision: z.number().int().min(1).optional(),
});

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, creatureId } = await ctx.params;
    const input = await parseGmBody(request, patchCreatureSchema);
    return updateGmCreature(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(creatureId, "Criatura"),
      {
        ...input,
        build: input.build as CharacterBuild | undefined,
      },
    );
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, creatureId } = await ctx.params;
    return deleteGmCreature(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(creatureId, "Criatura"),
    );
  });
}
