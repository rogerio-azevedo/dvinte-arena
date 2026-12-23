import { acceptInviteInputSchema } from "@/lib/game/gm-campaign/schemas";
import { gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { acceptGmInvite, previewGmInvite } from "@/lib/server/gm-campaign/store";

type Context = { params: Promise<{ token: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async () => {
    const { token } = await ctx.params;
    return previewGmInvite(token);
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId, name }) => {
    const { token } = await ctx.params;
    const input = await parseGmBody(request, acceptInviteInputSchema);
    return acceptGmInvite(userId, name, token, input);
  });
}
