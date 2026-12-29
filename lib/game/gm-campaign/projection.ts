import { projectPendingHellfireShield } from "@/lib/rules/hellfire-shield-projection";
import {permitsSnaMesaPublicActionType,type SnaMesaPublicTurnView,type SnaMesaOwnerPilotView,type SnaMesaGmPilotView} from "./sna-pilot-contract";
import { stripPrivateSummonFields, isTemporarySummon } from "@/lib/rules/spells/p3b-summoning/state-projection";
import {isInvisibleInCombat} from "@/lib/rules/spells/invisibility-purge/runtime";
import {ENLARGE_SELF_D1,validCarryStructure} from "@/lib/rules/spells/enlarge-person/carry";
import {projectMajorCloakContextForOwner} from "@/lib/rules/equipment-property-runtime/major-cloak-runtime";
import { hideWardBlocksObserver, hasPotentialHideWardTarget } from "@/lib/rules/spells/hide-from-undead/runtime";
import { resolveSafeMusicSessionPreset } from "@/lib/audio/music-catalog";
import { visionMagicSuppressedAt } from "@/lib/rules/vision-magic";
import { getEffectiveZoneCells, glitterdustHidePenalty, isFogVisionZoneKind } from "@/lib/rules/spells/p2-rules";
import { redactAnyspellPreparationFromBuild } from "@/lib/rules/anyspell";
import type { VerifiedPrestigeAlignmentException } from "@/lib/game/alignment";
import { summarizeBuild } from "@/lib/game/build-character";
import type { DiceCustomization } from "@/lib/dice3d/styles";
import { currentActor, getLegalActions, getVisibleFlankingHints } from "@/lib/rules/combat/engine";
import { remapProjectedAttackSequence } from "@/lib/rules/combat/attack-sequence-projection";
import { hasBlockingPendingRolls, projectInteractiveRollsForViewer } from "@/lib/rules/interactive-rolls";
import { isOutOfFight } from "@/lib/rules/conditions";
import { sanitizeActiveEffectsForViewer } from "@/lib/rules/effective-sheet";
import type {
  CharacterBuild,
  CombatAction,
  CombatState,
  Combatant,
  HeroVitals,
  Position,
} from "@/lib/rules/types";
import {
  buildViewerVisionProjection,
  collectCombatSpellLightSources,
  hasSpecialSenseToTarget,
  isTargetPreciselyDetected,
  specialSenseAllowedByOverride,
  isPositionVisibleInProjection,
  type ViewerVisionProjection,
} from "@/lib/rules/vision";
import { projectCueForViewer, type EphemeralCueBroadcast } from "@/lib/tabletop/scene";
import { combatantElevationFeet } from "@/lib/rules/terrain";
import { buildCombatVisionObservers, buildSceneVisionObservers } from "./engine";
import { redactBuildForPlayer } from "./loot";
import { filterCustomVisualForPlayer } from "./map-draft";
import { DEFAULT_BLANK_GRID_MAP_REF, normalizeMapRef } from "./map-ref";
import {
  filterLegalActionsForPcLease,
  normalizeCampaignAbsencePolicy,
  normalizeMemberAbsencePreference,
  resolveActorControl,
  toPublicPcLeaseView,
  type GmCampaignAbsencePolicy,
  type GmMemberAbsencePreference,
  type GmPcControlLeaseRecord,
  type PublicPcControlLeaseView,
  type ReclaimedPcControlNotice,
} from "./pc-control";
import {
  stripServerManagedCampaignSettings,
  type GmPrestigeAlignmentExceptionSummary,
} from "./prestige-alignment-exception";
import type { GmSessionPresenceState } from "./presence";
import {
  toPublicSessionParticipationView,
  type GmLateArrivalNotice,
  type GmSessionParticipationRecord,
  type PublicSessionParticipationView,
} from "./session-participation";
import {
  filterLegalActionsForPeerDelegation,
  isPeerDelegationLeaseCurrentlyValid,
  toPublicPeerDelegationInviteView,
  toPublicPeerDelegationLeaseView,
  type PeerDelegationInviteRecord,
  type PeerDelegationLeaseRecord,
} from "./peer-delegation";
import type {
  GmCampaignSettings,
  GmEncounterRunData,
  GmEventEntry,
  GmMemberRole,
  GmSceneMode,
  GmSessionPhase,
  GmSessionSceneState,
  GmSessionSnapshot,
  GmVitalityBand,
  PlayerSessionSnapshot,
  ProjectedSceneView,
  PublicEnemyVitality,
} from "./types";

const VITALITY_LABELS: Record<GmVitalityBand, string> = {
  unhurt: "Ileso",
  scratched: "Escoriado",
  bloodied: "Ferido",
  critical: "Crítico",
  down: "Caído",
};

const BAND_PROXY_HP: Record<GmVitalityBand, number> = {
  unhurt: 100,
  scratched: 75,
  bloodied: 45,
  critical: 15,
  down: 0,
};

export function vitalityBandOf(
  hp: number,
  maxHp: number,
  conditions: readonly Combatant["conditions"][number][],
  restraint?: Combatant["restraint"],
): PublicEnemyVitality["band"] {
  if (
    conditions.includes("dead") ||
    hp <= 0 ||
    (conditions.includes("unconscious") && !conditions.includes("sleeping")) ||
    Boolean(restraint)
  ) {
    return "down";
  }
  const ratio = maxHp > 0 ? hp / maxHp : 0;
  if (ratio >= 0.99) return "unhurt";
  if (ratio > 0.5) return "scratched";
  if (ratio > 0.25) return "bloodied";
  return "critical";
}

function redactEnemyCombatant(
  c: Combatant,
  showExactHp: boolean,
  hideEnemySr = false,
): { combatant: Combatant; vitality: PublicEnemyVitality } {
  const band = vitalityBandOf(c.hp, c.maxHp, c.conditions, c.restraint);
  const label = c.restraint
    ? "Algemado"
    : c.conditions.includes("unconscious") && !c.conditions.includes("sleeping") && c.hp > 0
      ? "Inconsciente (vivo)"
      : VITALITY_LABELS[band];
  const vitality: PublicEnemyVitality = {
    combatantId: c.id,
    band,
    label,
  };

  if (showExactHp) {
    return {
      combatant: {
        ...structuredClone(c),
        ...(hideEnemySr ? { spellResistance: 0 } : {}),
        hitDiceCount: undefined,
        turnResistance: undefined,
        turnUndeadLevel: undefined,
        turnUndeadMode: undefined,
        clericCureConversionEnabled: undefined,
        clericInflictConversionEnabled: undefined,
        turnUndeadReligionBonus: undefined,
        turnUndeadGlory: undefined,
        turnUndeadHasHolySymbol: undefined,
        abilitiesSpec: undefined,
        spells: [],
        spellSlots: [],
        preparedEntries: undefined,
        pendingSpellCast: undefined,
        casterProgressions: undefined,
        divineMetamagicFeatId: undefined,
        turnUndeadMax: undefined,
        turnUndeadRemaining: undefined,
        turnUndeadSpent: undefined,
        greaterTurningMax: undefined,
        greaterTurningRemaining: undefined,
        greaterTurningSpent: undefined,
        tempHpSources: undefined,
        weaponAlignmentSources: undefined,
        weaponAlignmentHpDeltaApplied: undefined,
        weaponElementCommands: undefined,
        weaponDefendingAllocation: undefined,
        saveParts: undefined,
        activeEffects: [],
      },
      vitality,
    };
  }

  const proxyHp =
    isOutOfFight(c) || band === "down"
      ? c.hp > 0 && (Boolean(c.restraint) || (c.conditions.includes("unconscious") && !c.conditions.includes("sleeping")))
        ? 1
        : Math.min(0, c.hp)
      : BAND_PROXY_HP[band];
  const redacted: Combatant = {
    id: c.id,
    name: c.name,
    team: c.team,
    kind: c.kind,
    miniId: c.miniId,
    size: c.size,
    reachFeet: c.reachFeet,
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    hp: proxyHp,
    maxHp: 100,
    armorBonus: 0,
    shieldBonus: c.shieldBonus > 0 ? 1 : 0,
    naturalArmor: 0,
    deflection: 0,
    dodge: 0,
    maxDex: null,
    bab: 0,
    initiativeBonus: 0,
    saves: { fort: 0, ref: 0, will: 0 },
    speed: c.speed,
    attacks: [],
    weaponItemId: c.weaponItemId,
    weaponTwoHanded: c.weaponTwoHanded,
    shieldItemId: c.shieldItemId,
    position: { ...c.position },
    facing: c.facing,
    conditions: [...c.conditions],
    feats: [],
    sneakAttackDice: 0,
    spells: [],
    spellSlots: [],
    casterLevel: 0,
    spellcasting: "none",
    spellAbility: "int",
    creatureType: c.creatureType,
    level: 1,
    rageRemaining: 0,
    rageRounds: 0,
    rageHpBonus: 0,
    smiteRemaining: 0,
    smiteArmed: false,
    layOnHands: 0,
    uncannyDodge: false,
    intelligence: 10,
    cr: 0,
    damageReduction: 0,
    undead: c.undead,
    construct: c.construct,
    aooRemaining: 0,
    usedStandard: c.usedStandard,
    usedMove: c.usedMove,
    usedFullRound: c.usedFullRound,
    fiveFootStepUsed: c.fiveFootStepUsed,
    movedThisTurn: c.movedThisTurn,
    movedFeet: c.movedFeet,
    flatFooted: c.flatFooted,
    ...(c.restraint ? { restraint: { ...c.restraint } } : {}),
  };

  return { combatant: redacted, vitality };
}

/**
 * Projeção estritamente por allowlist do CombatState para clientes de jogadores.
 * Nunca expõe seed, rngState, unidades ocultas, notas privadas, ficha detalhada de monstros
 * nem PV exato de inimigos quando showEnemyHpToPlayers === false.
 */
export function projectCombatForPlayer(
  combat: CombatState,
  settings: GmCampaignSettings,
  hiddenUnitIds: ReadonlySet<string> = new Set(),
  viewerHeroIds?: readonly string[],
  viewerUserId?: string,
): {
  combat: CombatState;
  enemyVitality: Record<string, PublicEnemyVitality>;
  currentActorHidden: boolean;
} {
  combat = stripPrivateSummonFields(combat);
  if(combat.privateSpellStorageDrainMarker){ combat={...combat};delete combat.privateSpellStorageDrainMarker; }
  const enemyVitality: Record<string, PublicEnemyVitality> = {};
  const visibleCombatants: Combatant[] = [];
  const viewerHeroSet = viewerHeroIds ? new Set(viewerHeroIds) : null;

  const hiddenUnits = combat.combatants.filter((c) => hiddenUnitIds.has(c.id));
  const visibleNames = new Set(
    combat.combatants.filter((c) => !hiddenUnitIds.has(c.id)).map((c) => c.name),
  );
  const referencesHidden = (value: string): boolean =>
    hiddenUnits.some(
      (u) =>
        value.includes(u.id) ||
        (u.name.length >= 3 && !visibleNames.has(u.name) && value.includes(u.name)),
    );

  for (const c of combat.combatants) {
    if (hiddenUnitIds.has(c.id)) continue;
    if (c.team === "party") {
      const cloned = structuredClone(c);
      const isViewerHero = viewerHeroSet ? viewerHeroSet.has(c.id) : true;
      cloned.activeEffects = sanitizeActiveEffectsForViewer(cloned.activeEffects, {
        viewerRole: "player",
        isOwner: isViewerHero,
        hiddenActorIds: hiddenUnitIds,
      }).map((effect, index) =>
        effect.sourceHiddenFromPlayers || referencesHidden(effect.id)
          ? {
              ...effect,
              id: `effect-oculto:${c.id}:${index}`,
              ...(effect.label && referencesHidden(effect.label)
                ? { label: "Efeito de origem oculta" }
                : {}),
              ...(effect.description && referencesHidden(effect.description)
                ? { description: "Efeito de origem oculta" }
                : {}),
            }
          : effect,
      );
      if (!isViewerHero) {
        // Nunca expõe artefatos/poderes/preparações/sequência interna de outros jogadores no estado de combate
        delete cloned.artifactPowers;
        const privateAnyspellIds = new Set((cloned.preparedEntries ?? []).filter((entry) => entry.viaAnyspell).map((entry) => entry.spellId));
        cloned.spells = cloned.spells.filter((spell) => !privateAnyspellIds.has(spell.id) || cloned.preparedEntries?.some((entry) => entry.spellId === spell.id && !entry.viaAnyspell));
        delete cloned.preparedEntries;
        delete cloned.pendingSpellCast;
        delete cloned.tempHpSources;
        delete cloned.attackSequence;
      } else if (cloned.artifactPowers) {
        cloned.artifactPowers = cloned.artifactPowers.filter(
          (p) => !p.secret && (!p.requireIdentified || p.identified),
        );
      }
      if(cloned.pendingSpellCast?.arcaneEnlargeSelf)delete cloned.pendingSpellCast.arcaneEnlargeSelf;
      if (cloned.pendingSpellCast && (
        (cloned.pendingSpellCast.targetId && hiddenUnitIds.has(cloned.pendingSpellCast.targetId)) ||
        cloned.pendingSpellCast.targetIds?.some(id => hiddenUnitIds.has(id)) ||
        (cloned.pendingSpellCast.dispelEffectId && referencesHidden(cloned.pendingSpellCast.dispelEffectId))
      )) delete cloned.pendingSpellCast;
      if (cloned.activeTransformation?.casterActorId && hiddenUnitIds.has(cloned.activeTransformation.casterActorId)) {
        delete cloned.activeTransformation.casterActorId;
        if (referencesHidden(cloned.activeTransformation.sourceLabelPt)) {
          cloned.activeTransformation.sourceLabelPt = "Origem oculta";
        }
      }
      if (cloned.companionMeta && hiddenUnitIds.has(cloned.companionMeta.ownerCombatantId)) {
        delete cloned.companionMeta;
      }
      if (cloned.aooMovementFrom) {
        cloned.aooMovementFrom = cloned.aooMovementFrom.filter((id) => !hiddenUnitIds.has(id));
      }
      if (cloned.springTargetId && hiddenUnitIds.has(cloned.springTargetId)) {
        delete cloned.springTargetId;
      }
      if (cloned.activeCompanionCommand?.targetId && hiddenUnitIds.has(cloned.activeCompanionCommand.targetId)) {
        delete cloned.activeCompanionCommand;
      }
      if (cloned.engulfedById && hiddenUnitIds.has(cloned.engulfedById)) {
        delete cloned.engulfedById;
      }
      if (cloned.restraint && hiddenUnitIds.has(cloned.restraint.binderId)) {
        cloned.restraint.binderId = "origem-oculta";
      }
      if (cloned.attackSequence?.rendHitsByTarget) {
        cloned.attackSequence.rendHitsByTarget = Object.fromEntries(
          Object.entries(cloned.attackSequence.rendHitsByTarget).filter(([id]) => !hiddenUnitIds.has(id)),
        );
      }
      if (cloned.attackSequence?.rendHitAttackIdsByTarget) {
        cloned.attackSequence.rendHitAttackIdsByTarget = Object.fromEntries(Object.entries(cloned.attackSequence.rendHitAttackIdsByTarget).filter(([id]) => !hiddenUnitIds.has(id)));
      }
      if (cloned.attackSequence?.rendTriggeredTargets) {
        cloned.attackSequence.rendTriggeredTargets = cloned.attackSequence.rendTriggeredTargets.filter(
          (id) => !hiddenUnitIds.has(id),
        );
      }
      if (cloned.tempHpSources) {
        cloned.tempHpSources = cloned.tempHpSources.filter(
          (source) => !referencesHidden(JSON.stringify(source)),
        );
      }
      visibleCombatants.push(cloned);
    } else {
      const { combatant, vitality } = redactEnemyCombatant(
        c,
        settings.showEnemyHpToPlayers,
        Boolean(settings.hideSaveDcFromPlayers),
      );
      visibleCombatants.push(combatant);
      enemyVitality[c.id] = vitality;
    }
  }

  const visibleIds = new Set(visibleCombatants.map((c) => c.id));
  const initiative = combat.initiative
    .filter((entry) => visibleIds.has(entry.id))
    .map((entry) => ({ id: entry.id, total: entry.total, dex: entry.dex }));

  const currentId = combat.initiative[combat.turnIndex]?.id;
  const currentActorHidden = Boolean(
    combat.status === "active" && currentId && hiddenUnitIds.has(currentId),
  );
  const projectedTurnIndex = currentActorHidden
    ? -1
    : Math.max(0, initiative.findIndex((entry) => entry.id === currentId));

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

  const hiddenNames = combat.combatants
    .filter((c) => hiddenUnitIds.has(c.id))
    .map((c) => c.name);
  const findRollReqById = (rollId?: string) =>
    rollId
      ? (combat.interactiveRolls?.recentResolved.find((r) => r.id === rollId) ??
        combat.interactiveRolls?.pending.find((r) => r.id === rollId))
      : undefined;

  const safeLog = combat.log
    .map((event, index) => ({ event, seq: event.seq ?? index }))
    .filter(({ event }) => {
      if (event.actorId && hiddenUnitIds.has(event.actorId)) return false;
      if (event.targetId && hiddenUnitIds.has(event.targetId)) return false;
      if (event.presentationGroup && hiddenUnitIds.has(event.presentationGroup.actorId)) return false;
      if (event.type === "end-advisory") return false;
      if (hiddenUnitIds.size > 0 && referencesHidden(JSON.stringify(event))) return false;
      const req = findRollReqById(event.rollRequestId);
      if (req?.visibility === "gm-only") return false;
      if (
        req?.visibility === "owner-and-gm" &&
        (!viewerUserId || req.authorizedOwnerUserId !== viewerUserId)
      ) {
        return false;
      }
      return true;
    })
    .map(({ event, seq }) => {
      const cloned = structuredClone(event);
      cloned.seq = seq;
      if(cloned.tag==="major-cloak-command"&&combat.combatants.find(c=>c.id===cloned.actorId)?.ownerId!==viewerUserId)
        cloned.message=cloned.message.replace(/ \(restam \d+ rodadas de uso diario\)\./,".");
      const request = findRollReqById(cloned.rollRequestId);
      const hiddenSource = Boolean(
        request?.sourceHiddenFromPlayers ||
          (request?.sourceActorId && hiddenUnitIds.has(request.sourceActorId)),
      );
      const isSecretDcEvent = Boolean(
        settings.hideSaveDcFromPlayers &&
          (cloned.type === "save" ||
            cloned.type === "spell-resistance" ||
            Boolean(cloned.saveType) ||
            cloned.check?.kind === "save" ||
            cloned.check?.subkind === "spell-resistance" ||
            /\b(?:CD|Resistência(?:\s+à\s+Magia)?|RM)\s*\d+/i.test(cloned.message)),
      );
      const secretDc = Boolean(
        (request && request.kind !== "initiative" && request.dcVisibility !== "public") ||
          isSecretDcEvent,
      );
      if (hiddenSource || secretDc) {
        const rollerId =
          request?.actorId ??
          (cloned.type === "save" ? (cloned.targetId ?? cloned.actorId) : cloned.actorId);
        const actorName =
          visibleCombatants.find((c) => c.id === rollerId)?.name ??
          "Personagem";
        cloned.message = `${actorName}: teste resolvido.${cloned.fallbackNoticePt ? ` [${cloned.fallbackNoticePt}]` : ""}`;
        delete cloned.dc;
        delete cloned.check;
        delete cloned.opposed;
        if (hiddenSource) {
          cloned.type = "info";
          delete cloned.sourceAbilityId;
          delete cloned.tag;
          delete cloned.modifiers;
          delete cloned.saveType;
          delete cloned.rollRequestId;
        }
      }
      if (hiddenUnitIds.size > 0 || hiddenNames.length > 0) {
        cloned.message = scrubTextAgainstHidden(cloned.message, hiddenUnitIds, hiddenNames);
      }
      if (!settings.showEnemyHpToPlayers) {
        cloned.message = cloned.message
          .replace(/\s*\(PV:\s*-?\d+\)/g, "")
          .replace(/\s*\(Contusão\s+\d+[^)]*\)/g, "");
        const targetIsEnemy =
          cloned.targetId &&
          visibleCombatants.some((c) => c.id === cloned.targetId && c.team !== "party");
        if (targetIsEnemy) {
          delete cloned.nonlethalTotal;
          delete cloned.hpHealed;
        }
      }
      return cloned;
    });

  const safePendingAoo =
    combat.pendingAoo &&
    visibleIds.has(combat.pendingAoo.reactorId) &&
    visibleIds.has(combat.pendingAoo.moverId)
      ? {
          ...structuredClone(combat.pendingAoo),
          initiatorDamageBaseline:undefined,
          reason: referencesHidden(combat.pendingAoo.reason) ? "Reação" : combat.pendingAoo.reason,
          remainingReactorIds: combat.pendingAoo.remainingReactorIds.filter((id) => visibleIds.has(id)),
          remainingPath: [],
          remainingFlightPath: undefined,
          interrupted: { type: "end-turn" as const, actorId: combat.pendingAoo.moverId },
        }
      : undefined;

  const pending = combat.pendingHellfireShield;
  const safePendingHellfireShield = projectPendingHellfireShield(
    pending, visibleIds, pending ? Boolean(viewerHeroSet?.has(pending.defenderId) && combat.combatants.find(c => c.id === pending.defenderId)?.ownerId === viewerUserId): false,
  );

  const safeInteractiveRolls = combat.interactiveRolls
    ? projectInteractiveRollsForViewer(combat.interactiveRolls, {
        viewerRole: "player",
        viewerUserId,
        visibleCombatantIds: visibleIds,
        hiddenCombatantIds: hiddenUnitIds,
        hiddenCombatantNames: hiddenNames,
        viewerControlledActorIds: viewerHeroSet ?? undefined,
      })
    : undefined;

  const majorCloakContext=projectMajorCloakContextForOwner(combat,viewerUserId??null);
  return {
    combat: {
      ...(majorCloakContext?{roundItemContext:majorCloakContext}:{}),
      ...(combat.alignWeaponPilot&&combat.alignWeaponMesaRunId&&viewerHeroSet&&Object.keys(combat.alignWeaponLocalEligibleEntries??{}).some(id=>viewerHeroSet.has(id)&&combat.combatants.find(c=>c.id===id)?.ownerId===viewerUserId)?{
        alignWeaponPilot:true as const,alignWeaponLocalRunId:combat.alignWeaponMesaRunId,
        alignWeaponLocalEligibleEntries:Object.fromEntries(Object.entries(combat.alignWeaponLocalEligibleEntries??{}).filter(([id])=>viewerHeroSet.has(id)&&combat.combatants.find(c=>c.id===id)?.ownerId===viewerUserId)),
      }:{}),
      seed: 0,
      rngState: 0,
      round: combat.round,
      turnIndex: projectedTurnIndex,
      initiative,
      combatants: visibleCombatants,
      flankingHints: getVisibleFlankingHints(combat, visibleIds),
      map: structuredClone(combat.map),
      log: safeLog,
      status: combat.status,
      actionLog: [],
      ...(combat.fallImpactEnabled === true ? { fallImpactEnabled: true as const } : {}),
      ...(safePendingAoo ? { pendingAoo: safePendingAoo } : {}),
      ...(safePendingHellfireShield ? { pendingHellfireShield: safePendingHellfireShield } : {}),
      ...(safeInteractiveRolls ? { interactiveRolls: safeInteractiveRolls } : {}),
      ...(combat.lastMove && visibleIds.has(combat.lastMove.actorId)
        ? { lastMove: structuredClone(combat.lastMove) }
        : {}),
      rulesVersion: combat.rulesVersion,
      catalogRevision: combat.catalogRevision,
      ...(combat.zones?.length
        ? {
            zones: combat.zones.flatMap((zone, idx) => {
              const cells = getEffectiveZoneCells(combat, zone);
              if (cells.length === 0) return [];
              const hidesOrigin =
                hiddenUnitIds.has(zone.sourceActorId) ||
                Boolean(zone.anchorActorId && hiddenUnitIds.has(zone.anchorActorId));
              if (!hidesOrigin) return [{ ...structuredClone(zone), cells }];
              return [
                {
                  ...structuredClone(zone),
                  id: `zona-oculta:${idx}`,
                  sourceActorId: "origem-oculta",
                  anchorActorId: undefined,
                  origin: undefined,
                  cells,
                  label: zone.kind === "silence" ? "Silêncio mágico" : "Área afetada",
                },
              ];
            }),
          }
        : {}),
      holds: (combat.holds ?? []).filter(
        (h) => visibleIds.has(h.grapplerId) && visibleIds.has(h.targetId),
      ),
    },
    enemyVitality,
    currentActorHidden,
  };
}

function stripHiddenCombatantsForLegalActions(
  combat: CombatState,
  hiddenIds: ReadonlySet<string>,
): CombatState {
  if (hiddenIds.size === 0) return combat;
  const combatants = combat.combatants.filter((c) => !hiddenIds.has(c.id));
  const visibleIds = new Set(combatants.map((c) => c.id));
  const initiative = combat.initiative.filter((e) => visibleIds.has(e.id));
  const currentId = combat.initiative[combat.turnIndex]?.id;
  const currentActorHidden = Boolean(currentId && hiddenIds.has(currentId));
  const turnIndex = currentActorHidden
    ? -1
    : Math.max(0, initiative.findIndex((e) => e.id === currentId));
  const remappedCombatants = combatants.map((unit) => {
    if (!unit.attackSequence) return unit;
    const remapped = remapProjectedAttackSequence(
      unit.attackSequence,
      combat.initiative,
      combat.turnIndex,
      initiative,
      turnIndex,
      currentActorHidden,
    );
    return remapped === unit.attackSequence ? unit : { ...unit, attackSequence: remapped };
  });
  return {
    ...combat,
    combatants: remappedCombatants,
    initiative,
    turnIndex,
  };
}

export interface PcControlProjectionContext {
  featureEnabled: boolean;
  campaignId: string;
  sessionId: string;
  sessionPhase: GmSessionPhase;
  encounterRunId: string;
  nowMs: number;
  campaignAbsencePolicy: GmCampaignAbsencePolicy;
  membersByUserId: ReadonlyMap<
    string,
    {
      userId: string;
      status: "active" | "revoked";
      presenceState: GmSessionPresenceState;
      absencePreference: GmMemberAbsencePreference;
    }
  >;
  activeLeasesByCombatantId: ReadonlyMap<string, GmPcControlLeaseRecord>;
}

function computeLegalActionsForViewer(
  combat: CombatState,
  viewerRole: GmMemberRole,
  viewerUserId: string,
  paused: boolean,
  hiddenIds: ReadonlySet<string> = new Set(),
  controllableActorIds?: ReadonlySet<string>,
  pcControl?: PcControlProjectionContext,
  peerLeasesByCombatantId?: ReadonlyMap<string, PeerDelegationLeaseRecord>,
): CombatAction[] {
  if (paused || combat.status !== "active") return [];
  if (hasBlockingPendingRolls(combat)) return [];
  const effectiveCombat =
    (viewerRole === "player" || Boolean(controllableActorIds)) && hiddenIds.size > 0
      ? stripHiddenCombatantsForLegalActions(combat, hiddenIds)
      : combat;

  if (combat.pendingHellfireShield) {
    const defender = combat.combatants.find(
      (c) => c.id === combat.pendingHellfireShield!.defenderId,
    );
    if (!defender) return [];
    // Escudo Infernal gasta 1 dano de CON e exige consentimento explícito do dono do herói (não delega via lease temporária).
    const allowed =
      viewerRole === "gm"
        ? !defender.ownerId || defender.team === "monsters"
        : defender.ownerId === viewerUserId;
    if (!allowed) return [];
    return getLegalActions(effectiveCombat, defender.id);
  }
  if (combat.pendingAoo) {
    const reactor = combat.combatants.find((c) => c.id === combat.pendingAoo!.reactorId);
    if (!reactor) return [];
    if (controllableActorIds) {
      if (!controllableActorIds.has(reactor.id)) return [];
      return getLegalActions(effectiveCombat, reactor.id);
    }
    if (viewerRole === "gm" && reactor.team === "party" && reactor.ownerId) {
      if (!pcControl) return [];
      const resolution = resolveActorControl({
        featureEnabled: pcControl.featureEnabled,
        campaignId: pcControl.campaignId,
        sessionId: pcControl.sessionId,
        sessionPhase: pcControl.sessionPhase,
        encounterRunId: pcControl.encounterRunId,
        combat,
        nowMs: pcControl.nowMs,
        requesterUserId: viewerUserId,
        requesterRole: "gm",
        intent: "aoo_reaction",
        targetCombatant: reactor,
        campaignAbsencePolicy: pcControl.campaignAbsencePolicy,
        ownerMember: pcControl.membersByUserId.get(reactor.ownerId) ?? null,
        activeLease: pcControl.activeLeasesByCombatantId.get(reactor.id) ?? null,
      });
      if (
        !resolution.authorized ||
        resolution.mode !== "pc_lease_gm_manual" ||
        !resolution.lease ||
        !resolution.ownerPreference
      ) {
        return [];
      }
      return filterLegalActionsForPcLease(
        getLegalActions(combat, reactor.id),
        reactor,
        resolution.ownerPreference,
        resolution.lease,
      );
    }
    const activePeer = viewerRole === "player" ? peerLeasesByCombatantId?.get(reactor.id) : undefined;
    if (activePeer) {
      if (activePeer.recipientUserId === viewerUserId) {
        return filterLegalActionsForPeerDelegation(
          getLegalActions(effectiveCombat, reactor.id),
          reactor,
          activePeer,
        );
      }
      return [];
    }
    const allowed =
      viewerRole === "gm"
        ? !reactor.ownerId || reactor.team === "monsters"
        : reactor.ownerId === viewerUserId;
    if (!allowed) return [];
    return getLegalActions(effectiveCombat, reactor.id);
  }

  const actor = currentActor(combat);
  if (controllableActorIds) {
    if (!controllableActorIds.has(actor.id)) return [];
    return getLegalActions(effectiveCombat, actor.id).filter(a=>viewerRole==="gm"||a.spellId!=="enervation");
  }
  if (viewerRole === "gm") {
    if (actor.team === "party" && actor.ownerId) {
      if (!pcControl) return [];
      const resolution = resolveActorControl({
        featureEnabled: pcControl.featureEnabled,
        campaignId: pcControl.campaignId,
        sessionId: pcControl.sessionId,
        sessionPhase: pcControl.sessionPhase,
        encounterRunId: pcControl.encounterRunId,
        combat,
        nowMs: pcControl.nowMs,
        requesterUserId: viewerUserId,
        requesterRole: "gm",
        intent: "legal_actions_view",
        targetCombatant: actor,
        campaignAbsencePolicy: pcControl.campaignAbsencePolicy,
        ownerMember: pcControl.membersByUserId.get(actor.ownerId) ?? null,
        activeLease: pcControl.activeLeasesByCombatantId.get(actor.id) ?? null,
      });
      if (
        !resolution.authorized ||
        resolution.mode !== "pc_lease_gm_manual" ||
        !resolution.lease ||
        !resolution.ownerPreference
      ) {
        return [];
      }
      return filterLegalActionsForPcLease(
        getLegalActions(combat, actor.id),
        actor,
        resolution.ownerPreference,
        resolution.lease,
      );
    }
    // GM pode operar unidades sem dono jogador (monstros/vilões/NPCs)
    return getLegalActions(combat, actor.id);
  }
  const activePeer = peerLeasesByCombatantId?.get(actor.id);
  if (activePeer) {
    if (activePeer.recipientUserId === viewerUserId) {
      return filterLegalActionsForPeerDelegation(
        getLegalActions(effectiveCombat, actor.id),
        actor,
        activePeer,
      );
    }
    return [];
  }
  if (actor.ownerId !== viewerUserId) return [];
  return getLegalActions(effectiveCombat, actor.id);
}

export interface ProjectEncounterRunForPlayerInput {
  runId?: string;
  run: GmEncounterRunData;
  viewerUserId: string;
  viewerHeroIds: readonly string[];
  partyBuilds: readonly CharacterBuild[];
  settings: GmCampaignSettings;
  paused: boolean;
  yourHeroId: string | null;
  controllableActorIds?: ReadonlySet<string>;
  peerLeasesByCombatantId?: ReadonlyMap<string, PeerDelegationLeaseRecord>;
}

export interface ProjectedPlayerEncounterResult {
  encounter: NonNullable<PlayerSessionSnapshot["encounter"]>;
  hiddenIds: ReadonlySet<string>;
}

/**
 * Projeção compartilhada de um `GmEncounterRunData` para a vista de jogador (Mesa 3D ao vivo e Ensaio).
 * Nunca expõe inimigos fora do campo de visão/furtivos, marcadores secretos, notas privadas nem PV exato
 * (quando `settings.showEnemyHpToPlayers === false`), e calcula `legalActions` sem atalhos contra alvos ocultos.
 */
export function projectEncounterRunForPlayer(
  input: ProjectEncounterRunForPlayerInput,
): ProjectedPlayerEncounterResult {
  const hiddenIds = new Set((input.run.hiddenUnits ?? []).map((u) => u.unitId));
  let encounterVision: ViewerVisionProjection | undefined;

  const expandedViewerHeroIds = Array.from(
    new Set([
      ...input.viewerHeroIds,
      ...input.run.combat.combatants
        .filter(
          (c) =>
            c.team === "party" &&
            c.companionMeta &&
            input.viewerHeroIds.includes(c.companionMeta.ownerCombatantId),
        )
        .map((c) => c.id),
    ]),
  );

  if (input.run.vision) {
    const allObservers = buildCombatVisionObservers(input.run.combat);
    const actorPositions = new Map<string, Position>();
    const actorElevations = new Map<string, number>();
    const actorFacings = new Map<string, number>();
    for (const c of input.run.combat.combatants) {
      actorPositions.set(c.id, c.position);
      actorElevations.set(c.id, combatantElevationFeet(input.run.combat.map, c));
      if (c.facing !== undefined) actorFacings.set(c.id, c.facing);
    }
    const spellLights = collectCombatSpellLightSources(input.run.combat);
    const heroSet = new Set(expandedViewerHeroIds);
    const observers =
      input.run.vision.mode === "individual"
        ? allObservers.filter((o) => heroSet.has(o.id))
        : allObservers;
    const primary = observers[0];
    encounterVision = buildViewerVisionProjection({
      map: input.run.combat.map,
      vision: input.run.vision,
      observers,
      actorPositions,
      actorElevations,
      actorFacings,
      extraLightSources: spellLights,
      exploredKey:
        input.run.vision.mode === "individual" ? (input.viewerHeroIds[0] ?? "party") : "party",
      heroSummary:
        input.run.vision.mode === "individual" && primary
          ? { heroId: primary.id, heroName: primary.name ?? null }
          : { heroId: null, heroName: null },
    });
    if (encounterVision.enabled) {
      const spotBonusByHero = new Map<string, number>();
      for (const build of input.partyBuilds) {
        const spot = summarizeBuild(build).skills.find((sk) => sk.id === "spot")?.total ?? 0;
        spotBonusByHero.set(build.id, spot);
      }
      const stealthedUnits = input.run.vision.stealthedUnits ?? {};
      // Em modo compartilhado, a união da geometria não pode emprestar o
      // Observar de alguém atrás de uma parede a outro herói com visão direta.
      const hasFogZones = Boolean(
        input.run.combat.zones?.some(
          (z) => z.expiresRound >= input.run.combat.round && isFogVisionZoneKind(z.kind),
        ),
      );
      const needsIndividual = hasFogZones || Object.keys(stealthedUnits).length > 0 || input.run.combat.combatants.some(c=>isInvisibleInCombat(input.run.combat,c)) || observers.some(obs =>
        obs.profile.blindsightFeet > 0 || obs.profile.blinded || (obs.profile.trueSeeingFeet ?? 0) > 0);
      const observerVision = needsIndividual
        ? new Map(observers.map((observer) => [
            observer.id,
            buildViewerVisionProjection({
              map: input.run.combat.map,
              vision: input.run.vision!,
              observers: [{ ...observer, profile: { ...observer.profile, blindsightFeet: 0 } }],
              actorPositions, actorElevations, actorFacings,
              extraLightSources: spellLights,
              exploredKey: observer.id,
            }),
          ]))
        : undefined;
      let unseenPresence = false;
      for (const c of input.run.combat.combatants) {
        // Unidades secretas ainda não reveladas pelo Mestre nunca são sinalizadas.
        if ((c.team === "party" && !isTemporarySummon(c)) || hiddenIds.has(c.id)) continue;
        const suppressed = visionMagicSuppressedAt(input.run.combat, c);
        const target = { id: c.id, position: c.position, size: c.size, elevationFeet: actorElevations.get(c.id), invisible: isInvisibleInCombat(input.run.combat,c) };
        const detectable = observers.some(obs => isTargetPreciselyDetected({
          map: input.run.combat.map, observer: obs,
          visualProjection: observerVision?.get(obs.id) ?? encounterVision!,
          target, gmOverride: input.run.vision!.gmOverride,
          stealth: stealthedUnits[c.id], spotBonus: spotBonusByHero.get(obs.id),
          combat: input.run.combat,
          hidePenalty: glitterdustHidePenalty(c, suppressed),
        }));
        if (!detectable) {
          hiddenIds.add(c.id);
          if (!c.conditions.includes("dead") && specialSenseAllowedByOverride(target, input.run.vision!.gmOverride) &&
              observers.some(obs => !hideWardBlocksObserver(input.run.combat, obs.id, c.id) && hasSpecialSenseToTarget(input.run.combat.map, obs, target, "blindsense"))) {
            // Único booleano, sem distinguir quantidade, identidade ou posição.
            unseenPresence = true;
          }
        }
      }
      if (unseenPresence) encounterVision = { ...encounterVision, unseenPresence: true };

    }
    // A matriz é calculada com todas as fontes reais, porém IDs e posições das
    // fontes ancoradas em combatentes ocultos (inclusive hiddenUnits manuais e
    // furtividade) são privados, mesmo quando o efeito ilumina uma célula visível.
    const hiddenLightIds = new Set(
      [...input.run.vision.lightSources, ...spellLights]
        .filter((source) => source.anchor.kind === "actor" && hiddenIds.has(source.anchor.actorId))
        .map((source) => source.id),
    );
    encounterVision = {
      ...encounterVision,
      visibleLightSources: encounterVision.visibleLightSources.filter((source) => !hiddenLightIds.has(source.id)),
    };
  }

  // Lote P2 (C): mesmo com Fog de mapa desligado, invisibilidade mágica SRD e névoa/Sleet Storm
  // continuam exigindo percepção real (Ver o Invisível / Visão da Verdade / Visão às Cegas / Poeira Ofuscante).
  if (!encounterVision?.enabled) {
    const hasFogZones = Boolean(
      input.run.combat.zones?.some(
        (z) => z.expiresRound >= input.run.combat.round && isFogVisionZoneKind(z.kind),
      ),
    );
    const hasInvisibleEnemy = input.run.combat.combatants.some(
      (c) =>
        (c.team !== "party" || isTemporarySummon(c)) &&
        !hiddenIds.has(c.id) &&
        isInvisibleInCombat(input.run.combat,c),
    );
    const hasWard = input.run.combat.combatants.some(c => hasPotentialHideWardTarget(input.run.combat,c.id));
    if (hasFogZones || hasInvisibleEnemy || hasWard) {
      const allObservers = buildCombatVisionObservers(input.run.combat);
      const heroSet = new Set(expandedViewerHeroIds);
      const observers =
        heroSet.size > 0
          ? allObservers.filter((o) => heroSet.has(o.id))
          : allObservers;
      const allOpen = {
        enabled: false,
        width: input.run.combat.map.width,
        height: input.run.combat.map.height,
        cells: new Uint8Array(
          input.run.combat.map.width * input.run.combat.map.height,
        ).fill(4),
      };
      const emptyOverride = input.run.vision?.gmOverride ?? {
        forcedVisible: [],
        forcedHidden: [],
      };
      for (const c of input.run.combat.combatants) {
        if ((c.team === "party" && !isTemporarySummon(c)) || hiddenIds.has(c.id)) continue;
        const suppressed = visionMagicSuppressedAt(input.run.combat, c);
        const inv = isInvisibleInCombat(input.run.combat,c);
        if (!inv && !hasFogZones && !observers.some(o => hideWardBlocksObserver(input.run.combat,o.id,c.id))) continue;
        const target = {
          id: c.id, position: c.position,
          size: c.size,
          elevationFeet: combatantElevationFeet(input.run.combat.map, c),
          invisible: inv,
        };
        const detectable = observers.some((obs) =>
          isTargetPreciselyDetected({
            map: input.run.combat.map,
            observer: obs,
            visualProjection: allOpen,
            target,
            gmOverride: emptyOverride,
            combat: input.run.combat,
            hidePenalty: glitterdustHidePenalty(c, suppressed),
          }),
        );
        if (!detectable) hiddenIds.add(c.id);
      }
    }
  }

  const interactiveHeroIds = Array.from(
    new Set([
      ...expandedViewerHeroIds.filter(
        (id) => !input.peerLeasesByCombatantId?.has(id),
      ),
      ...Array.from(input.peerLeasesByCombatantId?.values() ?? [])
        .filter((lease) => lease.recipientUserId === input.viewerUserId)
        .map((lease) => lease.combatantId),
    ]),
  );

  const { combat, enemyVitality, currentActorHidden } = projectCombatForPlayer(
    input.run.combat,
    input.settings,
    hiddenIds,
    interactiveHeroIds,
    input.viewerUserId,
  );
  const legalActions = computeLegalActionsForViewer(
    input.run.combat,
    "player",
    input.viewerUserId,
    input.paused,
    hiddenIds,
    input.controllableActorIds,
    undefined,
    input.peerLeasesByCombatantId,
  ).filter(action => (action.type !== "turn-undead" && action.type !== "greater-turn-undead") ||
    !input.run.vision?.enabled || input.run.vision.mode === "off").filter(action=>action.type!=="major-cloak-command"||
      input.run.combat.combatants.find(c=>c.id===action.actorId)?.ownerId===input.viewerUserId).filter(action=>action.spellId!=="align-weapon"||(!hiddenIds.size&&!input.run.hiddenUnits.length&&(!input.run.vision?.enabled||input.run.vision.mode==="off")&&input.run.combat.combatants.find(c=>c.id===action.actorId)?.ownerId===input.viewerUserId&&!input.run.combat.combatants.some(c=>isInvisibleInCombat(input.run.combat,c))));

  return {
    hiddenIds,
    encounter: {
      ...(input.runId ? { runId: input.runId } : {}),
      title: input.run.title,
      mapPresetId: input.run.mapPresetId,
      mapRef: normalizeMapRef(
        { mapRef: input.run.mapRef, mapPresetId: input.run.mapPresetId },
        DEFAULT_BLANK_GRID_MAP_REF,
      ),
      ...(input.run.scenePreset ? { scenePreset: input.run.scenePreset } : {}),
      ...(input.run.customVisual
        ? { customVisual: filterCustomVisualForPlayer(input.run.customVisual) }
        : {}),
      combat,
      enemyVitality,
      legalActions,
      yourHeroId: input.yourHeroId,
      currentActorHidden,
      paused: input.paused,
      ...(input.run.clock ? { clock: structuredClone(input.run.clock) } : {}),
      ...(input.run.outcome ? { outcome: input.run.outcome } : {}),
      ...(input.run.outcomeNote ? { outcomeNote: input.run.outcomeNote } : {}),
      ...(encounterVision ? { vision: encounterVision } : {}),
    },
  };
}

/**
 * Projeção compartilhada de um `GmEncounterRunData` para a vista de Mestre (Mesa 3D ao vivo e Ensaio).
 */
export function projectEncounterRunForGm(input: {
  runId?: string;
  run: GmEncounterRunData;
  viewerUserId: string;
  paused: boolean;
  controllableActorIds?: ReadonlySet<string>;
  hiddenIdsForLegalActions?: ReadonlySet<string>;
  pcControl?: PcControlProjectionContext;
}): NonNullable<GmSessionSnapshot["encounter"]> {
  const legalActions = computeLegalActionsForViewer(
    input.run.combat,
    "gm",
    input.viewerUserId,
    input.paused,
    input.hiddenIdsForLegalActions ?? new Set(),
    input.controllableActorIds,
    input.pcControl,
  ).filter(action=>action.type!=="major-cloak-command"&&action.spellId!=="align-weapon");
  let gmEncounterVision: ViewerVisionProjection | undefined;
  if (input.run.vision) {
    const allObservers = buildCombatVisionObservers(input.run.combat);
    const actorPositions = new Map<string, Position>();
    const actorElevations = new Map<string, number>();
    const actorFacings = new Map<string, number>();
    for (const c of input.run.combat.combatants) {
      actorPositions.set(c.id, c.position);
      actorElevations.set(c.id, combatantElevationFeet(input.run.combat.map, c));
      if (c.facing !== undefined) actorFacings.set(c.id, c.facing);
    }
    const spellLights = collectCombatSpellLightSources(input.run.combat);
    gmEncounterVision = buildViewerVisionProjection({
      map: input.run.combat.map,
      vision: input.run.vision,
      observers: allObservers,
      actorPositions,
      actorElevations,
      actorFacings,
      extraLightSources: spellLights,
      exploredKey: "party",
      gmTranslucentOverlay: true,
    });
  }
  const gmCombat = structuredClone(stripPrivateSummonFields(input.run.combat));
  delete gmCombat.privateSpellStorageDrainMarker;
  delete gmCombat.enlargeSelfStartedIds;delete gmCombat.enlargePersonSettlementReceipts;
  delete gmCombat.alignWeaponMesaVerifiedEffects;delete gmCombat.alignWeaponMesaRunId;delete gmCombat.alignWeaponLocalEligibleEntries;delete gmCombat.alignWeaponLocalRunId;delete gmCombat.alignWeaponPilot;
  for(const actor of gmCombat.combatants){
    if(actor.pendingSpellCast?.arcaneEnlargeSelf)delete actor.pendingSpellCast.arcaneEnlargeSelf;
    for(const effect of actor.activeEffects??[]){delete effect.enlargeSelfCarryReceipt;delete effect.mesaAlignWeaponCarry;}
  }
  if(gmCombat.interactiveRolls){delete gmCombat.interactiveRolls.pendingR4Cast;delete gmCombat.interactiveRolls.settledR4Casts;}
  gmCombat.log = gmCombat.log.map((event, index) => ({
    ...event,
    seq: event.seq ?? index,
  }));
  return {
    ...(input.runId ? { runId: input.runId } : {}),
    encounterId: input.run.encounterId,
    revisionId: input.run.revisionId,
    revisionNumber: input.run.revisionNumber,
    title: input.run.title,
    mapPresetId: input.run.mapPresetId,
    mapRef: normalizeMapRef(
      { mapRef: input.run.mapRef, mapPresetId: input.run.mapPresetId },
      DEFAULT_BLANK_GRID_MAP_REF,
    ),
    ...(input.run.scenePreset ? { scenePreset: input.run.scenePreset } : {}),
    ...(input.run.customVisual
      ? { customVisual: structuredClone(input.run.customVisual) }
      : {}),
    combat: gmCombat,
    unitControl: { ...(input.run.unitControl ?? {}) },
    hiddenUnits: structuredClone(input.run.hiddenUnits ?? []),
    legalActions,
    paused: input.paused,
    ...(input.run.clock ? { clock: structuredClone(input.run.clock) } : {}),
    ...(input.run.outcome ? { outcome: input.run.outcome } : {}),
    ...(input.run.outcomeNote ? { outcomeNote: input.run.outcomeNote } : {}),
    ...(gmEncounterVision ? { vision: gmEncounterVision } : {}),
    ...(input.run.vision ? { visionState: structuredClone(input.run.vision) } : {}),
  };
}

function filterLiveCueByVision(
  cue: EphemeralCueBroadcast | null,
  vision: ViewerVisionProjection | undefined,
): EphemeralCueBroadcast | null {
  if (!cue || !cue.visual || !vision?.enabled) return cue;
  const seesOrigin = isPositionVisibleInProjection(vision, cue.origin);
  const seesFrom = isPositionVisibleInProjection(vision, cue.visual.from);
  const seesTo = cue.visual.to ? isPositionVisibleInProjection(vision, cue.visual.to) : false;
  if (seesOrigin || seesFrom || seesTo) return cue;
  // Estímulo visual fora do campo de visão: preserva apenas o áudio se houver
  if (cue.soundId) {
    return {
      cueOccurrenceId: cue.cueOccurrenceId,
      firedAt: cue.firedAt,
      kind: "sound",
      soundId: cue.soundId,
      origin: { ...cue.origin },
      ...(cue.accessibleAmbientText ? { accessibleAmbientText: cue.accessibleAmbientText } : {}),
    };
  }
  return null;
}

export function projectSceneForViewer(
  sceneEnvelope: GmSessionSceneState,
  viewerRole: GmMemberRole,
  viewerHeroIds: readonly string[],
  nowMs: number,
  includeAmbientCaptions = false,
  hiddenOwnArtifactInstanceIds?: ReadonlySet<string>,
  viewerUserId?: string,
): ProjectedSceneView {
  const s = sceneEnvelope.sceneState;
  const mapRef = normalizeMapRef({
    mapRef: sceneEnvelope.mapRef,
    mapPresetId: sceneEnvelope.mapPresetId,
  });
  const sceneMode: GmSceneMode =
    sceneEnvelope.sceneMode ??
    (mapRef.kind === "blank" && mapRef.mode === "theater" ? "theater" : "tactical");

  let vision: ViewerVisionProjection | undefined;
  if (sceneEnvelope.vision && sceneMode !== "theater") {
    const allObservers = buildSceneVisionObservers(s);
    const actorPositions = new Map<string, Position>();
    const actorFacings = new Map<string, number>();
    for (const [id, p] of Object.entries(s.placements)) {
      actorPositions.set(id, p.position);
      actorFacings.set(id, p.facing);
    }

    if (viewerRole === "gm") {
      vision = buildViewerVisionProjection({
        map: s.map,
        vision: sceneEnvelope.vision,
        observers: allObservers,
        actorPositions,
        actorFacings,
        exploredKey: "party",
        gmTranslucentOverlay: true,
      });
    } else {
      const heroSet = new Set(viewerHeroIds);
      const observers =
        sceneEnvelope.vision.mode === "individual"
          ? allObservers.filter((o) => heroSet.has(o.id))
          : allObservers;
      const primary = observers[0];
      vision = buildViewerVisionProjection({
        map: s.map,
        vision: sceneEnvelope.vision,
        observers,
        actorPositions,
        actorFacings,
        exploredKey:
          sceneEnvelope.vision.mode === "individual" ? (viewerHeroIds[0] ?? "party") : "party",
        heroSummary:
          sceneEnvelope.vision.mode === "individual" && primary
            ? { heroId: primary.id, heroName: primary.name ?? null }
            : { heroId: null, heroName: null },
      });
    }
  }

  const rawLiveCue =
    viewerRole === "gm"
      ? (s.activeCue?.broadcast ?? null)
      : projectCueForViewer(s.activeCue, viewerHeroIds, {
          includeAmbientCaptions,
          nowMs,
          maxReplayAgeMs: 25_000,
        });
  const liveCue =
    viewerRole === "gm" ? rawLiveCue : filterLiveCueByVision(rawLiveCue, vision);

  const projectedCustomVisual = sceneEnvelope.customVisual
    ? viewerRole === "gm"
      ? structuredClone(sceneEnvelope.customVisual)
      : filterCustomVisualForPlayer(sceneEnvelope.customVisual)
    : undefined;

  const rawNpcs = sceneEnvelope.sceneNpcs ?? [];
  const projectedNpcs =
    viewerRole === "gm"
      ? structuredClone(rawNpcs)
      : rawNpcs
          .filter((npc) => {
            if (npc.hidden) return false;
            if (vision?.enabled && !isPositionVisibleInProjection(vision, npc.position, npc.size)) {
              return false;
            }
            return true;
          })
          .map((npc) => {
            const clean = structuredClone(npc);
            delete clean.notes;
            return clean;
          });

  const rawClues = sceneEnvelope.sceneClues ?? [];
  const projectedClues =
    viewerRole === "gm"
      ? structuredClone(rawClues)
      : rawClues
          .filter((c) => c.revealed)
          .map((c) => ({
            id: c.id,
            title: c.title,
            text: c.text,
            ...(c.cell ? { cell: c.cell } : {}),
            revealed: true,
          }));

  const rawCheckRequests = sceneEnvelope.pendingCheckRequests ?? [];
  const projectedCheckRequests =
    viewerRole === "gm"
      ? structuredClone(rawCheckRequests)
      : rawCheckRequests
          .filter((req) => {
            if (viewerHeroIds.length === 0) return false;
            return viewerHeroIds.some(
              (hid) =>
                (req.targetHeroIds === "all" || req.targetHeroIds.includes(hid)) &&
                !req.fulfilledHeroIds.includes(hid),
            );
          })
          .map((req) => ({
            id: req.id,
            mode: req.mode,
            ...(req.saveType ? { saveType: req.saveType } : {}),
            ...(req.skillId ? { skillId: req.skillId } : {}),
            dc: req.showDcToPlayers ? req.dc : 0,
            ...(req.showDcToPlayers ? { showDcToPlayers: true } : {}),
            label: req.label,
            targetHeroIds: req.targetHeroIds,
            fulfilledHeroIds: [...req.fulfilledHeroIds],
            createdAt: req.createdAt,
            ...(req.deadlineAtMs !== undefined ? { deadlineAtMs: req.deadlineAtMs } : {}),
            ...(req.sourceKind ? { sourceKind: req.sourceKind } : {}),
          }));

  const rawHandout = sceneEnvelope.activeHandout ?? null;
  const projectedHandout =
    !rawHandout
      ? null
      : viewerRole === "gm"
        ? structuredClone(rawHandout)
        : !rawHandout.audienceUserIds ||
            rawHandout.audienceUserIds.length === 0 ||
            (viewerUserId && rawHandout.audienceUserIds.includes(viewerUserId))
          ? {
              id: rawHandout.id,
              title: rawHandout.title,
              ...(rawHandout.subtitle ? { subtitle: rawHandout.subtitle } : {}),
              ...(rawHandout.caption ? { caption: rawHandout.caption } : {}),
              ...(rawHandout.imageUrl ? { imageUrl: rawHandout.imageUrl } : {}),
              ...(rawHandout.assetId ? { assetId: rawHandout.assetId } : {}),
              ...(rawHandout.npcId ? { npcId: rawHandout.npcId } : {}),
              presentedAt: rawHandout.presentedAt,
            }
          : null;

  const rawTraps = sceneEnvelope.sceneTraps ?? [];
  const projectedTraps =
    viewerRole === "gm"
      ? structuredClone(rawTraps)
      : rawTraps
          .filter((t) => !t.hidden)
          .map((t) => ({
            id: t.id,
            name: t.name,
            ...(t.cell ? { cell: t.cell } : {}),
            trigger: "",
            detectionDc: 0,
            saveOrSkill: "",
            damageOrEffect: "",
            hidden: false,
            triggered: t.triggered,
          }));

  return {
    mapPresetId: sceneEnvelope.mapPresetId,
    mapRef,
    sceneMode,
    ...(sceneEnvelope.scenePreset ? { scenePreset: sceneEnvelope.scenePreset } : {}),
    ...(projectedCustomVisual ? { customVisual: projectedCustomVisual } : {}),
    ...(sceneEnvelope.activeSceneId ? { activeSceneId: sceneEnvelope.activeSceneId } : {}),
    ...(sceneEnvelope.publicDescription
      ? { publicDescription: sceneEnvelope.publicDescription }
      : {}),
    ...(viewerRole === "gm" && sceneEnvelope.gmSceneNotes
      ? { gmSceneNotes: sceneEnvelope.gmSceneNotes }
      : {}),
    sceneNpcs: projectedNpcs,
    sceneClues: projectedClues,
    sceneTraps: projectedTraps,
    ...(viewerRole === "gm" && sceneEnvelope.sceneCues
      ? { sceneCues: structuredClone(sceneEnvelope.sceneCues) }
      : {}),
    ...(projectedCheckRequests.length > 0
      ? { pendingCheckRequests: projectedCheckRequests }
      : {}),
    ...(projectedHandout ? { activeHandout: projectedHandout } : { activeHandout: null }),
    ...(sceneEnvelope.explorationClock
      ? { explorationClock: structuredClone(sceneEnvelope.explorationClock) }
      : {}),
    sceneId: s.sceneId,
    title: s.title,
    map: structuredClone(s.map),
    party:
      viewerRole === "gm"
        ? structuredClone(s.party)
        : s.party.map((memberBuild) =>
            redactBuildForPlayer(viewerHeroIds.includes(memberBuild.id) ? memberBuild : redactAnyspellPreparationFromBuild(memberBuild), {
              hideCampaignArtifacts: !viewerHeroIds.includes(memberBuild.id),
              ...(viewerHeroIds.includes(memberBuild.id) && hiddenOwnArtifactInstanceIds
                ? { hiddenArtifactInstanceIds: hiddenOwnArtifactInstanceIds }
                : {}),
            }),
          ),
    placements: structuredClone(s.placements),
    partyAlerted: s.partyAlerted,
    activeAmbientLoops: [...sceneEnvelope.activeAmbientLoops],
    ambientVolume: sceneEnvelope.ambientVolume,
    musicMutedForAll: Boolean(sceneEnvelope.musicMutedForAll),
    musicPreset: resolveSafeMusicSessionPreset(sceneEnvelope.musicPreset),
    liveCue,
    ...(viewerRole === "gm" ? { gmActiveCue: structuredClone(s.activeCue) } : {}),
    checks: structuredClone(s.checks),
    ...(vision ? { vision } : {}),
    ...(viewerRole === "gm" && sceneEnvelope.vision
      ? { gmVisionState: structuredClone(sceneEnvelope.vision) }
      : {}),
  };
}

export interface EventFogContext {
  hiddenCombatantIds: ReadonlySet<string>;
  hiddenCombatantNames: readonly string[];
  visibleCombatantNames?: ReadonlySet<string>;
  hideSaveDcFromPlayers?: boolean;
}

const REDACTED_PLAYER_EVENT_PAYLOAD_KEYS = new Set([
  "rollRequestIds",
  "resolvedRollIds",
  "rollRequestId",
  "rollSourceSensitive",
  "rollSave",
  "rollSecretDc",
  "rollVisibility",
  "rollKind",
  "rollOwnerUserId",
]);

/**
 * Helper canônico compartilhado por store.ts (resolve-roll, expire, game_ai) e MCP
 * (`session-delegation.ts`) para carimbar metadados de redação em eventos de rolagem.
 * O log do Mestre preserva 100% do conteúdo original; `projectEventsForViewer` usa estes
 * metadados por viewer para ocultar CD/RM secreta, fonte oculta, visibilidade gm-only e Fog.
 */
export function buildCombatRollEventPayload(
  ev: CombatState["log"][number],
  combat: CombatState,
  extra?: Record<string, unknown>,
): Record<string, unknown> {
  const req = ev.rollRequestId
    ? (combat.interactiveRolls?.recentResolved.find((r) => r.id === ev.rollRequestId) ??
      combat.interactiveRolls?.pending.find((r) => r.id === ev.rollRequestId))
    : undefined;
  const isSaveOrSr = Boolean(
    ev.type === "save" ||
      ev.type === "spell-resistance" ||
      ev.saveType ||
      ev.check?.kind === "save" ||
      ev.check?.subkind === "spell-resistance" ||
      req?.kind === "save" ||
      req?.kind === "spell-resistance",
  );
  const isSecretDc = Boolean(
    (req && req.kind !== "initiative" && req.dcVisibility !== "public") ||
      (combat.interactiveRolls?.hideSaveDcFromPlayers &&
        (isSaveOrSr || /\b(?:CD|Resistência(?:\s+à\s+Magia)?|RM)\s*\d+/i.test(ev.message))),
  );
  const isSourceSensitive = Boolean(
    req?.sourceHiddenFromPlayers ||
      req?.visibility === "gm-only" ||
      isSecretDc,
  );
  return {
    ...(ev.actorId ? { actorId: ev.actorId } : {}),
    ...(ev.targetId ? { targetId: ev.targetId } : {}),
    ...(req?.sourceActorId ? { sourceActorId: req.sourceActorId } : {}),
    ...(ev.rollRequestId
      ? {
          rollRequestId: ev.rollRequestId,
          ...(req?.kind ? { rollKind: req.kind } : {}),
          ...(req?.visibility && req.visibility !== "public"
            ? { rollVisibility: req.visibility }
            : {}),
          ...(req?.authorizedOwnerUserId ? { rollOwnerUserId: req.authorizedOwnerUserId } : {}),
        }
      : {}),
    ...(isSaveOrSr ? { rollSave: true } : {}),
    ...(isSecretDc ? { rollSecretDc: true } : {}),
    ...(isSourceSensitive ? { rollSourceSensitive: true } : {}),
    ...(ev.resolutionSource ? { resolutionSource: ev.resolutionSource } : {}),
    ...(ev.fallbackNoticePt ? { fallbackNoticePt: ev.fallbackNoticePt } : {}),
    ...(extra ?? {}),
  };
}

function scrubTextAgainstHidden(
  text: string,
  hiddenIds: ReadonlySet<string>,
  hiddenNames: readonly string[],
): string {
  let out = text;
  for (const id of hiddenIds) {
    if (id.length >= 3 && out.includes(id)) {
      out = out.split(id).join("Origem oculta");
    }
  }
  for (const name of hiddenNames) {
    if (name.length >= 3 && out.includes(name)) {
      out = out.split(name).join("Origem oculta");
    }
  }
  return out;
}

function sanitizeEventPayloadValueForPlayer(
  value: unknown,
  hiddenIds: ReadonlySet<string>,
  hiddenNames: readonly string[],
): unknown {
  if (typeof value === "string") {
    return scrubTextAgainstHidden(value, hiddenIds, hiddenNames);
  }
  if (Array.isArray(value)) {
    return value.map((item) =>
      sanitizeEventPayloadValueForPlayer(item, hiddenIds, hiddenNames),
    );
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_PLAYER_EVENT_PAYLOAD_KEYS.has(k)) continue;
      if (
        (k === "actorId" ||
          k === "targetId" ||
          k === "sourceActorId" ||
          k === "combatantId") &&
        typeof v === "string" &&
        hiddenIds.has(v)
      ) {
        continue;
      }
      out[k] = sanitizeEventPayloadValueForPlayer(v, hiddenIds, hiddenNames);
    }
    return out;
  }
  return value;
}

function eventSummaryMentionsHidden(
  summary: string,
  hiddenIds: ReadonlySet<string>,
  hiddenNames: readonly string[],
): boolean {
  for (const id of hiddenIds) {
    if (id.length >= 3 && summary.includes(id)) return true;
  }
  for (const name of hiddenNames) {
    if (name.length >= 3 && summary.includes(name)) return true;
  }
  return false;
}

function eventRollIdsAllHidden(
  payload: Record<string, unknown> | undefined,
  hiddenIds: ReadonlySet<string>,
): boolean {
  if (!payload || hiddenIds.size === 0) return false;
  const rawList = Array.isArray(payload.rollRequestIds)
    ? payload.rollRequestIds
    : Array.isArray(payload.resolvedRollIds)
      ? payload.resolvedRollIds
      : typeof payload.rollRequestId === "string"
        ? [payload.rollRequestId]
        : null;
  if (!rawList || rawList.length === 0) return false;
  const strList = rawList.filter((item): item is string => typeof item === "string");
  if (strList.length === 0) return false;
  return strList.every((reqId) => {
    for (const hid of hiddenIds) {
      if (hid.length >= 3 && reqId.includes(hid)) return true;
    }
    return false;
  });
}

export function projectEventsForViewer(
  events: readonly GmEventEntry[],
  viewerRole: GmMemberRole,
  viewerUserId: string,
  fogContext?: EventFogContext,
): GmEventEntry[] {
  if (viewerRole === "gm") {
    return events.map((e) => structuredClone(e));
  }
  const hiddenIds = fogContext?.hiddenCombatantIds ?? new Set<string>();
  const visibleNames = fogContext?.visibleCombatantNames ?? new Set<string>();
  const hiddenNames = (fogContext?.hiddenCombatantNames ?? []).filter(
    (n) => n.length >= 3 && !visibleNames.has(n),
  );
  const visibleNamesList = Array.from(visibleNames).filter((n) => n.length >= 3);

  // Renumera seq densamente para jogadores para não deixar lacunas que denunciem eventos secretos ou de Fog
  const visible: GmEventEntry[] = [];
  for (const event of events) {
    if (event.visibility === "gm-secret") continue;
    if (
      event.visibility === "actor-private" &&
      !event.audienceUserIds?.includes(viewerUserId)
    ) {
      continue;
    }
    const payloadObj =
      event.payload && typeof event.payload === "object"
        ? (event.payload as Record<string, unknown>)
        : undefined;

    if (payloadObj?.rollVisibility === "gm-only") continue;
    if (
      payloadObj?.rollVisibility === "owner-and-gm" &&
      typeof payloadObj.rollOwnerUserId === "string" &&
      payloadObj.rollOwnerUserId !== viewerUserId
    ) {
      continue;
    }

    const actorId = typeof payloadObj?.actorId === "string" ? payloadObj.actorId : undefined;
    const targetId = typeof payloadObj?.targetId === "string" ? payloadObj.targetId : undefined;
    const sourceActorId =
      typeof payloadObj?.sourceActorId === "string" ? payloadObj.sourceActorId : undefined;
    const combatantId =
      typeof payloadObj?.combatantId === "string" ? payloadObj.combatantId : undefined;
    const actorHidden = Boolean(actorId && hiddenIds.has(actorId));
    const targetHidden = Boolean(targetId && hiddenIds.has(targetId));
    const sourceHidden = Boolean(sourceActorId && hiddenIds.has(sourceActorId));
    const combatantHidden = Boolean(combatantId && hiddenIds.has(combatantId));

    if (event.kind === "combat" && (hiddenIds.size > 0 || hiddenNames.length > 0)) {
      if (actorHidden && (!targetId || targetHidden)) continue;
      // Alvo oculto do viewer nunca deve aparecer como evento separado (impede vazar identidade, tipo e contagem de alvos secretos)
      if (targetHidden) continue;
      if (combatantHidden && !targetId) continue;
      if (eventRollIdsAllHidden(payloadObj, hiddenIds)) continue;

      if (
        !actorId &&
        !targetId &&
        !combatantId &&
        !sourceActorId &&
        eventSummaryMentionsHidden(event.summary, hiddenIds, hiddenNames) &&
        !visibleNamesList.some((name) => event.summary.includes(name))
      ) {
        continue;
      }
    }

    const isSecretDcSummary = Boolean(
      payloadObj?.rollSecretDc ||
        (fogContext?.hideSaveDcFromPlayers &&
          event.kind === "combat" &&
          (payloadObj?.rollSave ||
            /\b(?:CD|Resistência(?:\s+à\s+Magia)?|RM)\s*\d+/i.test(event.summary))),
    );
    const isSensitiveSource = Boolean(
      payloadObj?.rollSourceSensitive || sourceHidden || actorHidden,
    );

    const sanitizedPayload = payloadObj
      ? (sanitizeEventPayloadValueForPlayer(
          structuredClone(payloadObj),
          hiddenIds,
          hiddenNames,
        ) as Record<string, unknown>)
      : undefined;
    if (sanitizedPayload && isSensitiveSource) {
      delete sanitizedPayload.controlAttribution;
      delete sanitizedPayload.sourceActorId;
      if (actorHidden) delete sanitizedPayload.actorId;
    }
    const hasPayloadKeys = sanitizedPayload && Object.keys(sanitizedPayload).length > 0;

    visible.push({
      id: event.id,
      seq: visible.length + 1,
      visibility: event.visibility,
      kind: event.kind,
      summary:
        isSensitiveSource || isSecretDcSummary
          ? `Teste resolvido.${typeof payloadObj?.fallbackNoticePt === "string" ? ` [${payloadObj.fallbackNoticePt}]` : ""}`
          : scrubTextAgainstHidden(event.summary, hiddenIds, hiddenNames),
      ...(hasPayloadKeys ? { payload: sanitizedPayload } : {}),
      createdAt: event.createdAt,
    });
  }
  return visible;
}

/** Only a fully public test-policy snapshot supplies this display hint.
 * Filter against the viewer's ACTUAL projected combatants before serialization.
 * Never rewrite initiative/turnIndex or expose host cursor/anchor. */
function projectSnaPublicTurn<T extends {combat:CombatState;legalActions:CombatAction[];displayCurrentActorId?:string;summonManagedTurn?:boolean}>(encounter:T|null,view:SnaMesaPublicTurnView|undefined):T|null{
 if(!encounter||!view)return encounter;
 const displayId=view.displayActorId&&encounter.combat.combatants.some(c=>c.id===view.displayActorId)?view.displayActorId:undefined;
 return {...encounter,...(displayId?{displayCurrentActorId:displayId}:{}),summonManagedTurn:view.managed,
   legalActions:encounter.legalActions.filter(a=>permitsSnaMesaPublicActionType(a.type,view.managed))};
}

export function projectSessionSnapshot(input: {
  campaignId: string;
  campaignTitle: string;
  privateNotes?: string;
  sessionId: string;
  phase: GmSessionPhase;
  revision: number;
  viewerRole: GmMemberRole;
  r4PlayerPilot?:import("./types").R4PlayerPilotView;
  hideWardPilot?:import("./types").PlayerSessionSnapshot["hideWardPilot"];
  enlargeSelfPilot?:import("./types").PlayerSessionSnapshot["enlargeSelfPilot"];
  r4GmPilot?:import("./types").R4GmPilotView;
  snaPublicTurn?:SnaMesaPublicTurnView;
  snaOwnerPilot?:SnaMesaOwnerPilotView;
  snaGmPilot?:SnaMesaGmPilotView;
  majorCloakPilotAvailable?:boolean;
  alignWeaponPilotAvailable?:boolean;
  viewingAsPlayer?: boolean;
  /** Apenas GM + viewingAsPlayer: simula a visão exata pelos olhos de um herói específico. */
  inspectHeroId?: string | null;
  viewerUserId: string;
  settings: GmCampaignSettings;
  members: Array<{
    userId: string;
    role: GmMemberRole;
    alias: string;
    heroId: string | null;
    heroName: string | null;
    heroLevel: number | null;
    vitals: HeroVitals | null;
    online: boolean;
    presenceState?: GmSessionPresenceState;
    diceStyle?: DiceCustomization | null;
    absencePreference?: GmMemberAbsencePreference;
  }>;
  scene: GmSessionSceneState;
  runId?: string | null;
  run: GmEncounterRunData | null;
  activeRunId?: string | null;
  pcTemporaryControlEnabled?: boolean;
  activePcControlLeases?: readonly GmPcControlLeaseRecord[];
  recentlyReclaimedNotices?: readonly ReclaimedPcControlNotice[];
  peerDelegationEnabled?: boolean;
  activePeerDelegationLeases?: readonly PeerDelegationLeaseRecord[];
  pendingPeerDelegationInvites?: readonly PeerDelegationInviteRecord[];
  sessionParticipation?: readonly GmSessionParticipationRecord[];
  lateArrivalNotices?: readonly GmLateArrivalNotice[];
  publishedEncounters: GmSessionSnapshot["publishedEncounters"];
  customMaps?: GmSessionSnapshot["customMaps"];
  campaignScenes?: GmSessionSnapshot["campaignScenes"];
  campaignCreatures?: GmSessionSnapshot["campaignCreatures"];
  campaignChapters?: GmSessionSnapshot["campaignChapters"];
  campaignHandouts?: GmSessionSnapshot["campaignHandouts"];
  planSnapshot?: GmSessionSnapshot["planSnapshot"];
  includeAmbientCaptions?: boolean;
  artifactsEnabled?: boolean;
  ownedArtifacts?: PlayerSessionSnapshot["ownedArtifacts"];
  artifactRevelations?: PlayerSessionSnapshot["artifactRevelations"];
  myHeroAlignmentExceptions?: VerifiedPrestigeAlignmentException[];
  campaignArtifacts?: GmSessionSnapshot["campaignArtifacts"];
  alignmentExceptions?: GmPrestigeAlignmentExceptionSummary[];
  hiddenOwnArtifactInstanceIds?: ReadonlySet<string>;
  events: readonly GmEventEntry[];
  nowMs: number;
}): GmSessionSnapshot | PlayerSessionSnapshot {
  const effectiveRole: GmMemberRole =
    input.viewerRole === "gm" && input.viewingAsPlayer ? "player" : input.viewerRole;
  const paused = input.phase === "paused";
  const yourMember = input.members.find((m) => m.userId === input.viewerUserId);

  // Apenas o GM em modo "Ver como jogador" pode escolher qual herói inspecionar
  const validPartyHeroIds = new Set<string>([
    ...input.scene.sceneState.party.map((h) => h.id),
    ...(input.run?.combat.combatants.filter((c) => c.team === "party").map((c) => c.id) ?? []),
  ]);
  const allowedInspectHeroId =
    input.viewerRole === "gm" &&
    input.viewingAsPlayer &&
    input.inspectHeroId &&
    validPartyHeroIds.has(input.inspectHeroId)
      ? input.inspectHeroId
      : null;

  const fallbackGmPreviewHeroId =
    input.viewerRole === "gm" && input.viewingAsPlayer && !allowedInspectHeroId
      ? (input.scene.sceneState.party[0]?.id ??
          input.run?.combat.combatants.find((c) => c.team === "party")?.id ??
          null)
      : null;

  const effectiveInspectHeroId = allowedInspectHeroId ?? fallbackGmPreviewHeroId;
  const viewerHeroIds =
    effectiveRole === "player"
      ? effectiveInspectHeroId
        ? [effectiveInspectHeroId]
        : yourMember?.heroId
          ? [yourMember.heroId]
          : []
      : yourMember?.heroId
        ? [yourMember.heroId]
        : [];

  const projectedScene = projectSceneForViewer(
    input.scene,
    effectiveRole,
    viewerHeroIds,
    input.nowMs,
    Boolean(input.includeAmbientCaptions),
    input.hiddenOwnArtifactInstanceIds,
    input.viewerUserId,
  );

  const resolvedRunId = input.runId ?? input.activeRunId ?? undefined;
  const validPeerLeases = (input.activePeerDelegationLeases ?? []).filter((lease) =>
    isPeerDelegationLeaseCurrentlyValid(lease, input.nowMs, resolvedRunId ?? null),
  );
  const validPeerInvites = (input.pendingPeerDelegationInvites ?? []).filter(
    (inv) => inv.status === "pending" && inv.expiresAtMs > input.nowMs,
  );
  const peerLeasesByCombatantId =
    input.peerDelegationEnabled && validPeerLeases.length > 0
      ? new Map(validPeerLeases.map((lease) => [lease.combatantId, lease]))
      : undefined;

  const peerDelegationView =
    input.peerDelegationEnabled !== undefined ||
    validPeerLeases.length > 0 ||
    validPeerInvites.length > 0
      ? {
          featureEnabled: Boolean(input.peerDelegationEnabled),
          pendingInvites: (effectiveRole === "gm"
            ? validPeerInvites
            : validPeerInvites.filter(
                (i) =>
                  i.ownerUserId === input.viewerUserId ||
                  i.recipientUserId === input.viewerUserId,
              )
          ).map(toPublicPeerDelegationInviteView),
          activeLeases: (effectiveRole === "gm"
            ? validPeerLeases
            : validPeerLeases.filter(
                (l) =>
                  l.ownerUserId === input.viewerUserId ||
                  l.recipientUserId === input.viewerUserId,
              )
          ).map(toPublicPeerDelegationLeaseView),
        }
      : undefined;

  const playerEncounterResult =
    effectiveRole === "player" && input.run
      ? projectEncounterRunForPlayer({
          ...(resolvedRunId ? { runId: resolvedRunId } : {}),
          run: input.run,
          viewerUserId: input.viewerUserId,
          viewerHeroIds,
          partyBuilds: input.scene.sceneState.party,
          settings: input.settings,
          paused,
          yourHeroId: effectiveInspectHeroId ?? yourMember?.heroId ?? null,
          ...(peerLeasesByCombatantId ? { peerLeasesByCombatantId } : {}),
        })
      : null;

  let eventFogContext: EventFogContext | undefined;
  if (effectiveRole === "player") {
    const hiddenCombatantIds = new Set<string>([
      ...(playerEncounterResult ? playerEncounterResult.hiddenIds : []),
      ...(input.run?.hiddenUnits ?? []).map((u) => u.unitId),
    ]);
    const visibleSceneNpcIds = new Set(projectedScene.sceneNpcs.map((n) => n.id));
    const hiddenNameSet = new Set<string>();
    for (const npc of input.scene.sceneNpcs ?? []) {
      if (npc.hidden || !visibleSceneNpcIds.has(npc.id)) {
        hiddenCombatantIds.add(npc.id);
        hiddenNameSet.add(npc.name);
      }
    }
    for (const c of input.run?.combat.combatants ?? []) {
      if (hiddenCombatantIds.has(c.id)) hiddenNameSet.add(c.name);
    }
    for (const u of input.run?.hiddenUnits ?? []) {
      if (u.label) hiddenNameSet.add(u.label);
    }
    const visibleCombatantNames = new Set<string>([
      ...(playerEncounterResult
        ? playerEncounterResult.encounter.combat.combatants.map((c) => c.name)
        : []),
      ...projectedScene.sceneNpcs.map((n) => n.name),
      ...projectedScene.party.map((h) => h.name),
    ]);
    eventFogContext = {
      hiddenCombatantIds,
      hiddenCombatantNames: Array.from(hiddenNameSet),
      visibleCombatantNames,
      hideSaveDcFromPlayers: input.settings.hideSaveDcFromPlayers,
    };
  }

  const projectedEvents = projectEventsForViewer(
    input.events,
    effectiveRole,
    input.viewerUserId,
    eventFogContext,
  );

  const publicActiveLeases: PublicPcControlLeaseView[] = (
    input.activePcControlLeases ?? []
  )
    .filter((lease) => lease.status === "active" && lease.expiresAtMs > input.nowMs)
    .map(toPublicPcLeaseView);

  const projectedParticipation: PublicSessionParticipationView[] = (
    input.sessionParticipation ?? []
  ).map((record) =>
    toPublicSessionParticipationView(record, {
      activeRunId: resolvedRunId ?? null,
      includePrivateResources:
        effectiveRole === "gm" || record.ownerUserId === input.viewerUserId,
    }),
  );
  const participationByHeroId = new Map(
    projectedParticipation.map((p) => [p.gmHeroId, p]),
  );

  // Keep both strict effect redaction and private prepared Anyspell/vitals.
  const hiddenUnitIdsForVitals = new Set((input.run?.hiddenUnits ?? []).map((u) => u.unitId));
  const projectedMembers = input.members.map((m) => {
    const includePref = effectiveRole === "gm" || m.userId === input.viewerUserId;
    const includePrivate = includePref || Boolean(effectiveInspectHeroId && m.heroId === effectiveInspectHeroId);
    const clonedVitals = structuredClone(m.vitals);
    if(clonedVitals)for(const effect of clonedVitals.activeEffects??[]){delete effect.enlargeSelfCarryReceipt;delete effect.mesaAlignWeaponCarry;}
    if (clonedVitals && effectiveRole !== "gm") {
      clonedVitals.activeEffects = sanitizeActiveEffectsForViewer(clonedVitals.activeEffects, {
        viewerRole: "player", isOwner: includePrivate, hiddenActorIds: hiddenUnitIdsForVitals,
      });
    }
    if (!includePrivate && clonedVitals) {
      delete clonedVitals.anyspellPreparations;
      delete clonedVitals.tempHpSources;
    }
    const memberParticipation = m.heroId
      ? (participationByHeroId.get(m.heroId) ?? null)
      : null;
    return {
      userId: m.userId,
      role: m.role,
      alias: m.alias,
      heroId: m.heroId,
      heroName: m.heroName,
      heroLevel: m.heroLevel,
      vitals: clonedVitals,
      online: m.online,
      ...(m.presenceState ? { presenceState: m.presenceState } : {}),
      ...(m.heroId ? { participation: memberParticipation } : {}),
      ...(m.diceStyle !== undefined ? { diceStyle: m.diceStyle } : {}),
      ...(includePref && m.absencePreference
        ? { absencePreference: structuredClone(m.absencePreference) }
        : {}),
    };
  });

  if (effectiveRole === "player") {
    const encounter = projectSnaPublicTurn(playerEncounterResult?.encounter??null,input.snaPublicTurn);

    // Offer only the owner's known reference preparations; never preflight hidden threats.
    const purgeActor=encounter?.combat.combatants.find(c=>c.id===encounter.yourHeroId&&c.ownerId===input.viewerUserId);
    const purgeEntries=purgeActor?.preparedEntries?.filter(e=>!e.spent&&e.spellId==="invisibility-purge"&&e.circle===3&&e.progressionId==="cleric"&&!e.domainRestricted&&!e.viaAnyspell&&!e.preparedMetamagic).map(e=>({actorId:purgeActor.id,preparedEntryId:e.entryId}))??[];
    const purgePending=input.run?.purgeRequest?.ownerUserId===input.viewerUserId&&input.run.purgeRequest.revision===input.revision;
    // Public request options depend solely on the owner's own visible source
    // and effect identifiers. Never inspect threats, maps or other actors.
    const enlargeActor=input.run?.combat.combatants.find(c=>c.id===encounter?.yourHeroId&&c.ownerId===input.viewerUserId&&c.kind==="pc");
    const enlargeCanCast=Boolean(enlargeActor?.preparedEntries?.some(e=>e.entryId===ENLARGE_SELF_D1&&!e.spent&&e.domainRestricted&&!e.viaAnyspell&&!e.preparedMetamagic));
    const enlargeCanCancel=Boolean(enlargeActor?.pendingSpellCast?.arcaneEnlargeSelf?.ownerUserId===input.viewerUserId);
    const enlargeDismissIds=enlargeActor?.activeEffects?.filter(e=>validCarryStructure(e,enlargeActor.id)).map(e=>e.id)??[];
    const enlargePending=input.run?.enlargeOwnerRequest?.ownerUserId===input.viewerUserId&&input.run.enlargeOwnerRequest.revision===input.revision;
    const enlargeOwnerPilot=enlargeActor&&(enlargeCanCast||enlargeCanCancel||enlargeDismissIds.length||enlargePending)?
      {actorId:enlargeActor.id,canRequestCast:enlargeCanCast,canRequestCancel:enlargeCanCancel,dismissEffectIds:enlargeDismissIds,requestPending:Boolean(enlargePending)}:undefined;
    return {
      campaignId: input.campaignId,
      campaignTitle: input.campaignTitle,
      sessionId: input.sessionId,
      phase: input.phase,
      revision: input.revision,
      viewerRole: "player",
      ...(input.viewerRole==="player"&&input.r4PlayerPilot?{r4Pilot:input.r4PlayerPilot}:{}),
      ...(input.viewerRole==="player"&&input.snaOwnerPilot?{snaPilot:input.snaOwnerPilot}:{}),
      ...(input.viewerRole==="player"&&input.phase==="combat"&&(purgeEntries.length||purgePending)?{purgePilot:{entries:purgeEntries,pending:Boolean(purgePending)}}:{}),
      ...(input.viewerRole==="player"&&input.hideWardPilot?{hideWardPilot:input.hideWardPilot}:{}),
      ...(input.viewerRole==="player"&&input.phase==="combat"&&enlargeOwnerPilot?{enlargeOwnerPilot}:{}),
      ...(input.viewerRole==="player"&&input.enlargeSelfPilot?{enlargeSelfPilot:input.enlargeSelfPilot}:{}),
      viewingAsPlayer: Boolean(input.viewingAsPlayer),
      ...(input.viewingAsPlayer ? { viewingAsHeroId: effectiveInspectHeroId } : {}),
      you: input.viewerUserId,
      ...(input.artifactsEnabled !== undefined ? { artifactsEnabled: input.artifactsEnabled } : {}),
      ...(input.pcTemporaryControlEnabled !== undefined
        ? { pcTemporaryControlEnabled: input.pcTemporaryControlEnabled }
        : {}),
      activePcControlLeases: publicActiveLeases,
      ...(peerDelegationView ? { peerDelegation: peerDelegationView } : {}),
      ...(projectedParticipation.length > 0
        ? { sessionParticipation: projectedParticipation }
        : {}),
      ...(input.recentlyReclaimedNotices && input.recentlyReclaimedNotices.length > 0
        ? { recentlyReclaimedNotices: structuredClone([...input.recentlyReclaimedNotices]) }
        : {}),
      ...(input.ownedArtifacts ? { ownedArtifacts: structuredClone(input.ownedArtifacts) } : {}),
      ...(input.artifactRevelations
        ? { artifactRevelations: structuredClone(input.artifactRevelations) }
        : {}),
      ...(input.myHeroAlignmentExceptions && input.myHeroAlignmentExceptions.length > 0
        ? { myHeroAlignmentExceptions: structuredClone(input.myHeroAlignmentExceptions) }
        : {}),
      settings: stripServerManagedCampaignSettings(input.settings),
      members: projectedMembers,
      scene: projectedScene,
      events: projectedEvents,
      serverNowMs: input.nowMs,
      encounter,
    };
  }

  const membersByUserId = new Map(
    input.members.map((m) => [
      m.userId,
      {
        userId: m.userId,
        status: "active" as const,
        presenceState: m.presenceState ?? (m.online ? "online" : "indeterminate"),
        absencePreference: normalizeMemberAbsencePreference(m.absencePreference),
      },
    ]),
  );
  const activeLeasesByCombatantId = new Map(
    (input.activePcControlLeases ?? []).map((l) => [l.combatantId, l]),
  );
  const pcControlContext: PcControlProjectionContext | undefined =
    input.run && input.activeRunId
      ? {
          featureEnabled: Boolean(input.pcTemporaryControlEnabled),
          campaignId: input.campaignId,
          sessionId: input.sessionId,
          sessionPhase: input.phase,
          encounterRunId: input.activeRunId,
          nowMs: input.nowMs,
          campaignAbsencePolicy: normalizeCampaignAbsencePolicy(
            input.settings.absenceControlPolicy,
          ),
          membersByUserId,
          activeLeasesByCombatantId,
        }
      : undefined;

  const gmEncounter = input.run
    ? projectEncounterRunForGm({
        ...(resolvedRunId ? { runId: resolvedRunId } : {}),
        run: input.run,
        viewerUserId: input.viewerUserId,
        paused,
        pcControl: pcControlContext,
      })
    : null;

  return {
    campaignId: input.campaignId,
    campaignTitle: input.campaignTitle,
    privateNotes: input.privateNotes,
    sessionId: input.sessionId,
    phase: input.phase,
    revision: input.revision,
    viewerRole: "gm",
    ...(input.r4GmPilot?{r4Pilot:input.r4GmPilot}:{}),
    ...(input.snaGmPilot?{snaPilot:input.snaGmPilot}:{}),
    ...(input.run?.enlargeOwnerRequest?.revision===input.revision?{enlargeOwnerRequest:{requestId:input.run.enlargeOwnerRequest.requestId,
      actorName:input.run.combat.combatants.find(c=>c.id===input.run!.enlargeOwnerRequest!.actorId)?.name??"Herói",
      operation:input.run.enlargeOwnerRequest.operation}}:{}),
    ...(input.majorCloakPilotAvailable?{majorCloakPilotAvailable:true}:{}),
    ...(input.alignWeaponPilotAvailable?{alignWeaponPilotAvailable:true}:{}),
    ...(input.run?.purgeRequest?.revision===input.revision ?{purgeRequest:{requestId:input.run.purgeRequest.requestId,actorName:input.run.combat.combatants.find(c=>c.id===input.run!.purgeRequest!.actorId)?.name??"Herói",preparedEntryId:input.run.purgeRequest.preparedEntryId}}:{}),
    viewingAsPlayer: false,
    you: input.viewerUserId,
    ...(input.artifactsEnabled !== undefined ? { artifactsEnabled: input.artifactsEnabled } : {}),
    ...(input.pcTemporaryControlEnabled !== undefined
      ? { pcTemporaryControlEnabled: input.pcTemporaryControlEnabled }
      : {}),
    activePcControlLeases: publicActiveLeases,
    ...(peerDelegationView ? { peerDelegation: peerDelegationView } : {}),
    ...(projectedParticipation.length > 0
      ? { sessionParticipation: projectedParticipation }
      : {}),
    ...(input.lateArrivalNotices && input.lateArrivalNotices.length > 0
      ? { lateArrivalNotices: structuredClone([...input.lateArrivalNotices]) }
      : {}),
    settings: stripServerManagedCampaignSettings(input.settings),
    members: projectedMembers,
    scene: projectedScene,
    events: projectedEvents,
    serverNowMs: input.nowMs,
    publishedEncounters: structuredClone(input.publishedEncounters),
    ...(input.customMaps ? { customMaps: structuredClone(input.customMaps) } : {}),
    ...(input.campaignScenes ? { campaignScenes: structuredClone(input.campaignScenes) } : {}),
    ...(input.campaignCreatures
      ? { campaignCreatures: structuredClone(input.campaignCreatures) }
      : {}),
    ...(input.campaignChapters
      ? { campaignChapters: structuredClone(input.campaignChapters) }
      : {}),
    ...(input.campaignHandouts
      ? { campaignHandouts: structuredClone(input.campaignHandouts) }
      : {}),
    ...(input.planSnapshot ? { planSnapshot: structuredClone(input.planSnapshot) } : {}),
    ...(input.campaignArtifacts
      ? { campaignArtifacts: structuredClone(input.campaignArtifacts) }
      : {}),
    ...(input.alignmentExceptions
      ? { alignmentExceptions: structuredClone(input.alignmentExceptions) }
      : {}),
    encounter: projectSnaPublicTurn(gmEncounter,input.snaPublicTurn),
  };
}
