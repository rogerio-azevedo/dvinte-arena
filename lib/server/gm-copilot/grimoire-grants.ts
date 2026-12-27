import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  gmCampaign,
  gmCopilotAuditLog,
  gmHero,
  gmHeroGrimoirePermission,
  gmMember,
  gmSession,
  mcpCampaignHeroGrant,
  mcpGrimoireQuote,
  type McpCampaignHeroAccessMode,
} from "@/lib/db/schema";
import { isSandboxInstanceId } from "@/lib/game/arena-sandbox";
import {
  isCampaignHeroGrimoireScope,
  type CampaignHeroGrimoireScope,
  type CharacterGrimoireScope,
} from "@/lib/game/gm-copilot/scopes";
import { lockGmCampaignEconomyTx } from "@/lib/server/economy-locks";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import { getMcpResourceUrl } from "./config";
import {
  listAuthorizedGlobalCharactersForPrincipal,
  requireAuthorizedGlobalCharacterGrantTx,
  UNIFORM_CAMPAIGN_HERO_DENIED_MSG,
  type AuthorizedGlobalCharacterGrant,
} from "./economy-grants";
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
import { hashPayload } from "./tools";

export interface AuthorizedCampaignHeroGrimoireGrant {
  grantId: string;
  campaignRow: typeof gmCampaign.$inferSelect;
  heroRow: typeof gmHero.$inferSelect;
  actorRole: "owner" | "gm";
  accessMode: McpCampaignHeroAccessMode;
  scopes: CampaignHeroGrimoireScope[];
  expiresAt: string;
  lastUsedAt: string | null;
  policySnapshotHash: string;
  /** Exact locked grant/owner permission deadline used only by transactional writers. */
  writeAuthorizationExpiresAtMs?: number;
}

export async function listAuthorizedGlobalGrimoireCharactersForPrincipal(
  principal: VerifiedMcpPrincipal,
  requiredScope: CharacterGrimoireScope = "character:grimoire:read",
): Promise<AuthorizedGlobalCharacterGrant[]> {
  return listAuthorizedGlobalCharactersForPrincipal(principal, requiredScope);
}

/**
 * Valida acesso de grimório a um personagem GLOBAL dentro de uma transação:
 * exige estritamente `character:grimoire:read` ou `character:grimoire:write` em
 * (token ∩ oauth_consent ∩ mcp_character_grant). Tokens/grants antigos de economia
 * (`character:read` / `character:shop:write`) falham fechados.
 */
export async function requireAuthorizedGlobalGrimoireGrantTx(
  tx: CopilotDbTx,
  principal: VerifiedMcpPrincipal,
  characterId: string,
  requiredScope: CharacterGrimoireScope,
  kind: "read" | "write",
  options?: {
    beforeLoadTarget?: () => Promise<void>;
  },
): Promise<AuthorizedGlobalCharacterGrant & { policySnapshotHash: string }> {
  const grant = await requireAuthorizedGlobalCharacterGrantTx(
    tx,
    principal,
    characterId,
    requiredScope,
    kind,
    options,
  );
  const grimoireScopes = grant.scopes.filter(
    (s): s is CharacterGrimoireScope =>
      s === "character:grimoire:read" || s === "character:grimoire:write",
  );
  const policySnapshotHash = hashPayload({
    contextType: "global",
    grantId: grant.grantId,
    grimoireScopes,
    ownerUserId: grant.characterRow.ownerId,
  });
  return {
    ...grant,
    policySnapshotHash,
  };
}

/**
 * Lista EXCLUSIVAMENTE os `gm_hero` com grant de grimório ativo (`campaign:grimoire:read`)
 * na interseção (token ∩ oauth_consent ∩ mcp_campaign_hero_grant).
 * Quando `accessMode === "gm_authorized"`, exige `gm_hero_grimoire_permission` ativa
 * emitida pelo dono do herói (NUNCA reutiliza `gm_hero_shop_permission` ou lease de combate).
 */
export async function listAuthorizedCampaignHeroGrimoiresForPrincipal(
  principal: VerifiedMcpPrincipal,
  options?: { campaignId?: string; requiredScope?: CampaignHeroGrimoireScope },
): Promise<
  Array<
    AuthorizedCampaignHeroGrimoireGrant & {
      canWriteGrimoire: boolean;
      hasActiveSession: boolean;
      hasActiveCombat: boolean;
    }
  >
> {
  const requiredScope = options?.requiredScope ?? "campaign:grimoire:read";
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
          .from(gmHeroGrimoirePermission)
          .where(
            and(
              inArray(gmHeroGrimoirePermission.heroId, heroIds),
              isNull(gmHeroGrimoirePermission.revokedAt),
              gt(gmHeroGrimoirePermission.expiresAt, now),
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
    AuthorizedCampaignHeroGrimoireGrant & {
      canWriteGrimoire: boolean;
      hasActiveSession: boolean;
      hasActiveCombat: boolean;
    }
  > = [];

  for (const row of rows) {
    if (row.camp.status === "archived") continue;
    const effectiveGrimoireScopes = row.scopes.filter(
      (s): s is CampaignHeroGrimoireScope =>
        isCampaignHeroGrimoireScope(s) &&
        principal.tokenScopes.has(s) &&
        consentedScopes.has(s),
    );
    if (!effectiveGrimoireScopes.includes(requiredScope)) continue;

    const isOwner = row.hero.ownerId === principal.userId;
    let actorRole: "owner" | "gm";
    let allowWritePerm = false;
    let permId: string | null = null;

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
      permId = perm.id;
    }

    const sessState = sessionStateByCampaign.get(row.camp.id) ?? {
      hasActiveSession: false,
      hasActiveCombat: false,
    };

    const policySnapshotHash = hashPayload({
      contextType: "gm_hero",
      campaignId: row.camp.id,
      campaignStatus: row.camp.status,
      grantId: row.grantId,
      accessMode: row.accessMode,
      actorRole,
      grimoireScopes: effectiveGrimoireScopes,
      gmPermissionId: permId,
      allowWritePerm,
    });

    out.push({
      grantId: row.grantId,
      campaignRow: row.camp,
      heroRow: row.hero,
      actorRole,
      accessMode: row.accessMode,
      scopes: effectiveGrimoireScopes,
      expiresAt: row.expiresAt.toISOString(),
      lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
      policySnapshotHash,
      canWriteGrimoire:
        row.camp.status === "active" &&
        effectiveGrimoireScopes.includes("campaign:grimoire:write") &&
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
 * Valida acesso de grimório a um `gm_hero` específico dentro de uma transação:
 * - Tier 3: `oauth_consent` + `tokenScopes` incluem estritamente `campaign:grimoire:read|write`
 * - Tier 4: `mcp_campaign_hero_grant` ativo inclui o escopo exigido ANTES de consultar `gm_hero`
 * - Tier 5: quando `gm_authorized`, exige `gm_hero_grimoire_permission` ativa do dono do herói
 *   (NUNCA usa `gm_hero_shop_permission` ou lease de combate!)
 * - Callback opcional em Tier 6 (trava `mcp_grimoire_quote`)
 * - Tier 7: consulta `gm_hero` filtrado pelo dono esperado + membro ativo
 */
export async function requireAuthorizedCampaignHeroGrimoireGrantTx(
  tx: CopilotDbTx,
  principal: VerifiedMcpPrincipal,
  campaignId: string,
  heroId: string,
  requiredScope: CampaignHeroGrimoireScope,
  kind: "read" | "write",
  options?: {
    beforeLoadTarget?: () => Promise<void>;
  },
): Promise<AuthorizedCampaignHeroGrimoireGrant> {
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
  // Tier 4: mcp_campaign_hero_grant ANTES de consultar gm_hero (zero oráculo!)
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

  const effectiveGrimoireScopes = grantRow.scopes.filter(
    (s): s is CampaignHeroGrimoireScope =>
      isCampaignHeroGrimoireScope(s) &&
      principal.tokenScopes.has(s) &&
      consentedScopes.has(s),
  );
  if (!effectiveGrimoireScopes.includes(requiredScope)) {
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
      "Operações de grimório via MCP em heróis de campanha exigem campanha ativa.",
      403,
    );
  }

  // Tier 5: valida permissão explícita de GRIMÓRIO do dono quando `gm_authorized`
  let expectedOwnerUserId: string;
  let actorRole: "owner" | "gm";
  let gmPermissionId: string | null = null;
  let allowWritePerm = false;
  let writeAuthorizationExpiresAtMs = grantRow.expiresAt.getTime();

  if (grantRow.accessMode === "owner") {
    expectedOwnerUserId = principal.userId;
    actorRole = "owner";
    allowWritePerm = true;
  } else {
    if (memberRow.role !== "gm") {
      throw new McpAuthzError(UNIFORM_CAMPAIGN_HERO_DENIED_MSG, "GRANT_NOT_FOUND", 403);
    }

    const permQuery = tx
      .select()
      .from(gmHeroGrimoirePermission)
      .where(
        and(
          eq(gmHeroGrimoirePermission.campaignId, campaignId),
          eq(gmHeroGrimoirePermission.heroId, heroId),
          isNull(gmHeroGrimoirePermission.revokedAt),
          gt(gmHeroGrimoirePermission.expiresAt, now),
        ),
      )
      .orderBy(gmHeroGrimoirePermission.id)
      .limit(1);
    const [permRow] = kind === "write" ? await permQuery.for("share") : await permQuery;

    if (!permRow) {
      throw new McpAuthzError(UNIFORM_CAMPAIGN_HERO_DENIED_MSG, "GRANT_NOT_FOUND", 403);
    }
    if (requiredScope === "campaign:grimoire:read" && !permRow.allowRead) {
      throw new McpAuthzError(UNIFORM_CAMPAIGN_HERO_DENIED_MSG, "GRANT_NOT_FOUND", 403);
    }
    if (requiredScope === "campaign:grimoire:write" && !permRow.allowWrite) {
      throw new McpAuthzError(UNIFORM_CAMPAIGN_HERO_DENIED_MSG, "GRANT_NOT_FOUND", 403);
    }
    expectedOwnerUserId = permRow.ownerUserId;
    actorRole = permRow.ownerUserId === principal.userId ? "owner" : "gm";
    gmPermissionId = permRow.id;
    allowWritePerm = permRow.allowWrite;
    writeAuthorizationExpiresAtMs = Math.min(writeAuthorizationExpiresAtMs, permRow.expiresAt.getTime());
  }

  await enforceServerlessRateLimitTx(tx, principal.userId, principal.clientId, kind);

  // Tier 6 hook (trava mcp_grimoire_quote antes de Tier 7 gm_hero)
  if (options?.beforeLoadTarget) {
    await options.beforeLoadTarget();
  }

  // Tier 7: consulta gm_hero somente após validação completa e filtrado pelo dono esperado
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

  const policySnapshotHash = hashPayload({
    contextType: "gm_hero",
    campaignId: campaignRow.id,
    campaignStatus: campaignRow.status,
    grantId: grantRow.grantId,
    accessMode: grantRow.accessMode,
    actorRole,
    grimoireScopes: effectiveGrimoireScopes,
    gmPermissionId,
    allowWritePerm,
  });

  return {
    grantId: grantRow.grantId,
    campaignRow,
    heroRow,
    actorRole,
    accessMode: grantRow.accessMode,
    scopes: effectiveGrimoireScopes,
    expiresAt: grantRow.expiresAt.toISOString(),
    lastUsedAt: now.toISOString(),
    policySnapshotHash,
    writeAuthorizationExpiresAtMs,
  };
}

/**
 * Permite que o DONO de um `gm_hero` conceda (ou atualize) permissão explícita e independente
 * para o Mestre da campanha consultar e/ou organizar o grimório daquela ficha via MCP.
 * Ordem unificada de locks: Tier 2 -> Tier 4 -> Tier 5 -> Tier 6.
 */
export async function upsertGmHeroGrimoirePermission(input: {
  ownerUserId: string;
  campaignId: string;
  heroId: string;
  allowRead: boolean;
  allowWrite: boolean;
  ttlDays?: number;
  origin?: string | null;
}): Promise<{
  id: string;
  campaignId: string;
  heroId: string;
  allowRead: boolean;
  allowWrite: boolean;
  expiresAt: string;
}> {
  const ttlDays = Math.max(1, Math.min(90, Math.floor(input.ttlDays ?? 30)));
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  const correlationId = randomUUID();
  const effectiveRead = Boolean(input.allowRead || input.allowWrite);
  const effectiveWrite = Boolean(input.allowWrite);

  return db.transaction(async (tx) => {
    // Tier 2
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
        "Herói de campanha não disponível para concessão de permissão de grimório por esta conta.",
        403,
      );
    }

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
        "Herói de campanha não disponível para concessão de permissão de grimório por esta conta.",
        403,
      );
    }

    // Tier 4: se dono removeu escrita ou leitura de grimório, estreita APENAS escopos de grimório
    // nos grants `gm_authorized` (preservando eventuais escopos de loja autorizados separadamente).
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
          ? g.scopes.filter((s) => s !== "campaign:grimoire:write")
          : g.scopes.filter((s) => !isCampaignHeroGrimoireScope(s));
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
      .update(gmHeroGrimoirePermission)
      .set({ revokedAt: now, updatedAt: now })
      .where(
        and(
          eq(gmHeroGrimoirePermission.campaignId, input.campaignId),
          eq(gmHeroGrimoirePermission.heroId, input.heroId),
          eq(gmHeroGrimoirePermission.ownerUserId, input.ownerUserId),
          isNull(gmHeroGrimoirePermission.revokedAt),
        ),
      );

    const id = randomUUID();
    await tx.insert(gmHeroGrimoirePermission).values({
      id,
      campaignId: input.campaignId,
      heroId: input.heroId,
      ownerUserId: input.ownerUserId,
      allowRead: effectiveRead,
      allowWrite: effectiveWrite,
      expiresAt,
      revokedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    // Tier 6: se escrita de grimório foi removida, cancela cotações abertas de GM para este herói
    if (!effectiveWrite) {
      await tx
        .update(mcpGrimoireQuote)
        .set({ status: "rejected", rejectedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpGrimoireQuote.contextType, "gm_hero"),
            eq(mcpGrimoireQuote.campaignId, input.campaignId),
            eq(mcpGrimoireQuote.characterId, input.heroId),
            eq(mcpGrimoireQuote.actorRole, "gm"),
            inArray(mcpGrimoireQuote.status, ["pending_approval", "approved"]),
          ),
        );
    }

    await tx.insert(gmCopilotAuditLog).values({
      id: randomUUID(),
      correlationId,
      userId: input.ownerUserId,
      clientId: "dvinte-web-owner",
      campaignId: input.campaignId,
      action: "hero_grimoire_permission.granted",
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
      expiresAt: expiresAt.toISOString(),
    };
  });
}

export async function revokeGmHeroGrimoirePermission(input: {
  ownerUserId: string;
  permissionId: string;
  origin?: string | null;
}): Promise<{ ok: true; permissionId: string; revokedAt: string }> {
  const now = new Date();
  const correlationId = randomUUID();

  return db.transaction(async (tx) => {
    const [peek] = await tx
      .select({
        campaignId: gmHeroGrimoirePermission.campaignId,
        heroId: gmHeroGrimoirePermission.heroId,
      })
      .from(gmHeroGrimoirePermission)
      .where(
        and(
          eq(gmHeroGrimoirePermission.id, input.permissionId),
          eq(gmHeroGrimoirePermission.ownerUserId, input.ownerUserId),
        ),
      );
    if (!peek) {
      throw new GmCampaignError("Permissão de grimório ao Mestre não encontrada.", 404);
    }

    // Tier 2 -> Tier 4 -> Tier 5 -> Tier 6
    await lockGmCampaignEconomyTx(tx, peek.campaignId);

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

    const [existing] = await tx
      .select()
      .from(gmHeroGrimoirePermission)
      .where(
        and(
          eq(gmHeroGrimoirePermission.id, input.permissionId),
          eq(gmHeroGrimoirePermission.ownerUserId, input.ownerUserId),
        ),
      )
      .for("update");
    if (!existing) {
      throw new GmCampaignError("Permissão de grimório ao Mestre não encontrada.", 404);
    }

    if (!existing.revokedAt) {
      for (const g of gmGrants) {
        const remaining = g.scopes.filter((s) => !isCampaignHeroGrimoireScope(s));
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
        .update(gmHeroGrimoirePermission)
        .set({ revokedAt: now, updatedAt: now })
        .where(eq(gmHeroGrimoirePermission.id, existing.id));

      await tx
        .update(mcpGrimoireQuote)
        .set({ status: "rejected", rejectedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpGrimoireQuote.contextType, "gm_hero"),
            eq(mcpGrimoireQuote.campaignId, existing.campaignId),
            eq(mcpGrimoireQuote.characterId, existing.heroId),
            eq(mcpGrimoireQuote.actorRole, "gm"),
            inArray(mcpGrimoireQuote.status, ["pending_approval", "approved"]),
          ),
        );

      await tx.insert(gmCopilotAuditLog).values({
        id: randomUUID(),
        correlationId,
        userId: input.ownerUserId,
        clientId: "dvinte-web-owner",
        campaignId: existing.campaignId,
        action: "hero_grimoire_permission.revoked",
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

export function getGrimoireGrantResourceUrl(): string {
  return getMcpResourceUrl();
}
