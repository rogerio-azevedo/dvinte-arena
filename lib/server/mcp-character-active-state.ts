import { and, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import {
  arena,
  arenaParticipant,
  campaign,
  campaignEvent,
  campaignMember,
  campaignSession,
  gmEncounterRun,
  gmSession,
  lobby,
  lobbyPlayer,
} from "@/lib/db/schema";
import { MAX_STAGE } from "@/lib/game/progression";
import type { CopilotDbTx } from "./gm-copilot/grants";
import { LOBBY_PRESENCE_TTL_MS } from "./lobby-presence";

export interface GrimoireSessionStateSnapshot {
  openSessionIds: string[];
  phases: string[];
  revisions: number[];
  clockSeconds: number[];
}

export type PersistentArenaState = "active" | "paused" | "closed-lobby" | "without-lobby";

/**
 * The lobby directory's "paused" is presentation-only: the durable Arena
 * remains active and can still be resumed/settled. Never release this blocker
 * solely because of inactivity, a closed lobby, or a missing lobby.
 */
export function persistentArenaBlock(input: {
  arenaId: string;
  lobbyStatus: "open" | "running" | "closed" | null;
  hasOnlinePlayer: boolean;
}): McpCharacterActiveState {
  const state: PersistentArenaState =
    input.lobbyStatus === "closed" ? "closed-lobby" :
    input.lobbyStatus === null ? "without-lobby" :
    input.lobbyStatus === "running" && !input.hasOnlinePlayer ? "paused" : "active";
  const path = `/arena/${encodeURIComponent(input.arenaId)}`;
  const stateText = state === "paused" ? "está pausada (sem jogadores online), mas o combate continua salvo como ativo" :
    state === "closed-lobby" ? "tem sala encerrada, mas o combate continua salvo como ativo" :
    state === "without-lobby" ? "não está vinculada a uma sala aberta, mas o combate continua salvo como ativo" :
    "possui combate ativo";
  return {
    canModifyNow: false,
    hasActiveCombat: true,
    hasActiveSession: false,
    hasActiveLobby: input.lobbyStatus === "running" || input.lobbyStatus === "open",
    blockedCode: "ACTIVE_COMBAT_BLOCKED",
    blockingArena: { id: input.arenaId, path, state },
    blockedReason: `Uma Arena persistente vinculada a este personagem ${stateText}. Abra ${path} e conclua a partida persistente (inclusive a recompensa quando aplicável) antes de editar sua ficha via MCP. Esta arena pode ser diferente da História Solo que você está jogando agora.`,
    nextEntryNotice: "A ficha global não altera retroativamente snapshots existentes. Saves locais da História Solo não são observáveis pelo servidor. A ausência de jogadores não encerra uma Arena persistente nem suas operações de recompensa.",
    sessionSnapshot: null,
  };
}

export interface McpCharacterActiveState {
  canModifyNow: boolean;
  hasActiveCombat: boolean;
  hasActiveSession: boolean;
  hasActiveLobby: boolean;
  blockedCode?:
    | "ACTIVE_COMBAT_BLOCKED"
    | "ACTIVE_SESSION_BLOCKED"
    | "ACTIVE_LOBBY_BLOCKED";
  blockedReason?: string;
  blockingArena?: { id: string; path: string; state: PersistentArenaState };
  nextEntryNotice: string;
  sessionSnapshot: GrimoireSessionStateSnapshot | null;
}

/**
 * Raw running rooms can be retained in the directory after the run finishes.
 * A missing arena is ambiguous, so fail closed. Open rooms preserve the ready
 * revision guard. A started sandbox is demonstrably snapshot-only.
 */
function blockingLobbyPredicate() {
  return or(
    eq(lobby.status, "open"),
    and(
      eq(lobby.status, "running"),
      or(
        isNull(arena.id),
        and(
          ne(arena.progressionPolicy, "sandbox"),
          sql`NOT (
            ${arena.status} = 'party_lost'
            OR (${arena.status} = 'party_won' AND
                (${arena.mode} = 'pvp' OR
                 (${arena.stage} >= ${MAX_STAGE} AND
                  ${arena.settledStage} IS NOT DISTINCT FROM ${arena.stage})))
          )`,
        ),
      ),
    ),
  );
}

export async function checkMcpCharacterActiveStateTx(
  tx: CopilotDbTx,
  params:
    | { contextType: "global"; characterId: string }
    | { contextType: "gm_hero"; campaignId: string; heroId: string },
): Promise<McpCharacterActiveState> {
  if (params.contextType === "global") {
    // 1. Arenas persistentes ativas (legacy-persistent ou qualquer arena ativa não-sandbox)
    const [blockingArena] = await tx
      .select({
        arenaId: arena.id,
        lobbyStatus: lobby.status,
        hasOnlinePlayer: sql<boolean>`exists (
          select 1 from lobby_player lp
          where lp.lobby_id = ${arena.lobbyId}
            and lp.last_seen_at > clock_timestamp() - (${LOBBY_PRESENCE_TTL_MS} * interval '1 millisecond')
        )`,
      })
      .from(arenaParticipant)
      .innerJoin(arena, eq(arena.id, arenaParticipant.arenaId))
      .leftJoin(lobby, eq(lobby.id, arena.lobbyId))
      .where(
        and(
          eq(arena.status, "active"),
          ne(arena.progressionPolicy, "sandbox"),
          or(
            eq(arenaParticipant.characterId, params.characterId),
            eq(arenaParticipant.sourceCharacterId, params.characterId),
          ),
        ),
      )
      // Determinismo: se houver várias, apresentar primeiro a mais recentemente atualizada.
      .orderBy(desc(arena.updatedAt), arena.id)
      .limit(1);

    if (blockingArena) {
      return persistentArenaBlock(blockingArena);
    }

    // 2. Lobby multiplayer aberto ou em execução vinculado ao personagem global
    const [blockingLobby] = await tx
      .select({ lobbyId: lobby.id, status: lobby.status, code: lobby.code, arenaId: arena.id })
      .from(lobbyPlayer)
      .innerJoin(lobby, eq(lobby.id, lobbyPlayer.lobbyId))
      .leftJoin(arena, eq(arena.id, lobby.arenaId))
      .where(
        and(
          eq(lobbyPlayer.characterId, params.characterId),
          blockingLobbyPredicate(),
        ),
      )
      .limit(1);

    if (blockingLobby) {
      return {
        canModifyNow: false,
        hasActiveCombat: false,
        hasActiveSession: false,
        hasActiveLobby: true,
        blockedCode: "ACTIVE_LOBBY_BLOCKED",
        blockedReason:
          blockingLobby.status === "open"
            ? `Este personagem global está selecionado em uma sala aberta. Saia da sala /lobby/${encodeURIComponent(blockingLobby.code)} antes de editar a ficha via MCP.`
            : `Este personagem global está vinculado a uma sala persistente ainda em execução ou sem encerramento verificável. Verifique /lobby/${encodeURIComponent(blockingLobby.code)} antes de editar a ficha via MCP.`,
        nextEntryNotice:
          "Alterações na ficha global só entram em vigor na próxima entrada; lobbies/arenas em andamento não são modificados retroativamente.",
        sessionSnapshot: null,
      };
    }

    // 3. Combate ou sessão aberta no Modo História Coop. O save Solo é local e não observável.
    const coopCharacterMatchSql = sql`(
      (${campaignMember.hero}->>'id' = ${params.characterId})
      OR EXISTS (
        SELECT 1
        FROM jsonb_each_text(COALESCE(${campaign.snapshot}->'companionSources', '{}'::jsonb)) AS kv(hero_id, source_char_id)
        WHERE kv.source_char_id = ${params.characterId}
      )
      OR EXISTS (
        SELECT 1
        FROM ${campaignEvent} ce
        WHERE ce.campaign_id = ${campaign.id}
          AND (
            ce.command->>'characterId' = ${params.characterId}
            OR ce.command->'action'->>'characterId' = ${params.characterId}
          )
      )
    )`;

    const [activeCoopCombat] = await tx
      .select({ campaignId: campaign.id })
      .from(campaign)
      .leftJoin(campaignMember, eq(campaignMember.campaignId, campaign.id))
      .where(
        and(
          sql`${campaign.snapshot}->>'phase' = 'combat'`,
          sql`${campaign.snapshot}->'activeCombat'->>'status' = 'active'`,
          coopCharacterMatchSql,
        ),
      )
      .limit(1);

    if (activeCoopCombat) {
      return {
        canModifyNow: false,
        hasActiveCombat: true,
        hasActiveSession: true,
        hasActiveLobby: false,
        blockedCode: "ACTIVE_COMBAT_BLOCKED",
        blockedReason:
          "Este personagem global está em combate ativo no Modo História Coop. Conclua o combate e feche a sessão antes de editar a ficha via MCP.",
        nextEntryNotice:
          "Alterações na ficha global só entram em vigor na próxima entrada; saves/combates em andamento permanecem intactos.",
        sessionSnapshot: null,
      };
    }

    const [openCoopSession] = await tx
      .select({ sessionId: campaignSession.id })
      .from(campaignSession)
      .innerJoin(campaign, eq(campaign.id, campaignSession.campaignId))
      .leftJoin(campaignMember, eq(campaignMember.campaignId, campaign.id))
      .where(and(isNull(campaignSession.closedAt), coopCharacterMatchSql))
      .limit(1);

    if (openCoopSession) {
      return {
        canModifyNow: false,
        hasActiveCombat: false,
        hasActiveSession: true,
        hasActiveLobby: false,
        blockedCode: "ACTIVE_SESSION_BLOCKED",
        blockedReason:
          "Este personagem global possui uma sessão aberta no Modo História Coop. Feche a sessão antes de editar a ficha via MCP.",
        nextEntryNotice:
          "Alterações na ficha global valem apenas para novas instâncias; saves/sandbox existentes não recebem escrita retroativa.",
        sessionSnapshot: null,
      };
    }

    return {
      canModifyNow: true,
      hasActiveCombat: false,
      hasActiveSession: false,
      hasActiveLobby: false,
      nextEntryNotice:
        "Alterações atualizam exclusivamente a ficha global para novas instâncias (Arena/História); saves locais do navegador (não observáveis pelo servidor), Arena Sandbox, PvP e campanhas da Mesa permanecem 100% isolados e inalterados.",
      sessionSnapshot: null,
    };
  }

  // Contexto GM_HERO
  const openSessions = await tx
    .select({
      id: gmSession.id,
      phase: gmSession.phase,
      revision: gmSession.revision,
      scene: gmSession.scene,
    })
    .from(gmSession)
    .where(
      and(
        eq(gmSession.campaignId, params.campaignId),
        or(
          isNull(gmSession.closedAt),
          inArray(gmSession.phase, ["scene", "combat", "paused"]),
        ),
      ),
    );

  const sessionSnapshot: GrimoireSessionStateSnapshot = {
    openSessionIds: openSessions.map((s) => s.id).sort(),
    phases: openSessions.map((s) => s.phase).sort(),
    revisions: openSessions.map((s) => s.revision),
    clockSeconds: openSessions.map(
      (s) =>
        s.scene?.explorationClock?.elapsedSeconds ??
        Math.round((s.scene?.explorationClock?.elapsedMinutes ?? 0) * 60),
    ),
  };

  const [activeRun] = await tx
    .select({ id: gmEncounterRun.id })
    .from(gmEncounterRun)
    .where(
      and(
        eq(gmEncounterRun.campaignId, params.campaignId),
        eq(gmEncounterRun.status, "active"),
      ),
    )
    .limit(1);

  const [blockingHeroArena] = await tx
    .select({ arenaId: arena.id })
    .from(arenaParticipant)
    .innerJoin(arena, eq(arena.id, arenaParticipant.arenaId))
    .where(
      and(
        eq(arena.status, "active"),
        ne(arena.progressionPolicy, "sandbox"),
        eq(arenaParticipant.sourceCampaignId, params.campaignId),
        eq(arenaParticipant.sourceGmHeroId, params.heroId),
      ),
    )
    .limit(1);

  const [blockingHeroLobby] = await tx
    .select({ lobbyId: lobby.id, status: lobby.status, code: lobby.code, arenaId: arena.id })
    .from(lobbyPlayer)
    .innerJoin(lobby, eq(lobby.id, lobbyPlayer.lobbyId))
    .leftJoin(arena, eq(arena.id, lobby.arenaId))
    .where(
      and(
        eq(lobbyPlayer.gmCampaignId, params.campaignId),
        eq(lobbyPlayer.gmHeroId, params.heroId),
        blockingLobbyPredicate(),
      ),
    )
    .limit(1);

  const hasCombat =
    Boolean(activeRun) ||
    Boolean(blockingHeroArena) ||
    openSessions.some((s) => s.phase === "combat");

  if (hasCombat) {
    return {
      canModifyNow: false,
      hasActiveCombat: true,
      hasActiveSession: true,
      hasActiveLobby: Boolean(blockingHeroLobby),
      blockedCode: "ACTIVE_COMBAT_BLOCKED",
      blockedReason:
        "A campanha possui combate ativo em andamento. Encerre o combate e feche a sessão (checkpoint seguro) antes de editar a ficha via MCP.",
      nextEntryNotice:
        "Alterações em gm_hero exigem checkpoint seguro fora de sessão/combate e preservam integralmente os espaços já gastos no dia.",
      sessionSnapshot,
    };
  }

  if (openSessions.length > 0) {
    return {
      canModifyNow: false,
      hasActiveCombat: false,
      hasActiveSession: true,
      hasActiveLobby: Boolean(blockingHeroLobby),
      blockedCode: "ACTIVE_SESSION_BLOCKED",
      blockedReason:
        "A campanha possui uma sessão ao vivo aberta. Feche a sessão (checkpoint seguro) antes de editar a ficha via MCP; nenhuma escrita ocorre durante sessão ao vivo.",
      nextEntryNotice:
        "Alterações em gm_hero exigem checkpoint seguro fora de sessão ao vivo e preservam os espaços gastos no dia até descanso longo na Mesa.",
      sessionSnapshot,
    };
  }

  if (blockingHeroLobby) {
    return {
      canModifyNow: false,
      hasActiveCombat: false,
      hasActiveSession: false,
      hasActiveLobby: true,
      blockedCode: "ACTIVE_LOBBY_BLOCKED",
      blockedReason:
        "Este herói de campanha está em um lobby ativo/em execução. Saia do lobby antes de editar a ficha via MCP.",
      nextEntryNotice:
        "Alterações em gm_hero ficam isoladas desta campanha e não afetam fichas globais nem lobbies ativos.",
      sessionSnapshot,
    };
  }

  return {
    canModifyNow: true,
    hasActiveCombat: false,
    hasActiveSession: false,
    hasActiveLobby: false,
    nextEntryNotice:
      "Alterações atualizam exclusivamente este gm_hero nesta campanha para a próxima sessão, preservando integralmente os espaços já gastos no dia (sem conceder descanso); a ficha global e outras campanhas permanecem 100% isoladas.",
    sessionSnapshot,
  };
}
