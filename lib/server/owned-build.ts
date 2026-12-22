import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { arenaParticipant, character } from "@/lib/db/schema";
import type { CharacterBuild } from "@/lib/rules/types";
import { ownsCharacter } from "./character-owner";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type OwnedBuildResult =
  | { ok: true; character: CharacterBuild }
  | { ok: false; error: string; status: number };

/** Grava a ficha e a cópia dela nas arenas. */
export async function writeBuildAndSnapshot(tx: Tx, next: CharacterBuild): Promise<void> {
  await tx
    .update(character)
    .set({ build: next, updatedAt: new Date() })
    .where(eq(character.id, next.id));
  await tx
    .update(arenaParticipant)
    .set({ buildSnapshot: next })
    .where(eq(arenaParticipant.characterId, next.id));
}

/** Altera a ficha do dono e a cópia dela nas arenas na mesma transação. */
export async function updateOwnedBuild(
  userId: string,
  id: string,
  change: (current: CharacterBuild) => { ok: true; build: CharacterBuild } | { ok: false; error: string },
): Promise<OwnedBuildResult> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(character)
      .where(and(eq(character.id, id), isNull(character.deletedAt)))
      .for("update");
    if (!row) return { ok: false, error: "Personagem não encontrado", status: 404 };
    if (!ownsCharacter(row.ownerId, userId)) {
      return { ok: false, error: "Este personagem pertence a outra conta", status: 403 };
    }
    const result = change({ ...row.build, id: row.id, ownerId: row.ownerId });
    if (!result.ok) return { ok: false, error: result.error, status: 400 };
    const next: CharacterBuild = { ...result.build, ownerId: userId };
    await writeBuildAndSnapshot(tx, next);
    return { ok: true, character: next };
  });
}
