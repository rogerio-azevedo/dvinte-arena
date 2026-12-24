import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { oauthConsent } from "@/lib/db/schema";
import {
  GM_COPILOT_SCOPES,
  normalizeGmCopilotScopes,
} from "@/lib/game/gm-copilot/scopes";
import { gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import { isMcpAllowedForUser, isMcpEnabled } from "@/lib/server/gm-copilot/config";
import { saveUserCampaignGrants } from "@/lib/server/gm-copilot/grants";

const updateGrantsSchema = z.object({
  clientId: z.string().trim().min(1).max(400),
  campaignIds: z.array(z.uuid()).min(1).max(20),
  scopes: z.array(z.enum(GM_COPILOT_SCOPES)).min(1),
  ttlDays: z.number().int().min(1).max(90).default(30),
});

export async function POST(request: Request) {
  return gmApi(request, async (identity) => {
    if (!isMcpEnabled()) {
      throw new GmCampaignError("Copiloto MCP está desligado neste ambiente.", 503);
    }
    if (!isMcpAllowedForUser(identity.userId, identity.email)) {
      throw new GmCampaignError(
        "Sua conta ainda não está habilitada no piloto do Copiloto MCP.",
        403,
      );
    }
    const body = await parseGmBody(request, updateGrantsSchema);

    // Exige consentimento OAuth prévio ativo e restringe os escopos ao que já foi consentido.
    const [consent] = await db
      .select({ scopes: oauthConsent.scopes })
      .from(oauthConsent)
      .where(
        and(
          eq(oauthConsent.userId, identity.userId),
          eq(oauthConsent.clientId, body.clientId),
        ),
      );
    if (!consent) {
      throw new GmCampaignError(
        "Esta conexão OAuth não está ativa. Conecte novamente pelo assistente.",
        409,
      );
    }

    const consentedSet = new Set(consent.scopes ?? []);
    const requested = normalizeGmCopilotScopes(body.scopes);
    const unconsented = requested.filter((s) => !consentedSet.has(s));
    if (unconsented.length > 0) {
      throw new GmCampaignError(
        `Novo escopo (${unconsented.join(", ")}) exige novo consentimento OAuth pelo assistente.`,
        403,
      );
    }

    return saveUserCampaignGrants({
      userId: identity.userId,
      email: identity.email,
      clientId: body.clientId,
      campaignIds: body.campaignIds,
      scopes: requested,
      ttlDays: body.ttlDays,
      origin: request.headers.get("origin"),
    });
  });
}
