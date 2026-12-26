import { z } from "zod";
import { gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  revokeSingleCampaignHeroGrant,
  revokeSingleCharacterGrant,
} from "@/lib/server/gm-copilot/economy-grants";
import {
  revokeEntireCopilotClient,
  revokeSingleCopilotGrant,
} from "@/lib/server/gm-copilot/grants";

const revokeSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("grant"),
    grantId: z.uuid(),
  }),
  z.object({
    mode: z.literal("character_grant"),
    grantId: z.uuid(),
  }),
  z.object({
    mode: z.literal("campaign_hero_grant"),
    grantId: z.uuid(),
  }),
  z.object({
    mode: z.literal("client"),
    clientId: z.string().trim().min(1).max(400),
  }),
]);

export async function POST(request: Request) {
  return gmApi(request, async (identity) => {
    const body = await parseGmBody(request, revokeSchema);
    const origin = request.headers.get("origin");
    if (body.mode === "grant") {
      return revokeSingleCopilotGrant(identity.userId, body.grantId, origin);
    }
    if (body.mode === "character_grant") {
      return revokeSingleCharacterGrant(identity.userId, body.grantId, origin);
    }
    if (body.mode === "campaign_hero_grant") {
      return revokeSingleCampaignHeroGrant(identity.userId, body.grantId, origin);
    }
    return revokeEntireCopilotClient(identity.userId, body.clientId, origin);
  });
}
