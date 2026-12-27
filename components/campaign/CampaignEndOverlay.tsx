"use client";

import { DamageMeter } from "@/components/arena/DamageMeter";
import { shouldShowEncounterEnd } from "@/components/arena/EncounterEndOverlay";
import type { OutOfCombatActionInput } from "@/lib/campaign/out-of-combat";
import type { CampaignCampStage, CampaignChapter, CampaignEncounterStage, CampaignSaveV1 } from "@/lib/campaign/types";
import { getCatalogItem } from "@/lib/data/srd";
import { journeyProgress } from "@/lib/campaign/journey";
import type { DamageTally } from "@/lib/game/damage-meter";
import type { CharacterBuild, CombatState } from "@/lib/rules/types";
import { PartyResourcesPanel } from "./PartyResourcesPanel";

export function CampaignEndOverlay({
  chapter,
  save,
  combat,
  builds,
  currentDamage,
  accumulatedDamage,
  presenting,
  encounterStage,
  onExploreDungeon,
  onSkipOptional,
  onCompleteChapter,
  onRestartCheckpoint,
  onReturnOverview,
  onPrepareAction,
  onOpenCamp,
  prepFeedback,
  prepError,
}: {
  chapter: CampaignChapter;
  save: CampaignSaveV1;
  combat: CombatState;
  builds: CharacterBuild[];
  currentDamage: DamageTally;
  accumulatedDamage: DamageTally;
  presenting: boolean;
  encounterStage?: CampaignEncounterStage | CampaignCampStage;
  onExploreDungeon?: () => void;
  onSkipOptional?: () => void;
  onCompleteChapter: () => void;
  onRestartCheckpoint: () => void;
  onReturnOverview: () => void;
  onPrepareAction?: (action: OutOfCombatActionInput) => void;
  onOpenCamp?: () => void;
  prepFeedback?: string | null;
  prepError?: string | null;
}) {
  if (!shouldShowEncounterEnd(combat.status, presenting)) return null;

  const won = combat.status === "party_won";
  const fallenMonsters = combat.combatants.filter(
    (c) => c.team === "monsters" && (c.hp <= 0 || c.conditions.includes("dead")),
  );
  const rewardEntry = save.claimedRewards[chapter.id];
  const rewardNewlyGranted = save.lastEncounterSummary?.rewardNewlyGranted ?? false;
  const progress = journeyProgress(save);
  const encounterReward = encounterStage && progress?.rewards[encounterStage.encounter.id];
  const attempts = encounterStage ? (progress?.encounterAttempts[encounterStage.encounter.id] ?? 1) : (save.chapterAttempts[chapter.id] ?? 1);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={won ? (encounterStage ? "Vitória do encontro" : "Vitória do capítulo") : (encounterStage ? "Derrota no encontro" : "Derrota no capítulo")}
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 p-4 phone:fixed"
    >
      <div className="max-h-full w-[min(520px,100%)] overflow-auto rounded-2xl border border-[#d4a054]/35 bg-[#1a120e]/95 p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <span className="rounded-full bg-[#c45c26]/20 px-3 py-1 text-xs font-medium text-[#f09b6c]">
            Capítulo {chapter.number} · Piloto Local
          </span>
          <span className="text-xs text-[#b9a48a]">
            Rodada {combat.round} · Tentativa {attempts}
          </span>
        </div>

        <h2 className="text-2xl font-semibold text-[#d4a054]">
          {won
            ? (encounterStage?.victoryText ?? chapter.victoryResolution?.headline ?? "Vitória do grupo")
            : (encounterStage?.title ?? chapter.defeatResolution?.headline ?? "O grupo caiu")}
        </h2>

        {won && !encounterStage && chapter.victoryResolution && (
          <div className="mt-4 space-y-3 rounded-xl border border-[#d4a054]/25 bg-[#221812] p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-[#c45c26]">
              Sobrevivente resgatado · {chapter.victoryResolution.survivorName}
            </p>
            <blockquote className="border-l-2 border-[#d4a054] pl-3 text-sm italic leading-6 text-[#f3e6d0]">
              {chapter.victoryResolution.survivorQuote}
            </blockquote>
            <p className="text-xs text-[#d4a054]">
              Próximo rastro: {chapter.victoryResolution.nextHook}
            </p>
          </div>
        )}

        {!won && (
          <div className="mt-4 space-y-2 rounded-xl border border-[#8a2a1c]/50 bg-[#241310] p-4 text-sm text-[#e6d7be]">
            {(encounterStage ? [encounterStage.defeatText] : chapter.defeatResolution?.prose ?? []).map((line, index) => (
              <p key={index} className="leading-6">
                {line}
              </p>
            ))}
            <p className="pt-1 text-xs text-[#e08a7a]">
              Derrota no checkpoint: nenhum benefício ou recompensa foi concedido.
            </p>
          </div>
        )}

        {fallenMonsters.length > 0 && (
          <div className="mt-4">
            <p className="text-xs uppercase tracking-[0.18em] text-[#b9a48a]">
              Inimigos derrotados
            </p>
            <ul className="mt-1.5 flex flex-wrap gap-1.5 text-xs text-[#e6d7be]">
              {fallenMonsters.map((monster) => (
                <li
                  key={monster.id}
                  className="rounded-full border border-[#3a2a1c] bg-[#221812] px-2.5 py-0.5"
                >
                  {monster.name}
                </li>
              ))}
            </ul>
          </div>
        )}

        {won && !encounterStage && rewardEntry && (
          <div className="mt-4 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#d4a054]">{rewardEntry.milestoneTitle}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] ${
                  rewardNewlyGranted
                    ? "bg-[#22442c] text-[#9de6b1]"
                    : "bg-[#3a2a1c] text-[#b9a48a]"
                }`}
              >
                {rewardNewlyGranted
                  ? "Marco registrado"
                  : "Repetição · sem recompensas duplicadas"}
              </span>
            </div>
            <p className="mt-1.5 text-[#f3e6d0]">
              +{rewardEntry.appliedXpEach ?? rewardEntry.storyXpEach} XP {rewardEntry.appliedXpEach !== undefined ? "aplicado por herói nas fichas locais" : "de história por herói (somente neste piloto)"}
            </p>
            {rewardEntry.clueItems.map((clue) => (
              <p key={clue} className="mt-1 text-[#d4a054]">
                {clue}
              </p>
            ))}
            <p className="mt-2 text-[11px] text-[#8f7b65]">
              Isolamento ativo: fichas globais, XP e inventário da Arena/Lobby permanecem intactos.
            </p>
          </div>
        )}

        {won && encounterReward && (
          <div className="mt-4 space-y-2 rounded-xl border border-[#d4a054]/30 bg-[#140f0c] p-4 text-sm text-[#e6d7be]">
            <p className="font-semibold text-[#9de6b1]">+{encounterReward.xpEach} XP por herói desta campanha</p>
            <p className="text-xs text-[#b9a48a]">{rewardNewlyGranted ? "Recompensa registrada uma única vez" : "Recompensa já registrada; sem duplicação"}</p>
            {builds.map((hero) => (
              <p key={hero.id} className="text-xs">{hero.name}: {(encounterReward.itemsByHero[hero.id] ?? []).map((id) => getCatalogItem(id)?.name ?? id).join(" · ") || "Sem saque adicional"}</p>
            ))}
          </div>
        )}

        {won && onPrepareAction && (
          <div className="mt-4">
            <PartyResourcesPanel
              save={save}
              compact
              lastFeedback={prepFeedback}
              error={prepError}
              onPrepareAction={onPrepareAction}
              onOpenCamp={onOpenCamp}
            />
          </div>
        )}

        <div className="mt-4">
          <DamageMeter
            builds={builds}
            current={currentDamage}
            accumulated={accumulatedDamage}
          />
        </div>

        <div className="mt-5 flex flex-wrap gap-2.5">
          {won ? (
            <>
              {onExploreDungeon && (
                <button
                  type="button"
                  onClick={onExploreDungeon}
                  className="rounded-full bg-[#c45c26] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d46b2c]"
                >
                  Explorar a masmorra
                </button>
              )}
              <button
                type="button"
                onClick={onCompleteChapter}
                className={
                  onExploreDungeon
                    ? "rounded-full border border-[#d4a054]/50 bg-[#241912] px-5 py-2.5 text-sm font-semibold text-[#f0c36a] hover:border-[#d4a054]"
                    : "rounded-full bg-[#c45c26] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d46b2c]"
                }
              >
                {encounterStage ? "Continuar história" : `Concluir Capítulo ${chapter.number}`}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onRestartCheckpoint}
              className="rounded-full bg-[#c45c26] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d46b2c]"
            >
              Recomeçar do checkpoint
            </button>
          )}
          {!won && encounterStage && "optional" in encounterStage && encounterStage.optional && onSkipOptional && (
            <button type="button" onClick={onSkipOptional} className="rounded-full border border-[#d4a054]/40 px-4 py-2 text-sm text-[#d4a054]">Abandonar missão opcional</button>
          )}
          <button
            type="button"
            onClick={onReturnOverview}
            className="rounded-full bg-[#3a2a1c] px-4 py-2.5 text-sm text-[#f3e6d0] hover:bg-[#4c3725]"
          >
            Voltar à campanha
          </button>
        </div>
      </div>
    </div>
  );
}
