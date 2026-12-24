import type { CombatEvent, CombatState } from "@/lib/rules/types";
import { playbackSteps } from "./dice-feed";

export const MAX_LIVE_PLAYBACK_STEPS = 12;

export interface CampaignPresentationInput {
  sessionId: string;
  runId: string | null;
  viewerScope: string;
  revision: number;
  combat: CombatState | null;
  hidden?: boolean;
}

export interface CampaignPresentationDecision {
  apply: boolean;
  epoch: number;
  reset: boolean;
}

export function eventCombatSeq(event: CombatEvent, index: number): number {
  return event.seq ?? index;
}

export function maxCombatLogSeq(log: readonly CombatEvent[]): number {
  let max = -1;
  for (let i = 0; i < log.length; i += 1) {
    const seq = eventCombatSeq(log[i]!, i);
    if (seq > max) max = seq;
  }
  return max;
}

export function collectNewCombatLogEvents(
  log: readonly CombatEvent[],
  lastSeenSeq: number,
): CombatEvent[] {
  const fresh: CombatEvent[] = [];
  for (let i = 0; i < log.length; i += 1) {
    const event = log[i]!;
    if (eventCombatSeq(event, i) > lastSeenSeq) {
      fresh.push(event);
    }
  }
  return fresh;
}

/**
 * Cursor de apresentação visual dedicado à Mesa da Campanha Narrada.
 *
 * Diferenças essenciais em relação ao cursor simples da Arena:
 * - Indexa por `(sessionId, runId, viewerScope)` para detectar troca/início/fim de encontro
 *   ou alternância "Ver como jogador" / "Olhos de" e limpar a fila sem replay.
 * - Desacopla `session.revision` do `combat.log` (`seq`): eventos narrativos, áudio, pausa ou
 *   propostas avançam `revision` sem gerar novas rolagens; múltiplos comandos rápidos (ex.: turno
 *   delegado MCP com movimento + ataque + fim de turno) podem avançar várias revisões entre ticks
 *   de SSE e continuam animando em ordem sem reset espúrio.
 * - Se houver aba oculta, desconexão/reconexão, recarga, queda do log ou salto grande demais
 *   (> 1 rodada ou > `maxLiveSteps` passos de reprodução), incrementa `epoch` e consolida o estado
 *   autoritativo sem re-animar rodadas antigas.
 */
export class CampaignPresentationCursor {
  private scopeKey: string | null = null;
  private revision: number | null = null;
  private lastLogSeq = -1;
  private lastRound: number | null = null;
  private needsSync = false;
  private epoch = 0;
  private readonly maxLiveSteps: number;

  constructor(options?: { maxLiveSteps?: number }) {
    this.maxLiveSteps = options?.maxLiveSteps ?? MAX_LIVE_PLAYBACK_STEPS;
  }

  suspend(): void {
    this.needsSync = true;
  }

  forceReset(): number {
    this.epoch += 1;
    this.scopeKey = null;
    this.revision = null;
    this.lastLogSeq = -1;
    this.lastRound = null;
    this.needsSync = false;
    return this.epoch;
  }

  accept(input: CampaignPresentationInput): CampaignPresentationDecision {
    const hidden = Boolean(input.hidden);
    const nextScope = `${input.sessionId}|${input.runId ?? "none"}|${input.viewerScope}`;
    const sameScope = this.scopeKey === nextScope;

    // Descarta respostas HTTP fora de ordem (revisão mais antiga no mesmo escopo)
    if (sameScope && this.revision !== null && input.revision < this.revision) {
      return { apply: false, epoch: this.epoch, reset: false };
    }

    // Mesma revisão em aba oculta: apenas marca ressincronização para quando voltar visível
    if (hidden && sameScope && this.revision === input.revision) {
      this.needsSync = true;
      return { apply: false, epoch: this.epoch, reset: false };
    }

    const hasCombat = Boolean(input.runId && input.combat);
    const nextLogSeq = hasCombat && input.combat ? maxCombatLogSeq(input.combat.log) : -1;
    const nextRound = hasCombat && input.combat ? input.combat.round : null;

    // Primeira hidratação: define linha de base (useDiceFeed com skipInitialPlayback não faz replay)
    if (this.scopeKey === null) {
      this.scopeKey = nextScope;
      this.revision = input.revision;
      this.lastLogSeq = nextLogSeq;
      this.lastRound = nextRound;
      this.needsSync = hidden;
      return { apply: true, epoch: this.epoch, reset: false };
    }

    let reset = false;
    if (!sameScope) {
      // Início/término de encontro, troca de run, rematch ou troca de visão (GM <-> Jogador/Herói)
      reset = true;
    } else if (this.needsSync || hidden) {
      // Retorno de aba oculta, queda/reconexão de rede ou SSE
      reset = true;
    } else if (hasCombat && input.combat) {
      if (nextLogSeq < this.lastLogSeq) {
        reset = true;
      } else if (this.lastRound !== null && nextRound !== null && nextRound > this.lastRound + 1) {
        reset = true;
      } else if (nextLogSeq > this.lastLogSeq) {
        const fresh = collectNewCombatLogEvents(input.combat.log, this.lastLogSeq);
        const steps = playbackSteps(fresh, input.combat.combatants);
        if (steps.length > this.maxLiveSteps) {
          reset = true;
        }
      }
    }

    const duplicate = sameScope && this.revision === input.revision && !reset;
    if (duplicate) {
      return { apply: false, epoch: this.epoch, reset: false };
    }

    if (reset) {
      this.epoch += 1;
    }

    this.scopeKey = nextScope;
    this.revision = input.revision;
    this.lastLogSeq = nextLogSeq;
    this.lastRound = nextRound;
    this.needsSync = hidden;

    return { apply: true, epoch: this.epoch, reset };
  }
}
