import { z } from "zod";
import { assertEntityUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  getGrimoireQuoteForWebUser,
  resolveGrimoireQuoteAsWebUser,
} from "@/lib/server/grimoire-quote-exec";

const resolveGrimoireQuoteSchema = z
  .object({
    action: z.enum(["approve", "approve_and_execute", "reject"]),
  })
  .strict();

type Context = { params: Promise<{ quoteId: string }> };

export async function GET(request: Request, ctx: Context) {
  return gmApi(request, async (identity) => {
    const { quoteId } = await ctx.params;
    return getGrimoireQuoteForWebUser(
      identity.userId,
      assertEntityUuid(quoteId, "Proposta de grimório"),
    );
  });
}

export async function POST(request: Request, ctx: Context) {
  return gmApi(request, async (identity) => {
    const { quoteId } = await ctx.params;
    const body = await parseGmBody(request, resolveGrimoireQuoteSchema);
    return resolveGrimoireQuoteAsWebUser({
      userId: identity.userId,
      email: identity.email,
      quoteId: assertEntityUuid(quoteId, "Proposta de grimório"),
      action: body.action,
      origin: request.headers.get("origin"),
    });
  });
}
