"use client";

import { useState } from "react";
import { DamageMeter } from "@/components/arena/DamageMeter";
import { shouldShowEncounterEnd } from "@/components/arena/EncounterEndOverlay";
import type { OutOfCombatActionInput } from "@/lib/campaign/out-of-combat";
import type { CampaignCampStage, CampaignChapter, CampaignEncounterStage, CampaignSaveV1 } from "@/lib/campaign/types";
import { getCatalogItem } from "@/lib/data/srd";
import { journeyProgress } from "@/lib/campaign/journey";
import {
  CH05_STRONGBOX_MIMIC_REWARD,
  CH05_STRONGBOX_MIMIC_TITLE,
  getProjectedPostCombatSecondaryStatus,
} from "@/lib/campaign/post-combat-mimic";
import type { DamageTally } from "@/lib/game/damage-meter";
import type { CharacterBuild, CombatState } from "@/lib/rules/types";
import { PartyResourcesPanel, type PartyCompanionReturnActions } from "./PartyResourcesPanel";

export interface CampaignVictoryNoticeProps {
  chapter: CampaignChapter;
  save: CampaignSaveV1;
  combat: CombatState;
  builds: CharacterBuild[];
  presenting: boolean;
  encounterStage?: CampaignEncounterStage | CampaignCampStage;
  exploring: boolean;
  currentDamage?: DamageTally;
  accumulatedDamage?: DamageTally;
  coopReward?: { xp: number; loot: string[] } | null;
  isCoop?: boolean;
  revision?: number;
  canAdvance?: boolean;
  busy?: boolean;
  onExploreDungeon?: () => void;
  onCompleteChapter?: () => void;
  onReturnOverview?: () => void;
  returnLabel?: string;
  onPrepareAction?: (action: OutOfCombatActionInput) => void;
  companionReturnActions?: PartyCompanionReturnActions;
  controlledHeroId?: string | null;
  onOpenCamp?: () => void;
  prepFeedback?: string | null;
  prepError?: string | null;
}

export function CampaignVictoryNotice({
  chapter,
  save,
  combat,
  builds,
  presenting,
  encounterStage,
  exploring,
  currentDamage,
  accumulatedDamage,
  coopReward = null,
  isCoop = false,
  revision,
  canAdvance = true,
  busy = false,
  onExploreDungeon,
  onCompleteChapter,
  onReturnOverview,
  returnLabel = "Voltar à campanha",
  onPrepareAction,
  companionReturnActions,
  controlledHeroId = null,
  onOpenCamp,
  prepFeedback,
  prepError,
}: CampaignVictoryNoticeProps) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  if (combat.status !== "party_won" || presenting) return null;

  const isSecondaryMimicWon = getProjectedPostCombatSecondaryStatus(save) === "won";
  const fallenMonsters = combat.combatants.filter(
    (c) => c.team === "monsters" && (c.hp <= 0 || c.conditions.includes("dead")),
  );
  const rewardEntry = save.claimedRewards[chapter.id];
  const rewardNewlyGranted = save.lastEncounterSummary?.rewardNewlyGranted ?? false;
  const progress = journeyProgress(save);
  const encounterReward = encounterStage && progress?.rewards[encounterStage.encounter.id];
  const attempts = isSecondaryMimicWon
    ? (save.postCombat?.secondaryEncounter?.attempt ?? 1)
    : encounterStage
      ? (progress?.encounterAttempts[encounterStage.encounter.id] ?? 1)
      : (save.chapterAttempts[chapter.id] ?? 1);

  const totalEncounterItems = encounterReward
    ? builds.reduce((sum, hero) => sum + (encounterReward.itemsByHero[hero.id]?.length ?? 0), 0)
    : 0;

  const mimicTreasureLabel = `+${CH05_STRONGBOX_MIMIC_REWARD.goldPieces} po · ${CH05_STRONGBOX_MIMIC_REWARD.itemIds.map((id) => getCatalogItem(id)?.name ?? id).join(" · ")}`;

  const compactRewardSummary = isSecondaryMimicWon
    ? `${mimicTreasureLabel} · Registrado 1×`
    : isCoop
      ? coopReward
        ? `+${coopReward.xp} XP${
            coopReward.loot.length > 0
              ? ` · ${coopReward.loot.map((id) => getCatalogItem(id)?.name ?? id).join(" · ")}`
              : ""
          }`
        : "Reserva neste encontro"
      : encounterReward
        ? `+${encounterReward.xpEach} XP/herói${
            totalEncounterItems > 0
              ? ` · ${totalEncounterItems} ${totalEncounterItems === 1 ? "item" : "itens"}`
              : ""
          } · ${rewardNewlyGranted ? "Registrado 1×" : "Já registrado"}`
        : rewardEntry
          ? `+${rewardEntry.appliedXpEach ?? rewardEntry.storyXpEach} XP/herói · ${
              rewardNewlyGranted ? "Marco registrado" : "Já registrado"
            }`
          : null;

  const advanceLabel = isCoop
    ? "Continuar jornada"
    : encounterStage
      ? "Continuar história"
      : `Concluir Capítulo ${chapter.number}`;

  if (collapsed) {
    return (
      <section
        role="region"
        aria-label="Aviso compacto de vitória"
        data-testid={isCoop ? "turn" : "campaign-victory-notice"}
        className="pointer-events-auto flex max-w-full min-w-0 flex-wrap items-center justify-center gap-1.5 rounded-full border border-[#d4a054]/45 bg-[#1a120e]/94 px-3 py-1 text-xs text-[#f3e6d0] shadow-xl backdrop-blur-md"
      >
        <span className="font-semibold text-[#9de6b1]">
          {isSecondaryMimicWon
            ? "Mímico derrotado · Exploração"
            : exploring
              ? "Vitória · Exploração"
              : "Vitória"}
        </span>
        {isCoop && revision !== undefined && (
          <span className="text-[11px] text-[#b9a48a]">· rev. {revision}</span>
        )}
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="rounded-full border border-[#d4a054]/40 bg-[#241912] px-2.5 py-0.5 text-[11px] font-medium text-[#f0c36a] hover:border-[#d4a054]"
        >
          Ver recompensa
        </button>
        {canAdvance && onCompleteChapter && (
          <button
            type="button"
            disabled={busy}
            onClick={onCompleteChapter}
            className="rounded-full bg-[#c45c26] px-3 py-0.5 text-[11px] font-semibold text-white hover:bg-[#d46b2c] disabled:opacity-50"
          >
            {advanceLabel}
          </button>
        )}
      </section>
    );
  }

  return (
    <section
      role="region"
      aria-label={exploring ? "Vitória e exploração pós-combate" : "Resumo da vitória"}
      data-testid={isCoop ? "turn" : "campaign-victory-notice"}
      className="pointer-events-auto w-full max-w-[min(100%,36rem)] min-w-0 rounded-2xl border border-[#d4a054]/45 bg-[#1a120e]/94 px-3 py-2 text-xs text-[#f3e6d0] shadow-xl backdrop-blur-md sm:px-3.5"
    >
      <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 sm:flex-1">
          <span className="shrink-0 rounded-full bg-[#1f442a] px-2 py-0.5 text-[11px] font-semibold text-[#9de6b1]">
            {isSecondaryMimicWon
              ? "Mímico derrotado · Exploração livre"
              : exploring
                ? "Vitória · Exploração livre"
                : "Vitória"}
          </span>
          {compactRewardSummary && (
            <span className="min-w-0 break-words text-[11px] leading-snug text-[#f3e6d0] sm:text-xs">
              {compactRewardSummary}
            </span>
          )}
          {isCoop && revision !== undefined && (
            <span className="shrink-0 text-[11px] text-[#b9a48a]">· rev. {revision}</span>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-expanded={detailsOpen}
            onClick={() => setDetailsOpen((open) => !open)}
            className="rounded-full border border-[#d4a054]/40 bg-[#241912] px-2.5 py-1 text-[11px] font-medium text-[#f0c36a] hover:border-[#d4a054]"
          >
            {detailsOpen ? "Ocultar detalhes" : "Detalhes"}
          </button>
          <button
            type="button"
            aria-label="Recolher aviso de vitória"
            onClick={() => {
              setDetailsOpen(false);
              setCollapsed(true);
            }}
            className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[11px] text-[#b9a48a] hover:text-[#f3e6d0]"
          >
            Recolher
          </button>
          {!exploring && onExploreDungeon && (
            <button
              type="button"
              disabled={busy}
              onClick={onExploreDungeon}
              className="rounded-full border border-[#f0c36a]/60 bg-[#3a2410] px-3 py-1 text-[11px] font-semibold text-[#fff1d9] hover:bg-[#4a2e14] disabled:opacity-50"
            >
              Explorar a masmorra
            </button>
          )}
          {canAdvance && onCompleteChapter ? (
            <button
              type="button"
              disabled={busy}
              onClick={onCompleteChapter}
              className="rounded-full bg-[#c45c26] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#d46b2c] disabled:opacity-50"
            >
              {advanceLabel}
            </button>
          ) : isCoop && !canAdvance ? (
            <span className="text-[11px] text-[#c9b79f]">
              Aguardando anfitrião avançar
            </span>
          ) : null}
        </div>
      </div>

      {detailsOpen && (
        <div className="mt-2 max-h-[min(42dvh,20rem)] space-y-2.5 overflow-y-auto overscroll-contain border-t border-[#d4a054]/20 pt-2.5 text-left">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#b9a48a]">
            <span className="font-semibold text-[#d4a054]">
              {isSecondaryMimicWon
                ? `${CH05_STRONGBOX_MIMIC_TITLE} derrotado`
                : encounterStage?.victoryText ??
                  chapter.victoryResolution?.headline ??
                  "Vitória do grupo"}
            </span>
            <span className="shrink-0">
              Rodada {combat.round} · Tentativa {attempts}
            </span>
          </div>

          {!encounterStage && chapter.victoryResolution && (
            <div className="space-y-1.5 rounded-xl border border-[#d4a054]/20 bg-[#221812] p-2.5 text-xs">
              <p className="text-[11px] uppercase tracking-[0.16em] text-[#c45c26]">
                Sobrevivente resgatado · {chapter.victoryResolution.survivorName}
              </p>
              <blockquote className="border-l-2 border-[#d4a054] pl-2.5 italic leading-5 text-[#f3e6d0]">
                {chapter.victoryResolution.survivorQuote}
              </blockquote>
              <p className="text-[11px] text-[#d4a054]">
                Próximo rastro: {chapter.victoryResolution.nextHook}
              </p>
            </div>
          )}

          {isSecondaryMimicWon ? (
            <div className="space-y-1 rounded-xl border border-[#d4a054]/25 bg-[#140f0c] p-2.5 text-xs text-[#e6d7be]">
              <p className="font-semibold text-[#9de6b1]">
                Tesouro real do Cofre do Pedágio: {mimicTreasureLabel}
              </p>
              <p className="text-[11px] text-[#b9a48a]">
                Concedido uma única vez ao vencer o Mímico, sem repetir XP ou saque do Capitão Orc. Continue explorando o arquivo ou avance quando desejar.
              </p>
            </div>
          ) : isCoop ? (
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5 text-xs text-[#e6d7be]">
              {coopReward ? (
                <p>
                  Seu herói recebeu{" "}
                  <strong className="text-[#9de6b1]">+{coopReward.xp} XP</strong>
                  {coopReward.loot.length > 0
                    ? coopReward.loot
                        .map((id) => " · " + (getCatalogItem(id)?.name ?? id))
                        .join("")
                    : ""}
                </p>
              ) : (
                <p>Você acompanhou este encontro como reserva.</p>
              )}
            </div>
          ) : !encounterStage && rewardEntry ? (
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-semibold text-[#d4a054]">{rewardEntry.milestoneTitle}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] ${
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
              <p className="mt-1 text-[#f3e6d0]">
                +{rewardEntry.appliedXpEach ?? rewardEntry.storyXpEach} XP{" "}
                {rewardEntry.appliedXpEach !== undefined
                  ? "aplicado por herói nas fichas locais"
                  : "de história por herói (somente neste piloto)"}
              </p>
              {rewardEntry.clueItems.map((clue) => (
                <p key={clue} className="mt-0.5 text-[#d4a054]">
                  {clue}
                </p>
              ))}
            </div>
          ) : encounterReward ? (
            <div className="space-y-1 rounded-xl border border-[#d4a054]/25 bg-[#140f0c] p-2.5 text-xs text-[#e6d7be]">
              <p className="font-semibold text-[#9de6b1]">
                +{encounterReward.xpEach} XP por herói desta campanha
              </p>
              <p className="text-[11px] text-[#b9a48a]">
                {rewardNewlyGranted
                  ? "Recompensa registrada uma única vez"
                  : "Recompensa já registrada; sem duplicação"}
              </p>
              {builds.map((hero) => (
                <p key={hero.id} className="text-[11px]">
                  {hero.name}:{" "}
                  {(encounterReward.itemsByHero[hero.id] ?? [])
                    .map((id) => getCatalogItem(id)?.name ?? id)
                    .join(" · ") || "Sem saque adicional"}
                </p>
              ))}
            </div>
          ) : null}

          {fallenMonsters.length > 0 && (
            <div>
              <p className="text-[10px] uppercase tracking-[0.16em] text-[#b9a48a]">
                Inimigos derrotados
              </p>
              <ul className="mt-1 flex flex-wrap gap-1 text-[11px] text-[#e6d7be]">
                {fallenMonsters.map((monster) => (
                  <li
                    key={monster.id}
                    className="rounded-full border border-[#3a2a1c] bg-[#221812] px-2 py-0.5"
                  >
                    {monster.name}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!exploring && onPrepareAction && (
            <PartyResourcesPanel
              save={save}
              controlledHeroId={controlledHeroId}
              busy={busy}
              compact
              lastFeedback={prepFeedback}
              error={prepError}
              onPrepareAction={onPrepareAction}
              companionReturnActions={companionReturnActions}
              onOpenCamp={onOpenCamp}
            />
          )}

          {currentDamage && accumulatedDamage && (
            <DamageMeter
              builds={builds}
              current={currentDamage}
              accumulated={accumulatedDamage}
            />
          )}

          {!exploring && onReturnOverview && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={onReturnOverview}
                className="rounded-full bg-[#3a2a1c] px-3 py-1 text-[11px] text-[#f3e6d0] hover:bg-[#4c3725]"
              >
                {returnLabel}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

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
  companionReturnActions,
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
  companionReturnActions?: PartyCompanionReturnActions;
  onOpenCamp?: () => void;
  prepFeedback?: string | null;
  prepError?: string | null;
}) {
  if (!shouldShowEncounterEnd(combat.status, presenting)) return null;

  const won = combat.status === "party_won";
  if (won) {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-2 z-40 flex justify-center px-2 sm:top-3 sm:px-4">
        <CampaignVictoryNotice
          chapter={chapter}
          save={save}
          combat={combat}
          builds={builds}
          presenting={presenting}
          encounterStage={encounterStage}
          exploring={Boolean(save.postCombat?.active)}
          currentDamage={currentDamage}
          accumulatedDamage={accumulatedDamage}
          onExploreDungeon={onExploreDungeon}
          onCompleteChapter={onCompleteChapter}
          onReturnOverview={onReturnOverview}
          onPrepareAction={onPrepareAction}
          companionReturnActions={companionReturnActions}
          onOpenCamp={onOpenCamp}
          prepFeedback={prepFeedback}
          prepError={prepError}
        />
      </div>
    );
  }

  const isSecondaryMimicDefeat = getProjectedPostCombatSecondaryStatus(save) === "defeated";
  const fallenMonsters = combat.combatants.filter(
    (c) => c.team === "monsters" && (c.hp <= 0 || c.conditions.includes("dead")),
  );
  const progress = journeyProgress(save);
  const attempts = isSecondaryMimicDefeat
    ? (save.postCombat?.secondaryEncounter?.attempt ?? 1)
    : encounterStage
      ? (progress?.encounterAttempts[encounterStage.encounter.id] ?? 1)
      : (save.chapterAttempts[chapter.id] ?? 1);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        isSecondaryMimicDefeat
          ? "Derrota diante do Mímico"
          : encounterStage
            ? "Derrota no encontro"
            : "Derrota no capítulo"
      }
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 p-4 phone:fixed"
    >
      <div className="max-h-full w-[min(520px,100%)] overflow-auto rounded-2xl border border-[#d4a054]/35 bg-[#1a120e]/95 p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <span className="rounded-full bg-[#c45c26]/20 px-3 py-1 text-xs font-medium text-[#f09b6c]">
            {isSecondaryMimicDefeat
              ? `Capítulo ${chapter.number} · Emboscada do Cofre`
              : `Capítulo ${chapter.number} · Piloto Local`}
          </span>
          <span className="text-xs text-[#b9a48a]">
            Rodada {combat.round} · Tentativa {attempts}
          </span>
        </div>

        <h2 className="text-2xl font-semibold text-[#d4a054]">
          {isSecondaryMimicDefeat
            ? "Derrota diante do Mímico"
            : encounterStage?.title ?? chapter.defeatResolution?.headline ?? "O grupo caiu"}
        </h2>

        <div className="mt-4 space-y-2 rounded-xl border border-[#8a2a1c]/50 bg-[#241310] p-4 text-sm text-[#e6d7be]">
          {(isSecondaryMimicDefeat
            ? [
                "O Mímico do Cofre do Pedágio derrubou o grupo na Casa de Pedágio. O Capitão Orc continua derrotado; recomece a partir do momento anterior à abertura do cofre.",
              ]
            : encounterStage
              ? [encounterStage.defeatText]
              : chapter.defeatResolution?.prose ?? []
          ).map((line, index) => (
            <p key={index} className="leading-6">
              {line}
            </p>
          ))}
          <p className="pt-1 text-xs text-[#e08a7a]">
            {isSecondaryMimicDefeat
              ? "Derrota no checkpoint do Mímico: nenhuma recompensa do cofre foi concedida."
              : "Derrota no checkpoint: nenhum benefício ou recompensa foi concedido."}
          </p>
        </div>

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

        <div className="mt-4">
          <DamageMeter
            builds={builds}
            current={currentDamage}
            accumulated={accumulatedDamage}
          />
        </div>

        <div className="mt-5 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onRestartCheckpoint}
            className="rounded-full bg-[#c45c26] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d46b2c]"
          >
            {isSecondaryMimicDefeat ? "Tentar novamente (Mímico)" : "Recomeçar do checkpoint"}
          </button>
          {!isSecondaryMimicDefeat && encounterStage && "optional" in encounterStage && encounterStage.optional && onSkipOptional && (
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
