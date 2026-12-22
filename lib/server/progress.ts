import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { character, characterProgress } from "@/lib/db/schema";
import { mergeProgress } from "@/lib/game/progression";
import type { CharacterBuild } from "@/lib/rules/types";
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
  return db.transaction(async (tx) => {
    const saved: CharacterBuild[] = [];
    for (const award of input.awards) {
      const next = await writeAward(tx, { ...award, stage: input.stage, arenaId: input.arenaId, ownerId: input.ownerId });
      if (next) saved.push(next);
    }
    return saved;
  });
}
