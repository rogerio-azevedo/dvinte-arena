"use client";

import { useMemo, useRef, useState } from "react";
import { CharacterAvatar } from "@/components/CharacterAvatar";
import { changeAlignment } from "@/lib/client/alignment";
import { runCharacterClassCommand, type ClassLevelCommandInput } from "@/lib/client/classes";
import {
  changeEquipment,
  type EquipmentCommand,
  type WildingClaspEquipmentCommand,
} from "@/lib/client/equipment";
import { changeFeats } from "@/lib/client/feats";
import { runCharacterGrimoireCommand, type GrimoireCommandInput } from "@/lib/client/grimoire";
import { changeProfile } from "@/lib/client/profile";
import {
  runCharacterShopCommand,
  type ShopCommandInput,
  type ShopTransactionResponse,
} from "@/lib/client/shop";
import { changeToken } from "@/lib/client/token";
import type { CompendiumCharacterContext } from "@/lib/data/compendium/display";
import { DEITY_CAUSE_ID, getClericDomain, getDeity } from "@/lib/data/srd";
import {
  alignmentRestrictionForBuild,
  type VerifiedPrestigeAlignmentException,
} from "@/lib/game/alignment";
import type { GmPrestigeAlignmentExceptionSummary } from "@/lib/game/gm-campaign/prestige-alignment-exception";
import { summarizeBuild } from "@/lib/game/build-character";
import type { FeatSelection } from "@/lib/game/feats";
import {
  isEquippableArtifactSlot,
  type PlayerArtifactRevelationView,
  type PlayerOwnedArtifactPowerView,
  type PlayerOwnedArtifactView,
} from "@/lib/game/gm-campaign/artifacts";
import { compareItem, equippedItem, equipmentComparisonMetrics, type ItemComparison } from "@/lib/game/inventory";
import { ALIGNMENTS, ALIGNMENT_LABEL, formatSigned } from "@/lib/game/labels";
import {
  effectiveCasterProgressions,
  effectiveDomains,
  formatClassSummaryPt,
  maxSelectableDomains,
} from "@/lib/game/multiclass";
import type { ProfileUpdateInput } from "@/lib/game/profile";
import { formatCp } from "@/lib/game/shop";
import { defaultTokenForClass } from "@/lib/minis/kaykit";
import { abilityModifier } from "@/lib/rules/character";
import {
  projectAuthorizedEffectiveSheetView,
  hydrateReadOnlyCombatantFromVitals,
  type EffectiveSheetContextKind,
  type EffectiveSheetView,
  type EffectiveSheetViewerRole,
} from "@/lib/rules/effective-sheet";
import {
  canAttachWildingClaspToSlot,
  findEquippedInstanceForSlot,
  findWildingClaspBindingForSlotOrInstance,
  itemHasWildProperty,
  listUnboundWildingClaspInstances,
  WILDING_CLASP_ITEM_ID,
} from "@/lib/rules/wild-shape-equipment";
import { SIZE_LABEL_PT, ageCategoryPt } from "@/lib/rules/physical";
import type {
  Alignment,
  AnyspellPreparationMeta,
  CharacterBuild,
  CombatState,
  Combatant,
  EquipSlot,
  HeroVitals,
} from "@/lib/rules/types";
import { ActiveEffectsPanel } from "./ActiveEffectsPanel";
import type { AnyspellPreparePayload, AnyspellUiSurface } from "./AnyspellDomainSlotCard";
import { BagPanel } from "./BagPanel";
import { ClassesPanel } from "./ClassesPanel";
import { FeatsPanel } from "./FeatsPanel";
import { ItemCompare } from "./ItemCompare";
import { PaperDoll } from "./PaperDoll";
import { ProfilePanel } from "./ProfilePanel";
import { SkillsPanel } from "./SkillsPanel";
import { SpellsPanel } from "./SpellsPanel";
import { StatBlock } from "./StatBlock";
import { TokenPanel } from "./TokenPanel";
import { UniversalShopPanel } from "@/components/UniversalShopPanel";

export type SheetTab =
  | "bag"
  | "shop"
  | "classes"
  | "feats"
  | "skills"
  | "spells"
  | "effects"
  | "profile"
  | "token";

export type SheetViewMode = "base" | "current";

export interface SheetCombat {
  hp: number;
  maxHp: number;
  spells: { id: string; remaining: number }[];
  /** Combatente vivo da revisão atual (habilita Ficha Viva completa com deltas e efeitos). */
  combatant?: Combatant | null;
  /** Estado de combate somente leitura para resolver auras/vínculos/origens autorizadas. */
  combatState?: CombatState | null;
  /** HeroVitals fora de combate (ex.: Mesa GM em exploração / Hub de campanha). */
  vitals?: HeroVitals | null;
  /** Contexto de superfície para rótulos e escopo. */
  context?: EffectiveSheetContextKind;
  /** Papel do visualizador para projeção autorizada fail-closed. */
  viewerRole?: EffectiveSheetViewerRole;
  /** Revisão/versão monotônica para sincronização limpa. */
  revision?: string;
  /** Projeção pré-computada (quando fornecida pelo servidor ou caller). */
  effectiveSheet?: EffectiveSheetView | null;
}

export function CharacterSheet({
  build,
  editable,
  sandboxMode = false,
  featsEditable = editable,
  alignmentEditable = editable,
  tokenEditable = editable,
  gmRitualEditable = false,
  gmAlignmentExceptions,
  approvedPrestigeAlignmentExceptions,
  combat,
  initialTab = "bag",
  initialMode,
  party,
  campaignArtifacts,
  campaignRevelations,
  liveAnyspellPreparations,
  spentPreparedEntryIds,
  anyspellSurface,
  explorationClockMinutes,
  onPrepareAnyspell,
  onClearAnyspell,
  onCastManualAnyspell,
  onActivateArtifactPower,
  onSelectHero,
  onChanged,
  perform = changeEquipment,
  performClasp,
  performShop = runCharacterShopCommand,
  performClass = runCharacterClassCommand,
  performGrimoire = runCharacterGrimoireCommand,
  performFeats = changeFeats,
  performAlignment = changeAlignment,
  performToken = changeToken,
  performProfile = changeProfile,
}: {
  build: CharacterBuild;
  editable: boolean;
  sandboxMode?: boolean;
  featsEditable?: boolean;
  alignmentEditable?: boolean;
  tokenEditable?: boolean;
  /** Somente true quando o Mestre inspeciona ficha de campanha (aprovação narrativa/ritual). */
  gmRitualEditable?: boolean;
  /** Somente GM: exceções individuais de tendência ativas para exibição auditável na ficha. */
  gmAlignmentExceptions?: readonly GmPrestigeAlignmentExceptionSummary[];
  /** Pares mínimos verificados pelo servidor na campanha para manter a aba Classes sincronizada. */
  approvedPrestigeAlignmentExceptions?: readonly VerifiedPrestigeAlignmentException[];
  combat?: SheetCombat | null;
  initialTab?: SheetTab;
  initialMode?: SheetViewMode;
  party?: { id: string; name: string }[];
  /** Artefatos de campanha possuídos pelo herói (integrados ao inventário existente, sem inventário paralelo). */
  campaignArtifacts?: PlayerOwnedArtifactView[];
  /** Revelações narrativas explicitamente divulgadas ao jogador pelo Mestre. */
  campaignRevelations?: PlayerArtifactRevelationView[];
  /** Preparos ativos de Anyspell vindos do estado vivo da sessão (`gm_hero.vitals`). */
  liveAnyspellPreparations?: Readonly<Record<string, AnyspellPreparationMeta>>;
  /** Entradas preparadas já gastas no dia atual. */
  spentPreparedEntryIds?: readonly string[];
  /** Superfície atual para exibir a regra de tempo de 15 min adequada. */
  anyspellSurface?: AnyspellUiSurface;
  /** Minutos acumulados no relógio de exploração da sessão (quando em campanha). */
  explorationClockMinutes?: number;
  onPrepareAnyspell?: (payload: AnyspellPreparePayload) => Promise<boolean>;
  onClearAnyspell?: (entryId: string, domainSlotCircle: 3 | 6) => Promise<boolean>;
  onCastManualAnyspell?: (entryId: string, prep: AnyspellPreparationMeta) => Promise<boolean>;
  onActivateArtifactPower?: (
    artifact: PlayerOwnedArtifactView,
    power: PlayerOwnedArtifactPowerView,
  ) => void;
  onSelectHero?: (id: string) => void;
  onChanged?: (build: CharacterBuild) => void;
  perform?: (id: string, command: EquipmentCommand) => Promise<CharacterBuild>;
  performClasp?: (id: string, command: WildingClaspEquipmentCommand) => Promise<CharacterBuild>;
  performShop?: (id: string, command: ShopCommandInput) => Promise<ShopTransactionResponse>;
  performClass?: (id: string, command: ClassLevelCommandInput) => Promise<CharacterBuild>;
  performGrimoire?: (id: string, command: GrimoireCommandInput) => Promise<CharacterBuild>;
  performFeats?: (id: string, selection: FeatSelection) => Promise<CharacterBuild>;
  performAlignment?: (id: string, alignment: Alignment) => Promise<CharacterBuild>;
  performToken?: (id: string, tokenId: string) => Promise<CharacterBuild>;
  performProfile?: (id: string, input: ProfileUpdateInput) => Promise<CharacterBuild>;
}) {
  const [tab, setTab] = useState<SheetTab>(initialTab);
  const [spellsExpanded, setSpellsExpanded] = useState(true);
  const [selectedSlot, setSelectedSlot] = useState<EquipSlot | null>(null);
  const [selectedBagId, setSelectedBagId] = useState<string | null>(null);
  const [draftToken, setDraftToken] = useState<{ heroId: string; tokenId: string } | null>(null);
  const [alignmentEditor, setAlignmentEditor] = useState<{ heroId: string; alignment: Alignment } | null>(null);
  const [modeOverride, setModeOverride] = useState<{ heroId: string; mode: SheetViewMode } | null>(
    initialMode ? { heroId: build.id, mode: initialMode } : null,
  );
  const [domainEditRequest, setDomainEditRequest] = useState(0);
  const activeGmAlignmentExceptions = !sandboxMode ? (gmAlignmentExceptions ?? []) : [];
  const effectiveApprovedPrestigeAlignmentExceptions:
    | readonly VerifiedPrestigeAlignmentException[]
    | undefined = sandboxMode
    ? undefined
    : activeGmAlignmentExceptions.length > 0
      ? activeGmAlignmentExceptions.map((ex) => ({
          prestigeClassId: ex.prestigeClassId,
          allowedAlignment: ex.allowedAlignment,
        }))
      : approvedPrestigeAlignmentExceptions;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const summary = useMemo(() => summarizeBuild(build), [build]);
  const effectiveSheet = useMemo<EffectiveSheetView | null>(() => {
    if (combat?.effectiveSheet !== undefined) return combat.effectiveSheet;
    if (!combat?.combatant && !combat?.vitals) return null;
    return projectAuthorizedEffectiveSheetView({
      build,
      combatant: combat.combatant ?? null,
      vitals: combat.vitals ?? null,
      combat: combat.combatState ?? null,
      context: combat.context ?? "arena-local",
      viewerRole: combat.viewerRole ?? "owner",
      revision: combat.revision,
    });
  }, [build, combat]);
  const hasLiveState = Boolean(effectiveSheet?.hasLiveState);
  const defaultViewMode: SheetViewMode = hasLiveState ? "current" : "base";
  const viewMode: SheetViewMode =
    modeOverride?.heroId === build.id ? modeOverride.mode : defaultViewMode;
  const showingLive = viewMode === "current" && hasLiveState && Boolean(effectiveSheet);
  const activeEffectCount = effectiveSheet?.activeEffects.length ?? 0;
  // Only an authorized live projection can expose slot consumption. The base view
  // always reads the persisted build, never an invented combat snapshot.
  const grimoireCombatant = useMemo(() => {
    if (!showingLive || !combat || !effectiveSheet || effectiveSheet.redacted || combat.viewerRole === "opponent") return null;
    if (combat.combatant) return combat.combatant;
    if (combat.vitals) return hydrateReadOnlyCombatantFromVitals(build, combat.vitals);
    return null;
  }, [showingLive, combat, effectiveSheet, build]);
  const canInspectPrivateAnyspell = !combat || combat.viewerRole === "owner" || combat.viewerRole === "gm" || combat.viewerRole === undefined;
  const authorizedAnyspellPreparations = canInspectPrivateAnyspell && showingLive
    ? liveAnyspellPreparations ?? (grimoireCombatant?.preparedEntries
        ? Object.fromEntries(grimoireCombatant.preparedEntries.filter((entry) => entry.viaAnyspell).map((entry) => [entry.entryId, entry.viaAnyspell!]))
        : undefined)
    : undefined;
  const authorizedSpentPreparedEntryIds = canInspectPrivateAnyspell && showingLive
    ? spentPreparedEntryIds ?? grimoireCombatant?.preparedEntries?.filter((entry) => entry.spent).map((entry) => entry.entryId)
    : undefined;
  const deity = getDeity(build.deityId);
  const isCauseDeity = build.deityId === DEITY_CAUSE_ID;
  const activeDomains = effectiveDomains(build);
  const selectableDomainLimit = maxSelectableDomains(build);
  const permanentEditable = editable && !sandboxMode;
  const effectiveFeatsEditable = featsEditable && !sandboxMode;
  const effectiveAlignmentEditable = alignmentEditable && !sandboxMode;
  const effectiveTokenEditable = tokenEditable && !sandboxMode;
  const editingAlignment = Boolean(effectiveAlignmentEditable && alignmentEditor?.heroId === build.id);
  const draftAlignment = editingAlignment ? alignmentEditor!.alignment : build.alignment;
  const primaryProgression =
    effectiveCasterProgressions(build).find((p) => p.listId === build.classId) ??
    effectiveCasterProgressions(build)[0];
  const spellAbility = primaryProgression?.spellAbility ?? summary.cls.spellAbility;
  const characterContext: CompendiumCharacterContext = {
    name: build.name,
    classId: primaryProgression?.listId ?? build.classId,
    level: primaryProgression?.effectiveTableLevel ?? build.level,
    casterLevel: primaryProgression?.casterLevel ?? build.level,
    ...(spellAbility ? { spellAbilityMod: abilityModifier(summary.scores[spellAbility]) } : {}),
    ...(build.spellFocusSchool ? { spellFocusSchool: build.spellFocusSchool } : {}),
  };
  const comparison = selectedView(build, selectedSlot, selectedBagId);
  const selectedEquippedInst = selectedSlot
    ? findEquippedInstanceForSlot(build, selectedSlot)
    : undefined;
  const selectedClaspBinding = selectedSlot
    ? findWildingClaspBindingForSlotOrInstance(build, {
        targetSlot: selectedSlot,
        ...(selectedEquippedInst ? { targetInstanceId: selectedEquippedInst.instanceId } : {}),
      })
    : undefined;
  const availableClaspCount = useMemo(
    () => listUnboundWildingClaspInstances(build).length,
    [build],
  );
  const selectedItemHasWild = Boolean(
    comparison &&
      (comparison.item.slot === "armor" || comparison.item.slot === "shield") &&
      itemHasWildProperty(
        comparison.item.id,
        selectedEquippedInst ??
          build.inventoryInstances?.find(
            (i) => !i.boundSlot && i.itemId === comparison.item.id,
          ),
        comparison.item.slot,
      ),
  );
  const savedTokenId = build.tokenId ?? defaultTokenForClass(build.classId);
  const pendingTokenId =
    draftToken && draftToken.heroId === build.id && draftToken.tokenId !== savedTokenId
      ? draftToken.tokenId
      : null;
  const previewTokenId = tab === "token" && pendingTokenId ? pendingTokenId : savedTokenId;

  async function save(change: Promise<CharacterBuild>, fallback: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const next = await change;
      onChanged?.(next);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function run(command: EquipmentCommand) {
    const saved = await save(perform(build.id, command), "Não foi possível mudar o equipamento.");
    if (saved) setSelectedBagId(null);
  }

  async function runClasp(command: WildingClaspEquipmentCommand) {
    // Snapshot hosts must provide their own explicit command handler. Never fall back to a global write.
    if (!performClasp || !editable || showingLive) return;
    const saved = await save(
      performClasp(build.id, command),
      "Não foi possível atualizar o Fecho Selvagem.",
    );
    if (saved) setSelectedBagId(null);
  }

  async function saveToken(nextId = pendingTokenId) {
    if (!nextId || busy) return false;
    const saved = await save(
      performToken(build.id, nextId),
      "Não foi possível mudar o token.",
    );
    if (saved) setDraftToken(null);
    return saved;
  }

  async function saveAlignment() {
    if (!editingAlignment || draftAlignment === build.alignment) return;
    const saved = await save(
      performAlignment(build.id, draftAlignment),
      "Não foi possível mudar a tendência.",
    );
    if (saved) setAlignmentEditor(null);
  }

  function openDomainsEditor() {
    setTab("spells");
    setDomainEditRequest((count) => count + 1);
    setError(null);
    panelRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }

  const wideSpellsMode = tab === "spells" && spellsExpanded;

  return (
    <section className={`grid min-w-0 gap-4 overflow-x-hidden text-[#f3e6d0] ${
      wideSpellsMode ? "grid-cols-1" : "lg:grid-cols-[minmax(0,1fr)_minmax(280px,1fr)]"
    }`}>
      <div className="grid min-w-0 gap-4">
        <header className="grid min-w-0 gap-3 rounded-2xl border border-[#3a2a1c] bg-[#18110c] p-3.5">
          {/* Alternância Ficha base | Ficha atual (única ficha física, sem duplicar inventário/grimório) */}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-[#2a1f16] pb-2.5">
            <div
              role="group"
              aria-label="Modo de leitura da ficha"
              className="inline-flex rounded-full border border-[#3a2a1c] bg-[#140f0c] p-0.5 text-xs"
            >
              <button
                type="button"
                data-testid="sheet-mode-base"
                aria-pressed={viewMode === "base"}
                onClick={() => setModeOverride({ heroId: build.id, mode: "base" })}
                className={`rounded-full px-3 py-1 font-medium transition ${
                  viewMode === "base"
                    ? "bg-[#c45c26] text-white"
                    : "text-[#b9a48a] hover:text-[#f3e6d0]"
                }`}
              >
                Ficha base
              </button>
              <button
                type="button"
                data-testid="sheet-mode-current"
                aria-pressed={viewMode === "current"}
                onClick={() => setModeOverride({ heroId: build.id, mode: "current" })}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition ${
                  viewMode === "current"
                    ? "bg-[#c45c26] text-white"
                    : "text-[#b9a48a] hover:text-[#f3e6d0]"
                }`}
              >
                <span>Ficha atual</span>
                {hasLiveState && activeEffectCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0 text-[10px] font-semibold ${
                      viewMode === "current"
                        ? "bg-black/25 text-white"
                        : "bg-[#2a1c14] text-[#f0c36a]"
                    }`}
                  >
                    {activeEffectCount}
                  </span>
                )}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {hasLiveState && effectiveSheet ? (
                <>
                  <span className="rounded-full border border-emerald-500/35 bg-emerald-950/45 px-2.5 py-0.5 text-emerald-200">
                    {effectiveSheet.round !== null
                      ? `Rodada ${effectiveSheet.round}`
                      : effectiveSheet.liveStateLabelPt}
                  </span>
                  {effectiveSheet.capabilities.isTransformed &&
                    effectiveSheet.capabilities.transformationLabelPt && (
                      <span className="rounded-full border border-amber-500/45 bg-amber-950/55 px-2.5 py-0.5 text-amber-200">
                        🐺 {effectiveSheet.capabilities.transformationLabelPt}
                      </span>
                    )}
                  {activeEffectCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTab("effects");
                        panelRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
                      }}
                      className="rounded-full border border-[#d4a054]/50 bg-[#241a12] px-2.5 py-0.5 font-medium text-[#f0c36a] hover:border-[#f0c36a]"
                    >
                      Efeitos ({activeEffectCount})
                    </button>
                  )}
                </>
              ) : (
                <span
                  data-testid="sheet-no-live-state"
                  className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-0.5 text-[#9b866e]"
                >
                  Sem combate/sessão ativa
                </span>
              )}
            </div>
          </div>

          {viewMode === "current" && !hasLiveState && (
            <p
              role="status"
              data-testid="sheet-no-live-banner"
              className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[11px] text-[#b9a48a]"
            >
              <strong className="text-[#f0c36a]">Sem combate/sessão ativa:</strong> exibindo a ficha
              base registrada, sem aplicar efeitos temporários hipotéticos.
            </p>
          )}

          {showingLive && effectiveSheet && (
            <div
              data-testid="sheet-live-banner"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-[11px] text-[#c9b498]"
            >
              <span>
                {effectiveSheet.liveStateLabelPt} · valores atuais somente leitura (toque em qualquer
                atributo para ver a composição).
                {effectiveSheet.capabilities.equipmentMelded
                  ? (() => {
                      const preserved = (effectiveSheet.equipmentStatus?.items ?? []).filter(
                        (i) =>
                          i.status === "preserved-wild" || i.status === "preserved-clasp",
                      );
                      return preserved.length > 0
                        ? ` Equipamento mesclado na forma atual (${preserved.length} preservado(s): ${preserved.map((p) => p.namePt).join(", ")}).`
                        : " Equipamento mesclado na forma atual.";
                    })()
                  : ""}
              </span>
              {editable && (
                <button
                  type="button"
                  onClick={() => setModeOverride({ heroId: build.id, mode: "base" })}
                  className="shrink-0 text-[#f0c36a] underline hover:text-white"
                >
                  Ir para Ficha base (editar)
                </button>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <button
                type="button"
                disabled={!permanentEditable}
                title={permanentEditable ? "Editar retrato e características físicas" : build.name}
                onClick={() => {
                  if (!permanentEditable) return;
                  setTab("profile");
                  setError(null);
                  panelRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
                }}
                className="group relative shrink-0 disabled:cursor-default"
              >
                <CharacterAvatar
                  name={build.name}
                  portrait={build.portrait}
                  characterId={build.id}
                  tokenId={savedTokenId}
                  size="lg"
                  shape="rounded"
                  framed
                />
                {permanentEditable && (
                  <span className="absolute inset-x-1 bottom-1 rounded-md bg-[#140f0c]/85 px-1 py-0.5 text-[10px] font-medium text-[#d4a054] opacity-0 transition group-hover:opacity-100">
                    Retrato
                  </span>
                )}
              </button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-2">
                  <h2 className="text-2xl font-semibold text-[#d4a054]">{build.name}</h2>
                  {build.profile?.title && (
                    <span className="text-xs italic text-[#c9af8c]">“{build.profile.title}”</span>
                  )}
                </div>
                {build.ownerName && (
                  <p className="text-[11px] uppercase tracking-wider text-[#9b866e]">
                    Jogador: <span className="text-[#e6d7be]">{build.ownerName}</span>
                  </p>
                )}
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-[#b9a48a]">
                  <p>
                    {summary.race.name} {formatClassSummaryPt(build)} · {ALIGNMENT_LABEL[build.alignment]}
                  </p>
                  {effectiveAlignmentEditable && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setError(null);
                        setAlignmentEditor((current) =>
                          current?.heroId === build.id
                            ? null
                            : { heroId: build.id, alignment: build.alignment },
                        );
                      }}
                      className="rounded-full border border-[#3a2a1c] px-2.5 py-0.5 text-[11px] text-[#d4a054] hover:border-[#d4a054] disabled:opacity-40"
                    >
                      {editingAlignment ? "Fechar tendência" : "Editar tendência"}
                    </button>
                  )}
                </div>
                {(deity || isCauseDeity) && (
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#b9a48a]">
                    <span className="text-[#d4a054]">Religião:</span>
                    <span className="text-[#f0e2c0]">
                      {deity
                        ? `${deity.name} (${deity.titlePt} · Arma predileta: ${deity.favoredWeaponPt})`
                        : "Causa ou Ideal"}
                    </span>
                  </div>
                )}
                {(activeDomains.length > 0 || selectableDomainLimit > 0) && (
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[#b9a48a]">
                    <span className="text-[#d4a054]">Domínios:</span>
                    {activeDomains.length > 0 ? (
                      activeDomains.map((domId) => {
                        const def = getClericDomain(domId);
                        return (
                          <span
                            key={domId}
                            title={def?.grantedPowerPt}
                            className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2 py-0.5 text-[11px] text-[#f0e2c0]"
                          >
                            {def?.shortName ?? domId}
                          </span>
                        );
                      })
                    ) : (
                      <span className="text-[#9b866e]">nenhum</span>
                    )}
                    {permanentEditable && selectableDomainLimit > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={openDomainsEditor}
                        className="rounded-full border border-[#3a2a1c] px-2 py-0.5 text-[11px] text-[#d4a054] hover:border-[#d4a054] disabled:opacity-40"
                      >
                        Editar domínios
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="text-right text-sm text-[#f3e6d0]">
              {showingLive && effectiveSheet ? (
                <p>
                  PV {effectiveSheet.hp.currentHp}/{effectiveSheet.hp.currentMaxHp}
                  {effectiveSheet.hp.tempHp > 0 ? (
                    <span className="ml-1 text-xs font-medium text-emerald-300">
                      (+{effectiveSheet.hp.tempHp} temp)
                    </span>
                  ) : null}{" "}
                  · CA{" "}
                  <span className="font-semibold">
                    {effectiveSheet.ac.currentlyFlatFooted
                      ? effectiveSheet.ac.currentEffectiveAc
                      : effectiveSheet.ac.normal.current}
                  </span>
                  {effectiveSheet.ac.normal.delta !== 0 && !effectiveSheet.ac.currentlyFlatFooted ? (
                    <span
                      className={`ml-1 text-xs font-semibold ${
                        effectiveSheet.ac.normal.delta > 0 ? "text-emerald-300" : "text-rose-300"
                      }`}
                    >
                      ({formatSigned(effectiveSheet.ac.normal.delta)})
                    </span>
                  ) : null}{" "}
                  · XP {build.xp.toLocaleString("pt-BR")}
                  {build.goldCp !== undefined ? ` · ${formatCp(build.goldCp)}` : ""}
                </p>
              ) : (
                <p>
                  PV {combat ? `${combat.hp}/${combat.maxHp}` : summary.hp} · CA {summary.ac} · XP{" "}
                  {build.xp.toLocaleString("pt-BR")}
                  {build.goldCp !== undefined ? ` · ${formatCp(build.goldCp)}` : ""}
                </p>
              )}
              {build.abilityMethod === "rolled-4d6" && (
                <span className="mt-1 inline-block rounded-full border border-[#d4a054]/40 bg-[#2a1c14] px-2 py-0.5 text-[10px] text-[#efc383]">
                  Atributos rolados (4d6)
                </span>
              )}
            </div>
          </div>

          {/* Faixa clássica de Dados Básicos Físicos */}
          {activeGmAlignmentExceptions.length > 0 && (
            <div
              data-testid="sheet-gm-alignment-exception-banner"
              className="rounded-xl border border-amber-600/60 bg-amber-950/30 px-3 py-2 text-[11px] text-amber-100"
            >
              <p className="font-semibold text-[#f0c36a]">
                Exceção individual de tendência do Mestre ativa nesta campanha
              </p>
              <ul className="mt-1 space-y-0.5 text-[#e6d5bd]">
                {activeGmAlignmentExceptions.map((ex) => (
                  <li key={ex.id}>
                    <strong>{ex.prestigeClassName}</strong> ({ex.allowedAlignment} ·{" "}
                    {ALIGNMENT_LABEL[ex.allowedAlignment]}) — {ex.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <dl className="grid grid-cols-3 gap-1.5 border-t border-[#2a1f16] pt-2.5 text-[11px] sm:grid-cols-4">
            <div className="rounded-lg bg-[#140f0c] px-2 py-1">
              <dt className="text-[9px] uppercase tracking-wider text-[#9b866e]">Tamanho</dt>
              <dd className="truncate text-[#f3e6d0]">
                {showingLive && effectiveSheet?.size.changed
                  ? `${SIZE_LABEL_PT[effectiveSheet.size.current]} (base ${SIZE_LABEL_PT[effectiveSheet.size.base]})`
                  : SIZE_LABEL_PT[summary.race.size]}
              </dd>
            </div>
            {build.profile?.gender && (
              <div className="rounded-lg bg-[#140f0c] px-2 py-1">
                <dt className="text-[9px] uppercase tracking-wider text-[#9b866e]">Gênero</dt>
                <dd className="truncate text-[#f3e6d0]">{build.profile.gender}</dd>
              </div>
            )}
            {build.profile?.age !== undefined && (
              <div className="rounded-lg bg-[#140f0c] px-2 py-1">
                <dt className="text-[9px] uppercase tracking-wider text-[#9b866e]">Idade</dt>
                <dd className="truncate text-[#f3e6d0]" title={ageCategoryPt(build.raceId, build.profile.age)}>
                  {build.profile.age} anos
                </dd>
              </div>
            )}
            {build.profile?.heightCm !== undefined && (
              <div className="rounded-lg bg-[#140f0c] px-2 py-1">
                <dt className="text-[9px] uppercase tracking-wider text-[#9b866e]">Altura</dt>
                <dd className="truncate text-[#f3e6d0]">{build.profile.heightCm} cm</dd>
              </div>
            )}
            {build.profile?.weightKg !== undefined && (
              <div className="rounded-lg bg-[#140f0c] px-2 py-1">
                <dt className="text-[9px] uppercase tracking-wider text-[#9b866e]">Peso</dt>
                <dd className="truncate text-[#f3e6d0]">{build.profile.weightKg} kg</dd>
              </div>
            )}
            {build.profile?.eyes && (
              <div className="rounded-lg bg-[#140f0c] px-2 py-1">
                <dt className="text-[9px] uppercase tracking-wider text-[#9b866e]">Olhos</dt>
                <dd className="truncate text-[#f3e6d0]">{build.profile.eyes}</dd>
              </div>
            )}
            {build.profile?.hair && (
              <div className="rounded-lg bg-[#140f0c] px-2 py-1">
                <dt className="text-[9px] uppercase tracking-wider text-[#9b866e]">Cabelo</dt>
                <dd className="truncate text-[#f3e6d0]">{build.profile.hair}</dd>
              </div>
            )}
            {build.profile?.skin && (
              <div className="rounded-lg bg-[#140f0c] px-2 py-1">
                <dt className="text-[9px] uppercase tracking-wider text-[#9b866e]">Pele</dt>
                <dd className="truncate text-[#f3e6d0]">{build.profile.skin}</dd>
              </div>
            )}
            {!build.profile && permanentEditable && (
              <button
                type="button"
                onClick={() => {
                  setTab("profile");
                  panelRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
                }}
                className="col-span-2 rounded-lg border border-dashed border-[#4a3624] bg-[#140f0c] px-2.5 py-1 text-left text-[11px] text-[#d4a054] hover:border-[#d4a054] sm:col-span-3"
              >
                + Preencher idade, altura, peso, olhos, cabelo, pele e retrato
              </button>
            )}
          </dl>
        </header>
        {editingAlignment && (
          <div className="grid gap-2.5 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#d4a054]">Alterar tendência</span>
              <span className="text-[11px] text-[#9b866e]">
                Atual: {ALIGNMENT_LABEL[build.alignment]}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {ALIGNMENTS.map((item) => {
                const restriction = alignmentRestrictionForBuild(build, item.id, {
                  approvedPrestigeAlignmentExceptions: effectiveApprovedPrestigeAlignmentExceptions,
                });
                const selected = draftAlignment === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={busy || Boolean(restriction)}
                    title={restriction ?? item.label}
                    aria-pressed={selected}
                    onClick={() => {
                      setError(null);
                      setAlignmentEditor({ heroId: build.id, alignment: item.id });
                    }}
                    className={`rounded-lg border px-2 py-1.5 text-center text-[11px] disabled:cursor-not-allowed disabled:opacity-35 ${
                      selected
                        ? "border-[#c45c26] bg-[#2a1c14] text-[#f3e6d0]"
                        : "border-[#3a2a1c] bg-[#18110c] text-[#b9a48a] hover:border-[#d4a054]/60"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            {ALIGNMENTS.some(
              (item) =>
                alignmentRestrictionForBuild(build, item.id, {
                  approvedPrestigeAlignmentExceptions: effectiveApprovedPrestigeAlignmentExceptions,
                }) !== null,
            ) && (
              <p className="text-[11px] text-[#9b866e]">
                Opções desativadas conflitam com os requisitos de tendência das classes ativas.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setAlignmentEditor(null)}
                className="rounded-full border border-[#3a2a1c] px-3 py-1 text-[11px] text-[#b9a48a]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy || draftAlignment === build.alignment}
                onClick={() => void saveAlignment()}
                className="rounded-full bg-[#c45c26] px-3 py-1 text-[11px] text-white disabled:opacity-40"
              >
                Salvar tendência
              </button>
            </div>
          </div>
        )}
        {party && party.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {party.map((hero) => (
              <button
                key={hero.id}
                type="button"
                className={`rounded-full px-3 py-1 text-xs ${
                  hero.id === build.id ? "bg-[#c45c26] text-white" : "bg-[#3a2a1c] text-[#b9a48a]"
                }`}
                onClick={() => {
                  setSelectedSlot(null);
                  setSelectedBagId(null);
                  setDraftToken(null);
                  setAlignmentEditor(null);
                  setModeOverride(null);
                  setError(null);
                  onSelectHero?.(hero.id);
                }}
              >
                {hero.name}
              </button>
            ))}
          </div>
        )}
        {!wideSpellsMode && (
          <>
        <PaperDoll
          build={build}
          selectedSlot={selectedSlot}
          editable={editable}
          tokenId={previewTokenId}
          choosing={tab === "token"}
          previewing={Boolean(tab === "token" && pendingTokenId)}
          equipmentStatus={showingLive ? effectiveSheet?.equipmentStatus : undefined}
          onSelect={(slot) => {
            setSelectedSlot(slot);
            setSelectedBagId(null);
            setDraftToken(null);
            setTab("bag");
          }}
          onDropItem={(itemId, slot) => {
            if (!editable) return;
            void run({ action: "equip", itemId, slot });
          }}
          onEditToken={
            effectiveTokenEditable && tab !== "token"
              ? () => {
                  setTab("token");
                  setError(null);
                  panelRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
                }
              : undefined
          }
        />
        <StatBlock
          key={`${build.id}:${viewMode}`}
          summary={summary}
          effectiveSheet={effectiveSheet}
          viewMode={showingLive ? "current" : "base"}
        />
          </>
        )}
      </div>
      <div ref={panelRef} className="grid min-w-0 content-start gap-3">
        {sandboxMode && (
          <p className="rounded-xl border border-amber-500/35 bg-amber-950/35 px-3 py-2 text-xs text-amber-100">
            <strong>Arena Sandbox:</strong> loja, talentos, classes, grimório e edições permanentes estão bloqueados neste treino. Ajustes de equipamento valem apenas nesta partida.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["bag", "Mochila"],
              ["shop", "Loja"],
              ["classes", "Classes"],
              ["feats", "Talentos"],
              ["skills", "Perícias"],
              ["spells", "Magias"],
              ["effects", activeEffectCount > 0 ? `Efeitos (${activeEffectCount})` : "Efeitos"],
              ["profile", "Perfil"],
              ["token", "Token"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`rounded-full px-3 py-1 text-xs ${tab === id ? "bg-[#c45c26] text-white" : "border border-[#3a2a1c] text-[#b9a48a]"}`}
              onClick={() => {
                setTab(id);
                if (id !== "token") setDraftToken(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "bag" && (
          <BagPanel
            build={build}
            ids={build.bag ?? []}
            selectedId={selectedBagId}
            editable={editable}
            onSelect={(id) => {
              setSelectedBagId(id);
              setSelectedSlot(null);
            }}
            onUse={(id) => void run({ action: "equip", itemId: id })}
          />
        )}
        {tab === "shop" && (
          <UniversalShopPanel
            build={build}
            editable={permanentEditable}
            performShop={performShop}
            onChanged={onChanged}
            onEquipItem={(itemId) => void run({ action: "equip", itemId })}
          />
        )}
        {tab === "classes" && (
          <ClassesPanel
            build={build}
            editable={permanentEditable && !showingLive}
            gmRitualEditable={Boolean(gmRitualEditable && !sandboxMode && !showingLive)}
            approvedPrestigeAlignmentExceptions={effectiveApprovedPrestigeAlignmentExceptions}
            performClass={performClass}
            onChanged={onChanged}
            onEditDomains={permanentEditable && selectableDomainLimit > 0 ? openDomainsEditor : undefined}
          />
        )}
        {tab === "feats" && (
          <FeatsPanel
            key={build.id}
            build={build}
            editable={effectiveFeatsEditable}
            busy={busy}
            onSave={(selection) =>
              save(performFeats(build.id, selection), "Não foi possível mudar os talentos.")
            }
          />
        )}
        {tab === "skills" && (
          <SkillsPanel
            skills={summary.skills}
            effectiveSkills={effectiveSheet?.skills}
            viewMode={showingLive ? "current" : "base"}
          />
        )}
        {tab === "spells" && (
          <SpellsPanel
            spells={build.spells}
            runtime={
              grimoireCombatant
                ? {
                    source: combat?.combatant ? "combat" : "session",
                    round: combat?.combatState?.round,
                    preparedEntries: grimoireCombatant.preparedEntries,
                    spellSlots: grimoireCombatant.spellSlots,
                    legacyRemaining: grimoireCombatant.spells,
                    turnUndeadRemaining: grimoireCombatant.turnUndeadRemaining,
                    greaterTurningRemaining: grimoireCombatant.greaterTurningRemaining,
                    greaterTurningMax: grimoireCombatant.greaterTurningMax,
                  }
                : null
            }
            character={characterContext}
            build={build}
            editable={permanentEditable && !showingLive}
            gmRitualEditable={Boolean(gmRitualEditable && !sandboxMode && !showingLive)}
            effectiveSpellcasting={effectiveSheet?.spellcasting}
            effectiveAbilities={effectiveSheet?.abilities}
            effectiveActiveEffects={showingLive ? effectiveSheet?.activeEffects ?? [] : []}
            viewMode={showingLive ? "current" : "base"}
            expandedLayout={spellsExpanded}
            onToggleExpandedLayout={() => setSpellsExpanded((v) => !v)}
            inCombat={Boolean(combat?.combatant && (combat.combatState?.status ?? "active") === "active")}
            liveAnyspellPreparations={authorizedAnyspellPreparations}
            spentPreparedEntryIds={authorizedSpentPreparedEntryIds}
            anyspellSurface={anyspellSurface ?? (sandboxMode ? "arena-sandbox" : "sheet")}
            explorationClockMinutes={explorationClockMinutes}
            showAnyspellDetails={canInspectPrivateAnyspell}
            effectiveArcaneSpellFailurePercent={showingLive && canInspectPrivateAnyspell ? grimoireCombatant?.arcaneSpellFailurePercent : undefined}
            allowGmAnyspellSource={Boolean(gmRitualEditable && !sandboxMode && canInspectPrivateAnyspell)}
            onPrepareAnyspell={canInspectPrivateAnyspell && (showingLive || !hasLiveState) ? onPrepareAnyspell : undefined}
            onClearAnyspell={canInspectPrivateAnyspell && (showingLive || !hasLiveState) ? onClearAnyspell : undefined}
            onCastManualAnyspell={canInspectPrivateAnyspell && showingLive ? onCastManualAnyspell : undefined}
            performGrimoire={performGrimoire}
            performClass={performClass}
            openDomainsSignal={domainEditRequest}
            onChanged={onChanged}
          />
        )}
        {tab === "effects" && (
          <ActiveEffectsPanel
            effects={effectiveSheet?.activeEffects ?? []}
            hasLiveState={hasLiveState}
            liveStateLabelPt={effectiveSheet?.liveStateLabelPt}
          />
        )}
        {tab === "profile" && (
          <ProfilePanel
            key={build.id}
            build={build}
            editable={permanentEditable}
            busy={busy}
            onSave={(input) =>
              save(performProfile(build.id, input), "Não foi possível salvar o perfil.")
            }
          />
        )}
        {tab === "token" && (
          <TokenPanel
            key={build.id}
            build={build}
            selectedTokenId={previewTokenId}
            editable={effectiveTokenEditable}
            busy={busy}
            onSelect={(nextTokenId) => {
              if (busy) return;
              setError(null);
              setDraftToken(
                nextTokenId === savedTokenId ? null : { heroId: build.id, tokenId: nextTokenId },
              );
            }}
            onCancel={() => {
              setError(null);
              setDraftToken(null);
            }}
            onSave={saveToken}
          />
        )}
        {tab === "bag" && (
          <ItemCompare
            comparison={comparison}
            editable={editable}
            busy={busy}
            equippedSlot={Boolean(selectedSlot && equippedItem(build, selectedSlot))}
            hasWildProperty={selectedItemHasWild}
            isWildingClaspItem={comparison?.item.id === WILDING_CLASP_ITEM_ID}
            claspAttached={Boolean(selectedClaspBinding)}
            canAttachClasp={Boolean(
              performClasp &&
                selectedSlot &&
                canAttachWildingClaspToSlot(selectedSlot) &&
                equippedItem(build, selectedSlot) &&
                !showingLive,
            )}
            availableClaspCount={availableClaspCount}
            onEquip={(slot) => {
              if (!selectedBagId) return;
              void run({ action: "equip", itemId: selectedBagId, slot: slot ?? comparison?.slot ?? undefined });
            }}
            onUnequip={() => {
              if (!selectedSlot || selectedSlot === "weapon") return;
              void run({ action: "unequip", slot: selectedSlot });
            }}
            onAttachClasp={performClasp && !showingLive ? () => {
              if (!selectedSlot) return;
              void runClasp({
                action: "attach-clasp",
                targetSlot: selectedSlot,
                ...(selectedEquippedInst ? { targetInstanceId: selectedEquippedInst.instanceId } : {}),
              });
            } : undefined}
            onDetachClasp={performClasp && !showingLive ? () => {
              if (!selectedSlot) return;
              void runClasp({
                action: "detach-clasp",
                targetSlot: selectedSlot,
                ...(selectedEquippedInst ? { targetInstanceId: selectedEquippedInst.instanceId } : {}),
              });
            } : undefined}
          />
        )}
        {tab === "bag" && campaignArtifacts && campaignArtifacts.length > 0 && (
          <section
            aria-label="Artefatos da campanha no equipamento"
            className="space-y-2 rounded-xl border border-[#d4a054]/45 bg-[#1a120c] p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#f0c36a]">
                Artefatos Portados ({campaignArtifacts.length})
              </h3>
              <span className="text-[10px] text-[#9b866e]">Integrados ao equipamento</span>
            </div>
            <div className="space-y-2">
              {campaignArtifacts.map((art) => {
                const equippable = isEquippableArtifactSlot(art.slot);
                const isEquipped = art.equipState === "equipped";
                return (
                  <div
                    key={art.instanceId}
                    className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#f0c36a]">{art.name}</span>{" "}
                        {art.homebrew && (
                          <span className="rounded bg-[#2b1e12] px-1.5 py-0.5 text-[9px] text-[#d4a054]">
                            Homebrew
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] ${
                            isEquipped
                              ? "bg-emerald-950/70 text-emerald-300"
                              : "bg-[#241a12] text-[#b9a48a]"
                          }`}
                        >
                          {isEquipped ? "Equipado" : "Na mochila"}
                        </span>
                        {editable && equippable && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (isEquipped) {
                                const slotToUnequip: EquipSlot =
                                  art.slot === "ring" ? "ring1" : (art.slot as EquipSlot);
                                if (slotToUnequip !== "weapon") {
                                  void run({ action: "unequip", slot: slotToUnequip });
                                }
                              } else {
                                void run({ action: "equip", itemId: art.inventoryItemId });
                              }
                            }}
                            className="rounded-full border border-[#d4a054]/50 px-2 py-0.5 text-[10px] text-[#f0c36a] hover:bg-[#2b1e12] disabled:opacity-40"
                          >
                            {isEquipped ? "Guardar" : "Equipar"}
                          </button>
                        )}
                      </div>
                    </div>
                    {art.descriptionPublic && (
                      <p className="text-[11px] text-[#c9b498]">{art.descriptionPublic}</p>
                    )}
                    {art.powers.length > 0 && (
                      <div className="space-y-1 border-t border-[#2a1f16] pt-1.5">
                        {art.powers.map((p) => {
                          const canActivate =
                            Boolean(onActivateArtifactPower) &&
                            art.identified &&
                            (!p.conditions.requireEquipped || isEquipped) &&
                            (p.remainingUses === null || p.remainingUses > 0) &&
                            (p.kind === "substitute-prepared-spell" ||
                              (p.kind === "gm-adjudicated" && Boolean(p.adjudicatedConfig?.allowPlayerTrigger)));
                          return (
                            <div
                              key={p.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#1a120e] px-2.5 py-1.5"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="font-medium text-[#f3e6d0]">
                                  {p.name}{" "}
                                  <span className="text-[10px] text-[#d4a054]">
                                    {p.maxUses === null
                                      ? "· Ilimitado"
                                      : `· ${p.remainingUses}/${p.maxUses}`}
                                  </span>
                                </p>
                                {p.descriptionPublic && (
                                  <p className="text-[10px] text-[#9b866e]">{p.descriptionPublic}</p>
                                )}
                              </div>
                              {canActivate && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => onActivateArtifactPower?.(art, p)}
                                  className="shrink-0 rounded-lg bg-[#c45c26] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#d9692f] disabled:opacity-40"
                                >
                                  Ativar
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
        {tab === "bag" && campaignRevelations && campaignRevelations.length > 0 && (
          <section
            aria-label="Visões e revelações recebidas"
            className="space-y-1.5 rounded-xl border border-amber-700/45 bg-[#1b140d] p-3 text-xs"
          >
            <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              Visões & Revelações ({campaignRevelations.length})
            </h3>
            {campaignRevelations.map((rev) => (
              <div key={rev.id} className="rounded-lg bg-[#140f0c] p-2.5">
                <p className="font-semibold text-[#f0c36a]">
                  {rev.title} <span className="text-[10px] font-normal text-[#9b866e]">· {rev.artifactName}</span>
                </p>
                <p className="mt-1 whitespace-pre-wrap text-[11px] text-[#e6d7be]">{rev.text}</p>
              </div>
            ))}
          </section>
        )}
        <p className="text-xs text-[#b9a48a]">
          {summary.weaponLabel} · {formatSigned(summary.attack)} · {summary.armorLabel}
          {summary.shield.id !== "none" ? ` · ${summary.shieldLabel}` : ""}
        </p>
        {error && <p className="text-sm text-red-400">{error}</p>}
        {!editable && <p className="text-xs text-[#b9a48a]">Durante a luta a ficha fica só para consulta.</p>}
      </div>
    </section>
  );
}

function selectedView(
  build: CharacterBuild,
  slot: EquipSlot | null,
  bagId: string | null,
): ItemComparison | null {
  if (bagId) return compareItem(build, bagId);
  if (!slot) return null;
  const item = equippedItem(build, slot);
  if (!item) return null;
  const summary = summarizeBuild(build);
  return {
    ok: true,
    item,
    slot,
    equipped: item,
    ac: { from: summary.ac, to: summary.ac },
    attack: { from: summary.attack, to: summary.attack },
    metrics: equipmentComparisonMetrics(build, build),
  };
}
