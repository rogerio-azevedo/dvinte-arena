import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/client";
import {
  gmCampaign,
  gmCopilotGrant,
  gmMember,
  oauthClient,
  oauthConsent,
} from "@/lib/db/schema";
import {
  GM_COPILOT_SCOPE_DESCRIPTORS,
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
import { DVINTE_CLIENT_SCOPE_PARAM } from "@/lib/server/gm-copilot/oauth-authorize";

const consentContextSchema = z.object({
  oauthQuery: z.string().min(10).max(8_192),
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

    const body = await parseGmBody(request, consentContextSchema);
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
      throw new GmCampaignError("Parâmetro client_id ausente na solicitação OAuth.", 400);
    }

    const [client] = await db
      .select({
        clientId: oauthClient.clientId,
        name: oauthClient.name,
        uri: oauthClient.uri,
        disabled: oauthClient.disabled,
      })
      .from(oauthClient)
      .where(eq(oauthClient.clientId, clientId));

    if (!client || client.disabled) {
      throw new GmCampaignError("Cliente MCP não encontrado ou desabilitado.", 404);
    }

    const rawRequestedScopes = parseSpaceDelimitedScopes(params.get("scope"));
    const selectableFromSigned = normalizeGmCopilotScopes(rawRequestedScopes);
    const selectableCopilotScopes: GmCopilotScope[] =
      selectableFromSigned.length > 0 ? selectableFromSigned : ["campaign:read"];
    const selectableSet = new Set<GmCopilotScope>(selectableCopilotScopes);

    const rawClientRequestedScopes = params.has(DVINTE_CLIENT_SCOPE_PARAM)
      ? parseSpaceDelimitedScopes(params.get(DVINTE_CLIENT_SCOPE_PARAM))
      : rawRequestedScopes;
    const clientRequestedNormalized = normalizeGmCopilotScopes(
      rawClientRequestedScopes,
    ).filter((scope) => selectableSet.has(scope));
    const requestedCopilotScopes: GmCopilotScope[] =
      clientRequestedNormalized.length > 0
        ? clientRequestedNormalized
        : ["campaign:read"];
    const requestedSet = new Set<GmCopilotScope>(requestedCopilotScopes);

    const [existingConsent] = await db
      .select({ scopes: oauthConsent.scopes })
      .from(oauthConsent)
      .where(
        and(
          eq(oauthConsent.userId, identity.userId),
          eq(oauthConsent.clientId, client.clientId),
        ),
      )
      .limit(1);

    const existingOAuthConsentScopes = normalizeGmCopilotScopes(
      existingConsent?.scopes ?? [],
    ).filter((scope) => selectableSet.has(scope));

    const previouslyConsentedScopes = existingOAuthConsentScopes.filter(
      (scope) => !requestedSet.has(scope),
    );
    const previouslyConsentedSet = new Set<GmCopilotScope>(previouslyConsentedScopes);

    const optionalAdditionalScopes = selectableCopilotScopes.filter(
      (scope) => !requestedSet.has(scope) && !previouslyConsentedSet.has(scope),
    );

    const resource = getMcpResourceUrl();
    const now = new Date();

    const gmCampaignRows = await db
      .select({
        id: gmCampaign.id,
        title: gmCampaign.title,
        status: gmCampaign.status,
      })
      .from(gmMember)
      .innerJoin(gmCampaign, eq(gmCampaign.id, gmMember.campaignId))
      .where(
        and(
          eq(gmMember.userId, identity.userId),
          eq(gmMember.role, "gm"),
          eq(gmMember.status, "active"),
        ),
      )
      .orderBy(desc(gmCampaign.updatedAt));

    const existingActiveGrants = await db
      .select({
        campaignId: gmCopilotGrant.campaignId,
        scopes: gmCopilotGrant.scopes,
        expiresAt: gmCopilotGrant.expiresAt,
      })
      .from(gmCopilotGrant)
      .where(
        and(
          eq(gmCopilotGrant.userId, identity.userId),
          eq(gmCopilotGrant.clientId, client.clientId),
          eq(gmCopilotGrant.resource, resource),
          isNull(gmCopilotGrant.revokedAt),
          gt(gmCopilotGrant.expiresAt, now),
        ),
      );

    const existingByCampaign = new Map(
      existingActiveGrants.map((g) => [g.campaignId, g]),
    );

    return {
      client: {
        clientId: client.clientId,
        name: client.name?.trim() || client.clientId,
        uri: client.uri ?? null,
      },
      resource,
      rawRequestedScopes,
      clientRequestedScopes: rawClientRequestedScopes,
      requestedCopilotScopes,
      previouslyConsentedScopes,
      optionalAdditionalScopes,
      existingOAuthConsentScopes,
      hasExistingOAuthConsent: Boolean(existingConsent),
      availableScopes: GM_COPILOT_SCOPE_DESCRIPTORS,
      gmCampaigns: gmCampaignRows.map((c) => {
        const existing = existingByCampaign.get(c.id);
        return {
          id: c.id,
          title: c.title,
          status: c.status,
          alreadyAuthorized: Boolean(existing),
          existingScopes: existing ? normalizeGmCopilotScopes(existing.scopes) : [],
          existingExpiresAt: existing ? existing.expiresAt.toISOString() : null,
        };
      }),
    };
  });
}
