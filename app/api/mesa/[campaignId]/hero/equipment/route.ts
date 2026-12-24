import { z } from "zod";
import {
  assertCampaignUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import { changeCampaignHeroEquipment } from "@/lib/server/gm-campaign/artifacts-store";

const EQUIP_SLOT_ENUM = z.enum([
  "weapon",
  "weapon2",
  "armor",
  "shield",
  "head",
  "eyes",
  "neck",
  "shoulders",
  "body",
  "torso",
  "arms",
  "hands",
  "ring1",
  "ring2",
  "waist",
  "feet",
]);

const campaignHeroEquipmentSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("equip"),
    itemId: z.string().trim().min(1).max(160),
    slot: EQUIP_SLOT_ENUM.optional(),
    heroId: z.uuid().optional(),
  }),
  z.object({
    action: z.literal("unequip"),
    slot: EQUIP_SLOT_ENUM,
    heroId: z.uuid().optional(),
  }),
]);

type Context = { params: Promise<{ campaignId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, campaignHeroEquipmentSchema);
    return changeCampaignHeroEquipment(userId, assertCampaignUuid(campaignId), input);
  });
}
