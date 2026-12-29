import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { arena, arenaParticipant } from "@/lib/db/schema";
import {
  isSandboxInstanceId,
  type ArenaParticipantSourceKind,
  type ArenaProgressionPolicy,
} from "@/lib/game/arena-sandbox";
import type { CharacterBuild } from "@/lib/rules/types";
import { isArenaCampaignSandboxEnabled } from "./arena-sandbox/flag";
import { assertCampaignParticipantStillAuthorized } from "./arena-sandbox/resolver";
import { logArenaSandboxEvent } from "./arena-sandbox/telemetry";
import {startArenaThrowingScope,validateArenaThrowingCustody,settleArenaThrowingVictory} from "./arena-sandbox/throwing";
import { loadUserDiceStyles } from "./dice-styles";
import type { ArenaParticipantRecord, ArenaRecord } from "./models";

function toParticipantRecord(
  item: typeof arenaParticipant.$inferSelect,
): ArenaParticipantRecord {
  const snapshot: CharacterBuild = {
    ...item.buildSnapshot,
    id: item.instanceId,
    ownerId: item.userId,
  };
  return {
    userId: item.userId,
    instanceId: item.instanceId,
    sourceKind: item.sourceKind,
    characterId: item.characterId ?? null,
    sourceCharacterId: item.sourceCharacterId ?? null,
    sourceCampaignId: item.sourceCampaignId ?? null,
    sourceGmHeroId: item.sourceGmHeroId ?? null,
    sourceRevision: item.sourceRevision ?? null,
    buildSnapshot: snapshot,
    initialBuildSnapshot: item.initialBuildSnapshot ?? null,
  };
}

function toRecord(
  row: typeof arena.$inferSelect,
  participants: (typeof arenaParticipant.$inferSelect)[],
): ArenaRecord {
  const mapped = participants.map(toParticipantRecord);
  return {
    id: row.id,
    mode: row.mode,
    progressionPolicy: row.progressionPolicy,
    lobbyId: row.lobbyId ?? undefined,
    stage: row.stage,
    seed: row.seed,
    builds: mapped.map((item) => item.buildSnapshot),
    participants: mapped,
    combat: row.combat,
    title: row.title,
    log: row.actionLog,
    version: row.version,
    settledStage: row.settledStage,
    reward: row.reward ?? null,
    damageHistory: row.damageHistory ?? {},
    trades: row.trades ?? [],
    updatedAt: row.updatedAt,
  };
}

export async function loadArena(id: string): Promise<ArenaRecord | null> {
  const [row] = await db.select().from(arena).where(eq(arena.id, id));
  if (!row) return null;
  const participants = await db
    .select()
    .from(arenaParticipant)
    .where(eq(arenaParticipant.arenaId, id));
  const record = toRecord(row, participants);
  const diceStyles = await loadUserDiceStyles(participants.map((p) => p.userId));
  return { ...record, diceStyles };
}

export interface CreateArenaParticipantInput {
  userId: string;
  instanceId: string;
  sourceKind: ArenaParticipantSourceKind;
  characterId: string | null;
  sourceCharacterId: string | null;
  sourceCampaignId: string | null;
  sourceGmHeroId: string | null;
  sourceRevision: string | null;
  buildSnapshot: CharacterBuild;
}

export async function createArena(
  input: {
    id: string;
    lobbyId: string;
    mode?: "multiplayer" | "pvp";
    progressionPolicy?: ArenaProgressionPolicy;
    stage: number;
    seed: number;
    title: string;
    builds: CharacterBuild[];
    participants?: CreateArenaParticipantInput[];
    combat: ArenaRecord["combat"];
  },
  tx: Pick<typeof db, "insert">,
): Promise<ArenaRecord> {
  const progressionPolicy: ArenaProgressionPolicy =
    input.progressionPolicy ?? "legacy-persistent";
  const participants: CreateArenaParticipantInput[] =
    input.participants ??
    input.builds
      .filter((build): build is CharacterBuild & { ownerId: string } =>
        Boolean(build.ownerId),
      )
      .map((build) => ({
        userId: build.ownerId,
        instanceId: build.id,
        sourceKind: "account-character" as const,
        characterId: progressionPolicy === "sandbox" ? null : build.id,
        sourceCharacterId: build.id,
        sourceCampaignId: null,
        sourceGmHeroId: null,
        sourceRevision: null,
        buildSnapshot: build,
      }));

  // Invariantes de criação fail-closed
  for (const participant of participants) {
    if (progressionPolicy === "sandbox") {
      if (
        !isSandboxInstanceId(participant.instanceId) ||
        participant.buildSnapshot.id !== participant.instanceId ||
        participant.characterId !== null
      ) {
        throw new Error(
          "Violação de isolamento sandbox ao criar participante de arena.",
        );
      }
    } else {
      if (
        participant.sourceKind !== "account-character" ||
        !participant.characterId ||
        isSandboxInstanceId(participant.instanceId)
      ) {
        throw new Error(
          "Participante incompatível com arena legacy-persistent.",
        );
      }
    }
  }

  const throwScope={id:input.id,stage:input.stage,mode:input.mode??"multiplayer",progressionPolicy};
  input.combat=startArenaThrowingScope(throwScope,input.combat);
  if(!validateArenaThrowingCustody(throwScope,input.combat,participants.map(p=>p.buildSnapshot)))throw Error("Custódia de arremesso inválida.");
  await tx.insert(arena).values({
    id: input.id,
    mode: input.mode ?? "multiplayer",
    progressionPolicy,
    lobbyId: input.lobbyId,
    stage: input.stage,
    seed: input.seed,
    title: input.title,
    combat: input.combat,
    actionLog: [],
    status: input.combat.status,
    version: 1,
    damageHistory: {},
    trades: [],
  });

  for (const participant of participants) {
    await tx.insert(arenaParticipant).values({
      arenaId: input.id,
      userId: participant.userId,
      characterId: participant.characterId,
      instanceId: participant.instanceId,
      sourceKind: participant.sourceKind,
      sourceCharacterId: participant.sourceCharacterId,
      sourceCampaignId: participant.sourceCampaignId,
      sourceGmHeroId: participant.sourceGmHeroId,
      sourceRevision: participant.sourceRevision,
      initialBuildSnapshot: participant.buildSnapshot,
      buildSnapshot: participant.buildSnapshot,
    });
  }

  const mappedParticipants: ArenaParticipantRecord[] = participants.map((p) => ({
    ...p,
    initialBuildSnapshot: p.buildSnapshot,
  }));

  return {
    id: input.id,
    mode: input.mode ?? "multiplayer",
    progressionPolicy,
    lobbyId: input.lobbyId,
    stage: input.stage,
    seed: input.seed,
    builds: mappedParticipants.map((p) => p.buildSnapshot),
    participants: mappedParticipants,
    combat: input.combat,
    title: input.title,
    log: [],
    version: 1,
    settledStage: null,
    reward: null,
    damageHistory: {},
    trades: [],
    updatedAt: new Date(),
  };
}

/**
 * Grava combate e build_snapshots atomicamente na mesma transação, com controle
 * otimista de versão. Nunca sobrescreve `progressionPolicy`, `mode`, `instanceId`,
 * `sourceKind`, `characterId` ou referências de origem.
 */
export async function saveArena(
  record: ArenaRecord,
): Promise<{ ok: true; arena: ArenaRecord } | { ok: false }> {
  // A persisted server fight may never trust an isolated-local marker or an
  // invalid stage/physical custody witness. Retain CAS and fail closed.
  if(!validateArenaThrowingCustody(record,record.combat,record.builds))return {ok:false};
  record={...record,combat:settleArenaThrowingVictory(record,record.combat,record.builds)};
  const nextVersion = record.version + 1;
  const updatedAt = new Date();

  return db.transaction(async (tx) => {
    const updated = await tx
      .update(arena)
      .set({
        stage: record.stage,
        seed: record.seed,
        title: record.title,
        combat: record.combat,
        actionLog: record.log,
        status: record.combat.status,
        version: nextVersion,
        damageHistory: record.damageHistory,
        trades: record.trades,
        updatedAt,
      })
      .where(and(eq(arena.id, record.id), eq(arena.version, record.version)))
      .returning({
        id: arena.id,
        progressionPolicy: arena.progressionPolicy,
      });

    if (updated.length === 0) return { ok: false as const };
    const persistedPolicy = updated[0]!.progressionPolicy;
    if (persistedPolicy !== record.progressionPolicy) {
      throw new Error("Política da arena é imutável.");
    }

    const existingParticipants = await tx
      .select()
      .from(arenaParticipant)
      .where(eq(arenaParticipant.arenaId, record.id));
    const byUser = new Map(existingParticipants.map((p) => [p.userId, p]));

    for (const build of record.builds) {
      if (!build.ownerId) continue;
      const participant = byUser.get(build.ownerId);
      if (!participant) {
        throw new Error("Participante inexistente ao salvar arena.");
      }
      if (build.id !== participant.instanceId) {
        throw new Error("Identidade da instância de combate é imutável.");
      }
      if (
        persistedPolicy === "sandbox" &&
        !isSandboxInstanceId(participant.instanceId)
      ) {
        throw new Error("Instância sandbox inválida ao salvar arena.");
      }
      const normalizedBuild: CharacterBuild = {
        ...build,
        id: participant.instanceId,
        ownerId: participant.userId,
      };
      await tx
        .update(arenaParticipant)
        .set({ buildSnapshot: normalizedBuild })
        .where(
          and(
            eq(arenaParticipant.arenaId, record.id),
            eq(arenaParticipant.userId, participant.userId),
            eq(arenaParticipant.instanceId, participant.instanceId),
          ),
        );
    }

    const refreshedParticipants = record.participants.map((p) => {
      const nextBuild = record.builds.find((b) => b.ownerId === p.userId);
      return nextBuild
        ? { ...p, buildSnapshot: { ...nextBuild, id: p.instanceId, ownerId: p.userId } }
        : p;
    });

    const diceStyles = await loadUserDiceStyles(
      refreshedParticipants.map((p) => p.userId),
      tx,
    );

    return {
      ok: true as const,
      arena: {
        ...record,
        participants: refreshedParticipants,
        builds: refreshedParticipants.map((p) => p.buildSnapshot),
        diceStyles,
        version: nextVersion,
        updatedAt,
      },
    };
  });
}

/**
 * Valida se o usuário pode acessar ou operar uma Arena, incluindo:
 * - pertencimento como participante;
 * - bloqueio fail-closed em rollback de flag para comandos mutáveis em arenas sandbox;
 * - revalidação de acesso à campanha se o participante usa `campaign-hero` (A18).
 */
export async function authorizeArenaParticipant(
  record: ArenaRecord | null,
  userId: string,
  options: { mutate: boolean; surface: string },
): Promise<
  | { ok: true; participant: ArenaParticipantRecord }
  | { ok: false; status: number; error: string }
> {
  if (!record) {
    return { ok: false, status: 404, error: "Arena não encontrada" };
  }
  const participant = record.participants.find((p) => p.userId === userId);
  if (!participant) {
    return { ok: false, status: 404, error: "Arena não encontrada" };
  }

  if (
    record.progressionPolicy === "sandbox" &&
    options.mutate &&
    !isArenaCampaignSandboxEnabled()
  ) {
    logArenaSandboxEvent({
      event: "flag_blocked",
      surface: options.surface,
      arenaId: record.id,
    });
    return {
      ok: false,
      status: 503,
      error:
        "Modo Arena Sandbox está temporariamente desativado. Nenhuma alteração foi salva na campanha.",
    };
  }

  if (
    participant.sourceKind === "campaign-hero" &&
    participant.sourceCampaignId &&
    participant.sourceGmHeroId
  ) {
    const stillAllowed = await assertCampaignParticipantStillAuthorized(db, {
      userId,
      campaignId: participant.sourceCampaignId,
      heroId: participant.sourceGmHeroId,
      surface: options.surface,
    });
    if (!stillAllowed.ok) {
      return stillAllowed;
    }
  }

  return { ok: true, participant };
}
