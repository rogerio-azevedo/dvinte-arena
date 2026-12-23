import {
  chapterPatchSchema,
  organizerEntityActionSchema,
} from "@/lib/game/gm-campaign/organizer";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  archiveCampaignChapter,
  restoreCampaignChapter,
  setCurrentCampaignChapter,
  updateCampaignChapter,
} from "@/lib/server/gm-campaign/organizer-store";

type Context = { params: Promise<{ campaignId: string; chapterId: string }> };

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, chapterId } = await ctx.params;
    const input = await parseGmBody(request, chapterPatchSchema, { maxBytes: 131_072 });
    return updateCampaignChapter(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(chapterId, "Capítulo"),
      input,
    );
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, chapterId } = await ctx.params;
    return archiveCampaignChapter(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(chapterId, "Capítulo"),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, chapterId } = await ctx.params;
    const { action } = await parseGmBody(request, organizerEntityActionSchema);
    const cid = assertCampaignUuid(campaignId);
    const chId = assertEntityUuid(chapterId, "Capítulo");
    if (action === "set_current") {
      return setCurrentCampaignChapter(userId, cid, chId);
    }
    return restoreCampaignChapter(userId, cid, chId);
  });
}
