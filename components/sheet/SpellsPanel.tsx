"use client";

import { useEffect, useMemo, useState } from "react";
import { useCompendium } from "@/components/compendium/CompendiumContext";
import {
  runCharacterClassCommand,
  type ClassLevelCommandInput,
} from "@/lib/client/classes";
import { fetchCompendiumSearch } from "@/lib/client/compendium";
import {
  runCharacterGrimoireCommand,
  type GrimoireCommandInput,
} from "@/lib/client/grimoire";
import {
  SPELL_ROLE_PT,
  formatSpellListPt,
  type CompendiumCharacterContext,
  type CompendiumSearchItem,
  type CompendiumSpellRole,
} from "@/lib/data/compendium/display";
import {
  CLERIC_CORE_DOMAINS,
  RADIANT_BONUS_DOMAINS,
  SCHOOL_PT,
  SPELL_COMPENDIUM_GM_DOMAINS,
  SPELL_DOMAIN_GM_APPROVAL_ID,
} from "@/lib/data/compendium/glossary";
import {
  SPELLS,
  clericDomainDeityError,
  domainAlignmentError,
  getClericDomain,
  getDeity,
} from "@/lib/data/srd";
import {
  buildGrimoireView,
  type GrimoirePreparedOccurrence,
  type GrimoireRuntimeSnapshot,
} from "@/lib/game/grimoire-view";
import { classLevelOf } from "@/lib/game/multiclass";
import { getWarlockInvocation } from "@/lib/rules/warlock";
import type { AnyspellPreparationMeta, CharacterBuild } from "@/lib/rules/types";
import {
  classifyEffectDuration,
  sanitizeActiveEffectsForViewer,
  type EffectiveActiveEffectItem,
  type EffectiveSheetView,
  type EffectiveSpellProgressionView,
} from "@/lib/rules/effective-sheet";
import { CircleTabs, type SelectedCircleFilter } from "./grimoire/CircleTabs";
import { GrimoireOverview, type GrimoireViewMode } from "./grimoire/GrimoireOverview";
import { PreparedCircleCard, type SlotPickerRequest } from "./grimoire/PreparedCircleCard";
import { SlotPicker } from "./grimoire/SlotPicker";
import { SpellCapabilityBadge, SpellCapabilityLegend } from "./grimoire/SpellCapabilityBadge";

const CATALOG_PAGE_SIZE = 24;

const BONUS_TYPE_PT: Record<string, string> = {
  armor: "Armadura",
  shield: "Escudo",
  natural: "Armadura Natural",
  deflection: "Deflexão",
  resistance: "Resistência",
  enhancement: "Melhoria",
  competence: "Competência",
  luck: "Sorte",
  morale: "Moral",
  dodge: "Esquiva",
  insight: "Intuição",
  sacred: "Sagrado",
  profane: "Profano",
  untyped: "Sem tipo",
};
import { anyspellDomainEntryId, isAnyspellSpellId } from "@/lib/rules/anyspell";
import { AnyspellDomainSlotCard, type AnyspellPreparePayload, type AnyspellUiSurface } from "./AnyspellDomainSlotCard";

export function SpellsPanel({
  spells,
  remaining,
  runtime,
  character,
  build,
  editable = false,
  gmRitualEditable = false,
  inCombat = false,
  openDomainsSignal = 0,
  effectiveSpellcasting,
  effectiveAbilities,
  effectiveActiveEffects,
  viewMode = "base",
  expandedLayout,
  onToggleExpandedLayout,
  liveAnyspellPreparations,
  spentPreparedEntryIds,
  anyspellSurface = "sheet",
  explorationClockMinutes,
  onPrepareAnyspell,
  onClearAnyspell,
  onCastManualAnyspell,
  allowGmAnyspellSource = gmRitualEditable,
  showAnyspellDetails = true,
  effectiveArcaneSpellFailurePercent,
  onChanged,
  performGrimoire = runCharacterGrimoireCommand,
  performClass = runCharacterClassCommand,
}: {
  spells: string[];
  remaining?: { id: string; remaining: number }[];
  runtime?: GrimoireRuntimeSnapshot | null;
  character?: CompendiumCharacterContext;
  build?: CharacterBuild;
  editable?: boolean;
  gmRitualEditable?: boolean;
  inCombat?: boolean;
  openDomainsSignal?: number;
  effectiveSpellcasting?: readonly EffectiveSpellProgressionView[];
  effectiveAbilities?: EffectiveSheetView["abilities"];
  effectiveActiveEffects?: readonly EffectiveActiveEffectItem[];
  viewMode?: "base" | "current";
  expandedLayout?: boolean;
  onToggleExpandedLayout?: () => void;
  liveAnyspellPreparations?: Readonly<Record<string, AnyspellPreparationMeta>>;
  spentPreparedEntryIds?: readonly string[];
  anyspellSurface?: AnyspellUiSurface;
  explorationClockMinutes?: number;
  onPrepareAnyspell?: (payload: AnyspellPreparePayload) => Promise<boolean>;
  onClearAnyspell?: (entryId: string, domainSlotCircle: 3 | 6) => Promise<boolean>;
  onCastManualAnyspell?: (entryId: string, prep: AnyspellPreparationMeta) => Promise<boolean>;
  allowGmAnyspellSource?: boolean;
  showAnyspellDetails?: boolean;
  effectiveArcaneSpellFailurePercent?: number;
  onChanged?: (next: CharacterBuild) => void;
  performGrimoire?: (id: string, command: GrimoireCommandInput) => Promise<CharacterBuild>;
  performClass?: (id: string, command: ClassLevelCommandInput) => Promise<CharacterBuild>;
}) {
  const { openEntry } = useCompendium();

  // Derive effective runtime snapshot (prefer structured runtime; fallback to legacy remaining only if explicitly provided)
  const effectiveRuntime: GrimoireRuntimeSnapshot | null = useMemo(() => {
    if (runtime) return runtime;
    if (remaining && remaining.length > 0) {
      return { source: "combat", legacyRemaining: remaining };
    }
    return null;
  }, [runtime, remaining]);

  const grimoireView = useMemo(() => {
    if (!build) return null;
    const view = buildGrimoireView(build, effectiveRuntime);
    if (viewMode !== "current" || !effectiveSpellcasting?.length) return view;
    // Only overlay measured NC/CD and ability eligibility. Prepared capacity,
    // occurrence identities and consumed slots remain the canonical grimoire.
    return {
      ...view,
      progressions: view.progressions.map((progression) => {
        const live = effectiveSpellcasting.find((item) => item.listId === progression.listId);
        if (!live) return progression;
        return {
          ...progression,
          casterLevel: live.currentCasterLevel,
          spellAbilityMod: live.currentAbilityMod,
          spellAbilityScore: effectiveAbilities?.[progression.spellAbility].currentScore ?? progression.spellAbilityScore,
          circles: progression.circles.map((circle) => {
            const dc = live.dcByCircle.find((item) => item.circle === circle.circle);
            if (!dc) return circle;
            return {
              ...circle,
              dc: dc.currentDc,
              dcDelta: dc.delta,
              capacity: {
                ...circle.capacity,
                abilityEligible: dc.canCastByAbility,
                blockedReasonPt: !dc.canCastByAbility
                  ? `Atributo de conjuração atual insuficiente (${circle.capacity.abilityRequired} exigido).`
                  : circle.capacity.tableUnlocked ? null : circle.capacity.blockedReasonPt,
              },
            };
          }),
        };
      }),
    };
  }, [build, effectiveRuntime, viewMode, effectiveSpellcasting, effectiveAbilities]);
  // In CharacterSheet, use the Ficha Viva projection verbatim. Standalone
  // previews use canonical duration + fail-closed player visibility only.
  const visibleEffects = useMemo(() => effectiveActiveEffects !== undefined
    ? effectiveActiveEffects.map((effect) => ({
        id: effect.id, label: effect.name, bonusLabel: effect.bonusTypeLabelPt, duration: effect.duration,
      }))
    : sanitizeActiveEffectsForViewer(effectiveRuntime?.activeEffects, { viewerRole: "player", isOwner: true }).map((effect) => ({
        id: effect.id, label: effect.label ?? effect.effectSpecId,
        bonusLabel: effect.bonusType ? BONUS_TYPE_PT[effect.bonusType] ?? effect.bonusType : undefined,
        duration: classifyEffectDuration(effect),
      })), [effectiveActiveEffects, effectiveRuntime]);

  // Selected class progression (for multiclass)
  const [selectedListId, setSelectedListId] = useState<string>("");
  const activeProgression = useMemo(() => {
    if (!grimoireView || grimoireView.progressions.length === 0) return null;
    if (selectedListId) {
      const found = grimoireView.progressions.find((p) => p.listId === selectedListId);
      if (found) return found;
    }
    return (
      grimoireView.progressions.find((p) => p.listId === build?.classId) ??
      grimoireView.progressions[0] ??
      null
    );
  }, [grimoireView, selectedListId, build?.classId]);

  // Mode switcher (prepare | known | spellbook | catalog | combat)
  const [userMode, setUserMode] = useState<GrimoireViewMode | null>(null);
  const effectiveMode: GrimoireViewMode = useMemo(() => {
    if (!activeProgression) return "prepare";
    const isSpontaneous = activeProgression.casting === "spontaneous";
    const hasCombat = Boolean(grimoireView?.hasRuntimeSnapshot);

    if (userMode) {
      if (userMode === "combat" && !hasCombat) {
        return isSpontaneous ? "known" : "prepare";
      }
      if (userMode === "spellbook" && !activeProgression.usesSpellbook) {
        return isSpontaneous ? "known" : "prepare";
      }
      if (userMode === "known" && !isSpontaneous) return "prepare";
      if (userMode === "prepare" && isSpontaneous) return "known";
      return userMode;
    }
    if (hasCombat) return "combat";
    return isSpontaneous ? "known" : "prepare";
  }, [activeProgression, grimoireView?.hasRuntimeSnapshot, userMode]);

  // Circle navigation & expansion state
  const [selectedCircle, setSelectedCircle] = useState<SelectedCircleFilter>("all");
  const [showLockedCircles, setShowLockedCircles] = useState(false);
  const [expandedCircles, setExpandedCircles] = useState<Record<number, boolean> | null>(null);
  const [capabilityLegendOpen, setCapabilityLegendOpen] = useState(false);

  // Active slot picker state
  const [pickerRequest, setPickerRequest] = useState<SlotPickerRequest | null>(null);

  // Domains collapsible + editor state (preserves openDomainsSignal and existing tests)
  const [domainsDetailsOpen, setDomainsDetailsOpen] = useState(false);
  const [editingDomains, setEditingDomains] = useState(() => openDomainsSignal > 0);
  const [lastDomainsSignal, setLastDomainsSignal] = useState(openDomainsSignal);
  const [draftDomains, setDraftDomains] = useState<string[]>(() => build?.domains ?? []);

  if (openDomainsSignal !== lastDomainsSignal) {
    setLastDomainsSignal(openDomainsSignal);
    if (openDomainsSignal > 0 && editable && (grimoireView?.selectableDomainLimit ?? 0) > 0) {
      setDraftDomains(build?.domains ?? []);
      setEditingDomains(true);
      setDomainsDetailsOpen(true);
    }
  }

  // Reference Catalog tab state (paginated, debounced, cancellable)
  const [catalogList, setCatalogList] = useState<string>("");
  const [catalogCircle, setCatalogCircle] = useState<string>("all");
  const [catalogSchool, setCatalogSchool] = useState<string>("");
  const [catalogRole, setCatalogRole] = useState<"" | CompendiumSpellRole>("");
  const [catalogQuery, setCatalogQuery] = useState("");
  const [debouncedCatalogQuery, setDebouncedCatalogQuery] = useState("");
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogState, setCatalogState] = useState<{
    key: string;
    items: CompendiumSearchItem[];
    total: number;
  }>({ key: "", items: [], total: 0 });

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const deity = getDeity(build?.deityId);
  const activeDomains = useMemo(() => grimoireView?.activeDomains ?? [], [grimoireView?.activeDomains]);
  const selectableDomainLimit = grimoireView?.selectableDomainLimit ?? 0;
  const hasRadiantBonusDomain = build
    ? classLevelOf(build, "radiant-servant-of-pelor") >= 5
    : false;
  const hasGmSpellDomain = Boolean(
    build?.gmApprovedRituals?.includes(SPELL_DOMAIN_GM_APPROVAL_ID),
  );
  const contemplativeLevel = build ? classLevelOf(build, "contemplative") : 0;
  const contemplativeBonusDomains =
    (contemplativeLevel >= 1 ? 1 : 0) + (contemplativeLevel >= 6 ? 1 : 0);

  const domainChoices = useMemo(() => {
    const base: readonly string[] = deity ? deity.domains : CLERIC_CORE_DOMAINS;
    return [
      ...base,
      ...(hasRadiantBonusDomain ? RADIANT_BONUS_DOMAINS : []),
      ...(hasGmSpellDomain ? SPELL_COMPENDIUM_GM_DOMAINS : []),
    ];
  }, [deity, hasRadiantBonusDomain, hasGmSpellDomain]);

  // Browseable lists for the Reference Catalog tab
  const catalogLists = useMemo(() => {
    const lists: { id: string; label: string }[] = [];
    const seen = new Set<string>();
    const add = (id: string, label: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      lists.push({ id, label });
    };
    if (activeProgression) add(activeProgression.listId, activeProgression.labelPt);
    for (const prog of grimoireView?.progressions ?? []) {
      add(prog.listId, prog.labelPt);
    }
    for (const dom of activeDomains) {
      if ((CLERIC_CORE_DOMAINS as readonly string[]).includes(dom) || getClericDomain(dom)) {
        add(dom, formatSpellListPt(dom));
      }
    }
    return lists;
  }, [activeProgression, grimoireView?.progressions, activeDomains]);

  const effectiveCatalogList =
    catalogList && catalogLists.some((l) => l.id === catalogList)
      ? catalogList
      : (catalogLists[0]?.id ?? activeProgression?.listId ?? "");

  useEffect(() => {
    if (effectiveMode !== "catalog") return;
    const timer = window.setTimeout(() => setDebouncedCatalogQuery(catalogQuery), 160);
    return () => window.clearTimeout(timer);
  }, [effectiveMode, catalogQuery]);

  const catalogKey = build
    ? JSON.stringify({
        list: effectiveCatalogList,
        circle: catalogCircle,
        school: catalogSchool,
        role: catalogRole,
        q: debouncedCatalogQuery.trim(),
        page: catalogPage,
      })
    : "";

  useEffect(() => {
    if (
      effectiveMode !== "catalog" ||
      !build ||
      !effectiveCatalogList ||
      catalogState.key === catalogKey
    ) {
      return;
    }
    const controller = new AbortController();
    fetchCompendiumSearch(
      {
        q: debouncedCatalogQuery.trim() || undefined,
        kinds: ["spell"],
        spellList: effectiveCatalogList,
        spellLevel: catalogCircle !== "all" ? Number(catalogCircle) : undefined,
        ...(catalogSchool ? { spellSchools: [catalogSchool] } : {}),
        ...(catalogRole ? { spellRoles: [catalogRole] } : {}),
        sort: "name",
        page: catalogPage,
        pageSize: CATALOG_PAGE_SIZE,
      },
      controller.signal,
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          setCatalogState({ key: catalogKey, items: res.items, total: res.total });
        }
      })
      .catch(() => {
        // silent abort/fallback
      });
    return () => controller.abort();
  }, [
    effectiveMode,
    build,
    effectiveCatalogList,
    catalogCircle,
    catalogSchool,
    catalogRole,
    debouncedCatalogQuery,
    catalogPage,
    catalogKey,
    catalogState.key,
  ]);

  async function runGrimoire(command: GrimoireCommandInput, okText: string): Promise<boolean> {
    if (!build || !editable || busy) return false;
    setBusy(true);
    setFeedback(null);
    try {
      const commandWithRevision: GrimoireCommandInput =
        command.expectedRevision !== undefined
          ? command
          : { ...command, expectedRevision: grimoireView?.revision ?? build.grimoire?.revision ?? 0 };
      const next = await performGrimoire(build.id, commandWithRevision);
      onChanged?.(next);
      setFeedback({ kind: "ok", text: okText });
      return true;
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Erro ao atualizar grimório.",
      });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function toggleGmSpellDomainApproval() {
    if (!build || !editable || !gmRitualEditable || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const next = await performClass(build.id, {
        action: "set-ritual-approval",
        ritualId: SPELL_DOMAIN_GM_APPROVAL_ID,
        approved: !hasGmSpellDomain,
      });
      onChanged?.(next);
      setFeedback({
        kind: "ok",
        text: hasGmSpellDomain
          ? "Aprovação do Domínio do Feitiço (Spell) revogada"
          : "Domínio do Feitiço (Spell) liberado pelo Mestre",
      });
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Erro ao atualizar aprovação do Mestre.",
      });
    } finally {
      setBusy(false);
    }
  }

  // Legacy compatibility: SpellsPanel rendered without `build` (e.g. CompendiumUI.test.tsx or minimal combat preview)
  if (!build || !grimoireView) {
    if (spells.length === 0) {
      return <p className="text-sm text-[#b9a48a]">Este herói não conjura magias.</p>;
    }
    return (
      <ul className="grid gap-2">
        {spells.map((id) => {
          const spell = SPELLS.find((item) => item.id === id);
          const uses = remaining?.find((item) => item.id === id);
          const label = spell?.name ?? id;
          return (
            <li key={id} className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm text-[#f0e2c0]">{label}</p>
                  <SpellCapabilityBadge
                    spellId={id}
                    surface={remaining ? "grimoire-combat" : "grimoire"}
                    slotSpent={uses ? uses.remaining <= 0 : false}
                    compact
                  />
                  <button
                    type="button"
                    aria-label={`Consultar magia ${label} no compêndio`}
                    title="Ver regra completa, CD e alcance no Compêndio"
                    onClick={() => openEntry(id, { kind: "spell", character })}
                    className="rounded-full border border-[#3a2a1c] px-1.5 py-0 text-[10px] text-[#d4a054] hover:border-[#d4a054]"
                  >
                    ⓘ
                  </button>
                </div>
                {uses && (
                  <span className="text-xs text-[#d4a054]">
                    {uses.remaining} pronta{uses.remaining === 1 ? "" : "s"}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[#b9a48a]">{spell?.description}</p>
            </li>
          );
        })}
      </ul>
    );
  }

  // Non-caster (or Warlock/Binder without circle/slot spellcasting)
  if (!activeProgression) {
    if (!grimoireView.separateResources && spells.length === 0) {
      return <p className="text-sm text-[#b9a48a]">Este herói não conjura magias.</p>;
    }
    return (
      <div className="grid gap-3">
        {grimoireView.separateResources && (
          <SeparateResourcesCard resources={grimoireView.separateResources} />
        )}
        {spells.length > 0 && (
          <ul className="grid gap-2">
            {spells.map((id) => {
              const spell = SPELLS.find((item) => item.id === id);
              const label = spell?.name ?? id;
              return (
                <li key={id} className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs">
                  <span className="font-medium text-[#f0e2c0]">{label}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  // Character context aligned to the currently active multiclass progression
  const liveProgression = viewMode === "current"
    ? effectiveSpellcasting?.find((item) => item.listId === activeProgression.listId)
    : undefined;
  const activeCharacterContext: CompendiumCharacterContext = {
    name: character?.name ?? build.name,
    classId: activeProgression.listId,
    level: activeProgression.effectiveTableLevel,
    casterLevel: activeProgression.casterLevel,
    spellAbilityMod: activeProgression.spellAbilityMod,
    ...((liveProgression?.spellFocusSchool ?? character?.spellFocusSchool) ? { spellFocusSchool: liveProgression?.spellFocusSchool ?? character?.spellFocusSchool } : {}),
  };

  const unlockedCircles = activeProgression.circles.filter(
    (c) => c.capacity.totalCap > 0 || c.totalPrepared > 0 || c.knownCap > 0 || c.knownCount > 0,
  );
  const displayedCircles =
    selectedCircle === "all"
      ? showLockedCircles
        ? activeProgression.circles
        : unlockedCircles
      : activeProgression.circles.filter((c) => c.circle === selectedCircle);

  // Determine default expanded circles when viewing "Todos": expand overbooked + circles with free slots (or first 3)
  const isCircleExpanded = (circle: number): boolean => {
    if (selectedCircle !== "all") return true;
    if (expandedCircles && expandedCircles[circle] !== undefined) {
      return expandedCircles[circle]!;
    }
    if (unlockedCircles.length <= 4) return true;
    const cv = activeProgression.circles[circle];
    if (!cv) return false;
    if (cv.overbooked || (cv.domainOccurrence && isAnyspellSpellId(cv.domainOccurrence.spellId) && showAnyspellDetails)) return true;
    // Expand first circle with open slots, plus 1st..3rd if few prepared
    const firstInteresting =
      unlockedCircles.find((c) => c.totalFree > 0 || c.knownFree > 0)?.circle ??
      unlockedCircles[0]?.circle;
    return circle === firstInteresting;
  };

  function renderAnyspellSlot(occurrence: GrimoirePreparedOccurrence | null) {
    if (!showAnyspellDetails || !build || !activeProgression || !occurrence || !isAnyspellSpellId(occurrence.spellId)) return null;
    if (occurrence.slotCircle !== 3 && occurrence.slotCircle !== 6) return null;
    const slotEntryId = anyspellDomainEntryId(activeProgression.listId, occurrence.spellId);
    const prep = liveAnyspellPreparations?.[slotEntryId] ?? build.grimoire?.anyspellPreparations?.[slotEntryId];
    const isSpent = occurrence.spent === true || Boolean(spentPreparedEntryIds?.includes(slotEntryId));
    const defaultPrepare = editable && anyspellSurface !== "campaign-session" && !inCombat
      ? async (payload: AnyspellPreparePayload) => runGrimoire({
          action: "prepare-anyspell", ...payload,
        }, "Preparo arcano via Anyspell concluído (15 min)")
      : undefined;
    const defaultClear = editable && anyspellSurface !== "campaign-session" && !inCombat
      ? async (entryId: string, domainSlotCircle: 3 | 6) => runGrimoire({
          action: "clear-anyspell", domainSlotCircle, entryId, progressionId: activeProgression.listId,
        }, "Preparo pré-combate de Anyspell limpo")
      : undefined;
    return <AnyspellDomainSlotCard
      build={build}
      anyspellSpellId={occurrence.spellId}
      progressionId={activeProgression.listId}
      wisdomMod={activeProgression.spellAbilityMod}
      casterLevel={activeProgression.casterLevel}
      effectiveArcaneSpellFailurePercent={effectiveArcaneSpellFailurePercent}
      preparation={prep}
      spent={isSpent}
      editable={editable}
      inCombat={inCombat || effectiveRuntime?.source === "combat"}
      allowGmGrantedSource={allowGmAnyspellSource}
      allowClearPrecombat={Boolean(onClearAnyspell || defaultClear)}
      surface={anyspellSurface}
      explorationClockMinutes={explorationClockMinutes}
      busy={busy}
      onOpenCompendium={(id) => openEntry(id, { kind: "spell", character: activeCharacterContext })}
      onPrepare={onPrepareAnyspell ?? defaultPrepare}
      onClear={onClearAnyspell ?? defaultClear}
      onCastManual={onCastManualAnyspell}
    />;
  }

  const activePickerCircle = pickerRequest
    ? activeProgression.circles[pickerRequest.targetCircle] ?? null
    : null;

  const catalogTotalPages = Math.max(1, Math.ceil(catalogState.total / CATALOG_PAGE_SIZE));

  return (
    <div data-testid="grimoire-v2-root" className="grid min-w-0 gap-3">
      {/* Sticky Grimório V2 Header */}
      <GrimoireOverview
        progressions={grimoireView.progressions}
        activeProgression={activeProgression}
        onSelectProgression={(listId) => {
          setSelectedListId(listId);
          setSelectedCircle("all");
          setExpandedCircles(null);
          setPickerRequest(null);
        }}
        mode={effectiveMode}
        onSelectMode={(nextMode) => {
          setUserMode(nextMode);
          setPickerRequest(null);
        }}
        editable={editable}
        busy={busy}
        hasRuntimeSnapshot={grimoireView.hasRuntimeSnapshot}
        runtimeRound={effectiveRuntime?.round}
        runtimeSource={effectiveRuntime?.source}
        metamagic={grimoireView.metamagic}
        expandedLayout={expandedLayout}
        onToggleExpandedLayout={onToggleExpandedLayout}
        onRestKeepPrepared={() =>
          runGrimoire(
            { action: "rest", clearPrepared: false, listId: activeProgression.listId },
            `Preparo atual de ${activeProgression.labelPt} mantido após descanso.`,
          )
        }
        onRestClearPrepared={(listId) =>
          runGrimoire(
            { action: "rest", clearPrepared: true, listId },
            `Espaços de ${activeProgression.labelPt} limpos para novo preparo.`,
          )
        }
      />

      {/* Feedback status banner (oculto em modo combate somente leitura) */}
      {feedback && effectiveMode !== "combat" && (
        <div
          role="status"
          className={`rounded-xl border px-3 py-2 text-xs ${
            feedback.kind === "ok"
              ? "border-emerald-700/70 bg-emerald-950/40 text-emerald-200"
              : "border-red-800/70 bg-red-950/40 text-red-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Compact collapsible Domains & Granted Powers section (never dominates screen!) */}
      {(activeDomains.length > 0 || selectableDomainLimit > 0) && (
        <section
          aria-label="Domínios divinos"
          className="grid gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-[11px] text-[#b9a48a]">
              <button
                type="button"
                aria-expanded={domainsDetailsOpen}
                onClick={() => setDomainsDetailsOpen((v) => !v)}
                className="inline-flex items-center gap-1 font-semibold text-[#d4a054] hover:text-[#f0c36a]"
              >
                <span>{domainsDetailsOpen ? "▾" : "▸"}</span>
                <span>Domínios:</span>
              </button>
              <span className="text-[#e6d7be]">
                {activeDomains.length > 0
                  ? activeDomains.map(formatSpellListPt).join(" · ")
                  : "Nenhum selecionado"}
              </span>
            </div>

            {editable && selectableDomainLimit > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (!editingDomains) {
                    setDraftDomains(build.domains ?? []);
                    setDomainsDetailsOpen(true);
                  }
                  setEditingDomains((v) => !v);
                }}
                className="min-h-[32px] rounded-full border border-[#3a2a1c] px-2.5 text-[10px] font-medium text-[#d4a054] hover:border-[#d4a054]"
              >
                {editingDomains
                  ? "Fechar domínios"
                  : `Escolher domínios (${(build.domains ?? []).length}/${selectableDomainLimit})`}
              </button>
            )}
          </div>

          {domainsDetailsOpen && activeDomains.length > 0 && !editingDomains && (
            <ul className="grid gap-1 border-t border-[#2a1f16] pt-2 text-[11px] text-[#9b866e]">
              {activeDomains.map((domId) => {
                const def = getClericDomain(domId);
                if (!def) return null;
                return (
                  <li key={domId}>
                    <strong className="text-[#e6d7be]">{def.shortName}:</strong>{" "}
                    {def.grantedPowerPt}
                  </li>
                );
              })}
            </ul>
          )}

          {editingDomains && editable && selectableDomainLimit > 0 && (
            <div className="grid gap-2 rounded-lg border border-[#3a2a1c] bg-[#18110c] p-2.5">
              <p className="text-[11px] text-[#9b866e]">
                Selecione até {selectableDomainLimit} domínios
                {deity ? ` de ${deity.name}` : " divinos"}
                {hasRadiantBonusDomain || contemplativeBonusDomains > 0
                  ? ` (inclui ${[
                      hasRadiantBonusDomain ? "+1 de Servo Radiante nv 5" : null,
                      contemplativeBonusDomains === 1
                        ? "+1 de Contemplativo nv 1"
                        : contemplativeBonusDomains >= 2
                          ? "+2 de Contemplativo nv 1/6"
                          : null,
                    ]
                      .filter(Boolean)
                      .join(" e ")})`
                  : ""}
                .
                {classLevelOf(build, "church-inquisitor") >= 1
                  ? " O Domínio da Inquisição já é concedido automaticamente."
                  : ""}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {domainChoices.map((dom) => {
                  const def = getClericDomain(dom);
                  const selected = draftDomains.includes(dom);
                  const alignErr = domainAlignmentError(dom, build.alignment);
                  const deityErr = clericDomainDeityError(
                    dom,
                    build.deityId,
                    hasRadiantBonusDomain,
                    hasGmSpellDomain,
                  );
                  const blockedReason = alignErr ?? deityErr;
                  const atLimit = !selected && draftDomains.length >= selectableDomainLimit;
                  return (
                    <button
                      key={dom}
                      type="button"
                      disabled={busy || atLimit || (!selected && Boolean(blockedReason))}
                      title={blockedReason ?? def?.grantedPowerPt}
                      onClick={() =>
                        setDraftDomains((prev) =>
                          prev.includes(dom)
                            ? prev.filter((item) => item !== dom)
                            : prev.length < selectableDomainLimit
                              ? [...prev, dom]
                              : prev,
                        )
                      }
                      className={`min-h-[34px] rounded-full border px-3 text-[11px] disabled:opacity-40 ${
                        selected
                          ? "border-[#c45c26] bg-[#c45c26] text-white"
                          : "border-[#3a2a1c] bg-[#140f0c] text-[#f3e6d0] hover:border-[#d4a054]"
                      }`}
                    >
                      {formatSpellListPt(dom).replace(/^Domínio (?:do |da |das |dos )?/i, "")}
                    </button>
                  );
                })}
              </div>
              {draftDomains.length > 0 && (
                <ul className="grid gap-1 border-t border-[#2a1f16] pt-1.5 text-[10px] text-[#9b866e]">
                  {draftDomains.map((domId) => {
                    const def = getClericDomain(domId);
                    if (!def) return null;
                    return (
                      <li key={domId}>
                        <strong className="text-[#e6d7be]">{def.name}:</strong>{" "}
                        {def.grantedPowerPt}
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                {gmRitualEditable ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void toggleGmSpellDomainApproval()}
                    className="min-h-[34px] rounded-full border border-[#d4a054]/60 bg-[#2a1d12] px-2.5 text-[10px] text-[#f0c36a] hover:border-[#f0c36a] disabled:opacity-40"
                  >
                    {hasGmSpellDomain
                      ? "Revogar Domínio do Feitiço (GM)"
                      : "Liberar Domínio do Feitiço (GM)"}
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setDraftDomains(build.domains ?? []);
                      setEditingDomains(false);
                    }}
                    className="min-h-[34px] rounded-full border border-[#3a2a1c] px-3 text-[11px] text-[#b9a48a]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const saved = await runGrimoire(
                        { action: "set-domains", domains: draftDomains },
                        "Domínios atualizados",
                      );
                      if (saved) setEditingDomains(false);
                    }}
                    className="min-h-[34px] rounded-full bg-[#c45c26] px-3 text-[11px] font-medium text-white disabled:opacity-40"
                  >
                    Salvar domínios
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {liveProgression && (
        <div className="grid gap-1 rounded-xl border border-[#4a3522] bg-[#140f0c] p-3 text-sm" data-testid="grimoire-live-spellcasting">
          <p className="font-medium text-[#f0c36a]">Ficha atual · NC {liveProgression.currentCasterLevel} (base {liveProgression.baseCasterLevel}) · Mod. {liveProgression.currentAbilityMod >= 0 ? "+" : ""}{liveProgression.currentAbilityMod} (base {liveProgression.baseAbilityMod >= 0 ? "+" : ""}{liveProgression.baseAbilityMod})</p>
          {liveProgression.notesPt.map((note, index) => <p key={index} className="text-amber-200">{note}</p>)}
        </div>
      )}

      {/* COMBAT MODE: Distinct Active Effects / Buffs section (Ficha Viva integration) */}
      {effectiveMode === "combat" && (
        <div className="grid gap-2.5">
          <div className="rounded-xl border border-emerald-800/50 bg-emerald-950/25 px-3 py-2 text-xs text-emerald-100">
            <strong>Modo em {effectiveRuntime?.source === "session" ? "sessão" : "combate"} (somente leitura):</strong> exibe espaços preparados disponíveis
            e gastos no estado atual. Para conjurar, use a Barra de Ações — preparar ou descansar não é
            executado a partir desta visualização.
          </div>

          <section
            aria-label="Efeitos ativos em combate (Ficha Viva)"
            data-testid="grimoire-active-effects"
            className="grid gap-2 rounded-xl border border-[#4a3522] bg-[#16100c] p-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#f0c36a]">
                Efeitos ativos / Buffs ({visibleEffects.length})
              </h4>
              <span className="text-[10px] text-[#9b866e]">
                Efeitos ativos ≠ magias preparadas
              </span>
            </div>
            {visibleEffects.length === 0 ? (
              <p className="text-[11px] text-[#9b866e]">
                Nenhum efeito mágico ou buff ativo registrado neste momento.
              </p>
            ) : (
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {visibleEffects.map((effect) => (
                  <li
                    key={effect.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-[#f3e6d0]">
                        {effect.label}
                      </span>
                      {effect.bonusLabel && (
                        <span className="ml-1.5 rounded bg-[#2a1d12] px-1.5 py-0 text-[9px] text-[#d4a054]">
                          {effect.bonusLabel}
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 text-[10px] font-medium text-emerald-300">
                      {effect.duration.labelPt}
                      {effect.duration.metamagicBadgePt && <span className="block">{effect.duration.metamagicBadgePt}</span>}
                      {effect.duration.initialLabelPt && <span className="block text-[#b9a48a]">Inicial: {effect.duration.initialLabelPt}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* PREPARE / KNOWN / COMBAT: Circle Navigation + Slot-First Circle Cards */}
      {(effectiveMode === "prepare" ||
        effectiveMode === "known" ||
        effectiveMode === "combat") && (
        <>
          {activeProgression.casterLevel <= 0 ? (
            <div className="rounded-xl border border-[#3a2a1c] bg-[#18110c] p-4 text-xs text-[#b9a48a]">
              {activeProgression.labelPt} desbloqueia conjuração a partir do 4º nível (NC = metade
              do nível). Use a aba <strong>Catálogo</strong> para consultar a lista da classe.
            </div>
          ) : (
            <>
              <CircleTabs
                progression={activeProgression}
                selectedCircle={selectedCircle}
                onSelectCircle={(c) => {
                  setSelectedCircle(c);
                  if (typeof c === "number") {
                    setExpandedCircles((prev) => ({ ...(prev ?? {}), [c]: true }));
                  }
                }}
                combatMode={effectiveMode === "combat"}
                showLockedCircles={showLockedCircles}
                onToggleLockedCircles={() => setShowLockedCircles((v) => !v)}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <button
                  type="button"
                  aria-expanded={capabilityLegendOpen}
                  onClick={() => setCapabilityLegendOpen((v) => !v)}
                  className="text-[#b9a48a] hover:text-[#f0c36a]"
                >
                  {capabilityLegendOpen
                    ? "Ocultar legenda de suporte"
                    : "Legenda: selo do catálogo vs execução"}
                </button>
                {selectedCircle === "all" && displayedCircles.length > 1 && (
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCircles(
                          Object.fromEntries(displayedCircles.map((c) => [c.circle, true])),
                        )
                      }
                      className="text-[#d4a054] hover:underline"
                    >
                      Expandir todos
                    </button>
                    <span className="text-[#4a3522]">·</span>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCircles(
                          Object.fromEntries(displayedCircles.map((c) => [c.circle, false])),
                        )
                      }
                      className="text-[#9b866e] hover:text-[#f3e6d0]"
                    >
                      Recolher todos
                    </button>
                  </div>
                )}
              </div>

              {capabilityLegendOpen && <SpellCapabilityLegend />}

              <div className="grid gap-2.5">
                {displayedCircles.map((cv) => (
                  <PreparedCircleCard
                    key={`${activeProgression.listId}-${cv.circle}`}
                    progression={activeProgression}
                    circleView={cv}
                    domainSlotDetails={renderAnyspellSlot(cv.domainOccurrence)}
                    editable={editable}
                    busy={busy}
                    combatMode={effectiveMode === "combat"}
                    expanded={isCircleExpanded(cv.circle)}
                    onToggleExpand={
                      selectedCircle === "all"
                        ? () =>
                            setExpandedCircles((prev) => ({
                              ...(prev ?? {}),
                              [cv.circle]: !isCircleExpanded(cv.circle),
                            }))
                        : undefined
                    }
                    character={activeCharacterContext}
                    onOpenCompendium={(spellId) =>
                      openEntry(spellId, { kind: "spell", character: activeCharacterContext })
                    }
                    onOpenPicker={(req) => setPickerRequest(req)}
                    onAddCopy={(spellId, namePt, circle) =>
                      void runGrimoire(
                        {
                          action: "prepare",
                          spellId,
                          slotCircle: circle,
                          listId: activeProgression.listId,
                          slotKind: "normal",
                          quantity: 1,
                        },
                        `+1 cópia de ${namePt} preparada (${circle}º)`,
                      )
                    }
                    onRemoveCopy={(occ: GrimoirePreparedOccurrence) =>
                      void runGrimoire(
                        {
                          action: "unprepare",
                          spellId: occ.spellId,
                          slotCircle: occ.slotCircle,
                          listId: activeProgression.listId,
                          slotKind: occ.slotKind,
                          domainSlot: occ.slotKind === "domain",
                          storageKey: occ.storageKey,
                          ...(occ.slotKind === "normal"
                            ? { occurrenceIndex: occ.occurrenceIndex }
                            : {}),
                        },
                        `${occ.namePt} removida do ${occ.slotCircle}º círculo`,
                      )
                    }
                    onClearCircle={(circle) =>
                      runGrimoire(
                        {
                          action: "rest",
                          clearPrepared: true,
                          listId: activeProgression.listId,
                          circle,
                        },
                        `Espaços do ${circle}º círculo (${activeProgression.labelPt}) limpos.`,
                      )
                    }
                    onForgetKnown={(spellId, namePt) =>
                      void runGrimoire(
                        { action: "forget", spellId, listId: activeProgression.listId },
                        `${namePt} removida das conhecidas`,
                      )
                    }
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}

      {/* WIZARD SPELLBOOK MODE (strictly separated from daily preparation!) */}
      {effectiveMode === "spellbook" && activeProgression.usesSpellbook && (
        <section
          aria-label="Grimório inscrito do Mago"
          data-testid="wizard-spellbook-view"
          className="grid gap-3 rounded-xl border border-[#3a2a1c] bg-[#18110c] p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-[#f0c36a]">
                Grimório Inscrito ({activeProgression.totalSpellbookCount})
              </h4>
              <p className="text-[11px] text-[#9b866e]">
                Inscrição permanente no livro do Mago (separada dos espaços preparados do dia).
                Truques de 0º círculo são conhecidos automaticamente.
              </p>
            </div>
            {editable && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  setPickerRequest({
                    listId: "wizard",
                    targetCircle: 1,
                    slotKind: "normal",
                    mode: "scribe",
                  })
                }
                className="min-h-[40px] rounded-lg border border-[#d4a054] bg-[#2a1d12] px-3 text-xs font-semibold text-[#f0c36a] hover:border-[#f0c36a] disabled:opacity-40 sm:min-h-[34px]"
              >
                + Inscrever magia
              </button>
            )}
          </div>

          {activeProgression.totalSpellbookCount === 0 ? (
            <p className="rounded-lg border border-dashed border-[#3a2a1c] bg-[#140f0c] p-4 text-center text-xs text-[#9b866e]">
              Nenhuma magia inscrita ainda. Inscreva magias de 1º–9º círculo para poder prepará-las.
            </p>
          ) : (
            <div className="grid gap-2.5">
              {activeProgression.circles
                .filter((c) => c.circle >= 1 && c.spellbookSpells.length > 0)
                .map((cv) => (
                  <div
                    key={cv.circle}
                    className="grid gap-1.5 rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-2.5"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-[#d4a054]">
                        {cv.circle}º Círculo ({cv.spellbookSpells.length} inscritas)
                      </span>
                      {cv.normalFree > 0 && (
                        <span className="text-[#f0c36a]">{cv.normalFree} vagas livres hoje</span>
                      )}
                    </div>
                    <ul className="grid gap-1.5">
                      {cv.spellbookSpells.map((spell) => (
                        <li
                          key={spell.spellId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2a1f16] bg-[#18110c] px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium text-[#f3e6d0]">{spell.namePt}</span>
                              {spell.school && (
                                <span className="text-[10px] text-[#9b866e]">
                                  {SCHOOL_PT[spell.school] ?? spell.school}
                                </span>
                              )}
                              <SpellCapabilityBadge
                                spellId={spell.spellId}
                                snapshotSupport={spell.support}
                                surface="grimoire"
                                compact
                                showReason
                              />
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Consultar magia ${spell.namePt} no compêndio`}
                              onClick={() =>
                                openEntry(spell.spellId, {
                                  kind: "spell",
                                  character: activeCharacterContext,
                                })
                              }
                              className="min-h-[34px] min-w-[34px] rounded-lg border border-[#3a2a1c] text-xs text-[#d4a054]"
                            >
                              ⓘ
                            </button>
                            {editable && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy || cv.normalFree <= 0 || cv.overbooked}
                                  onClick={() =>
                                    void runGrimoire(
                                      {
                                        action: "prepare",
                                        spellId: spell.spellId,
                                        slotCircle: cv.circle,
                                        listId: "wizard",
                                        slotKind: "normal",
                                      },
                                      `${spell.namePt} preparada (${cv.circle}º)`,
                                    )
                                  }
                                  className="min-h-[34px] rounded-lg bg-[#c45c26] px-2.5 text-[11px] font-medium text-white disabled:opacity-35"
                                >
                                  Preparar
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void runGrimoire(
                                      {
                                        action: "forget",
                                        spellId: spell.spellId,
                                        listId: "wizard",
                                      },
                                      `${spell.namePt} removida do grimório`,
                                    )
                                  }
                                  className="min-h-[34px] rounded-lg border border-[#3a2a1c] px-2 text-[10px] text-[#e07b47] disabled:opacity-35"
                                >
                                  Remover
                                </button>
                              </>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
            </div>
          )}
        </section>
      )}

      {/* REFERENCE CATALOG MODE (consultation & pagination across 0º–9º) */}
      {effectiveMode === "catalog" && (
        <section
          aria-label="Catálogo de consulta de magias"
          data-testid="grimoire-reference-catalog"
          className="grid gap-2.5 rounded-xl border border-[#4a3522] bg-[#18110c] p-3"
        >
          <div className="flex flex-wrap gap-2">
            <input
              id="grimoire-catalog-search"
              name="grimoireCatalogSearch"
              type="search"
              aria-label="Buscar magia no catálogo da classe"
              placeholder={`Buscar na lista de ${formatSpellListPt(effectiveCatalogList)} (PT ou EN)...`}
              value={catalogQuery}
              onChange={(e) => {
                setCatalogQuery(e.target.value);
                setCatalogPage(1);
              }}
              className="min-h-[40px] min-w-[11rem] flex-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 text-xs text-[#f3e6d0]"
            />
            {catalogLists.length > 1 && (
              <select
                id="grimoire-catalog-list"
                name="grimoireCatalogList"
                aria-label="Filtrar lista ou domínio no catálogo"
                value={effectiveCatalogList}
                onChange={(e) => {
                  setCatalogList(e.target.value);
                  setCatalogPage(1);
                }}
                className="min-h-[40px] max-w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 text-xs text-[#f3e6d0]"
              >
                {catalogLists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.label}
                  </option>
                ))}
              </select>
            )}
            <select
              id="grimoire-catalog-circle"
              name="grimoireCatalogCircle"
              aria-label="Filtrar círculo no catálogo"
              value={catalogCircle}
              onChange={(e) => {
                setCatalogCircle(e.target.value);
                setCatalogPage(1);
              }}
              className="min-h-[40px] max-w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 text-xs text-[#f3e6d0]"
            >
              <option value="all">Todos os círculos (0º–9º)</option>
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((c) => (
                <option key={c} value={String(c)}>
                  {c}º círculo
                </option>
              ))}
            </select>
            <select
              id="grimoire-catalog-school"
              name="grimoireCatalogSchool"
              aria-label="Filtrar escola no catálogo"
              value={catalogSchool}
              onChange={(e) => {
                setCatalogSchool(e.target.value);
                setCatalogPage(1);
              }}
              className="min-h-[40px] max-w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 text-xs text-[#f3e6d0]"
            >
              <option value="">Todas as escolas</option>
              {Object.entries(SCHOOL_PT).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <select
              id="grimoire-catalog-role"
              name="grimoireCatalogRole"
              aria-label="Filtrar função no catálogo"
              value={catalogRole}
              onChange={(e) => {
                setCatalogRole(e.target.value as "" | CompendiumSpellRole);
                setCatalogPage(1);
              }}
              className="min-h-[40px] max-w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 text-xs text-[#f3e6d0]"
            >
              <option value="">Todas as funções</option>
              {(Object.entries(SPELL_ROLE_PT) as [CompendiumSpellRole, string][]).map(
                ([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ),
              )}
            </select>
          </div>

          <p className="text-[11px] text-[#9b866e]">
            {catalogState.key !== catalogKey
              ? "Consultando compêndio..."
              : `${catalogState.total} magias em ${formatSpellListPt(effectiveCatalogList)} · Página ${catalogPage} de ${catalogTotalPages} (círculos bloqueados ficam apenas para consulta)`}
          </p>

          <ul className="grid gap-1.5">
            {catalogState.items.map((item) => {
              const circle =
                item.spellLevels?.[effectiveCatalogList] ??
                item.spellLevels?.[activeProgression.listId] ??
                0;
              const cv = activeProgression.circles[circle];
              const isDomainList = effectiveCatalogList.startsWith("domain:");
              const unlocked = cv
                ? activeProgression.casting === "spontaneous"
                  ? cv.knownCap > 0
                  : isDomainList
                    ? cv.capacity.domainCap > 0
                    : cv.capacity.normalCap > 0
                : false;

              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-[#f0e2c0]">{item.namePt}</span>
                      <span className="rounded bg-[#2a1d12] px-1.5 py-0 text-[10px] text-[#d4a054]">
                        {circle}º
                      </span>
                      <SpellCapabilityBadge
                        spellId={item.id}
                        snapshotSupport={item.support}
                        surface="grimoire"
                        compact
                        showReason
                      />
                      {!unlocked && (
                        <span className="text-[10px] text-amber-300/80">
                          (consulta · nível/atributo insuficiente)
                        </span>
                      )}
                    </div>
                    {item.spellMeta && (
                      <p className="mt-0.5 text-[10px] text-[#8f7b65]">
                        {SCHOOL_PT[item.spellMeta.school] ?? item.spellMeta.school} ·{" "}
                        {item.spellMeta.castingTimePt} · {item.spellMeta.rangeTextPt} ·{" "}
                        {item.spellMeta.durationTextPt}
                      </p>
                    )}
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-[#9b866e]">
                      {item.summaryPt}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Consultar magia ${item.namePt} no compêndio`}
                      onClick={() =>
                        openEntry(item.id, { kind: "spell", character: activeCharacterContext })
                      }
                      className="min-h-[34px] min-w-[34px] rounded-lg border border-[#3a2a1c] text-xs text-[#d4a054]"
                    >
                      ⓘ
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {catalogTotalPages > 1 && (
            <div className="flex items-center justify-between gap-2 border-t border-[#2a1f16] pt-2 text-xs">
              <button
                type="button"
                disabled={catalogPage <= 1}
                onClick={() => setCatalogPage((p) => Math.max(1, p - 1))}
                className="min-h-[36px] rounded-lg border border-[#3a2a1c] px-3 text-[#e6d7be] hover:border-[#d4a054] disabled:opacity-35"
              >
                ← Anterior
              </button>
              <span className="text-[11px] text-[#9b866e]">
                Página {catalogPage} de {catalogTotalPages}
              </span>
              <button
                type="button"
                disabled={catalogPage >= catalogTotalPages}
                onClick={() => setCatalogPage((p) => Math.min(catalogTotalPages, p + 1))}
                className="min-h-[36px] rounded-lg border border-[#3a2a1c] px-3 text-[#e6d7be] hover:border-[#d4a054] disabled:opacity-35"
              >
                Próxima →
              </button>
            </div>
          )}
        </section>
      )}

      {/* Separate non-slot arcane/pact resources (never conflated with spell circles) */}
      {grimoireView.separateResources && (
        <SeparateResourcesCard resources={grimoireView.separateResources} />
      )}

      {/* Contextual SlotPicker Modal/Drawer */}
      {pickerRequest && activePickerCircle && (
        <SlotPicker
          build={build}
          progression={activeProgression}
          circleView={activePickerCircle}
          request={pickerRequest}
          busy={busy}
          onClose={() => setPickerRequest(null)}
          onOpenCompendium={(spellId) =>
            openEntry(spellId, { kind: "spell", character: activeCharacterContext, aboveSlotPicker: true })
          }
          onPrepare={(spell, quantity, metamagicFeatId) =>
            runGrimoire(
              {
                action: "prepare",
                spellId: spell.id,
                slotCircle: pickerRequest.targetCircle,
                listId: pickerRequest.listId,
                slotKind: pickerRequest.slotKind,
                domainSlot: pickerRequest.slotKind === "domain",
                quantity,
                ...(metamagicFeatId ? {metamagicFeatId} : {}),
              },
              `${spell.namePt}${quantity > 1 ? ` ×${quantity}` : ""} preparada (${
                pickerRequest.slotKind === "domain" ? "domínio " : ""
              }${pickerRequest.targetCircle}º)`,
            )
          }
          onReplace={(spell,metamagicFeatId) => {
            const target = pickerRequest.replaceTarget;
            if (!target) return Promise.resolve(false);
            return runGrimoire(
              {
                action: "replace",
                removeSpellId: target.spellId,
                addSpellId: spell.id,
                slotCircle: pickerRequest.targetCircle,
                listId: pickerRequest.listId,
                slotKind: pickerRequest.slotKind,
                domainSlot: pickerRequest.slotKind === "domain",
                storageKey: target.storageKey,
                ...(metamagicFeatId ? {metamagicFeatId} : {}),
                ...(pickerRequest.slotKind === "normal"
                  ? { occurrenceIndex: target.occurrenceIndex }
                  : {}),
              },
              `${target.namePt} substituída por ${spell.namePt} (${pickerRequest.targetCircle}º)`,
            );
          }}
          onLearn={(spell) =>
            runGrimoire(
              { action: "learn", spellId: spell.id, listId: pickerRequest.listId },
              `${spell.namePt} aprendida (${pickerRequest.targetCircle}º)`,
            )
          }
          onScribe={(spell) =>
            runGrimoire(
              { action: "learn", spellId: spell.id, listId: "wizard" },
              `${spell.namePt} inscrita no grimório`,
            )
          }
        />
      )}
    </div>
  );
}

function SeparateResourcesCard({
  resources,
}: {
  resources: NonNullable<ReturnType<typeof buildGrimoireView>["separateResources"]>;
}) {
  return (
    <section
      aria-label="Outros recursos arcanos e pactos"
      className="grid gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#d4a054]">
          Recursos sem espaços de círculo
        </h4>
        <span className="text-[10px] text-[#9b866e]">À vontade / Pactos</span>
      </div>
      {resources.warlockLevel > 0 && (
        <div className="grid gap-1">
          <p className="text-[11px] text-[#e6d7be]">
            <strong>Invocações de Bruxo (Nv efetivo {resources.warlockLevel}):</strong>{" "}
            {resources.warlockInvocations.length > 0
              ? resources.warlockInvocations
                  .map((id) => getWarlockInvocation(id)?.namePt ?? id)
                  .join(" · ")
              : "Nenhuma invocação registrada"}
          </p>
        </div>
      )}
      {resources.binderLevel > 0 && (
        <p className="text-[11px] text-[#e6d7be]">
          <strong>Pactuante (Nv {resources.binderLevel}):</strong> até {resources.boundVestigesMax}{" "}
          vestígio(s) vinculado(s) simultaneamente (gerenciado fora dos círculos de magia).
        </p>
      )}
    </section>
  );
}
