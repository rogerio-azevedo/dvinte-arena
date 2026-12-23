import { gmSessionStream } from "@/lib/server/gm-campaign/stream";

type Context = { params: Promise<{ campaignId: string; sessionId: string }> };

export async function GET(request: Request, ctx: Context) {
  const { campaignId, sessionId } = await ctx.params;
  return gmSessionStream(request, campaignId, sessionId);
}
