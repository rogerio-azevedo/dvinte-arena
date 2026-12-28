import { createHash, randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  gmCampaign,
  gmCommand,
  gmEncounterRun,
  gmHero,
  gmMember,
  gmSession,
  gmSessionParticipation,
} from "@/lib/db/schema";
import { alignmentRestrictionForBuild } from "@/lib/game/alignment";
import {
  reconcileSessionSceneParty,
  reinforceHeroIntoCombat,
  syncRunAooClock,
} from "@/lib/game/gm-campaign/engine";
import {
  normalizeCampaignAbsencePolicy,
  normalizeMemberAbsencePreference,
  PC_LEASE_CONTROLLER_LABELS,
  type GmCampaignAbsencePolicy,
  type GmMemberAbsencePreference,
  type GmPcResourcePermissions,
  type GmPcTacticalPosture,
} from "@/lib/game/gm-campaign/pc-control";
import {
  computeSessionSettlementPreview,
  filterEffectiveSessionHeroes,
  normalizeCampaignAbsenceRewardPolicy,
  PARTICIPATION_MODE_LABELS,
  sessionParticipationMutationSchema,
  toPublicSessionParticipationView,
  validateSessionCoverageConsent,
  type GmLateArrivalNotice,
  type GmSessionCoverageController,
  type GmSessionParticipationMode,
  type GmSessionParticipationRecord,
  type PublicSessionParticipationView,
} from "@/lib/game/gm-campaign/session-participation";
import type { GmHeroMemberView } from "@/lib/game/gm-campaign/types";
import { loadCampaignHeroArtifactPowersInTx } from "./artifacts-store";
import { GmCampaignError } from "./errors";
import { isGmPcTemporaryControlEnabled } from "./flag";
import {
  createSessionTotalAbsenceLeaseTx,
  reclaimOwnerLeasesOnPresenceTx,
  revokeSessionCoverageLeasesForHeroTx,
} from "./pc-control-store";
import {
  findActivePeerDelegationLeaseForHeroTx,
  revokePeerDelegationsForScopeTx,
} from "./peer-delegation-store";
import { loadSessionPresenceMapTx } from "./presence-store";
import { resolveVerifiedExceptionsForCampaignHero } from "./prestige-alignment-exception";
import {
  appendGmSessionEventTx,
  loadCampaignHeroCompanionsForHeroesTx,
  loadHeroesWithMembersTx,
  loadVerifiedEnlargeCarryForHeroesTx,
} from "./store";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "42P01" || code === "42703";
}

function stableHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export function rowToSessionParticipationRecord(
  row: typeof gmSessionParticipation.$inferSelect,
): GmSessionParticipationRecord {
  return {
    sessionId: row.sessionId,
    campaignId: row.campaignId,
    gmHeroId: row.gmHeroId,
    ownerUserId: row.ownerUserId,
    mode: row.mode,
    deferredAfterRunId: row.deferredAfterRunId ?? null,
    coverageController: row.coverageController ?? null,
    coverageAiTactic: row.coverageAiTactic ?? null,
    coverageAllowedResources: row.coverageAllowedResources
      ? { ...row.coverageAllowedResources }
      : null,
    coveragePolicyVersion: row.coveragePolicyVersion ?? null,
    wasEverExcluded: row.wasEverExcluded,
    wasEverCovered: row.wasEverCovered,
    reason: row.reason,
    decidedByUserId: row.decidedByUserId,
    decidedAtMs: row.decidedAt.getTime(),
    lateArrivalDetectedAtMs: row.lateArrivalDetectedAt
      ? row.lateArrivalDetectedAt.getTime()
      : null,
    lateArrivalAcknowledgedAtMs: row.lateArrivalAcknowledgedAt
      ? row.lateArrivalAcknowledgedAt.getTime()
      : null,
    rejoinedAtMs: row.rejoinedAt ? row.rejoinedAt.getTime() : null,
    revision: row.revision,
  };
}

/**
 * Carrega o mapa de participação por `gmHeroId` para a sessão.
 * Fail-closed em compatibilidade de schema: se a tabela ainda não existir (`42P01`),
 * retorna mapa vazio (todos os heróis ativos seguem como `"available"`).
 */
export async function loadSessionParticipationMapTx(
  tx: Tx,
  params: { campaignId: string; sessionId: string },
  options?: { forUpdate?: boolean },
): Promise<Map<string, GmSessionParticipationRecord>> {
  const result = new Map<string, GmSessionParticipationRecord>();
  try {
    const query = tx
      .select()
      .from(gmSessionParticipation)
      .where(
        and(
          eq(gmSessionParticipation.sessionId, params.sessionId),
          eq(gmSessionParticipation.campaignId, params.campaignId),
        ),
      );
    const rows = options?.forUpdate ? await query.for("update") : await query;
    for (const row of rows) {
      result.set(row.gmHeroId, rowToSessionParticipationRecord(row));
    }
    return result;
  } catch (err) {
    if (isMissingRelationError(err)) return result;
    throw err;
  }
}

export interface InitialSessionParticipationEntry {
  heroId: string;
  mode: GmSessionParticipationMode;
  coverage?: {
    controller: GmSessionCoverageController;
    aiTactic?: GmPcTacticalPosture;
    allowedResources?: GmPcResourcePermissions;
  };
  reason?: string;
}

/**
 * Valida e grava as decisões iniciais de participação na abertura da sessão (`openGmSession`).
 * Preserva 100% do roster da campanha (`gm_hero.owner_id`, build, vitais e recursos).
 */
export async function initializeSessionParticipationTx(
  tx: Tx,
  params: {
    campaignId: string;
    sessionId: string;
    gmUserId: string;
    heroes: readonly GmHeroMemberView[];
    initialParticipation?: readonly InitialSessionParticipationEntry[];
    campaignPolicy: GmCampaignAbsencePolicy;
    memberPrefsByUserId: ReadonlyMap<
      string,
      { alias: string; absencePreference: GmMemberAbsencePreference }
    >;
    now: Date;
  },
): Promise<Map<string, GmSessionParticipationRecord>> {
  const result = new Map<string, GmSessionParticipationRecord>();
  if (params.heroes.length === 0) return result;

  const heroById = new Map(params.heroes.map((h) => [h.heroId, h]));
  const requestedByHeroId = new Map<string, InitialSessionParticipationEntry>();
  for (const item of params.initialParticipation ?? []) {
    if (!heroById.has(item.heroId)) {
      throw new GmCampaignError(
        "Um ou mais heróis informados na participação inicial não estão ativos nesta campanha.",
        400,
      );
    }
    requestedByHeroId.set(item.heroId, item);
  }

  const rowsToInsert: Array<typeof gmSessionParticipation.$inferInsert> = [];
  const excludedNames: string[] = [];
  const coveredLabels: string[] = [];

  for (const hero of params.heroes) {
    const req = requestedByHeroId.get(hero.heroId);
    const mode: GmSessionParticipationMode = req?.mode ?? "available";
    const reason = req?.reason?.trim() ?? "";

    let coverageController: GmSessionCoverageController | null = null;
    let coverageAiTactic: GmPcTacticalPosture | null = null;
    let coverageAllowedResources: GmPcResourcePermissions | null = null;
    let coveragePolicyVersion: number | null = null;

    if (mode === "absent_covered") {
      if (!req?.coverage) {
        throw new GmCampaignError(
          `Informe o controlador autorizado para ${hero.build.name}.`,
          400,
        );
      }
      const ownerInfo = params.memberPrefsByUserId.get(hero.userId);
      const ownerPref =
        ownerInfo?.absencePreference ?? normalizeMemberAbsencePreference(null);
      const ownerAlias = ownerInfo?.alias ?? hero.alias;
      const consent = validateSessionCoverageConsent({
        featureEnabled: isGmPcTemporaryControlEnabled(),
        campaignPolicy: params.campaignPolicy,
        ownerPref,
        ownerAlias,
        controller: req.coverage.controller,
        requestedResources: req.coverage.allowedResources,
      });
      if (!consent.ok) {
        throw new GmCampaignError(consent.message, consent.status, undefined, consent.code);
      }
      coverageController = req.coverage.controller;
      coverageAiTactic = req.coverage.aiTactic ?? ownerPref.preferredAiTactic;
      coverageAllowedResources = consent.effectiveResources;
      coveragePolicyVersion = ownerPref.policyVersion;
      coveredLabels.push(
        `${hero.build.name} (${PC_LEASE_CONTROLLER_LABELS[coverageController]})`,
      );
    } else if (mode === "absent_excluded") {
      excludedNames.push(hero.build.name);
    }

    rowsToInsert.push({
      sessionId: params.sessionId,
      campaignId: params.campaignId,
      gmHeroId: hero.heroId,
      ownerUserId: hero.userId,
      mode,
      deferredAfterRunId: null,
      coverageController,
      coverageAiTactic,
      coverageAllowedResources,
      coveragePolicyVersion,
      wasEverExcluded: mode === "absent_excluded",
      wasEverCovered: mode === "absent_covered",
      reason,
      decidedByUserId: params.gmUserId,
      decidedAt: params.now,
      lateArrivalDetectedAt: null,
      lateArrivalAcknowledgedAt: null,
      rejoinedAt: null,
      revision: 1,
      createdAt: params.now,
      updatedAt: params.now,
    });
  }

  try {
    const inserted = await tx
      .insert(gmSessionParticipation)
      .values(rowsToInsert)
      .returning();
    for (const row of inserted) {
      result.set(row.gmHeroId, rowToSessionParticipationRecord(row));
    }
  } catch (err) {
    if (isMissingRelationError(err)) {
      if ((params.initialParticipation ?? []).some((p) => p.mode !== "available")) {
        throw new GmCampaignError(
          "Tabela de participação na sessão pendente de migração (execute npm run db:migrate).",
          503,
        );
      }
      return result;
    }
    throw err;
  }

  if (excludedNames.length > 0 || coveredLabels.length > 0) {
    const parts: string[] = [];
    if (excludedNames.length > 0) {
      parts.push(`fora da sessão (seguir sem): ${excludedNames.join(", ")}`);
    }
    if (coveredLabels.length > 0) {
      parts.push(`com cobertura autorizada: ${coveredLabels.join(", ")}`);
    }
    await appendGmSessionEventTx(tx, {
      campaignId: params.campaignId,
      sessionId: params.sessionId,
      visibility: "public",
      kind: "system",
      actorUserId: params.gmUserId,
      summary: `Participação registrada na abertura da sessão — ${parts.join(" · ")}.`,
      payload: {
        source: "session_participation",
        event: "initialized",
        excludedHeroIds: rowsToInsert
          .filter((r) => r.mode === "absent_excluded")
          .map((r) => r.gmHeroId),
        coveredHeroIds: rowsToInsert
          .filter((r) => r.mode === "absent_covered")
          .map((r) => r.gmHeroId),
      },
    });
  }

  return result;
}

/**
 * Limpa marcações de exclusão adiada (`deferred_after_run_id`) ao encerrar um encontro,
 * efetivando a exclusão para a formação da cena e os próximos encontros.
 */
export async function clearDeferredExclusionsForRunTx(
  tx: Tx,
  params: { sessionId: string; runId: string; now: Date },
): Promise<number> {
  try {
    const updated = await tx
      .update(gmSessionParticipation)
      .set({
        deferredAfterRunId: null,
        updatedAt: params.now,
      })
      .where(
        and(
          eq(gmSessionParticipation.sessionId, params.sessionId),
          eq(gmSessionParticipation.deferredAfterRunId, params.runId),
        ),
      )
      .returning({ gmHeroId: gmSessionParticipation.gmHeroId });
    return updated.length;
  } catch (err) {
    if (isMissingRelationError(err)) return 0;
    throw err;
  }
}

/**
 * Callback coordenado para `POST /presence` (`status: "active"`):
 * 1) Revoga imediatamente quaisquer leases ativas do dono (`owner_returned`);
 * 2) Detecta chegada tardia em `gm_session_participation`:
 *    - Se estava `absent_covered`: transita automaticamente para `available` com `rejoinedAt = now`
 *      e `lateArrivalDetectedAt = now`, garantindo que o dono retoma a unidade presente e evita
 *      criação indevida de cobertura no próximo encontro;
 *    - Se estava `absent_excluded`: sinaliza `lateArrivalDetectedAt = now` para avisar o Mestre
 *      e oferecer reinclusão segura (ou reforço explícito durante combate), sem jamais mutar
 *      uma luta em curso de surpresa.
 * Desconexões breves (`leave` / timeout) NUNCA chamam este caminho e NUNCA alteram participação.
 */
export async function handleOwnerPresenceArrivalTx(
  tx: Tx,
  ctx: {
    campaignId: string;
    sessionId: string;
    userId: string;
    memberAlias: string;
    now: Date;
  },
) {
  const reclaimedLeases = await reclaimOwnerLeasesOnPresenceTx(tx, ctx);
  const alreadyBumpedSessionRevision = reclaimedLeases.length > 0;

  let participationRows: Array<typeof gmSessionParticipation.$inferSelect>;
  try {
    participationRows = await tx
      .select()
      .from(gmSessionParticipation)
      .where(
        and(
          eq(gmSessionParticipation.sessionId, ctx.sessionId),
          eq(gmSessionParticipation.campaignId, ctx.campaignId),
          eq(gmSessionParticipation.ownerUserId, ctx.userId),
        ),
      );
  } catch (err) {
    if (isMissingRelationError(err)) return reclaimedLeases;
    throw err;
  }

  const actionable = participationRows.filter(
    (r) => r.mode === "absent_covered" || r.mode === "absent_excluded",
  );
  if (actionable.length === 0) return reclaimedLeases;

  // Lock ordenado: gm_session -> gm_session_participation
  const [sess] = await tx
    .select({
      id: gmSession.id,
      phase: gmSession.phase,
      revision: gmSession.revision,
      activeRunId: gmSession.activeRunId,
    })
    .from(gmSession)
    .where(
      and(eq(gmSession.id, ctx.sessionId), eq(gmSession.campaignId, ctx.campaignId)),
    )
    .for("update");
  if (!sess || sess.phase === "closed") return reclaimedLeases;

  const lockedRows = await tx
    .select()
    .from(gmSessionParticipation)
    .where(
      and(
        eq(gmSessionParticipation.sessionId, ctx.sessionId),
        eq(gmSessionParticipation.campaignId, ctx.campaignId),
        eq(gmSessionParticipation.ownerUserId, ctx.userId),
      ),
    )
    .for("update");

  let activeCombatantIds = new Set<string>();
  if (sess.activeRunId) {
    const [runRow] = await tx
      .select({ data: gmEncounterRun.data })
      .from(gmEncounterRun)
      .where(
        and(
          eq(gmEncounterRun.id, sess.activeRunId),
          eq(gmEncounterRun.sessionId, sess.id),
        ),
      );
    if (runRow) {
      activeCombatantIds = new Set(runRow.data.combat.combatants.map((c) => c.id));
    }
  }

  const heroIds = Array.from(new Set(lockedRows.map((r) => r.gmHeroId)));
  const heroRows =
    heroIds.length > 0
      ? await tx
          .select({ id: gmHero.id, name: gmHero.name })
          .from(gmHero)
          .where(and(eq(gmHero.campaignId, ctx.campaignId), inArray(gmHero.id, heroIds)))
      : [];
  const heroNameById = new Map(heroRows.map((h) => [h.id, h.name]));

  let touchedSession = false;

  for (const row of lockedRows) {
    const heroName = heroNameById.get(row.gmHeroId) ?? "Herói";
    const inActiveCombat = activeCombatantIds.has(row.gmHeroId);

    if (row.mode === "absent_covered") {
      await tx
        .update(gmSessionParticipation)
        .set({
          mode: "available",
          deferredAfterRunId: null,
          coverageController: null,
          coverageAiTactic: null,
          coverageAllowedResources: null,
          coveragePolicyVersion: null,
          lateArrivalDetectedAt: ctx.now,
          lateArrivalAcknowledgedAt: null,
          rejoinedAt: row.rejoinedAt ?? ctx.now,
          revision: row.revision + 1,
          updatedAt: ctx.now,
        })
        .where(
          and(
            eq(gmSessionParticipation.sessionId, row.sessionId),
            eq(gmSessionParticipation.gmHeroId, row.gmHeroId),
          ),
        );
      touchedSession = true;
      await appendGmSessionEventTx(tx, {
        campaignId: ctx.campaignId,
        sessionId: ctx.sessionId,
        visibility: "public",
        kind: "system",
        actorUserId: ctx.userId,
        summary: inActiveCombat
          ? `[Chegada tardia] ${ctx.memberAlias} entrou na sessão e retomou ${heroName} no combate atual (cobertura encerrada).`
          : `[Chegada tardia] ${ctx.memberAlias} entrou na sessão e retomou ${heroName} na formação (cobertura encerrada).`,
        payload: {
          source: "session_participation",
          event: "late_arrival_covered_returned",
          gmHeroId: row.gmHeroId,
          ownerUserId: ctx.userId,
          inActiveCombat,
        },
      });
    } else if (row.mode === "absent_excluded") {
      const alreadyPending = Boolean(
        row.lateArrivalDetectedAt &&
          (!row.lateArrivalAcknowledgedAt ||
            row.lateArrivalDetectedAt.getTime() > row.lateArrivalAcknowledgedAt.getTime()),
      );
      if (!alreadyPending) {
        await tx
          .update(gmSessionParticipation)
          .set({
            lateArrivalDetectedAt: ctx.now,
            lateArrivalAcknowledgedAt: null,
            revision: row.revision + 1,
            updatedAt: ctx.now,
          })
          .where(
            and(
              eq(gmSessionParticipation.sessionId, row.sessionId),
              eq(gmSessionParticipation.gmHeroId, row.gmHeroId),
            ),
          );
        touchedSession = true;
        await appendGmSessionEventTx(tx, {
          campaignId: ctx.campaignId,
          sessionId: ctx.sessionId,
          visibility: "public",
          kind: "system",
          actorUserId: ctx.userId,
          summary: inActiveCombat
            ? `[Chegada tardia] ${ctx.memberAlias} conectou-se à sessão. ${heroName} segue no combate atual sob controle do dono; o Mestre pode reincluí-lo nos próximos encontros.`
            : sess.phase === "combat"
              ? `[Chegada tardia] ${ctx.memberAlias} chegou durante o combate atual. ${heroName} está fora desta luta e pode ser reincluído na próxima transição segura ou como reforço explícito.`
              : `[Chegada tardia] ${ctx.memberAlias} chegou à sessão. ${heroName} estava fora da formação e pode ser reincluído pelo Mestre.`,
          payload: {
            source: "session_participation",
            event: "late_arrival_detected",
            gmHeroId: row.gmHeroId,
            ownerUserId: ctx.userId,
            inActiveCombat,
            sessionPhase: sess.phase,
          },
        });
      }
    }
  }

  if (touchedSession && !alreadyBumpedSessionRevision) {
    await tx
      .update(gmSession)
      .set({ revision: sess.revision + 1, updatedAt: ctx.now })
      .where(eq(gmSession.id, sess.id));
  }

  return reclaimedLeases;
}

/**
 * Consulta o estado atual de participação da sessão e a prévia de destino de recompensas.
 */
export async function getSessionParticipationDetails(
  userId: string,
  campaignId: string,
  sessionId: string,
): Promise<{
  revision: number;
  phase: string;
  participation: PublicSessionParticipationView[];
  lateArrivalNotices: GmLateArrivalNotice[];
  rewardPolicyConfigured: boolean;
  rewardPreview?: ReturnType<typeof computeSessionSettlementPreview>;
}> {
  return db.transaction(
    async (tx) => {
      const [member] = await tx
        .select()
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, campaignId),
            eq(gmMember.userId, userId),
            eq(gmMember.status, "active"),
          ),
        );
      if (!member) throw new GmCampaignError("Sessão indisponível.", 404);

      const [camp] = await tx
        .select({ settings: gmCampaign.settings })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, campaignId));
      const [sess] = await tx
        .select()
        .from(gmSession)
        .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)));
      if (!camp || !sess) throw new GmCampaignError("Sessão indisponível.", 404);

      const heroes = await loadHeroesWithMembersTx(tx, campaignId);
      const partMap = await loadSessionParticipationMapTx(tx, { campaignId, sessionId });

      let activeCombatantIds = new Set<string>();
      if (sess.activeRunId) {
        const [runRow] = await tx
          .select({ data: gmEncounterRun.data })
          .from(gmEncounterRun)
          .where(eq(gmEncounterRun.id, sess.activeRunId));
        if (runRow) {
          activeCombatantIds = new Set(runRow.data.combat.combatants.map((c) => c.id));
        }
      }

      const isGm = member.role === "gm";
      const participation: PublicSessionParticipationView[] = heroes.map((h) => {
        const rec = partMap.get(h.heroId);
        if (!rec) {
          return {
            gmHeroId: h.heroId,
            ownerUserId: h.userId,
            mode: "available",
            deferredExclusionActive: false,
            includedInNextEncounter: true,
            includedInCurrentFormation: true,
            coverageController: null,
            coverageAiTactic: null,
            ...(isGm || h.userId === userId ? { coverageAllowedResources: null } : {}),
            reason: "",
            wasEverExcluded: false,
            wasEverCovered: false,
            lateArrivalDetectedAt: null,
            lateArrivalPendingReview: false,
            rejoinedAt: null,
            revision: 0,
          };
        }
        return toPublicSessionParticipationView(rec, {
          activeRunId: sess.activeRunId,
          includePrivateResources: isGm || h.userId === userId,
        });
      });

      const lateArrivalNotices: GmLateArrivalNotice[] = isGm
        ? heroes.flatMap((h) => {
            const rec = partMap.get(h.heroId);
            if (!rec || rec.lateArrivalDetectedAtMs === null) return [];
            const pending =
              rec.lateArrivalAcknowledgedAtMs === null ||
              rec.lateArrivalDetectedAtMs > rec.lateArrivalAcknowledgedAtMs;
            if (!pending) return [];
            return [
              {
                gmHeroId: h.heroId,
                heroName: h.build.name,
                ownerUserId: h.userId,
                ownerAlias: h.alias,
                mode: rec.mode,
                inActiveCombat: activeCombatantIds.has(h.heroId),
                detectedAt: new Date(rec.lateArrivalDetectedAtMs).toISOString(),
              },
            ];
          })
        : [];

      const campaignRewardPolicy = normalizeCampaignAbsenceRewardPolicy(
        camp.settings?.absenceRewardPolicy,
      );
      const rewardPreview = isGm
        ? computeSessionSettlementPreview({
            heroes: heroes.map((h) => ({
              heroId: h.heroId,
              heroName: h.build.name,
              ownerUserId: h.userId,
              ownerAlias: h.alias,
            })),
            participationByHeroId: partMap,
            xpEach: 100,
            goldGpEach: 100,
            campaignPolicy: campaignRewardPolicy,
          })
        : undefined;

      return {
        revision: sess.revision,
        phase: sess.phase,
        participation,
        lateArrivalNotices,
        rewardPolicyConfigured: campaignRewardPolicy !== null,
        ...(rewardPreview ? { rewardPreview } : {}),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

/**
 * Muta a participação de um herói na sessão (somente Mestre ativo, transacional,
 * idempotente via `gm_command` e protegido por `expectedRevision`).
 *
 * Ações suportadas:
 * - `set_mode`: define `available`, `absent_excluded` ou `absent_covered` (com revalidação
 *   de política/opt-in e preservação da iniciativa se decidido durante combate ativo);
 * - `rejoin`: reinclusão segura (imediata fora de combate; agendada para próxima transição
 *   segura se durante combate sem o herói);
 * - `reinforce_combat`: reforço explícito auditado durante combate ativo;
 * - `acknowledge_late_arrival`: dispensa o alerta de chegada tardia preservando a decisão atual.
 */
export async function mutateSessionParticipationAsGm(params: {
  gmUserId: string;
  campaignId: string;
  sessionId: string;
  rawInput: unknown;
}): Promise<{
  ok: true;
  revision: number;
  participation: PublicSessionParticipationView;
  createdLeaseId?: string | null;
  initiativeTotal?: number;
}> {
  const parsed = sessionParticipationMutationSchema.safeParse(params.rawInput);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new GmCampaignError(
      first
        ? `Dados inválidos (${first.path.join(".") || "corpo"}): ${first.message}`
        : "Dados inválidos.",
      400,
    );
  }
  const input = parsed.data;
  const payloadHash = stableHash({ op: "session_participation", ...input });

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
          "Apenas o mestre pode gerenciar a participação dos personagens na sessão.",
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
          participation: PublicSessionParticipationView;
          createdLeaseId?: string | null;
          initiativeTotal?: number;
        };
      }

      if (sess.phase === "closed") {
        throw new GmCampaignError("Sessão já encerrada não aceita alterações.", 409, sess.revision);
      }
      if (sess.revision !== input.expectedRevision) {
        throw new GmCampaignError(
          "A mesa foi atualizada por outro participante. Sincronize antes de alterar a participação.",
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

      const heroes = await loadHeroesWithMembersTx(tx, params.campaignId);
      const targetHero = heroes.find((h) => h.heroId === input.heroId);
      if (!targetHero) {
        throw new GmCampaignError("Herói ativo não encontrado nesta campanha.", 404);
      }

      const [ownerMemberRow] = await tx
        .select()
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, params.campaignId),
            eq(gmMember.userId, targetHero.userId),
            eq(gmMember.status, "active"),
          ),
        );
      if (!ownerMemberRow) {
        throw new GmCampaignError("Dono do herói não é membro ativo desta campanha.", 403);
      }

      const partMap = await loadSessionParticipationMapTx(
        tx,
        { campaignId: params.campaignId, sessionId: sess.id },
        { forUpdate: true },
      );
      const existing = partMap.get(targetHero.heroId) ?? null;

      let activeRunRow: typeof gmEncounterRun.$inferSelect | undefined;
      if (sess.activeRunId) {
        const [row] = await tx
          .select()
          .from(gmEncounterRun)
          .where(
            and(
              eq(gmEncounterRun.id, sess.activeRunId),
              eq(gmEncounterRun.sessionId, sess.id),
            ),
          )
          .for("update");
        if (row && row.status !== "finished") {
          activeRunRow = row;
        }
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const nowMs = now.getTime();
      const inActiveCombat = Boolean(
        activeRunRow?.data.combat.combatants.some((c) => c.id === targetHero.heroId),
      );

      let nextMode: GmSessionParticipationMode = existing?.mode ?? "available";
      let nextDeferredAfterRunId: string | null = existing?.deferredAfterRunId ?? null;
      let nextCoverageController: GmSessionCoverageController | null =
        existing?.coverageController ?? null;
      let nextCoverageAiTactic: GmPcTacticalPosture | null =
        existing?.coverageAiTactic ?? null;
      let nextCoverageResources: GmPcResourcePermissions | null =
        existing?.coverageAllowedResources ?? null;
      let nextCoveragePolicyVersion: number | null =
        existing?.coveragePolicyVersion ?? null;
      let nextWasEverExcluded = existing?.wasEverExcluded ?? false;
      let nextWasEverCovered = existing?.wasEverCovered ?? false;
      let nextReason = existing?.reason ?? "";
      const nextLateDetectedAt: Date | null = existing?.lateArrivalDetectedAtMs
        ? new Date(existing.lateArrivalDetectedAtMs)
        : null;
      let nextLateAckAt: Date | null = existing?.lateArrivalAcknowledgedAtMs
        ? new Date(existing.lateArrivalAcknowledgedAtMs)
        : null;
      let nextRejoinedAt: Date | null = existing?.rejoinedAtMs
        ? new Date(existing.rejoinedAtMs)
        : null;

      let nextScene = structuredClone(sess.scene);
      let createdLeaseId: string | null = null;
      let initiativeTotal: number | undefined;
      let publicSummary = "";
      let auditSummary = "";

      if (input.action === "acknowledge_late_arrival") {
        nextLateAckAt = now;
        publicSummary = `Mestre registrou ciência da chegada de ${ownerMemberRow.alias} (${targetHero.build.name}).`;
      } else if (input.action === "rejoin") {
        nextMode = "available";
        nextDeferredAfterRunId = null;
        nextCoverageController = null;
        nextCoverageAiTactic = null;
        nextCoverageResources = null;
        nextCoveragePolicyVersion = null;
        nextReason = input.reason.trim();
        nextLateAckAt = now;
        nextRejoinedAt = now;

        await revokeSessionCoverageLeasesForHeroTx(tx, {
          campaignId: params.campaignId,
          sessionId: sess.id,
          heroId: targetHero.heroId,
          actorUserId: params.gmUserId,
          reason: "gm_rejoined_hero",
          now,
        });

        publicSummary =
          sess.phase === "combat" && !inActiveCombat
            ? `${targetHero.build.name} foi marcado para reinclusão segura na próxima transição após este combate.`
            : inActiveCombat
              ? `${targetHero.build.name} foi confirmado novamente na formação da sessão (já presente no combate atual).`
              : `${targetHero.build.name} foi reincluído na formação da sessão com ficha, PV e recursos preservados.`;
      } else if (input.action === "reinforce_combat") {
        if (sess.phase !== "combat" || !activeRunRow || activeRunRow.status !== "active") {
          throw new GmCampaignError(
            "Reforço em combate só pode ser acionado durante um encontro ativo.",
            409,
            sess.revision,
          );
        }
        if (inActiveCombat) {
          throw new GmCampaignError(
            `${targetHero.build.name} já está presente neste combate.`,
            409,
            sess.revision,
          );
        }
        const resolvedEx = resolveVerifiedExceptionsForCampaignHero({
          settings: camp.settings,
          campaignId: params.campaignId,
          ownerUserId: targetHero.userId,
          heroId: targetHero.heroId,
          build: targetHero.build,
        });
        const alignErr = alignmentRestrictionForBuild(
          targetHero.build,
          targetHero.build.alignment,
          { approvedPrestigeAlignmentExceptions: resolvedEx.verified },
        );
        if (alignErr) {
          throw new GmCampaignError(
            `O herói "${targetHero.build.name}" não atende à tendência exigida (${alignErr}) e precisa de exceção individual ativa do Mestre antes do combate.`,
            422,
            undefined,
            "PRESTIGE_ALIGNMENT_EXCEPTION_REQUIRED",
          );
        }

        const artifactPowersByHeroId = await loadCampaignHeroArtifactPowersInTx(
          tx,
          params.campaignId,
          [targetHero.heroId],
        );
        const companions = await loadCampaignHeroCompanionsForHeroesTx(
          tx,
          params.campaignId,
          [targetHero],
        );

        const verifiedEnlargeCarry=await loadVerifiedEnlargeCarryForHeroesTx(tx,params.campaignId,[targetHero]);
        let reinforced;
        try {
          reinforced = reinforceHeroIntoCombat({
            run: activeRunRow.data,
            hero: targetHero,
            verifiedEnlargeCarry:verifiedEnlargeCarry.get(targetHero.heroId),
            companions,
            position: input.position,
            artifactPowers: artifactPowersByHeroId.get(targetHero.heroId),
            reason: input.reason,
            nowIso,
          });
        } catch (err) {
          throw new GmCampaignError(
            err instanceof Error ? err.message : "Não foi possível reforçar o combate.",
            409,
            sess.revision,
          );
        }

        const syncedRun = syncRunAooClock(reinforced.run, camp.settings, now);
        await tx
          .update(gmEncounterRun)
          .set({ data: syncedRun, updatedAt: now })
          .where(eq(gmEncounterRun.id, activeRunRow.id));

        initiativeTotal = reinforced.initiativeTotal;
        nextMode = "available";
        nextDeferredAfterRunId = null;
        nextCoverageController = null;
        nextCoverageAiTactic = null;
        nextCoverageResources = null;
        nextCoveragePolicyVersion = null;
        nextReason = input.reason.trim();
        nextLateAckAt = now;
        nextRejoinedAt = now;
        publicSummary = reinforced.summary;
      } else {
        // action === "set_mode"
        const requestedMode = input.mode;
        nextReason = input.reason.trim();

        if (requestedMode === "available") {
          nextMode = "available";
          nextDeferredAfterRunId = null;
          nextCoverageController = null;
          nextCoverageAiTactic = null;
          nextCoverageResources = null;
          nextCoveragePolicyVersion = null;
          if (existing?.wasEverExcluded || existing?.mode === "absent_excluded") {
            nextRejoinedAt = nextRejoinedAt ?? now;
          }
          if (nextLateDetectedAt) nextLateAckAt = now;

          await revokeSessionCoverageLeasesForHeroTx(tx, {
            campaignId: params.campaignId,
            sessionId: sess.id,
            heroId: targetHero.heroId,
            actorUserId: params.gmUserId,
            reason: "gm_switched_to_available",
            now,
          });

          publicSummary =
            sess.phase === "combat" && !inActiveCombat
              ? `${targetHero.build.name} marcado como disponível (entrará na formação na próxima transição segura).`
              : `${targetHero.build.name} marcado como ${PARTICIPATION_MODE_LABELS.available.toLowerCase()}.`;
        } else if (requestedMode === "absent_excluded") {
          nextMode = "absent_excluded";
          nextWasEverExcluded = true;
          nextCoverageController = null;
          nextCoverageAiTactic = null;
          nextCoverageResources = null;
          nextCoveragePolicyVersion = null;

          // Durante combate ativo com o herói já na luta: preserva iniciativa, alvos, efeitos e histórico!
          nextDeferredAfterRunId =
            inActiveCombat && activeRunRow ? activeRunRow.id : null;

          await revokeSessionCoverageLeasesForHeroTx(tx, {
            campaignId: params.campaignId,
            sessionId: sess.id,
            heroId: targetHero.heroId,
            actorUserId: params.gmUserId,
            reason: "gm_switched_to_excluded",
            now,
          });
          if (!nextDeferredAfterRunId) {
            await revokePeerDelegationsForScopeTx(tx, {
              campaignId: params.campaignId,
              sessionId: sess.id,
              gmHeroId: targetHero.heroId,
              reason: "gm_revoked",
              inviteReason: "gm_cancelled",
              actorUserId: params.gmUserId,
              now,
            });
          }

          publicSummary = nextDeferredAfterRunId
            ? `${targetHero.build.name} marcado como fora da sessão (seguir sem o personagem). Ele permanece no combate atual (iniciativa preservada) e ficará fora a partir do próximo encontro.`
            : `${targetHero.build.name} marcado como fora da sessão (seguir sem o personagem). Ficha, vínculo, PV e recursos foram preservados.`;
        } else {
          // requestedMode === "absent_covered"
          if (!input.coverage) {
            throw new GmCampaignError(
              "Informe o controlador autorizado (Manual ou IA local) para cobertura na sessão.",
              400,
            );
          }
          const campaignPolicy = normalizeCampaignAbsencePolicy(
            camp.settings?.absenceControlPolicy,
          );
          const ownerPref = normalizeMemberAbsencePreference(ownerMemberRow.absencePreference);
          const consent = validateSessionCoverageConsent({
            featureEnabled: isGmPcTemporaryControlEnabled(),
            campaignPolicy,
            ownerPref,
            ownerAlias: ownerMemberRow.alias,
            controller: input.coverage.controller,
            requestedResources: input.coverage.allowedResources,
          });
          if (!consent.ok) {
            throw new GmCampaignError(consent.message, consent.status, undefined, consent.code);
          }

          // Revalida presença live: nunca ativa cobertura de ausência total para jogador Online!
          const presenceMap = await loadSessionPresenceMapTx(tx, {
            campaignId: params.campaignId,
            sessionId: sess.id,
            sessionOpenedAt: sess.openedAt,
            memberUserIds: [targetHero.userId],
            nowMs,
          });
          if (presenceMap.get(targetHero.userId) === "online") {
            throw new GmCampaignError(
              `${ownerMemberRow.alias} está Online na mesa — jogadores presentes não podem receber cobertura de ausência total.`,
              409,
              sess.revision,
            );
          }

          const existingPeerLease = await findActivePeerDelegationLeaseForHeroTx(tx, {
            campaignId: params.campaignId,
            sessionId: sess.id,
            gmHeroId: targetHero.heroId,
            combatantId: targetHero.heroId,
            activeRunId: sess.activeRunId,
            nowMs,
          });
          if (existingPeerLease) {
            throw new GmCampaignError(
              `${targetHero.build.name} está sob delegação voluntária ativa para ${existingPeerLease.recipientAlias}. Encerre a delegação antes de ativar cobertura por ausência.`,
              409,
              sess.revision,
            );
          }

          nextMode = "absent_covered";
          nextWasEverCovered = true;
          nextDeferredAfterRunId = null;
          nextCoverageController = input.coverage.controller;
          nextCoverageAiTactic = input.coverage.aiTactic ?? ownerPref.preferredAiTactic;
          nextCoverageResources = consent.effectiveResources;
          nextCoveragePolicyVersion = ownerPref.policyVersion;

          // Se já estiver em combate ativo com o herói em cena, cria a lease deste encontro imediatamente
          if (activeRunRow && activeRunRow.status === "active" && inActiveCombat) {
            await revokeSessionCoverageLeasesForHeroTx(tx, {
              campaignId: params.campaignId,
              sessionId: sess.id,
              heroId: targetHero.heroId,
              actorUserId: params.gmUserId,
              reason: "gm_updated_session_coverage",
              now,
            });
            const leaseResult = await createSessionTotalAbsenceLeaseTx(tx, {
              campaignId: params.campaignId,
              sessionId: sess.id,
              sessionOpenedAt: sess.openedAt,
              encounterRunId: activeRunRow.id,
              gmUserId: params.gmUserId,
              heroId: targetHero.heroId,
              heroName: targetHero.build.name,
              ownerUserId: targetHero.userId,
              ownerAlias: ownerMemberRow.alias,
              campaignPolicy,
              ownerPref,
              controller: nextCoverageController,
              aiTactic: nextCoverageAiTactic,
              allowedResources: nextCoverageResources,
              reason: nextReason,
              startRound: activeRunRow.data.combat.round,
              startTurnIndex: activeRunRow.data.combat.turnIndex,
              now,
            });
            if (leaseResult.ok) {
              createdLeaseId = leaseResult.lease.id;
            }
          }

          const ctrlLabel = PC_LEASE_CONTROLLER_LABELS[nextCoverageController];
          publicSummary = `${targetHero.build.name} mantido na sessão sob cobertura previamente autorizada (${ctrlLabel}) enquanto ${ownerMemberRow.alias} está ausente.`;
          auditSummary = `[Auditoria · Participação] ${targetHero.build.name} -> absent_covered (${ctrlLabel}, política v${ownerPref.policyVersion}, motivo: ${nextReason || "não informado"}).`;
        }
      }

      const nextPartRev = (existing?.revision ?? 0) + 1;
      const [upserted] = await tx
        .insert(gmSessionParticipation)
        .values({
          sessionId: sess.id,
          campaignId: params.campaignId,
          gmHeroId: targetHero.heroId,
          ownerUserId: targetHero.userId,
          mode: nextMode,
          deferredAfterRunId: nextDeferredAfterRunId,
          coverageController: nextCoverageController,
          coverageAiTactic: nextCoverageAiTactic,
          coverageAllowedResources: nextCoverageResources,
          coveragePolicyVersion: nextCoveragePolicyVersion,
          wasEverExcluded: nextWasEverExcluded,
          wasEverCovered: nextWasEverCovered,
          reason: nextReason,
          decidedByUserId: params.gmUserId,
          decidedAt: now,
          lateArrivalDetectedAt: nextLateDetectedAt,
          lateArrivalAcknowledgedAt: nextLateAckAt,
          rejoinedAt: nextRejoinedAt,
          revision: nextPartRev,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [gmSessionParticipation.sessionId, gmSessionParticipation.gmHeroId],
          set: {
            mode: nextMode,
            deferredAfterRunId: nextDeferredAfterRunId,
            coverageController: nextCoverageController,
            coverageAiTactic: nextCoverageAiTactic,
            coverageAllowedResources: nextCoverageResources,
            coveragePolicyVersion: nextCoveragePolicyVersion,
            wasEverExcluded: nextWasEverExcluded,
            wasEverCovered: nextWasEverCovered,
            reason: nextReason,
            decidedByUserId: params.gmUserId,
            decidedAt: now,
            lateArrivalDetectedAt: nextLateDetectedAt,
            lateArrivalAcknowledgedAt: nextLateAckAt,
            rejoinedAt: nextRejoinedAt,
            revision: nextPartRev,
            updatedAt: now,
          },
        })
        .returning();

      const updatedRecord = rowToSessionParticipationRecord(upserted!);
      partMap.set(targetHero.heroId, updatedRecord);

      // Reconcilia a formação da cena quando fora de combate (ou após reforço explícito)
      if (sess.phase === "scene" || input.action === "reinforce_combat") {
        const { effectiveHeroes } = filterEffectiveSessionHeroes(heroes, partMap);
        nextScene = reconcileSessionSceneParty(nextScene, effectiveHeroes);
      }

      const nextRevision = sess.revision + 1;
      await tx
        .update(gmSession)
        .set({
          scene: nextScene,
          revision: nextRevision,
          updatedAt: now,
        })
        .where(eq(gmSession.id, sess.id));

      if (publicSummary) {
        await appendGmSessionEventTx(tx, {
          campaignId: params.campaignId,
          sessionId: sess.id,
          visibility: "public",
          kind: input.action === "reinforce_combat" ? "combat" : "system",
          actorUserId: params.gmUserId,
          summary: publicSummary,
          payload: {
            source: "session_participation",
            action: input.action,
            gmHeroId: targetHero.heroId,
            ownerUserId: targetHero.userId,
            mode: nextMode,
            deferredAfterRunId: nextDeferredAfterRunId,
            ...(createdLeaseId ? { createdLeaseId } : {}),
            ...(initiativeTotal !== undefined ? { initiativeTotal } : {}),
          },
        });
      }
      if (auditSummary) {
        await appendGmSessionEventTx(tx, {
          campaignId: params.campaignId,
          sessionId: sess.id,
          visibility: "gm-secret",
          kind: "system",
          actorUserId: params.gmUserId,
          summary: auditSummary,
          payload: {
            source: "session_participation",
            action: input.action,
            gmHeroId: targetHero.heroId,
            mode: nextMode,
            coverageController: nextCoverageController,
            coveragePolicyVersion: nextCoveragePolicyVersion,
            reason: nextReason,
          },
        });
      }

      const receipt = {
        ok: true as const,
        revision: nextRevision,
        participation: toPublicSessionParticipationView(updatedRecord, {
          activeRunId: sess.activeRunId,
          includePrivateResources: true,
        }),
        ...(createdLeaseId !== null ? { createdLeaseId } : {}),
        ...(initiativeTotal !== undefined ? { initiativeTotal } : {}),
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
        "Tabela de participação na sessão pendente de migração (execute npm run db:migrate).",
        503,
      );
    }
    throw err;
  }
}
