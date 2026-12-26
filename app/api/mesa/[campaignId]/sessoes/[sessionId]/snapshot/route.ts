import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
} from "@/lib/server/gm-campaign/api";
import {
  expireGmSessionPendingRollsIfDue,
  readGmSessionSnapshot,
} from "@/lib/server/gm-campaign/store";

type Context = { params: Promise<{ campaignId: string; sessionId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId } = await ctx.params;
    const url = new URL(request.url);
    const viewAsPlayer = url.searchParams.get("viewAs") === "player";
    const includeAmbientCaptions = url.searchParams.get("captions") === "1";
    const rawAsHeroId = url.searchParams.get("asHeroId")?.trim() || undefined;
    const asHeroId =
      rawAsHeroId && /^[a-zA-Z0-9_-]{1,80}$/.test(rawAsHeroId) ? rawAsHeroId : undefined;
    const validCampaignId = assertCampaignUuid(campaignId);
    const validSessionId = assertEntityUuid(sessionId, "Sessão");
    await expireGmSessionPendingRollsIfDue(userId, validCampaignId, validSessionId);
    return readGmSessionSnapshot(
      userId,
      validCampaignId,
      validSessionId,
      { viewAsPlayer, asHeroId, includeAmbientCaptions },
    );
  });
}
