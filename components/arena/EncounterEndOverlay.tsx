"use client";

import type { CharacterBuild, CombatState } from "@/lib/rules/types";

export function EncounterEndOverlay({
  combat,
  builds,
  xpEach,
  onNextStage,
}: {
  combat: CombatState;
  builds: CharacterBuild[];
  xpEach: number;
  onNextStage?: () => void;
}) {
  if (combat.status === "active") return null;
  const fallen = combat.combatants.filter(
    (c) => c.team === "monsters" && (c.hp <= 0 || c.conditions.includes("dead")),
  );

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
      <div className="w-[min(420px,100%)] rounded-2xl border border-[#d4a054]/30 bg-[#1a120e]/95 p-5 shadow-2xl">
        <p className="text-xl text-[#d4a054]">
          {combat.status === "party_won" ? "Vitória do grupo" : "O grupo caiu"}
        </p>
        {fallen.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm text-[#b9a48a]">
            {fallen.map((monster) => (
              <li key={monster.id}>{monster.name} derrotado</li>
            ))}
          </ul>
        )}
        {combat.status === "party_won" && (
          <ul className="mt-3 space-y-1 text-sm text-[#f3e6d0]">
            {builds.map((build) => (
              <li key={build.id}>
                {build.name} · +{xpEach} XP
              </li>
            ))}
          </ul>
        )}
        {combat.status === "party_won" && onNextStage && (
          <button
            type="button"
            className="mt-4 rounded-full bg-[#c45c26] px-4 py-2 text-sm text-white"
            onClick={onNextStage}
          >
            Próxima etapa
          </button>
        )}
      </div>
    </div>
  );
}
