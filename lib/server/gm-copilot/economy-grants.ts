import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  character,
  gmCampaign,
  gmCopilotAuditLog,
  gmHero,
  gmHeroShopPermission,
  gmMember,
  gmSession,
  mcpCampaignHeroGrant,
  mcpCharacterGrant,
  mcpShopCartQuote,
  oauthClient,
  type McpCampaignHeroAccessMode,
} from "@/lib/db/schema";
import { isSandboxInstanceId } from "@/lib/game/arena-sandbox";
import {
  normalizeCampaignHeroShopScopes,
  normalizeCharacterGlobalScopes,
  type CampaignHeroShopScope,
  type CharacterGlobalScope,
} from "@/lib/game/gm-copilot/scopes";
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
 * grant ativo (`mcp_character_grant`) com escopo `character:read` (interseção token ∩ grant).
 * Nunca expõe fichas de terceiros, nem por busca nem por papel de Mestre em campanhas.
 */
export async function listAuthorizedGlobalCharactersForPrincipal(
  principal: VerifiedMcpPrincipal,
  requiredScope: CharacterGlobalScope = "character:read",
): Promise<AuthorizedGlobalCharacterGrant[]> {
  await verifyUserAndPilotAccess(principal);
  if (!principal.tokenScopes.has(requiredScope)) {
    throw new McpAuthzError(
      `Escopo insuficiente no token: requer "${requiredScope}".`,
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
      const effective = row.scopes.filter((s) => principal.tokenScopes.has(s));
      return effective.includes(requiredScope);
    })
    .map((row) => ({
      grantId: row.grantId,
      characterRow: row.char,
      scopes: row.scopes.filter((s) => principal.tokenScopes.has(s)),
      expiresAt: row.expiresAt.toISOString(),
      lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    }));
}

/**
 * Valida acesso a um personagem GLOBAL específico dentro de uma transação:
 * - Rejeita IDs de Arena Sandbox ou `gm_hero` (isolamento estrito de contexto)
 * - Exige token scope ∩ grant ativo (`FOR UPDATE` em escrita) ∩ dono real (`character.ownerId === principal.userId`)
 * - Nunca concede acesso por papel de Mestre em campanhas
 */
export async function requireAuthorizedGlobalCharacterGrantTx(
  tx: CopilotDbTx,
  principal: VerifiedMcpPrincipal,
  characterId: string,
  requiredScope: CharacterGlobalScope,
  kind: "read" | "write",
): Promise<AuthorizedGlobalCharacterGrant> {
  await verifyUserAndPilotAccessTx(tx, principal);

  if (!principal.tokenScopes.has(requiredScope)) {
    throw new McpAuthzError(
      `Escopo insuficiente no token: requer "${requiredScope}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [requiredScope],
    );
  }

  if (isSandboxInstanceId(characterId)) {
    throw new GmCampaignError(
      "Instâncias temporárias da Arena Sandbox não aceitam leitura/escrita de loja permanente.",
      403,
    );
  }

  const now = new Date();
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

  // Se o ID pertence a gm_hero, falha explicitamente com erro de contexto cruzado (antes de expor qualquer dado)
  if (!grantRow) {
    const [heroCheck] = await tx
      .select({ id: gmHero.id })
      .from(gmHero)
      .where(eq(gmHero.id, characterId))
      .limit(1);
    if (heroCheck) {
      throw new GmCampaignError(
        "Contexto incompatível: este ID pertence a um herói de campanha (gm_hero), não a um personagem global. Use contextType='gm_hero' com campaignId.",
        403,
      );
    }
    throw new McpAuthzError(
      "Personagem global não autorizado para esta conexão MCP ou autorização revogada/expirada.",
      "GRANT_NOT_FOUND",
      403,
    );
  }

  const charQuery = tx
    .select()
    .from(character)
    .where(and(eq(character.id, characterId), isNull(character.deletedAt)))
    .limit(1);
  const [charRow] = kind === "write" ? await charQuery.for("update") : await charQuery;

  if (!charRow) {
    throw new McpAuthzError(
      "Personagem global não encontrado ou excluído.",
      "GRANT_NOT_FOUND",
      404,
    );
  }

  if (!ownsCharacter(charRow.ownerId, principal.userId)) {
    throw new McpAuthzError(
      "Acesso negado: você só pode consultar e operar seus próprios personagens globais.",
      "ROLE_REVOKED",
      403,
    );
  }

  const effectiveScopes = grantRow.scopes.filter((s) => principal.tokenScopes.has(s));
  if (!effectiveScopes.includes(requiredScope)) {
    throw new McpAuthzError(
      `A autorização deste personagem global não inclui o escopo "${requiredScope}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [requiredScope],
    );
  }

  await enforceServerlessRateLimitTx(tx, principal.userId, principal.clientId, kind);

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
  await verifyUserAndPilotAccess(principal);
  if (!principal.tokenScopes.has(requiredScope)) {
    throw new McpAuthzError(
      `Escopo insuficiente no token: requer "${requiredScope}".`,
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
    const effectiveScopes = row.scopes.filter((s) => principal.tokenScopes.has(s));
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
 * - Rejeita IDs de personagem global ou Arena Sandbox
 * - Revalida grant (`FOR UPDATE` em escrita), membro ativo (`FOR SHARE`), campanha ativa/não arquivada,
 *   propriedade ou permissão explícita `gm_hero_shop_permission` (NUNCA lease de combate!)
 */
export async function requireAuthorizedCampaignHeroGrantTx(
  tx: CopilotDbTx,
  principal: VerifiedMcpPrincipal,
  campaignId: string,
  heroId: string,
  requiredScope: CampaignHeroShopScope,
  kind: "read" | "write",
): Promise<AuthorizedCampaignHeroGrant> {
  await verifyUserAndPilotAccessTx(tx, principal);

  if (!principal.tokenScopes.has(requiredScope)) {
    throw new McpAuthzError(
      `Escopo insuficiente no token: requer "${requiredScope}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [requiredScope],
    );
  }

  if (isSandboxInstanceId(heroId)) {
    throw new GmCampaignError(
      "Instâncias temporárias da Arena Sandbox não pertencem a campanhas da Mesa.",
      403,
    );
  }

  const now = new Date();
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
    const [globalCheck] = await tx
      .select({ id: character.id })
      .from(character)
      .where(and(eq(character.id, heroId), isNull(character.deletedAt)))
      .limit(1);
    if (globalCheck) {
      throw new GmCampaignError(
        "Contexto incompatível: este ID pertence a um personagem global, não a um herói de campanha (gm_hero). Use contextType='global'.",
        403,
      );
    }
    throw new McpAuthzError(
      "Herói de campanha não autorizado para esta conexão MCP ou autorização revogada/expirada.",
      "GRANT_NOT_FOUND",
      403,
    );
  }

  const [campaignRow] = await tx
    .select()
    .from(gmCampaign)
    .where(eq(gmCampaign.id, campaignId))
    .limit(1);
  if (!campaignRow || campaignRow.status === "archived") {
    throw new GmCampaignError("Campanha arquivada ou indisponível.", 403);
  }
  if (kind === "write" && campaignRow.status !== "active") {
    throw new GmCampaignError(
      "Operações de loja via MCP em heróis de campanha exigem campanha ativa.",
      403,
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
    throw new McpAuthzError(
      "Você não é membro ativo desta campanha.",
      "ROLE_REVOKED",
      403,
    );
  }

  const heroQuery = tx
    .select()
    .from(gmHero)
    .where(
      and(
        eq(gmHero.id, heroId),
        eq(gmHero.campaignId, campaignId),
        eq(gmHero.status, "active"),
        isNull(gmHero.archivedAt),
      ),
    )
    .limit(1);
  const [heroRow] = kind === "write" ? await heroQuery.for("update") : await heroQuery;
  if (!heroRow) {
    throw new McpAuthzError(
      "Herói não encontrado ou arquivado nesta campanha.",
      "GRANT_NOT_FOUND",
      404,
    );
  }

  const effectiveScopes = grantRow.scopes.filter((s) => principal.tokenScopes.has(s));
  if (!effectiveScopes.includes(requiredScope)) {
    throw new McpAuthzError(
      `A autorização deste herói de campanha não inclui o escopo "${requiredScope}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [requiredScope],
    );
  }

  const isOwner = heroRow.ownerId === principal.userId;
  let actorRole: "owner" | "gm";
  let ownerMaxCartCp: number | null = null;

  if (isOwner) {
    actorRole = "owner";
  } else {
    if (grantRow.accessMode !== "gm_authorized") {
      throw new McpAuthzError(
        "A propriedade deste herói mudou; a autorização anterior de dono não é mais válida.",
        "ROLE_REVOKED",
        403,
      );
    }
    if (memberRow.role !== "gm") {
      throw new McpAuthzError(
        "Você não possui papel ativo de Mestre nesta campanha para operar heróis de jogadores.",
        "ROLE_REVOKED",
        403,
      );
    }

    const permQuery = tx
      .select()
      .from(gmHeroShopPermission)
      .where(
        and(
          eq(gmHeroShopPermission.campaignId, campaignId),
          eq(gmHeroShopPermission.heroId, heroId),
          eq(gmHeroShopPermission.ownerUserId, heroRow.ownerId),
          isNull(gmHeroShopPermission.revokedAt),
          gt(gmHeroShopPermission.expiresAt, now),
        ),
      )
      .orderBy(desc(gmHeroShopPermission.createdAt))
      .limit(1);
    const [permRow] = kind === "write" ? await permQuery.for("share") : await permQuery;

    if (!permRow) {
      throw new McpAuthzError(
        "O dono deste herói não concedeu (ou revogou) permissão explícita de loja ao Mestre. Permissão de combate não autoriza gastos de moeda.",
        "ROLE_REVOKED",
        403,
      );
    }
    if (requiredScope === "campaign:shop:read" && !permRow.allowRead) {
      throw new McpAuthzError(
        "O dono deste herói não liberou leitura de loja/inventário ao Mestre.",
        "ROLE_REVOKED",
        403,
      );
    }
    if (requiredScope === "campaign:shop:write" && !permRow.allowWrite) {
      throw new McpAuthzError(
        "O dono deste herói não liberou compras/equipamento ao Mestre (apenas leitura ou revogado).",
        "ROLE_REVOKED",
        403,
      );
    }
    actorRole = "gm";
    ownerMaxCartCp = permRow.maxCartGp != null ? permRow.maxCartGp * 100 : null;
  }

  await enforceServerlessRateLimitTx(tx, principal.userId, principal.clientId, kind);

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
  const uniqueCharIds = Array.from(new Set(input.characterIds));
  if (uniqueCharIds.length === 0) {
    throw new GmCampaignError("Selecione ao menos um personagem global para autorizar.", 400);
  }

  const ttlDays = Math.max(1, Math.min(90, Math.floor(input.ttlDays ?? 30)));
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  const resource = getMcpResourceUrl();
  const correlationId = randomUUID();

  return db.transaction(async (tx) => {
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
        "Um ou mais personagens globais selecionados não pertencem à sua conta.",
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
}): Promise<{
  grants: Array<{
    id: string;
    campaignId: string;
    heroId: string;
    accessMode: McpCampaignHeroAccessMode;
    scopes: CampaignHeroShopScope[];
    expiresAt: string;
  }>;
}> {
  if (!isMcpEnabled()) {
    throw new GmCampaignError("Copiloto MCP está desligado neste ambiente.", 503);
  }
  if (!isMcpAllowedForUser(input.userId, input.email)) {
    throw new GmCampaignError("Copiloto MCP indisponível para esta conta.", 403);
  }

  const normalizedScopes = normalizeCampaignHeroShopScopes(input.scopes);
  if (normalizedScopes.length === 0) {
    throw new GmCampaignError(
      "Selecione ao menos um escopo válido de loja de herói de campanha.",
      400,
    );
  }

  const deduped = new Map<string, { campaignId: string; heroId: string }>();
  for (const t of input.targets) {
    deduped.set(`${t.campaignId}:${t.heroId}`, t);
  }
  const uniqueTargets = Array.from(deduped.values());
  if (uniqueTargets.length === 0) {
    throw new GmCampaignError("Selecione ao menos um herói de campanha para autorizar.", 400);
  }

  const ttlDays = Math.max(1, Math.min(90, Math.floor(input.ttlDays ?? 30)));
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  const resource = getMcpResourceUrl();
  const correlationId = randomUUID();

  return db.transaction(async (tx) => {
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

    const clientName = clientRow.name?.trim() || clientRow.clientId;
    const saved: Array<{
      id: string;
      campaignId: string;
      heroId: string;
      accessMode: McpCampaignHeroAccessMode;
      scopes: CampaignHeroShopScope[];
      expiresAt: string;
    }> = [];

    for (const target of uniqueTargets) {
      const [camp] = await tx
        .select({ id: gmCampaign.id, status: gmCampaign.status })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, target.campaignId));
      if (!camp || camp.status === "archived") {
        throw new GmCampaignError("Campanha arquivada ou indisponível.", 404);
      }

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
        throw new GmCampaignError("Você não é membro ativo desta campanha.", 403);
      }

      const [hero] = await tx
        .select()
        .from(gmHero)
        .where(
          and(
            eq(gmHero.id, target.heroId),
            eq(gmHero.campaignId, target.campaignId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        );
      if (!hero) {
        throw new GmCampaignError("Herói não encontrado nesta campanha.", 404);
      }

      let accessMode: McpCampaignHeroAccessMode;
      if (hero.ownerId === input.userId) {
        accessMode = "owner";
      } else {
        if (member.role !== "gm") {
          throw new GmCampaignError(
            "Você não pode autorizar o herói de outro jogador.",
            403,
          );
        }
        const [perm] = await tx
          .select()
          .from(gmHeroShopPermission)
          .where(
            and(
              eq(gmHeroShopPermission.campaignId, target.campaignId),
              eq(gmHeroShopPermission.heroId, target.heroId),
              eq(gmHeroShopPermission.ownerUserId, hero.ownerId),
              isNull(gmHeroShopPermission.revokedAt),
              gt(gmHeroShopPermission.expiresAt, now),
            ),
          )
          .orderBy(desc(gmHeroShopPermission.createdAt))
          .limit(1);

        if (!perm || !perm.allowRead) {
          throw new GmCampaignError(
            `O jogador dono de "${hero.name}" não concedeu permissão explícita de loja ao Mestre.`,
            403,
          );
        }
        if (normalizedScopes.includes("campaign:shop:write") && !perm.allowWrite) {
          throw new GmCampaignError(
            `O jogador dono de "${hero.name}" autorizou apenas leitura (sem escrita de loja) para o Mestre.`,
            403,
          );
        }
        accessMode = "gm_authorized";
      }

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

  return db.transaction(async (tx) => {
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
      throw new GmCampaignError("Você não é membro ativo desta campanha.", 403);
    }

    const [hero] = await tx
      .select()
      .from(gmHero)
      .where(
        and(
          eq(gmHero.id, input.heroId),
          eq(gmHero.campaignId, input.campaignId),
          eq(gmHero.ownerId, input.ownerUserId),
          eq(gmHero.status, "active"),
          isNull(gmHero.archivedAt),
        ),
      )
      .for("update");
    if (!hero) {
      throw new GmCampaignError(
        "Apenas o dono ativo do herói nesta campanha pode conceder permissão de loja ao Mestre.",
        403,
      );
    }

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
    const maxCartGp =
      input.maxCartGp !== undefined && input.maxCartGp !== null
        ? Math.max(0, Math.floor(input.maxCartGp))
        : null;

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
      await tx
        .update(gmHeroShopPermission)
        .set({ revokedAt: now, updatedAt: now })
        .where(eq(gmHeroShopPermission.id, existing.id));

      // Também revoga grants gm_authorized e rejeita cotações pendentes feitas por GMs para este herói
      await tx
        .update(mcpCampaignHeroGrant)
        .set({ revokedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpCampaignHeroGrant.campaignId, existing.campaignId),
            eq(mcpCampaignHeroGrant.heroId, existing.heroId),
            eq(mcpCampaignHeroGrant.accessMode, "gm_authorized"),
            isNull(mcpCampaignHeroGrant.revokedAt),
          ),
        );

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
