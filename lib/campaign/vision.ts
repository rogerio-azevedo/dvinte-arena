import {projectStoryPounceOverlapView} from "@/lib/rules/combat/fleshraker-overlap-view";
import { stripPrivateSummonFields, isTemporarySummon } from "@/lib/rules/spells/p3b-summoning/state-projection";
import {isInvisibleInCombat} from "@/lib/rules/spells/invisibility-purge/runtime";
import { visionMagicSuppressedAt } from "@/lib/rules/vision-magic";
import { getEffectiveZoneCells, glitterdustHidePenalty } from "@/lib/rules/spells/p2-rules";
import { resolveAiVisibleEnemyIds } from "@/lib/ai/tactics";
import { combatantVisionObserver } from "@/lib/rules/combat-vision";
import { abilityModifier } from "@/lib/rules/character";
import { effectiveAbilityScore } from "@/lib/rules/combat/maneuvers";
import { sanitizeActiveEffectsForViewer } from "@/lib/rules/effective-sheet";
import { applyAction, currentActor, getVisibleFlankingHints, type ApplyActionOptions } from "@/lib/rules/combat/engine";
import { remapProjectedAttackSequence } from "@/lib/rules/combat/attack-sequence-projection";
import { projectInteractiveRollsForViewer } from "@/lib/rules/interactive-rolls";
import { hasCondition, isOutOfFight } from "@/lib/rules/conditions";
import { keyOf } from "@/lib/rules/grid";
import { combatantElevationFeet, footprintCells } from "@/lib/rules/terrain";
import type {
  ArenaMap,
  CharacterBuild,
  CombatAction,
  CombatState,
  Combatant,
  Position,
} from "@/lib/rules/types";
import {
  CELL_VISION_CODE,
  LIGHT_SOURCE_PRESETS,
  accumulateExplored,
  buildViewerVisionProjection,
  collectCombatSpellLightSources,
  computeLightField,
  computeObserverVision,
  createInitialSessionVisionState,
  decodeExploredBitset,
  encodeExploredBitset,
  extinguishFlamesInSleetStorm,
  getVisionOpaqueWalls,
  hasSpecialSenseToTarget,
  isTargetPreciselyDetected,
  specialSenseAllowedByOverride,
  mergeVisionGrids,
  type AmbientLightLevel,
  type FogVisionMode,
  type LightSource,
  type LightSourceKind,
  type SessionVisionState,
  type ViewerVisionProjection,
  type VisionObserver,
} from "@/lib/rules/vision";
import type { CampaignEncounterSpec } from "./types";

export const HERO_LIGHT_ITEM_IDS = [
  "torch",
  "lantern-hooded",
  "lantern-bullseye",
  "sunrod",
] as const;

export type HeroLightItemId = (typeof HERO_LIGHT_ITEM_IDS)[number];

const HERO_LIGHT_SET: ReadonlySet<string> = new Set(HERO_LIGHT_ITEM_IDS);

const VALID_LIGHT_KINDS: ReadonlySet<LightSourceKind> = new Set([
  "campfire",
  "bonfire",
  "torch",
  "lantern-hooded",
  "lantern-bullseye",
  "sunrod",
  "brazier",
  "spell-light",
  "spell-daylight",
  "custom",
]);

const VALID_MODES: ReadonlySet<FogVisionMode> = new Set(["off", "party", "individual"]);
const VALID_AMBIENT: ReadonlySet<AmbientLightLevel> = new Set(["bright", "dim", "darkness"]);

export function isHeroLightItemId(value: string): value is HeroLightItemId {
  return HERO_LIGHT_SET.has(value);
}

export function heroLightSourceId(heroId: string, itemId: HeroLightItemId): string {
  return `hero-light:${heroId}:${itemId}`;
}

export function heroOwnedLightItems(
  build: Pick<CharacterBuild, "bag" | "inventoryInstances">,
): Array<{ id: HeroLightItemId; label: string }> {
  const owned = new Set<HeroLightItemId>();
  for (const id of build.bag ?? []) {
    if (isHeroLightItemId(id)) owned.add(id);
  }
  for (const inst of build.inventoryInstances ?? []) {
    if (isHeroLightItemId(inst.itemId)) owned.add(inst.itemId);
  }
  return HERO_LIGHT_ITEM_IDS.filter((id) => owned.has(id)).map((id) => ({
    id,
    label: LIGHT_SOURCE_PRESETS[id].label,
  }));
}

export function partyHasAnyLightItem(party: readonly CharacterBuild[]): boolean {
  return party.some((hero) => heroOwnedLightItems(hero).length > 0);
}

export function buildPartyCombatVisionObservers(combat: CombatState): VisionObserver[] {
  return combat.combatants
    .filter((c) => c.team === "party" && !isTemporarySummon(c))
    .map((c) => combatantVisionObserver(combat.map, c, undefined, combat));
}

function collectActorMaps(combat: CombatState): {
  actorPositions: Map<string, Position>;
  actorElevations: Map<string, number>;
  actorFacings: Map<string, number>;
} {
  const actorPositions = new Map<string, Position>();
  const actorElevations = new Map<string, number>();
  const actorFacings = new Map<string, number>();
  for (const c of combat.combatants) {
    actorPositions.set(c.id, c.position);
    actorElevations.set(c.id, combatantElevationFeet(combat.map, c));
    if (c.facing !== undefined) actorFacings.set(c.id, c.facing);
  }
  return { actorPositions, actorElevations, actorFacings };
}

export function syncCampaignCombatVision(
  vision: SessionVisionState | null | undefined,
  combat: CombatState,
): SessionVisionState | null {
  if (!vision) return null;
  if (!vision.enabled || vision.mode === "off") return vision;
  const effectiveVision = extinguishFlamesInSleetStorm(vision, combat);

  const observers = buildPartyCombatVisionObservers(combat);
  const { actorPositions, actorElevations, actorFacings } = collectActorMaps(combat);
  const spellLights = collectCombatSpellLightSources(combat);
  const allSources = spellLights.length
    ? [...effectiveVision.lightSources, ...spellLights]
    : effectiveVision.lightSources;
  const opaqueWalls = getVisionOpaqueWalls(combat.map);
  const maxMult = observers.reduce(
    (best, obs) => Math.max(best, obs.profile.lowLightMultiplier),
    1,
  );
  const lightField = computeLightField(combat.map, allSources, {
    actorPositions,
    actorElevations,
    actorFacings,
    opaqueWalls,
    maxMultiplier: Math.max(2, maxMult),
  });

  const cellCount = combat.map.width * combat.map.height;
  const nextExplored: Record<string, string> = { ...effectiveVision.exploredByKey };
  const allGrids: Uint8Array[] = [];

  for (const observer of observers) {
    const prev = decodeExploredBitset(nextExplored[observer.id], cellCount);
    const live = computeObserverVision(combat.map, observer, {
      ambientLight: effectiveVision.ambientLight,
      lightField,
      explored: prev,
      gmOverride: effectiveVision.gmOverride,
      opaqueWalls,
    });
    allGrids.push(live);
    nextExplored[observer.id] = encodeExploredBitset(accumulateExplored(prev, live));
  }

  if (allGrids.length > 0) {
    const prevParty = decodeExploredBitset(nextExplored.party, cellCount);
    const mergedParty = mergeVisionGrids(allGrids, cellCount);
    nextExplored.party = encodeExploredBitset(accumulateExplored(prevParty, mergedParty));
  }

  return {
    ...effectiveVision,
    exploredByKey: nextExplored,
  };
}

export function createCampaignEncounterVision(
  encounter: CampaignEncounterSpec,
  combat: CombatState,
): SessionVisionState | null {
  const cfg = encounter.vision;
  if (!cfg || !cfg.enabled || cfg.mode === "off") return null;
  const initial = createInitialSessionVisionState({
    enabled: true,
    mode: cfg.mode,
    ambientLight: cfg.ambientLight,
    lightSources: cfg.lightSources,
  });
  if (cfg.enforceConcealment) {
    initial.enforceConcealment = true;
  }
  return syncCampaignCombatVision(initial, combat);
}

export function toggleCampaignHeroLight(input: {
  vision: SessionVisionState | null | undefined;
  combat: CombatState;
  hero: CharacterBuild;
  itemId: HeroLightItemId;
  active: boolean;
}): SessionVisionState {
  const { vision, combat, hero, itemId, active } = input;
  if (!vision?.enabled) {
    throw new Error("Iluminação tática não está ativa neste encontro.");
  }
  if (!heroOwnedLightItems(hero).some((item) => item.id === itemId)) {
    throw new Error("Herói não possui esta fonte de luz na mochila.");
  }
  const combatant = combat.combatants.find((c) => c.id === hero.id && c.team === "party");
  if (!combatant || isOutOfFight(combatant) || hasCondition(combatant, "unconscious")) {
    throw new Error("Herói incapacitado não pode acender ou apagar luz.");
  }

  const nextVision: SessionVisionState = structuredClone(vision);
  const sourceId = heroLightSourceId(hero.id, itemId);
  const preset = LIGHT_SOURCE_PRESETS[itemId];
  const existingIdx = nextVision.lightSources.findIndex((s) => s.id === sourceId);

  if (active) {
    const source: LightSource = {
      id: sourceId,
      label: `${preset.label} (${hero.name})`,
      kind: itemId,
      anchor: { kind: "actor", actorId: hero.id },
      brightFeet: preset.brightFeet,
      dimFeet: preset.dimFeet,
      active: true,
      colorHex: preset.colorHex,
    };
    if (existingIdx >= 0) nextVision.lightSources[existingIdx] = source;
    else nextVision.lightSources.push(source);
  } else if (existingIdx >= 0) {
    nextVision.lightSources.splice(existingIdx, 1);
  }

  return syncCampaignCombatVision(nextVision, combat) ?? nextVision;
}

export interface CampaignCombatProjection {
  combat: CombatState;
  vision: ViewerVisionProjection | null;
  hiddenEnemyIds: string[];
  currentActorHidden: boolean;
}

/** Visão compartilhada une resultados individuais, nunca empresta os sentidos. */
function projectStoryPerception(combat: CombatState, vision: SessionVisionState, viewerHeroIds?: readonly string[]) {
  const allObservers = buildPartyCombatVisionObservers(combat);
  const { actorPositions, actorElevations, actorFacings } = collectActorMaps(combat);
  const spellLights = collectCombatSpellLightSources(combat);
  const viewerSet = viewerHeroIds ? new Set(viewerHeroIds) : null;
  if (viewerSet) for (const c of combat.combatants) {
    if (c.companionMeta && viewerSet.has(c.companionMeta.ownerCombatantId)) viewerSet.add(c.id);
  }
  const observers = vision.mode === "individual" && viewerSet
    ? allObservers.filter(o => viewerSet.has(o.id)) : allObservers;
  const primary = observers[0];
  const common = { map: combat.map, vision, actorPositions, actorElevations, actorFacings, extraLightSources: spellLights };
  let projection = buildViewerVisionProjection({
    ...common, observers,
    exploredKey: vision.mode === "individual" ? (viewerHeroIds?.[0] ?? "party") : "party",
    heroSummary: vision.mode === "individual" && primary
      ? { heroId: primary.id, heroName: primary.name ?? null } : { heroId: null, heroName: null },
  });
  const observerGrids = new Map(observers.map(observer => [observer.id,
    buildViewerVisionProjection({...common, observers: [{ ...observer, profile: { ...observer.profile, blindsightFeet: 0 } }],
      exploredKey: observer.id })]));
  const hiddenIds = new Set<string>();
  let unseenPresence = false;
  const spotBonus = new Map(combat.combatants.map(c=>[c.id,abilityModifier(effectiveAbilityScore(c,"wis"))]));
  for (const c of combat.combatants) {
    if (c.team === "party" && !isTemporarySummon(c)) continue;
    const suppressed = visionMagicSuppressedAt(combat, c);
    const target = { position: c.position, size: c.size, elevationFeet: actorElevations.get(c.id),
      invisible: isInvisibleInCombat(combat,c) };
    if (!observers.some(observer=>isTargetPreciselyDetected({
      map: combat.map, observer, visualProjection: observerGrids.get(observer.id)!,
      target, gmOverride: vision.gmOverride, stealth: vision.stealthedUnits?.[c.id], spotBonus: spotBonus.get(observer.id),
      combat, hidePenalty: glitterdustHidePenalty(c, suppressed),
    }))) {
      hiddenIds.add(c.id);
      if (!hasCondition(c,"dead") && specialSenseAllowedByOverride(target,vision.gmOverride) &&
          observers.some(observer=>hasSpecialSenseToTarget(combat.map,observer,target,"blindsense"))) unseenPresence = true;
    }
  }
  // Iluminação é pública quando alcança o observador; origem, coordenadas e nome do portador oculto não são.
  const hiddenSources = new Set([...vision.lightSources,...spellLights]
    .filter(source=>source.anchor.kind==="actor" && hiddenIds.has(source.anchor.actorId)).map(source=>source.id));
  projection = {...projection, visibleLightSources: projection.visibleLightSources.filter(source=>!hiddenSources.has(source.id)),
    ...(unseenPresence ? { unseenPresence: true as const } : {})};
  return { projection, hiddenIds };
}

/** Percepção mágica SRD 3.5 (invisibilidade e zonas de névoa/Sleet Storm) mesmo quando Fog de mapa está desligado. */
export function computeStoryMagicalHiddenIds(
  combat: CombatState,
  viewerHeroIds?: readonly string[],
): Set<string> {
  const hiddenIds = new Set<string>();
  const hasFogZones = Boolean(
    combat.zones?.some((z) => z.expiresRound >= combat.round && z.obscuresVision),
  );
  const hasInvisibleEnemy = combat.combatants.some(
    (c) =>
      (c.team !== "party" || isTemporarySummon(c)) &&
      isInvisibleInCombat(combat,c),
  );
  if (!hasFogZones && !hasInvisibleEnemy) return hiddenIds;

  const allObservers = buildPartyCombatVisionObservers(combat);
  const viewerSet = viewerHeroIds ? new Set(viewerHeroIds) : null;
  if (viewerSet) {
    for (const c of combat.combatants) {
      if (c.companionMeta && viewerSet.has(c.companionMeta.ownerCombatantId)) {
        viewerSet.add(c.id);
      }
    }
  }
  const observers =
    viewerSet && viewerSet.size > 0
      ? allObservers.filter((o) => viewerSet.has(o.id))
      : allObservers;
  const allOpen = {
    enabled: false,
    width: combat.map.width,
    height: combat.map.height,
    cells: new Uint8Array(combat.map.width * combat.map.height).fill(4),
  };
  const emptyOverride = { forcedVisible: [], forcedHidden: [] };
  for (const c of combat.combatants) {
    if (c.team === "party" && !isTemporarySummon(c)) continue;
    const suppressed = visionMagicSuppressedAt(combat, c);
    const inv = isInvisibleInCombat(combat,c);
    if (!inv && !hasFogZones) continue;
    const target = {
      position: c.position,
      size: c.size,
      elevationFeet: combatantElevationFeet(combat.map, c),
      invisible: inv,
    };
    const detected = observers.some((observer) =>
      isTargetPreciselyDetected({
        map: combat.map,
        observer,
        visualProjection: allOpen,
        target,
        gmOverride: emptyOverride,
        combat,
        hidePenalty: glitterdustHidePenalty(c, suppressed),
      }),
    );
    if (!detected) hiddenIds.add(c.id);
  }
  return hiddenIds;
}

/** Alvos diretos inválidos e invisíveis recebem a mesma recusa, antes de consumir ações ou recursos. */
export function campaignActionTargetsVisible(combat: CombatState, action: CombatAction, vision?: SessionVisionState | null,
    viewerHeroIds?: readonly string[]): boolean {
  const fogOn = Boolean(vision?.enabled && vision.mode !== "off");
  // Expulsão/repreensão parcial não pode escolher candidatos fora da percepção.
  // Resposta idêntica com ou sem mortos-vivos ocultos, antes de RNG e débito.
  if (fogOn && (action.type === "turn-undead" || action.type === "greater-turn-undead")) return false;
  const hasTargetedInput = Boolean(
    action.targetId ||
      action.targetIds?.length ||
      action.sequence?.length ||
      action.holdId ||
      action.type === "aoo" ||
      action.type === "hellfire-shield-react",
  );
  if (!hasTargetedInput) return true;
  const hiddenIds = fogOn
    ? projectStoryPerception(combat, vision!, viewerHeroIds).hiddenIds
    : computeStoryMagicalHiddenIds(combat, viewerHeroIds);
  if (!fogOn && hiddenIds.size === 0) return true;
  return actionTargetsAllowed(combat, action, hiddenIds);
}

function actionTargetsAllowed(combat: CombatState, action: CombatAction, hiddenIds: ReadonlySet<string>): boolean {
  const allowed = (id: string) => !hiddenIds.has(id) && combat.combatants.some(c=>c.id===id);
  if (action.targetId && !allowed(action.targetId)) return false;
  if (action.targetIds?.some(id=>!allowed(id))) return false;
  if (action.sequence?.some(step=>!allowed(step.targetId))) return false;
  if (action.holdId) {
    const hold = combat.holds?.find(h=>h.id===action.holdId);
    if (!hold || !allowed(hold.grapplerId) || !allowed(hold.targetId)) return false;
  }
  if (action.type === "aoo" && combat.pendingAoo && !allowed(combat.pendingAoo.moverId)) {
    return false;
  }
  if (
    action.type === "hellfire-shield-react" &&
    combat.pendingHellfireShield &&
    !allowed(combat.pendingHellfireShield.attackerId)
  ) {
    return false;
  }
  return true;
}

/**
 * Projeta o combate do Modo História para o espectador (solo ou co-op),
 * ocultando inimigos fora da visão em todas as superfícies: tokens, lista de
 * iniciativa, log/timeline, seleção de alvo, lastMove, replay (actionLog) e payload online.
 */
export function projectCampaignCombatForViewer(input: {
  combat: CombatState;
  vision: SessionVisionState | null | undefined;
  viewerHeroIds?: readonly string[];
  viewerUserId?: string | null;
  stripSecrets?: boolean;
}): CampaignCombatProjection {
  const { combat, vision, viewerHeroIds, viewerUserId, stripSecrets = false } = input;
  const finishCombatProjection=(projected:CombatState):CombatState=>{
    const clean=stripPrivateSummonFields(projected);
    if(!stripSecrets)return clean;
    const visibleById=new Map(clean.combatants.map(c=>[c.id,c]));
    const view=projectStoryPounceOverlapView(combat,new Set(visibleById.keys()))?.filter(pair=>{
      const source=visibleById.get(pair.sourceId)!,target=visibleById.get(pair.targetId)!;
      return footprintCells(source.position,source.size).length===1&&footprintCells(target.position,target.size).length===1&&
        combatantElevationFeet(clean.map,source)===pair.elevationFeet&&combatantElevationFeet(clean.map,target)===pair.elevationFeet;
    });
    return view?.length?{...clean,fleshrakerOverlapView:view}:clean;
  };
  const viewerControlledActorIds = viewerHeroIds
    ? new Set(
        combat.combatants
          .filter(
            (c) =>
              viewerHeroIds.includes(c.id) ||
              Boolean(c.companionMeta && viewerHeroIds.includes(c.companionMeta.ownerCombatantId)),
          )
          .map((c) => c.id),
      )
    : undefined;

  const fogOn = Boolean(vision?.enabled && vision.mode !== "off");
  const { projection, hiddenIds } = fogOn
    ? projectStoryPerception(combat, vision!, viewerHeroIds)
    : { projection: null as ViewerVisionProjection | null, hiddenIds: computeStoryMagicalHiddenIds(combat, viewerHeroIds) };

  if (!fogOn && hiddenIds.size === 0) {
    // Mesmo sem Fog e sem ocultos mágicos, conjurações pendentes de terceiros e segredos de replay não vazam.
    const visible = combat.combatants.map(c => {
      const owned = c.team === "party" && (!viewerHeroIds || viewerHeroIds.includes(c.id) ||
        Boolean(c.companionMeta && viewerHeroIds.includes(c.companionMeta.ownerCombatantId)));
      if (!c.pendingSpellCast || owned) return c;
      const clone = {...c};
      delete clone.pendingSpellCast;
      return clone;
    });
    if (!stripSecrets) {
      return {
        combat: finishCombatProjection({ ...combat, combatants: visible, flankingHints: getVisibleFlankingHints(combat) }),
        vision: null,
        hiddenEnemyIds: [],
        currentActorHidden: false,
      };
    }
    const safeInteractiveRolls = combat.interactiveRolls
      ? projectInteractiveRollsForViewer(combat.interactiveRolls, {
          viewerRole: "player",
          viewerUserId,
          viewerControlledActorIds,
        })
      : undefined;
    return {
      combat: finishCombatProjection({
        ...combat,
        combatants: visible,
        flankingHints: getVisibleFlankingHints(combat),
        seed: 0,
        rngState: 0,
        actionLog: [],
        ...(safeInteractiveRolls
          ? { interactiveRolls: safeInteractiveRolls }
          : { interactiveRolls: undefined }),
      }),
      vision: null,
      hiddenEnemyIds: [],
      currentActorHidden: false,
    };
  }

  const hiddenUnits = combat.combatants.filter(c=>hiddenIds.has(c.id));
  const visibleNames = new Set(combat.combatants.filter(c=>!hiddenIds.has(c.id)).map(c=>c.name));
  const referencesHidden = (value: string) => hiddenUnits.some(c=>value.includes(c.id) ||
    (c.name.length >= 3 && !visibleNames.has(c.name) && value.includes(c.name)));
  const visibleCombatants = combat.combatants
    .filter(c => !hiddenIds.has(c.id))
    .map(c => {
      const cloned = structuredClone(c);
      const owned = !viewerHeroIds || viewerHeroIds.includes(c.id) ||
        Boolean(c.companionMeta && viewerHeroIds.includes(c.companionMeta.ownerCombatantId));
      if (cloned.pendingSpellCast && (c.team !== "party" || !owned ||
        (cloned.pendingSpellCast.targetId && hiddenIds.has(cloned.pendingSpellCast.targetId)) ||
        cloned.pendingSpellCast.targetIds?.some(id => hiddenIds.has(id)) ||
        (cloned.pendingSpellCast.dispelEffectId && referencesHidden(cloned.pendingSpellCast.dispelEffectId)))) {
        delete cloned.pendingSpellCast;
      }
      cloned.activeEffects = sanitizeActiveEffectsForViewer(cloned.activeEffects,{viewerRole:"player",isOwner:owned,hiddenActorIds:hiddenIds})
        .map((effect,index)=>effect.sourceHiddenFromPlayers || referencesHidden(effect.id)
          ? {...effect,id:`effect-oculto:${c.id}:${index}`,...(effect.label && referencesHidden(effect.label)?{label:"Efeito de origem oculta"}:{}),
              ...(effect.description && referencesHidden(effect.description)?{description:"Efeito de origem oculta"}:{})}
          : effect);
      if (cloned.activeTransformation?.casterActorId && hiddenIds.has(cloned.activeTransformation.casterActorId)) {
        delete cloned.activeTransformation.casterActorId;
        if (referencesHidden(cloned.activeTransformation.sourceLabelPt)) cloned.activeTransformation.sourceLabelPt = "Origem oculta";
      }
      if (cloned.companionMeta && hiddenIds.has(cloned.companionMeta.ownerCombatantId)) delete cloned.companionMeta;
      if (cloned.aooMovementFrom) cloned.aooMovementFrom = cloned.aooMovementFrom.filter(id=>!hiddenIds.has(id));
      if (cloned.springTargetId && hiddenIds.has(cloned.springTargetId)) delete cloned.springTargetId;
      if (cloned.activeCompanionCommand?.targetId && hiddenIds.has(cloned.activeCompanionCommand.targetId)) delete cloned.activeCompanionCommand;
      if (cloned.engulfedById && hiddenIds.has(cloned.engulfedById)) delete cloned.engulfedById;
      if (cloned.restraint && hiddenIds.has(cloned.restraint.binderId)) cloned.restraint.binderId = "origem-oculta";
      if (cloned.attackSequence?.rendHitsByTarget) cloned.attackSequence.rendHitsByTarget = Object.fromEntries(
        Object.entries(cloned.attackSequence.rendHitsByTarget).filter(([id])=>!hiddenIds.has(id)));
      if (cloned.attackSequence?.rendHitAttackIdsByTarget) {
        cloned.attackSequence.rendHitAttackIdsByTarget = Object.fromEntries(Object.entries(cloned.attackSequence.rendHitAttackIdsByTarget).filter(([id]) => !hiddenIds.has(id)));
      }
      if (cloned.attackSequence?.rendTriggeredTargets) cloned.attackSequence.rendTriggeredTargets = cloned.attackSequence.rendTriggeredTargets.filter(id=>!hiddenIds.has(id));
      if (cloned.tempHpSources) cloned.tempHpSources = cloned.tempHpSources.filter(source=>!referencesHidden(JSON.stringify(source)));
      return cloned;
    });
  const visibleIdSet = new Set(visibleCombatants.map((c) => c.id));

  const initiative = combat.initiative
    .filter((entry) => visibleIdSet.has(entry.id))
    .map((entry) => ({ id: entry.id, total: entry.total, dex: entry.dex }));

  const realCurrentId =
    combat.status === "active" ? combat.initiative[combat.turnIndex]?.id : undefined;
  const currentActorHidden = Boolean(realCurrentId && hiddenIds.has(realCurrentId));
  const projectedTurnIndex = currentActorHidden
    ? -1
    : Math.max(0, initiative.findIndex((entry) => entry.id === realCurrentId));

  for (const unit of visibleCombatants) {
    if (!unit.attackSequence) continue;
    unit.attackSequence = remapProjectedAttackSequence(
      unit.attackSequence,
      combat.initiative,
      combat.turnIndex,
      initiative,
      projectedTurnIndex,
      currentActorHidden,
    );
  }

  const safeLog = combat.log
    .map((event, index) => ({ event, seq: event.seq ?? index }))
    .filter(({ event }) => {
      if (event.actorId && hiddenIds.has(event.actorId)) return false;
      if (event.targetId && hiddenIds.has(event.targetId)) return false;
      if (event.presentationGroup && hiddenIds.has(event.presentationGroup.actorId)) return false;
      if (referencesHidden(JSON.stringify(event))) return false;
      return true;
    })
    .map(({ event, seq }) => ({ ...structuredClone(event), seq }));

  const safePendingAoo =
    combat.pendingAoo &&
    visibleIdSet.has(combat.pendingAoo.reactorId) &&
    visibleIdSet.has(combat.pendingAoo.moverId)
      ? {
          ...structuredClone(combat.pendingAoo),
          initiatorDamageBaseline:undefined,
          reason: referencesHidden(combat.pendingAoo.reason) ? "Reação" : combat.pendingAoo.reason,
          remainingReactorIds: combat.pendingAoo.remainingReactorIds.filter(id=>visibleIdSet.has(id)),
          remainingPath: [],
          remainingFlightPath: undefined,
          interrupted: { type: "end-turn" as const, actorId: combat.pendingAoo.moverId },
        }
      : undefined;
  const safePendingHellfireShield = combat.pendingHellfireShield &&
    visibleIdSet.has(combat.pendingHellfireShield.attackerId) && visibleIdSet.has(combat.pendingHellfireShield.defenderId)
      ? structuredClone(combat.pendingHellfireShield) : undefined;

  const safeLastMove =
    combat.lastMove && visibleIdSet.has(combat.lastMove.actorId)
      ? structuredClone(combat.lastMove)
      : undefined;

  const safeHolds = combat.holds
    ?.filter((h) => visibleIdSet.has(h.grapplerId) && visibleIdSet.has(h.targetId))
    .map((h) => structuredClone(h));

  const safeInteractiveRolls = combat.interactiveRolls
    ? projectInteractiveRollsForViewer(combat.interactiveRolls, {
        viewerRole: "player",
        viewerUserId,
        visibleCombatantIds: visibleIdSet,
        hiddenCombatantIds: hiddenIds,
        hiddenCombatantNames: hiddenUnits.map((c) => c.name),
        viewerControlledActorIds,
      })
    : undefined;

  const projectedCombat: CombatState = {
    ...combat,
    ...(stripSecrets ? { seed: 0, rngState: 0 } : {}),
    turnIndex: projectedTurnIndex,
    initiative,
    combatants: visibleCombatants,
    flankingHints: getVisibleFlankingHints(combat, visibleIdSet),
    map: structuredClone(combat.map),
    log: safeLog,
    // Nunca vaza histórico de ações de monstros ocultos em replay/payload
    actionLog: [],
    pendingAoo: safePendingAoo,
    pendingHellfireShield: safePendingHellfireShield,
    ...(safeInteractiveRolls ? { interactiveRolls: safeInteractiveRolls } : { interactiveRolls: undefined }),
    // Zonas de fonte/âncora oculta só mostram quadrados já visíveis, nunca centro/origem/âncora.
    zones: combat.zones?.flatMap((zone,index)=>{
      const effectiveCells = getEffectiveZoneCells(combat, zone);
      const hidesOrigin =
        hiddenIds.has(zone.sourceActorId) ||
        Boolean(zone.anchorActorId && hiddenIds.has(zone.anchorActorId));
      if (!hidesOrigin) return effectiveCells.length ? [{...structuredClone(zone), cells: effectiveCells}] : [];
      const cells = projection
        ? effectiveCells.filter(cell=>{
            const [x,y] = cell.split(",").map(Number);
            return x>=0 && y>=0 && x<projection.width && y<projection.height &&
              (projection.cells[y*projection.width+x]??0)>=CELL_VISION_CODE["visible-darkvision"];
          })
        : effectiveCells;
      return cells.length ? [{...zone, id:`zona-oculta:${index}`, sourceActorId:"origem-oculta", anchorActorId: undefined, origin: undefined, cells, label: zone.kind === "silence" ? "Silêncio mágico" : "Terreno afetado"}] : [];
    }),
    lastMove: safeLastMove,
    ...(safeHolds ? { holds: safeHolds } : {}),
  };

  return {
    combat: finishCombatProjection(projectedCombat),
    vision: projection,
    hiddenEnemyIds: [...hiddenIds],
    currentActorHidden,
  };
}

/**
 * Resolve uma ação de movimento/investida do jogador com detecção de esbarrão em
 * inimigo oculto sob Cloud of War, evitando erro opaco ou vazamento prévio.
 */
export function resolveCampaignActionWithFogBump(input: {
  combat: CombatState;
  action: CombatAction;
  vision?: SessionVisionState | null;
  applyOpts?: ApplyActionOptions;
  viewerHeroIds?: readonly string[];
}): { combat: CombatState; bumped: boolean } {
  const { combat, action, vision, applyOpts: previousOptions = {} } = input;
  let applyOpts = previousOptions;
  const fogOn = Boolean(vision?.enabled && vision.mode !== "off");
  if (fogOn && (action.type === "turn-undead" || action.type === "greater-turn-undead")) {
    throw new Error("Ação indisponível para o estado atual.");
  }
  const hasTargetedOrReaction = Boolean(
    action.targetId ||
      action.targetIds?.length ||
      action.sequence?.length ||
      action.holdId ||
      action.style === "whirlwind" ||
      action.type === "aoo" ||
      action.type === "hellfire-shield-react",
  );
  if (hasTargetedOrReaction) {
    const hiddenIds = fogOn
      ? projectStoryPerception(combat, vision!, input.viewerHeroIds).hiddenIds
      : computeStoryMagicalHiddenIds(combat, input.viewerHeroIds);
    if (hiddenIds.size > 0) {
      if (!actionTargetsAllowed(combat, action, hiddenIds)) {
        throw new Error("Ação indisponível para o estado atual.");
      }
      applyOpts = {
        ...previousOptions,
        isTargetDetectable: (attacker, target, state) =>
          !hiddenIds.has(target.id) &&
          (previousOptions.isTargetDetectable?.(attacker, target, state) ?? true),
      };
    }
  }
  const isMoveKind =
    action.type === "move" || action.type === "five-foot-step" || action.type === "charge";

  if (!vision?.enabled || vision.mode === "off" || !isMoveKind) {
    return { combat: applyAction(combat, action, applyOpts), bumped: false };
  }

  const actor = combat.combatants.find((c) => c.id === action.actorId);
  if (!actor || actor.team !== "party") {
    return { combat: applyAction(combat, action, applyOpts), bumped: false };
  }

  const path: Position[] | null =
    action.path && action.path.length >= 2
      ? action.path
      : action.destination
        ? [actor.position, action.destination]
        : null;

  if (!path) {
    return { combat: applyAction(combat, action, applyOpts), bumped: false };
  }

  const enemyCellMap = new Map<string, Combatant>();
  for (const c of combat.combatants) {
    if (c.team === actor.team || isOutOfFight(c)) continue;
    for (const cell of footprintCells(c.position, c.size)) {
      enemyCellMap.set(keyOf(cell), c);
    }
  }

  let collisionIndex = -1;
  let collidedEnemy: Combatant | null = null;
  for (let i = 1; i < path.length; i += 1) {
    const stepPos = path[i]!;
    for (const cell of footprintCells(stepPos, actor.size)) {
      const hit = enemyCellMap.get(keyOf(cell));
      if (hit) {
        collisionIndex = i;
        collidedEnemy = hit;
        break;
      }
    }
    if (collidedEnemy) break;
  }

  if (!collidedEnemy || collisionIndex < 1) {
    return { combat: applyAction(combat, action, applyOpts), bumped: false };
  }

  const truncated = path.slice(0, collisionIndex);
  let nextCombat: CombatState;
  if (truncated.length >= 2) {
    const truncatedAction: CombatAction = {
      type: action.type === "five-foot-step" ? "five-foot-step" : "move",
      actorId: actor.id,
      path: truncated,
      destination: truncated[truncated.length - 1],
    };
    nextCombat = applyAction(combat, truncatedAction, applyOpts);
  } else {
    nextCombat = structuredClone(combat);
    const nextActor = nextCombat.combatants.find((c) => c.id === actor.id);
    if (nextActor) {
      if (action.type === "five-foot-step") nextActor.fiveFootStepUsed = true;
      else nextActor.usedMove = true;
    }
  }

  nextCombat.log.push({
    type: "move",
    actorId: actor.id,
    targetId: collidedEnemy.id,
    message: `${actor.name} avança na escuridão e esbarra subitamente em ${collidedEnemy.name}!`,
  });

  return { combat: nextCombat, bumped: true };
}

/** Alias legado usa o mesmo contrato de percepção autoritativo da IA. */
export function computeAiVisibleEnemyIds(
  combat: CombatState,
  actor: Combatant,
  vision: SessionVisionState | null | undefined,
): Set<string> | null {
  return resolveAiVisibleEnemyIds(combat, actor, vision);
}

function isValidPosition(raw: unknown, map?: Pick<ArenaMap, "width" | "height">): raw is Position {
  if (!raw || typeof raw !== "object") return false;
  const p = raw as Partial<Position>;
  if (!Number.isInteger(p.x) || !Number.isInteger(p.y)) return false;
  if (p.x! < 0 || p.y! < 0) return false;
  if (map && (p.x! >= map.width || p.y! >= map.height)) return false;
  return true;
}

function isValidLightSource(
  raw: unknown,
  map?: Pick<ArenaMap, "width" | "height">,
): raw is LightSource {
  if (!raw || typeof raw !== "object") return false;
  const s = raw as Partial<LightSource>;
  if (
    typeof s.id !== "string" ||
    !s.id.trim() ||
    typeof s.label !== "string" ||
    !VALID_LIGHT_KINDS.has(s.kind as LightSourceKind) ||
    typeof s.brightFeet !== "number" ||
    !Number.isFinite(s.brightFeet) ||
    s.brightFeet < 0 ||
    typeof s.dimFeet !== "number" ||
    !Number.isFinite(s.dimFeet) ||
    s.dimFeet < 0 ||
    typeof s.active !== "boolean" ||
    !s.anchor ||
    typeof s.anchor !== "object"
  ) {
    return false;
  }
  if (s.polarity !== undefined && s.polarity !== "light" && s.polarity !== "darkness") {
    return false;
  }
  if (s.colorHex !== undefined && (typeof s.colorHex !== "number" || !Number.isFinite(s.colorHex))) {
    return false;
  }
  if (s.anchor.kind === "cell") {
    return isValidPosition(s.anchor.position, map);
  }
  if (s.anchor.kind === "actor") {
    return typeof s.anchor.actorId === "string" && s.anchor.actorId.length > 0;
  }
  return false;
}

/**
 * Valida estritamente um SessionVisionState persistido (local ou online).
 * Retorna null se inválido (o caller decide entre rejeitar no online ou recomputar no local).
 */
export function parseSessionVisionState(
  raw: unknown,
  map?: Pick<ArenaMap, "width" | "height">,
): SessionVisionState | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const v = raw as Partial<SessionVisionState>;
  if (
    v.schemaVersion !== 1 ||
    typeof v.enabled !== "boolean" ||
    !VALID_MODES.has(v.mode as FogVisionMode) ||
    !VALID_AMBIENT.has(v.ambientLight as AmbientLightLevel) ||
    !Array.isArray(v.lightSources) ||
    !v.exploredByKey ||
    typeof v.exploredByKey !== "object" ||
    Array.isArray(v.exploredByKey) ||
    !v.gmOverride ||
    typeof v.gmOverride !== "object" ||
    !Array.isArray(v.gmOverride.forcedVisible) ||
    !Array.isArray(v.gmOverride.forcedHidden)
  ) {
    return null;
  }

  if (!v.lightSources.every((src) => isValidLightSource(src, map))) return null;

  const exploredByKey: Record<string, string> = {};
  for (const [k, val] of Object.entries(v.exploredByKey)) {
    if (typeof k !== "string" || !k || typeof val !== "string") return null;
    exploredByKey[k] = val;
  }

  const forcedVisible = v.gmOverride.forcedVisible.filter(
    (entry): entry is string => typeof entry === "string",
  );
  const forcedHidden = v.gmOverride.forcedHidden.filter(
    (entry): entry is string => typeof entry === "string",
  );

  return {
    schemaVersion: 1,
    enabled: v.enabled,
    mode: v.mode!,
    ambientLight: v.ambientLight!,
    lightSources: v.lightSources.map((src) => structuredClone(src)),
    exploredByKey,
    gmOverride: { forcedVisible, forcedHidden },
    ...(typeof v.enforceConcealment === "boolean"
      ? { enforceConcealment: v.enforceConcealment }
      : {}),
  };
}

export function getHeroActiveLightIds(
  vision: SessionVisionState | null | undefined,
  heroId: string,
): HeroLightItemId[] {
  if (!vision?.enabled) return [];
  return HERO_LIGHT_ITEM_IDS.filter((itemId) =>
    vision.lightSources.some((s) => s.active && s.id === heroLightSourceId(heroId, itemId)),
  );
}

/** Garante que nunca retorne o nome de um monstro oculto em solo hotseat. */
export function currentActorIsHiddenMonster(
  combat: CombatState | null,
  projection: CampaignCombatProjection | null,
): boolean {
  if (!combat || combat.status !== "active" || !projection) return false;
  const actor = currentActor(combat);
  return actor.team === "monsters" && projection.currentActorHidden;
}
