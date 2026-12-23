"use client";

import Link from "next/link";
import { getCatalogItem } from "@/lib/data/srd";
import type { DamageTally } from "@/lib/game/damage-meter";
import type { CharacterBuild, CombatState, StageReward } from "@/lib/rules/types";
import { DamageMeter } from "./DamageMeter";

export function shouldShowEncounterEnd(
  status: CombatState["status"],
  presenting: boolean,
): boolean {
  return status !== "active" && !presenting;
}

export function EncounterEndOverlay({
  combat,
  builds,
  xpEach,
  currentDamage = {},
  accumulatedDamage = {},
  reward = null,
  onNextStage,
  onReturn,
  onRematch,
  onAdjust,
  onTrade,
  tradeNotice = null,
  presenting = false,
}: {
  combat: CombatState;
  builds: CharacterBuild[];
  xpEach: number;
  currentDamage?: DamageTally;
  accumulatedDamage?: DamageTally;
  reward?: StageReward | null;
  onNextStage?: () => void;
  onReturn?: () => void;
  onRematch?: () => void;
  onAdjust?: () => void;
  onTrade?: () => void;
  tradeNotice?: string | null;
  presenting?: boolean;
}) {
  if (!shouldShowEncounterEnd(combat.status, presenting)) return null;
  const fallen = combat.combatants.filter(
    (c) => c.team === "monsters" && (c.hp <= 0 || c.conditions.includes("dead")),
  );

  return (
    <div className="absolute inset-0 z-50 phone:fixed flex items-center justify-center bg-black/55 p-4">
      <div className="max-h-full w-[min(420px,100%)] overflow-auto rounded-2xl border border-[#d4a054]/30 bg-[#1a120e]/95 p-5 shadow-2xl">
        <div className="mb-4">
          <DamageMeter builds={builds} current={currentDamage} accumulated={accumulatedDamage} />
        </div>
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
          <ul className="mt-3 space-y-2 text-sm text-[#f3e6d0]">
            {builds.map((build) => {
              const found = (reward?.items[build.id] ?? [])
                .map((id) => getCatalogItem(id)?.name ?? id)
                .filter(Boolean);
              return (
                <li key={build.id}>
                  <p>
                    {build.name} · +{reward?.xpEach ?? xpEach} XP
                  </p>
                  {found.length > 0 && <p className="text-xs text-[#d4a054]">Encontrou {found.join(", ")}</p>}
                </li>
              );
            })}
          </ul>
        )}
        {combat.status === "party_won" && !reward && (
          <p className="mt-3 text-xs text-[#b9a48a]">Calculando o saque...</p>
        )}
        {combat.status === "party_won" && tradeNotice && (
          <p className="mt-3 text-sm text-[#d4a054]">{tradeNotice}</p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          {combat.status === "party_won" && onAdjust && (
            <button
              type="button"
              className="rounded-full border border-[#d4a054]/40 px-4 py-2 text-sm text-[#d4a054]"
              onClick={onAdjust}
            >
              Ajustar equipamento
            </button>
          )}
          {combat.status === "party_won" && onTrade && reward && (
            <button
              type="button"
              className="rounded-full border border-[#d4a054]/40 px-4 py-2 text-sm text-[#d4a054]"
              onClick={onTrade}
            >
              Trocar itens
            </button>
          )}
          {combat.status === "party_won" && onNextStage && reward && (
            <button
              type="button"
              className="rounded-full bg-[#c45c26] px-4 py-2 text-sm text-white"
              onClick={onNextStage}
            >
              Próxima etapa
            </button>
          )}
          {combat.status === "party_lost" && onRematch && (
            <button type="button" className="rounded-full bg-[#c45c26] px-4 py-2 text-sm text-white" onClick={onRematch}>
              Revanche
            </button>
          )}
          {onReturn ? (
            <button type="button" onClick={onReturn} className="rounded-full bg-[#3a2a1c] px-4 py-2 text-sm text-[#f3e6d0]">
              Voltar ao lobby
            </button>
          ) : (
          <Link
            href="/lobby"
            className="rounded-full bg-[#3a2a1c] px-4 py-2 text-sm text-[#f3e6d0]"
          >
            Voltar ao lobby
          </Link>
          )}
        </div>
      </div>
    </div>
  );
}
