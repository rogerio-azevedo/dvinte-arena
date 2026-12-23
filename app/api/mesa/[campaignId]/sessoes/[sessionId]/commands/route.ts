import { sessionCommandEnvelopeSchema } from "@/lib/game/gm-campaign/schemas";
import type { GmSessionCommand } from "@/lib/game/gm-campaign/types";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import { executeGmSessionCommand } from "@/lib/server/gm-campaign/store";

type Context = { params: Promise<{ campaignId: string; sessionId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId } = await ctx.params;
    const envelope = await parseGmBody(request, sessionCommandEnvelopeSchema);
    return executeGmSessionCommand(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(sessionId, "Sessão"),
      {
        expectedRevision: envelope.expectedRevision,
        idempotencyKey: envelope.idempotencyKey,
        command: envelope.command as GmSessionCommand,
      },
    );
  });
}
