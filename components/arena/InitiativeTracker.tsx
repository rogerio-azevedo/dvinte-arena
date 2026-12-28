"use client";

import { useEffect, useRef } from "react";
import { CharacterAvatar } from "@/components/CharacterAvatar";
import { showsHpBar } from "@/lib/game/hp-display";
import { FloatingPanel } from "./FloatingPanel";
import type { CombatState, Combatant, Team } from "@/lib/rules/types";

const CONDITION_LABEL: Record<string, string> = {
  dying: "Morrendo",
  disabled: "Debilitado",
  staggered: "Cambaleante",
  unconscious: "Inconsciente",
  helpless: "Indefeso",
  pinned: "Imobilizado",
  prone: "Caído",
  grappled: "Agarrado",
  sleeping: "Dormindo",
  dazed: "Aturdido",
  laughing: "Gargalhando",
  fatigued: "Fatigado",
  exhausted: "Exausto",
  raging: "Fúria",
  entangled: "Enredado",
  shaken: "Abalado",
  frightened: "Assustado",
  panicked: "Em pânico",
  blinded: "Cego",
  deafened: "Surdo",
  diseased: "Doente",
  confused: "Confuso",
  paralyzed: "Paralisado",
  petrified: "Petrificado",
  stunned: "Atordoado",
  "total-defense": "Defesa total",
};

function hpColor(hp: number, maxHp: number): string {
  const ratio = maxHp <= 0 ? 0 : hp / maxHp;
  if (ratio > 0.6) return "bg-emerald-500";
  if (ratio > 0.3) return "bg-amber-400";
  return "bg-red-500";
}

function initials(name: string): string {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function gone(unit: Combatant): boolean {
  return unit.hp <= -10 || unit.conditions.includes("dead");
}

export function InitiativeTracker({
  combat,
  currentId,
  viewerTeam = "party",
  onHover,
  onRect,
}: {
  combat: CombatState;
  currentId?: string;
  viewerTeam?: Team;
  onHover: (id: string | undefined) => void;
  onRect?: (rect: { x: number; y: number; w: number; h: number } | null) => void;
}) {
  const current = combat.combatants.find((c) => c.id === currentId);

  return (
    <FloatingPanel
      id="initiative"
      title={`Iniciativa · Rodada ${combat.round}`}
      defaultX={16}
      defaultY={16}
      resizable={{
        defaultW: 248,
        defaultH: 248,
        minW: 220,
        maxW: 480,
        minH: 120,
        maxH: 620,
      }}
      onRect={onRect}
      collapsed={
        <div className="flex items-center gap-2" aria-label={`Iniciativa · Rodada ${combat.round}${current ? ` · Turno de ${current.name}` : ""}`}>
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1d4560] text-[10px]">
            {current ? initials(current.name) : "—"}
          </span>
          <span className="text-xs text-[#f3e6d0]">R{combat.round}</span>
        </div>
      }
    >
      <ol aria-label="Ordem de iniciativa" className="min-h-0 w-full min-w-0 flex-1 space-y-1 overflow-y-auto overscroll-contain pr-1">
        {combat.initiative.map((entry) => {
          const unit = combat.combatants.find((c) => c.id === entry.id);
          if (!unit) return null;
          const active = currentId === unit.id;
          const dead = gone(unit);
          return (
            <li
              key={entry.id}
              className={`flex items-center gap-2 rounded-xl px-2 py-1.5 ${
                active ? "border border-[#d4a054] bg-[#2a2114]" : "bg-white/5"
              } ${dead ? "opacity-45" : ""}`}
              onMouseEnter={() => onHover(unit.id)}
              onMouseLeave={() => onHover(undefined)}
            >
              {(unit.kind === "pc" || unit.team === "party") &&
              (unit.portrait || unit.miniId?.startsWith("solar-")) ? (
                <CharacterAvatar
                  name={unit.name}
                  portrait={unit.portrait}
                  characterId={unit.id}
                  tokenId={unit.miniId}
                  size="xs"
                  shape="circle"
                  framed={active}
                />
              ) : (
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                    unit.team === viewerTeam ? "bg-[#1d4560]" : "bg-[#5c1f1f]"
                  }`}
                >
                  {initials(unit.name)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className={`truncate text-sm ${dead ? "line-through" : ""}`}>{unit.name}</p>
                  <span className="text-xs text-[#d4a054]">{entry.total}</span>
                </div>
                {showsHpBar(unit.team, viewerTeam) && (
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#3a2a1c]">
                    <div
                      className={`h-full ${hpColor(Math.max(0, unit.hp), unit.maxHp)}`}
                      style={{ width: `${Math.max(0, Math.min(100, (unit.hp / Math.max(1, unit.maxHp)) * 100))}%` }}
                    />
                  </div>
                )}
                <div className="mt-1 flex flex-wrap gap-1">
                  {showsHpBar(unit.team, viewerTeam) && (unit.nonlethalDamage ?? 0) > 0 && (
                    <span
                      title={`Dano não letal acumulado: ${unit.nonlethalDamage} (reserva separada de PV)`}
                      className="rounded border border-sky-700/60 bg-sky-950/70 px-1 text-[10px] text-sky-200"
                    >
                      Cont. {unit.nonlethalDamage}
                    </span>
                  )}
                  {unit.restraint && (
                    <span
                      title={`Algemado/amarrado (${unit.restraint.label}) — Força CD ${unit.restraint.strengthDc} / Arte da Fuga CD ${unit.restraint.useRopeDc}`}
                      className="rounded border border-teal-600/60 bg-teal-950/80 px-1 text-[10px] text-teal-100"
                    >
                      ⛓ Algemado
                    </span>
                  )}
                  {unit.conditions
                    .filter((condition) => CONDITION_LABEL[condition])
                    .map((condition) => {
                      const holdInfo =
                        condition === "grappled"
                          ? combat.holds?.find((h) => h.targetId === unit.id || h.grapplerId === unit.id)
                          : undefined;
                      const other = holdInfo
                        ? combat.combatants.find(
                            (c) =>
                              c.id === (holdInfo.targetId === unit.id ? holdInfo.grapplerId : holdInfo.targetId),
                          )
                        : undefined;
                      const slotLabel =
                        holdInfo?.memberId &&
                        combat.combatants
                          .find((c) => c.id === holdInfo.grapplerId)
                          ?.naturalSlots?.find((s) => s.id === holdInfo.memberId)?.label;
                      const tooltip =
                        condition === "grappled" && holdInfo && other
                          ? holdInfo.targetId === unit.id
                            ? `Agarrado por ${other.name}${slotLabel ? ` — ${slotLabel}` : ""}`
                            : `Segurando ${other.name}${slotLabel ? ` — ${slotLabel}` : ""}`
                          : undefined;
                      return (
                        <span
                          key={condition}
                          title={tooltip}
                          className={`rounded px-1 text-[10px] ${
                            condition === "raging"
                              ? "bg-[#6d140f] text-[#ffd2c4]"
                              : condition === "grappled"
                                ? "border border-[#e08a7a]/60 bg-[#4a1c15] text-[#ffe5dc]"
                                : "bg-[#3a2a1c] text-[#b9a48a]"
                          }`}
                        >
                          {condition === "grappled" ? "⛓ " : ""}
                          {CONDITION_LABEL[condition]}
                        </span>
                      );
                    })}
                  {(combat.holds ?? [])
                    .filter((h) => h.grapplerId === unit.id && h.mode === "member")
                    .map((h) => {
                      const victim = combat.combatants.find((c) => c.id === h.targetId);
                      const slot = unit.naturalSlots?.find((s) => s.id === h.memberId)?.label;
                      return (
                        <span
                          key={h.id}
                          title={`Segurando ${victim?.name ?? h.targetId}${slot ? ` (${slot})` : ""} com penalidade −20; membros restantes livres`}
                          className="rounded border border-[#d4a054]/60 bg-[#362414] px-1 text-[10px] text-[#f5cf82]"
                        >
                          ⛓ {slot ?? "Membro"} ocupado
                        </span>
                      );
                    })}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </FloatingPanel>
  );
}

export function InitiativeStrip({
  combat,
  currentId,
  viewerTeam = "party",
  hoverId,
  onHover,
}: {
  combat: CombatState;
  currentId?: string;
  viewerTeam?: Team;
  hoverId?: string;
  onHover: (id: string | undefined) => void;
}) {
  const currentRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    currentRef.current?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [currentId]);

  return (
    <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[#d4a054]/15 px-2 py-1.5 [scrollbar-width:none]">
      <span className="shrink-0 pr-1 text-xs text-[#b9a48a]">R{combat.round}</span>
      {combat.initiative.map((entry) => {
        const unit = combat.combatants.find((c) => c.id === entry.id);
        if (!unit || gone(unit)) return null;
        const active = currentId === unit.id;
        return (
          <button
            key={entry.id}
            ref={active ? currentRef : undefined}
            type="button"
            aria-current={active ? "true" : undefined}
            className={`relative flex h-9 max-w-32 shrink-0 items-center overflow-hidden rounded-lg border px-2 text-xs ${
              active ? "border-[#d4a054]" : hoverId === unit.id ? "border-[#f3e6d0]/60" : "border-transparent"
            } ${unit.team === viewerTeam ? "bg-[#1d4560]" : "bg-[#5c1f1f]"}`}
            onClick={() => onHover(hoverId === unit.id ? undefined : unit.id)}
          >
            <span className="truncate">{unit.name}</span>
            {showsHpBar(unit.team, viewerTeam) && (
              <span
                className={`absolute bottom-0 left-0 h-1 ${hpColor(Math.max(0, unit.hp), unit.maxHp)}`}
                style={{ width: `${Math.max(0, Math.min(100, (unit.hp / Math.max(1, unit.maxHp)) * 100))}%` }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
