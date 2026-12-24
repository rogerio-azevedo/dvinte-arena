import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { arena, arenaParticipant, character, characterProgress } from "@/lib/db/schema";
import { isSandboxInstanceId } from "@/lib/game/arena-sandbox";
import { mergeProgress } from "@/lib/game/progression";
import type { CharacterBuild } from "@/lib/rules/types";
import { logArenaSandboxEvent } from "./arena-sandbox/telemetry";
import { newId } from "./ids";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function writeAward(
  tx: Tx,
  input: {
    characterId: string;
    xpGain: number;
    loot: string[];
    usedItems?: string[];
    stage: number;
    arenaId?: string;
    ownerId?: string;
    expectedXp?: number;
    expectedLevel?: number;
  },
): Promise<CharacterBuild | null> {
  if (isSandboxInstanceId(input.characterId)) {
    logArenaSandboxEvent({
      event: "cross_context_write_blocked",
      surface: "write_award",
      reason: "sandbox_instance_id_rejected",
    });
    return null;
  }

  // Guarda de contexto permanente: quando ligado a uma arena, exigir policy legacy-persistent,
  // modo não-PvP e participante compatível account-character.
  if (input.arenaId) {
    const [arenaRow] = await tx
      .select({
        mode: arena.mode,
        progressionPolicy: arena.progressionPolicy,
      })
      .from(arena)
      .where(eq(arena.id, input.arenaId));
    if (
      !arenaRow ||
      arenaRow.progressionPolicy !== "legacy-persistent" ||
      arenaRow.mode === "pvp"
    ) {
      logArenaSandboxEvent({
        event: "cross_context_write_blocked",
        surface: "write_award",
        reason: "arena_policy_or_mode_forbids_permanent_award",
        policy: arenaRow?.progressionPolicy,
      });
      return null;
    }
    const [participantRow] = await tx
      .select({
        sourceKind: arenaParticipant.sourceKind,
        characterId: arenaParticipant.characterId,
        userId: arenaParticipant.userId,
      })
      .from(arenaParticipant)
      .where(
        and(
          eq(arenaParticipant.arenaId, input.arenaId),
          eq(arenaParticipant.characterId, input.characterId),
        ),
      );
    if (
      !participantRow ||
      participantRow.sourceKind !== "account-character" ||
      (input.ownerId && participantRow.userId !== input.ownerId)
    ) {
      logArenaSandboxEvent({
        event: "cross_context_write_blocked",
        surface: "write_award",
        reason: "participant_source_mismatch",
        policy: arenaRow.progressionPolicy,
      });
      return null;
    }
  }

  const [row] = await tx
    .select()
    .from(character)
    .where(eq(character.id, input.characterId))
    .for("update");
  if (!row || row.deletedAt) return null;
  if (input.ownerId && row.ownerId !== input.ownerId) return null;
  const current: CharacterBuild = { ...row.build, id: row.id, ownerId: row.ownerId };
  if (
    input.expectedXp !== undefined &&
    (current.xp !== input.expectedXp || current.level !== input.expectedLevel)
  ) {
    return current;
  }
  const next = mergeProgress(current, input.xpGain, input.loot, input.usedItems ?? []);
  const updated = await tx
    .update(character)
    .set({
      level: next.level,
      xp: next.xp,
      build: next,
      updatedAt: new Date(),
    })
    .where(
      input.ownerId
        ? and(eq(character.id, next.id), eq(character.ownerId, input.ownerId))
        : eq(character.id, next.id),
    )
    .returning({ id: character.id });
  if (updated.length === 0) return null;
  await tx.insert(characterProgress).values({
    id: newId("prog"),
    characterId: next.id,
    arenaId: input.arenaId,
    stage: input.stage,
    xpGained: input.xpGain,
    levelBefore: current.level,
    levelAfter: next.level,
  });
  return next;
}

export async function persistProgress(input: {
  awards: {
    characterId: string;
    xpGain: number;
    loot: string[];
    usedItems?: string[];
    expectedXp?: number;
    expectedLevel?: number;
  }[];
  stage: number;
  arenaId?: string;
  ownerId?: string;
}): Promise<CharacterBuild[]> {
  if (input.awards.some((award) => isSandboxInstanceId(award.characterId))) {
    logArenaSandboxEvent({
      event: "cross_context_write_blocked",
      surface: "persist_progress",
      reason: "sandbox_instance_id_in_batch",
    });
    return [];
  }
  return db.transaction(async (tx) => {
    const saved: CharacterBuild[] = [];
    for (const award of input.awards) {
      const next = await writeAward(tx, {
        ...award,
        stage: input.stage,
        arenaId: input.arenaId,
        ownerId: input.ownerId,
      });
      if (next) saved.push(next);
    }
    return saved;
  });
}
