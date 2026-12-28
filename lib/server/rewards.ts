import { isTemporarySummonIdentity, persistentRewardMonsters } from "@/lib/rules/spells/p3b-summoning/state-projection";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { arena, arenaParticipant, character } from "@/lib/db/schema";
import { isSandboxInstanceId } from "@/lib/game/arena-sandbox";
import { rollLoot } from "@/lib/game/loot";
import { sanitizeDragonshapeChargeLedger } from "@/lib/rules/armor-dragonshape";
import { mergeProgress, partyXpGain } from "@/lib/game/progression";
import type { CharacterBuild, StageReward } from "@/lib/rules/types";
import { isArenaCampaignSandboxEnabled } from "./arena-sandbox/flag";
import { assertCampaignParticipantStillAuthorized } from "./arena-sandbox/resolver";
import { logArenaSandboxEvent } from "./arena-sandbox/telemetry";
import { writeAward } from "./progress";

export async function grantArenaReward(
  arenaId: string,
  userId: string,
): Promise<
  | { ok: true; reward: StageReward; builds: CharacterBuild[]; version: number }
  | { ok: false; error: string; status: number }
> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select id from arena where id = ${arenaId} for update`);
    const [row] = await tx.select().from(arena).where(eq(arena.id, arenaId));
    if (!row) return { ok: false, error: "Arena não encontrada", status: 404 };
    const participants = await tx
      .select()
      .from(arenaParticipant)
      .where(eq(arenaParticipant.arenaId, arenaId));

    const requester = participants.find((item) => item.userId === userId);
    if (!requester) {
      return { ok: false, error: "Você não está nesta arena", status: 403 };
    }

    if (
      requester.sourceKind === "campaign-hero" &&
      requester.sourceCampaignId &&
      requester.sourceGmHeroId
    ) {
      const authCheck = await assertCampaignParticipantStillAuthorized(tx, {
        userId,
        campaignId: requester.sourceCampaignId,
        heroId: requester.sourceGmHeroId,
        surface: "arena_reward",
      });
      if (!authCheck.ok) return authCheck;
    }

    if (row.mode === "pvp") {
      return { ok: false, error: "PvP não concede recompensas.", status: 409 };
    }
    if (row.combat.status !== "party_won") {
      return { ok: false, error: "A etapa ainda não foi vencida", status: 400 };
    }

    if (participants.some(p => isTemporarySummonIdentity(row.combat, p.instanceId) || (p.characterId && isTemporarySummonIdentity(row.combat, p.characterId)))) {
      return { ok: false, error: "Composição incompatível com progressão.", status: 409 };
    }
    if (row.combat.temporarySummonsHost && persistentRewardMonsters(row.combat).length === 0) {
      return { ok: false, error: "Nenhum adversário elegível para recompensa.", status: 409 };
    }
    const snapshots: CharacterBuild[] = participants.map((item) => ({
      ...item.buildSnapshot,
      id: item.instanceId,
      ownerId: item.userId,
    }));

    // =========================================================================
    // BARREIRA SANDBOX (P0): ramifica ANTES de qualquer leitura/escrita em `character`
    // ou chamada a `writeAward`. Opera exclusivamente em snapshots e IDs de instância.
    // =========================================================================
    if (row.progressionPolicy === "sandbox") {
      if (!isArenaCampaignSandboxEnabled()) {
        logArenaSandboxEvent({
          event: "flag_blocked",
          surface: "arena_reward",
          arenaId,
        });
        return {
          ok: false,
          error:
            "Modo Arena Sandbox está temporariamente desativado. Nenhuma alteração foi salva na campanha.",
          status: 503,
        };
      }

      if (row.settledStage === row.stage && row.reward) {
        logArenaSandboxEvent({
          event: "settlement",
          arenaId,
          stage: row.stage,
          policy: "sandbox",
          idempotentReplay: true,
          participantCount: participants.length,
        });
        return {
          ok: true,
          reward: row.reward,
          builds: snapshots,
          version: row.version,
        };
      }

      const monsters = persistentRewardMonsters(row.combat);
      const xpEach = partyXpGain(
        snapshots.map((build) => build.level),
        monsters.map((monster) => monster.cr),
      );
      const items: Record<string, string[]> = {};
      const awarded: CharacterBuild[] = [];

      for (const [index, participant] of participants.entries()) {
        const snapshot: CharacterBuild = {
          ...participant.buildSnapshot,
          id: participant.instanceId,
          ownerId: participant.userId,
        };
        if (!isSandboxInstanceId(participant.instanceId)) {
          logArenaSandboxEvent({
            event: "cross_context_write_blocked",
            surface: "arena_reward_sandbox",
            reason: "non_sandbox_instance_id_in_sandbox_arena",
            policy: "sandbox",
          });
          return {
            ok: false,
            error: "Inconsistência de instância na Arena Sandbox.",
            status: 409,
          };
        }
        const loot = rollLoot({
          build: snapshot,
          stage: row.stage,
          seed: row.seed,
          index,
        });
        items[snapshot.id] = loot;
        const combatant = row.combat.combatants.find(
          (unit) => unit.id === snapshot.id,
        );
        const usedItems = combatant?.usedItems ?? [];
        const usedItemInstances = combatant?.usedItemInstances ?? [];
        const carriedDragonCharges = sanitizeDragonshapeChargeLedger({
          ...(snapshot.armorDragonshapeCharges ?? {}),
          ...(combatant?.armorDragonshapeCharges ?? {}),
        });
        const nextSnapshot: CharacterBuild = {
          ...mergeProgress(snapshot, xpEach, loot, usedItems, usedItemInstances),
          ...(Object.keys(carriedDragonCharges).length > 0
            ? { armorDragonshapeCharges: carriedDragonCharges }
            : {}),
          id: participant.instanceId,
          ownerId: participant.userId,
        };
        awarded.push(nextSnapshot);
        await tx
          .update(arenaParticipant)
          .set({ buildSnapshot: nextSnapshot })
          .where(
            and(
              eq(arenaParticipant.arenaId, arenaId),
              eq(arenaParticipant.userId, participant.userId),
              eq(arenaParticipant.instanceId, participant.instanceId),
            ),
          );
      }

      const reward: StageReward = { stage: row.stage, xpEach, items };
      const version = row.version + 1;
      await tx
        .update(arena)
        .set({ settledStage: row.stage, reward, version, updatedAt: new Date() })
        .where(eq(arena.id, arenaId));

      logArenaSandboxEvent({
        event: "settlement",
        arenaId,
        stage: row.stage,
        policy: "sandbox",
        idempotentReplay: false,
        participantCount: participants.length,
      });

      return { ok: true, reward, builds: awarded, version };
    }

    // =========================================================================
    // FLUXO LEGADO PERMANENTE (`legacy-persistent`) com guardas de origem
    // =========================================================================
    if (
      participants.some(
        (p) =>
          p.sourceKind !== "account-character" ||
          !p.characterId ||
          isSandboxInstanceId(p.instanceId),
      )
    ) {
      logArenaSandboxEvent({
        event: "cross_context_write_blocked",
        surface: "arena_reward_legacy",
        reason: "incompatible_participant_in_legacy_arena",
        policy: "legacy-persistent",
      });
      return {
        ok: false,
        error: "Composição incompatível com progressão permanente.",
        status: 409,
      };
    }

    if (row.settledStage === row.stage && row.reward) {
      const ids = snapshots.map((build) => build.id);
      const stored = ids.length
        ? await tx.select().from(character).where(inArray(character.id, ids))
        : [];
      logArenaSandboxEvent({
        event: "settlement",
        arenaId,
        stage: row.stage,
        policy: "legacy-persistent",
        idempotentReplay: true,
        participantCount: participants.length,
      });
      return {
        ok: true,
        reward: row.reward,
        builds: snapshots.map((snapshot) => {
          const current = stored.find((item) => item.id === snapshot.id);
          return current
            ? { ...current.build, id: current.id, ownerId: snapshot.ownerId }
            : snapshot;
        }),
        version: row.version,
      };
    }

    const ids = snapshots.map((build) => build.id);
    const stored = ids.length
      ? await tx.select().from(character).where(inArray(character.id, ids))
      : [];
    const fresh = snapshots.map((snapshot) => {
      const current = stored.find((item) => item.id === snapshot.id);
      return current
        ? { ...current.build, id: current.id, ownerId: snapshot.ownerId }
        : snapshot;
    });
    const monsters = persistentRewardMonsters(row.combat);
    const xpEach = partyXpGain(
      fresh.map((build) => build.level),
      monsters.map((monster) => monster.cr),
    );
    const items: Record<string, string[]> = {};
    const awarded: CharacterBuild[] = [];
    for (const [index, build] of fresh.entries()) {
      const loot = rollLoot({ build, stage: row.stage, seed: row.seed, index });
      items[build.id] = loot;
      const combatant = row.combat.combatants.find(
        (unit) => unit.id === build.id,
      );
      const usedItems = combatant?.usedItems ?? [];
      const next = await writeAward(tx, {
        characterId: build.id,
        xpGain: xpEach,
        loot,
        usedItems,
        stage: row.stage,
        arenaId,
        ownerId: build.ownerId,
      });
      const saved = next ?? mergeProgress(build, xpEach, loot, usedItems);
      const carriedDragonCharges = sanitizeDragonshapeChargeLedger({
        ...(build.armorDragonshapeCharges ?? {}),
        ...(combatant?.armorDragonshapeCharges ?? {}),
      });
      const savedWithCharges: CharacterBuild = {
        ...saved,
        ...(Object.keys(carriedDragonCharges).length > 0
          ? { armorDragonshapeCharges: carriedDragonCharges }
          : {}),
        ownerId: build.ownerId,
      };
      awarded.push(savedWithCharges);
      if (build.ownerId) {
        await tx
          .update(arenaParticipant)
          .set({ buildSnapshot: savedWithCharges })
          .where(
            and(
              eq(arenaParticipant.arenaId, arenaId),
              eq(arenaParticipant.userId, build.ownerId),
            ),
          );
      }
    }
    const reward: StageReward = { stage: row.stage, xpEach, items };
    const version = row.version + 1;
    await tx
      .update(arena)
      .set({ settledStage: row.stage, reward, version, updatedAt: new Date() })
      .where(eq(arena.id, arenaId));

    logArenaSandboxEvent({
      event: "settlement",
      arenaId,
      stage: row.stage,
      policy: "legacy-persistent",
      idempotentReplay: false,
      participantCount: participants.length,
    });
    return { ok: true, reward, builds: awarded, version };
  });
}
