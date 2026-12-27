import { z } from "zod";
import { gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  revokeGmHeroShopPermission,
  upsertGmHeroShopPermission,
} from "@/lib/server/gm-copilot/economy-grants";
import {
  revokeGmHeroGrimoirePermission,
  upsertGmHeroGrimoirePermission,
} from "@/lib/server/gm-copilot/grimoire-grants";

const heroPermissionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("grant"),
    domain: z.enum(["shop", "grimoire"]).default("shop"),
    campaignId: z.uuid(),
    heroId: z.uuid(),
    allowRead: z.boolean().default(true),
    allowWrite: z.boolean().default(false),
    maxCartGp: z.number().int().min(0).max(10_000_000).nullable().optional(),
    ttlDays: z.number().int().min(1).max(90).default(30),
  }),
  z.object({
    action: z.literal("revoke"),
    domain: z.enum(["shop", "grimoire"]).default("shop"),
    permissionId: z.uuid(),
  }),
]);

export async function POST(request: Request) {
  return gmApi(request, async (identity) => {
    const body = await parseGmBody(request, heroPermissionSchema);
    const origin = request.headers.get("origin");

    if (body.action === "revoke") {
      if (body.domain === "grimoire") {
        return revokeGmHeroGrimoirePermission({
          ownerUserId: identity.userId,
          permissionId: body.permissionId,
          origin,
        });
      }
      return revokeGmHeroShopPermission({
        ownerUserId: identity.userId,
        permissionId: body.permissionId,
        origin,
      });
    }

    if (body.domain === "grimoire") {
      return upsertGmHeroGrimoirePermission({
        ownerUserId: identity.userId,
        campaignId: body.campaignId,
        heroId: body.heroId,
        allowRead: body.allowRead,
        allowWrite: body.allowWrite,
        ttlDays: body.ttlDays,
        origin,
      });
    }

    return upsertGmHeroShopPermission({
      ownerUserId: identity.userId,
      campaignId: body.campaignId,
      heroId: body.heroId,
      allowRead: body.allowRead,
      allowWrite: body.allowWrite,
      maxCartGp: body.maxCartGp ?? null,
      ttlDays: body.ttlDays,
      origin,
    });
  });
}
