import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { arena, arenaParticipant, character } from "@/lib/db/schema";
import type { CharacterBuild } from "@/lib/rules/types";
import { ownsCharacter } from "./character-owner";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type OwnedBuildResult =
  | { ok: true; character: CharacterBuild }
  | { ok: false; error: string; status: number };

/**
 * Grava a ficha e atualiza apenas snapshots de arenas cooperativas/hotseat ainda ativas.
 * Nunca sobrescreve snapshots de partidas PvP ou de encontros já encerrados (histórico preservado).
 */
export async function writeBuildAndSnapshot(tx: Tx, next: CharacterBuild): Promise<void> {
  await tx
    .update(character)
    .set({ build: next, updatedAt: new Date() })
    .where(eq(character.id, next.id));

  const activeNonPvpArenas = await tx
    .select({ arenaId: arenaParticipant.arenaId })
    .from(arenaParticipant)
    .innerJoin(arena, eq(arena.id, arenaParticipant.arenaId))
    .where(
      and(
        eq(arenaParticipant.characterId, next.id),
        eq(arena.status, "active"),
        ne(arena.mode, "pvp"),
      ),
    );

  if (activeNonPvpArenas.length > 0) {
    await tx
      .update(arenaParticipant)
      .set({ buildSnapshot: next })
      .where(
        and(
          eq(arenaParticipant.characterId, next.id),
          inArray(
            arenaParticipant.arenaId,
            activeNonPvpArenas.map((row) => row.arenaId),
          ),
        ),
      );
  }
}

/** Altera a ficha do dono e as cópias elegíveis nas arenas ativas não-PvP na mesma transação. */
export async function updateOwnedBuild(
  userId: string,
  id: string,
  change: (
    current: CharacterBuild,
  ) => { ok: true; build: CharacterBuild } | { ok: false; error: string; status?: number },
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
    if (!result.ok) return { ok: false, error: result.error, status: result.status ?? 400 };
    const next: CharacterBuild = { ...result.build, ownerId: userId };
    await writeBuildAndSnapshot(tx, next);
    return { ok: true, character: next };
  });
}
