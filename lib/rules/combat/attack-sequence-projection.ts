import type { CombatAttackSequence } from "@/lib/rules/types";

/**
 * Remapeia `attackSequence.turnIndex` quando a lista de iniciativa é filtrada (Fog of War,
 * invisibilidade, projeção PvP/PvE/História/Mesa) ou reordenada, preservando a detecção de
 * sequência obsoleta sem invalidar o turno ativo do ator visível.
 */
export function remapProjectedAttackSequence(
  seq: CombatAttackSequence | undefined,
  originalInitiative: ReadonlyArray<{ id: string }> | undefined,
  originalTurnIndex: number,
  projectedInitiative: ReadonlyArray<{ id: string }>,
  projectedTurnIndex: number,
  currentActorHidden: boolean,
): CombatAttackSequence | undefined {
  if (!seq) return undefined;
  if (currentActorHidden || projectedTurnIndex < 0) return undefined;
  const nextTurnIndex =
    seq.turnIndex === originalTurnIndex
      ? projectedTurnIndex
      : (() => {
          const seqTurnActorId = originalInitiative?.[seq.turnIndex]?.id;
          return seqTurnActorId !== undefined
            ? projectedInitiative.findIndex((entry) => entry.id === seqTurnActorId)
            : -1;
        })();
  return nextTurnIndex === seq.turnIndex ? seq : { ...seq, turnIndex: nextTurnIndex };
}
