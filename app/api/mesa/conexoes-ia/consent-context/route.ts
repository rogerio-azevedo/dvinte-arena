import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/client";
import {
  character,
  gmCampaign,
  gmCopilotGrant,
  gmHero,
  gmHeroGrimoirePermission,
  gmHeroShopPermission,
  gmMember,
  mcpCampaignHeroGrant,
  mcpCharacterGrant,
  oauthClient,
  oauthConsent,
} from "@/lib/db/schema";
import {
  GM_COPILOT_SCOPE_DESCRIPTORS,
  normalizeCampaignHeroScopes,
  normalizeCampaignTableScopes,
  normalizeCharacterGlobalScopes,
  normalizeGmCopilotScopes,
  parseSpaceDelimitedScopes,
  type GmCopilotScope,
} from "@/lib/game/gm-copilot/scopes";
import { formatClassSummaryPt } from "@/lib/game/multiclass";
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

    // Personagens globais do próprio usuário
    const globalCharRows = await db
      .select({
        id: character.id,
        name: character.name,
        level: character.level,
        build: character.build,
      })
      .from(character)
      .where(and(eq(character.ownerId, identity.userId), isNull(character.deletedAt)))
      .orderBy(desc(character.updatedAt));

    const existingActiveCharGrants = await db
      .select({
        characterId: mcpCharacterGrant.characterId,
        scopes: mcpCharacterGrant.scopes,
        expiresAt: mcpCharacterGrant.expiresAt,
      })
      .from(mcpCharacterGrant)
      .where(
        and(
          eq(mcpCharacterGrant.userId, identity.userId),
          eq(mcpCharacterGrant.clientId, client.clientId),
          eq(mcpCharacterGrant.resource, resource),
          isNull(mcpCharacterGrant.revokedAt),
          gt(mcpCharacterGrant.expiresAt, now),
        ),
      )
      .catch(() => []);

    const existingByChar = new Map(
      existingActiveCharGrants.map((g) => [g.characterId, g]),
    );

    // Heróis de campanha elegíveis (próprios ou com permissão explícita do jogador ao GM)
    const ownCampaignHeroes = await db
      .select({
        campaignId: gmCampaign.id,
        campaignTitle: gmCampaign.title,
        campaignStatus: gmCampaign.status,
        heroId: gmHero.id,
        heroName: gmHero.name,
        level: gmHero.level,
        build: gmHero.build,
      })
      .from(gmHero)
      .innerJoin(gmCampaign, eq(gmCampaign.id, gmHero.campaignId))
      .innerJoin(
        gmMember,
        and(
          eq(gmMember.campaignId, gmHero.campaignId),
          eq(gmMember.userId, identity.userId),
          eq(gmMember.status, "active"),
        ),
      )
      .where(
        and(
          eq(gmHero.ownerId, identity.userId),
          eq(gmHero.status, "active"),
          isNull(gmHero.archivedAt),
        ),
      )
      .orderBy(desc(gmHero.updatedAt));

    const gmPermittedHeroes = await db
      .select({
        campaignId: gmCampaign.id,
        campaignTitle: gmCampaign.title,
        campaignStatus: gmCampaign.status,
        heroId: gmHero.id,
        heroName: gmHero.name,
        level: gmHero.level,
        build: gmHero.build,
        allowWrite: gmHeroShopPermission.allowWrite,
        maxCartGp: gmHeroShopPermission.maxCartGp,
      })
      .from(gmHeroShopPermission)
      .innerJoin(gmHero, eq(gmHero.id, gmHeroShopPermission.heroId))
      .innerJoin(gmCampaign, eq(gmCampaign.id, gmHeroShopPermission.campaignId))
      .innerJoin(
        gmMember,
        and(
          eq(gmMember.campaignId, gmHeroShopPermission.campaignId),
          eq(gmMember.userId, identity.userId),
          eq(gmMember.role, "gm"),
          eq(gmMember.status, "active"),
        ),
      )
      .where(
        and(
          isNull(gmHeroShopPermission.revokedAt),
          gt(gmHeroShopPermission.expiresAt, now),
          eq(gmHero.status, "active"),
          isNull(gmHero.archivedAt),
          eq(gmHero.ownerId, gmHeroShopPermission.ownerUserId),
          eq(gmHeroShopPermission.allowRead, true),
          sql`EXISTS (SELECT 1 FROM ${gmMember} AS target_member WHERE target_member.campaign_id = ${gmHero.campaignId} AND target_member.user_id = ${gmHero.ownerId} AND target_member.status = 'active')`,
        ),
      )
      .catch(() => []);

    const gmPermittedGrimoireHeroes = await db
      .select({
        campaignId: gmCampaign.id,
        campaignTitle: gmCampaign.title,
        campaignStatus: gmCampaign.status,
        heroId: gmHero.id,
        heroName: gmHero.name,
        level: gmHero.level,
        build: gmHero.build,
        allowWrite: gmHeroGrimoirePermission.allowWrite,
      })
      .from(gmHeroGrimoirePermission)
      .innerJoin(gmHero, eq(gmHero.id, gmHeroGrimoirePermission.heroId))
      .innerJoin(gmCampaign, eq(gmCampaign.id, gmHeroGrimoirePermission.campaignId))
      .innerJoin(
        gmMember,
        and(
          eq(gmMember.campaignId, gmHeroGrimoirePermission.campaignId),
          eq(gmMember.userId, identity.userId),
          eq(gmMember.role, "gm"),
          eq(gmMember.status, "active"),
        ),
      )
      .where(
        and(
          isNull(gmHeroGrimoirePermission.revokedAt),
          gt(gmHeroGrimoirePermission.expiresAt, now),
          eq(gmHero.status, "active"),
          isNull(gmHero.archivedAt),
          eq(gmHero.ownerId, gmHeroGrimoirePermission.ownerUserId),
          eq(gmHeroGrimoirePermission.allowRead, true),
          sql`EXISTS (SELECT 1 FROM ${gmMember} AS target_member WHERE target_member.campaign_id = ${gmHero.campaignId} AND target_member.user_id = ${gmHero.ownerId} AND target_member.status = 'active')`,
        ),
      )
      .catch(() => []);

    const existingActiveHeroGrants = await db
      .select({
        campaignId: mcpCampaignHeroGrant.campaignId,
        heroId: mcpCampaignHeroGrant.heroId,
        scopes: mcpCampaignHeroGrant.scopes,
        expiresAt: mcpCampaignHeroGrant.expiresAt,
      })
      .from(mcpCampaignHeroGrant)
      .where(
        and(
          eq(mcpCampaignHeroGrant.userId, identity.userId),
          eq(mcpCampaignHeroGrant.clientId, client.clientId),
          eq(mcpCampaignHeroGrant.resource, resource),
          isNull(mcpCampaignHeroGrant.revokedAt),
          gt(mcpCampaignHeroGrant.expiresAt, now),
        ),
      )
      .catch(() => []);

    const existingByHero = new Map(
      existingActiveHeroGrants.map((g) => [`${g.campaignId}:${g.heroId}`, g]),
    );

    const campaignHeroesMap = new Map<
      string,
      {
        campaignId: string;
        campaignTitle: string;
        campaignStatus: string;
        heroId: string;
        heroName: string;
        level: number;
        classSummary: string;
        goldCp: number | null;
        accessMode: "owner" | "gm_authorized";
        canGrantWrite: boolean;
        canGrantShopRead: boolean;
        canGrantShopWrite: boolean;
        canGrantGrimoireRead: boolean;
        canGrantGrimoireWrite: boolean;
        maxCartGp: number | null;
        alreadyAuthorized: boolean;
        existingScopes: GmCopilotScope[];
        existingExpiresAt: string | null;
      }
    >();

    const consentedScopeSet = new Set(existingOAuthConsentScopes);

    for (const h of ownCampaignHeroes) {
      if (h.campaignStatus === "archived") continue;
      const key = `${h.campaignId}:${h.heroId}`;
      const existing = existingByHero.get(key);
      campaignHeroesMap.set(key, {
        campaignId: h.campaignId,
        campaignTitle: h.campaignTitle,
        campaignStatus: h.campaignStatus,
        heroId: h.heroId,
        heroName: h.heroName,
        level: h.level,
        classSummary: formatClassSummaryPt(h.build),
        goldCp: h.build.goldCp ?? 0,
        accessMode: "owner",
        canGrantWrite: h.campaignStatus === "active",
        canGrantShopRead: true,
        canGrantShopWrite: h.campaignStatus === "active",
        canGrantGrimoireRead: true,
        canGrantGrimoireWrite: h.campaignStatus === "active",
        maxCartGp: null,
        alreadyAuthorized: Boolean(existing),
        existingScopes: existing
          ? normalizeCampaignHeroScopes(existing.scopes).filter((s) =>
              consentedScopeSet.has(s),
            )
          : [],
        existingExpiresAt: existing ? existing.expiresAt.toISOString() : null,
      });
    }

    for (const h of gmPermittedHeroes) {
      if (h.campaignStatus === "archived") continue;
      const key = `${h.campaignId}:${h.heroId}`;
      if (campaignHeroesMap.has(key)) continue;
      const existing = existingByHero.get(key);
      campaignHeroesMap.set(key, {
        campaignId: h.campaignId,
        campaignTitle: h.campaignTitle,
        campaignStatus: h.campaignStatus,
        heroId: h.heroId,
        heroName: h.heroName,
        level: h.level,
        classSummary: formatClassSummaryPt(h.build),
        goldCp: h.build.goldCp ?? 0,
        accessMode: "gm_authorized",
        canGrantWrite: Boolean(h.allowWrite && h.campaignStatus === "active"),
        canGrantShopRead: true,
        canGrantShopWrite: Boolean(h.allowWrite && h.campaignStatus === "active"),
        canGrantGrimoireRead: false,
        canGrantGrimoireWrite: false,
        maxCartGp: h.maxCartGp ?? null,
        alreadyAuthorized: Boolean(existing),
        existingScopes: existing
          ? normalizeCampaignHeroScopes(existing.scopes).filter((s) =>
              consentedScopeSet.has(s),
            )
          : [],
        existingExpiresAt: existing ? existing.expiresAt.toISOString() : null,
      });
    }

    for (const h of gmPermittedGrimoireHeroes) {
      if (h.campaignStatus === "archived") continue;
      const key = `${h.campaignId}:${h.heroId}`;
      const existingEntry = campaignHeroesMap.get(key);
      if (existingEntry) {
        if (existingEntry.accessMode === "gm_authorized") {
          existingEntry.canGrantGrimoireRead = true;
          existingEntry.canGrantGrimoireWrite = Boolean(
            h.allowWrite && h.campaignStatus === "active",
          );
        }
        continue;
      }
      const existing = existingByHero.get(key);
      campaignHeroesMap.set(key, {
        campaignId: h.campaignId,
        campaignTitle: h.campaignTitle,
        campaignStatus: h.campaignStatus,
        heroId: h.heroId,
        heroName: h.heroName,
        level: h.level,
        classSummary: formatClassSummaryPt(h.build),
        // Minimização por escopo: GM com permissão apenas de grimório NÃO recebe saldo econômico do herói de terceiro.
        goldCp: null,
        accessMode: "gm_authorized",
        canGrantWrite: Boolean(h.allowWrite && h.campaignStatus === "active"),
        canGrantShopRead: false,
        canGrantShopWrite: false,
        canGrantGrimoireRead: true,
        canGrantGrimoireWrite: Boolean(h.allowWrite && h.campaignStatus === "active"),
        maxCartGp: null,
        alreadyAuthorized: Boolean(existing),
        existingScopes: existing
          ? normalizeCampaignHeroScopes(existing.scopes).filter((s) =>
              consentedScopeSet.has(s),
            )
          : [],
        existingExpiresAt: existing ? existing.expiresAt.toISOString() : null,
      });
    }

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
        const consentedSet = new Set(existingOAuthConsentScopes);
        return {
          id: c.id,
          title: c.title,
          status: c.status,
          alreadyAuthorized: Boolean(existing),
          existingScopes: existing
            ? normalizeCampaignTableScopes(existing.scopes).filter((s) =>
                consentedSet.has(s),
              )
            : [],
          existingExpiresAt: existing ? existing.expiresAt.toISOString() : null,
        };
      }),
      globalCharacters: globalCharRows.map((c) => {
        const existing = existingByChar.get(c.id);
        const consentedSet = new Set(existingOAuthConsentScopes);
        return {
          id: c.id,
          name: c.name,
          level: c.level,
          classSummary: formatClassSummaryPt(c.build),
          goldCp: c.build.goldCp ?? 0,
          alreadyAuthorized: Boolean(existing),
          existingScopes: existing
            ? normalizeCharacterGlobalScopes(existing.scopes).filter((s) =>
                consentedSet.has(s),
              )
            : [],
          existingExpiresAt: existing ? existing.expiresAt.toISOString() : null,
        };
      }),
      campaignHeroes: Array.from(campaignHeroesMap.values()),
    };
  });
}
