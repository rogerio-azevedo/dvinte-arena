import { mapActionSchema, mapPatchSchema } from "@/lib/game/gm-campaign/map-draft";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  archiveCampaignMap,
  createCampaignMap,
  getCampaignMapDetail,
  publishCampaignMap,
  restoreCampaignMap,
  updateCampaignMap,
} from "@/lib/server/gm-campaign/map-store";

type Context = { params: Promise<{ campaignId: string; mapId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, mapId } = await ctx.params;
    return getCampaignMapDetail(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(mapId, "Mapa"),
    );
  });
}

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, mapId } = await ctx.params;
    const input = await parseGmBody(request, mapPatchSchema, { maxBytes: 524_288 });
    return updateCampaignMap(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(mapId, "Mapa"),
      input,
    );
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, mapId } = await ctx.params;
    return archiveCampaignMap(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(mapId, "Mapa"),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, mapId } = await ctx.params;
    const body = await parseGmBody(request, mapActionSchema, { maxBytes: 524_288 });
    const cid = assertCampaignUuid(campaignId);
    const mid = assertEntityUuid(mapId, "Mapa");
    if (body.action === "publish") {
      return publishCampaignMap(userId, cid, mid, {
        draft: body.draft,
        expectedRevision: body.expectedRevision,
      });
    }
    if (body.action === "duplicate") {
      return createCampaignMap(userId, cid, {
        mode: "duplicate",
        sourceMapId: mid,
        title: body.title,
        description: "",
        category: "dungeon",
        tags: [],
      });
    }
    return restoreCampaignMap(userId, cid, mid);
  });
}
