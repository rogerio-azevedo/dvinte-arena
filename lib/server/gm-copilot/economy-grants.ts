import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  character,
  gmCampaign,
  gmCopilotAuditLog,
  gmHero,
  gmHeroGrimoirePermission,
  gmHeroShopPermission,
  gmMember,
  gmSession,
  mcpCampaignHeroGrant,
  mcpCharacterGrant,
  mcpGrimoireQuote,
  mcpShopCartQuote,
  oauthClient,
  oauthConsent,
  type McpCampaignHeroAccessMode,
} from "@/lib/db/schema";
import { isSandboxInstanceId } from "@/lib/game/arena-sandbox";
import {
  isCampaignHeroGrimoireScope,
  isCampaignHeroShopScope,
  normalizeCampaignHeroScopes,
  normalizeCharacterGlobalScopes,
  type CampaignHeroScope,
  type CampaignHeroShopScope,
  type CharacterGlobalScope,
} from "@/lib/game/gm-copilot/scopes";
import {
  lockEconomyTargetsTx,
  lockGlobalCharacterTx,
  lockGmCampaignEconomyTx,
  lockMcpPrincipalClientTx,
} from "@/lib/server/economy-locks";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import { ownsCharacter } from "@/lib/server/character-owner";
import {
  getMcpResourceUrl,
  isMcpAllowedForUser,
  isMcpEnabled,
} from "./config";
import {
  enforceServerlessRateLimit,
  enforceServerlessRateLimitTx,
  McpAuthzError,
  sanitizeOriginForAudit,
  verifyUserAndPilotAccess,
  verifyUserAndPilotAccessTx,
  type CopilotDbTx,
  type VerifiedMcpPrincipal,
} from "./grants";

/** Mensagens uniformes — zero oráculo de existência ou contexto cruzado para IDs não autorizados. */
export const UNIFORM_GLOBAL_CHARACTER_DENIED_MSG =
  "Acesso negado: personagem global não autorizado para esta conexão MCP neste contexto.";
export const UNIFORM_CAMPAIGN_HERO_DENIED_MSG =
  "Acesso negado: herói de campanha não autorizado para esta conexão MCP neste contexto.";

export interface AuthorizedGlobalCharacterGrant {
  grantId: string;
  characterRow: typeof character.$inferSelect;
  scopes: CharacterGlobalScope[];
  expiresAt: string;
  lastUsedAt: string | null;
}

export interface AuthorizedCampaignHeroGrant {
  grantId: string;
  campaignRow: typeof gmCampaign.$inferSelect;
  heroRow: typeof gmHero.$inferSelect;
  actorRole: "owner" | "gm";
  accessMode: McpCampaignHeroAccessMode;
  scopes: CampaignHeroShopScope[];
  ownerMaxCartCp: number | null;
  expiresAt: string;
  lastUsedAt: string | null;
}

/**
 * Lista EXCLUSIVAMENTE os personagens globais do próprio `principal.userId` que possuem
 * grant ativo (`mcp_character_grant`) com interseção (token ∩ consentimento OAuth ∩ grant).
 * Nunca expõe fichas de terceiros, nem por busca nem por papel de Mestre em campanhas.
 */
export async function listAuthorizedGlobalCharactersForPrincipal(
  principal: VerifiedMcpPrincipal,
  requiredScope: CharacterGlobalScope = "character:read",
): Promise<AuthorizedGlobalCharacterGrant[]> {
  const { consentedScopes } = await verifyUserAndPilotAccess(principal);
  if (!principal.tokenScopes.has(requiredScope) || !consentedScopes.has(requiredScope)) {
    throw new McpAuthzError(
      `Escopo insuficiente no token ou consentimento OAuth: requer "${requiredScope}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [requiredScope],
    );
  }
  await enforceServerlessRateLimit(principal.userId, principal.clientId, "read");

  const now = new Date();
  const rows = await db
    .select({
      grantId: mcpCharacterGrant.id,
      scopes: mcpCharacterGrant.scopes,
      expiresAt: mcpCharacterGrant.expiresAt,
      lastUsedAt: mcpCharacterGrant.lastUsedAt,
      char: character,
    })
    .from(mcpCharacterGrant)
    .innerJoin(character, eq(character.id, mcpCharacterGrant.characterId))
    .where(
      and(
        eq(mcpCharacterGrant.userId, principal.userId),
        eq(mcpCharacterGrant.clientId, principal.clientId),
        eq(mcpCharacterGrant.resource, principal.resource),
        isNull(mcpCharacterGrant.revokedAt),
        gt(mcpCharacterGrant.expiresAt, now),
        eq(character.ownerId, principal.userId),
        isNull(character.deletedAt),
      ),
    )
    .orderBy(desc(character.updatedAt));

  return rows
    .filter((row) => {
      const effective = row.scopes.filter(
        (s) => principal.tokenScopes.has(s) && consentedScopes.has(s),
      );
      return effective.includes(requiredScope);
    })
    .map((row) => ({
      grantId: row.grantId,
      characterRow: row.char,
      scopes: row.scopes.filter(
        (s) => principal.tokenScopes.has(s) && consentedScopes.has(s),
      ),
      expiresAt: row.expiresAt.toISOString(),
      lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    }));
}

/**
 * Valida acesso a um personagem GLOBAL específico dentro de uma transação:
 * 1) Valida piloto + consentimento OAuth vigente (Tier 3) + escopo (token ∩ consent)
 * 2) Valida grant ativo (Tier 4) ANTES de consultar `character` — zero oráculo de existência/contexto
 * 3) Executa `beforeLoadTarget` opcional (ex.: trava Tier 6 `mcp_shop_cart_quote` antes de Tier 7 `character`)
 * 4) Consulta `character` (Tier 7) já filtrado por `ownerId === principal.userId` e não excluído
 * 5) Qualquer acesso sem grant, ID inexistente, ID de terceiro, sandbox ou ID de gm_hero recebe
 *    exatamente a mesma resposta uniforme (`403 GRANT_NOT_FOUND`).
 */
export async function requireAuthorizedGlobalCharacterGrantTx(
  tx: CopilotDbTx,
  principal: VerifiedMcpPrincipal,
  characterId: string,
  requiredScope: CharacterGlobalScope,
  kind: "read" | "write",
  options?: {
    beforeLoadTarget?: () => Promise<void>;
  },
): Promise<AuthorizedGlobalCharacterGrant> {
  // Tier 3: oauth_consent (FOR SHARE em escrita)
  const { consentedScopes } = await verifyUserAndPilotAccessTx(tx, principal, {
    lockShare: kind === "write",
  });

  if (!principal.tokenScopes.has(requiredScope) || !consentedScopes.has(requiredScope)) {
    throw new McpAuthzError(
      `Escopo insuficiente no token ou consentimento OAuth: requer "${requiredScope}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [requiredScope],
    );
  }

  if (isSandboxInstanceId(characterId)) {
    throw new McpAuthzError(UNIFORM_GLOBAL_CHARACTER_DENIED_MSG, "GRANT_NOT_FOUND", 403);
  }

  const now = new Date();
  // Tier 4: mcp_character_grant (sem consultar character ou gm_hero antes!)
  const grantQuery = tx
    .select({
      grantId: mcpCharacterGrant.id,
      scopes: mcpCharacterGrant.scopes,
      expiresAt: mcpCharacterGrant.expiresAt,
      lastUsedAt: mcpCharacterGrant.lastUsedAt,
    })
    .from(mcpCharacterGrant)
    .where(
      and(
        eq(mcpCharacterGrant.userId, principal.userId),
        eq(mcpCharacterGrant.clientId, principal.clientId),
        eq(mcpCharacterGrant.characterId, characterId),
        eq(mcpCharacterGrant.resource, principal.resource),
        isNull(mcpCharacterGrant.revokedAt),
        gt(mcpCharacterGrant.expiresAt, now),
      ),
    )
    .orderBy(desc(mcpCharacterGrant.createdAt))
    .limit(1);

  const [grantRow] = kind === "write" ? await grantQuery.for("update") : await grantQuery;

  if (!grantRow) {
    throw new McpAuthzError(UNIFORM_GLOBAL_CHARACTER_DENIED_MSG, "GRANT_NOT_FOUND", 403);
  }

  const effectiveScopes = grantRow.scopes.filter(
    (s) => principal.tokenScopes.has(s) && consentedScopes.has(s),
  );
  if (!effectiveScopes.includes(requiredScope)) {
    throw new McpAuthzError(
      `A autorização deste personagem global não inclui o escopo "${requiredScope}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [requiredScope],
    );
  }

  await enforceServerlessRateLimitTx(tx, principal.userId, principal.clientId, kind);

  // Permite travar Tier 6 (`mcp_shop_cart_quote`) antes de Tier 7 (`character`)
  if (options?.beforeLoadTarget) {
    await options.beforeLoadTarget();
  }

  // Tier 7: consulta `character` somente após autorização completa e filtrado pelo dono
  const charQuery = tx
    .select()
    .from(character)
    .where(
      and(
        eq(character.id, characterId),
        eq(character.ownerId, principal.userId),
        isNull(character.deletedAt),
      ),
    )
    .limit(1);
  const [charRow] = kind === "write" ? await charQuery.for("update") : await charQuery;

  if (!charRow || !ownsCharacter(charRow.ownerId, principal.userId)) {
    throw new McpAuthzError(UNIFORM_GLOBAL_CHARACTER_DENIED_MSG, "GRANT_NOT_FOUND", 403);
  }

  await tx
    .update(mcpCharacterGrant)
    .set({ lastUsedAt: now, updatedAt: now })
    .where(eq(mcpCharacterGrant.id, grantRow.grantId));

  return {
    grantId: grantRow.grantId,
    characterRow: charRow,
    scopes: effectiveScopes,
    expiresAt: grantRow.expiresAt.toISOString(),
    lastUsedAt: now.toISOString(),
  };
}

/**
 * Lista EXCLUSIVAMENTE os `gm_hero` autorizados para o `principal` via `mcp_campaign_hero_grant`:
 * - Exige interseção (token ∩ consentimento OAuth ∩ grant)
 * - `owner`: próprio `gm_hero` do principal em campanha onde é membro ativo
 * - `gm_authorized`: `gm_hero` de outro jogador em campanha onde o principal é Mestre ativo E existe
 *   `gm_hero_shop_permission` ativa emitida pelo dono real do herói (nunca via lease de combate).
 */
export async function listAuthorizedCampaignHeroesForPrincipal(
  principal: VerifiedMcpPrincipal,
  options?: { campaignId?: string; requiredScope?: CampaignHeroShopScope },
): Promise<
  Array<
    AuthorizedCampaignHeroGrant & {
      canWrite: boolean;
      hasActiveSession: boolean;
      hasActiveCombat: boolean;
    }
  >
> {
  const requiredScope = options?.requiredScope ?? "campaign:shop:read";
  const { consentedScopes } = await verifyUserAndPilotAccess(principal);
  if (!principal.tokenScopes.has(requiredScope) || !consentedScopes.has(requiredScope)) {
    throw new McpAuthzError(
      `Escopo insuficiente no token ou consentimento OAuth: requer "${requiredScope}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [requiredScope],
    );
  }
  await enforceServerlessRateLimit(principal.userId, principal.clientId, "read");

  const now = new Date();
  const rows = await db
    .select({
      grantId: mcpCampaignHeroGrant.id,
      accessMode: mcpCampaignHeroGrant.accessMode,
      scopes: mcpCampaignHeroGrant.scopes,
      expiresAt: mcpCampaignHeroGrant.expiresAt,
      lastUsedAt: mcpCampaignHeroGrant.lastUsedAt,
      camp: gmCampaign,
      hero: gmHero,
      memberRole: gmMember.role,
      memberStatus: gmMember.status,
    })
    .from(mcpCampaignHeroGrant)
    .innerJoin(gmCampaign, eq(gmCampaign.id, mcpCampaignHeroGrant.campaignId))
    .innerJoin(gmHero, eq(gmHero.id, mcpCampaignHeroGrant.heroId))
    .innerJoin(
      gmMember,
      and(
        eq(gmMember.campaignId, mcpCampaignHeroGrant.campaignId),
        eq(gmMember.userId, principal.userId),
        eq(gmMember.status, "active"),
      ),
    )
    .where(
      and(
        eq(mcpCampaignHeroGrant.userId, principal.userId),
        eq(mcpCampaignHeroGrant.clientId, principal.clientId),
        eq(mcpCampaignHeroGrant.resource, principal.resource),
        isNull(mcpCampaignHeroGrant.revokedAt),
        gt(mcpCampaignHeroGrant.expiresAt, now),
        eq(gmHero.campaignId, mcpCampaignHeroGrant.campaignId),
        eq(gmHero.status, "active"),
        isNull(gmHero.archivedAt),
        sql`EXISTS (SELECT 1 FROM ${gmMember} AS target_member WHERE target_member.campaign_id = ${gmHero.campaignId} AND target_member.user_id = ${gmHero.ownerId} AND target_member.status = 'active')`,
        ...(options?.campaignId
          ? [eq(mcpCampaignHeroGrant.campaignId, options.campaignId)]
          : []),
      ),
    )
    .orderBy(desc(gmHero.updatedAt));

  const heroIds = rows.map((r) => r.hero.id);
  const campaignIds = Array.from(new Set(rows.map((r) => r.camp.id)));

  const activePermissions =
    heroIds.length > 0
      ? await db
          .select()
          .from(gmHeroShopPermission)
          .where(
            and(
              inArray(gmHeroShopPermission.heroId, heroIds),
              isNull(gmHeroShopPermission.revokedAt),
              gt(gmHeroShopPermission.expiresAt, now),
            ),
          )
      : [];

  const permByCampaignHero = new Map(
    activePermissions.map((p) => [`${p.campaignId}:${p.heroId}:${p.ownerUserId}`, p]),
  );

  const openSessions =
    campaignIds.length > 0
      ? await db
          .select({
            campaignId: gmSession.campaignId,
            phase: gmSession.phase,
          })
          .from(gmSession)
          .where(
            and(
              inArray(gmSession.campaignId, campaignIds),
              inArray(gmSession.phase, ["scene", "combat", "paused"]),
            ),
          )
      : [];

  const sessionStateByCampaign = new Map<
    string,
    { hasActiveSession: boolean; hasActiveCombat: boolean }
  >();
  for (const s of openSessions) {
    const prev = sessionStateByCampaign.get(s.campaignId) ?? {
      hasActiveSession: false,
      hasActiveCombat: false,
    };
    prev.hasActiveSession = true;
    if (s.phase === "combat") prev.hasActiveCombat = true;
    sessionStateByCampaign.set(s.campaignId, prev);
  }

  const out: Array<
    AuthorizedCampaignHeroGrant & {
      canWrite: boolean;
      hasActiveSession: boolean;
      hasActiveCombat: boolean;
    }
  > = [];

  for (const row of rows) {
    if (row.camp.status === "archived") continue;
    const effectiveScopes = row.scopes.filter(
      (s): s is CampaignHeroShopScope =>
        isCampaignHeroShopScope(s) &&
        principal.tokenScopes.has(s) &&
        consentedScopes.has(s),
    );
    if (!effectiveScopes.includes(requiredScope)) continue;

    const isOwner = row.hero.ownerId === principal.userId;
    let actorRole: "owner" | "gm";
    let ownerMaxCartCp: number | null = null;
    let allowWritePerm = false;

    if (isOwner) {
      actorRole = "owner";
      allowWritePerm = true;
    } else {
      if (row.accessMode !== "gm_authorized" || row.memberRole !== "gm") {
        continue;
      }
      const perm = permByCampaignHero.get(
        `${row.camp.id}:${row.hero.id}:${row.hero.ownerId}`,
      );
      if (!perm || !perm.allowRead) continue;
      actorRole = "gm";
      allowWritePerm = perm.allowWrite;
      ownerMaxCartCp = perm.maxCartGp != null ? perm.maxCartGp * 100 : null;
    }

    const sessState = sessionStateByCampaign.get(row.camp.id) ?? {
      hasActiveSession: false,
      hasActiveCombat: false,
    };

    out.push({
      grantId: row.grantId,
      campaignRow: row.camp,
      heroRow: row.hero,
      actorRole,
      accessMode: row.accessMode,
      scopes: effectiveScopes,
      ownerMaxCartCp,
      expiresAt: row.expiresAt.toISOString(),
      lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
      canWrite:
        row.camp.status === "active" &&
        effectiveScopes.includes("campaign:shop:write") &&
        allowWritePerm &&
        !sessState.hasActiveSession &&
        !sessState.hasActiveCombat,
      hasActiveSession: sessState.hasActiveSession,
      hasActiveCombat: sessState.hasActiveCombat,
    });
  }

  return out;
}

/**
 * Valida acesso a um `gm_hero` específico em uma campanha DENTRO de uma transação:
 * 1) Tier 3: valida piloto + `oauth_consent` vigente + interseção (token ∩ consent)
 * 2) Tier 4: valida `mcp_campaign_hero_grant` ativo ANTES de consultar `gm_hero` (zero oráculo!)
 * 3) Valida `gm_member` ativo, `gm_campaign` ativa/não arquivada e (se `gm_authorized`) Tier 5 `gm_hero_shop_permission`
 * 4) Executa `beforeLoadTarget` opcional (Tier 6 `mcp_shop_cart_quote`) antes de Tier 7 `gm_hero`
 * 5) Tier 7: consulta `gm_hero` já filtrado pelo dono esperado (`ownerId = principal.userId` ou `permRow.ownerUserId`)
 * 6) Resposta uniforme (`403 GRANT_NOT_FOUND`) para ausência de grant, ID alheio, contexto cruzado ou papel/permissão revogados.
 */
export async function requireAuthorizedCampaignHeroGrantTx(
  tx: CopilotDbTx,
  principal: VerifiedMcpPrincipal,
  campaignId: string,
  heroId: string,
  requiredScope: CampaignHeroShopScope,
  kind: "read" | "write",
  options?: {
    beforeLoadTarget?: () => Promise<void>;
  },
): Promise<AuthorizedCampaignHeroGrant> {
  // Tier 3: oauth_consent
  const { consentedScopes } = await verifyUserAndPilotAccessTx(tx, principal, {
    lockShare: kind === "write",
  });

  if (!principal.tokenScopes.has(requiredScope) || !consentedScopes.has(requiredScope)) {
    throw new McpAuthzError(
      `Escopo insuficiente no token ou consentimento OAuth: requer "${requiredScope}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [requiredScope],
    );
  }

  if (isSandboxInstanceId(heroId)) {
    throw new McpAuthzError(UNIFORM_CAMPAIGN_HERO_DENIED_MSG, "GRANT_NOT_FOUND", 403);
  }

  const now = new Date();
  // Tier 4: mcp_campaign_hero_grant (sem consultar `character` ou `gm_hero` antes!)
  const grantQuery = tx
    .select({
      grantId: mcpCampaignHeroGrant.id,
      accessMode: mcpCampaignHeroGrant.accessMode,
      scopes: mcpCampaignHeroGrant.scopes,
      expiresAt: mcpCampaignHeroGrant.expiresAt,
      lastUsedAt: mcpCampaignHeroGrant.lastUsedAt,
    })
    .from(mcpCampaignHeroGrant)
    .where(
      and(
        eq(mcpCampaignHeroGrant.userId, principal.userId),
        eq(mcpCampaignHeroGrant.clientId, principal.clientId),
        eq(mcpCampaignHeroGrant.campaignId, campaignId),
        eq(mcpCampaignHeroGrant.heroId, heroId),
        eq(mcpCampaignHeroGrant.resource, principal.resource),
        isNull(mcpCampaignHeroGrant.revokedAt),
        gt(mcpCampaignHeroGrant.expiresAt, now),
      ),
    )
    .orderBy(desc(mcpCampaignHeroGrant.createdAt))
    .limit(1);

  const [grantRow] = kind === "write" ? await grantQuery.for("update") : await grantQuery;

  if (!grantRow) {
    throw new McpAuthzError(UNIFORM_CAMPAIGN_HERO_DENIED_MSG, "GRANT_NOT_FOUND", 403);
  }

  const effectiveScopes = grantRow.scopes.filter(
    (s): s is CampaignHeroShopScope =>
      isCampaignHeroShopScope(s) &&
      principal.tokenScopes.has(s) &&
      consentedScopes.has(s),
  );
  if (!effectiveScopes.includes(requiredScope)) {
    throw new McpAuthzError(
      `A autorização deste herói de campanha não inclui o escopo "${requiredScope}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [requiredScope],
    );
  }

  const memberQuery = tx
    .select({
      role: gmMember.role,
      status: gmMember.status,
    })
    .from(gmMember)
    .where(
      and(eq(gmMember.campaignId, campaignId), eq(gmMember.userId, principal.userId)),
    )
    .limit(1);
  const [memberRow] = kind === "write" ? await memberQuery.for("share") : await memberQuery;

  if (!memberRow || memberRow.status !== "active") {
    throw new McpAuthzError(UNIFORM_CAMPAIGN_HERO_DENIED_MSG, "GRANT_NOT_FOUND", 403);
  }

  const [campaignRow] = await tx
    .select()
    .from(gmCampaign)
    .where(eq(gmCampaign.id, campaignId))
    .limit(1);
  if (!campaignRow || campaignRow.status === "archived") {
    throw new McpAuthzError(UNIFORM_CAMPAIGN_HERO_DENIED_MSG, "GRANT_NOT_FOUND", 403);
  }
  if (kind === "write" && campaignRow.status !== "active") {
    throw new GmCampaignError(
      "Operações de loja via MCP em heróis de campanha exigem campanha ativa.",
      403,
    );
  }

  // Tier 5: valida permissão explícita do dono ANTES de consultar `gm_hero` quando `gm_authorized`
  let expectedOwnerUserId: string;
  let actorRole: "owner" | "gm";
  let ownerMaxCartCp: number | null = null;

  if (grantRow.accessMode === "owner") {
    expectedOwnerUserId = principal.userId;
    actorRole = "owner";
  } else {
    if (memberRow.role !== "gm") {
      throw new McpAuthzError(UNIFORM_CAMPAIGN_HERO_DENIED_MSG, "GRANT_NOT_FOUND", 403);
    }

    const permQuery = tx
      .select()
      .from(gmHeroShopPermission)
      .where(
        and(
          eq(gmHeroShopPermission.campaignId, campaignId),
          eq(gmHeroShopPermission.heroId, heroId),
          isNull(gmHeroShopPermission.revokedAt),
          gt(gmHeroShopPermission.expiresAt, now),
        ),
      )
      .orderBy(gmHeroShopPermission.id)
      .limit(1);
    const [permRow] = kind === "write" ? await permQuery.for("share") : await permQuery;

    if (!permRow) {
      throw new McpAuthzError(UNIFORM_CAMPAIGN_HERO_DENIED_MSG, "GRANT_NOT_FOUND", 403);
    }
    if (requiredScope === "campaign:shop:read" && !permRow.allowRead) {
      throw new McpAuthzError(UNIFORM_CAMPAIGN_HERO_DENIED_MSG, "GRANT_NOT_FOUND", 403);
    }
    if (requiredScope === "campaign:shop:write" && !permRow.allowWrite) {
      throw new McpAuthzError(UNIFORM_CAMPAIGN_HERO_DENIED_MSG, "GRANT_NOT_FOUND", 403);
    }
    expectedOwnerUserId = permRow.ownerUserId;
    actorRole = permRow.ownerUserId === principal.userId ? "owner" : "gm";
    ownerMaxCartCp = permRow.maxCartGp != null ? permRow.maxCartGp * 100 : null;
  }

  await enforceServerlessRateLimitTx(tx, principal.userId, principal.clientId, kind);

  // Permite travar Tier 6 (`mcp_shop_cart_quote`) antes de Tier 7 (`gm_hero`)
  if (options?.beforeLoadTarget) {
    await options.beforeLoadTarget();
  }

  // Tier 7: consulta `gm_hero` somente após validação integral e já filtrado por `ownerId` esperado
  const heroQuery = tx
    .select()
    .from(gmHero)
    .where(
      and(
        eq(gmHero.id, heroId),
        eq(gmHero.campaignId, campaignId),
        eq(gmHero.ownerId, expectedOwnerUserId),
        eq(gmHero.status, "active"),
        isNull(gmHero.archivedAt),
        sql`EXISTS (SELECT 1 FROM ${gmMember} AS target_member WHERE target_member.campaign_id = ${gmHero.campaignId} AND target_member.user_id = ${gmHero.ownerId} AND target_member.status = 'active')`,
      ),
    )
    .limit(1);
  const [heroRow] = kind === "write" ? await heroQuery.for("update") : await heroQuery;
  if (!heroRow) {
    throw new McpAuthzError(UNIFORM_CAMPAIGN_HERO_DENIED_MSG, "GRANT_NOT_FOUND", 403);
  }

  await tx
    .update(mcpCampaignHeroGrant)
    .set({ lastUsedAt: now, updatedAt: now })
    .where(eq(mcpCampaignHeroGrant.id, grantRow.grantId));

  return {
    grantId: grantRow.grantId,
    campaignRow,
    heroRow,
    actorRole,
    accessMode: grantRow.accessMode,
    scopes: effectiveScopes,
    ownerMaxCartCp,
    expiresAt: grantRow.expiresAt.toISOString(),
    lastUsedAt: now.toISOString(),
  };
}

// =========================================================================
// Gestão via UI web autenticada (/mesa/conexoes-ia e /consentir)
// =========================================================================

export async function saveUserGlobalCharacterGrants(input: {
  userId: string;
  email?: string | null;
  clientId: string;
  characterIds: string[];
  scopes: string[];
  ttlDays?: number;
  origin?: string | null;
  requireActiveConsentScopes?: boolean;
}): Promise<{
  grants: Array<{
    id: string;
    characterId: string;
    scopes: CharacterGlobalScope[];
    expiresAt: string;
  }>;
}> {
  if (!isMcpEnabled()) {
    throw new GmCampaignError("Copiloto MCP está desligado neste ambiente.", 503);
  }
  if (!isMcpAllowedForUser(input.userId, input.email)) {
    throw new GmCampaignError("Copiloto MCP indisponível para esta conta.", 403);
  }

  const normalizedScopes = normalizeCharacterGlobalScopes(input.scopes);
  if (normalizedScopes.length === 0) {
    throw new GmCampaignError("Selecione ao menos um escopo válido de personagem global.", 400);
  }
  const uniqueCharIds = Array.from(new Set(input.characterIds)).sort();
  if (uniqueCharIds.length === 0) {
    throw new GmCampaignError("Selecione ao menos um personagem global para autorizar.", 400);
  }

  const ttlDays = Math.max(1, Math.min(90, Math.floor(input.ttlDays ?? 30)));
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  const resource = getMcpResourceUrl();
  const correlationId = randomUUID();

  return db.transaction(async (tx) => {
    // Tier 1 -> Tier 2 (ordenado lexicograficamente)
    await lockMcpPrincipalClientTx(tx, input.userId, input.clientId);
    await lockEconomyTargetsTx(
      tx,
      uniqueCharIds.map((characterId) => ({ kind: "global" as const, characterId })),
    );

    const [clientRow] = await tx
      .select({
        clientId: oauthClient.clientId,
        name: oauthClient.name,
        disabled: oauthClient.disabled,
      })
      .from(oauthClient)
      .where(eq(oauthClient.clientId, input.clientId));

    if (!clientRow || clientRow.disabled) {
      throw new GmCampaignError("Cliente OAuth não encontrado ou desabilitado.", 404);
    }

    // Tier 3: verifica consentimento vigente sob lock quando chamado fora do fluxo /consent
    if (input.requireActiveConsentScopes) {
      const [consentRow] = await tx
        .select({ scopes: oauthConsent.scopes })
        .from(oauthConsent)
        .where(
          and(
            eq(oauthConsent.userId, input.userId),
            eq(oauthConsent.clientId, input.clientId),
          ),
        )
        .for("share");
      if (!consentRow) {
        throw new GmCampaignError(
          "Esta conexão OAuth não está ativa. Conecte novamente pelo assistente.",
          409,
        );
      }
      const consentedSet = new Set(consentRow.scopes ?? []);
      const unconsented = normalizedScopes.filter((s) => !consentedSet.has(s));
      if (unconsented.length > 0) {
        throw new GmCampaignError(
          `Novo escopo (${unconsented.join(", ")}) exige novo consentimento OAuth pelo assistente.`,
          403,
        );
      }
    }

    const ownedRows = await tx
      .select({ id: character.id })
      .from(character)
      .where(
        and(
          eq(character.ownerId, input.userId),
          isNull(character.deletedAt),
          inArray(character.id, uniqueCharIds),
        ),
      );

    if (ownedRows.length !== uniqueCharIds.length) {
      throw new GmCampaignError(
        "Um ou mais personagens globais selecionados não estão disponíveis para sua conta.",
        403,
      );
    }

    const clientName = clientRow.name?.trim() || clientRow.clientId;
    const saved: Array<{
      id: string;
      characterId: string;
      scopes: CharacterGlobalScope[];
      expiresAt: string;
    }> = [];

    for (const characterId of uniqueCharIds) {
      // Tier 4: revoga grant anterior do mesmo alvo
      await tx
        .update(mcpCharacterGrant)
        .set({ revokedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpCharacterGrant.userId, input.userId),
            eq(mcpCharacterGrant.clientId, input.clientId),
            eq(mcpCharacterGrant.characterId, characterId),
            eq(mcpCharacterGrant.resource, resource),
            isNull(mcpCharacterGrant.revokedAt),
          ),
        );

      const id = randomUUID();
      await tx.insert(mcpCharacterGrant).values({
        id,
        userId: input.userId,
        clientId: input.clientId,
        clientName,
        characterId,
        resource,
        scopes: normalizedScopes,
        expiresAt,
        revokedAt: null,
        lastUsedAt: null,
        createdAt: now,
        updatedAt: now,
      });

      // Tier 6: se o novo grant removeu escrita de loja ou grimório, cancela cotações abertas correspondentes
      if (!normalizedScopes.includes("character:shop:write")) {
        await tx
          .update(mcpShopCartQuote)
          .set({ status: "rejected", rejectedAt: now, updatedAt: now })
          .where(
            and(
              eq(mcpShopCartQuote.userId, input.userId),
              eq(mcpShopCartQuote.clientId, input.clientId),
              eq(mcpShopCartQuote.contextType, "global"),
              eq(mcpShopCartQuote.characterId, characterId),
              inArray(mcpShopCartQuote.status, ["pending_approval", "approved"]),
            ),
          );
      }
      if (!normalizedScopes.includes("character:grimoire:write")) {
        await tx
          .update(mcpGrimoireQuote)
          .set({ status: "rejected", rejectedAt: now, updatedAt: now })
          .where(
            and(
              eq(mcpGrimoireQuote.userId, input.userId),
              eq(mcpGrimoireQuote.clientId, input.clientId),
              eq(mcpGrimoireQuote.contextType, "global"),
              eq(mcpGrimoireQuote.characterId, characterId),
              inArray(mcpGrimoireQuote.status, ["pending_approval", "approved"]),
            ),
          );
      }

      await tx.insert(gmCopilotAuditLog).values({
        id: randomUUID(),
        correlationId,
        userId: input.userId,
        clientId: input.clientId,
        campaignId: null,
        action: "character_grant.authorized",
        origin: sanitizeOriginForAudit(input.origin),
        resourceId: characterId,
        outcome: "ok",
        errorCode: null,
      });

      saved.push({
        id,
        characterId,
        scopes: normalizedScopes,
        expiresAt: expiresAt.toISOString(),
      });
    }

    return { grants: saved };
  });
}

export async function saveUserCampaignHeroGrants(input: {
  userId: string;
  email?: string | null;
  clientId: string;
  targets: Array<{ campaignId: string; heroId: string }>;
  scopes: string[];
  ttlDays?: number;
  origin?: string | null;
  requireActiveConsentScopes?: boolean;
}): Promise<{
  grants: Array<{
    id: string;
    campaignId: string;
    heroId: string;
    accessMode: McpCampaignHeroAccessMode;
    scopes: CampaignHeroScope[];
    expiresAt: string;
  }>;
}> {
  if (!isMcpEnabled()) {
    throw new GmCampaignError("Copiloto MCP está desligado neste ambiente.", 503);
  }
  if (!isMcpAllowedForUser(input.userId, input.email)) {
    throw new GmCampaignError("Copiloto MCP indisponível para esta conta.", 403);
  }

  const normalizedScopes = normalizeCampaignHeroScopes(input.scopes);
  if (normalizedScopes.length === 0) {
    throw new GmCampaignError(
      "Selecione ao menos um escopo válido de herói de campanha.",
      400,
    );
  }
  const wantsShopScope = normalizedScopes.some(isCampaignHeroShopScope);
  const wantsGrimoireScope = normalizedScopes.some(isCampaignHeroGrimoireScope);

  const deduped = new Map<string, { campaignId: string; heroId: string }>();
  for (const t of input.targets) {
    deduped.set(`${t.campaignId}:${t.heroId}`, t);
  }
  const uniqueTargets = Array.from(deduped.values()).sort((a, b) =>
    `${a.campaignId}:${a.heroId}`.localeCompare(`${b.campaignId}:${b.heroId}`),
  );
  if (uniqueTargets.length === 0) {
    throw new GmCampaignError("Selecione ao menos um herói de campanha para autorizar.", 400);
  }

  const ttlDays = Math.max(1, Math.min(90, Math.floor(input.ttlDays ?? 30)));
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  const resource = getMcpResourceUrl();
  const correlationId = randomUUID();

  return db.transaction(async (tx) => {
    // Tier 1 -> Tier 2 (ordenado lexicograficamente)
    await lockMcpPrincipalClientTx(tx, input.userId, input.clientId);
    await lockEconomyTargetsTx(
      tx,
      uniqueTargets.map((t) => ({ kind: "gm_campaign" as const, campaignId: t.campaignId })),
    );

    const [clientRow] = await tx
      .select({
        clientId: oauthClient.clientId,
        name: oauthClient.name,
        disabled: oauthClient.disabled,
      })
      .from(oauthClient)
      .where(eq(oauthClient.clientId, input.clientId));

    if (!clientRow || clientRow.disabled) {
      throw new GmCampaignError("Cliente OAuth não encontrado ou desabilitado.", 404);
    }

    // Tier 3: verifica consentimento vigente sob lock quando chamado fora do fluxo /consent
    if (input.requireActiveConsentScopes) {
      const [consentRow] = await tx
        .select({ scopes: oauthConsent.scopes })
        .from(oauthConsent)
        .where(
          and(
            eq(oauthConsent.userId, input.userId),
            eq(oauthConsent.clientId, input.clientId),
          ),
        )
        .for("share");
      if (!consentRow) {
        throw new GmCampaignError(
          "Esta conexão OAuth não está ativa. Conecte novamente pelo assistente.",
          409,
        );
      }
      const consentedSet = new Set(consentRow.scopes ?? []);
      const unconsented = normalizedScopes.filter((s) => !consentedSet.has(s));
      if (unconsented.length > 0) {
        throw new GmCampaignError(
          `Novo escopo (${unconsented.join(", ")}) exige novo consentimento OAuth pelo assistente.`,
          403,
        );
      }
    }

    const clientName = clientRow.name?.trim() || clientRow.clientId;
    const saved: Array<{
      id: string;
      campaignId: string;
      heroId: string;
      accessMode: McpCampaignHeroAccessMode;
      scopes: CampaignHeroScope[];
      expiresAt: string;
    }> = [];

    const uniformSaveDenied =
      "Um ou mais heróis de campanha selecionados não estão disponíveis ou autorizados para sua conta.";

    for (const target of uniqueTargets) {
      // Valida papel na campanha ANTES de consultar `gm_hero` (zero exposição de fichas alheias)
      const [member] = await tx
        .select({ role: gmMember.role, status: gmMember.status })
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, target.campaignId),
            eq(gmMember.userId, input.userId),
            eq(gmMember.status, "active"),
          ),
        );
      if (!member) {
        throw new GmCampaignError(uniformSaveDenied, 403);
      }

      const [camp] = await tx
        .select({ id: gmCampaign.id, status: gmCampaign.status })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, target.campaignId));
      if (!camp || camp.status === "archived") {
        throw new GmCampaignError(uniformSaveDenied, 403);
      }

      // Verifica se o herói pertence ao próprio usuário OU possui permissão explícita ao GM
      const [ownHero] = await tx
        .select({ id: gmHero.id })
        .from(gmHero)
        .where(
          and(
            eq(gmHero.id, target.heroId),
            eq(gmHero.campaignId, target.campaignId),
            eq(gmHero.ownerId, input.userId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        );

      let accessMode: McpCampaignHeroAccessMode;
      if (ownHero) {
        accessMode = "owner";
      } else {
        if (member.role !== "gm") {
          throw new GmCampaignError(uniformSaveDenied, 403);
        }
        let expectedPermOwnerId: string | null = null;
        if (wantsShopScope) {
          const [shopPerm] = await tx
            .select()
            .from(gmHeroShopPermission)
            .where(
              and(
                eq(gmHeroShopPermission.campaignId, target.campaignId),
                eq(gmHeroShopPermission.heroId, target.heroId),
                isNull(gmHeroShopPermission.revokedAt),
                gt(gmHeroShopPermission.expiresAt, now),
              ),
            )
            .orderBy(gmHeroShopPermission.id)
            .limit(1);

          if (!shopPerm || !shopPerm.allowRead) {
            throw new GmCampaignError(uniformSaveDenied, 403);
          }
          if (normalizedScopes.includes("campaign:shop:write") && !shopPerm.allowWrite) {
            throw new GmCampaignError(uniformSaveDenied, 403);
          }
          expectedPermOwnerId = shopPerm.ownerUserId;
        }
        if (wantsGrimoireScope) {
          const [grimoirePerm] = await tx
            .select()
            .from(gmHeroGrimoirePermission)
            .where(
              and(
                eq(gmHeroGrimoirePermission.campaignId, target.campaignId),
                eq(gmHeroGrimoirePermission.heroId, target.heroId),
                isNull(gmHeroGrimoirePermission.revokedAt),
                gt(gmHeroGrimoirePermission.expiresAt, now),
              ),
            )
            .orderBy(gmHeroGrimoirePermission.id)
            .limit(1);

          if (!grimoirePerm || !grimoirePerm.allowRead) {
            throw new GmCampaignError(uniformSaveDenied, 403);
          }
          if (normalizedScopes.includes("campaign:grimoire:write") && !grimoirePerm.allowWrite) {
            throw new GmCampaignError(uniformSaveDenied, 403);
          }
          if (expectedPermOwnerId && expectedPermOwnerId !== grimoirePerm.ownerUserId) {
            throw new GmCampaignError(uniformSaveDenied, 403);
          }
          expectedPermOwnerId = grimoirePerm.ownerUserId;
        }
        if (!expectedPermOwnerId) {
          throw new GmCampaignError(uniformSaveDenied, 403);
        }
        const [permittedHero] = await tx
          .select({ id: gmHero.id })
          .from(gmHero)
          .where(
            and(
              eq(gmHero.id, target.heroId),
              eq(gmHero.campaignId, target.campaignId),
              eq(gmHero.ownerId, expectedPermOwnerId),
              eq(gmHero.status, "active"),
              isNull(gmHero.archivedAt),
              sql`EXISTS (SELECT 1 FROM ${gmMember} AS target_member WHERE target_member.campaign_id = ${gmHero.campaignId} AND target_member.user_id = ${gmHero.ownerId} AND target_member.status = 'active')`,
            ),
          );
        if (!permittedHero) {
          throw new GmCampaignError(uniformSaveDenied, 403);
        }
        accessMode = "gm_authorized";
      }

      // Tier 4: revoga grant anterior e grava novo
      await tx
        .update(mcpCampaignHeroGrant)
        .set({ revokedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpCampaignHeroGrant.userId, input.userId),
            eq(mcpCampaignHeroGrant.clientId, input.clientId),
            eq(mcpCampaignHeroGrant.campaignId, target.campaignId),
            eq(mcpCampaignHeroGrant.heroId, target.heroId),
            eq(mcpCampaignHeroGrant.resource, resource),
            isNull(mcpCampaignHeroGrant.revokedAt),
          ),
        );

      const id = randomUUID();
      await tx.insert(mcpCampaignHeroGrant).values({
        id,
        userId: input.userId,
        clientId: input.clientId,
        clientName,
        campaignId: target.campaignId,
        heroId: target.heroId,
        accessMode,
        resource,
        scopes: normalizedScopes,
        expiresAt,
        revokedAt: null,
        lastUsedAt: null,
        createdAt: now,
        updatedAt: now,
      });

      // Tier 6: se o novo grant removeu escrita de loja ou grimório, cancela cotações abertas deste herói
      if (!normalizedScopes.includes("campaign:shop:write")) {
        await tx
          .update(mcpShopCartQuote)
          .set({ status: "rejected", rejectedAt: now, updatedAt: now })
          .where(
            and(
              eq(mcpShopCartQuote.userId, input.userId),
              eq(mcpShopCartQuote.clientId, input.clientId),
              eq(mcpShopCartQuote.contextType, "gm_hero"),
              eq(mcpShopCartQuote.campaignId, target.campaignId),
              eq(mcpShopCartQuote.characterId, target.heroId),
              inArray(mcpShopCartQuote.status, ["pending_approval", "approved"]),
            ),
          );
      }
      if (!normalizedScopes.includes("campaign:grimoire:write")) {
        await tx
          .update(mcpGrimoireQuote)
          .set({ status: "rejected", rejectedAt: now, updatedAt: now })
          .where(
            and(
              eq(mcpGrimoireQuote.userId, input.userId),
              eq(mcpGrimoireQuote.clientId, input.clientId),
              eq(mcpGrimoireQuote.contextType, "gm_hero"),
              eq(mcpGrimoireQuote.campaignId, target.campaignId),
              eq(mcpGrimoireQuote.characterId, target.heroId),
              inArray(mcpGrimoireQuote.status, ["pending_approval", "approved"]),
            ),
          );
      }

      await tx.insert(gmCopilotAuditLog).values({
        id: randomUUID(),
        correlationId,
        userId: input.userId,
        clientId: input.clientId,
        campaignId: target.campaignId,
        action: "campaign_hero_grant.authorized",
        origin: sanitizeOriginForAudit(input.origin),
        resourceId: target.heroId,
        outcome: "ok",
        errorCode: null,
      });

      saved.push({
        id,
        campaignId: target.campaignId,
        heroId: target.heroId,
        accessMode,
        scopes: normalizedScopes,
        expiresAt: expiresAt.toISOString(),
      });
    }

    return { grants: saved };
  });
}

export async function revokeSingleCharacterGrant(
  userId: string,
  grantId: string,
  origin?: string | null,
): Promise<{ ok: true; grantId: string; revokedAt: string }> {
  const now = new Date();
  const correlationId = randomUUID();

  return db.transaction(async (tx) => {
    // Leitura sem lock apenas para obter chaves imutáveis de roteamento (Tier 1 -> Tier 2)
    const [peek] = await tx
      .select({
        clientId: mcpCharacterGrant.clientId,
        characterId: mcpCharacterGrant.characterId,
      })
      .from(mcpCharacterGrant)
      .where(and(eq(mcpCharacterGrant.id, grantId), eq(mcpCharacterGrant.userId, userId)));
    if (!peek) {
      throw new GmCampaignError("Autorização de personagem global não encontrada.", 404);
    }

    // Ordem unificada: Tier 1 -> Tier 2 -> Tier 4 (grant) -> Tier 6 (quotes)
    await lockMcpPrincipalClientTx(tx, userId, peek.clientId);
    await lockGlobalCharacterTx(tx, peek.characterId);

    const [existing] = await tx
      .select()
      .from(mcpCharacterGrant)
      .where(and(eq(mcpCharacterGrant.id, grantId), eq(mcpCharacterGrant.userId, userId)))
      .for("update");
    if (!existing) {
      throw new GmCampaignError("Autorização de personagem global não encontrada.", 404);
    }

    if (!existing.revokedAt) {
      await tx
        .update(mcpCharacterGrant)
        .set({ revokedAt: now, updatedAt: now })
        .where(eq(mcpCharacterGrant.id, grantId));

      await tx
        .update(mcpShopCartQuote)
        .set({ status: "rejected", rejectedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpShopCartQuote.userId, userId),
            eq(mcpShopCartQuote.clientId, existing.clientId),
            eq(mcpShopCartQuote.contextType, "global"),
            eq(mcpShopCartQuote.characterId, existing.characterId),
            inArray(mcpShopCartQuote.status, ["pending_approval", "approved"]),
          ),
        );

      await tx
        .update(mcpGrimoireQuote)
        .set({ status: "rejected", rejectedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpGrimoireQuote.userId, userId),
            eq(mcpGrimoireQuote.clientId, existing.clientId),
            eq(mcpGrimoireQuote.contextType, "global"),
            eq(mcpGrimoireQuote.characterId, existing.characterId),
            inArray(mcpGrimoireQuote.status, ["pending_approval", "approved"]),
          ),
        );

      await tx.insert(gmCopilotAuditLog).values({
        id: randomUUID(),
        correlationId,
        userId,
        clientId: existing.clientId,
        campaignId: null,
        action: "character_grant.revoked",
        origin: sanitizeOriginForAudit(origin),
        resourceId: existing.characterId,
        outcome: "ok",
        errorCode: null,
      });
    }

    return {
      ok: true as const,
      grantId,
      revokedAt: (existing.revokedAt ?? now).toISOString(),
    };
  });
}

export async function revokeSingleCampaignHeroGrant(
  userId: string,
  grantId: string,
  origin?: string | null,
): Promise<{ ok: true; grantId: string; revokedAt: string }> {
  const now = new Date();
  const correlationId = randomUUID();

  return db.transaction(async (tx) => {
    const [peek] = await tx
      .select({
        clientId: mcpCampaignHeroGrant.clientId,
        campaignId: mcpCampaignHeroGrant.campaignId,
      })
      .from(mcpCampaignHeroGrant)
      .where(
        and(eq(mcpCampaignHeroGrant.id, grantId), eq(mcpCampaignHeroGrant.userId, userId)),
      );
    if (!peek) {
      throw new GmCampaignError("Autorização de herói de campanha não encontrada.", 404);
    }

    // Ordem unificada: Tier 1 -> Tier 2 -> Tier 4 (grant) -> Tier 6 (quotes)
    await lockMcpPrincipalClientTx(tx, userId, peek.clientId);
    await lockGmCampaignEconomyTx(tx, peek.campaignId);

    const [existing] = await tx
      .select()
      .from(mcpCampaignHeroGrant)
      .where(
        and(eq(mcpCampaignHeroGrant.id, grantId), eq(mcpCampaignHeroGrant.userId, userId)),
      )
      .for("update");
    if (!existing) {
      throw new GmCampaignError("Autorização de herói de campanha não encontrada.", 404);
    }

    if (!existing.revokedAt) {
      await tx
        .update(mcpCampaignHeroGrant)
        .set({ revokedAt: now, updatedAt: now })
        .where(eq(mcpCampaignHeroGrant.id, grantId));

      await tx
        .update(mcpShopCartQuote)
        .set({ status: "rejected", rejectedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpShopCartQuote.userId, userId),
            eq(mcpShopCartQuote.clientId, existing.clientId),
            eq(mcpShopCartQuote.contextType, "gm_hero"),
            eq(mcpShopCartQuote.characterId, existing.heroId),
            eq(mcpShopCartQuote.campaignId, existing.campaignId),
            inArray(mcpShopCartQuote.status, ["pending_approval", "approved"]),
          ),
        );

      await tx
        .update(mcpGrimoireQuote)
        .set({ status: "rejected", rejectedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpGrimoireQuote.userId, userId),
            eq(mcpGrimoireQuote.clientId, existing.clientId),
            eq(mcpGrimoireQuote.contextType, "gm_hero"),
            eq(mcpGrimoireQuote.characterId, existing.heroId),
            eq(mcpGrimoireQuote.campaignId, existing.campaignId),
            inArray(mcpGrimoireQuote.status, ["pending_approval", "approved"]),
          ),
        );

      await tx.insert(gmCopilotAuditLog).values({
        id: randomUUID(),
        correlationId,
        userId,
        clientId: existing.clientId,
        campaignId: existing.campaignId,
        action: "campaign_hero_grant.revoked",
        origin: sanitizeOriginForAudit(origin),
        resourceId: existing.heroId,
        outcome: "ok",
        errorCode: null,
      });
    }

    return {
      ok: true as const,
      grantId,
      revokedAt: (existing.revokedAt ?? now).toISOString(),
    };
  });
}

/**
 * Permite que o DONO de um `gm_hero` conceda (ou atualize) permissão explícita para o Mestre
 * da campanha ler e/ou operar loja/equipamento daquela ficha via MCP.
 * Ordem unificada: Tier 2 (`gm_campaign`) -> Tier 4 (`mcp_campaign_hero_grant`) ->
 * Tier 5 (`gm_hero_shop_permission`) -> Tier 6 (`mcp_shop_cart_quote`) -> Tier 7 (`gm_hero`).
 */
export async function upsertGmHeroShopPermission(input: {
  ownerUserId: string;
  campaignId: string;
  heroId: string;
  allowRead: boolean;
  allowWrite: boolean;
  maxCartGp?: number | null;
  ttlDays?: number;
  origin?: string | null;
}): Promise<{
  id: string;
  campaignId: string;
  heroId: string;
  allowRead: boolean;
  allowWrite: boolean;
  maxCartGp: number | null;
  expiresAt: string;
}> {
  const ttlDays = Math.max(1, Math.min(90, Math.floor(input.ttlDays ?? 30)));
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  const correlationId = randomUUID();
  const effectiveRead = Boolean(input.allowRead || input.allowWrite);
  const effectiveWrite = Boolean(input.allowWrite);
  const maxCartGp =
    input.maxCartGp !== undefined && input.maxCartGp !== null
      ? Math.max(0, Math.floor(input.maxCartGp))
      : null;

  return db.transaction(async (tx) => {
    // Tier 2: serializa toda economia/permissões da campanha
    await lockGmCampaignEconomyTx(tx, input.campaignId);

    const [member] = await tx
      .select({ status: gmMember.status })
      .from(gmMember)
      .where(
        and(
          eq(gmMember.campaignId, input.campaignId),
          eq(gmMember.userId, input.ownerUserId),
          eq(gmMember.status, "active"),
        ),
      );
    if (!member) {
      throw new GmCampaignError(
        "Herói de campanha não disponível para concessão de permissão por esta conta.",
        403,
      );
    }

    // Verificação sem lock de propriedade (já serializada sob Tier 2; mantém Tier 4 -> 5 -> 6 -> 7)
    const [heroOwnerCheck] = await tx
      .select({ id: gmHero.id })
      .from(gmHero)
      .where(
        and(
          eq(gmHero.id, input.heroId),
          eq(gmHero.campaignId, input.campaignId),
          eq(gmHero.ownerId, input.ownerUserId),
          eq(gmHero.status, "active"),
          isNull(gmHero.archivedAt),
        ),
      );
    if (!heroOwnerCheck) {
      throw new GmCampaignError(
        "Herói de campanha não disponível para concessão de permissão por esta conta.",
        403,
      );
    }

    // Tier 4: se dono rebaixou escrita (`allowWrite=false`), remove escopo write dos grants gm_authorized
    if (!effectiveWrite) {
      const gmGrants = await tx
        .select({ id: mcpCampaignHeroGrant.id, scopes: mcpCampaignHeroGrant.scopes })
        .from(mcpCampaignHeroGrant)
        .where(
          and(
            eq(mcpCampaignHeroGrant.campaignId, input.campaignId),
            eq(mcpCampaignHeroGrant.heroId, input.heroId),
            eq(mcpCampaignHeroGrant.accessMode, "gm_authorized"),
            isNull(mcpCampaignHeroGrant.revokedAt),
          ),
        )
        .orderBy(mcpCampaignHeroGrant.id)
        .for("update");
      for (const g of gmGrants) {
        const nextScopes = effectiveRead
          ? g.scopes.filter((s) => s !== "campaign:shop:write")
          : g.scopes.filter((s) => !isCampaignHeroShopScope(s));
        if (nextScopes.length === 0) {
          await tx
            .update(mcpCampaignHeroGrant)
            .set({ revokedAt: now, updatedAt: now })
            .where(eq(mcpCampaignHeroGrant.id, g.id));
        } else if (nextScopes.length !== g.scopes.length) {
          await tx
            .update(mcpCampaignHeroGrant)
            .set({ scopes: nextScopes, updatedAt: now })
            .where(eq(mcpCampaignHeroGrant.id, g.id));
        }
      }
    }

    // Tier 5: revoga permissão anterior e insere nova
    await tx
      .update(gmHeroShopPermission)
      .set({ revokedAt: now, updatedAt: now })
      .where(
        and(
          eq(gmHeroShopPermission.campaignId, input.campaignId),
          eq(gmHeroShopPermission.heroId, input.heroId),
          eq(gmHeroShopPermission.ownerUserId, input.ownerUserId),
          isNull(gmHeroShopPermission.revokedAt),
        ),
      );

    const id = randomUUID();
    await tx.insert(gmHeroShopPermission).values({
      id,
      campaignId: input.campaignId,
      heroId: input.heroId,
      ownerUserId: input.ownerUserId,
      allowRead: effectiveRead,
      allowWrite: effectiveWrite,
      maxCartGp,
      expiresAt,
      revokedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    // Tier 6: sincroniza cotações abertas de GM caso escrita tenha sido removida ou teto reduzido
    if (!effectiveWrite) {
      await tx
        .update(mcpShopCartQuote)
        .set({ status: "rejected", rejectedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpShopCartQuote.contextType, "gm_hero"),
            eq(mcpShopCartQuote.campaignId, input.campaignId),
            eq(mcpShopCartQuote.characterId, input.heroId),
            eq(mcpShopCartQuote.actorRole, "gm"),
            inArray(mcpShopCartQuote.status, ["pending_approval", "approved"]),
          ),
        );
    } else if (maxCartGp !== null) {
      const openGmQuotes = await tx
        .select({ id: mcpShopCartQuote.id, summaryJson: mcpShopCartQuote.summaryJson })
        .from(mcpShopCartQuote)
        .where(
          and(
            eq(mcpShopCartQuote.contextType, "gm_hero"),
            eq(mcpShopCartQuote.campaignId, input.campaignId),
            eq(mcpShopCartQuote.characterId, input.heroId),
            eq(mcpShopCartQuote.actorRole, "gm"),
            inArray(mcpShopCartQuote.status, ["pending_approval", "approved"]),
          ),
        )
        .orderBy(mcpShopCartQuote.id)
        .for("update");
      const maxCp = maxCartGp * 100;
      for (const q of openGmQuotes) {
        const grossSpendCp = Number(
          (q.summaryJson as { grossSpendCp?: number }).grossSpendCp ?? 0,
        );
        if (grossSpendCp > maxCp) {
          await tx
            .update(mcpShopCartQuote)
            .set({ status: "stale", updatedAt: now })
            .where(eq(mcpShopCartQuote.id, q.id));
        }
      }
    }

    await tx.insert(gmCopilotAuditLog).values({
      id: randomUUID(),
      correlationId,
      userId: input.ownerUserId,
      clientId: "dvinte-web-owner",
      campaignId: input.campaignId,
      action: "hero_shop_permission.granted",
      origin: sanitizeOriginForAudit(input.origin),
      resourceId: input.heroId,
      outcome: "ok",
      errorCode: null,
    });

    return {
      id,
      campaignId: input.campaignId,
      heroId: input.heroId,
      allowRead: effectiveRead,
      allowWrite: effectiveWrite,
      maxCartGp,
      expiresAt: expiresAt.toISOString(),
    };
  });
}

export async function revokeGmHeroShopPermission(input: {
  ownerUserId: string;
  permissionId: string;
  origin?: string | null;
}): Promise<{ ok: true; permissionId: string; revokedAt: string }> {
  const now = new Date();
  const correlationId = randomUUID();

  return db.transaction(async (tx) => {
    // Leitura sem lock apenas para obter chaves imutáveis (Tier 2)
    const [peek] = await tx
      .select({
        campaignId: gmHeroShopPermission.campaignId,
        heroId: gmHeroShopPermission.heroId,
      })
      .from(gmHeroShopPermission)
      .where(
        and(
          eq(gmHeroShopPermission.id, input.permissionId),
          eq(gmHeroShopPermission.ownerUserId, input.ownerUserId),
        ),
      );
    if (!peek) {
      throw new GmCampaignError("Permissão de loja ao Mestre não encontrada.", 404);
    }

    // Ordem unificada: Tier 2 -> Tier 4 (grants) -> Tier 5 (permission) -> Tier 6 (quotes)
    await lockGmCampaignEconomyTx(tx, peek.campaignId);

    // Tier 4: remove escopos de loja dos grants gm_authorized antes de Tier 5/6 (preservando grimório se houver)
    const gmGrants = await tx
      .select({ id: mcpCampaignHeroGrant.id, scopes: mcpCampaignHeroGrant.scopes })
      .from(mcpCampaignHeroGrant)
      .where(
        and(
          eq(mcpCampaignHeroGrant.campaignId, peek.campaignId),
          eq(mcpCampaignHeroGrant.heroId, peek.heroId),
          eq(mcpCampaignHeroGrant.accessMode, "gm_authorized"),
          isNull(mcpCampaignHeroGrant.revokedAt),
        ),
      )
      .orderBy(mcpCampaignHeroGrant.id)
      .for("update");

    // Tier 5: trava a permissão
    const [existing] = await tx
      .select()
      .from(gmHeroShopPermission)
      .where(
        and(
          eq(gmHeroShopPermission.id, input.permissionId),
          eq(gmHeroShopPermission.ownerUserId, input.ownerUserId),
        ),
      )
      .for("update");
    if (!existing) {
      throw new GmCampaignError("Permissão de loja ao Mestre não encontrada.", 404);
    }

    if (!existing.revokedAt) {
      for (const g of gmGrants) {
        const remaining = g.scopes.filter((s) => !isCampaignHeroShopScope(s));
        if (remaining.length === 0) {
          await tx
            .update(mcpCampaignHeroGrant)
            .set({ revokedAt: now, updatedAt: now })
            .where(eq(mcpCampaignHeroGrant.id, g.id));
        } else if (remaining.length !== g.scopes.length) {
          await tx
            .update(mcpCampaignHeroGrant)
            .set({ scopes: remaining, updatedAt: now })
            .where(eq(mcpCampaignHeroGrant.id, g.id));
        }
      }

      await tx
        .update(gmHeroShopPermission)
        .set({ revokedAt: now, updatedAt: now })
        .where(eq(gmHeroShopPermission.id, existing.id));

      // Tier 6: rejeita cotações pendentes/aprovadas feitas por GMs para este herói
      await tx
        .update(mcpShopCartQuote)
        .set({ status: "rejected", rejectedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpShopCartQuote.contextType, "gm_hero"),
            eq(mcpShopCartQuote.campaignId, existing.campaignId),
            eq(mcpShopCartQuote.characterId, existing.heroId),
            eq(mcpShopCartQuote.actorRole, "gm"),
            inArray(mcpShopCartQuote.status, ["pending_approval", "approved"]),
          ),
        );

      await tx.insert(gmCopilotAuditLog).values({
        id: randomUUID(),
        correlationId,
        userId: input.ownerUserId,
        clientId: "dvinte-web-owner",
        campaignId: existing.campaignId,
        action: "hero_shop_permission.revoked",
        origin: sanitizeOriginForAudit(input.origin),
        resourceId: existing.heroId,
        outcome: "ok",
        errorCode: null,
      });
    }

    return {
      ok: true as const,
      permissionId: existing.id,
      revokedAt: (existing.revokedAt ?? now).toISOString(),
    };
  });
}
