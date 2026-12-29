"use client";

import { useMemo, useState } from "react";
import { CompendiumModalScope, useCompendium } from "@/components/compendium/CompendiumContext";
import { CharacterSheet } from "@/components/sheet/CharacterSheet";
import {
  evaluateStoryDeadCompanionReturn,
  getEffectiveStoryCompanionReturnState,
  type StoryDeadCompanionEvaluation,
} from "@/lib/campaign/companion-return";
import type { GrimoireSyncPreview } from "@/lib/campaign/grimoire-sync";
import {
  createInitialJourneyClock,
  formatJourneyClockPt,
} from "@/lib/campaign/journey-resources";
import {
  buildPartyResourceStatusViews,
  canPreparePartyOutOfCombat,
  describePartyReadinessSummary,
  listHeroOutOfCombatOptions,
  type OutOfCombatActionInput,
  type OutOfCombatMassSelection,
  type OutOfCombatTargetSummary,
} from "@/lib/campaign/out-of-combat";
import type { CampaignSaveV1 } from "@/lib/campaign/types";
import {
  ENERGY_PROTECTION_LABEL_PT,
  ENERGY_PROTECTION_TYPES,
} from "@/lib/rules/spells/p1a-rules";
import type { P5ResurrectionSpellId } from "@/lib/rules/spells/p5-resurrection";
import type { Ability, EnergyProtectionType } from "@/lib/rules/types";
import {
  CompanionReturnModal,
  type ClericResurrectSubmitPayload,
  type DruidRitualSubmitPayload,
  type LegacyValidationSubmitPayload,
  type SanctuaryBuyDiamondPayload,
  type TempleServiceSubmitPayload,
} from "./CompanionReturnModal";
import { DeadCompanionCard } from "./DeadCompanionCard";

function validMassCureIds(selection: OutOfCombatMassSelection, ids: string[], eligible: string[]) {
  const valid: string[]=[];
  for (const id of ids) {
    if (valid.length>=selection.maxTargets || !eligible.includes(id) || valid.includes(id)) continue;
    if (valid.every(old=>selection.compatibleTargetIdsById[id]?.includes(old))) valid.push(id);
  }
  return valid;
}

function MassCureTargetPicker({selection,eligible,targets,selected,onChange,disabled,label}:{
  selection:OutOfCombatMassSelection; eligible:string[];targets:OutOfCombatTargetSummary[];
  selected:string[];onChange:(ids:string[])=>void;disabled:boolean;label:string;
}) {
  return <div role="group" aria-label={`Alvos de ${label}`} className="w-full min-w-0 space-y-1 rounded border border-[#57402a] p-2">
    <p className="text-xs text-[#cbb699]">Selecione os aliados · {selected.length}/{selection.maxTargets}</p>
    <div className="flex flex-wrap gap-1.5">
      {targets.filter(t=>eligible.includes(t.id)).map(t=>{
        const chosen=selected.includes(t.id);
        const incompatible=!chosen&&(selected.length>=selection.maxTargets||selected.some(id=>!selection.compatibleTargetIdsById[t.id]?.includes(id)));
        return <button key={t.id} type="button" aria-pressed={chosen} disabled={disabled||incompatible}
          onClick={()=>onChange(chosen?selected.filter(id=>id!==t.id):[...selected,t.id])}
          className={`min-w-0 max-w-full whitespace-normal rounded-lg border px-2 py-1 text-left text-xs disabled:opacity-50 ${chosen?"border-emerald-500 bg-emerald-950 text-emerald-100":"border-[#57402a] bg-[#140f0c] text-[#f3e6d0]"}`}>
          <span aria-hidden="true" className="mr-1 font-bold">{chosen?"✓":"○"}</span>
          {t.name} ({t.hp}/{t.maxHp} PV)
        </button>;
      })}
    </div>
    <p className="text-[11px] text-[#9e8a73]">Uma conjuração para os selecionados. Respeita alcance e distância entre alvos.</p>
  </div>;
}

const CONDITION_PT: Record<string, string> = {
  dead: "Morto",
  dying: "Moribundo",
  stable: "Estável",
  disabled: "Incapacitado",
  unconscious: "Inconsciente",
  fatigued: "Fadigado",
  exhausted: "Exausto",
  shaken: "Abalado",
  blinded: "Cego",
  deafened: "Surdo",
  paralyzed: "Paralisado",
  petrified: "Petrificado",
  diseased: "Doente",
  entangled: "Enredado",
  staggered: "Cambaleante",
  sleeping: "Dormindo",
};

const ABILITY_PT: Record<Ability, string> = {
  str: "Força",
  dex: "Destreza",
  con: "Constituição",
  int: "Inteligência",
  wis: "Sabedoria",
  cha: "Carisma",
};

export interface PartyCompanionReturnActions {
  /** Em Co-op, identifica o usuário logado para checagens de ownership/consentimento/prontidão. */
  currentUserId?: string | null;
  /** Em Co-op, lista os userIds dos outros participantes online (além do usuário atual). */
  onlineOtherUserIds?: string[];
  onValidateLegacyDeath: (payload: LegacyValidationSubmitPayload) => void;
  onCastClericResurrection: (payload: ClericResurrectSubmitPayload) => void;
  onGrantCoopConsent?: (companionId: string, spellId: P5ResurrectionSpellId) => void;
  onMarkCoopClockReady?: (
    companionId: string,
    actionKind: "druid-ritual-24h" | "temple-travel",
  ) => void;
  onExecuteTempleService: (payload: TempleServiceSubmitPayload) => void;
  onBuySanctuaryDiamond: (payload: SanctuaryBuyDiamondPayload) => void;
  onExecuteDruidRitual: (payload: DruidRitualSubmitPayload) => void;
}

export interface PartyResourcesPanelProps {
  save: CampaignSaveV1;
  /** Em Co-op, restringe ações de gasto apenas ao herói do jogador local. */
  controlledHeroId?: string | null;
  busy?: boolean;
  /** Modo compacto (ex.: barra inferior pós-combate ou overlay 390px). */
  compact?: boolean;
  /** Mensagem da última ação de preparação executada. */
  lastFeedback?: string | null;
  /** Erro recente de preparação. */
  error?: string | null;
  /** Callback autoritativo (Solo local ou Co-op `prepare-action`). */
  onPrepareAction?: (action: OutOfCombatActionInput) => void;
  /** Callbacks autoritativos para retorno legal de companheiro morto (Solo ou Co-op). */
  companionReturnActions?: PartyCompanionReturnActions;
  /** Prévias de sincronização explícita de preparo da ficha global indexadas por heroId. */
  grimoireSyncPreviews?: Record<string, GrimoireSyncPreview>;
  /** Callback autoritativo para aplicar explicitamente o preparo da ficha global (Solo ou Co-op `sync-grimoire`). */
  onSyncGrimoire?: (heroId: string, expectedSourceRevision: number) => void;
  /** Callback opcional para recarregar fichas globais ao abrir o modal de diff. */
  onRefreshGrimoirePreview?: () => void;
  /** CTA opcional para abrir planejamento de acampamento/descanso (Fatias C/D). */
  onOpenCamp?: () => void;
  campActionLabel?: string;
  campDisabledReason?: string | null;
}

export function PartyResourcesPanel({
  save,
  controlledHeroId = null,
  busy = false,
  compact = false,
  lastFeedback = null,
  error = null,
  onPrepareAction,
  companionReturnActions,
  grimoireSyncPreviews,
  onSyncGrimoire,
  onRefreshGrimoirePreview,
  onOpenCamp,
  campActionLabel = "Acampar e descansar",
  campDisabledReason = null,
}: PartyResourcesPanelProps) {
  const { isOpen: compendiumOpen } = useCompendium();
  const [prepOpen, setPrepOpen] = useState(false);
  const [sheetHeroId, setSheetHeroId] = useState<string | null>(null);
  const [syncModalHeroId, setSyncModalHeroId] = useState<string | null>(null);
  const [returnModalCompanionId, setReturnModalCompanionId] = useState<string | null>(null);
  const [selectedHeroId, setSelectedHeroId] = useState<string>(
    () => controlledHeroId ?? save.party[0]?.id ?? "",
  );
  const [selectedTargets, setSelectedTargets] = useState<Record<string, string>>({});
  const [massTargets,setMassTargets]=useState<Record<string,string[]>>({});
  const [showAllConversions,setShowAllConversions]=useState(false);
  const [vestmentTarget, setVestmentTarget] = useState<"armor" | "shield">("armor");
  const [energyType, setEnergyType] = useState<EnergyProtectionType>("fire");
  const [restorationAbility, setRestorationAbility] = useState<Ability>("str");
  const [pendingConfirm, setPendingConfirm] = useState<{
    label: string;
    costLabel: string;
    action: OutOfCombatActionInput;
    revision?: number;
  } | null>(null);

  const clock = save.journeyClock ?? createInitialJourneyClock();
  const clockLabel = formatJourneyClockPt(clock);
  const heroViews = useMemo(() => buildPartyResourceStatusViews(save), [save]);
  const readiness = useMemo(() => describePartyReadinessSummary(save), [save]);
  const canPrep = Boolean(onPrepareAction && canPreparePartyOutOfCombat(save));

  const effectiveActorId = useMemo(() => {
    if (controlledHeroId && save.party.some((h) => h.id === controlledHeroId)) {
      return controlledHeroId;
    }
    if (save.party.some((h) => h.id === selectedHeroId)) {
      return selectedHeroId;
    }
    return save.party[0]?.id ?? "";
  }, [controlledHeroId, save.party, selectedHeroId]);

  const massKey=(key:string)=>`${effectiveActorId}:${save.revision}:${key}`;
  const options = useMemo(
    () => (prepOpen && canPrep && effectiveActorId ? listHeroOutOfCombatOptions(save, effectiveActorId) : null),
    [prepOpen, canPrep, effectiveActorId, save],
  );

  const sheetHero = sheetHeroId ? save.party.find((h) => h.id === sheetHeroId) ?? null : null;
  const sheetHeroView = sheetHero ? heroViews.find((v) => v.heroId === sheetHero.id) ?? null : null;
  const syncModalPreview =
    syncModalHeroId && grimoireSyncPreviews ? (grimoireSyncPreviews[syncModalHeroId] ?? null) : null;
  const combatGrimoireNotices = useMemo(
    () =>
      Object.values(grimoireSyncPreviews ?? {})
        .map((p) => p.combatNoticePt)
        .filter((n): n is string => Boolean(n)),
    [grimoireSyncPreviews],
  );

  const recentLedger = (save.journeyResources?.ledger ?? []).slice(-4).reverse();

  function pickTarget(key: string, eligibleIds: string[]): string {
    const current = selectedTargets[key];
    if (current && eligibleIds.includes(current)) return current;
    // Prioriza aliado ferido quando for cura
    if (options) {
      const wounded = options.targets.find(
        (t) => eligibleIds.includes(t.id) && !t.dead && t.hp < t.maxHp,
      );
      if (wounded) return wounded.id;
    }
    return eligibleIds[0] ?? effectiveActorId;
  }

  function confirmAndRun() {
    if (!pendingConfirm || !onPrepareAction || busy) return;
    if(pendingConfirm.revision!==undefined && pendingConfirm.revision!==save.revision){setPendingConfirm(null);return;}
    const action = pendingConfirm.action;
    setPendingConfirm(null);
    onPrepareAction(action);
  }

  const companionViews = useMemo(
    () => (save.companions ?? []).filter((c) => save.party.some((h) => h.id === c.ownerEntityId)),
    [save.companions, save.party],
  );

  const companionReturnState = useMemo(
    () => getEffectiveStoryCompanionReturnState(save),
    [save],
  );

  const returnCurrentUserId = companionReturnActions?.currentUserId;
  const returnOnlineOtherUserIds = companionReturnActions?.onlineOtherUserIds;

  const deadCompanionEvaluations = useMemo(() => {
    const map = new Map<string, StoryDeadCompanionEvaluation>();
    const coopOpts = returnCurrentUserId
      ? {
          actingUserId: returnCurrentUserId,
          onlineOtherUserIds: returnOnlineOtherUserIds,
        }
      : undefined;
    for (const comp of companionViews) {
      const dead = comp.status === "dead" || comp.vitals.currentHp <= -10;
      if (!dead) continue;
      try {
        map.set(
          comp.id,
          evaluateStoryDeadCompanionReturn({
            save,
            returnState: companionReturnState,
            companionId: comp.id,
            ...(coopOpts ? { coop: coopOpts } : {}),
          }),
        );
      } catch {
        // Ignora silenciosamente se o dono não estiver resolvível no save
      }
    }
    return map;
  }, [
    companionViews,
    save,
    companionReturnState,
    returnCurrentUserId,
    returnOnlineOtherUserIds,
  ]);

  const activeReturnEval = returnModalCompanionId
    ? (deadCompanionEvaluations.get(returnModalCompanionId) ?? null)
    : null;
  const activeReturnOwnerHero = activeReturnEval
    ? save.party.find((h) => h.id === activeReturnEval.ownerHeroId) ?? null
    : null;
  const activeReturnOwnerUserId = activeReturnEval
    ? activeReturnEval.companion.ownerUserId || activeReturnOwnerHero?.ownerId || null
    : null;
  const isCoopReturn = Boolean(companionReturnActions?.currentUserId);
  const isCurrentUserCompanionOwner = Boolean(
    isCoopReturn &&
      activeReturnOwnerUserId &&
      activeReturnOwnerUserId === companionReturnActions?.currentUserId,
  );

  return (
    <section
      aria-label="Recursos e estado do grupo"
      className={
        compact
          ? "space-y-2 rounded-2xl border border-[#d4a054]/35 bg-[#16100c]/95 p-3 text-xs text-[#e6d7be] shadow-xl backdrop-blur-md"
          : "space-y-3 rounded-2xl border border-[#d4a054]/30 bg-[#1a120e] p-4 text-xs text-[#e6d7be]"
      }
    >
      {/* Cabeçalho: Relógio de jogo + Prontidão + Botões */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="journey-clock"
              className="rounded-full border border-[#d4a054]/45 bg-[#241911] px-2.5 py-0.5 text-[11px] font-semibold text-[#f0c36a]"
            >
              ⏱ {clockLabel}
            </span>
            <span className="text-[11px] text-[#cbb699]">{readiness.summaryPt}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {canPrep && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setPrepOpen((open) => !open);
                setPendingConfirm(null);
              }}
              className="rounded-full border border-emerald-500/60 bg-emerald-950/60 px-3 py-1 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-900/70 disabled:opacity-50"
            >
              {prepOpen ? "Fechar preparação" : "Preparar grupo"}
            </button>
          )}
          {onOpenCamp && (
            <button
              type="button"
              disabled={busy || Boolean(campDisabledReason)}
              title={campDisabledReason ?? "Planejar vigília, horas de repouso e risco local"}
              onClick={onOpenCamp}
              className="rounded-full border border-[#d4a054]/55 bg-[#2a1d13] px-3 py-1 text-[11px] font-semibold text-[#f0c36a] transition hover:border-[#f0c36a] disabled:cursor-not-allowed disabled:opacity-50"
            >
              ⛺ {campActionLabel}
            </button>
          )}
        </div>
      </div>

      {campDisabledReason && onOpenCamp && (
        <p className="text-[11px] text-amber-200/90">{campDisabledReason}</p>
      )}
      {combatGrimoireNotices.map((notice, i) => (
        <p
          key={i}
          role="status"
          className="rounded-lg border border-sky-500/40 bg-sky-950/35 px-3 py-1.5 text-[11px] text-sky-100"
        >
          📖 {notice}
        </p>
      ))}

      {/* Cartões compactos por herói e companheiro */}
      <div className="grid gap-2 sm:grid-cols-2">
        {heroViews.map((hero) => {
          const hpPct = Math.max(0, Math.min(100, Math.round((hero.hp / Math.max(1, hero.maxHp)) * 100)));
          const hpTone = hero.dead
            ? "bg-[#5a1a1a]"
            : hero.hp <= Math.max(5, Math.floor(hero.maxHp * 0.25))
              ? "bg-[#c43b26]"
              : hero.hp < hero.maxHp
                ? "bg-[#d4a054]"
                : "bg-[#3d8b55]";
          return (
            <div
              key={hero.heroId}
              data-testid={`party-vitals-${hero.heroId}`}
              className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-semibold text-[#f3e6d0]">{hero.name}</span>{" "}
                  <span className="text-[10px] text-[#9e8a73]">Nv {hero.level}</span>
                  {hero.activeFormName && (
                    <span className="ml-1.5 rounded bg-emerald-950/70 px-1.5 py-0.5 text-[10px] text-emerald-200">
                      Forma: {hero.activeFormName}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`font-mono text-xs font-semibold ${
                      hero.dead || hero.dyingOrUnconscious
                        ? "text-[#ff9b8f]"
                        : hero.hp <= Math.floor(hero.maxHp * 0.25)
                          ? "text-[#f8b26a]"
                          : "text-[#f3e6d0]"
                    }`}
                  >
                    {hero.hp}/{hero.maxHp} PV
                    {hero.tempHp > 0 ? ` (+${hero.tempHp})` : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSheetHeroId(hero.heroId)}
                    className="rounded border border-[#57402a] bg-[#221812] px-1.5 py-0.5 text-[10px] text-[#d4a054] hover:border-[#d4a054]"
                  >
                    Ficha Viva
                  </button>
                  {onSyncGrimoire &&
                    grimoireSyncPreviews?.[hero.heroId] &&
                    (!controlledHeroId || controlledHeroId === hero.heroId) &&
                    (grimoireSyncPreviews[hero.heroId]!.hasApplicableChanges ||
                      grimoireSyncPreviews[hero.heroId]!.hasDeferredChanges ||
                      grimoireSyncPreviews[hero.heroId]!.hasSourceNewerRevision) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          onRefreshGrimoirePreview?.();
                          setSyncModalHeroId(hero.heroId);
                        }}
                        className="rounded border border-sky-500/60 bg-sky-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-900/70 disabled:opacity-50"
                      >
                        📖 Atualizar preparo
                      </button>
                    )}
                </div>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#2a1e16]">
                <div className={`h-full transition-all ${hpTone}`} style={{ width: `${hpPct}%` }} />
              </div>

              <div className="flex flex-wrap gap-1 text-[10px]">
                {hero.conditions.map((cond) => (
                  <span
                    key={cond}
                    className="rounded bg-[#4a1e18] px-1.5 py-0.5 text-[#fecaca]"
                  >
                    {CONDITION_PT[cond] ?? cond}
                  </span>
                ))}
                {hero.nonlethalDamage > 0 && (
                  <span className="rounded bg-[#3b2919] px-1.5 py-0.5 text-[#f0c36a]">
                    Não letal: {hero.nonlethalDamage}
                  </span>
                )}
                {hero.activeEffects.map((eff) => (
                  <span
                    key={eff.id}
                    className="rounded bg-[#1a3322] px-1.5 py-0.5 text-[#9de6b1]"
                  >
                    {eff.label} · {eff.remainingLabel}
                  </span>
                ))}
              </div>

              {(hero.spellSlotsSummary.length > 0 || hero.dailyResources.length > 0 || hero.consumablesCount > 0) && (
                <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[10px] text-[#b9a48a]">
                  {hero.spellSlotsSummary.length > 0 && (
                    <span>
                      Magias:{" "}
                      {hero.spellSlotsSummary
                        .map((s) => `${s.circle}º ${s.remaining}/${s.max}`)
                        .join(" · ")}
                    </span>
                  )}
                  {hero.dailyResources.map((res) => (
                    <span key={res.label}>
                      {res.label}: {res.remaining}/{res.max}
                    </span>
                  ))}
                  {hero.consumablesCount > 0 && (
                    <span>Consumíveis: {hero.consumablesCount}</span>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {companionViews.map((comp) => {
          const dead = comp.status === "dead" || comp.vitals.currentHp <= -10;
          const deadEval = dead ? deadCompanionEvaluations.get(comp.id) : undefined;
          if (deadEval) {
            return (
              <DeadCompanionCard
                key={comp.id}
                evaluation={deadEval}
                busy={busy}
                onOpenReturnOptions={(id) => setReturnModalCompanionId(id)}
              />
            );
          }
          const compMeta = companionReturnState.deathMetadataByCompanionId[comp.id];
          const lostHd = Math.max(0, Math.floor(compMeta?.deathLostHd ?? 0));
          const lostCon = Math.max(0, Math.floor(compMeta?.deathLostCon ?? 0));
          return (
            <div
              key={comp.id}
              data-testid={`companion-vitals-${comp.id}`}
              className="space-y-1 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#f3e6d0]">
                  🐾 {comp.name}{" "}
                  <span className="text-[10px] font-normal text-[#9e8a73]">(Companheiro)</span>
                </span>
                <span className={`font-mono text-xs font-semibold ${dead ? "text-[#ff9b8f]" : "text-[#f3e6d0]"}`}>
                  {dead ? "Morto" : `${comp.vitals.currentHp}/${comp.vitals.maxHp} PV`}
                </span>
              </div>
              {(comp.vitals.conditions.length > 0 || lostHd > 0 || lostCon > 0) && (
                <div className="flex flex-wrap gap-1 text-[10px]">
                  {comp.vitals.conditions.map((cond) => (
                    <span key={cond} className="rounded bg-[#4a1e18] px-1.5 py-0.5 text-[#fecaca]">
                      {CONDITION_PT[cond] ?? cond}
                    </span>
                  ))}
                  {lostHd > 0 && (
                    <span className="rounded bg-[#3b2919] px-1.5 py-0.5 text-[#f0c36a]">
                      −{lostHd} DV (ressurreição)
                    </span>
                  )}
                  {lostCon > 0 && (
                    <span className="rounded bg-[#3b2919] px-1.5 py-0.5 text-[#f0c36a]">
                      −{lostCon} Con (ressurreição)
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Feedback / Erro */}
      {lastFeedback && (
        <p role="status" className="rounded-xl border border-emerald-700/40 bg-emerald-950/30 px-3 py-1.5 text-[11px] text-emerald-200">
          {lastFeedback}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl border border-[#8a2a1c]/60 bg-[#2a1210] px-3 py-1.5 text-[11px] text-[#fecaca]">
          {error}
        </p>
      )}

      {/* Drawer interativo: Preparar grupo */}
      {prepOpen && canPrep && options && (
        <div
          aria-label="Painel Preparar grupo"
          className="space-y-3 rounded-xl border border-emerald-700/45 bg-[#12100e] p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-emerald-200">
              Preparar grupo · curas, buffs e consumíveis
            </p>
            {!controlledHeroId && save.party.length > 1 && (
              <div className="flex flex-wrap gap-1">
                {save.party.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      setSelectedHeroId(h.id);
                      setPendingConfirm(null);
                    }}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      h.id === effectiveActorId
                        ? "bg-[#c45c26] text-white"
                        : "bg-[#241911] text-[#c9b79f] hover:text-white"
                    }`}
                  >
                    {h.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {!options.canActNow ? (
            <p className="text-xs text-[#fecaca]">{options.reasonIfCannotAct}</p>
          ) : (
            <div className="space-y-3">
              {/* Confirmação explícita de gasto */}
              {pendingConfirm && (
                <div
                  role="region"
                  aria-label="Confirmar gasto de recurso"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d4a054]/60 bg-[#261a10] p-2.5"
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold text-[#f0c36a]">Confirmar: {pendingConfirm.label}</p>
                    {pendingConfirm.revision!==undefined&&pendingConfirm.revision!==save.revision&&<p role="alert" className="text-xs text-amber-200">O grupo mudou. Cancele e selecione os alvos novamente.</p>}
                    <p className="text-[11px] text-[#cbb699]">
                      Custo: {pendingConfirm.costLabel} · avança{" "}
                      {pendingConfirm.action.kind === "prepare-anyspell" ? "15 min" : "6 s"} de jogo
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={busy||(pendingConfirm.revision!==undefined&&pendingConfirm.revision!==save.revision)}
                      onClick={confirmAndRun}
                      className="rounded-full bg-[#c45c26] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#d46b2c] disabled:opacity-50"
                    >
                      Confirmar gasto
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingConfirm(null)}
                      className="rounded-full border border-[#57402a] px-3 py-1 text-[11px] text-[#cbb699]"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {/* Atalho explícito para atualizar preparo a partir da ficha global */}
              {onSyncGrimoire &&
                grimoireSyncPreviews?.[selectedHeroId] &&
                (!controlledHeroId || controlledHeroId === selectedHeroId) &&
                (grimoireSyncPreviews[selectedHeroId]!.hasApplicableChanges ||
                  grimoireSyncPreviews[selectedHeroId]!.hasDeferredChanges ||
                  grimoireSyncPreviews[selectedHeroId]!.hasSourceNewerRevision) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/40 bg-sky-950/30 px-3 py-2 text-[11px] text-sky-100">
                    <span>
                      A ficha global de <strong>{grimoireSyncPreviews[selectedHeroId]!.heroName}</strong>{" "}
                      tem preparo atualizado (rev {grimoireSyncPreviews[selectedHeroId]!.sourceRevision}).
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        onRefreshGrimoirePreview?.();
                        setSyncModalHeroId(selectedHeroId);
                      }}
                      className="rounded-full border border-sky-400/60 bg-sky-900/70 px-3 py-1 text-[11px] font-semibold text-sky-100 hover:bg-sky-800/80 disabled:opacity-50"
                    >
                      📖 Atualizar preparo da ficha
                    </button>
                  </div>
                )}

              {/* 1) Magias legais (Curas / Limpezas / Buffs) */}
              {options.spells.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d4a054]">
                    Magias disponíveis ({options.spells.length})
                  </p>
                  <div className="space-y-1.5">
                    {options.spells.map((sp) => {
                      const key = `spell:${sp.preparedEntryId ?? sp.spellId}:${sp.metamagic?.featId ?? "normal"}`;
                      const metaLabel = sp.metamagic?.featId === "persistent-spell" ? "Persistir (24h)" : sp.metamagic?.featId === "extend-spell" ? "Estender (×2)" : null;
                      // Prepared metamagic is a higher-circle slot, not DMM.
                      // Never serialize the DMM surcharge for the prepared option.
                      const preparedLabel = sp.preparedMetamagic === "persistent-spell" ? "Persistente (24h)" : sp.preparedMetamagic === "extend-spell" ? "Estendida (×2)" : null;
                      const chosen=sp.massSelection?validMassCureIds(sp.massSelection,massTargets[massKey(key)]??[],sp.eligibleTargetIds):[];
                      const targetId = chosen[0]??pickTarget(key, sp.eligibleTargetIds);
                      const targetName =
                        options.targets.find((t) => t.id === targetId)?.name ?? options.actorName;
                      const chosenNames=chosen.map(id=>options.targets.find(t=>t.id===id)?.name??id).join(", ");
                      return (
                        <div
                          key={key}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#1a130f] px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-[#f3e6d0]">
                              {sp.namePt}{" "}
                              {metaLabel && <span className="rounded bg-amber-950 px-1.5 py-0.5 text-xs font-semibold text-amber-200">{metaLabel} · DMM</span>}
                              {preparedLabel && <span className="rounded border border-sky-500/40 bg-sky-950 px-1.5 py-0.5 text-xs font-semibold text-sky-100">{preparedLabel} · preparo</span>}
                              <span className="text-[10px] text-[#9e8a73]">
                                · {sp.circle}º ({sp.costLabel})
                              </span>
                            </p>
                            {sp.spellId === "magic-vestment" && (
                              <select
                                aria-label="Vestimenta alvo"
                                value={vestmentTarget}
                                onChange={(e) =>
                                  setVestmentTarget(e.target.value === "shield" ? "shield" : "armor")
                                }
                                className="mt-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-1.5 py-0.5 text-[10px]"
                              >
                                <option value="armor">Armadura</option>
                                <option value="shield">Escudo</option>
                              </select>
                            )}
                            {(sp.spellId === "resist-energy" ||
                              sp.spellId === "protection-from-energy") && (
                              <select
                                aria-label="Tipo de energia"
                                value={energyType}
                                onChange={(e) =>
                                  setEnergyType(e.target.value as EnergyProtectionType)
                                }
                                className="mt-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-1.5 py-0.5 text-[10px]"
                              >
                                {ENERGY_PROTECTION_TYPES.map((t) => (
                                  <option key={t} value={t}>
                                    {ENERGY_PROTECTION_LABEL_PT[t]}
                                  </option>
                                ))}
                              </select>
                            )}
                            {sp.spellId === "restoration-lesser" && (
                              <select
                                aria-label="Atributo para Restauração Menor"
                                value={restorationAbility}
                                onChange={(e) => setRestorationAbility(e.target.value as Ability)}
                                className="mt-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-1.5 py-0.5 text-[10px]"
                              >
                                {(Object.keys(ABILITY_PT) as Ability[]).map((ab) => (
                                  <option key={ab} value={ab}>
                                    {ABILITY_PT[ab]}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                          {sp.massSelection&&<MassCureTargetPicker selection={sp.massSelection} eligible={sp.eligibleTargetIds}
                            targets={options.targets} selected={chosen} onChange={ids=>{setPendingConfirm(null);setMassTargets(prev=>({...prev,[massKey(key)]:ids}));}} disabled={busy} label={sp.namePt}/>}
                          <div className="flex items-center gap-1.5">
                            {!sp.massSelection && sp.eligibleTargetIds.length > 1 && (
                              <select
                                aria-label={`Alvo de ${sp.namePt}`}
                                value={targetId}
                                onChange={(e) =>
                                  setSelectedTargets((prev) => ({ ...prev, [key]: e.target.value }))
                                }
                                className="rounded border border-[#57402a] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
                              >
                                {sp.eligibleTargetIds.map((tid) => {
                                  const t = options.targets.find((item) => item.id === tid);
                                  return (
                                    <option key={tid} value={tid}>
                                      {t ? `${t.name} (${t.hp}/${t.maxHp})` : tid}
                                    </option>
                                  );
                                })}
                              </select>
                            )}
                            <button
                              type="button"
                              disabled={busy||Boolean(sp.massSelection&&!chosen.length)}
                              onClick={() =>
                                setPendingConfirm({
                                  label: `${sp.namePt}${metaLabel || preparedLabel ? ` · ${metaLabel ?? preparedLabel}` : ""} em ${sp.massSelection?chosenNames:targetName}`,
                                  costLabel: sp.costLabel,
                                  ...(sp.massSelection?{revision:save.revision}:{}),
                                  action: {
                                    kind: "cast",
                                    actorId: options.actorId,
                                    spellId: sp.spellId,
                                    targetId,
                                    ...(sp.massSelection?{targetIds:chosen}:{}),
                                    ...(sp.preparedEntryId
                                      ? { preparedEntryId: sp.preparedEntryId }
                                      : {}),
                                    ...(sp.metamagic ? { metamagic: sp.metamagic } : {}),
                                    ...(sp.spellId === "magic-vestment"
                                      ? { magicVestmentTarget: vestmentTarget }
                                      : {}),
                                    ...(sp.spellId === "resist-energy" ||
                                    sp.spellId === "protection-from-energy"
                                      ? { energyType }
                                      : {}),
                                    ...(sp.spellId === "restoration-lesser"
                                      ? {
                                          restorationAbility,
                                          restorationMode: "cure-damage",
                                        }
                                      : {}),
                                  },
                                })
                              }
                              className="rounded-lg border border-emerald-600/60 bg-emerald-950/50 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900/60"
                            >
                              {metaLabel ?? (preparedLabel ? `Conjurar ${preparedLabel.toLowerCase()}` : "Conjurar")}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 2) Conversão espontânea de Cura (Clérigo) */}
              {options.cureConversions.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d4a054]">
                    Cura espontânea (sacrificar preparo)
                  </p>
                  <div className="space-y-1.5">
                    {(showAllConversions?options.cureConversions:options.cureConversions.slice(0,8)).map((conv) => {
                      const key = `conv:${conv.cureSpellId}:${conv.sacrificedEntryId}`;
                      const chosen=conv.massSelection?validMassCureIds(conv.massSelection,massTargets[massKey(key)]??[],conv.eligibleTargetIds):[];
                      const targetId = chosen[0]??pickTarget(key, conv.eligibleTargetIds);
                      const targetName =
                        options.targets.find((t) => t.id === targetId)?.name ?? options.actorName;
                      const chosenNames=chosen.map(id=>options.targets.find(t=>t.id===id)?.name??id).join(", ");
                      return (
                        <div
                          key={key}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#1a130f] px-2.5 py-2"
                        >
                          <p className="text-[#f3e6d0]">
                            <strong>{conv.cureNamePt}</strong>{" "}
                            <span className="text-[10px] text-[#9e8a73]">
                              (troca {conv.sacrificedSpellNamePt} · {conv.sacrificedCircle}º)
                            </span>
                          </p>
                          {conv.massSelection&&<MassCureTargetPicker selection={conv.massSelection} eligible={conv.eligibleTargetIds}
                            targets={options.targets} selected={chosen} onChange={ids=>{setPendingConfirm(null);setMassTargets(prev=>({...prev,[massKey(key)]:ids}));}} disabled={busy} label={conv.cureNamePt}/>}
                          <div className="flex items-center gap-1.5">
                            {!conv.massSelection&&<select
                              aria-label={`Alvo de ${conv.cureNamePt}`}
                              value={targetId}
                              onChange={(e) =>
                                setSelectedTargets((prev) => ({ ...prev, [key]: e.target.value }))
                              }
                              className="rounded border border-[#57402a] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
                            >
                              {conv.eligibleTargetIds.map((tid) => {
                                const t = options.targets.find((item) => item.id === tid);
                                return (
                                  <option key={tid} value={tid}>
                                    {t ? `${t.name} (${t.hp}/${t.maxHp})` : tid}
                                  </option>
                                );
                              })}
                            </select>}
                            <button
                              type="button"
                              disabled={busy||Boolean(conv.massSelection&&!chosen.length)}
                              onClick={() =>
                                setPendingConfirm({
                                  label: `${conv.cureNamePt} em ${conv.massSelection?chosenNames:targetName}`,
                                  costLabel: `Sacrifica ${conv.sacrificedSpellNamePt} (${conv.sacrificedCircle}º)`,
                                  ...(conv.massSelection?{revision:save.revision}:{}),
                                  action: {
                                    kind: "convert-cleric-cure",
                                    actorId: options.actorId,
                                    spellId: conv.cureSpellId,
                                    preparedEntryId: conv.sacrificedEntryId,
                                    targetId,
                                    ...(conv.massSelection?{targetIds:chosen}:{}),
                                  },
                                })
                              }
                              className="rounded-lg border border-emerald-600/60 bg-emerald-950/50 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900/60"
                            >
                              Converter
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {options.cureConversions.length>8&&<button type="button" onClick={()=>setShowAllConversions(v=>!v)} className="rounded border border-[#57402a] px-3 py-1.5 text-xs text-[#f0c36a]">
                      {showAllConversions?"Mostrar menos conversões":`Mostrar todas as ${options.cureConversions.length} conversões`}
                    </button>}
                  </div>
                </div>
              )}

              {/* 3) Poções, Pergaminhos e Varinhas */}
              {options.consumables.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d4a054]">
                    Poções, pergaminhos e varinhas
                  </p>
                  <div className="space-y-1.5">
                    {options.consumables.map((item) => {
                      const key = `item:${item.consumableInstanceId ?? item.itemId}`;
                      const targetId = pickTarget(key, item.eligibleTargetIds);
                      const targetName =
                        options.targets.find((t) => t.id === targetId)?.name ?? options.actorName;
                      return (
                        <div
                          key={key}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#1a130f] px-2.5 py-2"
                        >
                          <p className="text-[#f3e6d0]">
                            <strong>{item.namePt}</strong>{" "}
                            <span className="text-[10px] text-[#9e8a73]">
                              ({item.charges} {item.charges === 1 ? "carga" : "cargas"})
                            </span>
                          </p>
                          <div className="flex items-center gap-1.5">
                            {item.eligibleTargetIds.length > 1 && (
                              <select
                                aria-label={`Alvo de ${item.namePt}`}
                                value={targetId}
                                onChange={(e) =>
                                  setSelectedTargets((prev) => ({ ...prev, [key]: e.target.value }))
                                }
                                className="rounded border border-[#57402a] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
                              >
                                {item.eligibleTargetIds.map((tid) => {
                                  const t = options.targets.find((el) => el.id === tid);
                                  return (
                                    <option key={tid} value={tid}>
                                      {t ? `${t.name} (${t.hp}/${t.maxHp})` : tid}
                                    </option>
                                  );
                                })}
                              </select>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                setPendingConfirm({
                                  label: `Usar ${item.namePt} em ${targetName}`,
                                  costLabel: `1 carga de ${item.namePt}`,
                                  action: {
                                    kind: "use-item",
                                    actorId: options.actorId,
                                    itemId: item.itemId,
                                    ...(item.consumableInstanceId
                                      ? { consumableInstanceId: item.consumableInstanceId }
                                      : {}),
                                    targetId,
                                  },
                                })
                              }
                              className="rounded-lg border border-[#d4a054]/60 bg-[#2a1d13] px-2.5 py-1 text-[11px] font-semibold text-[#f0c36a] hover:border-[#f0c36a]"
                            >
                              Usar
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 4) Habilidades de classe & Forma Selvagem */}
              {options.abilities.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#d4a054]">
                    Habilidades de classe e forma
                  </p>
                  <div className="space-y-1.5">
                    {options.abilities.slice(0, 8).map((ab, idx) => {
                      const key = `ab:${ab.kind}:${ab.formId ?? idx}`;
                      const targetId = pickTarget(key, ab.eligibleTargetIds);
                      const targetName =
                        options.targets.find((t) => t.id === targetId)?.name ?? options.actorName;
                      const buildAbilityAction = (): OutOfCombatActionInput => {
                        if (ab.kind === "lay-on-hands") {
                          return { kind: "lay-on-hands", actorId: options.actorId, targetId };
                        }
                        if (ab.kind === "divine-wholeness") {
                          return { kind: "divine-wholeness", actorId: options.actorId };
                        }
                        if (ab.kind === "stabilize") {
                          return { kind: "stabilize", actorId: options.actorId, targetId };
                        }
                        if (ab.kind === "transform") {
                          return {
                            kind: "transform",
                            actorId: options.actorId,
                            formId: ab.formId!,
                            transformationSource: "wild-shape",
                          };
                        }
                        if (ab.kind === "revert-form") {
                          return { kind: "revert-form", actorId: options.actorId };
                        }
                        return { kind: "morphic-heal", actorId: options.actorId };
                      };
                      return (
                        <div
                          key={key}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#1a130f] px-2.5 py-2"
                        >
                          <p className="text-[#f3e6d0]">
                            <strong>{ab.labelPt}</strong>{" "}
                            <span className="text-[10px] text-[#9e8a73]">· {ab.costLabel}</span>
                          </p>
                          <div className="flex items-center gap-1.5">
                            {ab.eligibleTargetIds.length > 1 && (
                              <select
                                aria-label={`Alvo de ${ab.labelPt}`}
                                value={targetId}
                                onChange={(e) =>
                                  setSelectedTargets((prev) => ({ ...prev, [key]: e.target.value }))
                                }
                                className="rounded border border-[#57402a] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
                              >
                                {ab.eligibleTargetIds.map((tid) => {
                                  const t = options.targets.find((el) => el.id === tid);
                                  return (
                                    <option key={tid} value={tid}>
                                      {t ? `${t.name} (${t.hp}/${t.maxHp})` : tid}
                                    </option>
                                  );
                                })}
                              </select>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                setPendingConfirm({
                                  label: `${ab.labelPt}${ab.eligibleTargetIds.length > 1 ? ` em ${targetName}` : ""}`,
                                  costLabel: ab.costLabel,
                                  action: buildAbilityAction(),
                                })
                              }
                              className="rounded-lg border border-emerald-600/60 bg-emerald-950/50 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900/60"
                            >
                              Ativar
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 5) Ritual local de Anyspell (15 min · fonte escrita local da cópia) */}
              {options.anyspellRituals && options.anyspellRituals.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-300">
                    Ritual de Anyspell na Jornada (15 min · fonte escrita local)
                  </p>
                  <div className="space-y-1.5">
                    {options.anyspellRituals.map((ritual) => {
                      const key = `anyspell:${ritual.domainSlotCircle}:${ritual.arcaneSpellId}:${ritual.sourceInstanceId ?? ritual.sourceKind}`;
                      return (
                        <div
                          key={key}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-700/40 bg-[#12161c] px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-[#f3e6d0]">
                              {ritual.anyspellNamePt} ({ritual.domainSlotCircle}º domínio) →{" "}
                              <strong className="text-sky-200">{ritual.arcaneSpellNamePt}</strong>{" "}
                              <span className="text-[10px] text-[#9e8a73]">
                                · {ritual.arcaneCircle}º arcano ({ritual.sourceLabel})
                              </span>
                            </p>
                            {!ritual.executable && (
                              <p className="text-[10px] text-amber-300">
                                Referência / adjudicação manual (não automatizada no motor 3D).
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setPendingConfirm({
                                label: `Executar ritual de ${ritual.anyspellNamePt} (${ritual.arcaneSpellNamePt})`,
                                costLabel: ritual.costLabel,
                                action: {
                                  kind: "prepare-anyspell",
                                  actorId: options.actorId,
                                  domainSlotCircle: ritual.domainSlotCircle,
                                  arcaneSpellId: ritual.arcaneSpellId,
                                  sourceKind: ritual.sourceKind,
                                  ...(ritual.sourceInstanceId
                                    ? { sourceInstanceId: ritual.sourceInstanceId }
                                    : {}),
                                  arcaneListId: ritual.arcaneListId,
                                },
                              })
                            }
                            className="rounded-lg border border-sky-500/60 bg-sky-950/60 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-900/70 disabled:opacity-50"
                          >
                            Preparar (15 min)
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {options.spells.length === 0 &&
                options.cureConversions.length === 0 &&
                options.consumables.length === 0 &&
                options.abilities.length === 0 &&
                (!options.anyspellRituals || options.anyspellRituals.length === 0) && (
                  <p className="text-xs text-[#b9a48a]">
                    {options.actorName} não possui magias, consumíveis ou habilidades de preparação disponíveis no momento.
                  </p>
                )}

              {options.blockedSpells.length > 0 && (
                <div className="rounded-lg border border-amber-700/40 bg-amber-950/25 p-2 text-[11px] text-amber-200">
                  <p className="font-semibold">Magias bloqueadas por componente/XP obrigatório:</p>
                  {options.blockedSpells.map((b) => (
                    <p key={b.spellId}>
                      <strong>{b.namePt}:</strong> {b.reason}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          {recentLedger.length > 0 && (
            <div className="border-t border-[#3a2a1c] pt-2 text-[11px] text-[#9e8a73]">
              <p className="font-semibold text-[#b9a48a]">Registro recente</p>
              <ul className="mt-1 space-y-0.5">
                {recentLedger.map((entry) => (
                  <li key={entry.key}>• {entry.summaryPt}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Modal Ficha Viva (somente leitura, hidratado com partyVitals reais) */}
      {sheetHero && sheetHeroView && (
        <CompendiumModalScope>
          <div
            inert={compendiumOpen}
            role="dialog"
            aria-modal="true"
            aria-label={`Ficha Viva de ${sheetHero.name}`}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-3 sm:p-5"
          >
            <div className="relative max-h-[90vh] w-full max-w-4xl overflow-auto rounded-2xl border border-[#d4a054]/45 bg-[#16100c] p-4 shadow-2xl">
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#3a2a1c] pb-2">
                <p className="text-sm font-semibold text-[#f0c36a]">
                  Ficha Viva · {sheetHero.name} ({sheetHeroView.hp}/{sheetHeroView.maxHp} PV)
                </p>
                <button
                  type="button"
                  onClick={() => setSheetHeroId(null)}
                  className="rounded-full bg-[#3a2a1c] px-3 py-1 text-xs text-[#f3e6d0] hover:bg-[#4e3824]"
                >
                  Fechar ×
                </button>
              </div>
              <CharacterSheet
                build={sheetHero}
                editable={false}
                initialTab="spells"
                combat={{
                  hp: sheetHeroView.hp,
                  maxHp: sheetHeroView.maxHp,
                  spells: [],
                  vitals: save.partyVitals?.[sheetHero.id] ?? null,
                  context: "story-combat",
                  viewerRole: "owner",
                  revision: String(save.revision),
                }}
                spentPreparedEntryIds={save.partyVitals?.[sheetHero.id]?.spentPreparedEntryIds}
              />
            </div>
          </div>
        </CompendiumModalScope>
      )}

      {/* Modal explícito "Atualizar preparo da ficha" com diff por progressão/círculo/slot */}
      {syncModalPreview && onSyncGrimoire && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Atualizar preparo da ficha de ${syncModalPreview.heroName}`}
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-3 sm:p-5"
        >
          <div className="relative max-h-[90vh] w-full max-w-2xl space-y-3 overflow-auto rounded-2xl border border-sky-500/45 bg-[#16100c] p-4 text-xs text-[#e6d7be] shadow-2xl sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a2a1c] pb-2.5">
              <div>
                <h2 className="text-sm font-semibold text-[#f0c36a]">
                  📖 Atualizar preparo da ficha · {syncModalPreview.heroName}
                </h2>
                <p className="mt-0.5 text-[11px] text-[#b9a48a]">
                  Fonte autorizada: {syncModalPreview.sourceCharacterName} (ID {syncModalPreview.sourceCharacterId.slice(0, 12)}…) ·
                  Ficha global rev {syncModalPreview.sourceRevision} → Cópia da campanha rev {syncModalPreview.storyRevision}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSyncModalHeroId(null)}
                className="rounded-full bg-[#3a2a1c] px-3 py-1 text-xs text-[#f3e6d0] hover:bg-[#4e3824]"
              >
                Fechar ×
              </button>
            </div>

            <div className="rounded-xl border border-[#3a2a1c] bg-[#1d1510] p-3 text-[11px] space-y-1">
              <p className="font-semibold text-[#f3e6d0]">{syncModalPreview.windowLabelPt}</p>
              <p className="text-[#b9a48a]">
                Somente o preparo de magias será atualizado. PV, XP, loot, equipamento, buffs,
                consumíveis, recursos diários e companheiro permanecem intactos; espaços já gastos
                nunca são recuperados e a ficha global nunca é alterada.
              </p>
              {syncModalPreview.clockDeltaMinutes > 0 && (
                <p className="text-[#f0c36a]">
                  ⏱ Preencher espaços vazios avança +{syncModalPreview.clockDeltaMinutes} min no relógio de jogo (SRD 3.5).
                </p>
              )}
            </div>

            {!syncModalPreview.eligibility.allowed && (
              <p role="alert" className="rounded-xl border border-amber-500/50 bg-amber-950/35 p-3 text-amber-100">
                {syncModalPreview.eligibility.messagePt}
              </p>
            )}

            {syncModalPreview.circles.length > 0 ? (
              <div className="space-y-2">
                {syncModalPreview.circles.map((c) => (
                  <div
                    key={`${c.progressionId}:${c.circle}:${c.slotKind}`}
                    className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5 space-y-1"
                  >
                    <p className="font-semibold text-[#d4a054]">
                      {c.progressionLabelPt} · {c.circle}º círculo{" "}
                      {c.slotKind === "domain" ? "(Domínio)" : `(Cap. ${c.capacity})`}
                      {syncModalPreview.windowMode === "mixed" && (
                        <span className="ml-1.5 font-normal text-[10px] text-[#b9a48a]">
                          ·{" "}
                          {c.windowMode === "full-prep"
                            ? "preparo completo autorizado"
                            : "somente espaços vazios (15 min)"}
                        </span>
                      )}
                    </p>
                    {c.added.length > 0 && (
                      <p className="text-emerald-300">
                        + Adicionadas: {c.added.map((s) => s.namePt).join(", ")}
                      </p>
                    )}
                    {c.removed.length > 0 && (
                      <p className="text-rose-300">
                        − Removidas: {c.removed.map((s) => s.namePt).join(", ")}
                      </p>
                    )}
                    {c.lockedSpent.length > 0 && (
                      <p className="text-amber-300">
                        🔒 Espaços gastos mantidos (não recuperados):{" "}
                        {c.lockedSpent.map((s) => s.namePt).join(", ")}
                      </p>
                    )}
                    {c.deferredUntilRest.length > 0 && (
                      <p className="text-sky-300">
                        ⏳ Aguardam descanso/oração válida:{" "}
                        {c.deferredUntilRest.map((s) => s.namePt).join(", ")}
                      </p>
                    )}
                    {c.rejected.length > 0 && (
                      <div className="text-[#fca5a5]">
                        ✖ Rejeitadas por regra/capacidade:{" "}
                        {c.rejected.map((s) => `${s.namePt} (${s.reasonPt})`).join("; ")}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[#b9a48a]">{syncModalPreview.summaryPt}</p>
            )}

            {syncModalPreview.anyspellAdded.length > 0 && (
              <p className="rounded-lg border border-emerald-700/40 bg-emerald-950/25 p-2 text-emerald-200">
                + Anyspell atualizado: {syncModalPreview.anyspellAdded.map((s) => s.namePt).join(", ")}
              </p>
            )}
            {syncModalPreview.anyspellRejected.length > 0 && (
              <p className="rounded-lg border border-rose-700/40 bg-rose-950/25 p-2 text-rose-200">
                ✖ Anyspell rejeitado:{" "}
                {syncModalPreview.anyspellRejected.map((s) => `${s.namePt} (${s.reasonPt})`).join("; ")}
              </p>
            )}

            {syncModalPreview.warningsPt.length > 0 && (
              <ul className="space-y-1 text-[11px] text-amber-200">
                {syncModalPreview.warningsPt.map((w, i) => (
                  <li key={i}>• {w}</li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#3a2a1c] pt-3">
              <button
                type="button"
                onClick={() => setSyncModalHeroId(null)}
                className="rounded-full border border-[#57402a] bg-[#221812] px-4 py-1.5 text-xs text-[#d4a054]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  !syncModalPreview.eligibility.allowed ||
                  !syncModalPreview.hasApplicableChanges
                }
                onClick={() => {
                  const targetHeroId = syncModalPreview.heroId;
                  const targetRev = syncModalPreview.sourceRevision;
                  setSyncModalHeroId(null);
                  onSyncGrimoire(targetHeroId, targetRev);
                }}
                className="rounded-full bg-sky-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Confirmar atualização de preparo
              </button>
            </div>
          </div>
        </div>
      )}

      {activeReturnEval && (
        <CompanionReturnModal
          evaluation={activeReturnEval}
          currentClockElapsedSeconds={clock.elapsedSeconds}
          currentClockLabelPt={clockLabel}
          busy={busy}
          canValidateLegacy={
            Boolean(companionReturnActions?.onValidateLegacyDeath) &&
            (!isCoopReturn || isCurrentUserCompanionOwner)
          }
          controlledHeroId={controlledHeroId}
          partyHeroes={save.party.map((h) => ({ id: h.id, name: h.name, goldCp: h.goldCp }))}
          canGrantCoopConsent={
            Boolean(companionReturnActions?.onGrantCoopConsent) && isCurrentUserCompanionOwner
          }
          canMarkCoopClockReady={
            Boolean(companionReturnActions?.onMarkCoopClockReady) &&
            isCoopReturn &&
            !isCurrentUserCompanionOwner
          }
          feedback={lastFeedback}
          error={error}
          onClose={() => setReturnModalCompanionId(null)}
          onValidateLegacyDeath={companionReturnActions?.onValidateLegacyDeath}
          onCastClericResurrection={companionReturnActions?.onCastClericResurrection}
          onGrantCoopConsent={companionReturnActions?.onGrantCoopConsent}
          onMarkCoopClockReady={companionReturnActions?.onMarkCoopClockReady}
          onExecuteTempleService={companionReturnActions?.onExecuteTempleService}
          onBuySanctuaryDiamond={companionReturnActions?.onBuySanctuaryDiamond}
          onExecuteDruidRitual={companionReturnActions?.onExecuteDruidRitual}
        />
      )}
    </section>
  );
}
