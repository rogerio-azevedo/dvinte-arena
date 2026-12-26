import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { oauthConsent } from "@/lib/db/schema";
import {
  CAMPAIGN_HERO_SHOP_SCOPES,
  CHARACTER_GLOBAL_SCOPES,
  GM_COPILOT_SCOPES,
  normalizeCampaignHeroShopScopes,
  normalizeCampaignTableScopes,
  normalizeCharacterGlobalScopes,
  normalizeGmCopilotScopes,
} from "@/lib/game/gm-copilot/scopes";
import { gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import { isMcpAllowedForUser, isMcpEnabled } from "@/lib/server/gm-copilot/config";
import {
  saveUserCampaignHeroGrants,
  saveUserGlobalCharacterGrants,
} from "@/lib/server/gm-copilot/economy-grants";
import { saveUserCampaignGrants } from "@/lib/server/gm-copilot/grants";

const updateGrantsSchema = z.union([
  z.object({
    mode: z.literal("global_character"),
    clientId: z.string().trim().min(1).max(400),
    characterIds: z.array(z.string().trim().min(1).max(120)).min(1).max(30),
    scopes: z.array(z.enum(CHARACTER_GLOBAL_SCOPES)).min(1),
    ttlDays: z.number().int().min(1).max(90).default(30),
  }),
  z.object({
    mode: z.literal("campaign_hero"),
    clientId: z.string().trim().min(1).max(400),
    targets: z
      .array(z.object({ campaignId: z.uuid(), heroId: z.uuid() }))
      .min(1)
      .max(30),
    scopes: z.array(z.enum(CAMPAIGN_HERO_SHOP_SCOPES)).min(1),
    ttlDays: z.number().int().min(1).max(90).default(30),
  }),
  z.object({
    mode: z.literal("campaign").optional(),
    clientId: z.string().trim().min(1).max(400),
    campaignIds: z.array(z.uuid()).min(1).max(20),
    scopes: z.array(z.enum(GM_COPILOT_SCOPES)).min(1),
    ttlDays: z.number().int().min(1).max(90).default(30),
  }),
]);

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
    const requestedAll = normalizeGmCopilotScopes(body.scopes);
    const unconsented = requestedAll.filter((s) => !consentedSet.has(s));
    if (unconsented.length > 0) {
      throw new GmCampaignError(
        `Novo escopo (${unconsented.join(", ")}) exige novo consentimento OAuth pelo assistente.`,
        403,
      );
    }

    const origin = request.headers.get("origin");

    if (body.mode === "global_character") {
      return saveUserGlobalCharacterGrants({
        userId: identity.userId,
        email: identity.email,
        clientId: body.clientId,
        characterIds: body.characterIds,
        scopes: normalizeCharacterGlobalScopes(body.scopes),
        ttlDays: body.ttlDays,
        origin,
        requireActiveConsentScopes: true,
      });
    }

    if (body.mode === "campaign_hero") {
      return saveUserCampaignHeroGrants({
        userId: identity.userId,
        email: identity.email,
        clientId: body.clientId,
        targets: body.targets,
        scopes: normalizeCampaignHeroShopScopes(body.scopes),
        ttlDays: body.ttlDays,
        origin,
        requireActiveConsentScopes: true,
      });
    }

    return saveUserCampaignGrants({
      userId: identity.userId,
      email: identity.email,
      clientId: body.clientId,
      campaignIds: body.campaignIds,
      scopes: normalizeCampaignTableScopes(body.scopes),
      ttlDays: body.ttlDays,
      origin,
      requireActiveConsentScopes: true,
    });
  });
}
