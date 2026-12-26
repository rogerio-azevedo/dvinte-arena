import { playAiUnitTurn, stepAiAction } from "@/lib/ai/tactics";
import { buildAttackFx, type AttackFx } from "@/lib/game/attack-fx";
import { applyAction, currentActor, type ApplyActionOptions } from "@/lib/rules/combat/engine";
import type { SubstitutionSpellInfo } from "@/lib/rules/combat/artifact-substitution";
import { isOutOfFight } from "@/lib/rules/conditions";
import type {
  CharacterBuild,
  CombatAction,
  CombatState,
  Combatant,
  Position,
} from "@/lib/rules/types";
import {
  createInitialSessionVisionState,
  type AmbientLightLevel,
  type FogVisionMode,
  type ViewerVisionProjection,
} from "@/lib/rules/vision";
import {
  combatConcealmentForAttack,
  resolveCombatActionWithFogBump,
  syncRunVisionMemory,
  toggleHeroLightInVision,
} from "./engine";
import type { GmMapVisualSpec } from "./map-draft";
import { projectEncounterRunForGm, projectEncounterRunForPlayer } from "./projection";
import {
  DEFAULT_GM_CAMPAIGN_SETTINGS,
  type GmCampaignSettings,
  type GmDifficultyAssessment,
  type GmEncounterRunData,
  type PublicEnemyVitality,
} from "./types";

export type DryRunMode = "ai" | "play";
export type DryRunViewRole = "gm" | "player";
export type DryRunOtherHeroesControl = "ai" | "manual";
export type DryRunUnitControlMode = "manual" | "ai";
export type DryRunControlPreset = "single_hero" | "all_heroes" | "all_units" | "all_ai";
export type DryRunHeroLightItemId =
  | "torch"
  | "lantern-hooded"
  | "lantern-bullseye"
  | "sunrod";

export interface DryRunResponsePayload {
  isSimulation?: true;
  simulatedParty: boolean;
  settings?: GmCampaignSettings;
  partyBuilds?: CharacterBuild[];
  difficulty?: GmDifficultyAssessment;
  run: GmEncounterRunData;
}

export interface DryRunSessionState {
  /** Sempre true: sinaliza que este estado é uma simulação isolada sem write-back em campanha. */
  isSimulation: true;
  initialRun: GmEncounterRunData;
  run: GmEncounterRunData;
  simulatedParty: boolean;
  campaignSettings: GmCampaignSettings;
  partyBuilds: CharacterBuild[];
  mode: DryRunMode;
  viewRole: DryRunViewRole;
  viewAsHeroId: string | null;
  controlledHeroId: string | null;
  otherHeroesControl: DryRunOtherHeroesControl;
  /** Controle individual por unidade (heróis e monstros/NPCs) no modo de simulação. */
  unitControls?: Record<string, DryRunUnitControlMode>;
  gmFogContour: boolean;
  localFogOverridden: boolean;
  lastNotice: string | null;
}

export interface DryRunProjectedView {
  effectiveRole: DryRunViewRole;
  combat: CombatState;
  customVisual?: GmMapVisualSpec;
  scenePreset?: GmEncounterRunData["scenePreset"];
  /** Projeção passada ao `ArenaBoard3D` (respeita Contorno GM quando em visão Mestre). */
  vision: ViewerVisionProjection | null;
  /** Projeção bruta antes de aplicar o toggle visual `gmFogContour`. */
  rawVision: ViewerVisionProjection | null;
  enemyVitality: Record<string, PublicEnemyVitality>;
  legalActions: CombatAction[];
  partyCombatants: Combatant[];
  activeActor: Combatant | null;
  activeActorVisibleToViewer: boolean;
  isControlledTurn: boolean;
  canResolvePendingAoo: boolean;
  controllableActorIds: ReadonlySet<string>;
  hiddenIds: ReadonlySet<string>;
  hasDecorativeLightProps: boolean;
  showEnemyHpNumbers: boolean;
}

export interface DryRunStepResult {
  state: DryRunSessionState;
  fx: AttackFx[];
  notice: string | null;
}

const DECORATIVE_LIGHT_PROP_KINDS = new Set(["candles", "shelf"]);

function ensureRunVision(run: GmEncounterRunData, settings: GmCampaignSettings): GmEncounterRunData {
  const cloned = structuredClone(run);
  cloned.hiddenUnits = cloned.hiddenUnits ?? [];
  cloned.unitControl = cloned.unitControl ?? {};
  cloned.creatureSnapshots = cloned.creatureSnapshots ?? {};
  if (!cloned.vision) {
    const mode: FogVisionMode = settings.fogOfWarDefaultMode ?? "off";
    cloned.vision = createInitialSessionVisionState({
      enabled: mode !== "off",
      mode,
      ambientLight: cloned.customVisual?.ambientLight ?? "bright",
    });
    if (settings.enforceIlluminationConcealment) {
      cloned.vision.enforceConcealment = true;
    }
  }
  return syncRunVisionMemory(cloned);
}

function partyCombatantsOf(combat: CombatState): Combatant[] {
  return combat.combatants.filter((c) => c.team === "party");
}

export function createDryRunSession(payload: DryRunResponsePayload): DryRunSessionState {
  const campaignSettings: GmCampaignSettings = payload.settings
    ? structuredClone(payload.settings)
    : structuredClone(DEFAULT_GM_CAMPAIGN_SETTINGS);
  const syncedRun = ensureRunVision(payload.run, campaignSettings);
  const party = partyCombatantsOf(syncedRun.combat);
  const firstHeroId = party[0]?.id ?? null;

  return {
    isSimulation: true,
    initialRun: structuredClone(syncedRun),
    run: syncedRun,
    simulatedParty: payload.simulatedParty,
    campaignSettings,
    partyBuilds: (payload.partyBuilds ?? []).map((b) => ({
      ...structuredClone(b),
      ownerId: undefined,
    })),
    mode: "ai",
    viewRole: "gm",
    viewAsHeroId: firstHeroId,
    controlledHeroId: firstHeroId,
    otherHeroesControl: "ai",
    unitControls: {},
    gmFogContour: true,
    localFogOverridden: false,
    lastNotice: null,
  };
}

export function resetDryRunSession(state: DryRunSessionState): DryRunSessionState {
  const restored = structuredClone(state.initialRun);
  const party = partyCombatantsOf(restored.combat);
  const firstHeroId = party[0]?.id ?? null;
  const keepViewHero =
    state.viewAsHeroId && party.some((h) => h.id === state.viewAsHeroId)
      ? state.viewAsHeroId
      : firstHeroId;
  const keepControlHero =
    state.controlledHeroId && party.some((h) => h.id === state.controlledHeroId)
      ? state.controlledHeroId
      : firstHeroId;

  return {
    ...state,
    run: restored,
    viewAsHeroId: keepViewHero,
    controlledHeroId: keepControlHero,
    localFogOverridden: false,
    lastNotice: "Ensaio reiniciado com o estado inicial (nenhuma alteração salva na campanha).",
  };
}

export function setDryRunVisionConfig(
  state: DryRunSessionState,
  patch: {
    enabled?: boolean;
    mode?: FogVisionMode;
    ambientLight?: AmbientLightLevel;
    enforceConcealment?: boolean;
  },
): DryRunSessionState {
  const nextRun = structuredClone(state.run);
  const current =
    nextRun.vision ??
    createInitialSessionVisionState({
      enabled: false,
      mode: "off",
      ambientLight: nextRun.customVisual?.ambientLight ?? "bright",
    });

  if (patch.mode !== undefined) {
    current.mode = patch.mode;
    current.enabled = patch.mode !== "off";
  }
  if (patch.enabled !== undefined) {
    current.enabled = patch.enabled;
    if (patch.enabled && current.mode === "off") {
      current.mode = "individual";
    } else if (!patch.enabled) {
      current.mode = "off";
    }
  }
  if (patch.ambientLight !== undefined) {
    current.ambientLight = patch.ambientLight;
  }
  if (patch.enforceConcealment !== undefined) {
    current.enforceConcealment = patch.enforceConcealment;
  }

  nextRun.vision = current;
  const synced = syncRunVisionMemory(nextRun);

  return {
    ...state,
    run: synced,
    localFogOverridden: true,
    lastNotice: null,
  };
}

export function resetDryRunFogMemory(state: DryRunSessionState): DryRunSessionState {
  if (!state.run.vision) return state;
  const nextRun = structuredClone(state.run);
  if (nextRun.vision) {
    nextRun.vision.exploredByKey = {};
  }
  return {
    ...state,
    run: syncRunVisionMemory(nextRun),
    lastNotice: "Memória de exploração do ensaio reiniciada.",
  };
}

export function toggleDryRunHeroLight(
  state: DryRunSessionState,
  heroId: string,
  itemId: DryRunHeroLightItemId,
  active: boolean,
): DryRunSessionState {
  const build = state.partyBuilds.find((b) => b.id === heroId);
  const combatant = state.run.combat.combatants.find((c) => c.id === heroId && c.team === "party");
  if (!combatant || !build?.bag?.includes(itemId)) {
    return {
      ...state,
      lastNotice: "Este herói não possui essa fonte de luz na mochila.",
    };
  }
  const nextRun = structuredClone(state.run);
  const toggled = toggleHeroLightInVision(nextRun.vision, heroId, combatant.name, itemId, active);
  nextRun.vision = toggled.vision;
  return {
    ...state,
    run: syncRunVisionMemory(nextRun),
    lastNotice: toggled.summary,
  };
}

export function setDryRunUnitControl(
  state: DryRunSessionState,
  combatantId: string,
  control: DryRunUnitControlMode,
): DryRunSessionState {
  const combatant = state.run.combat.combatants.find((c) => c.id === combatantId);
  if (!combatant) return state;
  const nextControls: Record<string, DryRunUnitControlMode> = {
    ...(state.unitControls ?? {}),
    [combatantId]: control,
  };
  return {
    ...state,
    mode: control === "manual" ? "play" : state.mode,
    unitControls: nextControls,
    lastNotice: `${combatant.name} configurado para ${control === "manual" ? "Manual (Simulação)" : "IA local (Simulação)"}.`,
  };
}

export function setDryRunControlPreset(
  state: DryRunSessionState,
  preset: DryRunControlPreset,
): DryRunSessionState {
  if (preset === "all_ai") {
    return {
      ...state,
      mode: "ai",
      otherHeroesControl: "ai",
      unitControls: {},
      lastNotice: "Simulação configurada: todas as unidades em IA local.",
    };
  }
  const nextControls: Record<string, DryRunUnitControlMode> = {};
  const party = partyCombatantsOf(state.run.combat);
  const focusHeroId = state.controlledHeroId ?? party[0]?.id ?? null;

  for (const c of state.run.combat.combatants) {
    if (preset === "all_units") {
      nextControls[c.id] = "manual";
    } else if (preset === "all_heroes") {
      nextControls[c.id] = c.team === "party" ? "manual" : "ai";
    } else {
      nextControls[c.id] = c.id === focusHeroId ? "manual" : "ai";
    }
  }
  return {
    ...state,
    mode: "play",
    otherHeroesControl: preset === "single_hero" ? "ai" : "manual",
    unitControls: nextControls,
    lastNotice:
      preset === "all_units"
        ? "Simulação configurada: controle manual de todos os heróis e monstros."
        : preset === "all_heroes"
          ? "Simulação configurada: todos os heróis manuais e monstros na IA."
          : "Simulação configurada: 1 herói manual e demais unidades na IA.",
  };
}

export function getDryRunUnitControl(
  state: DryRunSessionState,
  combatantId: string,
): DryRunUnitControlMode {
  if (state.mode !== "play") return "ai";
  const explicit = state.unitControls?.[combatantId];
  if (explicit) return explicit;
  const combatant = state.run.combat.combatants.find((c) => c.id === combatantId);
  if (!combatant || combatant.team !== "party") return "ai";
  if (state.otherHeroesControl === "manual") return "manual";
  const party = partyCombatantsOf(state.run.combat);
  const fallbackHeroId =
    state.controlledHeroId && party.some((c) => c.id === state.controlledHeroId)
      ? state.controlledHeroId
      : (party[0]?.id ?? null);
  return combatant.id === fallbackHeroId ? "manual" : "ai";
}

export function getDryRunControllableIds(state: DryRunSessionState): ReadonlySet<string> {
  if (state.mode !== "play") return new Set();
  const ids = new Set<string>();
  for (const c of state.run.combat.combatants) {
    if (getDryRunUnitControl(state, c.id) === "manual") {
      ids.add(c.id);
    }
  }
  return ids;
}

function resolveEffectiveViewerHeroIds(
  state: DryRunSessionState,
  forActorId?: string,
): string[] {
  const party = partyCombatantsOf(state.run.combat);
  if (forActorId && party.some((h) => h.id === forActorId)) {
    return [forActorId];
  }
  if (state.viewAsHeroId && party.some((h) => h.id === state.viewAsHeroId)) {
    return [state.viewAsHeroId];
  }
  if (state.controlledHeroId && party.some((h) => h.id === state.controlledHeroId)) {
    return [state.controlledHeroId];
  }
  return party[0] ? [party[0].id] : [];
}

function buildDryRunApplyOpts(
  run: GmEncounterRunData,
  state: DryRunSessionState,
  controllableIds: ReadonlySet<string>,
  allowGmArbitrationOnPc = false,
): ApplyActionOptions {
  return {
    aooMode: state.mode === "play" ? "prompt" : "auto",
    shouldPromptAoo: (reactor) =>
      state.mode === "play" && controllableIds.has(reactor.id),
    revealHpInLog: (target) =>
      target.team === "party" || state.campaignSettings.showEnemyHpToPlayers,
    enforceAdjudicatedInvisibility: true,
    allowGmArbitrationOnPc: Boolean(allowGmArbitrationOnPc),
    getConcealmentPercent: (attacker, target, current) =>
      combatConcealmentForAttack({ ...run, combat: current }, attacker, target, state.campaignSettings),
  };
}

function samePos(a?: Position, b?: Position): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y;
}

function samePath(a?: Position[], b?: Position[]): boolean {
  if (!a && !b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((p, idx) => p.x === b[idx]!.x && p.y === b[idx]!.y);
}

function matchesLegalAction(candidate: CombatAction, legal: CombatAction): boolean {
  if (candidate.type !== legal.type || candidate.actorId !== legal.actorId) return false;
  if (candidate.targetId !== legal.targetId) return false;
  if (candidate.attackId !== legal.attackId) return false;
  if (candidate.spellId !== legal.spellId) return false;
  if (candidate.itemId !== legal.itemId) return false;
  if (candidate.consumableInstanceId !== legal.consumableInstanceId) return false;
  if (candidate.abilityId !== legal.abilityId) return false;
  if (candidate.edgeId !== legal.edgeId) return false;
  if ((candidate.type === "hop-up" || candidate.type === "jump-down" || candidate.type === "long-jump") && candidate.expectedRevision !== legal.expectedRevision) return false;
  if (candidate.holdId !== legal.holdId) return false;
  if (candidate.escapeMethod !== legal.escapeMethod) return false;
  if ((candidate.damageMode ?? "lethal") !== (legal.damageMode ?? "lethal")) return false;
  if ((candidate.restraintKind ?? "") !== (legal.restraintKind ?? "")) return false;
  if (candidate.style !== legal.style) return false;
  if (candidate.amount !== legal.amount) return false;
  if (Boolean(candidate.defensive) !== Boolean(legal.defensive)) return false;
  if (Boolean(candidate.accelerated) !== Boolean(legal.accelerated)) return false;
  if (candidate.facing !== legal.facing) return false;
  if (!samePos(candidate.destination, legal.destination)) return false;
  if (candidate.destinationElevationFeet !== legal.destinationElevationFeet) return false;
  if (candidate.path && legal.path && !samePath(candidate.path, legal.path)) return false;
  return true;
}

/**
 * Calcula a projeção completa do ensaio (visão GM ou Jogador, fog, props filtrados,
 * ações legais sem atalhos contra inimigos invisíveis, AoO pendente e metadados de HUD).
 */
export function projectDryRunView(state: DryRunSessionState): DryRunProjectedView {
  const controllableActorIds = getDryRunControllableIds(state);
  const partyCombatants = partyCombatantsOf(state.run.combat);
  const activeActor =
    state.run.combat.status === "active" && state.run.combat.initiative.length > 0
      ? currentActor(state.run.combat)
      : null;

  const actingHeroForLegality = state.run.combat.pendingAoo
    ? state.run.combat.pendingAoo.reactorId
    : activeActor?.team === "party"
      ? activeActor.id
      : undefined;

  const playerHeroIds = resolveEffectiveViewerHeroIds(state);
  const actingHeroIds = resolveEffectiveViewerHeroIds(state, actingHeroForLegality);

  // Projeção do herói atuante usada para validar legalActions sem jamais permitir atalhos sobre inimigos invisíveis
  const actingHeroProjection = projectEncounterRunForPlayer({
    run: state.run,
    viewerUserId: "dry-run-player",
    viewerHeroIds: actingHeroIds,
    partyBuilds: state.partyBuilds,
    settings: state.campaignSettings,
    paused: false,
    yourHeroId: actingHeroIds[0] ?? null,
    controllableActorIds,
  });

  const hasDecorativeLightProps = Boolean(
    state.run.customVisual?.props.some(
      (p) =>
        DECORATIVE_LIGHT_PROP_KINDS.has(p.kind) &&
        (state.viewRole === "gm" || p.visibility === "public"),
    ),
  );

  if (state.viewRole === "player") {
    const playerProjection =
      playerHeroIds[0] === actingHeroIds[0]
        ? actingHeroProjection
        : projectEncounterRunForPlayer({
            run: state.run,
            viewerUserId: "dry-run-player",
            viewerHeroIds: playerHeroIds,
            partyBuilds: state.partyBuilds,
            settings: state.campaignSettings,
            paused: false,
            yourHeroId: playerHeroIds[0] ?? null,
            controllableActorIds,
          });

    // Quando o jogador olha pelos olhos de outro herói, as ações legais ainda obedecem à visão do herói atuante
    const legalActions =
      state.mode === "play" ? actingHeroProjection.encounter.legalActions : [];
    const activeActorVisible = Boolean(
      activeActor && !playerProjection.hiddenIds.has(activeActor.id),
    );
    const pending = state.run.combat.pendingAoo;
    const canResolvePendingAoo = Boolean(
      state.mode === "play" &&
        pending &&
        legalActions.some((a) => a.type === "aoo" || a.type === "decline-aoo"),
    );

    return {
      effectiveRole: "player",
      combat: playerProjection.encounter.combat,
      customVisual: playerProjection.encounter.customVisual,
      scenePreset: playerProjection.encounter.scenePreset,
      vision: playerProjection.encounter.vision ?? null,
      rawVision: playerProjection.encounter.vision ?? null,
      enemyVitality: playerProjection.encounter.enemyVitality,
      legalActions,
      partyCombatants,
      activeActor: activeActorVisible ? activeActor : null,
      activeActorVisibleToViewer: activeActorVisible,
      isControlledTurn: Boolean(
        state.mode === "play" &&
          !pending &&
          activeActor &&
          controllableActorIds.has(activeActor.id),
      ),
      canResolvePendingAoo,
      controllableActorIds,
      hiddenIds: playerProjection.hiddenIds,
      hasDecorativeLightProps,
      showEnemyHpNumbers: state.campaignSettings.showEnemyHpToPlayers,
    };
  }

  // Visão Mestre: vê mapa inteiro, props/portas secretos e todos os inimigos.
  // Quando um herói está atuando em modo "play", as ações legais respeitam estritamente a visão do herói;
  // quando um monstro/NPC está atuando sob controle manual do Mestre na simulação, libera as ações legais do monstro.
  const actingCombatantId = state.run.combat.pendingAoo
    ? state.run.combat.pendingAoo.reactorId
    : activeActor?.id;
  const actingCombatant = actingCombatantId
    ? state.run.combat.combatants.find((c) => c.id === actingCombatantId)
    : undefined;
  const isActingMonster = Boolean(actingCombatant && actingCombatant.team !== "party");

  const gmEncounter = projectEncounterRunForGm({
    run: state.run,
    viewerUserId: "dry-run-gm",
    paused: false,
    controllableActorIds: state.mode === "play" ? controllableActorIds : new Set(),
    hiddenIdsForLegalActions: isActingMonster ? new Set() : actingHeroProjection.hiddenIds,
  });

  const rawVision = gmEncounter.vision ?? null;
  const boardVision =
    rawVision && !state.gmFogContour ? { ...rawVision, enabled: false } : rawVision;
  const pending = state.run.combat.pendingAoo;
  const canResolvePendingAoo = Boolean(
    state.mode === "play" &&
      pending &&
      gmEncounter.legalActions.some((a) => a.type === "aoo" || a.type === "decline-aoo"),
  );

  return {
    effectiveRole: "gm",
    combat: gmEncounter.combat,
    customVisual: gmEncounter.customVisual,
    scenePreset: gmEncounter.scenePreset,
    vision: boardVision,
    rawVision,
    enemyVitality: {},
    legalActions: state.mode === "play" ? gmEncounter.legalActions : [],
    partyCombatants,
    activeActor,
    activeActorVisibleToViewer: true,
    isControlledTurn: Boolean(
      state.mode === "play" &&
        !pending &&
        activeActor &&
        controllableActorIds.has(activeActor.id),
    ),
    canResolvePendingAoo,
    controllableActorIds,
    hiddenIds: actingHeroProjection.hiddenIds,
    hasDecorativeLightProps,
    showEnemyHpNumbers: true,
  };
}

/**
 * Executa uma ação manual do jogador no modo "Jogar ensaio", validando estritamente
 * contra as ações legais filtradas pela visão do herói e aplicando bump-reveal + camuflagem 3.5.
 */
export function executeDryRunAction(
  state: DryRunSessionState,
  action: CombatAction,
): DryRunStepResult {
  if (state.mode !== "play") {
    throw new Error('Ative o modo "Jogar ensaio" para controlar o herói manualmente.');
  }

  const controllableIds = getDryRunControllableIds(state);
  if (!controllableIds.has(action.actorId)) {
    throw new Error("Esta unidade não está em modo Manual nesta simulação.");
  }

  const actingCombatant = state.run.combat.combatants.find((c) => c.id === action.actorId);
  const isMonsterActor = Boolean(actingCombatant && actingCombatant.team !== "party");

  let allowedActions: CombatAction[];
  if (isMonsterActor && state.viewRole === "gm") {
    const gmProj = projectEncounterRunForGm({
      run: state.run,
      viewerUserId: "dry-run-gm",
      paused: false,
      controllableActorIds: controllableIds,
      hiddenIdsForLegalActions: new Set(),
    });
    allowedActions = gmProj.legalActions;
  } else {
    const actingHeroIds = resolveEffectiveViewerHeroIds(state, action.actorId);
    const actingProj = projectEncounterRunForPlayer({
      run: state.run,
      viewerUserId: "dry-run-player",
      viewerHeroIds: actingHeroIds,
      partyBuilds: state.partyBuilds,
      settings: state.campaignSettings,
      paused: false,
      yourHeroId: actingHeroIds[0] ?? null,
      controllableActorIds: controllableIds,
    });

    if (action.targetId && actingProj.hiddenIds.has(action.targetId)) {
      throw new Error("Alvo fora do campo de visão — não é possível atacar inimigos ocultos pela névoa.");
    }
    allowedActions = actingProj.encounter.legalActions;
  }

  // Transformações listadas pelo motor são amostras limitadas. A UI busca
  // todas as formas elegíveis; preserve a forma solicitada (em vez de trocar
  // pela primeira da amostra), mas exija a mesma fonte/alvo/preparação legal.
  // O motor ainda valida forma, DV, porte, volume, ação e recursos.
  const transformSourceAllowed = action.type === "transform" &&
    allowedActions.some((legal) =>
      matchesLegalAction(action, legal) &&
      (action.transformationSource ?? "wild-shape") === (legal.transformationSource ?? "wild-shape") &&
      action.preparedEntryId === legal.preparedEntryId,
    );
  const matched =
    (action.type === "fly" &&
      allowedActions.some((legal) => legal.type === "fly" && legal.actorId === action.actorId)) ||
    transformSourceAllowed
      ? action
      : action.type === "transform" ? undefined
      : allowedActions.find((legal) => matchesLegalAction(action, legal));
  if (!matched) {
    throw new Error("Ação ilegal para o estado atual ou bloqueada pelas regras de visão/terreno.");
  }

  const nextRun = structuredClone(state.run);
  const prevLogLen = nextRun.combat.log.length;
  const actionToApply =
    action.sequenceCursor !== undefined
      ? { ...matched, sequenceCursor: action.sequenceCursor }
      : matched;
  const applied = resolveCombatActionWithFogBump({
    combat: nextRun.combat,
    action: actionToApply,
    vision: nextRun.vision,
    partyBuilds: state.partyBuilds,
    applyOpts: buildDryRunApplyOpts(
      nextRun,
      state,
      controllableIds,
      Boolean(state.mode === "play" && action.gmAuthorizePcMentalControl),
    ),
  });
  nextRun.combat = applied.combat;

  if (
    nextRun.vision?.stealthedUnits?.[matched.actorId] &&
    (matched.type === "attack" ||
      matched.type === "full-attack" ||
      matched.type === "charge" ||
      matched.type === "cast" ||
      matched.type === "grapple-start" ||
      matched.type === "grapple-pin" ||
      matched.type === "grapple-hog-tie")
  ) {
    delete nextRun.vision.stealthedUnits[matched.actorId];
  }

  const synced = syncRunVisionMemory(nextRun);
  const newEvents = synced.combat.log.slice(prevLogLen);
  const fx = buildAttackFx(newEvents, synced.combat.combatants);
  const notice = applied.bumped
    ? `Esbarrou em ${applied.bumpedEnemyName ?? "um inimigo"} na escuridão!`
    : null;

  return {
    state: {
      ...state,
      run: synced,
      lastNotice: notice,
    },
    fx,
    notice,
  };
}

/**
 * Executa uma substituição de magia por artefato (ex.: Graça de Eldranor) no modo Ensaio.
 * Usa exclusivamente uma cópia isolada em memória — nunca altera instâncias reais nem o banco.
 */
export function executeDryRunArtifactCast(
  state: DryRunSessionState,
  input: {
    actorId: string;
    artifactInstanceId: string;
    artifactPowerId: string;
    sacrificedEntryId: string;
    spellId: string;
    targetId?: string;
    defensive?: boolean;
    targetSpellInfo?: SubstitutionSpellInfo | null;
  },
): DryRunStepResult {
  if (state.run.combat.status !== "active") {
    throw new Error("O combate de ensaio já foi encerrado.");
  }
  if (state.run.combat.pendingAoo) {
    throw new Error("Resolva o Ataque de Oportunidade pendente primeiro.");
  }
  const actor = currentActor(state.run.combat);
  if (actor.id !== input.actorId) {
    throw new Error("Só é possível ativar o poder do artefato no turno do portador.");
  }

  const nextRun = structuredClone(state.run);
  const prevLogLen = nextRun.combat.log.length;
  const controllableIds = getDryRunControllableIds(state);
  const baseOpts = buildDryRunApplyOpts(nextRun, state, controllableIds);
  const applyOpts: ApplyActionOptions = {
    ...baseOpts,
    ...(input.targetSpellInfo
      ? {
          resolveSubstitutionSpell: (id: string) =>
            id === input.targetSpellInfo!.id ? input.targetSpellInfo! : null,
        }
      : {}),
  };

  nextRun.combat = applyAction(
    nextRun.combat,
    {
      type: "artifact-cast",
      actorId: input.actorId,
      artifactInstanceId: input.artifactInstanceId,
      artifactPowerId: input.artifactPowerId,
      sacrificedEntryId: input.sacrificedEntryId,
      spellId: input.spellId,
      ...(input.targetId ? { targetId: input.targetId } : {}),
      ...(input.defensive ? { defensive: true } : {}),
    },
    applyOpts,
  );

  if (nextRun.vision?.stealthedUnits?.[input.actorId]) {
    delete nextRun.vision.stealthedUnits[input.actorId];
  }

  const synced = syncRunVisionMemory(nextRun);
  const newEvents = synced.combat.log.slice(prevLogLen);
  const fx = buildAttackFx(newEvents, synced.combat.combatants);
  const notice =
    newEvents[newEvents.length - 1]?.message ??
    "Poder de artefato executado no ensaio isolado (sem alterar a campanha).";

  return {
    state: {
      ...state,
      run: synced,
      lastNotice: notice,
    },
    fx,
    notice,
  };
}

/**
 * Executa 1 ação ou 1 turno completo da IA no ensaio, respeitando Cloud of War,
 * camuflagem por iluminação, AoO pendente para o herói jogável e memória de visão.
 */
export function executeDryRunAiStep(
  state: DryRunSessionState,
  options: { singleAction?: boolean } = {},
): DryRunStepResult {
  if (state.run.combat.status !== "active") {
    return { state, fx: [], notice: null };
  }
  if (state.run.combat.pendingAoo) {
    return {
      state: {
        ...state,
        lastNotice: "Resolva o Ataque de Oportunidade pendente antes de avançar a IA.",
      },
      fx: [],
      notice: "Resolva o Ataque de Oportunidade pendente antes de avançar a IA.",
    };
  }

  const nextRun = structuredClone(state.run);
  const actor = currentActor(nextRun.combat);
  const controllableIds = getDryRunControllableIds(state);
  const prevLogLen = nextRun.combat.log.length;
  const aiOpts = {
    ...buildDryRunApplyOpts(nextRun, state, controllableIds),
    difficulty: nextRun.combat.aiDifficulty ?? state.campaignSettings.defaultAiDifficulty,
    vision: nextRun.vision ?? null,
  };

  nextRun.combat = options.singleAction
    ? stepAiAction(nextRun.combat, actor.id, { ...aiOpts, singleAction: true })
    : playAiUnitTurn(nextRun.combat, actor.id, aiOpts);

  const newEvents = nextRun.combat.log.slice(prevLogLen);
  if (
    nextRun.vision?.stealthedUnits?.[actor.id] &&
    newEvents.some((e) => e.type === "hit" || e.type === "miss" || e.type === "cast")
  ) {
    delete nextRun.vision.stealthedUnits[actor.id];
  }

  const synced = syncRunVisionMemory(nextRun);
  const fx = buildAttackFx(newEvents, synced.combat.combatants);
  const notice = synced.combat.pendingAoo
    ? "Ataque de Oportunidade disponível!"
    : null;

  return {
    state: {
      ...state,
      run: synced,
      lastNotice: notice,
    },
    fx,
    notice,
  };
}

/**
 * Avança turnos da IA automaticamente até chegar à vez de um herói controlado no modo "Jogar ensaio"
 * (ou parar imediatamente em AoO pendente / fim de combate).
 */
export function advanceDryRunAiUntilControlledTurn(
  state: DryRunSessionState,
  maxTurns = 16,
): DryRunStepResult {
  let cur = state;
  const allFx: AttackFx[] = [];
  let notice: string | null = null;
  const controllableIds = getDryRunControllableIds(cur);

  for (let i = 0; i < maxTurns; i += 1) {
    if (cur.run.combat.status !== "active" || cur.run.combat.pendingAoo) break;
    const actor = currentActor(cur.run.combat);
    if (controllableIds.has(actor.id) && !isOutOfFight(actor)) break;
    const beforeKey = `${cur.run.combat.round}:${cur.run.combat.turnIndex}:${cur.run.combat.log.length}`;
    const step = executeDryRunAiStep(cur, { singleAction: false });
    cur = step.state;
    allFx.push(...step.fx);
    if (step.notice) notice = step.notice;
    const afterKey = `${cur.run.combat.round}:${cur.run.combat.turnIndex}:${cur.run.combat.log.length}`;
    if (beforeKey === afterKey) break;
  }

  return { state: cur, fx: allFx, notice };
}
