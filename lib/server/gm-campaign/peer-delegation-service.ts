import { createHash, randomUUID } from "node:crypto";
import { applyAction, currentActor } from "@/lib/rules/combat/engine";
import { findRollRequest } from "@/lib/rules/interactive-rolls/core";
import type { PendingRollRequest } from "@/lib/rules/interactive-rolls/types";
import type { CharacterBuild, CombatAction, CombatState } from "@/lib/rules/types";
import {
  shouldPresenceAutoRevokeGrant,
  assertPeerDelegatedCombatActionAuthorized,
  authorizePeerDelegatedRollResolution,
  buildPeerDelegationAttribution,
  computePeerDelegationPermissions,
  createPeerDelegationOfferSchema,
  evaluatePostActionPeerDelegationCompletion,
  formatPeerDelegatedEventSummary,
  isPeerDelegationLeaseCurrentlyValid,
  normalizePeerResourcePermissions,
  PEER_DELEGATION_SCOPE_LABELS,
  peerDelegatedActionEnvelopeSchema,
  respondPeerDelegationInviteSchema,
  terminatePeerDelegationSchema,
  toPublicPeerDelegationInviteView,
  toPublicPeerDelegationLeaseView,
  type PeerDelegationInviteRecord,
  type PeerDelegationLeaseRecord,
  type PeerDelegationTerminationReason,
  type PublicPeerDelegationInviteView,
  type PublicPeerDelegationLeaseView,
} from "@/lib/game/gm-campaign/peer-delegation";
import {
  computePeerDelegationSseFingerprint,
  projectEncounterForSelectedActor,
  type ProjectedPeerActorEncounterView,
} from "@/lib/game/gm-campaign/peer-delegation-projection";
import type { GmPcControlLeaseRecord } from "@/lib/game/gm-campaign/pc-control";
import type {
  GmCampaignSettings,
  GmEncounterRunData,
  GmEventEntry,
  GmMemberRole,
  GmSessionPhase,
} from "@/lib/game/gm-campaign/types";
import { GmCampaignError } from "./errors";
import { isGmCampaignEnabled } from "./flag";

// =========================================================================
// Feature flag fail-closed dedicada à delegação voluntária entre colegas
// =========================================================================

export function isGmPeerDelegationEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isGmCampaignEnabled(env)) return false;
  const raw = env.GM_PEER_DELEGATION_ENABLED?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "on";
}

function stableHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

// =========================================================================
// Contrato de Repositório Transacional (ponto de plug-in para Drizzle/PG)
// =========================================================================

export interface PeerDelegationMemberState {
  campaignId: string;
  userId: string;
  role: GmMemberRole;
  status: "active" | "revoked";
  alias: string;
}

export interface PeerDelegationHeroState {
  id: string;
  campaignId: string;
  ownerId: string;
  name: string;
  status: "active" | "archived";
  build: CharacterBuild;
}

export interface PeerDelegationSessionState {
  id: string;
  campaignId: string;
  phase: GmSessionPhase;
  revision: number;
  activeRunId: string | null;
  settings: GmCampaignSettings;
  encounterRun: {
    id: string;
    status: "active" | "paused" | "finished";
    data: GmEncounterRunData;
  } | null;
}

export interface PeerDelegationIdempotencyRecord {
  sessionId: string;
  actorId: string;
  idempotencyKey: string;
  payloadHash: string;
  resultingRevision: number;
  receipt: Record<string, unknown>;
}

/**
 * Contexto transacional com lock serializado na mesma ordem da Mesa
 * (`gm_session FOR UPDATE` -> `gm_encounter_run FOR UPDATE` -> leases/convites).
 * Na integração serial após A, uma implementação Drizzle/Postgres implementa esta interface
 * sem alterar nenhuma regra de domínio deste serviço.
 */
export interface PeerDelegationTx {
  getSession(
    campaignId: string,
    sessionId: string,
  ): Promise<PeerDelegationSessionState | null>;
  bumpSessionRevision(
    campaignId: string,
    sessionId: string,
    nextRevision: number,
  ): Promise<void>;
  saveEncounterRunData(
    runId: string,
    nextData: GmEncounterRunData,
  ): Promise<void>;
  getMember(
    campaignId: string,
    userId: string,
  ): Promise<PeerDelegationMemberState | null>;
  listActiveMembers(campaignId: string): Promise<PeerDelegationMemberState[]>;
  getHero(
    campaignId: string,
    heroId: string,
  ): Promise<PeerDelegationHeroState | null>;
  listActiveHeroes(campaignId: string): Promise<PeerDelegationHeroState[]>;
  listInvitesForSession(
    campaignId: string,
    sessionId: string,
  ): Promise<PeerDelegationInviteRecord[]>;
  getInviteById(
    campaignId: string,
    sessionId: string,
    inviteId: string,
  ): Promise<PeerDelegationInviteRecord | null>;
  insertInvite(invite: PeerDelegationInviteRecord): Promise<void>;
  updateInvite(invite: PeerDelegationInviteRecord): Promise<void>;
  listPeerLeasesForSession(
    campaignId: string,
    sessionId: string,
  ): Promise<PeerDelegationLeaseRecord[]>;
  getPeerLeaseById(
    campaignId: string,
    sessionId: string,
    leaseId: string,
  ): Promise<PeerDelegationLeaseRecord | null>;
  insertPeerLease(lease: PeerDelegationLeaseRecord): Promise<void>;
  updatePeerLease(lease: PeerDelegationLeaseRecord): Promise<void>;
  /** Leases de tomada de controle por ausência (Mestre/IA/Copiloto) para garantir exclusividade de 1 controlador. */
  listAbsenceLeasesForSession(
    campaignId: string,
    sessionId: string,
  ): Promise<GmPcControlLeaseRecord[]>;
  updateAbsenceLease(lease: GmPcControlLeaseRecord): Promise<void>;
  findIdempotency(
    sessionId: string,
    actorId: string,
    idempotencyKey: string,
  ): Promise<PeerDelegationIdempotencyRecord | null>;
  saveIdempotency(record: PeerDelegationIdempotencyRecord): Promise<void>;
  appendEvent(event: Omit<GmEventEntry, "id" | "seq" | "createdAt">): Promise<GmEventEntry>;
  listEvents(sessionId: string): Promise<GmEventEntry[]>;
}

export interface PeerDelegationRepository {
  withSessionTransaction<T>(
    campaignId: string,
    sessionId: string,
    fn: (tx: PeerDelegationTx) => Promise<T>,
    options?: { artificialDelayBeforeExecMs?: number },
  ): Promise<T>;
}

// =========================================================================
// Implementação em Memória com Mutex Real por Sessão e Rollback Atômico
// (permite testar corridas reais de retomada, aceite duplo e reconexão)
// =========================================================================

interface InMemoryStoreState {
  sessions: Map<string, PeerDelegationSessionState>;
  members: Map<string, PeerDelegationMemberState>; // `${campaignId}:${userId}`
  heroes: Map<string, PeerDelegationHeroState>; // `${campaignId}:${heroId}`
  invites: Map<string, PeerDelegationInviteRecord>;
  peerLeases: Map<string, PeerDelegationLeaseRecord>;
  absenceLeases: Map<string, GmPcControlLeaseRecord>;
  idempotency: Map<string, PeerDelegationIdempotencyRecord>; // `${sessionId}:${actorId}:${key}`
  eventsBySession: Map<string, GmEventEntry[]>;
}

export class InMemoryPeerDelegationRepository implements PeerDelegationRepository {
  private state: InMemoryStoreState = {
    sessions: new Map(),
    members: new Map(),
    heroes: new Map(),
    invites: new Map(),
    peerLeases: new Map(),
    absenceLeases: new Map(),
    idempotency: new Map(),
    eventsBySession: new Map(),
  };

  private locks = new Map<string, Promise<void>>();

  seedSession(session: PeerDelegationSessionState): void {
    this.state.sessions.set(`${session.campaignId}:${session.id}`, structuredClone(session));
  }

  seedMember(member: PeerDelegationMemberState): void {
    this.state.members.set(`${member.campaignId}:${member.userId}`, structuredClone(member));
  }

  seedHero(hero: PeerDelegationHeroState): void {
    this.state.heroes.set(`${hero.campaignId}:${hero.id}`, structuredClone(hero));
  }

  seedAbsenceLease(lease: GmPcControlLeaseRecord): void {
    this.state.absenceLeases.set(lease.id, structuredClone(lease));
  }

  getEventsSnapshot(sessionId: string): GmEventEntry[] {
    return structuredClone(this.state.eventsBySession.get(sessionId) ?? []);
  }

  getSessionSnapshot(campaignId: string, sessionId: string): PeerDelegationSessionState | null {
    const s = this.state.sessions.get(`${campaignId}:${sessionId}`);
    return s ? structuredClone(s) : null;
  }

  getPeerLeasesSnapshot(): PeerDelegationLeaseRecord[] {
    return Array.from(this.state.peerLeases.values()).map((l) => structuredClone(l));
  }

  getAbsenceLeasesSnapshot(): GmPcControlLeaseRecord[] {
    return Array.from(this.state.absenceLeases.values()).map((l) => structuredClone(l));
  }

  getInvitesSnapshot(): PeerDelegationInviteRecord[] {
    return Array.from(this.state.invites.values()).map((i) => structuredClone(i));
  }

  async withSessionTransaction<T>(
    campaignId: string,
    sessionId: string,
    fn: (tx: PeerDelegationTx) => Promise<T>,
    options?: { artificialDelayBeforeExecMs?: number },
  ): Promise<T> {
    const lockKey = `${campaignId}:${sessionId}`;
    const prevLock = this.locks.get(lockKey) ?? Promise.resolve();
    let releaseLock!: () => void;
    const nextLock = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    const chained = prevLock.then(() => nextLock);
    this.locks.set(lockKey, chained);

    await prevLock;
    try {
      if (options?.artificialDelayBeforeExecMs && options.artificialDelayBeforeExecMs > 0) {
        await new Promise((r) => setTimeout(r, options.artificialDelayBeforeExecMs));
      }

      // Cópia transacional (staging): commit apenas se `fn` concluir sem erro
      const staged: InMemoryStoreState = {
        sessions: structuredClone(this.state.sessions),
        members: structuredClone(this.state.members),
        heroes: structuredClone(this.state.heroes),
        invites: structuredClone(this.state.invites),
        peerLeases: structuredClone(this.state.peerLeases),
        absenceLeases: structuredClone(this.state.absenceLeases),
        idempotency: structuredClone(this.state.idempotency),
        eventsBySession: structuredClone(this.state.eventsBySession),
      };

      const tx: PeerDelegationTx = {
        async getSession(cid, sid) {
          const found = staged.sessions.get(`${cid}:${sid}`);
          return found ? structuredClone(found) : null;
        },
        async bumpSessionRevision(cid, sid, nextRevision) {
          const found = staged.sessions.get(`${cid}:${sid}`);
          if (found) found.revision = nextRevision;
        },
        async saveEncounterRunData(runId, nextData) {
          for (const sess of staged.sessions.values()) {
            if (sess.encounterRun && sess.encounterRun.id === runId) {
              sess.encounterRun.data = structuredClone(nextData);
              if (nextData.combat.status !== "active") {
                sess.encounterRun.status = "finished";
              }
            }
          }
        },
        async getMember(cid, uid) {
          const found = staged.members.get(`${cid}:${uid}`);
          return found ? structuredClone(found) : null;
        },
        async listActiveMembers(cid) {
          return Array.from(staged.members.values())
            .filter((m) => m.campaignId === cid && m.status === "active")
            .map((m) => structuredClone(m));
        },
        async getHero(cid, hid) {
          const found = staged.heroes.get(`${cid}:${hid}`);
          return found ? structuredClone(found) : null;
        },
        async listActiveHeroes(cid) {
          return Array.from(staged.heroes.values())
            .filter((h) => h.campaignId === cid && h.status === "active")
            .map((h) => structuredClone(h));
        },
        async listInvitesForSession(cid, sid) {
          return Array.from(staged.invites.values())
            .filter((i) => i.campaignId === cid && i.sessionId === sid)
            .map((i) => structuredClone(i));
        },
        async getInviteById(cid, sid, iid) {
          const found = staged.invites.get(iid);
          if (!found || found.campaignId !== cid || found.sessionId !== sid) return null;
          return structuredClone(found);
        },
        async insertInvite(invite) {
          staged.invites.set(invite.id, structuredClone(invite));
        },
        async updateInvite(invite) {
          staged.invites.set(invite.id, structuredClone(invite));
        },
        async listPeerLeasesForSession(cid, sid) {
          return Array.from(staged.peerLeases.values())
            .filter((l) => l.campaignId === cid && l.sessionId === sid)
            .map((l) => structuredClone(l));
        },
        async getPeerLeaseById(cid, sid, lid) {
          const found = staged.peerLeases.get(lid);
          if (!found || found.campaignId !== cid || found.sessionId !== sid) return null;
          return structuredClone(found);
        },
        async insertPeerLease(lease) {
          // Simula índice único parcial: 1 lease ativa por combatente/sessão
          const conflict = Array.from(staged.peerLeases.values()).some(
            (existing) =>
              existing.sessionId === lease.sessionId &&
              existing.combatantId === lease.combatantId &&
              existing.status === "active" &&
              existing.id !== lease.id,
          );
          if (conflict && lease.status === "active") {
            throw new GmCampaignError(
              "Já existe uma delegação ativa para este personagem.",
              409,
            );
          }
          staged.peerLeases.set(lease.id, structuredClone(lease));
        },
        async updatePeerLease(lease) {
          staged.peerLeases.set(lease.id, structuredClone(lease));
        },
        async listAbsenceLeasesForSession(cid, sid) {
          return Array.from(staged.absenceLeases.values())
            .filter((l) => l.campaignId === cid && l.sessionId === sid)
            .map((l) => structuredClone(l));
        },
        async updateAbsenceLease(lease) {
          staged.absenceLeases.set(lease.id, structuredClone(lease));
        },
        async findIdempotency(sid, aid, key) {
          const found = staged.idempotency.get(`${sid}:${aid}:${key}`);
          return found ? structuredClone(found) : null;
        },
        async saveIdempotency(record) {
          staged.idempotency.set(
            `${record.sessionId}:${record.actorId}:${record.idempotencyKey}`,
            structuredClone(record),
          );
        },
        async appendEvent(event) {
          const list = staged.eventsBySession.get(sessionId) ?? [];
          const entry: GmEventEntry = {
            ...event,
            id: randomUUID(),
            seq: list.length + 1,
            createdAt: new Date().toISOString(),
          };
          list.push(entry);
          staged.eventsBySession.set(sessionId, list);
          return structuredClone(entry);
        },
        async listEvents(sid) {
          return structuredClone(staged.eventsBySession.get(sid) ?? []);
        },
      };

      const result = await fn(tx);
      // Commit atômico
      this.state = staged;
      return result;
    } finally {
      releaseLock();
      if (this.locks.get(lockKey) === chained) {
        this.locks.delete(lockKey);
      }
    }
  }
}

// =========================================================================
// Serviço Transacional de Delegação Voluntária entre Colegas
// =========================================================================

export interface PeerDelegationServiceOptions {
  repository: PeerDelegationRepository;
  isFeatureEnabled?: () => boolean;
  now?: () => number;
}

export interface PlayerDelegationSessionView {
  featureEnabled: boolean;
  revision: number;
  sseFingerprint: string;
  pendingIncomingInvites: PublicPeerDelegationInviteView[];
  pendingOutgoingInvites: PublicPeerDelegationInviteView[];
  activePeerLeases: PublicPeerDelegationLeaseView[];
  encounterView: ProjectedPeerActorEncounterView | null;
}

function refreshPendingRollDeadlinesForActor(
  runData: GmEncounterRunData,
  combatantId: string,
  nowMs: number,
): boolean {
  const ir = runData.combat.interactiveRolls;
  if (!ir?.enabled || ir.pending.length === 0) return false;
  let touched = false;
  for (const req of ir.pending) {
    if (req.status !== "pending" || req.actorId !== combatantId) continue;
    if (ir.timerMode === "timed-10s" && !ir.timerPaused) {
      const refreshedDeadline = nowMs + req.timeoutMs;
      if (req.deadlineAtMs === null || req.deadlineAtMs < refreshedDeadline) {
        req.deadlineAtMs = refreshedDeadline;
        req.version += 1;
        touched = true;
      }
    }
  }
  if (touched) {
    ir.revision += 1;
  }
  return touched;
}

export class PeerDelegationService {
  private readonly repo: PeerDelegationRepository;
  private readonly checkEnabled: () => boolean;
  private readonly nowMs: () => number;

  constructor(options: PeerDelegationServiceOptions) {
    this.repo = options.repository;
    this.checkEnabled =
      options.isFeatureEnabled ?? (() => isGmPeerDelegationEnabled());
    this.nowMs = options.now ?? (() => Date.now());
  }

  /**
   * 1) Oferta voluntária pelo dono do personagem para um colega da mesma Mesa.
   * Funciona mesmo com dono e colega online (não exige ausência).
   * Bloqueia subdelegação, autodelegação, destinatário fora da campanha/revogado/Mestre
   * e conflito com controlador temporário já ativo.
   */
  async createOffer(params: {
    requesterUserId: string;
    campaignId: string;
    sessionId: string;
    rawInput: unknown;
  }): Promise<{
    ok: true;
    revision: number;
    invite: PublicPeerDelegationInviteView;
  }> {
    if (!this.checkEnabled()) {
      throw new GmCampaignError(
        "Delegação temporária entre colegas está desligada neste ambiente.",
        503,
      );
    }

    const parsed = createPeerDelegationOfferSchema.safeParse(params.rawInput);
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
    const payloadHash = stableHash({ op: "create_peer_offer", ...input });

    return this.repo.withSessionTransaction(
      params.campaignId,
      params.sessionId,
      async (tx) => {
        const now = this.nowMs();
        const sess = await tx.getSession(params.campaignId, params.sessionId);
        if (!sess) throw new GmCampaignError("Sessão indisponível.", 404);

        const prior = await tx.findIdempotency(
          sess.id,
          params.requesterUserId,
          input.idempotencyKey,
        );
        if (prior) {
          if (prior.payloadHash !== payloadHash) {
            throw new GmCampaignError(
              "Chave de idempotência reutilizada com dados diferentes.",
              409,
              sess.revision,
            );
          }
          return prior.receipt as {
            ok: true;
            revision: number;
            invite: PublicPeerDelegationInviteView;
          };
        }

        const requester = await tx.getMember(params.campaignId, params.requesterUserId);
        if (!requester || requester.status !== "active") {
          throw new GmCampaignError("Sessão indisponível.", 404);
        }

        if (sess.revision !== input.expectedRevision) {
          throw new GmCampaignError(
            "A mesa foi atualizada. Sincronize antes de enviar o convite.",
            409,
            sess.revision,
          );
        }

        if (sess.phase === "closed") {
          throw new GmCampaignError(
            "Não é possível oferecer delegação em uma sessão encerrada.",
            409,
            sess.revision,
          );
        }

        const hero = await tx.getHero(params.campaignId, input.gmHeroId);
        if (!hero || hero.status !== "active") {
          throw new GmCampaignError("Personagem não encontrado nesta campanha.", 404);
        }

        // Verifica posse real e proíbe explicitamente subdelegação
        if (hero.ownerId !== params.requesterUserId) {
          const existingPeerLeases = await tx.listPeerLeasesForSession(
            params.campaignId,
            sess.id,
          );
          const isHoldingAsDelegate = existingPeerLeases.some(
            (l) =>
              l.combatantId === hero.id &&
              l.recipientUserId === params.requesterUserId &&
              isPeerDelegationLeaseCurrentlyValid(l, now, sess.activeRunId),
          );
          if (isHoldingAsDelegate) {
            throw new GmCampaignError(
              "Não é permitido subdelegar um personagem recebido por delegação.",
              403,
            );
          }
          throw new GmCampaignError(
            "Apenas o dono do personagem pode oferecer delegação temporária.",
            403,
          );
        }

        if (input.recipientUserId === params.requesterUserId) {
          throw new GmCampaignError(
            "Escolha outro jogador da Mesa como destinatário da delegação.",
            400,
          );
        }

        const recipient = await tx.getMember(params.campaignId, input.recipientUserId);
        if (!recipient || recipient.status !== "active") {
          throw new GmCampaignError(
            "Destinatário não é um jogador ativo desta campanha.",
            403,
          );
        }
        if (recipient.role !== "player") {
          throw new GmCampaignError(
            "A delegação voluntária entre colegas deve ser direcionada a outro jogador da Mesa.",
            400,
          );
        }

        const requiresActiveCombat =
          input.scopeKind === "single_turn" || input.scopeKind === "max_rounds";
        if (
          requiresActiveCombat &&
          (sess.phase !== "combat" ||
            !sess.encounterRun ||
            sess.encounterRun.status !== "active" ||
            sess.encounterRun.data.combat.status !== "active")
        ) {
          throw new GmCampaignError(
            "Escopos por turno ou rodadas exigem um combate ativo no momento.",
            409,
            sess.revision,
          );
        }

        // Garante que o dono ainda controla o herói (nenhum controlador temporário ativo)
        const existingPeerLeases = await tx.listPeerLeasesForSession(
          params.campaignId,
          sess.id,
        );
        for (const lease of existingPeerLeases) {
          if (lease.combatantId !== hero.id || lease.status !== "active") continue;
          if (lease.expiresAtMs <= now) {
            await tx.updatePeerLease({
              ...lease,
              status: "expired",
              terminationReason: "ttl_expired",
              revision: lease.revision + 1,
            });
          } else {
            throw new GmCampaignError(
              `${hero.name} já possui uma delegação ativa. Retome o controle antes de delegar novamente.`,
              409,
              sess.revision,
            );
          }
        }

        const absenceLeases = await tx.listAbsenceLeasesForSession(
          params.campaignId,
          sess.id,
        );
        const hasActiveAbsenceLease = absenceLeases.some(
          (l) =>
            l.combatantId === hero.id &&
            l.status === "active" &&
            l.expiresAtMs > now,
        );
        if (hasActiveAbsenceLease) {
          throw new GmCampaignError(
            `${hero.name} está sob controle temporário de ausência no momento. Retome o controle antes de delegar a um colega.`,
            409,
            sess.revision,
          );
        }

        // Expira convites vencidos e impede convites pendentes duplicados para o mesmo herói
        const existingInvites = await tx.listInvitesForSession(
          params.campaignId,
          sess.id,
        );
        for (const inv of existingInvites) {
          if (inv.gmHeroId !== hero.id || inv.status !== "pending") continue;
          if (inv.expiresAtMs <= now) {
            await tx.updateInvite({
              ...inv,
              status: "expired",
              resolutionReason: "invite_ttl_expired",
              resolvedAtMs: now,
              revision: inv.revision + 1,
            });
          } else {
            throw new GmCampaignError(
              `Já existe um convite de delegação pendente para ${hero.name}. Cancele-o antes de enviar outro.`,
              409,
              sess.revision,
            );
          }
        }

        const encounterRunId =
          input.scopeKind === "until_reclaimed"
            ? sess.activeRunId
            : (sess.encounterRun?.id ?? sess.activeRunId);

        const invite: PeerDelegationInviteRecord = {
          id: randomUUID(),
          campaignId: params.campaignId,
          sessionId: sess.id,
          encounterRunId,
          gmHeroId: hero.id,
          combatantId: hero.id,
          heroName: hero.name,
          ownerUserId: hero.ownerId,
          ownerAlias: requester.alias,
          recipientUserId: recipient.userId,
          recipientAlias: recipient.alias,
          grantOrigin: "voluntary_peer",
          scopeKind: input.scopeKind,
          maxRoundsCount:
            input.scopeKind === "max_rounds" ? (input.maxRoundsCount ?? 1) : null,
          ttlMinutes: input.ttlMinutes,
          allowedResources: normalizePeerResourcePermissions(input.allowedResources),
          note: input.note?.trim() ? input.note.trim() : null,
          status: "pending",
          resolutionReason: null,
          resolvedByUserId: null,
          acceptedLeaseId: null,
          createdAtMs: now,
          expiresAtMs: now + input.inviteTtlMinutes * 60 * 1000,
          resolvedAtMs: null,
          revision: 1,
        };

        await tx.insertInvite(invite);
        const nextRevision = sess.revision + 1;
        await tx.bumpSessionRevision(params.campaignId, sess.id, nextRevision);

        await tx.appendEvent({
          visibility: "actor-private",
          audienceUserIds: [requester.userId, recipient.userId],
          kind: "system",
          actorUserId: requester.userId,
          summary: `${requester.alias} ofereceu controle temporário de ${hero.name} para ${recipient.alias} (${PEER_DELEGATION_SCOPE_LABELS[invite.scopeKind]}).`,
          payload: {
            source: "peer_delegation",
            event: "invite_offered",
            inviteId: invite.id,
            gmHeroId: hero.id,
            ownerUserId: requester.userId,
            recipientUserId: recipient.userId,
            scopeKind: invite.scopeKind,
            allowedResources: invite.allowedResources,
          },
        });

        const receipt = {
          ok: true as const,
          revision: nextRevision,
          invite: toPublicPeerDelegationInviteView(invite),
        };
        await tx.saveIdempotency({
          sessionId: sess.id,
          actorId: params.requesterUserId,
          idempotencyKey: input.idempotencyKey,
          payloadHash,
          resultingRevision: nextRevision,
          receipt: receipt as unknown as Record<string, unknown>,
        });

        return receipt;
      },
    );
  }

  /**
   * 2) Resposta a convite pendente:
   * - `accept`: exclusivo do destinatário autenticado (rejeita destinatário errado e aceite duplo).
   * - `decline`: exclusivo do destinatário autenticado.
   * - `cancel`: exclusivo do dono ou do Mestre.
   */
  async respondToInvite(params: {
    requesterUserId: string;
    campaignId: string;
    sessionId: string;
    inviteId: string;
    rawInput: unknown;
    artificialDelayBeforeExecMs?: number;
  }): Promise<
    | {
        ok: true;
        action: "accept";
        revision: number;
        invite: PublicPeerDelegationInviteView;
        lease: PublicPeerDelegationLeaseView;
      }
    | {
        ok: true;
        action: "decline" | "cancel";
        revision: number;
        invite: PublicPeerDelegationInviteView;
      }
  > {
    const parsed = respondPeerDelegationInviteSchema.safeParse(params.rawInput);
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
    if (input.action === "accept" && !this.checkEnabled()) {
      throw new GmCampaignError(
        "Delegação temporária entre colegas está desligada neste ambiente.",
        503,
      );
    }

    const payloadHash = stableHash({
      op: "respond_peer_invite",
      inviteId: params.inviteId,
      ...input,
    });

    return this.repo.withSessionTransaction(
      params.campaignId,
      params.sessionId,
      async (tx) => {
        const now = this.nowMs();
        const sess = await tx.getSession(params.campaignId, params.sessionId);
        if (!sess) throw new GmCampaignError("Sessão indisponível.", 404);

        const prior = await tx.findIdempotency(
          sess.id,
          params.requesterUserId,
          input.idempotencyKey,
        );
        if (prior) {
          if (prior.payloadHash !== payloadHash) {
            throw new GmCampaignError(
              "Chave de idempotência reutilizada com resposta diferente.",
              409,
              sess.revision,
            );
          }
          return prior.receipt as
            | {
                ok: true;
                action: "accept";
                revision: number;
                invite: PublicPeerDelegationInviteView;
                lease: PublicPeerDelegationLeaseView;
              }
            | {
                ok: true;
                action: "decline" | "cancel";
                revision: number;
                invite: PublicPeerDelegationInviteView;
              };
        }

        const requester = await tx.getMember(params.campaignId, params.requesterUserId);
        if (!requester || requester.status !== "active") {
          throw new GmCampaignError("Sessão indisponível.", 404);
        }

        const invite = await tx.getInviteById(
          params.campaignId,
          sess.id,
          params.inviteId,
        );
        if (!invite) {
          throw new GmCampaignError("Convite de delegação não encontrado.", 404);
        }

        // Verificação estrita de destinatário/ator ANTES de mutar qualquer estado
        if (input.action === "accept" || input.action === "decline") {
          if (invite.recipientUserId !== params.requesterUserId) {
            throw new GmCampaignError(
              "Apenas o jogador destinatário pode aceitar ou recusar este convite.",
              403,
            );
          }
          if (requester.role !== "player") {
            throw new GmCampaignError(
              "Apenas um jogador ativo da campanha pode aceitar a delegação.",
              403,
            );
          }
        } else {
          // cancel
          const isOwner = invite.ownerUserId === params.requesterUserId;
          const isGm = requester.role === "gm";
          if (!isOwner && !isGm) {
            throw new GmCampaignError(
              "Apenas o dono do personagem ou o Mestre pode cancelar este convite.",
              403,
            );
          }
        }

        if (invite.status === "accepted") {
          throw new GmCampaignError(
            "Este convite de delegação já foi aceito.",
            409,
            sess.revision,
          );
        }
        if (invite.status === "declined") {
          throw new GmCampaignError(
            "Este convite de delegação foi recusado ou cancelado.",
            409,
            sess.revision,
          );
        }
        if (invite.status === "expired") {
          throw new GmCampaignError(
            "Este convite de delegação já expirou.",
            409,
            sess.revision,
          );
        }

        if (invite.expiresAtMs <= now) {
          const expired: PeerDelegationInviteRecord = {
            ...invite,
            status: "expired",
            resolutionReason: "invite_ttl_expired",
            resolvedAtMs: now,
            revision: invite.revision + 1,
          };
          await tx.updateInvite(expired);
          throw new GmCampaignError(
            "O prazo para aceitar este convite de delegação expirou.",
            409,
            sess.revision,
          );
        }

        if (sess.revision !== input.expectedRevision) {
          throw new GmCampaignError(
            "A mesa foi atualizada por outro participante. Sincronize antes de responder ao convite.",
            409,
            sess.revision,
          );
        }

        if (input.action === "decline" || input.action === "cancel") {
          const reason =
            input.action === "decline"
              ? "recipient_declined"
              : requester.role === "gm" && invite.ownerUserId !== requester.userId
                ? "gm_cancelled"
                : "owner_cancelled";
          const updatedInvite: PeerDelegationInviteRecord = {
            ...invite,
            status: "declined",
            resolutionReason: reason,
            resolvedByUserId: requester.userId,
            resolvedAtMs: now,
            revision: invite.revision + 1,
          };
          await tx.updateInvite(updatedInvite);
          const nextRevision = sess.revision + 1;
          await tx.bumpSessionRevision(params.campaignId, sess.id, nextRevision);
          await tx.appendEvent({
            visibility: "actor-private",
            audienceUserIds: [invite.ownerUserId, invite.recipientUserId],
            kind: "system",
            actorUserId: requester.userId,
            summary:
              input.action === "decline"
                ? `${requester.alias} recusou a delegação temporária de ${invite.heroName}.`
                : `Convite de delegação de ${invite.heroName} cancelado por ${requester.alias}.`,
            payload: {
              source: "peer_delegation",
              event: input.action === "decline" ? "invite_declined" : "invite_cancelled",
              inviteId: invite.id,
              reason,
            },
          });

          const receipt = {
            ok: true as const,
            action: input.action,
            revision: nextRevision,
            invite: toPublicPeerDelegationInviteView(updatedInvite),
          };
          await tx.saveIdempotency({
            sessionId: sess.id,
            actorId: params.requesterUserId,
            idempotencyKey: input.idempotencyKey,
            payloadHash,
            resultingRevision: nextRevision,
            receipt: receipt as unknown as Record<string, unknown>,
          });
          return receipt;
        }

        // === ACCEPT ===
        if (sess.phase === "closed") {
          throw new GmCampaignError("A sessão já foi encerrada.", 409, sess.revision);
        }

        // Revalida que o dono ainda é membro ativo e ainda possui/controla a ficha
        const ownerMember = await tx.getMember(params.campaignId, invite.ownerUserId);
        const hero = await tx.getHero(params.campaignId, invite.gmHeroId);
        if (
          !ownerMember ||
          ownerMember.status !== "active" ||
          !hero ||
          hero.status !== "active" ||
          hero.ownerId !== invite.ownerUserId
        ) {
          throw new GmCampaignError(
            "O dono não controla mais este personagem; o convite não pode ser aceito.",
            409,
            sess.revision,
          );
        }

        // Revalida exclusividade: no máximo 1 controlador temporário ativo por personagem
        const peerLeases = await tx.listPeerLeasesForSession(params.campaignId, sess.id);
        const hasOtherPeerLease = peerLeases.some(
          (l) =>
            l.combatantId === hero.id &&
            l.status === "active" &&
            l.expiresAtMs > now,
        );
        if (hasOtherPeerLease) {
          throw new GmCampaignError(
            `${hero.name} já possui outra delegação ativa.`,
            409,
            sess.revision,
          );
        }

        const absenceLeases = await tx.listAbsenceLeasesForSession(
          params.campaignId,
          sess.id,
        );
        const hasActiveAbsenceLease = absenceLeases.some(
          (l) =>
            l.combatantId === hero.id &&
            l.status === "active" &&
            l.expiresAtMs > now,
        );
        if (hasActiveAbsenceLease) {
          throw new GmCampaignError(
            `${hero.name} está sob controle temporário de ausência no momento.`,
            409,
            sess.revision,
          );
        }

        const combat =
          sess.encounterRun && sess.encounterRun.status === "active"
            ? sess.encounterRun.data.combat
            : null;
        if (
          (invite.scopeKind === "single_turn" || invite.scopeKind === "max_rounds") &&
          (!combat || combat.status !== "active")
        ) {
          throw new GmCampaignError(
            "O combate deste convite não está mais ativo.",
            409,
            sess.revision,
          );
        }

        const leaseId = randomUUID();
        const { allowedActionKinds, allowedResourceKinds } =
          computePeerDelegationPermissions(invite.allowedResources);
        const startRound = combat ? combat.round : null;
        const startTurnIndex = combat ? combat.turnIndex : null;
        const maxRound =
          invite.scopeKind === "max_rounds" && startRound !== null
            ? startRound + Math.max(0, (invite.maxRoundsCount ?? 1) - 1)
            : null;

        const lease: PeerDelegationLeaseRecord = {
          id: leaseId,
          inviteId: invite.id,
          campaignId: params.campaignId,
          sessionId: sess.id,
          encounterRunId:
            invite.scopeKind === "until_reclaimed"
              ? sess.activeRunId
              : (sess.encounterRun?.id ?? invite.encounterRunId),
          gmHeroId: hero.id,
          combatantId: hero.id,
          heroName: hero.name,
          grantedByUserId: invite.ownerUserId,
          ownerUserId: hero.ownerId,
          ownerAlias: ownerMember.alias,
          recipientUserId: requester.userId,
          recipientAlias: requester.alias,
          controller: "peer_player",
          grantOrigin: "voluntary_peer",
          scopeKind: invite.scopeKind,
          allowedResources: normalizePeerResourcePermissions(invite.allowedResources),
          allowedActionKinds,
          allowedResourceKinds,
          note: invite.note,
          startRound,
          startTurnIndex,
          maxRound,
          status: "active",
          terminationReason: null,
          terminatedByUserId: null,
          revision: 1,
          createdAtMs: now,
          expiresAtMs: now + invite.ttlMinutes * 60 * 1000,
          revokedAtMs: null,
          completedAtMs: null,
        };

        const acceptedInvite: PeerDelegationInviteRecord = {
          ...invite,
          status: "accepted",
          resolutionReason: "accepted",
          resolvedByUserId: requester.userId,
          acceptedLeaseId: leaseId,
          resolvedAtMs: now,
          revision: invite.revision + 1,
        };

        await tx.insertPeerLease(lease);
        await tx.updateInvite(acceptedInvite);
        const nextRevision = sess.revision + 1;
        await tx.bumpSessionRevision(params.campaignId, sess.id, nextRevision);

        await tx.appendEvent({
          visibility: "public",
          kind: "system",
          actorUserId: requester.userId,
          summary: `${requester.alias} aceitou a delegação temporária de ${hero.name} (oferecida por ${ownerMember.alias} · ${PEER_DELEGATION_SCOPE_LABELS[lease.scopeKind]}).`,
          payload: {
            source: "peer_delegation",
            event: "accepted",
            grantOrigin: "voluntary_peer",
            inviteId: invite.id,
            leaseId: lease.id,
            gmHeroId: hero.id,
            ownerUserId: hero.ownerId,
            recipientUserId: requester.userId,
            scopeKind: lease.scopeKind,
            allowedResourceKinds: [...lease.allowedResourceKinds],
          },
        });

        const receipt = {
          ok: true as const,
          action: "accept" as const,
          revision: nextRevision,
          invite: toPublicPeerDelegationInviteView(acceptedInvite),
          lease: toPublicPeerDelegationLeaseView(lease),
        };
        await tx.saveIdempotency({
          sessionId: sess.id,
          actorId: params.requesterUserId,
          idempotencyKey: input.idempotencyKey,
          payloadHash,
          resultingRevision: nextRevision,
          receipt: receipt as unknown as Record<string, unknown>,
        });

        return receipt;
      },
      { artificialDelayBeforeExecMs: params.artificialDelayBeforeExecMs },
    );
  }

  /**
   * 3) Encerramento explícito de uma delegação voluntária ativa:
   * - `reclaim`: Retomar controle pelo DONO (funciona mesmo se a feature flag for desligada em rollback!).
   * - `return`: Devolver controle pelo COLEGA aceito.
   * - `revoke`: Encerrar delegação pelo MESTRE (ou pelo dono).
   *
   * Atualiza `gm_session.revision` atomicamente (fazendo qualquer ação obsoleta falhar com 409),
   * preserva integralmente ações já liquidadas e renova prazos de rolagens pendentes para o dono.
   */
  async terminateDelegation(params: {
    requesterUserId: string;
    campaignId: string;
    sessionId: string;
    leaseId: string;
    rawInput: unknown;
    artificialDelayBeforeExecMs?: number;
  }): Promise<{
    ok: true;
    revision: number;
    status: "revoked";
    terminationReason: PeerDelegationTerminationReason;
  }> {
    const parsed = terminatePeerDelegationSchema.safeParse(params.rawInput);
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
    const payloadHash = stableHash({
      op: "terminate_peer_delegation",
      leaseId: params.leaseId,
      ...input,
    });

    return this.repo.withSessionTransaction(
      params.campaignId,
      params.sessionId,
      async (tx) => {
        const now = this.nowMs();
        const sess = await tx.getSession(params.campaignId, params.sessionId);
        if (!sess) throw new GmCampaignError("Sessão indisponível.", 404);

        if (input.idempotencyKey) {
          const prior = await tx.findIdempotency(
            sess.id,
            params.requesterUserId,
            input.idempotencyKey,
          );
          if (prior) {
            if (prior.payloadHash !== payloadHash) {
              throw new GmCampaignError(
                "Chave de idempotência reutilizada com dados diferentes.",
                409,
                sess.revision,
              );
            }
            return prior.receipt as {
              ok: true;
              revision: number;
              status: "revoked";
              terminationReason: PeerDelegationTerminationReason;
            };
          }
        }

        const requester = await tx.getMember(params.campaignId, params.requesterUserId);
        if (!requester || requester.status !== "active") {
          throw new GmCampaignError("Sessão indisponível.", 404);
        }

        const lease = await tx.getPeerLeaseById(
          params.campaignId,
          sess.id,
          params.leaseId,
        );
        if (!lease) {
          throw new GmCampaignError("Delegação temporária não encontrada.", 404);
        }

        const isOwner = lease.ownerUserId === params.requesterUserId;
        const isDelegate = lease.recipientUserId === params.requesterUserId;
        const isGm = requester.role === "gm";

        if (input.action === "reclaim" && !isOwner) {
          throw new GmCampaignError(
            "Apenas o dono do personagem pode retomar o controle.",
            403,
          );
        }
        if (input.action === "return" && !isDelegate) {
          throw new GmCampaignError(
            "Apenas o colega que recebeu a delegação pode devolver o controle.",
            403,
          );
        }
        if (input.action === "revoke" && !isGm && !isOwner) {
          throw new GmCampaignError(
            "Apenas o Mestre ou o dono do personagem pode encerrar esta delegação.",
            403,
          );
        }

        if (
          input.expectedRevision !== undefined &&
          sess.revision !== input.expectedRevision
        ) {
          throw new GmCampaignError(
            "A mesa foi atualizada durante a operação. Sincronize e tente novamente.",
            409,
            sess.revision,
          );
        }

        if (lease.status !== "active") {
          return {
            ok: true,
            revision: sess.revision,
            status: "revoked",
            terminationReason: lease.terminationReason ?? "owner_reclaimed",
          };
        }

        const terminationReason: PeerDelegationTerminationReason =
          input.action === "reclaim"
            ? "owner_reclaimed"
            : input.action === "return"
              ? "delegate_returned"
              : isOwner && !isGm
                ? "owner_reclaimed"
                : "gm_revoked";

        await tx.updatePeerLease({
          ...lease,
          status: "revoked",
          terminationReason,
          terminatedByUserId: requester.userId,
          revokedAtMs: now,
          revision: lease.revision + 1,
        });

        // Devolve rolagens pendentes ao dono com janela renovada (sem criar segunda rolagem)
        if (sess.encounterRun && sess.encounterRun.status === "active") {
          const nextData = structuredClone(sess.encounterRun.data);
          if (refreshPendingRollDeadlinesForActor(nextData, lease.combatantId, now)) {
            await tx.saveEncounterRunData(sess.encounterRun.id, nextData);
          }
        }

        const nextRevision = sess.revision + 1;
        await tx.bumpSessionRevision(params.campaignId, sess.id, nextRevision);

        const summary =
          terminationReason === "owner_reclaimed"
            ? `${requester.alias} retomou o controle de ${lease.heroName} (delegação voluntária encerrada).`
            : terminationReason === "delegate_returned"
              ? `${requester.alias} devolveu o controle de ${lease.heroName} para ${lease.ownerAlias}.`
              : `Mestre ${requester.alias} encerrou a delegação temporária de ${lease.heroName}.`;

        await tx.appendEvent({
          visibility: "public",
          kind: "system",
          actorUserId: requester.userId,
          summary,
          payload: {
            source: "peer_delegation",
            event: terminationReason,
            leaseId: lease.id,
            gmHeroId: lease.gmHeroId,
            combatantId: lease.combatantId,
            ownerUserId: lease.ownerUserId,
            recipientUserId: lease.recipientUserId,
          },
        });

        const receipt = {
          ok: true as const,
          revision: nextRevision,
          status: "revoked" as const,
          terminationReason,
        };
        if (input.idempotencyKey) {
          await tx.saveIdempotency({
            sessionId: sess.id,
            actorId: params.requesterUserId,
            idempotencyKey: input.idempotencyKey,
            payloadHash,
            resultingRevision: nextRevision,
            receipt: receipt as unknown as Record<string, unknown>,
          });
        }
        return receipt;
      },
      { artificialDelayBeforeExecMs: params.artificialDelayBeforeExecMs },
    );
  }

  /**
   * 4) Simulação canônica do impacto do heartbeat de presença (`status: "active"`):
   * - Leases de `absence_takeover` (Mestre/IA por ausência) são revogadas automaticamente (`owner_returned`).
   * - Leases de `voluntary_peer` (delegação voluntária a colega) PERMANECEM ATIVAS mesmo com
   *   a aba do dono aberta!
   */
  async recordOwnerPresenceHeartbeat(params: {
    userId: string;
    campaignId: string;
    sessionId: string;
  }): Promise<{
    ok: true;
    revision: number;
    revokedAbsenceLeaseIds: string[];
    preservedPeerLeaseIds: string[];
  }> {
    return this.repo.withSessionTransaction(
      params.campaignId,
      params.sessionId,
      async (tx) => {
        const now = this.nowMs();
        const sess = await tx.getSession(params.campaignId, params.sessionId);
        if (!sess) throw new GmCampaignError("Sessão indisponível.", 404);

        const member = await tx.getMember(params.campaignId, params.userId);
        if (!member || member.status !== "active") {
          throw new GmCampaignError("Sessão indisponível.", 404);
        }

        const absenceLeases = await tx.listAbsenceLeasesForSession(
          params.campaignId,
          sess.id,
        );
        const revokedAbsenceLeaseIds: string[] = [];

        if (shouldPresenceAutoRevokeGrant("absence_takeover")) {
          for (const lease of absenceLeases) {
            if (lease.ownerUserId !== params.userId || lease.status !== "active") {
              continue;
            }
            await tx.updateAbsenceLease({
              ...lease,
              status: "revoked",
              revocationReason: "owner_returned",
              revokedByUserId: params.userId,
              revokedAtMs: now,
              revision: lease.revision + 1,
            });
            revokedAbsenceLeaseIds.push(lease.id);
          }
        }

        const peerLeases = await tx.listPeerLeasesForSession(
          params.campaignId,
          sess.id,
        );
        // Delegações voluntárias entre colegas NUNCA são revogadas pelo heartbeat da aba do dono
        const preservedPeerLeaseIds: string[] = [];
        for (const lease of peerLeases) {
          if (
            lease.ownerUserId === params.userId &&
            lease.status === "active" &&
            lease.expiresAtMs > now &&
            !shouldPresenceAutoRevokeGrant(lease.grantOrigin)
          ) {
            preservedPeerLeaseIds.push(lease.id);
          }
        }

        let revision = sess.revision;
        if (revokedAbsenceLeaseIds.length > 0) {
          revision += 1;
          await tx.bumpSessionRevision(params.campaignId, sess.id, revision);
          await tx.appendEvent({
            visibility: "public",
            kind: "system",
            actorUserId: params.userId,
            summary: `${member.alias} retornou à mesa e retomou o controle de ausência.`,
            payload: {
              source: "pc_control_lease",
              event: "owner_returned",
              revokedLeaseIds: revokedAbsenceLeaseIds,
            },
          });
        }

        return {
          ok: true,
          revision,
          revokedAbsenceLeaseIds,
          preservedPeerLeaseIds,
        };
      },
    );
  }

  /**
   * 5) Execução transacional de `combat_action` vinculada ao ator efetivo (`actingAsCombatantId`)
   * e à revisão da sessão (`expectedRevision`).
   * - Garante atomicidade em corridas contra retomada/revogação/devolução.
   * - Preserva a ordem de iniciativa intacta.
   * - Atribui no log ao personagem E identifica quem comandou a ação.
   */
  async submitCombatAction(params: {
    requesterUserId: string;
    campaignId: string;
    sessionId: string;
    actingAsCombatantId: string;
    expectedRevision: number;
    idempotencyKey: string;
    action: CombatAction;
    artificialDelayBeforeExecMs?: number;
  }): Promise<{
    ok: true;
    revision: number;
    mode: "owner" | "peer_delegate";
    completedDelegationReason?: PeerDelegationTerminationReason;
    combat: CombatState;
  }> {
    const metaParsed = peerDelegatedActionEnvelopeSchema.safeParse({
      actingAsCombatantId: params.actingAsCombatantId,
      expectedRevision: params.expectedRevision,
      idempotencyKey: params.idempotencyKey,
    });
    if (!metaParsed.success) {
      throw new GmCampaignError("Envelope de ação inválido.", 400);
    }

    const payloadHash = stableHash({
      op: "peer_combat_action",
      actingAsCombatantId: params.actingAsCombatantId,
      action: params.action,
    });

    return this.repo.withSessionTransaction(
      params.campaignId,
      params.sessionId,
      async (tx) => {
        const now = this.nowMs();
        const sess = await tx.getSession(params.campaignId, params.sessionId);
        if (!sess) throw new GmCampaignError("Sessão indisponível.", 404);

        const prior = await tx.findIdempotency(
          sess.id,
          params.requesterUserId,
          params.idempotencyKey,
        );
        if (prior) {
          if (prior.payloadHash !== payloadHash) {
            throw new GmCampaignError(
              "Chave de idempotência reutilizada com ação diferente.",
              409,
              sess.revision,
            );
          }
          return prior.receipt as {
            ok: true;
            revision: number;
            mode: "owner" | "peer_delegate";
            completedDelegationReason?: PeerDelegationTerminationReason;
            combat: CombatState;
          };
        }

        const requester = await tx.getMember(params.campaignId, params.requesterUserId);
        if (!requester || requester.status !== "active") {
          throw new GmCampaignError("Sessão indisponível.", 404);
        }

        if (sess.revision !== params.expectedRevision) {
          throw new GmCampaignError(
            "A mesa foi atualizada por outro participante (revisão obsoleta).",
            409,
            sess.revision,
          );
        }

        if (
          sess.phase !== "combat" ||
          !sess.encounterRun ||
          sess.encounterRun.status !== "active"
        ) {
          throw new GmCampaignError("Não há combate ativo no momento.", 409, sess.revision);
        }

        const run = structuredClone(sess.encounterRun.data);
        const combat = run.combat;
        const targetId = combat.pendingHellfireShield
          ? combat.pendingHellfireShield.defenderId
          : combat.pendingAoo
            ? combat.pendingAoo.reactorId
            : currentActor(combat).id;
        const targetCombatant = combat.combatants.find((c) => c.id === targetId);

        const ownerMember =
          targetCombatant?.ownerId
            ? await tx.getMember(params.campaignId, targetCombatant.ownerId)
            : null;

        const peerLeases = await tx.listPeerLeasesForSession(params.campaignId, sess.id);
        const activePeerLease =
          peerLeases.find(
            (l) => l.combatantId === targetId && l.status === "active",
          ) ?? null;

        const absenceLeases = await tx.listAbsenceLeasesForSession(
          params.campaignId,
          sess.id,
        );
        const hasOtherActiveTemporaryController = absenceLeases.some(
          (l) =>
            l.combatantId === targetId &&
            l.status === "active" &&
            l.expiresAtMs > now,
        );

        const authz = assertPeerDelegatedCombatActionAuthorized({
          featureEnabled: this.checkEnabled(),
          campaignId: params.campaignId,
          sessionId: sess.id,
          sessionPhase: sess.phase,
          encounterRunId: sess.encounterRun.id,
          combat,
          nowMs: now,
          requesterUserId: params.requesterUserId,
          requesterRole: requester.role,
          ownerMember: ownerMember
            ? { userId: ownerMember.userId, status: ownerMember.status }
            : null,
          requesterMember: {
            userId: requester.userId,
            role: requester.role,
            status: requester.status,
          },
          activePeerLease,
          hasOtherActiveTemporaryController,
          actingAsCombatantId: params.actingAsCombatantId,
          action: params.action,
        });

        if (!authz.authorized) {
          if (authz.shouldExpireLeaseId && activePeerLease) {
            await tx.updatePeerLease({
              ...activePeerLease,
              status: "expired",
              terminationReason: "ttl_expired",
              revision: activePeerLease.revision + 1,
            });
          } else if (authz.shouldRevokeLeaseId && activePeerLease) {
            await tx.updatePeerLease({
              ...activePeerLease,
              status: "revoked",
              terminationReason: authz.shouldRevokeReason ?? "member_revoked",
              revokedAtMs: now,
              revision: activePeerLease.revision + 1,
            });
          }
          throw new GmCampaignError(
            authz.message,
            authz.status,
            authz.status === 409 ? sess.revision : undefined,
          );
        }

        const prevRound = combat.round;
        const prevTurnIndex = combat.turnIndex;
        const wasPendingAoo = Boolean(combat.pendingAoo);
        const wasPendingHellfireShield = Boolean(combat.pendingHellfireShield);
        const prevLogLen = combat.log.length;

        const nextCombat = applyAction(combat, params.action);
        run.combat = nextCombat;
        await tx.saveEncounterRunData(sess.encounterRun.id, run);

        let completedDelegationReason: PeerDelegationTerminationReason | undefined;
        if (authz.mode === "peer_delegate" && authz.lease) {
          const post = evaluatePostActionPeerDelegationCompletion({
            lease: authz.lease,
            prevRound,
            prevTurnIndex,
            wasPendingAoo,
            wasPendingHellfireShield,
            nextCombat,
          });
          if (post.shouldComplete) {
            completedDelegationReason = post.reason ?? "turn_ended";
            await tx.updatePeerLease({
              ...authz.lease,
              status: "completed",
              terminationReason: completedDelegationReason,
              completedAtMs: now,
              revision: authz.lease.revision + 1,
            });
          }
        }

        const nextRevision = sess.revision + 1;
        await tx.bumpSessionRevision(params.campaignId, sess.id, nextRevision);

        const newLogs = nextCombat.log.slice(prevLogLen);
        const lastLog = newLogs[newLogs.length - 1];
        const rawSummary =
          lastLog?.message ??
          `${targetCombatant?.name ?? params.action.actorId} executou ${params.action.type}.`;

        if (authz.mode === "peer_delegate" && authz.lease) {
          const attribution = buildPeerDelegationAttribution(authz.lease);
          await tx.appendEvent({
            visibility: "public",
            kind: "combat",
            actorUserId: requester.userId,
            summary: formatPeerDelegatedEventSummary({
              heroName: authz.lease.heroName,
              actingUserAlias: requester.alias,
              summaryLine: rawSummary,
            }),
            payload: {
              actorId: params.action.actorId,
              ...(params.action.targetId ? { targetId: params.action.targetId } : {}),
              controlAttribution: attribution,
            },
          });
        } else {
          await tx.appendEvent({
            visibility: "public",
            kind: "combat",
            actorUserId: requester.userId,
            summary: rawSummary,
            payload: {
              actorId: params.action.actorId,
              ...(params.action.targetId ? { targetId: params.action.targetId } : {}),
            },
          });
        }

        const receipt = {
          ok: true as const,
          revision: nextRevision,
          mode: authz.mode,
          ...(completedDelegationReason ? { completedDelegationReason } : {}),
          combat: nextCombat,
        };
        await tx.saveIdempotency({
          sessionId: sess.id,
          actorId: params.requesterUserId,
          idempotencyKey: params.idempotencyKey,
          payloadHash,
          resultingRevision: nextRevision,
          receipt: receipt as unknown as Record<string, unknown>,
        });

        return receipt;
      },
      { artificialDelayBeforeExecMs: params.artificialDelayBeforeExecMs },
    );
  }

  /**
   * 6) Resolução transacional de rolagem pendente com suporte a delegação entre colegas:
   * - Garante no máximo UMA resolução por `rollRequestId` (sem segunda rolagem).
   * - Devolve automaticamente ao dono se a delegação terminar antes da rolagem.
   */
  async resolvePendingRoll(params: {
    requesterUserId: string;
    campaignId: string;
    sessionId: string;
    rollRequestId: string;
    expectedRevision: number;
    expectedRollVersion?: number;
    idempotencyKey: string;
  }): Promise<{
    ok: true;
    revision: number;
    source: "manual" | "delegated";
    resolvedRequest: PendingRollRequest;
  }> {
    const payloadHash = stableHash({
      op: "peer_resolve_roll",
      rollRequestId: params.rollRequestId,
      expectedRollVersion: params.expectedRollVersion,
    });

    return this.repo.withSessionTransaction(
      params.campaignId,
      params.sessionId,
      async (tx) => {
        const now = this.nowMs();
        const sess = await tx.getSession(params.campaignId, params.sessionId);
        if (!sess) throw new GmCampaignError("Sessão indisponível.", 404);

        const prior = await tx.findIdempotency(
          sess.id,
          params.requesterUserId,
          params.idempotencyKey,
        );
        if (prior) {
          if (prior.payloadHash !== payloadHash) {
            throw new GmCampaignError(
              "Chave de idempotência reutilizada com pedido de rolagem diferente.",
              409,
              sess.revision,
            );
          }
          return prior.receipt as {
            ok: true;
            revision: number;
            source: "manual" | "delegated";
            resolvedRequest: PendingRollRequest;
          };
        }

        const requester = await tx.getMember(params.campaignId, params.requesterUserId);
        if (!requester || requester.status !== "active") {
          throw new GmCampaignError("Sessão indisponível.", 404);
        }

        if (sess.revision !== params.expectedRevision) {
          throw new GmCampaignError(
            "A mesa foi atualizada por outro participante (revisão obsoleta).",
            409,
            sess.revision,
          );
        }

        if (
          sess.phase !== "combat" ||
          !sess.encounterRun ||
          sess.encounterRun.status !== "active"
        ) {
          throw new GmCampaignError("Não há combate ativo no momento.", 409, sess.revision);
        }

        const run = structuredClone(sess.encounterRun.data);
        const ir = run.combat.interactiveRolls;
        if (!ir?.enabled) {
          throw new GmCampaignError("Rolagens interativas não estão ativas.", 400);
        }

        const lookup = findRollRequest(ir, params.rollRequestId);
        if (!lookup) {
          throw new GmCampaignError("Pedido de rolagem não encontrado.", 404);
        }

        if (!lookup.isPending) {
          throw new GmCampaignError(
            "Este pedido de rolagem já foi resolvido; segunda rolagem não permitida.",
            409,
            sess.revision,
          );
        }

        if (
          params.expectedRollVersion !== undefined &&
          lookup.request.version !== params.expectedRollVersion
        ) {
          throw new GmCampaignError(
            "Pedido de rolagem desatualizado.",
            409,
            sess.revision,
          );
        }

        const actorUnit = run.combat.combatants.find(
          (c) => c.id === lookup.request.actorId,
        );
        const peerLeases = await tx.listPeerLeasesForSession(params.campaignId, sess.id);
        const activePeerLease =
          peerLeases.find(
            (l) => l.combatantId === lookup.request.actorId && l.status === "active",
          ) ?? null;

        const absenceLeases = await tx.listAbsenceLeasesForSession(
          params.campaignId,
          sess.id,
        );
        const hasOtherActiveTemporaryController = absenceLeases.some(
          (l) =>
            l.combatantId === lookup.request.actorId &&
            l.status === "active" &&
            l.expiresAtMs > now,
        );

        const auth = authorizePeerDelegatedRollResolution({
          featureEnabled: this.checkEnabled(),
          request: lookup.request,
          actorCombatant: actorUnit ?? null,
          requesterRole: requester.role,
          requesterUserId: requester.userId,
          nowMs: now,
          encounterRunId: sess.encounterRun.id,
          activePeerLease,
          hasOtherActiveTemporaryController,
        });
        if (!auth.ok) {
          throw new GmCampaignError(
            auth.error,
            auth.status,
            auth.status === 409 ? sess.revision : undefined,
          );
        }

        const resolvedCombat = applyAction(
          run.combat,
          {
            type: "resolve-roll",
            actorId: lookup.request.actorId,
            rollRequestId: lookup.request.id,
            expectedRollVersion: lookup.request.version,
          },
          {
            rollResolutionSource: auth.source,
            rollResolvedByUserId: requester.userId,
            nowMs: now,
          },
        );

        run.combat = resolvedCombat;
        await tx.saveEncounterRunData(sess.encounterRun.id, run);
        const nextRevision = sess.revision + 1;
        await tx.bumpSessionRevision(params.campaignId, sess.id, nextRevision);

        const resolvedLookup = resolvedCombat.interactiveRolls
          ? findRollRequest(resolvedCombat.interactiveRolls, params.rollRequestId)
          : null;
        const resolvedRequest: PendingRollRequest = resolvedLookup?.request ?? {
          ...lookup.request,
          status: "resolved",
          resolutionSource: auth.source,
          resolvedAtMs: now,
          resolvedByUserId: requester.userId,
        };

        await tx.appendEvent({
          visibility: "public",
          kind: "combat",
          actorUserId: requester.userId,
          summary:
            auth.source === "delegated" && auth.actingLease
              ? formatPeerDelegatedEventSummary({
                  heroName: auth.actingLease.heroName,
                  actingUserAlias: requester.alias,
                  summaryLine: `Rolagem resolvida: ${lookup.request.title}`,
                })
              : `${lookup.request.actorName} resolveu a rolagem: ${lookup.request.title}`,
          payload: {
            rollRequestId: lookup.request.id,
            actorId: lookup.request.actorId,
            resolutionSource: auth.source,
            ...(auth.actingLease
              ? { controlAttribution: buildPeerDelegationAttribution(auth.actingLease) }
              : {}),
          },
        });

        const receipt = {
          ok: true as const,
          revision: nextRevision,
          source: auth.source,
          resolvedRequest,
        };
        await tx.saveIdempotency({
          sessionId: sess.id,
          actorId: params.requesterUserId,
          idempotencyKey: params.idempotencyKey,
          payloadHash,
          resultingRevision: nextRevision,
          receipt: receipt as unknown as Record<string, unknown>,
        });

        return receipt;
      },
    );
  }

  /**
   * 7) Leitura sincronizada para recarga, reconexão e múltiplas abas (inclui SSE fingerprint).
   */
  async getPlayerSessionView(params: {
    viewerUserId: string;
    campaignId: string;
    sessionId: string;
    preferredSelectedActorId?: string | null;
  }): Promise<PlayerDelegationSessionView> {
    return this.repo.withSessionTransaction(
      params.campaignId,
      params.sessionId,
      async (tx) => {
        const now = this.nowMs();
        const sess = await tx.getSession(params.campaignId, params.sessionId);
        if (!sess) throw new GmCampaignError("Sessão indisponível.", 404);

        const member = await tx.getMember(params.campaignId, params.viewerUserId);
        if (!member || member.status !== "active") {
          throw new GmCampaignError("Sessão indisponível.", 404);
        }

        const heroes = await tx.listActiveHeroes(params.campaignId);
        const invites = await tx.listInvitesForSession(params.campaignId, sess.id);
        const peerLeases = await tx.listPeerLeasesForSession(params.campaignId, sess.id);
        const absenceLeases = await tx.listAbsenceLeasesForSession(
          params.campaignId,
          sess.id,
        );

        const featureEnabled = this.checkEnabled();
        const ownHeroRow = heroes.find((h) => h.ownerId === member.userId) ?? null;

        const pendingIncomingInvites = invites
          .filter(
            (i) =>
              i.recipientUserId === member.userId &&
              i.status === "pending" &&
              i.expiresAtMs > now,
          )
          .map(toPublicPeerDelegationInviteView);

        const pendingOutgoingInvites = invites
          .filter(
            (i) =>
              i.ownerUserId === member.userId &&
              i.status === "pending" &&
              i.expiresAtMs > now,
          )
          .map(toPublicPeerDelegationInviteView);

        const validActiveLeases = peerLeases.filter((l) =>
          isPeerDelegationLeaseCurrentlyValid(l, now, sess.activeRunId),
        );

        const otherControlledCombatantIds = new Set(
          absenceLeases
            .filter((l) => l.status === "active" && l.expiresAtMs > now)
            .map((l) => l.combatantId),
        );

        const encounterView =
          sess.encounterRun && member.role === "player"
            ? projectEncounterForSelectedActor({
                runId: sess.encounterRun.id,
                run: sess.encounterRun.data,
                viewerUserId: member.userId,
                viewerAlias: member.alias,
                ownHero: ownHeroRow
                  ? { heroId: ownHeroRow.id, heroName: ownHeroRow.name }
                  : null,
                partyBuilds: heroes.map((h) => ({ ...h.build, id: h.id })),
                settings: sess.settings,
                paused: sess.phase === "paused",
                nowMs: now,
                featureEnabled,
                activePeerLeases: validActiveLeases,
                preferredSelectedActorId: params.preferredSelectedActorId,
                otherControlledCombatantIds,
              })
            : null;

        const sseFingerprint = computePeerDelegationSseFingerprint({
          viewerUserId: member.userId,
          viewerRole: member.role,
          invites,
          leases: peerLeases,
          nowMs: now,
        });

        return {
          featureEnabled,
          revision: sess.revision,
          sseFingerprint,
          pendingIncomingInvites,
          pendingOutgoingInvites,
          activePeerLeases: validActiveLeases.map(toPublicPeerDelegationLeaseView),
          encounterView,
        };
      },
    );
  }
}
