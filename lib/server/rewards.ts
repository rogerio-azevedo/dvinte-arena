import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { arena, arenaParticipant, character } from "@/lib/db/schema";
import { rollLoot } from "@/lib/game/loot";
import { mergeProgress, partyXpGain } from "@/lib/game/progression";
import type { CharacterBuild, StageReward } from "@/lib/rules/types";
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
    const snapshots = participants.map((item) => ({ ...item.buildSnapshot, ownerId: item.userId }));
    if (!snapshots.some((build) => build.ownerId === userId)) {
      return { ok: false, error: "Você não está nesta arena", status: 403 };
    }
    if (row.mode === "pvp") return { ok: false, error: "PvP não concede recompensas.", status: 409 };
    if (row.combat.status !== "party_won") {
      return { ok: false, error: "A etapa ainda não foi vencida", status: 400 };
    }
    if (row.settledStage === row.stage && row.reward) {
      const ids = snapshots.map((build) => build.id);
      const stored = ids.length
        ? await tx.select().from(character).where(inArray(character.id, ids))
        : [];
      return {
        ok: true,
        reward: row.reward,
        builds: snapshots.map((snapshot) => {
          const current = stored.find((item) => item.id === snapshot.id);
          return current ? { ...current.build, id: current.id, ownerId: snapshot.ownerId } : snapshot;
        }),
        version: row.version,
      };
    }
    const ids = snapshots.map((build) => build.id);
    const stored = ids.length ? await tx.select().from(character).where(inArray(character.id, ids)) : [];
    const fresh = snapshots.map((snapshot) => {
      const current = stored.find((item) => item.id === snapshot.id);
      return current ? { ...current.build, id: current.id, ownerId: snapshot.ownerId } : snapshot;
    });
    const monsters = row.combat.combatants.filter((combatant) => combatant.team === "monsters");
    const xpEach = partyXpGain(
      fresh.map((build) => build.level),
      monsters.map((monster) => monster.cr),
    );
    const items: Record<string, string[]> = {};
    const awarded: CharacterBuild[] = [];
    for (const [index, build] of fresh.entries()) {
      const loot = rollLoot({ build, stage: row.stage, seed: row.seed, index });
      items[build.id] = loot;
      const usedItems = row.combat.combatants.find((combatant) => combatant.id === build.id)?.usedItems ?? [];
      const next = await writeAward(tx, {
        characterId: build.id,
        xpGain: xpEach,
        loot,
        usedItems,
        stage: row.stage,
        arenaId,
      });
      const saved =
        next ??
        mergeProgress(build, xpEach, loot, usedItems);
      awarded.push({ ...saved, ownerId: build.ownerId });
      if (build.ownerId) {
        await tx
          .update(arenaParticipant)
          .set({ buildSnapshot: { ...saved, ownerId: build.ownerId } })
          .where(and(eq(arenaParticipant.arenaId, arenaId), eq(arenaParticipant.userId, build.ownerId)));
      }
    }
    const reward: StageReward = { stage: row.stage, xpEach, items };
    const version = row.version + 1;
    await tx
      .update(arena)
      .set({ settledStage: row.stage, reward, version, updatedAt: new Date() })
      .where(eq(arena.id, arenaId));
    return { ok: true, reward, builds: awarded, version };
  });
}
