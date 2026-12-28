"use client";

import { useMemo, useState } from "react";
import { ArenaClient } from "@/components/ArenaClient";
import { InteractiveRollPrompt } from "@/components/arena/InteractiveRollPrompt";
import { isPlayerControlledStoryCombatant } from "@/lib/campaign/companions";
import {
  computeCampRiskProfile,
  orderDynamicCampChoices,
  previewDynamicCampRest,
  type DynamicCampPlanConfig,
  type DynamicCampState,
} from "@/lib/campaign/dynamic-camp";
import {
  getChapterCampContext,
  getDynamicCampEventById,
  resolveDynamicCampSceneImageUrl,
} from "@/lib/campaign/dynamic-camp-catalog";
import type { GrimoireSyncPreview } from "@/lib/campaign/grimoire-sync";
import {
  canHeroActConsciously,
  createInitialJourneyClock,
  formatJourneyClockPt,
} from "@/lib/campaign/journey-resources";
import {
  canPreparePartyOutOfCombat,
  type OutOfCombatActionInput,
} from "@/lib/campaign/out-of-combat";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import { currentActor } from "@/lib/rules/combat/engine";
import {
  hasBlockingPendingRolls,
  isInitiativePending,
  type PendingRollRequest,
} from "@/lib/rules/interactive-rolls";
import type { CombatAction, CombatState } from "@/lib/rules/types";
import type { ViewerVisionProjection } from "@/lib/rules/vision";
import { PartyResourcesPanel, type PartyCompanionReturnActions } from "./PartyResourcesPanel";

export interface DynamicCampPanelProps {
  mode: "solo" | "coop";
  save: CampaignSaveV1;
  camp: DynamicCampState;
  you?: string | null;
  controlledHeroId?: string | null;
  canLead?: boolean;
  busy?: boolean;
  error?: string | null;
  prepFeedback?: string | null;
  /** Em Co-op, visão projetada do servidor para combate noturno. */
  externalCombatVision?: ViewerVisionProjection | null;
  /** Em Solo, projeção local da visão de combate noturno. */
  localCombatVision?: ViewerVisionProjection | null;
  localDisplayedNightCombat?: CombatState | null;
  currentActorHidden?: boolean;
  onUpdatePlan: (patch: Partial<DynamicCampPlanConfig>) => void;
  onToggleReady?: (ready: boolean) => void;
  onConfirmNight: () => void;
  onWatchCheck: (heroId: string, skillId: "listen" | "spot") => void;
  onChooseResolution: (choiceId: string, heroId: string) => void;
  onResolveCampRoll?: (req: PendingRollRequest) => void;
  onExpireCampRolls?: () => void;
  onNightCombatAction: (action: CombatAction) => void;
  onRetryNightCombat: () => void;
  onAcceptDefeat?: () => void;
  onResumeRest: () => void;
  onCloseCamp: () => void;
  onPrepareAction?: (action: OutOfCombatActionInput) => void;
  companionReturnActions?: PartyCompanionReturnActions;
  grimoireSyncPreviews?: Record<string, GrimoireSyncPreview>;
  onSyncGrimoire?: (heroId: string, expectedSourceRevision: number) => void;
  onRefreshGrimoirePreview?: () => void;
}

export function DynamicCampPanel({
  mode,
  save,
  camp,
  you = null,
  controlledHeroId = null,
  canLead = true,
  busy = false,
  error = null,
  prepFeedback = null,
  externalCombatVision = null,
  localCombatVision = null,
  localDisplayedNightCombat = null,
  currentActorHidden = false,
  onUpdatePlan,
  onToggleReady,
  onConfirmNight,
  onWatchCheck,
  onChooseResolution,
  onResolveCampRoll,
  onExpireCampRolls,
  onNightCombatAction,
  onRetryNightCombat,
  onAcceptDefeat,
  onResumeRest,
  onCloseCamp,
  onPrepareAction,
  companionReturnActions,
  grimoireSyncPreviews,
  onSyncGrimoire,
  onRefreshGrimoirePreview,
}: DynamicCampPanelProps) {
  const consciousParty = useMemo(
    () => save.party.filter((h) => canHeroActConsciously(h, save.partyVitals?.[h.id])),
    [save.party, save.partyVitals],
  );
  const consciousWatchIds = useMemo(
    () =>
      camp.plan.watchHeroIds.filter((id) => consciousParty.some((h) => h.id === id)),
    [camp.plan.watchHeroIds, consciousParty],
  );
  const [selectedHeroId, setSelectedHeroId] = useState<string>(
    () => controlledHeroId ?? consciousWatchIds[0] ?? consciousParty[0]?.id ?? save.party[0]?.id ?? "",
  );
  const [accessibleCue, setAccessibleCue] = useState(false);

  const chapterCtx = useMemo(() => getChapterCampContext(camp.chapterId), [camp.chapterId]);
  const risk = useMemo(
    () =>
      computeCampRiskProfile(
        camp.safetyTier,
        camp.plan,
        save.settings?.difficulty ?? "adventurer",
      ),
    [camp.safetyTier, camp.plan, save.settings?.difficulty],
  );
  const restPreview = useMemo(() => previewDynamicCampRest(save), [save]);
  const clock = save.journeyClock ?? createInitialJourneyClock();
  const revealedEvent = camp.revealedEventId
    ? getDynamicCampEventById(camp.revealedEventId)
    : undefined;
  const orderedChoices = useMemo(
    () =>
      revealedEvent ? orderDynamicCampChoices(revealedEvent.choices, camp.campInstanceId) : [],
    [revealedEvent, camp.campInstanceId],
  );
  const canPrepareNow = useMemo(() => canPreparePartyOutOfCombat(save), [save]);

  const effectiveHeroId = useMemo(() => {
    if (mode === "coop" && controlledHeroId) return controlledHeroId;
    if (consciousParty.some((h) => h.id === selectedHeroId)) return selectedHeroId;
    return consciousParty[0]?.id ?? "";
  }, [mode, controlledHeroId, consciousParty, selectedHeroId]);

  const effectiveWatcherId = useMemo(() => {
    if (mode === "coop" && controlledHeroId) return controlledHeroId;
    if (consciousWatchIds.includes(selectedHeroId)) return selectedHeroId;
    return consciousWatchIds[0] ?? "";
  }, [mode, controlledHeroId, consciousWatchIds, selectedHeroId]);

  // Fase: Combate tático noturno real no tabuleiro 3D
  if (camp.phase === "event_combat" && camp.nightCombat) {
    const displayed = localDisplayedNightCombat ?? camp.nightCombat;
    const vision = mode === "coop" ? externalCombatVision : localCombatVision;
    const lost = camp.nightCombat.status === "party_lost";
    const initiativePending = isInitiativePending(displayed);
    const hiddenTurn = currentActorHidden || (displayed.status === "active" &&
      (displayed.turnIndex < 0 || displayed.turnIndex >= displayed.initiative.length));
    const unit = displayed.pendingAoo
      ? displayed.combatants.find((c) => c.id === displayed.pendingAoo!.reactorId)
      : displayed.status === "active" && displayed.initiative.length > 0 && !initiativePending && !hiddenTurn
        ? currentActor(displayed)
        : undefined;

    return (
      <div className="relative h-full w-full">
        {error && (
          <div className="fixed bottom-28 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-[#e08a7a]/50 bg-[#2a1210]/95 px-4 py-1.5 text-xs text-[#f3d4ce] shadow-xl">
            {error}
          </div>
        )}
        <ArenaClient
          key={`dcamp-${camp.campInstanceId}-${camp.nightCheckpoint?.attempt ?? 1}`}
          sheetContext={mode === "coop" ? "arena-coop" : "story-combat"}
          title={revealedEvent?.titlePt ?? "Emboscada noturna"}
          combat={displayed}
          vision={vision}
          currentActorHidden={hiddenTurn}
          builds={save.party}
          stage={1}
          scenePreset="camp-night"
          you={you ?? undefined}
          canControl={(id) =>
            (!busy || hasBlockingPendingRolls(camp.nightCombat!)) &&
            isPlayerControlledStoryCombatant(
              camp.nightCombat!,
              save.party,
              id,
              mode === "coop" ? (you ?? undefined) : undefined,
            )
          }
          busy={busy}
          onAction={onNightCombatAction}
          onExpirePendingRolls={onExpireCampRolls}
          canEditBuild={() => false}
          accessibleTargets
          shell={{
            exitLabel: lost ? "Aceitar derrota" : "Acampamento",
            onExit: lost && onAcceptDefeat ? onAcceptDefeat : () => {},
            stageLabel: `Acampamento · ${camp.locationLabelPt}`,
            badge: "Emboscada Noturna · Recursos Reais",
          }}
          topBanner={
            <div className="rounded-full border border-[#d4a054]/40 bg-[#1a120e]/90 px-4 py-1.5 text-xs text-[#f3e6d0] shadow-lg backdrop-blur-sm">
              <span className="font-semibold text-[#f0c36a]">
                {revealedEvent?.titlePt ?? "Ataque Noturno"}
              </span>{" "}
              ·{" "}
              <span>
                {hiddenTurn ? "Turno não visível" : initiativePending ? "Rolando iniciativa" : unit ? `Vez de ${unit.name}` : lost ? "Grupo derrotado" : "Concluído"}
              </span>
            </div>
          }
          renderEndOverlay={({ combat, presenting }) =>
            presenting || combat.status !== "party_lost" ? null : (
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Derrota na emboscada noturna"
                className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
              >
                <div className="w-[min(460px,100%)] space-y-4 rounded-2xl border border-[#8a2a1c]/60 bg-[#1a120e] p-5 text-sm text-[#e6d7be] shadow-2xl">
                  <h2 className="text-xl font-semibold text-[#f09b6c]">
                    O acampamento foi superado
                  </h2>
                  <p className="text-xs leading-6">
                    Nenhum benefício de descanso ou recompensa foi concedido. Você pode recomeçar a
                    emboscada a partir do checkpoint pré-luta (mesmos PV e espaços) ou encerrar
                    aceitando a derrota (preservando mortes, PV, espaços, consumíveis e Dino reais).
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {canLead && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={onRetryNightCombat}
                        className="rounded-full bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d46b2c]"
                      >
                        Recomeçar emboscada
                      </button>
                    )}
                    {canLead && onAcceptDefeat && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={onAcceptDefeat}
                        className="rounded-full border border-[#e08a7a]/50 bg-[#2a1210] px-4 py-2 text-xs text-[#fecaca]"
                      >
                        Aceitar derrota e encerrar
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          }
        />
      </div>
    );
  }

  const isMyReady = Boolean(you && camp.readyUserIds.includes(you));

  return (
    <main
      aria-label="Acampamento dinâmico de Valdória"
      className="mx-auto max-w-4xl space-y-4 px-3 py-6 text-[#e6d7be] sm:px-6 sm:py-8"
    >
      {/* Cabeçalho com relógio e imagem realista do local */}
      <article className="overflow-hidden rounded-3xl border border-[#d4a054]/35 bg-[#1b130e] shadow-2xl">
        <div className="relative aspect-[21/9] w-full bg-[#120d0a]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={resolveDynamicCampSceneImageUrl(camp, revealedEvent)}
            alt={revealedEvent?.titlePt ?? camp.locationLabelPt}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1b130e] via-[#1b130e]/35 to-transparent" />
          <div className="absolute bottom-3 left-4 right-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#f0c36a]">
                Acampamento · {camp.locationLabelPt}
              </p>
              <h1 className="text-xl font-semibold text-[#f3e6d0] sm:text-2xl">
                {camp.phase === "planning"
                  ? "Planejar vigília e repouso"
                  : revealedEvent?.titlePt ?? "Noite em Valdória"}
              </h1>
            </div>
            <span
              data-testid="camp-clock"
              className="rounded-full border border-[#d4a054]/50 bg-[#140f0c]/90 px-3 py-1 text-xs font-semibold text-[#f0c36a] backdrop-blur-sm"
            >
              ⏱ {formatJourneyClockPt(clock)}
            </span>
          </div>
        </div>

        <div className="space-y-4 p-4 sm:p-6">
          {(camp.pendingRoll || (camp.resolvedRolls && camp.resolvedRolls.length > 0)) && (
            <InteractiveRollPrompt
              standalonePending={camp.pendingRoll ? [camp.pendingRoll] : []}
              standaloneRecentResolved={camp.resolvedRolls ?? []}
              canResolveRequest={(req) =>
                mode === "solo"
                  ? true
                  : Boolean(
                      (you && req.authorizedOwnerUserId === you) ||
                        (controlledHeroId && req.actorId === controlledHeroId),
                    )
              }
              onResolveRoll={(req) => onResolveCampRoll?.(req)}
              onTimeoutCheck={onExpireCampRolls}
              busy={busy}
            />
          )}
          {error && (
            <p role="alert" className="rounded-xl bg-[#5c2017] px-4 py-2.5 text-xs text-[#f9d5c8]">
              {error}
            </p>
          )}

          {/* FASE 1: PLANEJAMENTO */}
          {camp.phase === "planning" && (
            <div className="space-y-4">
              {/* Risco qualitativo + recuo seguro */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#3a2a1c] bg-[#140f0c] p-3.5 text-xs">
                <div className="space-y-1">
                  <p className="font-semibold text-[#f3e6d0]">
                    Risco noturno estimado:{" "}
                    <span className="text-[#f0c36a]">{risk.qualitativeRiskPt}</span>{" "}
                    <span className="text-[#9e8a73]">({risk.tierLabelPt})</span>
                  </p>
                  <ul className="space-y-0.5 text-[11px] text-[#b9a48a]">
                    {risk.factorsPt.map((f, i) => (
                      <li key={i}>• {f}</li>
                    ))}
                  </ul>
                </div>
                {canLead && chapterCtx.retreatOption && !camp.plan.retreatedToSafety && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onUpdatePlan({ retreatedToSafety: true })}
                    className="rounded-full border border-[#d4a054]/50 bg-[#261a11] px-3.5 py-1.5 text-xs font-semibold text-[#f0c36a] hover:border-[#f0c36a] disabled:opacity-50"
                  >
                    ↩ {chapterCtx.retreatOption.labelPt}
                  </button>
                )}
              </div>

              {/* Controles de planejamento */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2 rounded-2xl border border-[#3a2a1c] bg-[#140f0c] p-3.5 text-xs">
                  <p className="font-semibold text-[#d4a054]">Duração e abrigo (D&D 3.5)</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy || !canLead}
                      onClick={() => onUpdatePlan({ mode: "night-8h" })}
                      className={`rounded-xl border px-3 py-1.5 font-medium ${
                        camp.plan.mode === "night-8h"
                          ? "border-[#c45c26] bg-[#361e12] text-white"
                          : "border-[#3a2a1c] bg-[#1a120e] text-[#c9b79f]"
                      }`}
                    >
                      Noite normal (8h · 1 PV/nv)
                    </button>
                    <button
                      type="button"
                      disabled={busy || !canLead}
                      onClick={() => onUpdatePlan({ mode: "bed-rest-24h" })}
                      className={`rounded-xl border px-3 py-1.5 font-medium ${
                        camp.plan.mode === "bed-rest-24h"
                          ? "border-[#c45c26] bg-[#361e12] text-white"
                          : "border-[#3a2a1c] bg-[#1a120e] text-[#c9b79f]"
                      }`}
                    >
                      Repouso completo (24h · 2 PV/nv)
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <label htmlFor="dcamp-campfire-lit" className="flex items-center gap-1.5 text-[11px]">
                      <input
                        id="dcamp-campfire-lit"
                        name="campfireLit"
                        type="checkbox"
                        disabled={busy || !canLead}
                        checked={camp.plan.campfireLit}
                        onChange={(e) => onUpdatePlan({ campfireLit: e.target.checked })}
                      />
                      Fogueira acesa
                    </label>
                    <label htmlFor="dcamp-spell-prep" className="flex items-center gap-1.5 text-[11px]">
                      <input
                        id="dcamp-spell-prep"
                        name="includeSpellPreparation"
                        type="checkbox"
                        disabled={busy || !canLead}
                        checked={camp.plan.includeSpellPreparation}
                        onChange={(e) =>
                          onUpdatePlan({ includeSpellPreparation: e.target.checked })
                        }
                      />
                      Incluir 1h de preparo / oração
                    </label>
                  </div>
                </div>

                <div className="space-y-2 rounded-2xl border border-[#3a2a1c] bg-[#140f0c] p-3.5 text-xs">
                  <p className="font-semibold text-[#d4a054]">Turnos de vigília e cuidados</p>
                  <div className="flex flex-wrap gap-1.5">
                    {save.party.map((hero) => {
                      const conscious = canHeroActConsciously(hero, save.partyVitals?.[hero.id]);
                      const isHealer = camp.plan.longTermCareHealerId === hero.id;
                      const onWatch = conscious && !isHealer && camp.plan.watchHeroIds.includes(hero.id);
                      const v = save.partyVitals?.[hero.id];
                      const dead = Boolean(v && (v.currentHp <= -10 || v.conditions.includes("dead")));
                      return (
                        <button
                          key={hero.id}
                          type="button"
                          disabled={busy || !canLead || !conscious || isHealer || Boolean(camp.pendingRoll)}
                          onClick={() => {
                            const next = onWatch
                              ? camp.plan.watchHeroIds.filter((id) => id !== hero.id)
                              : [...camp.plan.watchHeroIds, hero.id];
                            onUpdatePlan({ watchHeroIds: next });
                          }}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium disabled:opacity-45 ${
                            onWatch
                              ? "border-[#d4a054] bg-[#2e2012] text-[#f0c36a]"
                              : "border-[#3a2a1c] bg-[#1a120e] text-[#9e8a73]"
                          }`}
                        >
                          {!conscious
                            ? dead
                              ? `☠ Morto: ${hero.name}`
                              : `💤 Incapacitado: ${hero.name}`
                            : isHealer
                              ? `✚ Cuidados: ${hero.name}`
                              : onWatch
                                ? `👁 Vigia: ${hero.name}`
                                : `💤 Dorme: ${hero.name}`}
                        </button>
                      );
                    })}
                  </div>
                  <label htmlFor="dcamp-long-term-care" className="block pt-1 text-[11px] text-[#b9a48a]">
                    Cuidados Prolongados (Cura CD 15 · dobra PV de aliados; atividade leve):
                    <select
                      id="dcamp-long-term-care"
                      name="longTermCareHealerId"
                      aria-label="Curandeiro de Cuidados Prolongados"
                      disabled={busy || !canLead || Boolean(camp.pendingRoll)}
                      value={camp.plan.longTermCareHealerId ?? ""}
                      onChange={(e) =>
                        onUpdatePlan({ longTermCareHealerId: e.target.value || null })
                      }
                      className="mt-1 w-full rounded border border-[#3a2a1c] bg-[#1a120e] px-2 py-1 text-xs text-[#f3e6d0]"
                    >
                      <option value="">Nenhum</option>
                      {consciousParty.map((hero) => (
                        <option key={hero.id} value={hero.id}>
                          {hero.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              {/* Prévia honesta do descanso D&D 3.5 */}
              {restPreview && (
                <div className="space-y-2 rounded-2xl border border-emerald-700/35 bg-emerald-950/15 p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-emerald-200">
                      Prévia do descanso (se ininterrupto): {Math.round(restPreview.totalMinutes / 60)}h
                    </p>
                    <span className="text-[11px] text-[#cbb699]">
                      {restPreview.clockBeforeLabel} → {restPreview.clockAfterLabel}
                    </span>
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {restPreview.heroes.map((h) => (
                      <div
                        key={h.heroId}
                        className="rounded-xl border border-[#3a2a1c] bg-[#140f0c]/90 px-2.5 py-2 text-[11px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#f3e6d0]">{h.name}</span>
                          <span className="font-mono text-[#9de6b1]">
                            {h.hpBefore} → {h.hpAfter}/{h.maxHp} PV
                            {h.hpHealed > 0 ? ` (+${h.hpHealed})` : ""}
                          </span>
                        </div>
                        {h.blockedHealingReason && (
                          <p className="mt-0.5 text-[10px] text-[#fecaca]">
                            {h.blockedHealingReason}
                          </p>
                        )}
                        {h.divineStatus && (
                          <p className="mt-0.5 text-[10px] text-[#d4a054]">
                            Divino: {h.divineStatus}
                          </p>
                        )}
                        {h.arcaneStatus && (
                          <p className="mt-0.5 text-[10px] text-[#93c5fd]">
                            Arcano: {h.arcaneStatus}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                  {restPreview.warnings.map((w, idx) => (
                    <p key={idx} className="text-[11px] text-[#fecaca]">
                      ⚠ {w}
                    </p>
                  ))}
                </div>
              )}

              {/* Prontidão Co-op + CTA principal */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  {mode === "coop" && onToggleReady && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onToggleReady(!isMyReady)}
                      className={`rounded-full border px-4 py-2 text-xs font-semibold ${
                        isMyReady
                          ? "border-emerald-500 bg-emerald-950/60 text-emerald-200"
                          : "border-[#d4a054]/50 bg-[#221812] text-[#f0c36a]"
                      }`}
                    >
                      {isMyReady ? "✓ Pronto para acampar" : "Confirmar minha prontidão"}
                    </button>
                  )}
                  {canLead && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onConfirmNight}
                      className="rounded-full bg-[#c45c26] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d46b2c] disabled:opacity-50"
                    >
                      Iniciar noite e vigília
                    </button>
                  )}
                </div>
                {canLead && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onCloseCamp}
                    className="rounded-full border border-[#57402a] bg-[#221812] px-4 py-2 text-xs text-[#d4a054]"
                  >
                    Seguir missão sem acampar
                  </button>
                )}
              </div>
            </div>
          )}

          {/* FASE 2: NOITE TRANQUILA RESOLVIDA */}
          {(camp.phase === "quiet_resolved" || camp.phase === "completed_summary") && (
            <div className="space-y-4">
              <p className="rounded-2xl border border-emerald-700/45 bg-emerald-950/25 p-4 text-sm leading-6 text-emerald-100">
                {camp.restSummaryPt ?? camp.lastFeedbackPt}
              </p>
              {canLead && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onCloseCamp}
                  className="rounded-full bg-[#c45c26] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d46b2c]"
                >
                  Levantar acampamento e seguir missão →
                </button>
              )}
            </div>
          )}

          {/* FASE 3: SINAL NOTURNO / INTERRUPÇÃO */}
          {camp.phase === "event_cue" && revealedEvent && (
            <div className="space-y-4">
              <div className="space-y-2 rounded-2xl border border-[#d4a054]/45 bg-[#241810] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-[#4a2815] px-2.5 py-0.5 text-[11px] font-semibold text-[#f0c36a]">
                    Noite interrompida após {Math.round((camp.interruptAfterMinutes ?? 180) / 60)}h · Sem recuperação prematura
                  </span>
                  <button
                    type="button"
                    onClick={() => setAccessibleCue((v) => !v)}
                    className="rounded border border-[#57402a] px-2 py-0.5 text-[10px] text-[#cbb699]"
                  >
                    {accessibleCue ? "Ocultar legenda CC" : "Legenda sensorial CC"}
                  </button>
                </div>
                <p className="text-sm leading-6 text-[#f3e6d0]">{revealedEvent.signalPromptPt}</p>
                {accessibleCue && (
                  <p className="text-xs italic text-[#f0c36a]">
                    Sinal acessível: {revealedEvent.accessibleCuePt}
                  </p>
                )}
              </div>

              {/* Teste de Percepção dos vigias (para ameaças antes da decisão) */}
              {revealedEvent.kind === "threat" &&
                !camp.watchCheck &&
                !camp.pendingRoll &&
                consciousWatchIds.length > 0 && (
                  <div className="space-y-2 rounded-2xl border border-[#3a2a1c] bg-[#140f0c] p-3.5 text-xs">
                    <p className="font-semibold text-[#d4a054]">
                      Percepção da vigília (Ouvir ou Observar contra aproximação)
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {mode === "solo" && consciousWatchIds.length > 1 && (
                        <select
                          id="dcamp-watch-hero"
                          name="watchHeroId"
                          aria-label="Vigia para testar percepção"
                          value={effectiveWatcherId}
                          onChange={(e) => setSelectedHeroId(e.target.value)}
                          className="rounded border border-[#57402a] bg-[#1a120e] px-2 py-1 text-xs text-[#f3e6d0]"
                        >
                          {consciousWatchIds.map((hid) => {
                            const h = save.party.find((p) => p.id === hid);
                            return (
                              <option key={hid} value={hid}>
                                {h?.name ?? hid}
                              </option>
                            );
                          })}
                        </select>
                      )}
                      <button
                        type="button"
                        disabled={busy || !effectiveWatcherId}
                        onClick={() => onWatchCheck(effectiveWatcherId, "listen")}
                        className="rounded-xl border border-[#d4a054]/50 bg-[#261a11] px-3 py-1.5 font-semibold text-[#f0c36a] disabled:opacity-50"
                      >
                        👂 Testar Ouvir
                      </button>
                      <button
                        type="button"
                        disabled={busy || !effectiveWatcherId}
                        onClick={() => onWatchCheck(effectiveWatcherId, "spot")}
                        className="rounded-xl border border-[#d4a054]/50 bg-[#261a11] px-3 py-1.5 font-semibold text-[#f0c36a] disabled:opacity-50"
                      >
                        👁 Testar Observar
                      </button>
                    </div>
                  </div>
                )}

              {camp.watchCheck && (
                <p
                  role="status"
                  className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                    camp.watchCheck.detected
                      ? "border-emerald-700/50 bg-emerald-950/30 text-emerald-200"
                      : "border-[#8a2a1c]/60 bg-[#2a1210] text-[#fecaca]"
                  }`}
                >
                  {camp.watchCheck.summaryPt}
                </p>
              )}

              {/* Escolhas / alternativas do encontro noturno (ordem embaralhada por ocorrência persistida) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#d4a054]">
                    Como o grupo reage?
                  </p>
                  {mode === "solo" && consciousParty.length > 1 && (
                    <label htmlFor="dcamp-choice-hero" className="flex items-center gap-1.5 text-xs text-[#b9a48a]">
                      Herói responsável:
                      <select
                        id="dcamp-choice-hero"
                        name="choiceHeroId"
                        aria-label="Herói para resolver o evento noturno"
                        value={effectiveHeroId}
                        onChange={(e) => setSelectedHeroId(e.target.value)}
                        className="rounded border border-[#57402a] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                      >
                        {consciousParty.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {orderedChoices.map((choice) => (
                    <button
                      key={choice.id}
                      type="button"
                      disabled={busy || Boolean(camp.pendingRoll) || !effectiveHeroId}
                      onClick={() => onChooseResolution(choice.id, effectiveHeroId)}
                      className="rounded-2xl border border-[#d4a054]/40 bg-[#140f0c] p-3.5 text-left transition hover:border-[#c45c26] hover:bg-[#221710] disabled:opacity-50"
                    >
                      <span className="block text-sm font-semibold text-[#f3e6d0]">
                        {choice.labelPt}
                      </span>
                      <span className="mt-1 block text-xs leading-5 text-[#b9a48a]">
                        {choice.descriptionPt}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* FASE 4: APÓS EVENTO NOTURNO (RETOMAR DESCANSO OU SEGUIR) */}
          {camp.phase === "post_event" && (
            <div className="space-y-4">
              <p className="rounded-2xl border border-[#d4a054]/40 bg-[#221812] p-4 text-sm leading-6 text-[#f3e6d0]">
                {camp.lastFeedbackPt}
              </p>
              <div className="flex flex-wrap gap-2.5">
                {canLead && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onResumeRest}
                    className="rounded-full bg-[#c45c26] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d46b2c]"
                  >
                    Retomar descanso restante (efetivar 8h)
                  </button>
                )}
                {canLead && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onCloseCamp}
                    className="rounded-full border border-[#d4a054]/45 bg-[#221812] px-4 py-2 text-xs font-semibold text-[#f0c36a]"
                  >
                    Levantar acampamento agora
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </article>

      {/* Painel de recursos e preparação do grupo (preparação ativa somente quando permitida pela máquina de estados) */}
      <PartyResourcesPanel
        save={save}
        controlledHeroId={mode === "coop" ? controlledHeroId : null}
        busy={busy}
        lastFeedback={prepFeedback}
        error={error}
        onPrepareAction={canPrepareNow ? onPrepareAction : undefined}
        companionReturnActions={canPrepareNow ? companionReturnActions : undefined}
        grimoireSyncPreviews={grimoireSyncPreviews}
        onSyncGrimoire={onSyncGrimoire}
        onRefreshGrimoirePreview={onRefreshGrimoirePreview}
      />
    </main>
  );
}
