"use client";

import { showsHpBar } from "@/lib/game/hp-display";
import { FloatingPanel } from "./FloatingPanel";
import type { CombatState, Combatant } from "@/lib/rules/types";

const CONDITION_SHORT: Record<string, string> = {
  dying: "Mor",
  disabled: "Deb",
  prone: "Caí",
  sleeping: "Son",
  dazed: "Atu",
  fatigued: "Fad",
  raging: "Fúr",
  entangled: "Enr",
  "total-defense": "Def",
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
  onHover,
  onRect,
}: {
  combat: CombatState;
  currentId?: string;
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
      onRect={onRect}
      collapsed={
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1d4560] text-[10px]">
            {current ? initials(current.name) : "—"}
          </span>
          <span className="text-xs text-[#f3e6d0]">R{combat.round}</span>
        </div>
      }
    >
      <ol className="max-h-[min(420px,50vh)] space-y-1 overflow-auto">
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
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                  unit.team === "party" ? "bg-[#1d4560]" : "bg-[#5c1f1f]"
                }`}
              >
                {initials(unit.name)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className={`truncate text-sm ${dead ? "line-through" : ""}`}>{unit.name}</p>
                  <span className="text-xs text-[#d4a054]">{entry.total}</span>
                </div>
                {showsHpBar(unit.team) && (
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[#3a2a1c]">
                    <div
                      className={`h-full ${hpColor(Math.max(0, unit.hp), unit.maxHp)}`}
                      style={{ width: `${Math.max(0, Math.min(100, (unit.hp / Math.max(1, unit.maxHp)) * 100))}%` }}
                    />
                  </div>
                )}
                <div className="mt-1 flex flex-wrap gap-1">
                  {unit.conditions
                    .filter((condition) => CONDITION_SHORT[condition])
                    .map((condition) => (
                      <span key={condition} className="rounded bg-[#3a2a1c] px-1 text-[10px] text-[#b9a48a]">
                        {CONDITION_SHORT[condition]}
                      </span>
                    ))}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </FloatingPanel>
  );
}
