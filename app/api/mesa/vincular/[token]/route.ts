import { gmHeroBindingInviteAcceptSchema } from "@/lib/game/gm-campaign/hero-binding";
import { gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  acceptHeroBindingInvite,
  previewHeroBindingInvite,
  requireHeroBindingEnabled,
} from "@/lib/server/gm-campaign/hero-binding-store";

type Context = { params: Promise<{ token: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { token } = await ctx.params;
    return previewHeroBindingInvite(userId, token);
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    requireHeroBindingEnabled();
    const { token } = await ctx.params;
    const input = await parseGmBody(request, gmHeroBindingInviteAcceptSchema);
    return acceptHeroBindingInvite(userId, token, {
      expectedRosterRevision: input.expectedRosterRevision,
      expectedActiveHeroId: input.expectedActiveHeroId,
      idempotencyKey: input.idempotencyKey,
    });
  });
}
