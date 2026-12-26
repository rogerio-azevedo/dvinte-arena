import {
  coopApi,
  parse,
  campaignId,
  type Context,
} from "@/lib/server/campaign/api";
import { onlineInput } from "@/lib/server/campaign/input";
import {
  readCampaign,
  executeCampaign,
  expireCoopCampaignRollsIfDue,
  requestEntry,
  presence,
} from "@/lib/server/campaign/store";
import { reserveAttempt } from "@/lib/server/lobby-attempts";

export function GET(request: Request, ctx: Context) {
  return coopApi(request, async (userId) => {
    const id = await campaignId(ctx);
    await expireCoopCampaignRollsIfDue(userId, id);
    return readCampaign(userId, id);
  });
}
export function POST(request: Request, ctx: Context) {
  return coopApi(request, async (userId) => {
    const id = await campaignId(ctx);
    const input = await parse(request, onlineInput);
    if ("command" in input)
      return executeCampaign(userId, { campaignId: id, ...input });
    if (input.type === "presence") return presence(userId, id, input.sessionId);
    await reserveAttempt(userId);
    return requestEntry(userId, id, input.alias);
  });
}
