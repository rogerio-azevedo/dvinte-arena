import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { character, characterProgress } from "@/lib/db/schema";
import type { CharacterBuild } from "@/lib/rules/types";
import { newId } from "./ids";

export async function persistProgress(input: {
  before: CharacterBuild[];
  after: CharacterBuild[];
  stage: number;
  arenaId?: string;
  ownerId?: string;
}): Promise<void> {
  await db.transaction(async (tx) => {
    for (const next of input.after) {
      const prev = input.before.find((item) => item.id === next.id);
      if (!prev) continue;
      if (input.ownerId && next.ownerId !== input.ownerId) continue;
      const updated = await tx
        .update(character)
        .set({
          name: next.name,
          raceId: next.raceId,
          classId: next.classId,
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
      if (updated.length === 0) continue;
      await tx.insert(characterProgress).values({
        id: newId("prog"),
        characterId: next.id,
        arenaId: input.arenaId,
        stage: input.stage,
        xpGained: next.xp - prev.xp,
        levelBefore: prev.level,
        levelAfter: next.level,
      });
    }
  });
}
