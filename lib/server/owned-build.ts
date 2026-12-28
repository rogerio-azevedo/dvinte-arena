import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { arena, arenaParticipant, character, gmHero } from "@/lib/db/schema";
import { isSandboxInstanceId } from "@/lib/game/arena-sandbox";
import type { CharacterBuild } from "@/lib/rules/types";
import { buildContainsSandboxArtifacts } from "./arena-sandbox/snapshot";
import { logArenaSandboxEvent } from "./arena-sandbox/telemetry";
import { ownsCharacter } from "./character-owner";
import { reconcileActiveCompanionsVitalsInTx } from "./companions/store";
import { lockGlobalCharacterTx } from "./economy-locks";
import { checkMcpCharacterActiveStateTx } from "./mcp-character-active-state";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type OwnedBuildResult =
  | { ok: true; character: CharacterBuild }
  | { ok: false; error: string; status: number };

/**
 * Grava a ficha permanente e atualiza apenas snapshots de arenas cooperativas/hotseat
 * ainda ativas em política `legacy-persistent`.
 * Nunca sobrescreve snapshots de partidas PvP, arenas `sandbox` (que permanecem congeladas)
 * ou encontros já encerrados.
 */
export async function writeBuildAndSnapshot(tx: Tx, next: CharacterBuild): Promise<void> {
  if (isSandboxInstanceId(next.id) || buildContainsSandboxArtifacts(next)) {
    logArenaSandboxEvent({
      event: "cross_context_write_blocked",
      surface: "write_build_and_snapshot",
      reason: "sandbox_build_rejected",
    });
    throw new Error("Instâncias de Arena Sandbox não podem ser gravadas como ficha permanente.");
  }

  await tx
    .update(character)
    .set({ build: next, updatedAt: new Date() })
    .where(eq(character.id, next.id));

  const activeLegacyNonPvpArenas = await tx
    .select({ arenaId: arenaParticipant.arenaId })
    .from(arenaParticipant)
    .innerJoin(arena, eq(arena.id, arenaParticipant.arenaId))
    .where(
      and(
        eq(arenaParticipant.characterId, next.id),
        eq(arenaParticipant.sourceKind, "account-character"),
        eq(arena.progressionPolicy, "legacy-persistent"),
        eq(arena.status, "active"),
        ne(arena.mode, "pvp"),
      ),
    );

  if (activeLegacyNonPvpArenas.length > 0) {
    await tx
      .update(arenaParticipant)
      .set({ buildSnapshot: next })
      .where(
        and(
          eq(arenaParticipant.characterId, next.id),
          eq(arenaParticipant.sourceKind, "account-character"),
          inArray(
            arenaParticipant.arenaId,
            activeLegacyNonPvpArenas.map((row) => row.arenaId),
          ),
        ),
      );
  }
}

/** Altera a ficha do dono e as cópias elegíveis nas arenas ativas legadas não-PvP na mesma transação. */
export async function updateOwnedBuild(
  userId: string,
  id: string,
  change: (
    current: CharacterBuild,
  ) => { ok: true; build: CharacterBuild } | { ok: false; error: string; status?: number },
  options?: { globalCheckpointOnly?: boolean },
): Promise<OwnedBuildResult> {
  if (isSandboxInstanceId(id)) {
    logArenaSandboxEvent({
      event: "cross_context_write_blocked",
      surface: "update_owned_build",
      reason: "sandbox_instance_id_rejected",
    });
    return {
      ok: false,
      error: "Instâncias temporárias da Arena Sandbox não podem alterar fichas permanentes.",
      status: 403,
    };
  }

  return db.transaction(async (tx) => {
    await lockGlobalCharacterTx(tx, id);
    const [row] = await tx
      .select()
      .from(character)
      .where(and(eq(character.id, id), isNull(character.deletedAt)))
      .for("update");
    if (!row) {
      const [campaignHeroRow] = await tx
        .select({ id: gmHero.id })
        .from(gmHero)
        .where(eq(gmHero.id, id));
      if (campaignHeroRow) {
        logArenaSandboxEvent({
          event: "cross_context_write_blocked",
          surface: "update_owned_build",
          reason: "gm_hero_id_rejected_on_account_endpoint",
        });
        return {
          ok: false,
          error: "Personagens oficiais de campanha não podem ser editados por esta rota.",
          status: 403,
        };
      }
      return { ok: false, error: "Personagem não encontrado", status: 404 };
    }
    if (!ownsCharacter(row.ownerId, userId)) {
      return { ok: false, error: "Este personagem pertence a outra conta", status: 403 };
    }
    if (options?.globalCheckpointOnly) {
      const activeState = await checkMcpCharacterActiveStateTx(tx, { contextType: "global", characterId: id });
      if (!activeState.canModifyNow) {
        return { ok: false, error: activeState.blockedReason ?? "Aguarde checkpoint seguro.", status: 409 };
      }
    }
    const result = change({ ...row.build, id: row.id, ownerId: row.ownerId });
    if (!result.ok) return { ok: false, error: result.error, status: result.status ?? 400 };
    const next: CharacterBuild = { ...result.build, id: row.id, ownerId: userId };
    if (buildContainsSandboxArtifacts(next)) {
      logArenaSandboxEvent({
        event: "cross_context_write_blocked",
        surface: "update_owned_build",
        reason: "sandbox_items_rejected",
      });
      return {
        ok: false,
        error: "Itens temporários da Arena Sandbox não podem ser salvos em fichas permanentes.",
        status: 403,
      };
    }
    if (options?.globalCheckpointOnly) {
      await tx.update(character).set({ build: next, updatedAt: new Date() }).where(eq(character.id, id));
    } else {
      await writeBuildAndSnapshot(tx, next);
    }
    await reconcileActiveCompanionsVitalsInTx(tx, {
      ownerContext: "character",
      ownerEntityId: next.id,
      ownerBuild: next,
    });
    return { ok: true, character: next };
  });
}
