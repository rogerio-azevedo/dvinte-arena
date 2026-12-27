"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CombatAction } from "@/lib/rules/types";
import type {
  ControllableActorOption,
  OtherActorUrgencyNotice,
} from "@/lib/game/gm-campaign/peer-delegation-projection";

export type ActorSelectionResetReason = "actor_switch" | "delegation_ended";

export interface ConfirmedPeerActionSubmission {
  actingAsCombatantId: string;
  expectedRevision: number;
  action: CombatAction;
}

export interface UsePeerDelegationActorSelectionOptions {
  sessionId: string;
  viewerUserId: string;
  sessionRevision: number;
  ownHeroId: string | null;
  options: readonly ControllableActorOption[];
  otherActorUrgency: OtherActorUrgencyNotice | null;
  /**
   * Callback obrigatório invocado ao alternar de personagem ou ao encerrar uma delegação
   * selecionada: limpa ação em preparo, seleção de alvo, prévia de movimento e confirmações.
   */
  onClearTransientState?: (reason: ActorSelectionResetReason) => void;
  /**
   * Permite desabilitar persistência em sessionStorage (útil em previews/testes).
   * Padrão: true.
   */
  persistInSessionStorage?: boolean;
}

function storageKeyFor(sessionId: string, viewerUserId: string): string {
  return `dvinte:peer-actor:${sessionId}:${viewerUserId}`;
}

function readStoredActorId(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

function writeStoredActorId(key: string, actorId: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (actorId) {
      window.sessionStorage.setItem(key, actorId);
    } else {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Storage indisponível (modo privado/quota): segue em memória sem erro.
  }
}

/**
 * Gerencia a escolha manual do ator efetivo no seletor da Mesa:
 * - Mantém escolha manual (nunca força troca automática quando chega o turno do outro).
 * - Volta automaticamente ao personagem próprio se a delegação ativa terminar.
 * - Limpa seleções transitórias antigas (alvo, preparo, prévia de movimento, confirmação)
 *   sempre que o ator efetivo muda.
 * - Vincula cada envio confirmado ao ator exibido atual e à revisão da sessão,
 *   impedindo disparo cruzado em cliques rápidos logo após alternar.
 */
export function usePeerDelegationActorSelection({
  sessionId,
  viewerUserId,
  sessionRevision,
  ownHeroId,
  options,
  otherActorUrgency,
  onClearTransientState,
  persistInSessionStorage = true,
}: UsePeerDelegationActorSelectionOptions) {
  const storageKey = useMemo(
    () => storageKeyFor(sessionId, viewerUserId),
    [sessionId, viewerUserId],
  );

  const [preferredActorId, setPreferredActorId] = useState<string | null>(() =>
    persistInSessionStorage ? readStoredActorId(storageKey) : null,
  );

  const validOptionIds = useMemo(
    () => new Set(options.map((opt) => opt.actorId)),
    [options],
  );

  const hasValidDelegation = useMemo(
    () => options.some((opt) => opt.kind === "delegated"),
    [options],
  );

  // Resolve o ator efetivo de forma determinística (fallback para próprio herói se delegação acabou)
  const effectiveActorId = useMemo(() => {
    if (preferredActorId && validOptionIds.has(preferredActorId)) {
      return preferredActorId;
    }
    if (ownHeroId && validOptionIds.has(ownHeroId)) {
      return ownHeroId;
    }
    return options[0]?.actorId ?? ownHeroId ?? null;
  }, [preferredActorId, validOptionIds, ownHeroId, options]);

  const effectiveOption = useMemo(
    () => options.find((opt) => opt.actorId === effectiveActorId) ?? null,
    [options, effectiveActorId],
  );

  const fellBackToOwnHero = Boolean(
    preferredActorId &&
      effectiveActorId &&
      preferredActorId !== effectiveActorId &&
      effectiveActorId === ownHeroId,
  );

  // Ref síncrona para proteger contra envio rápido imediatamente após clicar na troca
  const confirmedActorIdRef = useRef<string | null>(effectiveActorId);
  const previousEffectiveActorRef = useRef<string | null>(effectiveActorId);
  const revisionRef = useRef<number>(sessionRevision);
  const onClearRef = useRef(onClearTransientState);

  useEffect(() => {
    onClearRef.current = onClearTransientState;
  }, [onClearTransientState]);

  useEffect(() => {
    revisionRef.current = sessionRevision;
  }, [sessionRevision]);

  // Detecta encerramento/fallback da delegação selecionada e limpa seleções antigas
  useEffect(() => {
    const prev = previousEffectiveActorRef.current;
    confirmedActorIdRef.current = effectiveActorId;
    if (prev !== null && prev !== effectiveActorId) {
      const reason: ActorSelectionResetReason =
        preferredActorId !== null && !validOptionIds.has(preferredActorId)
          ? "delegation_ended"
          : "actor_switch";
      onClearRef.current?.(reason);
    }
    previousEffectiveActorRef.current = effectiveActorId;

    if (persistInSessionStorage) {
      writeStoredActorId(storageKey, effectiveActorId);
    }
  }, [
    effectiveActorId,
    preferredActorId,
    validOptionIds,
    persistInSessionStorage,
    storageKey,
  ]);

  const selectActor = useCallback(
    (nextActorId: string) => {
      if (!validOptionIds.has(nextActorId)) return;
      const prev = confirmedActorIdRef.current;
      confirmedActorIdRef.current = nextActorId;
      previousEffectiveActorRef.current = nextActorId;
      setPreferredActorId(nextActorId);
      if (persistInSessionStorage) {
        writeStoredActorId(storageKey, nextActorId);
      }
      if (prev !== nextActorId) {
        onClearRef.current?.("actor_switch");
      }
    },
    [validOptionIds, persistInSessionStorage, storageKey],
  );

  const jumpToUrgentActor = useCallback(() => {
    if (!otherActorUrgency) return;
    selectActor(otherActorUrgency.actorId);
  }, [otherActorUrgency, selectActor]);

  /**
   * Valida e envelopa uma ação para envio ao servidor vinculada estritamente ao ator
   * efetivo confirmado no momento do clique + revisão atual da sessão.
   * Retorna `null` se a ação pertencer ao personagem anterior (ex.: clique rápido pós-troca).
   */
  const buildConfirmedActionSubmission = useCallback(
    (action: CombatAction): ConfirmedPeerActionSubmission | null => {
      const confirmedId = confirmedActorIdRef.current;
      if (!confirmedId || action.actorId !== confirmedId) {
        return null;
      }
      return {
        actingAsCombatantId: confirmedId,
        expectedRevision: revisionRef.current,
        action,
      };
    },
    [],
  );

  return {
    shouldShowSelector: hasValidDelegation,
    selectedActorId: effectiveActorId,
    selectedOption: effectiveOption,
    fellBackToOwnHero,
    otherActorUrgency,
    selectActor,
    jumpToUrgentActor,
    buildConfirmedActionSubmission,
  };
}
