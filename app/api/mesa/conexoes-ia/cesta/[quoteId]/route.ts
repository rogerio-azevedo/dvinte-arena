import { z } from "zod";
import { assertEntityUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  getShopCartQuoteForWebUser,
  resolveShopCartQuoteAsWebUser,
} from "@/lib/server/shop-cart";

const resolveQuoteSchema = z
  .object({
    action: z.enum(["approve", "approve_and_execute", "reject"]),
  })
  .strict();

type Context = { params: Promise<{ quoteId: string }> };

export async function GET(request: Request, ctx: Context) {
  return gmApi(request, async (identity) => {
    const { quoteId } = await ctx.params;
    return getShopCartQuoteForWebUser(
      identity.userId,
      assertEntityUuid(quoteId, "Proposta de cesta"),
    );
  });
}

export async function POST(request: Request, ctx: Context) {
  return gmApi(request, async (identity) => {
    const { quoteId } = await ctx.params;
    const body = await parseGmBody(request, resolveQuoteSchema);
    return resolveShopCartQuoteAsWebUser({
      userId: identity.userId,
      email: identity.email,
      quoteId: assertEntityUuid(quoteId, "Proposta de cesta"),
      action: body.action,
      origin: request.headers.get("origin"),
    });
  });
}
