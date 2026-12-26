import { and, eq, gt, isNull } from "drizzle-orm";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/client";
import {
  gmCopilotGrant,
  mcpCampaignHeroGrant,
  mcpCharacterGrant,
  oauthConsent,
} from "@/lib/db/schema";
import {
  GM_COPILOT_SCOPES,
  normalizeCampaignHeroShopScopes,
  normalizeCampaignTableScopes,
  normalizeCharacterGlobalScopes,
  normalizeGmCopilotScopes,
  parseSpaceDelimitedScopes,
  type GmCopilotScope,
} from "@/lib/game/gm-copilot/scopes";
import { gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import {
  getMcpResourceUrl,
  isMcpAllowedForUser,
  isMcpEnabled,
} from "@/lib/server/gm-copilot/config";
import {
  saveUserCampaignHeroGrants,
  saveUserGlobalCharacterGrants,
} from "@/lib/server/gm-copilot/economy-grants";
import {
  saveUserCampaignGrants,
  syncUserConsentScopesAndGrants,
} from "@/lib/server/gm-copilot/grants";
import { DVINTE_CLIENT_SCOPE_PARAM } from "@/lib/server/gm-copilot/oauth-authorize";

const consentCommitSchema = z.object({
  oauthQuery: z.string().min(10).max(8_192),
  campaignIds: z.array(z.uuid()).max(20).default([]),
  globalCharacterIds: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  campaignHeroTargets: z
    .array(
      z.object({
        campaignId: z.uuid(),
        heroId: z.uuid(),
      }),
    )
    .max(30)
    .default([]),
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

    const body = await parseGmBody(request, consentCommitSchema);
    const authContext = await auth.$context;
    const validSig = await verifyOAuthQueryParams(body.oauthQuery, authContext.secret);
    if (!validSig) {
      throw new GmCampaignError(
        "Solicitação OAuth inválida ou expirada. Reinicie a conexão a partir do assistente.",
        400,
      );
    }

    const params = new URLSearchParams(body.oauthQuery);
    const clientId = params.get("client_id")?.trim();
    if (!clientId) {
      throw new GmCampaignError("Parâmetro client_id ausente.", 400);
    }

    const requestedRaw = parseSpaceDelimitedScopes(params.get("scope"));
    const requestedSet = new Set(requestedRaw);
    const requestedCopilot = normalizeGmCopilotScopes(requestedRaw);

    // Segurança: se o cliente OAuth não solicitou explicitamente escopos do Copiloto,
    // restringe estritamente a leitura básica ("campaign:read") — nunca amplia para escrita.
    const allowedCopilotScopes =
      requestedCopilot.length > 0
        ? new Set<GmCopilotScope>(requestedCopilot)
        : new Set<GmCopilotScope>(["campaign:read"]);
    const normalizedBodyScopes = normalizeGmCopilotScopes(body.scopes);
    const disallowed = normalizedBodyScopes.filter((s) => !allowedCopilotScopes.has(s));
    if (disallowed.length > 0) {
      throw new GmCampaignError(
        `Escopo(s) não solicitado(s) nesta autorização OAuth: ${disallowed.join(", ")}.`,
        403,
      );
    }
    const acceptedCopilot = normalizedBodyScopes;

    if (acceptedCopilot.length === 0) {
      throw new GmCampaignError(
        "Selecione ao menos um escopo solicitado para autorizar.",
        400,
      );
    }

    const clientOriginalSet = params.has(DVINTE_CLIENT_SCOPE_PARAM)
      ? new Set(parseSpaceDelimitedScopes(params.get(DVINTE_CLIENT_SCOPE_PARAM)))
      : requestedSet;

    const [existingConsent] = await db
      .select({ scopes: oauthConsent.scopes })
      .from(oauthConsent)
      .where(
        and(
          eq(oauthConsent.userId, identity.userId),
          eq(oauthConsent.clientId, clientId),
        ),
      )
      .limit(1);
    const existingConsentSet = new Set(existingConsent?.scopes ?? []);
    const now = new Date();
    const resource = getMcpResourceUrl();

    const campaignTableScopes = normalizeCampaignTableScopes(acceptedCopilot);
    const globalCharacterScopes = normalizeCharacterGlobalScopes(acceptedCopilot);
    const campaignHeroShopScopes = normalizeCampaignHeroShopScopes(acceptedCopilot);

    // Fail-closed: exige seleção explícita de alvos para cada categoria com escopo novo ou sem grant ativo
    if (campaignTableScopes.length > 0 && body.campaignIds.length === 0) {
      const hasNewCampaignScope = campaignTableScopes.some((s) => !existingConsentSet.has(s));
      const [existingCampGrant] = hasNewCampaignScope
        ? []
        : await db
            .select({ id: gmCopilotGrant.id })
            .from(gmCopilotGrant)
            .where(
              and(
                eq(gmCopilotGrant.userId, identity.userId),
                eq(gmCopilotGrant.clientId, clientId),
                eq(gmCopilotGrant.resource, resource),
                isNull(gmCopilotGrant.revokedAt),
                gt(gmCopilotGrant.expiresAt, now),
              ),
            )
            .limit(1);
      if (hasNewCampaignScope || !existingCampGrant) {
        throw new GmCampaignError(
          "Selecione ao menos uma campanha para autorizar escopos de campanha.",
          400,
        );
      }
    }
    if (globalCharacterScopes.length > 0 && body.globalCharacterIds.length === 0) {
      const hasNewGlobalScope = globalCharacterScopes.some((s) => !existingConsentSet.has(s));
      const [existingCharGrant] = hasNewGlobalScope
        ? []
        : await db
            .select({ id: mcpCharacterGrant.id })
            .from(mcpCharacterGrant)
            .where(
              and(
                eq(mcpCharacterGrant.userId, identity.userId),
                eq(mcpCharacterGrant.clientId, clientId),
                eq(mcpCharacterGrant.resource, resource),
                isNull(mcpCharacterGrant.revokedAt),
                gt(mcpCharacterGrant.expiresAt, now),
              ),
            )
            .limit(1);
      if (hasNewGlobalScope || !existingCharGrant) {
        throw new GmCampaignError(
          "Selecione ao menos um personagem global próprio para autorizar escopos character:*.",
          400,
        );
      }
    }
    if (campaignHeroShopScopes.length > 0 && body.campaignHeroTargets.length === 0) {
      const hasNewHeroScope = campaignHeroShopScopes.some((s) => !existingConsentSet.has(s));
      const [existingHeroGrant] = hasNewHeroScope
        ? []
        : await db
            .select({ id: mcpCampaignHeroGrant.id })
            .from(mcpCampaignHeroGrant)
            .where(
              and(
                eq(mcpCampaignHeroGrant.userId, identity.userId),
                eq(mcpCampaignHeroGrant.clientId, clientId),
                eq(mcpCampaignHeroGrant.resource, resource),
                isNull(mcpCampaignHeroGrant.revokedAt),
                gt(mcpCampaignHeroGrant.expiresAt, now),
              ),
            )
            .limit(1);
      if (hasNewHeroScope || !existingHeroGrant) {
        throw new GmCampaignError(
          "Selecione ao menos um herói de campanha (gm_hero) para autorizar escopos campaign:shop:*.",
          400,
        );
      }
    }

    const totalTargets =
      body.campaignIds.length +
      body.globalCharacterIds.length +
      body.campaignHeroTargets.length;
    if (totalTargets === 0) {
      throw new GmCampaignError(
        "Selecione ao menos uma campanha, personagem global ou herói de campanha para autorizar.",
        400,
      );
    }

    const origin = request.headers.get("origin");

    const campaignResult =
      campaignTableScopes.length > 0 && body.campaignIds.length > 0
        ? await saveUserCampaignGrants({
            userId: identity.userId,
            email: identity.email,
            clientId,
            campaignIds: body.campaignIds,
            scopes: campaignTableScopes,
            ttlDays: body.ttlDays,
            origin,
          })
        : { grants: [] };

    const characterResult =
      globalCharacterScopes.length > 0 && body.globalCharacterIds.length > 0
        ? await saveUserGlobalCharacterGrants({
            userId: identity.userId,
            email: identity.email,
            clientId,
            characterIds: body.globalCharacterIds,
            scopes: globalCharacterScopes,
            ttlDays: body.ttlDays,
            origin,
          })
        : { grants: [] };

    const campaignHeroResult =
      campaignHeroShopScopes.length > 0 && body.campaignHeroTargets.length > 0
        ? await saveUserCampaignHeroGrants({
            userId: identity.userId,
            email: identity.email,
            clientId,
            targets: body.campaignHeroTargets,
            scopes: campaignHeroShopScopes,
            ttlDays: body.ttlDays,
            origin,
          })
        : { grants: [] };

    // Preserva openid / offline_access quando pedidos pelo cliente ou já presentes
    // no consentimento anterior (evita perder refresh_token em reautorizações incrementais).
    const finalOAuthScopes: string[] = [];
    if (
      requestedSet.has("openid") &&
      (clientOriginalSet.has("openid") || existingConsentSet.has("openid"))
    ) {
      finalOAuthScopes.push("openid");
    }
    if (
      requestedSet.has("offline_access") &&
      (clientOriginalSet.has("offline_access") ||
        existingConsentSet.has("offline_access"))
    ) {
      finalOAuthScopes.push("offline_access");
    }
    for (const s of acceptedCopilot) finalOAuthScopes.push(s);

    // Sincroniza grants antigos e cotações abertas com o conjunto de escopos vigente,
    // estreitando imediatamente qualquer escopo removido (grants antigos jamais ampliam).
    await syncUserConsentScopesAndGrants({
      userId: identity.userId,
      clientId,
      acceptedCopilotScopes: acceptedCopilot,
      finalOAuthScopes,
      origin,
    });

    return {
      ok: true,
      clientId,
      acceptedScopeString: finalOAuthScopes.join(" "),
      grants: campaignResult.grants,
      characterGrants: characterResult.grants,
      campaignHeroGrants: campaignHeroResult.grants,
    };
  });
}
