import { z } from "zod";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { transferCampaignHeroItem } from "@/lib/server/gm-campaign/hero-sheet-store";

const campaignHeroTransferSchema = z
  .object({
    targetHeroId: z.uuid(),
    goldGp: z.number().min(0).max(1_000_000).optional(),
    itemId: z.string().trim().min(1).max(160).optional(),
    instanceId: z.string().trim().min(1).max(160).optional(),
  })
  .refine(
    (v) => Boolean((v.goldGp && v.goldGp > 0) || v.itemId || v.instanceId),
    { message: "Informe ouro ou um item da mochila para transferir." },
  );

type Context = { params: Promise<{ campaignId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, campaignHeroTransferSchema);
    return transferCampaignHeroItem(userId, assertCampaignUuid(campaignId), input);
  });
}
