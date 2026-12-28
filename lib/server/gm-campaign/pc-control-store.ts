import {assertNoSnaMesaWritePolicy,isSnaMesaWritePolicyLocked} from "./sna-pilot-write-guard";
import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  gmCampaign,
  gmCommand,
  gmEncounterRun,
  gmHero,
  gmMember,
  gmPcControlLease,
  gmSession,
} from "@/lib/db/schema";
import {
  actionKindsForResources,
  createPcControlLeaseSchema,
  MAX_PC_LEASE_TTL_MINUTES,
  normalizeCampaignAbsencePolicy,
  normalizeMemberAbsencePreference,
  PC_LEASE_CONTROLLER_LABELS,
  PC_LEASE_SCOPE_LABELS,
  resourcePermissionsToKinds,
  toPublicPcLeaseView,
  type GmCampaignAbsencePolicy,
  type GmMemberAbsencePreference,
  type GmPcControlLeaseRecord,
  type GmPcLeaseController,
  type GmPcResourcePermissions,
  type GmPcTacticalPosture,
  type PublicPcControlLeaseView,
  type ReclaimedPcControlNotice,
} from "@/lib/game/gm-campaign/pc-control";
import {
  validateSessionCoverageConsent,
  type GmSessionCoverageController,
} from "@/lib/game/gm-campaign/session-participation";
import { GmCampaignError } from "./errors";
import { isGmPcTemporaryControlEnabled } from "./flag";
import { loadSessionPresenceMapTx } from "./presence-store";
import { findActivePeerDelegationLeaseForHeroTx } from "./peer-delegation-store";
import { appendGmSessionEventTx } from "./store";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "42P01" || code === "42703";
}

function isUniqueViolationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "23505";
}

function stableHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export function rowToPcLeaseRecord(
  row: typeof gmPcControlLease.$inferSelect,
): GmPcControlLeaseRecord {
  return {
    id: row.id,
    campaignId: row.campaignId,
    sessionId: row.sessionId,
    encounterRunId: row.encounterRunId,
    gmHeroId: row.gmHeroId,
    combatantId: row.combatantId,
    ownerUserId: row.ownerUserId,
    grantedByGmUserId: row.grantedByGmUserId,
    grantedByUserId: row.grantedByUserId ?? null,
    delegateUserId: row.delegateUserId ?? null,
    grantOrigin: row.grantOrigin ?? "punctual_absence",
    controller: row.controller,
    authorizedClientId: row.authorizedClientId,
    authorizedGrantId: row.authorizedGrantId,
    reason: row.reason,
    policyVersion: row.policyVersion,
    scopeKind: row.scopeKind,
    allowedActionKinds: [...row.allowedActionKinds],
    allowedResourceKinds: [...row.allowedResourceKinds],
    aiTactic: row.aiTactic,
    startRound: row.startRound,
    startTurnIndex: row.startTurnIndex,
    maxRound: row.maxRound,
    status: row.status,
    revocationReason: row.revocationReason,
    revokedByUserId: row.revokedByUserId,
    revision: row.revision,
    createdAtMs: row.createdAt.getTime(),
    expiresAtMs: row.expiresAt.getTime(),
    revokedAtMs: row.revokedAt ? row.revokedAt.getTime() : null,
    completedAtMs: row.completedAt ? row.completedAt.getTime() : null,
  };
}

/**
 * Carrega todas as leases ativas de um encontro (sem expirar ainda — avaliação de TTL ocorre
 * no resolver central para garantir fail-closed mesmo em leituras read-only).
 */
export async function loadActivePcLeasesForRunTx(
  tx: Tx,
  params: { campaignId: string; sessionId: string; encounterRunId: string },
  options?: { forUpdate?: boolean },
): Promise<GmPcControlLeaseRecord[]> {
  try {
    const query = tx
      .select()
      .from(gmPcControlLease)
      .where(
        and(
          eq(gmPcControlLease.campaignId, params.campaignId),
          eq(gmPcControlLease.sessionId, params.sessionId),
          eq(gmPcControlLease.encounterRunId, params.encounterRunId),
          eq(gmPcControlLease.status, "active"),
        ),
      );
    const rows = options?.forUpdate ? await query.for("update") : await query;
    return rows.map(rowToPcLeaseRecord);
  } catch (err) {
    if (isMissingRelationError(err)) return [];
    throw err;
  }
}

/**
 * Carrega avisos recentes de devolução/retomada de controle exclusivamente para o dono do PC.
 */
export async function loadRecentReclaimedNoticesForOwnerTx(
  tx: Tx,
  params: { campaignId: string; sessionId: string; ownerUserId: string; nowMs: number },
): Promise<ReclaimedPcControlNotice[]> {
  try {
    const rows = await tx
      .select({
        id: gmPcControlLease.id,
        gmHeroId: gmPcControlLease.gmHeroId,
        controller: gmPcControlLease.controller,
        revokedAt: gmPcControlLease.revokedAt,
        completedAt: gmPcControlLease.completedAt,
        revocationReason: gmPcControlLease.revocationReason,
        heroName: gmHero.name,
      })
      .from(gmPcControlLease)
      .innerJoin(gmHero, eq(gmHero.id, gmPcControlLease.gmHeroId))
      .where(
        and(
          eq(gmPcControlLease.campaignId, params.campaignId),
          eq(gmPcControlLease.sessionId, params.sessionId),
          eq(gmPcControlLease.ownerUserId, params.ownerUserId),
          ne(gmPcControlLease.status, "active"),
        ),
      )
      .orderBy(desc(gmPcControlLease.updatedAt))
      .limit(5);

    const recentWindowMs = 60 * 60 * 1000; // última 1h na sessão
    const notices: ReclaimedPcControlNotice[] = [];
    for (const r of rows) {
      const ts = r.revokedAt ?? r.completedAt;
      if (!ts || params.nowMs - ts.getTime() > recentWindowMs) continue;
      notices.push({
        leaseId: r.id,
        heroId: r.gmHeroId,
        heroName: r.heroName,
        controller: r.controller,
        revokedAt: ts.toISOString(),
        revocationReason: r.revocationReason ?? "returned",
      });
    }
    return notices;
  } catch (err) {
    if (isMissingRelationError(err)) return [];
    throw err;
  }
}

/**
 * Atualiza a preferência de ausência EXCLUSIVAMENTE do próprio membro autenticado.
 * Incrementa `policyVersion` e revoga atomicamente qualquer lease ativa desse jogador
 * na campanha (com bump de revisão nas sessões afetadas).
 */
export async function updateMyCampaignAbsencePreference(
  userId: string,
  campaignId: string,
  input: {
    allowGmManual: boolean;
    allowLocalAi: boolean;
    allowExternalCopilot?: boolean;
    resources: GmPcResourcePermissions;
    preferredAiTactic: "balanced" | "defensive" | "aggressive" | "protect_allies";
  },
): Promise<{ ok: true; absencePreference: GmMemberAbsencePreference; revokedLeaseCount: number }> {
  return db.transaction(async (tx) => {
    const [member] = await tx
      .select()
      .from(gmMember)
      .where(
        and(
          eq(gmMember.campaignId, campaignId),
          eq(gmMember.userId, userId),
          eq(gmMember.status, "active"),
        ),
      )
      .for("update");
    if (!member) {
      throw new GmCampaignError("Acesso indisponível.", 404);
    }

    const prev = normalizeMemberAbsencePreference(member.absencePreference);
    const now = new Date();
    const nextPref: GmMemberAbsencePreference = {
      policyVersion: prev.policyVersion + 1,
      allowGmManual: Boolean(input.allowGmManual),
      allowLocalAi: Boolean(input.allowLocalAi),
      allowExternalCopilot: Boolean(input.allowExternalCopilot),
      resources: {
        allowConsumables: Boolean(input.resources.allowConsumables),
        allowSpellSlots: Boolean(input.resources.allowSpellSlots),
        allowDailyAbilities: Boolean(input.resources.allowDailyAbilities),
        allowArtifactPowers: Boolean(input.resources.allowArtifactPowers),
      },
      preferredAiTactic: input.preferredAiTactic,
      updatedAt: now.toISOString(),
    };

    await tx
      .update(gmMember)
      .set({ absencePreference: nextPref })
      .where(and(eq(gmMember.campaignId, campaignId), eq(gmMember.userId, userId)));

    const revokedLeaseCount = await revokeActiveLeasesForOwnerInCampaignTx(tx, {
      campaignId,
      ownerUserId: userId,
      revokedByUserId: userId,
      reason: "policy_changed",
      publicSummaryPrefix: `${member.alias} atualizou sua preferência de ausência`,
      now,
    });

    return { ok: true, absencePreference: nextPref, revokedLeaseCount };
  });
}

/**
 * Revoga todas as leases ativas de um dono específico dentro de uma campanha (usado em troca de
 * preferência do jogador ou revogação de membership) e incrementa a revisão das sessões afetadas.
 */
export async function revokeActiveLeasesForOwnerInCampaignTx(
  tx: Tx,
  params: {
    campaignId: string;
    ownerUserId: string;
    revokedByUserId: string;
    reason: string;
    publicSummaryPrefix: string;
    now: Date;
  },
): Promise<number> {
  let activeRows: Array<typeof gmPcControlLease.$inferSelect>;
  try {
    activeRows = await tx
      .select()
      .from(gmPcControlLease)
      .where(
        and(
          eq(gmPcControlLease.campaignId, params.campaignId),
          eq(gmPcControlLease.ownerUserId, params.ownerUserId),
          eq(gmPcControlLease.status, "active"),
        ),
      )
      .for("update");
  } catch (err) {
    if (isMissingRelationError(err)) return 0;
    throw err;
  }
  if (activeRows.length === 0) return 0;

  const sessionIds = Array.from(new Set(activeRows.map((r) => r.sessionId)));
  const lockedSessions = await tx
    .select({ id: gmSession.id, revision: gmSession.revision })
    .from(gmSession)
    .where(and(eq(gmSession.campaignId, params.campaignId), inArray(gmSession.id, sessionIds)))
    .for("update");

  for (const row of activeRows) {
    await tx
      .update(gmPcControlLease)
      .set({
        status: "revoked",
        revocationReason: params.reason,
        revokedByUserId: params.revokedByUserId,
        revokedAt: params.now,
        revision: row.revision + 1,
        updatedAt: params.now,
      })
      .where(eq(gmPcControlLease.id, row.id));
  }

  for (const s of lockedSessions) {
    await tx
      .update(gmSession)
      .set({ revision: s.revision + 1, updatedAt: params.now })
      .where(eq(gmSession.id, s.id));
    await appendGmSessionEventTx(tx, {
      campaignId: params.campaignId,
      sessionId: s.id,
      visibility: "public",
      kind: "system",
      actorUserId: params.revokedByUserId,
      summary: `${params.publicSummaryPrefix}; controle temporário revogado automaticamente.`,
      payload: {
        source: "pc_control_lease",
        event: "revoked",
        reason: params.reason,
        ownerUserId: params.ownerUserId,
      },
    });
  }

  return activeRows.length;
}

/**
 * Revoga leases incompatíveis quando o Mestre altera a política de ausência da campanha.
 */
export async function revokeIncompatibleLeasesOnCampaignPolicyChangeTx(
  tx: Tx,
  params: {
    campaignId: string;
    actorUserId: string;
    nextPolicy: GmCampaignAbsencePolicy;
    now: Date;
  },
): Promise<number> {
  let activeRows: Array<typeof gmPcControlLease.$inferSelect>;
  try {
    activeRows = await tx
      .select()
      .from(gmPcControlLease)
      .where(
        and(
          eq(gmPcControlLease.campaignId, params.campaignId),
          eq(gmPcControlLease.status, "active"),
        ),
      )
      .for("update");
  } catch (err) {
    if (isMissingRelationError(err)) return 0;
    throw err;
  }

  const invalid = activeRows.filter((row) => {
    if (!params.nextPolicy.allowTemporaryControl) return true;
    if (row.controller === "gm_manual" && !params.nextPolicy.allowGmManual) return true;
    if (row.controller === "game_ai" && !params.nextPolicy.allowLocalAi) return true;
    if (row.controller === "copilot" && !params.nextPolicy.allowExternalCopilot) return true;
    return false;
  });
  if (invalid.length === 0) return 0;

  const sessionIds = Array.from(new Set(invalid.map((r) => r.sessionId)));
  const lockedSessions = await tx
    .select({ id: gmSession.id, revision: gmSession.revision })
    .from(gmSession)
    .where(and(eq(gmSession.campaignId, params.campaignId), inArray(gmSession.id, sessionIds)))
    .for("update");

  for (const row of invalid) {
    await tx
      .update(gmPcControlLease)
      .set({
        status: "revoked",
        revocationReason: "campaign_policy_changed",
        revokedByUserId: params.actorUserId,
        revokedAt: params.now,
        revision: row.revision + 1,
        updatedAt: params.now,
      })
      .where(eq(gmPcControlLease.id, row.id));
  }

  for (const s of lockedSessions) {
    await tx
      .update(gmSession)
      .set({ revision: s.revision + 1, updatedAt: params.now })
      .where(eq(gmSession.id, s.id));
    await appendGmSessionEventTx(tx, {
      campaignId: params.campaignId,
      sessionId: s.id,
      visibility: "public",
      kind: "system",
      actorUserId: params.actorUserId,
      summary:
        "Política de ausência da campanha alterada; concessões temporárias incompatíveis foram revogadas.",
      payload: {
        source: "pc_control_lease",
        event: "campaign_policy_revoked",
        revokedLeaseIds: invalid.map((r) => r.id),
      },
    });
  }

  return invalid.length;
}

/**
 * Encerra (completed/revoked) todas as leases ativas de um encontro ou sessão
 * (usado em fim de combate, finish_encounter, pause_session e close_session).
 */
export async function closeActivePcLeasesTx(
  tx: Tx,
  params: {
    campaignId: string;
    sessionId: string;
    encounterRunId?: string;
    status: "completed" | "revoked";
    reason: string;
    actorUserId?: string;
    now: Date;
  },
): Promise<number> {
  const cond = params.encounterRunId
    ? and(
        eq(gmPcControlLease.encounterRunId, params.encounterRunId),
        eq(gmPcControlLease.status, "active"),
      )
    : and(
        eq(gmPcControlLease.sessionId, params.sessionId),
        eq(gmPcControlLease.status, "active"),
      );

  let activeRows: Array<typeof gmPcControlLease.$inferSelect>;
  try {
    activeRows = await tx.select().from(gmPcControlLease).where(cond).for("update");
  } catch (err) {
    if (isMissingRelationError(err)) return 0;
    throw err;
  }
  if (activeRows.length === 0) return 0;

  for (const row of activeRows) {
    await tx
      .update(gmPcControlLease)
      .set({
        status: params.status,
        revocationReason: params.reason,
        revokedByUserId: params.status === "revoked" ? (params.actorUserId ?? null) : null,
        revokedAt: params.status === "revoked" ? params.now : null,
        completedAt: params.status === "completed" ? params.now : null,
        revision: row.revision + 1,
        updatedAt: params.now,
      })
      .where(eq(gmPcControlLease.id, row.id));
  }

  await appendGmSessionEventTx(tx, {
    campaignId: params.campaignId,
    sessionId: params.sessionId,
    visibility: "gm-secret",
    kind: "system",
    actorUserId: params.actorUserId,
    summary: `[Auditoria · Controle temporário] ${activeRows.length} concessão(ões) encerrada(s) (${params.reason}).`,
    payload: {
      source: "pc_control_lease",
      event: params.status,
      reason: params.reason,
      leaseIds: activeRows.map((r) => r.id),
    },
  });

  return activeRows.length;
}

/**
 * Retorno automático do dono no heartbeat de presença (`POST /presence`):
 * se existir lease ativa para um PC do usuário autenticado nesta sessão, bloqueia `gm_session`,
 * revoga imediatamente com `owner_returned`, incrementa `gm_session.revision` (invalidando comandos
 * obsoletos do GM/IA com 409) e registra evento público + auditoria sem desfazer ações já resolvidas.
 */
export async function reclaimOwnerLeasesOnPresenceTx(
  tx: Tx,
  ctx: {
    campaignId: string;
    sessionId: string;
    userId: string;
    memberAlias: string;
    now: Date;
  },
): Promise<
  Array<{
    leaseId: string;
    heroId: string;
    heroName: string;
    controller: GmPcLeaseController;
  }>
> {
  let activeRows: Array<typeof gmPcControlLease.$inferSelect>;
  try {
    activeRows = await tx
      .select()
      .from(gmPcControlLease)
      .where(
        and(
          eq(gmPcControlLease.sessionId, ctx.sessionId),
          eq(gmPcControlLease.campaignId, ctx.campaignId),
          eq(gmPcControlLease.ownerUserId, ctx.userId),
          eq(gmPcControlLease.status, "active"),
        ),
      );
  } catch (err) {
    if (isMissingRelationError(err)) return [];
    throw err;
  }

  if (activeRows.length === 0) return [];

  // Lock ordenado: gm_session -> gm_pc_control_lease (mesma ordem de executeGmSessionCommand para evitar deadlock!)
  const [sess] = await tx
    .select({
      id: gmSession.id,
      revision: gmSession.revision,
      activeRunId: gmSession.activeRunId,
    })
    .from(gmSession)
    .where(and(eq(gmSession.id, ctx.sessionId), eq(gmSession.campaignId, ctx.campaignId)))
    .for("update");
  if (!sess) return [];

  const lockedLeases = (
    await tx
      .select()
      .from(gmPcControlLease)
      .where(
        and(
          eq(gmPcControlLease.sessionId, ctx.sessionId),
          eq(gmPcControlLease.ownerUserId, ctx.userId),
          eq(gmPcControlLease.status, "active"),
        ),
      )
      .for("update")
  ).filter((row) => row.grantOrigin !== "voluntary_peer");
  if (lockedLeases.length === 0) return [];

  // Preserva liveness de rolagens pendentes quando o dono retorna (renova janela em timed-10s)
  if (sess.activeRunId) {
    const [runRow] = await tx
      .select()
      .from(gmEncounterRun)
      .where(
        and(
          eq(gmEncounterRun.id, sess.activeRunId),
          eq(gmEncounterRun.sessionId, sess.id),
        ),
      )
      .for("update");
    const ir = runRow?.data.combat.interactiveRolls;
    if (runRow && !isSnaMesaWritePolicyLocked(runRow.data) && ir?.enabled && ir.pending.length > 0) {
      const reclaimedCombatantIds = new Set(lockedLeases.map((l) => l.combatantId));
      const nextData = structuredClone(runRow.data);
      const nextIr = nextData.combat.interactiveRolls!;
      const nowMs = ctx.now.getTime();
      let touched = false;
      for (const req of nextIr.pending) {
        if (req.status !== "pending" || !reclaimedCombatantIds.has(req.actorId)) continue;
        if (nextIr.timerMode === "timed-10s" && !nextIr.timerPaused) {
          const refreshedDeadline = nowMs + req.timeoutMs;
          if (req.deadlineAtMs === null || req.deadlineAtMs < refreshedDeadline) {
            req.deadlineAtMs = refreshedDeadline;
            req.version += 1;
            touched = true;
          }
        }
      }
      if (touched) {
        nextIr.revision += 1;
        await tx
          .update(gmEncounterRun)
          .set({ data: nextData, updatedAt: ctx.now })
          .where(eq(gmEncounterRun.id, runRow.id));
      }
    }
  }

  const heroIds = Array.from(new Set(lockedLeases.map((l) => l.gmHeroId)));
  const heroes = await tx
    .select({ id: gmHero.id, name: gmHero.name })
    .from(gmHero)
    .where(and(eq(gmHero.campaignId, ctx.campaignId), inArray(gmHero.id, heroIds)));
  const heroNameById = new Map(heroes.map((h) => [h.id, h.name]));

  const reclaimed: Array<{
    leaseId: string;
    heroId: string;
    heroName: string;
    controller: GmPcLeaseController;
  }> = [];

  for (const lease of lockedLeases) {
    await tx
      .update(gmPcControlLease)
      .set({
        status: "revoked",
        revocationReason: "owner_returned",
        revokedByUserId: ctx.userId,
        revokedAt: ctx.now,
        revision: lease.revision + 1,
        updatedAt: ctx.now,
      })
      .where(eq(gmPcControlLease.id, lease.id));

    const heroName = heroNameById.get(lease.gmHeroId) ?? "Herói";
    reclaimed.push({
      leaseId: lease.id,
      heroId: lease.gmHeroId,
      heroName,
      controller: lease.controller,
    });

    await appendGmSessionEventTx(tx, {
      campaignId: ctx.campaignId,
      sessionId: ctx.sessionId,
      visibility: "public",
      kind: "system",
      actorUserId: ctx.userId,
      summary: `${ctx.memberAlias} retornou à mesa e retomou automaticamente o controle de ${heroName} (antes sob ${PC_LEASE_CONTROLLER_LABELS[lease.controller]}).`,
      payload: {
        source: "pc_control_lease",
        event: "owner_returned",
        leaseId: lease.id,
        gmHeroId: lease.gmHeroId,
        combatantId: lease.combatantId,
        previousController: lease.controller,
      },
    });
  }

  await tx
    .update(gmSession)
    .set({ revision: sess.revision + 1, updatedAt: ctx.now })
    .where(eq(gmSession.id, sess.id));

  return reclaimed;
}

/**
 * Consulta leases ativas da sessão (resumo seguro para GM ou dono).
 */
export async function listSessionPcControlLeases(
  userId: string,
  campaignId: string,
  sessionId: string,
): Promise<{
  featureEnabled: boolean;
  revision: number;
  activeLeases: PublicPcControlLeaseView[];
}> {
  return db.transaction(
    async (tx) => {
      const [member] = await tx
        .select({ role: gmMember.role })
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, campaignId),
            eq(gmMember.userId, userId),
            eq(gmMember.status, "active"),
          ),
        );
      if (!member) throw new GmCampaignError("Sessão indisponível.", 404);

      const [sess] = await tx
        .select({
          id: gmSession.id,
          revision: gmSession.revision,
          activeRunId: gmSession.activeRunId,
        })
        .from(gmSession)
        .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)));
      if (!sess) throw new GmCampaignError("Sessão indisponível.", 404);

      const leases = sess.activeRunId
        ? await loadActivePcLeasesForRunTx(tx, {
            campaignId,
            sessionId: sess.id,
            encounterRunId: sess.activeRunId,
          })
        : [];

      const nowMs = Date.now();
      return {
        featureEnabled: isGmPcTemporaryControlEnabled(),
        revision: sess.revision,
        activeLeases: leases
          .filter((l) => l.expiresAtMs > nowMs)
          .map(toPublicPcLeaseView),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

/**
 * Concede uma lease temporária de controle tático para um PC comprovadamente ausente.
 * Chamável EXCLUSIVAMENTE pelo Mestre ativo da campanha, sob lock `gm_session -> gm_encounter_run`,
 * respeitando feature flag fail-closed, política da campanha, opt-in do jogador, presença strictly `absent`
 * e limite de 1 lease ativa por unidade. Nunca altera `gm_hero.owner_id`.
 */
export async function createPcControlLeaseAsGm(params: {
  gmUserId: string;
  campaignId: string;
  sessionId: string;
  rawInput: unknown;
}): Promise<{
  ok: true;
  revision: number;
  lease: PublicPcControlLeaseView;
}> {
  if (!isGmPcTemporaryControlEnabled()) {
    throw new GmCampaignError(
      "Controle temporário de jogador ausente está desligado neste ambiente (GM_PC_TEMPORARY_CONTROL_ENABLED=false).",
      503,
    );
  }

  const parsed = createPcControlLeaseSchema.safeParse(params.rawInput);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new GmCampaignError(
      first ? `Dados inválidos (${first.path.join(".") || "corpo"}): ${first.message}` : "Dados inválidos.",
      400,
    );
  }
  const input = parsed.data;
  const payloadHash = stableHash({ op: "create_pc_lease", ...input });

  try {
    return await db.transaction(async (tx) => {
      const [gmMemberRow] = await tx
        .select()
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, params.campaignId),
            eq(gmMember.userId, params.gmUserId),
            eq(gmMember.status, "active"),
          ),
        );
      if (!gmMemberRow) throw new GmCampaignError("Sessão indisponível.", 404);
      if (gmMemberRow.role !== "gm") {
        throw new GmCampaignError(
          "Apenas o mestre pode solicitar controle temporário de um herói ausente.",
          403,
        );
      }

      const [sess] = await tx
        .select()
        .from(gmSession)
        .where(
          and(
            eq(gmSession.id, params.sessionId),
            eq(gmSession.campaignId, params.campaignId),
          ),
        )
        .for("update");
      if (!sess) throw new GmCampaignError("Sessão indisponível.", 404);

      // Idempotência
      const [prior] = await tx
        .select()
        .from(gmCommand)
        .where(
          and(
            eq(gmCommand.sessionId, sess.id),
            eq(gmCommand.actorId, params.gmUserId),
            eq(gmCommand.idempotencyKey, input.idempotencyKey),
          ),
        );
      if (prior) {
        if (prior.payloadHash !== payloadHash) {
          throw new GmCampaignError(
            "Chave de idempotência reutilizada com solicitação diferente.",
            409,
            sess.revision,
          );
        }
        return prior.receipt as {
          ok: true;
          revision: number;
          lease: PublicPcControlLeaseView;
        };
      }

      if (sess.revision !== input.expectedRevision) {
        throw new GmCampaignError(
          "A mesa foi atualizada por outro participante. Sincronize antes de assumir controle.",
          409,
          sess.revision,
        );
      }
      if (sess.phase !== "combat" || !sess.activeRunId) {
        throw new GmCampaignError(
          "Controle temporário só pode ser concedido durante um combate ativo.",
          409,
          sess.revision,
        );
      }

      const [camp] = await tx
        .select()
        .from(gmCampaign)
        .where(eq(gmCampaign.id, params.campaignId));
      if (!camp || camp.status === "archived") {
        throw new GmCampaignError("Campanha indisponível.", 404);
      }

      const campaignPolicy = normalizeCampaignAbsencePolicy(
        camp.settings?.absenceControlPolicy,
      );
      if (!campaignPolicy.allowTemporaryControl) {
        throw new GmCampaignError(
          "A política desta campanha não permite controle temporário de jogadores ausentes.",
          403,
        );
      }
      if (input.controller === "gm_manual" && !campaignPolicy.allowGmManual) {
        throw new GmCampaignError(
          "A política da campanha não autoriza controle Manual pelo Mestre.",
          403,
        );
      }
      if (input.controller === "game_ai" && !campaignPolicy.allowLocalAi) {
        throw new GmCampaignError(
          "A política da campanha não autoriza controle Automático pela IA local.",
          403,
        );
      }

      const [runRow] = await tx
        .select()
        .from(gmEncounterRun)
        .where(
          and(
            eq(gmEncounterRun.id, sess.activeRunId),
            eq(gmEncounterRun.sessionId, sess.id),
          ),
        )
        .for("update");
      if (!runRow || runRow.status !== "active" || runRow.data.combat.status !== "active") {
        throw new GmCampaignError("Não há encontro ativo em andamento.", 409, sess.revision);
      }

      assertNoSnaMesaWritePolicy(runRow.data,sess.revision);
      const target = runRow.data.combat.combatants.find((c) => c.id === input.combatantId);
      if (!target) {
        throw new GmCampaignError("Combatente não encontrado neste encontro.", 404);
      }
      if (target.team !== "party" || !target.ownerId) {
        throw new GmCampaignError(
          "Apenas heróis pertencentes a jogadores utilizam controle temporário (criaturas sem dono já têm controle Manual/IA).",
          400,
        );
      }

      const [heroRow] = await tx
        .select()
        .from(gmHero)
        .where(
          and(
            eq(gmHero.id, target.id),
            eq(gmHero.campaignId, params.campaignId),
            eq(gmHero.ownerId, target.ownerId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        );
      if (!heroRow) {
        throw new GmCampaignError("Herói de jogador inválido nesta campanha.", 404);
      }

      const [ownerMemberRow] = await tx
        .select()
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, params.campaignId),
            eq(gmMember.userId, heroRow.ownerId),
            eq(gmMember.status, "active"),
          ),
        );
      if (!ownerMemberRow) {
        throw new GmCampaignError("Dono do herói não é membro ativo desta campanha.", 403);
      }

      const now = new Date();
      const nowMs = now.getTime();

      // Verifica presença real autenticada nesta sessão (NUNCA confia no front!)
      const presenceMap = await loadSessionPresenceMapTx(tx, {
        campaignId: params.campaignId,
        sessionId: sess.id,
        sessionOpenedAt: sess.openedAt,
        memberUserIds: [heroRow.ownerId],
        nowMs,
      });
      const ownerPresence = presenceMap.get(heroRow.ownerId) ?? "indeterminate";
      if (ownerPresence === "online") {
        throw new GmCampaignError(
          `${ownerMemberRow.alias} está Online na mesa — jogadores presentes não podem ser substituídos.`,
          409,
          sess.revision,
        );
      }
      if (ownerPresence !== "absent") {
        throw new GmCampaignError(
          `A presença de ${ownerMemberRow.alias} está Indeterminada. Aguarde confirmação de ausência ou use Pular turno.`,
          409,
          sess.revision,
        );
      }

      // Verifica opt-in explícito do jogador dono
      const ownerPref = normalizeMemberAbsencePreference(ownerMemberRow.absencePreference);
      if (input.controller === "gm_manual" && !ownerPref.allowGmManual) {
        throw new GmCampaignError(
          `${ownerMemberRow.alias} não autorizou controle Manual pelo Mestre durante ausência. Use Aguardar, Pular turno ou Ensaio.`,
          403,
        );
      }
      if (input.controller === "game_ai" && !ownerPref.allowLocalAi) {
        throw new GmCampaignError(
          `${ownerMemberRow.alias} não autorizou IA local durante ausência. Use Aguardar, Pular turno ou Ensaio.`,
          403,
        );
      }

      // Garante que recursos solicitados nunca excedam a autorização do dono
      if (
        (input.allowedResources.allowConsumables && !ownerPref.resources.allowConsumables) ||
        (input.allowedResources.allowSpellSlots && !ownerPref.resources.allowSpellSlots) ||
        (input.allowedResources.allowDailyAbilities && !ownerPref.resources.allowDailyAbilities) ||
        (input.allowedResources.allowArtifactPowers && !ownerPref.resources.allowArtifactPowers)
      ) {
        throw new GmCampaignError(
          `Recursos solicitados excedem a permissão definida por ${ownerMemberRow.alias}.`,
          403,
        );
      }

      // Expira qualquer lease vencida antiga no mesmo combatente antes de checar duplicidade
      const existingActive = await tx
        .select()
        .from(gmPcControlLease)
        .where(
          and(
            eq(gmPcControlLease.encounterRunId, runRow.id),
            eq(gmPcControlLease.combatantId, target.id),
            eq(gmPcControlLease.status, "active"),
          ),
        )
        .for("update");
      for (const old of existingActive) {
        if (old.expiresAt.getTime() <= nowMs) {
          await tx
            .update(gmPcControlLease)
            .set({
              status: "expired",
              revocationReason: "ttl_expired",
              updatedAt: now,
            })
            .where(eq(gmPcControlLease.id, old.id));
        } else {
          throw new GmCampaignError(
            `${heroRow.name} já possui uma concessão temporária ativa. Devolva ou revogue a atual antes de criar outra.`,
            409,
            sess.revision,
          );
        }
      }

      const activePeerLease = await findActivePeerDelegationLeaseForHeroTx(tx, {
        campaignId: params.campaignId,
        sessionId: sess.id,
        gmHeroId: heroRow.id,
        combatantId: target.id,
        activeRunId: runRow.id,
        nowMs,
      });
      if (activePeerLease) {
        throw new GmCampaignError(
          `${heroRow.name} está sob delegação voluntária ativa para ${activePeerLease.recipientAlias}. Encerre a delegação antes de assumir controle temporário por ausência.`,
          409,
          sess.revision,
        );
      }

      const leaseId = randomUUID();
      const expiresAt = new Date(nowMs + input.ttlMinutes * 60 * 1000);
      const startRound = runRow.data.combat.round;
      const startTurnIndex = runRow.data.combat.turnIndex;
      const maxRound =
        input.scopeKind === "max_rounds"
          ? startRound + Math.max(0, (input.maxRoundsCount ?? 1) - 1)
          : null;
      const allowedActionKinds = actionKindsForResources(input.allowedResources);
      const allowedResourceKinds = resourcePermissionsToKinds(input.allowedResources);
      const aiTactic = input.aiTactic ?? ownerPref.preferredAiTactic;

      const [inserted] = await tx
        .insert(gmPcControlLease)
        .values({
          id: leaseId,
          campaignId: params.campaignId,
          sessionId: sess.id,
          encounterRunId: runRow.id,
          gmHeroId: heroRow.id,
          combatantId: target.id,
          ownerUserId: heroRow.ownerId,
          grantedByGmUserId: params.gmUserId,
          grantedByUserId: params.gmUserId,
          delegateUserId: null,
          grantOrigin: "punctual_absence",
          controller: input.controller,
          authorizedClientId: null,
          authorizedGrantId: null,
          reason: input.reason,
          policyVersion: ownerPref.policyVersion,
          scopeKind: input.scopeKind,
          allowedActionKinds,
          allowedResourceKinds,
          aiTactic,
          startRound,
          startTurnIndex,
          maxRound,
          status: "active",
          revocationReason: null,
          revokedByUserId: null,
          revokedAt: null,
          completedAt: null,
          revision: 1,
          createdAt: now,
          updatedAt: now,
          expiresAt,
        })
        .returning();

      const nextRevision = sess.revision + 1;
      await tx
        .update(gmSession)
        .set({ revision: nextRevision, updatedAt: now })
        .where(eq(gmSession.id, sess.id));

      const controllerLabel = PC_LEASE_CONTROLLER_LABELS[input.controller];
      const scopeLabel = PC_LEASE_SCOPE_LABELS[input.scopeKind];

      await appendGmSessionEventTx(tx, {
        campaignId: params.campaignId,
        sessionId: sess.id,
        visibility: "public",
        kind: "system",
        actorUserId: params.gmUserId,
        summary: `Controle temporário ativado para ${heroRow.name} (${controllerLabel} · ${scopeLabel}) enquanto ${ownerMemberRow.alias} está ausente.`,
        payload: {
          source: "pc_control_lease",
          event: "granted",
          leaseId,
          gmHeroId: heroRow.id,
          combatantId: target.id,
          ownerUserId: heroRow.ownerId,
          controller: input.controller,
          scopeKind: input.scopeKind,
          allowedResourceKinds,
        },
      });

      await appendGmSessionEventTx(tx, {
        campaignId: params.campaignId,
        sessionId: sess.id,
        visibility: "gm-secret",
        kind: "system",
        actorUserId: params.gmUserId,
        summary: `[Auditoria · Controle temporário] ${heroRow.name} -> ${controllerLabel} (escopo: ${scopeLabel}, motivo: ${input.reason}, recursos: ${allowedResourceKinds.join(", ")}).`,
        payload: {
          source: "pc_control_lease",
          event: "granted_audit",
          leaseId,
          gmHeroId: heroRow.id,
          ownerUserId: heroRow.ownerId,
          grantedByGmUserId: params.gmUserId,
          grantedByUserId: params.gmUserId,
          delegateUserId: null,
          grantOrigin: "punctual_absence",
          controller: input.controller,
          reason: input.reason,
          policyVersion: ownerPref.policyVersion,
          scopeKind: input.scopeKind,
          maxRound,
          aiTactic,
          allowedActionKinds,
          allowedResourceKinds,
          expiresAt: expiresAt.toISOString(),
        },
      });

      const receipt = {
        ok: true as const,
        revision: nextRevision,
        lease: toPublicPcLeaseView(rowToPcLeaseRecord(inserted!)),
      };

      await tx.insert(gmCommand).values({
        id: randomUUID(),
        campaignId: params.campaignId,
        sessionId: sess.id,
        actorId: params.gmUserId,
        idempotencyKey: input.idempotencyKey,
        payloadHash,
        resultingRevision: nextRevision,
        receipt: receipt as unknown as Record<string, unknown>,
        createdAt: now,
      });

      return receipt;
    });
  } catch (err) {
    if (isMissingRelationError(err)) {
      throw new GmCampaignError(
        "Tabela de controle temporário pendente de migração (execute npm run db:migrate).",
        503,
      );
    }
    if (isUniqueViolationError(err)) {
      throw new GmCampaignError(
        "Já existe uma concessão temporária ativa para este herói neste encontro.",
        409,
      );
    }
    throw err;
  }
}

/**
 * Revoga ("Devolver controle" pelo Mestre) ou retoma ("Retomar controle" pelo dono) uma lease ativa.
 * Sempre permitido mesmo quando a feature flag estiver desligada (suporte seguro a rollback e retorno).
 */
export async function revokeOrReclaimPcControlLease(params: {
  userId: string;
  campaignId: string;
  sessionId: string;
  leaseId: string;
  action: "revoke" | "reclaim";
  reason?: string;
}): Promise<{ ok: true; revision: number; status: "revoked" }> {
  return db.transaction(async (tx) => {
    const [member] = await tx
      .select()
      .from(gmMember)
      .where(
        and(
          eq(gmMember.campaignId, params.campaignId),
          eq(gmMember.userId, params.userId),
          eq(gmMember.status, "active"),
        ),
      );
    if (!member) throw new GmCampaignError("Sessão indisponível.", 404);

    const [sess] = await tx
      .select({
        id: gmSession.id,
        revision: gmSession.revision,
        activeRunId: gmSession.activeRunId,
      })
      .from(gmSession)
      .where(
        and(
          eq(gmSession.id, params.sessionId),
          eq(gmSession.campaignId, params.campaignId),
        ),
      )
      .for("update");
    if (!sess) throw new GmCampaignError("Sessão indisponível.", 404);

    let leaseRow: typeof gmPcControlLease.$inferSelect | undefined;
    try {
      const [row] = await tx
        .select()
        .from(gmPcControlLease)
        .where(
          and(
            eq(gmPcControlLease.id, params.leaseId),
            eq(gmPcControlLease.sessionId, sess.id),
            eq(gmPcControlLease.campaignId, params.campaignId),
          ),
        )
        .for("update");
      leaseRow = row;
    } catch (err) {
      if (isMissingRelationError(err)) {
        throw new GmCampaignError("Concessão não encontrada.", 404);
      }
      throw err;
    }
    if (!leaseRow) throw new GmCampaignError("Concessão temporária não encontrada.", 404);

    const isGm = member.role === "gm";
    const isOwner = leaseRow.ownerUserId === params.userId;

    if (params.action === "revoke" && !isGm && !isOwner) {
      throw new GmCampaignError("Apenas o mestre ou o dono do herói pode revogar o controle.", 403);
    }
    if (params.action === "reclaim" && !isOwner) {
      throw new GmCampaignError("Apenas o dono do herói pode retomar o controle.", 403);
    }

    if (leaseRow.status !== "active") {
      return { ok: true, revision: sess.revision, status: "revoked" };
    }

    const now = new Date();
    const revocationReason =
      params.action === "reclaim" || isOwner
        ? "owner_reclaimed"
        : params.reason?.trim() || "gm_returned";

    await tx
      .update(gmPcControlLease)
      .set({
        status: "revoked",
        revocationReason,
        revokedByUserId: params.userId,
        revokedAt: now,
        revision: leaseRow.revision + 1,
        updatedAt: now,
      })
      .where(eq(gmPcControlLease.id, leaseRow.id));

    // Garante liveness de rolagens pendentes do herói ao devolver/retomar o controle:
    // em modo narrativo sem prazo a pendência permanece viva para o dono; em modo 10s ativo, renova uma janela justa.
    if (sess.activeRunId) {
      const [runRow] = await tx
        .select()
        .from(gmEncounterRun)
        .where(
          and(
            eq(gmEncounterRun.id, sess.activeRunId),
            eq(gmEncounterRun.sessionId, sess.id),
          ),
        )
        .for("update");
      const ir = runRow?.data.combat.interactiveRolls;
      if (runRow && !isSnaMesaWritePolicyLocked(runRow.data) && ir?.enabled && ir.pending.length > 0) {
        const nextData = structuredClone(runRow.data);
        const nextIr = nextData.combat.interactiveRolls!;
        const nowMs = now.getTime();
        let touched = false;
        for (const req of nextIr.pending) {
          if (req.status !== "pending" || req.actorId !== leaseRow.combatantId) continue;
          if (nextIr.timerMode === "timed-10s" && !nextIr.timerPaused) {
            const refreshedDeadline = nowMs + req.timeoutMs;
            if (req.deadlineAtMs === null || req.deadlineAtMs < refreshedDeadline) {
              req.deadlineAtMs = refreshedDeadline;
              req.version += 1;
              touched = true;
            }
          }
        }
        if (touched) {
          nextIr.revision += 1;
          await tx
            .update(gmEncounterRun)
            .set({ data: nextData, updatedAt: now })
            .where(eq(gmEncounterRun.id, runRow.id));
        }
      }
    }

    const nextRevision = sess.revision + 1;
    await tx
      .update(gmSession)
      .set({ revision: nextRevision, updatedAt: now })
      .where(eq(gmSession.id, sess.id));

    const [hero] = await tx
      .select({ name: gmHero.name })
      .from(gmHero)
      .where(eq(gmHero.id, leaseRow.gmHeroId));
    const heroName = hero?.name ?? "Herói";

    await appendGmSessionEventTx(tx, {
      campaignId: params.campaignId,
      sessionId: sess.id,
      visibility: "public",
      kind: "system",
      actorUserId: params.userId,
      summary:
        isOwner
          ? `${member.alias} retomou manualmente o controle de ${heroName}.`
          : `Mestre devolveu o controle temporário de ${heroName} ao jogador.`,
      payload: {
        source: "pc_control_lease",
        event: isOwner ? "owner_reclaimed" : "gm_returned",
        leaseId: leaseRow.id,
        gmHeroId: leaseRow.gmHeroId,
        combatantId: leaseRow.combatantId,
        revocationReason,
      },
    });

    return { ok: true, revision: nextRevision, status: "revoked" };
  });
}

/**
 * Helper seguro para limpar leases expiradas/revogadas em tempo de execução quando o resolver central
 * detecta TTL expirado ou retorno do dono durante uma tentativa de comando.
 */
export async function syncStalePcLeaseStatusTx(
  tx: Tx,
  params: {
    leaseId: string;
    nextStatus: "revoked" | "expired" | "completed";
    reason: string;
    revokedByUserId?: string;
    now: Date;
  },
): Promise<void> {
  try {
    const [existing] = await tx
      .select({ id: gmPcControlLease.id, status: gmPcControlLease.status, revision: gmPcControlLease.revision })
      .from(gmPcControlLease)
      .where(eq(gmPcControlLease.id, params.leaseId))
      .for("update");
    if (!existing || existing.status !== "active") return;
    await tx
      .update(gmPcControlLease)
      .set({
        status: params.nextStatus,
        revocationReason: params.reason,
        revokedByUserId: params.nextStatus === "revoked" ? (params.revokedByUserId ?? null) : null,
        revokedAt: params.nextStatus === "revoked" ? params.now : null,
        completedAt: params.nextStatus === "completed" ? params.now : null,
        revision: existing.revision + 1,
        updatedAt: params.now,
      })
      .where(eq(gmPcControlLease.id, existing.id));
  } catch (err) {
    if (!isMissingRelationError(err)) throw err;
  }
}

/**
 * Cria uma concessão temporária por encontro (`grant_origin = 'session_total_absence'`)
 * a partir da decisão de ausência total com cobertura autorizada na sessão,
 * sempre revalidando flag, política da campanha, consentimento atual do dono e presença live.
 */
export async function createSessionTotalAbsenceLeaseTx(
  tx: Tx,
  params: {
    campaignId: string;
    sessionId: string;
    sessionOpenedAt: Date;
    encounterRunId: string;
    gmUserId: string;
    heroId: string;
    heroName: string;
    ownerUserId: string;
    ownerAlias: string;
    campaignPolicy: GmCampaignAbsencePolicy;
    ownerPref: GmMemberAbsencePreference;
    controller: GmSessionCoverageController;
    aiTactic?: GmPcTacticalPosture | null;
    allowedResources?: GmPcResourcePermissions | null;
    reason?: string;
    startRound: number;
    startTurnIndex: number;
    now: Date;
  },
): Promise<
  | { ok: true; lease: GmPcControlLeaseRecord }
  | { ok: false; code: string; message: string }
> {
  const nowMs = params.now.getTime();
  const consent = validateSessionCoverageConsent({
    featureEnabled: isGmPcTemporaryControlEnabled(),
    campaignPolicy: params.campaignPolicy,
    ownerPref: params.ownerPref,
    ownerAlias: params.ownerAlias,
    controller: params.controller,
    requestedResources: params.allowedResources,
  });
  if (!consent.ok) {
    return { ok: false, code: consent.code, message: consent.message };
  }

  // Revalida presença live: se o dono já estiver Online, NÃO cria lease (ele mesmo joga!)
  const presenceMap = await loadSessionPresenceMapTx(tx, {
    campaignId: params.campaignId,
    sessionId: params.sessionId,
    sessionOpenedAt: params.sessionOpenedAt,
    memberUserIds: [params.ownerUserId],
    nowMs,
  });
  const ownerPresence = presenceMap.get(params.ownerUserId) ?? "indeterminate";
  if (ownerPresence === "online") {
    return {
      ok: false,
      code: "OWNER_ONLINE",
      message: `${params.ownerAlias} está Online na mesa; cobertura automática não foi criada para ${params.heroName}.`,
    };
  }

  try {
    const existingActive = await tx
      .select()
      .from(gmPcControlLease)
      .where(
        and(
          eq(gmPcControlLease.encounterRunId, params.encounterRunId),
          eq(gmPcControlLease.combatantId, params.heroId),
          eq(gmPcControlLease.status, "active"),
        ),
      )
      .for("update");
    for (const old of existingActive) {
      if (old.expiresAt.getTime() <= nowMs) {
        await tx
          .update(gmPcControlLease)
          .set({
            status: "expired",
            revocationReason: "ttl_expired",
            updatedAt: params.now,
          })
          .where(eq(gmPcControlLease.id, old.id));
      } else {
        return {
          ok: false,
          code: "LEASE_ALREADY_ACTIVE",
          message: `${params.heroName} já possui concessão temporária ativa neste encontro.`,
        };
      }
    }

    const activePeerLease = await findActivePeerDelegationLeaseForHeroTx(tx, {
      campaignId: params.campaignId,
      sessionId: params.sessionId,
      gmHeroId: params.heroId,
      combatantId: params.heroId,
      activeRunId: params.encounterRunId,
      nowMs,
    });
    if (activePeerLease) {
      return {
        ok: false,
        code: "LEASE_ALREADY_ACTIVE",
        message: `${params.heroName} está sob delegação voluntária ativa para ${activePeerLease.recipientAlias}.`,
      };
    }

    const leaseId = randomUUID();
    const expiresAt = new Date(nowMs + MAX_PC_LEASE_TTL_MINUTES * 60 * 1000);
    const allowedActionKinds = actionKindsForResources(consent.effectiveResources);
    const allowedResourceKinds = resourcePermissionsToKinds(consent.effectiveResources);
    const aiTactic = params.aiTactic ?? params.ownerPref.preferredAiTactic;
    const reason =
      params.reason?.trim() ||
      `Ausência total na sessão com cobertura autorizada (${params.ownerAlias})`;

    const [inserted] = await tx
      .insert(gmPcControlLease)
      .values({
        id: leaseId,
        campaignId: params.campaignId,
        sessionId: params.sessionId,
        encounterRunId: params.encounterRunId,
        gmHeroId: params.heroId,
        combatantId: params.heroId,
        ownerUserId: params.ownerUserId,
        grantedByGmUserId: params.gmUserId,
        grantedByUserId: params.gmUserId,
        delegateUserId: null,
        grantOrigin: "session_total_absence",
        controller: params.controller,
        authorizedClientId: null,
        authorizedGrantId: null,
        reason,
        policyVersion: params.ownerPref.policyVersion,
        scopeKind: "until_encounter_end",
        allowedActionKinds,
        allowedResourceKinds,
        aiTactic,
        startRound: params.startRound,
        startTurnIndex: params.startTurnIndex,
        maxRound: null,
        status: "active",
        revocationReason: null,
        revokedByUserId: null,
        revokedAt: null,
        completedAt: null,
        revision: 1,
        createdAt: params.now,
        updatedAt: params.now,
        expiresAt,
      })
      .returning();

    const controllerLabel = PC_LEASE_CONTROLLER_LABELS[params.controller];
    await appendGmSessionEventTx(tx, {
      campaignId: params.campaignId,
      sessionId: params.sessionId,
      visibility: "public",
      kind: "system",
      actorUserId: params.gmUserId,
      summary: `Cobertura de sessão ativada para ${params.heroName} neste encontro (${controllerLabel} · até o fim do encontro ou retorno de ${params.ownerAlias}).`,
      payload: {
        source: "pc_control_lease",
        event: "session_coverage_granted",
        grantOrigin: "session_total_absence",
        leaseId,
        gmHeroId: params.heroId,
        combatantId: params.heroId,
        ownerUserId: params.ownerUserId,
        controller: params.controller,
        allowedResourceKinds,
      },
    });

    await appendGmSessionEventTx(tx, {
      campaignId: params.campaignId,
      sessionId: params.sessionId,
      visibility: "gm-secret",
      kind: "system",
      actorUserId: params.gmUserId,
      summary: `[Auditoria · Cobertura de sessão] ${params.heroName} -> ${controllerLabel} (origem: session_total_absence, política v${params.ownerPref.policyVersion}, recursos: ${allowedResourceKinds.join(", ")}).`,
      payload: {
        source: "pc_control_lease",
        event: "session_coverage_granted_audit",
        grantOrigin: "session_total_absence",
        leaseId,
        gmHeroId: params.heroId,
        ownerUserId: params.ownerUserId,
        grantedByGmUserId: params.gmUserId,
        controller: params.controller,
        reason,
        policyVersion: params.ownerPref.policyVersion,
        aiTactic,
        allowedActionKinds,
        allowedResourceKinds,
        expiresAt: expiresAt.toISOString(),
      },
    });

    return { ok: true, lease: rowToPcLeaseRecord(inserted!) };
  } catch (err) {
    if (isMissingRelationError(err)) {
      return {
        ok: false,
        code: "MIGRATION_PENDING",
        message: "Tabela de controle temporário pendente de migração.",
      };
    }
    if (isUniqueViolationError(err)) {
      return {
        ok: false,
        code: "LEASE_ALREADY_ACTIVE",
        message: `${params.heroName} já possui uma concessão ativa neste encontro.`,
      };
    }
    throw err;
  }
}

/**
 * Revoga leases ativas com origem `session_total_absence` para um herói específico na sessão
 * (ex.: Mestre devolveu herói para `available` ou mudou para `absent_excluded`).
 */
export async function revokeSessionCoverageLeasesForHeroTx(
  tx: Tx,
  params: {
    campaignId: string;
    sessionId: string;
    heroId: string;
    actorUserId: string;
    reason: string;
    now: Date;
  },
): Promise<number> {
  try {
    const activeRows = await tx
      .select()
      .from(gmPcControlLease)
      .where(
        and(
          eq(gmPcControlLease.campaignId, params.campaignId),
          eq(gmPcControlLease.sessionId, params.sessionId),
          eq(gmPcControlLease.gmHeroId, params.heroId),
          eq(gmPcControlLease.grantOrigin, "session_total_absence"),
          eq(gmPcControlLease.status, "active"),
        ),
      )
      .for("update");
    for (const row of activeRows) {
      await tx
        .update(gmPcControlLease)
        .set({
          status: "revoked",
          revocationReason: params.reason,
          revokedByUserId: params.actorUserId,
          revokedAt: params.now,
          revision: row.revision + 1,
          updatedAt: params.now,
        })
        .where(eq(gmPcControlLease.id, row.id));
    }
    return activeRows.length;
  } catch (err) {
    if (isMissingRelationError(err)) return 0;
    throw err;
  }
}
