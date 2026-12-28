"use client";

import { hasAntimagicSuppressionAt } from "@/lib/rules/flight";
import { useEffect } from "react";
import { isOutOfFight } from "@/lib/rules/conditions";
import { formatMeters } from "@/lib/rules/combat/log-text";
import { longJumpDc } from "@/lib/rules/combat/long-jump";
import { jumpDownFeatherFall } from "@/lib/rules/combat/jump-down";
import { effectiveSpeedBreakdown } from "@/lib/rules/stat-breakdowns";
import {
  climbFallDamageDice,
  climbModifier,
  climbMovementCostFeet,
  HOP_UP_COST_FEET,
  HOP_UP_DC,
  JUMP_DOWN_DC,
  jumpDownDamageDice,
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
    if ((action.type !== "climb" && action.type !== "hop-up" && action.type !== "jump-down" && action.type !== "long-jump") || !action.edgeId) continue;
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
    const verb = edge.mode === "long-jump" ? "Salto horizontal" : edge.mode === "drop" ? "Saltar para baixo" : edge.mode === "hop" ? "Saltar" : toElev > fromElev ? "Subir" : toElev < fromElev ? "Descer" : "Escalar";
    groups.push({
      edgeId,
      label: edge.mode === "long-jump" ? "Salto horizontal (3 m)" : `${verb} (${formatMeters(fromElev)} → ${formatMeters(toElev)})`,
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
  const drop = edge.mode === "drop";
  const long = edge.mode === "long-jump";
  const jump = hop || drop || long;
  const supportedClimb = edge.requiresFreeHands === true;
  const protectedFall = drop && jumpDownFeatherFall(combat, actor, edge);
  const protectedClimbFall = supportedClimb && active.fromElev > active.toElev && jumpDownFeatherFall(combat, actor, edge);
  const skillName = jump ? "Saltar" : "Escalar";
  const baseMod = jump ? jumpModifier(actor,{inAntimagic:hasAntimagicSuppressionAt(combat,actor)}) : climbModifier(actor);
  const dc = long ? longJumpDc(combat, actor, edge) : drop ? JUMP_DOWN_DC : hop ? HOP_UP_DC : edge.dc ?? 5;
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
  const verb = long ? "Salto horizontal" : drop ? "Saltar para baixo" : hop ? "Saltar" : active.toElev > active.fromElev ? "Subir" : active.toElev < active.fromElev ? "Descer" : "Escalar";

  const dropHeight = active.fromElev - active.toElev;
  const damageText = (success: boolean) => {
    const { nonlethalDice, lethalDice } = jumpDownDamageDice(dropHeight, success);
    const parts = [nonlethalDice > 0 ? `${nonlethalDice}d6 não letal` : "", lethalDice > 0 ? `${lethalDice}d6 letal` : ""].filter(Boolean);
    return parts.join(" + ") || "sem dano";
  };

  return (
    <div
      role="dialog"
      aria-label={`Confirmar ${verb}`}
      data-testid="climb-prompt"
      className={`pointer-events-auto z-40 rounded-2xl border border-[#d4a054]/55 bg-[#1a120e]/95 p-4 text-[#f3e6d0] shadow-2xl backdrop-blur-md ${
        phone && (jump || supportedClimb)
          ? "fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] max-h-[70dvh] overflow-y-auto"
          : phone
            ? "absolute inset-x-3 bottom-3"
            : "absolute bottom-24 left-1/2 w-[min(360px,calc(100%-24px))] -translate-x-1/2"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#f0c36a]">
            ▲ {skillName} · {verb}
          </p>
          <p className="mt-0.5 text-sm font-semibold text-[#f3e6d0]">
            {long ? "3 m sobre solo irregular" : `${formatMeters(active.fromElev)} → ${formatMeters(active.toElev)}`} · {protectedFall ? "Queda Suave" : `CD ${dc}`}
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label={jump ? "Fechar janela de salto" : "Fechar janela de escalada"}
          className="rounded-lg bg-[#2a1f16] px-2.5 py-1 text-xs text-[#b9a48a] hover:bg-[#3a2a1c] hover:text-[#f3e6d0]"
        >
          Cancelar
        </button>
      </div>

      {groups.length > 1 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label={jump ? "Escolher destino de salto" : "Escolher face de escalada"}>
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
        {supportedClimb && <p className="mt-1 text-[#fcd34d]">Face com apoios: duas mãos livres, patamar real. Custo somente do percurso; sem posição suspensa.</p>}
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
        {long ? (
          <div className="mt-1 space-y-1 text-[#fcd34d]">
            <p>{dc === 10 ? "Corrida reta de 6 m comprovada neste turno." : "Sem corrida reta de 6 m: CD dobrada."}</p>
            <p>Falha: pouso curto no solo irregular ou na origem, sem dano de queda. Custo de 3 m mesmo em falha.</p>
            {(actor.jumpRanks ?? 0) <= 0 && <p>Sem graduação: aterrissa Caído se não alcançar {dc + 5} no teste.</p>}
            {!threatened && <p>Pode provocar Ataque de Oportunidade ao sair da origem.</p>}
          </div>
        ) : drop ? (
          <div className="mt-1 space-y-1 text-[#fcd34d]">
            <p>Descida voluntária de {formatMeters(dropHeight)}. Você vai descer mesmo se o teste falhar.</p>
            {protectedFall ? <p className="text-[#86efac]">Queda Suave ativa: previsão sem dano ou teste se não for suprimida.</p> : (
              <>
                <p>Sucesso: {damageText(true)}.</p>
                <p>Falha: {damageText(false)}.</p>
                <p>Se houver dano, aterrissa Caído. {(actor.jumpRanks ?? 0) <= 0 ? "Sem graduação: Caído também se não alcançar 20 no teste." : ""}</p>
              </>
            )}
            {!threatened && <p>Pode provocar Ataque de Oportunidade ao sair da origem.</p>}
          </div>
        ) : hop ? (
          <p className="mt-1 text-[#b9a48a]">
            Salto curto sem corrida. Falha: permanece na origem.
            {(actor.jumpRanks ?? 0) <= 0 && " Sem graduação: aterrissa Caído se não atingir 15 no teste."}
          </p>
        ) : fallDice > 0 ? (
          <p className="mt-1 text-[#fcd34d]">
            ⚠ Falha por 5 ou mais na descida: queda de {formatMeters(active.fromElev - active.toElev)} ({protectedClimbFall ? "Queda Suave ativa: sem dano se não suprimida" : `${fallDice}d6 de dano e Caído`}).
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
          const costFeet = long || drop ? edge.traverseFeet : hop ? HOP_UP_COST_FEET : climbMovementCostFeet(edge, actor, accelerated);
          const keepsStandard = !actor.usedStandard && (actor.movedFeet ?? 0) + costFeet <= actor.speed;
          const totalMod = baseMod + (accelerated ? -5 : 0);
          const usesExtraMove = (jump || supportedClimb) && !actor.usedStandard && (actor.movedFeet ?? 0) + costFeet > effectiveSpeedBreakdown(actor).totalFeet;
          return (
            <button
              key={`${action.edgeId}-${accelerated ? "fast" : "norm"}`}
              type="button"
              onClick={() => onConfirm(action)}
              className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 text-left transition-colors ${
                phone ? "min-h-12 py-2.5" : "py-2.5"
              } ${
                drop || long ? "border-red-500/60 bg-red-950/80 text-red-100 hover:bg-red-900"
                  : accelerated
                  ? "border-[#d4a054]/35 bg-[#2e2116] text-[#f3e6d0] hover:border-[#f0c36a] hover:bg-[#3d2b1c]"
                  : "border-[#f0c36a]/70 bg-[#b45309] text-white hover:bg-[#c86112]"
              }`}
            >
              <span className="text-sm font-semibold">
                {long ? "Confirmar salto horizontal" : drop ? "Confirmar descida por salto" : hop ? "Confirmar salto" : accelerated ? `${verb} acelerado (−5)` : `${verb} normal`}
              </span>
              <span className="text-right text-xs opacity-90">
                <span className="block font-medium">
                  {protectedFall ? "Pouso suave" : `d20 ${signed(totalMod)} vs CD ${dc}`}
                </span>
                <span className="block text-[11px] opacity-80">
                  Custo {formatMeters(costFeet)} · {jump || supportedClimb ? (usesExtraMove ? "usa ação padrão como movimento adicional" : "parte do movimento") : keepsStandard ? "mantém ação padrão" : "gasta ação padrão"}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
