import {
  worldMapJourneyEventPatchSchema,
  worldMapPinRestoreSchema,
} from "@/lib/game/gm-campaign/world-map";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  archiveWorldMapJourneyEvent,
  restoreWorldMapJourneyEvent,
  updateWorldMapJourneyEvent,
} from "@/lib/server/gm-campaign/world-map-journey-store";

type Context = { params: Promise<{ campaignId: string; eventId: string }> };

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, eventId } = await ctx.params;
    const input = await parseGmBody(request, worldMapJourneyEventPatchSchema);
    return updateWorldMapJourneyEvent(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(eventId, "Evento de jornada"),
      input,
    );
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, eventId } = await ctx.params;
    return archiveWorldMapJourneyEvent(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(eventId, "Evento de jornada"),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, eventId } = await ctx.params;
    await parseGmBody(request, worldMapPinRestoreSchema);
    return restoreWorldMapJourneyEvent(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(eventId, "Evento de jornada"),
    );
  });
}
