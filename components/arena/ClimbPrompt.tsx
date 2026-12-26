"use client";

import { useEffect } from "react";
import { isOutOfFight } from "@/lib/rules/conditions";
import { formatMeters } from "@/lib/rules/combat/log-text";
import {
  climbFallDamageDice,
  climbModifier,
  climbMovementCostFeet,
  HOP_UP_COST_FEET,
  HOP_UP_DC,
  jumpModifier,
  elevationAt,
  findEdge,
  isCombatThreatenedBy,
  parseCellKey,
} from "@/lib/rules/terrain";
import type { CombatAction, CombatState, Combatant } from "@/lib/rules/types";

export interface ClimbEdgeGroup {
  edgeId: string;
  label: string;
  fromElev: number;
  toElev: number;
  actions: CombatAction[];
}

export function groupClimbActions(combat: CombatState, legal: CombatAction[]): ClimbEdgeGroup[] {
  const byEdge = new Map<string, CombatAction[]>();
  for (const action of legal) {
    if ((action.type !== "climb" && action.type !== "hop-up") || !action.edgeId) continue;
    const list = byEdge.get(action.edgeId);
    if (list) list.push(action);
    else byEdge.set(action.edgeId, [action]);
  }
  const groups: ClimbEdgeGroup[] = [];
  for (const [edgeId, actions] of byEdge) {
    const edge = findEdge(combat.map, edgeId);
    if (!edge) continue;
    const from = parseCellKey(edge.from, combat.map);
    const to = parseCellKey(edge.to, combat.map);
    if (!from || !to) continue;
    const fromElev = elevationAt(combat.map, from);
    const toElev = elevationAt(combat.map, to);
    const verb = edge.mode === "hop" ? "Saltar" : toElev > fromElev ? "Subir" : toElev < fromElev ? "Descer" : "Escalar";
    groups.push({
      edgeId,
      label: `${verb} (${formatMeters(fromElev)} → ${formatMeters(toElev)})`,
      fromElev,
      toElev,
      actions: [...actions].sort((a, b) => Number(Boolean(a.accelerated)) - Number(Boolean(b.accelerated))),
    });
  }
  return groups;
}

function signed(value: number): string {
  return value >= 0 ? `+${value}` : `−${Math.abs(value)}`;
}

export function ClimbPrompt({
  actor,
  combat,
  groups,
  selectedEdgeId,
  phone,
  onSelectEdge,
  onConfirm,
  onCancel,
}: {
  actor: Combatant;
  combat: CombatState;
  groups: ClimbEdgeGroup[];
  selectedEdgeId: string;
  phone: boolean;
  onSelectEdge: (edgeId: string) => void;
  onConfirm: (action: CombatAction) => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const active = groups.find((g) => g.edgeId === selectedEdgeId) ?? groups[0];
  if (!active) return null;

  const edge = findEdge(combat.map, active.edgeId);
  if (!edge) return null;

  const hop = edge.mode === "hop";
  const skillName = hop ? "Saltar" : "Escalar";
  const baseMod = hop ? jumpModifier(actor) : climbModifier(actor);
  const dc = hop ? HOP_UP_DC : edge.dc ?? 5;
  const acp = actor.armorCheckPenalty ?? 0;
  const threatened = combat.combatants.some(
    (enemy) =>
      enemy.team !== actor.team &&
      !isOutOfFight(enemy) &&
      enemy.attacks.some((a) => a.kind !== "ranged" && a.kind !== "ranged-touch") &&
      isCombatThreatenedBy(combat, actor.position, actor.size, enemy.position, enemy.size, enemy.reachFeet),
  );
  const fallDice =
    active.fromElev > active.toElev ? climbFallDamageDice(active.fromElev - active.toElev) : 0;
  const verb = hop ? "Saltar" : active.toElev > active.fromElev ? "Subir" : active.toElev < active.fromElev ? "Descer" : "Escalar";

  return (
    <div
      role="dialog"
      aria-label={`Confirmar ${verb}`}
      data-testid="climb-prompt"
      className={`pointer-events-auto absolute z-40 rounded-2xl border border-[#d4a054]/55 bg-[#1a120e]/95 p-4 text-[#f3e6d0] shadow-2xl backdrop-blur-md ${
        phone
          ? "inset-x-3 bottom-3"
          : "bottom-24 left-1/2 w-[min(360px,calc(100%-24px))] -translate-x-1/2"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#f0c36a]">
            ▲ {skillName} · {verb}
          </p>
          <p className="mt-0.5 text-sm font-semibold text-[#f3e6d0]">
            {formatMeters(active.fromElev)} → {formatMeters(active.toElev)} · CD {dc}
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label={hop ? "Fechar janela de salto" : "Fechar janela de escalada"}
          className="rounded-lg bg-[#2a1f16] px-2.5 py-1 text-xs text-[#b9a48a] hover:bg-[#3a2a1c] hover:text-[#f3e6d0]"
        >
          Cancelar
        </button>
      </div>

      {groups.length > 1 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label={hop ? "Escolher destino de salto" : "Escolher face de escalada"}>
          {groups.map((group) => (
            <button
              key={group.edgeId}
              type="button"
              onClick={() => onSelectEdge(group.edgeId)}
              className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                group.edgeId === active.edgeId
                  ? "border-[#f0c36a] bg-[#4a3218] text-[#fff3c4]"
                  : "border-[#d4a054]/20 bg-[#261b13] text-[#b9a48a] hover:text-[#f3e6d0]"
              }`}
            >
              {group.label}
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 rounded-xl border border-[#d4a054]/15 bg-[#231912] px-3 py-2 text-xs text-[#d6c7b2]">
        <p>
          Perícia <span className="font-semibold text-[#f3e6d0]">{skillName} {signed(baseMod)}</span>
          {acp < 0 ? ` (inclui penalidade de armadura/escudo ${signed(acp)})` : " (sem penalidade de armadura)"}
        </p>
        {active.toElev > active.fromElev && (
          <p className="mt-1 text-[#86efac]">
            Terreno elevado no topo: +1 no ataque corpo a corpo contra inimigos abaixo.
          </p>
        )}
        {threatened && (
          <p className="mt-1 font-medium text-[#fca5a5]" role="alert">
            ⚠ Área ameaçada: {verb.toLowerCase()} provoca Ataque de Oportunidade antes da rolagem.
          </p>
        )}
        {hop ? (
          <p className="mt-1 text-[#b9a48a]">
            Salto curto sem corrida. Falha: permanece na origem.
            {(actor.jumpRanks ?? 0) <= 0 && " Sem graduação: aterrissa Caído se não atingir 15 no teste."}
          </p>
        ) : fallDice > 0 ? (
          <p className="mt-1 text-[#fcd34d]">
            ⚠ Falha por 5 ou mais na descida: queda de {formatMeters(active.fromElev - active.toElev)} ({fallDice}d6 de dano e Caído).
          </p>
        ) : (
          <p className="mt-1 text-[#b9a48a]">
            Falha por 4 ou menos não desloca; nesta altura não há dano de queda (0d6).
          </p>
        )}
      </div>

      <div className="mt-3 grid gap-2">
        {active.actions.map((action) => {
          const accelerated = Boolean(action.accelerated);
          const costFeet = hop ? HOP_UP_COST_FEET : climbMovementCostFeet(edge, actor, accelerated);
          const keepsStandard = !actor.usedStandard && (actor.movedFeet ?? 0) + costFeet <= actor.speed;
          const totalMod = baseMod + (accelerated ? -5 : 0);
          return (
            <button
              key={`${action.edgeId}-${accelerated ? "fast" : "norm"}`}
              type="button"
              onClick={() => onConfirm(action)}
              className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 text-left transition-colors ${
                phone ? "min-h-12 py-2.5" : "py-2.5"
              } ${
                accelerated
                  ? "border-[#d4a054]/35 bg-[#2e2116] text-[#f3e6d0] hover:border-[#f0c36a] hover:bg-[#3d2b1c]"
                  : "border-[#f0c36a]/70 bg-[#b45309] text-white hover:bg-[#c86112]"
              }`}
            >
              <span className="text-sm font-semibold">
                {hop ? "Confirmar salto" : accelerated ? `${verb} acelerado (−5)` : `${verb} normal`}
              </span>
              <span className="text-right text-xs opacity-90">
                <span className="block font-medium">
                  d20 {signed(totalMod)} vs CD {dc}
                </span>
                <span className="block text-[11px] opacity-80">
                  Custo {formatMeters(costFeet)} · {hop ? "parte do movimento" : keepsStandard ? "mantém ação padrão" : "gasta ação padrão"}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
