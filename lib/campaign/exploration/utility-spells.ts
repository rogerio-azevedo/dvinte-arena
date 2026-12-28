import { combatantFromBuild, findSkillLine, summarizeBuild } from "@/lib/game/build-character";
import { advanceHeroVitalsGameTime, initialHeroVitals } from "@/lib/game/gm-campaign/engine";
import { abilityModifier } from "@/lib/rules/character";
import { effectiveSpellCasterLevel } from "@/lib/rules/combat/spell-cast-metrics";
import { canAct, hasCondition } from "@/lib/rules/conditions";
import { createRng, rollD20 } from "@/lib/rules/dice";
import { EFFECT_ROUND_SECONDS } from "@/lib/rules/effect-duration";
import {
  DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
  formatFallbackNoticePt,
} from "@/lib/rules/interactive-rolls";
import { canonicalizeSpellId } from "@/lib/rules/spells/runtime-contract";
import {
  R1_UTILITY_SPELLS,
  buildR1IdempotencyKey,
  createAuthoritativeRollOutcome,
  createAuthoritativeSlotDebitLedger,
  createHostConfirmedCastOrigin,
  createServerAuthorizedDetectMagicSlice,
  createServerAuthorizedInscription,
  createServerAuthorizedPoisonTarget,
  type DetectPoisonResult,
  dispatchR1UtilityProposal,
  type DetectMagicAuthorizedCandidate,
  type DetectMagicResult,
  type PurifyFoodResult,
  type PurifyFoodTargetInput,
  type R1AuthoritativeClock,
  type R1CasterContext,
  type R1HostConfirmedMetamagicFeat,
  type R1RollRequest,
  type R1ViewerRole,
  type ReadMagicActiveState,
  type ReadMagicEvaluateResult,
  type ReadMagicPlayerView,
  type ReadMagicStartResult,
} from "@/lib/rules/spells/r1-utility";
import type { CharacterBuild, CombatPreparedSpellEntry, HeroVitals, Position3D } from "@/lib/rules/types";
import {
  JOURNEY_RESOURCES_VERSION,
  RECENT_CASTING_WINDOW_SECONDS,
  advanceJourneyClock,
  appendLedgerEntry,
  applyStoryHeroVitalsToCombatant,
  canHeroActConsciously,
  clearAuthoritativePrepWindows,
  createInitialJourneyResources,
} from "../journey-resources";
import { canPreparePartyOutOfCombat } from "../out-of-combat";
import type { CampaignSaveV1 } from "../types";
import {settleStoryJourneySacrifice} from "../sanctified-clock/story-host";
import { deriveCampaignSeed, getCurrentExplorationLocation, hashExplorationSeed } from "./resolve";
import { EXPLORATION_VERSION, type CampaignExplorationState } from "./types";
import {
  getExplorationUtilitySceneProfile,
  heroHasReadMagicPrismFocus,
  isAuthorizedSceneSupplyTarget,
  listHeroOwnedPurifySupplies,
  listHeroOwnedScrollInscriptions,
  makeExplorationLocationKey,
} from "./utility-spells-catalog";
import {
  EXPLORATION_UTILITY_VERSION,
  type ContaminatedOwnSupplyRecord,
  type ExplorationSceneInscriptionSpec,
  type ExplorationSceneSupplySpec,
  type ExplorationUtilityJournalEntry,
  type ExplorationUtilityManualAdjudicationRecord,
  type ExplorationUtilityPendingRoll,
  type ExplorationUtilityPreparedOption,
  type ExplorationUtilitySceneProfile,
  type ExplorationUtilitySpellId,
  type ExplorationUtilityState,
  type PersistedDetectMagicSession,
  type PersistedPurifyLedger,
  type ProjectedExplorationUtilityView,
  type PurifiedSupplyRecord,
  type PurifiedSupplyScope,
} from "./utility-spells-types";

const MAX_SETTLED_UTILITY_KEYS = 160;
const MAX_UTILITY_JOURNAL_ENTRIES = 60;
const MAX_UTILITY_RESOLVED_ROLLS = 32;
const MAX_MANUAL_ADJUDICATIONS = 24;

const HOST_METAMAGIC_FEATS = new Set<R1HostConfirmedMetamagicFeat>([
  "silent-spell",
  "still-spell",
  "extend-spell",
  "heighten-spell",
  "widen-spell",
]);

function nowIso(timestamp?: string): string {
  return timestamp ?? new Date().toISOString();
}

export function createInitialExplorationUtilityState(): ExplorationUtilityState {
  return {
    version: EXPLORATION_UTILITY_VERSION,
    actionSeq: 0,
    settledCommandKeys: [],
    activeDetectMagicByHero: {},
    activeReadMagicByHero: {},
    knownInscriptionsByHero: {},
    purifyLedgersByCastId: {},
    purifiedTargetsByKey: {},
    pendingRolls: [],
    resolvedRolls: [],
    manualAdjudications: [],
    journal: [],
    lastReadMagicAuditByHero: {},
    lastReadMagicViewByHero: {},
  };
}

function ensureExplorationWithUtility(save: CampaignSaveV1): {
  exploration: CampaignExplorationState;
  utility: ExplorationUtilityState;
} {
  const exploration: CampaignExplorationState = save.exploration
    ? structuredClone(save.exploration)
    : {
        version: EXPLORATION_VERSION,
        campaignSeed: deriveCampaignSeed(save),
        targets: {},
      };
  const utility: ExplorationUtilityState = exploration.utilitySpells
    ? structuredClone(exploration.utilitySpells)
    : createInitialExplorationUtilityState();
  exploration.utilitySpells = utility;
  return { exploration, utility };
}

function getJourneyEventsForLocation(save: CampaignSaveV1, chapterId: string): ReadonlySet<string> {
  return new Set(save.journeys?.[chapterId]?.events ?? []);
}

function resolveCurrentSceneProfile(save: CampaignSaveV1): {
  locationKey: string | null;
  profile: ExplorationUtilitySceneProfile | null;
  events: ReadonlySet<string>;
} {
  const loc = getCurrentExplorationLocation(save);
  if (!loc) return { locationKey: null, profile: null, events: new Set() };
  const locationKey = makeExplorationLocationKey(loc.chapterId, loc.stageId);
  return {
    locationKey,
    profile: getExplorationUtilitySceneProfile(loc.chapterId, loc.stageId),
    events: getJourneyEventsForLocation(save, loc.chapterId),
  };
}

function readOfficialAuthoritativeClock(save: CampaignSaveV1): R1AuthoritativeClock | null {
  if (!save.journeyClock) return null;
  return {
    gameSeconds: save.journeyClock.elapsedSeconds,
    clockSource: "journey-clock",
    clockRevision: save.revision,
  };
}

/**
 * Resolve a origem espacial EXCLUSIVAMENTE a partir de fontes autoritativas do host:
 * 1. Posição canônica do herói no acampamento jogável (`activeCamp.placements[heroId]`),
 * 2. Posição canônica do herói na exploração pós-combate (`postCombat.active` + `activeCombat.combatants`),
 * 3. Default espacial explícito do perfil server-side da cena (`profile.defaultCasterPosition`).
 * Sem modelo espacial nem posição canônica de ator, retorna `null` (exige fluxo manual/adjudicação).
 * Jamais aceita coordenadas enviadas pelo cliente.
 */
function resolveHostAuthoritativeCasterOrigin(
  save: CampaignSaveV1,
  heroId: string,
  profile: ExplorationUtilitySceneProfile | null,
): { origin: Position3D; source: "camp-placement" | "post-combat-actor" | "scene-default" } | null {
  const campPos = save.activeCamp?.placements[heroId]?.position;
  if (campPos) {
    return {
      origin: { x: campPos.x, y: campPos.y, elevationFeet: 0 },
      source: "camp-placement",
    };
  }
  if (save.postCombat?.active && save.activeCombat) {
    const unit = save.activeCombat.combatants.find((c) => c.id === heroId);
    if (unit) {
      return {
        origin: {
          x: unit.position.x,
          y: unit.position.y,
          elevationFeet: unit.flight?.elevationFeet ?? 0,
        },
        source: "post-combat-actor",
      };
    }
  }
  if (profile?.defaultCasterPosition) {
    return {
      origin: { ...profile.defaultCasterPosition },
      source: "scene-default",
    };
  }
  return null;
}

function rejectForgedClientCoordinates(cmd: Record<string, unknown>): void {
  for (const forbidden of ["position", "origin", "casterPosition", "x", "y", "elevationFeet"]) {
    if (Object.prototype.hasOwnProperty.call(cmd, forbidden) && cmd[forbidden] !== undefined) {
      throw new Error(
        "Origem espacial controlada exclusivamente pelo host; coordenadas enviadas pelo cliente foram recusadas.",
      );
    }
  }
}

function isPrivateSupplyKeyOrRecord(
  key: string,
  rec: Pick<PurifiedSupplyRecord, "targetId" | "scope">,
): boolean {
  if (rec.scope === "private-own-inventory") return true;
  if (rec.targetId.startsWith("own-supply:") || rec.targetId.startsWith("own-bag-supply:")) {
    return true;
  }
  return key.includes("::own-supply:") || key.includes("::own-bag-supply:");
}

function getHeroContaminatedOwnSuppliesMap(
  utility: ExplorationUtilityState | undefined,
  heroId: string,
): Record<string, ContaminatedOwnSupplyRecord> {
  const out: Record<string, ContaminatedOwnSupplyRecord> = {};
  for (const rec of Object.values(utility?.contaminatedOwnSuppliesByKey ?? {})) {
    if (rec.ownerHeroId === heroId && rec.contaminations.length > 0) {
      out[rec.targetId] = rec;
    }
  }
  return out;
}

export interface ExplorationUtilityGateResult {
  allowed: boolean;
  code?: "phase-blocked" | "missing-journey-clock" | "hero-not-found" | "hero-incapacitated";
  reasonPt?: string;
}

/**
 * Gate autoritativo OOC / Acampamento / Exploração:
 * exige fora de combate ativo, sem ameaça noturna/armadilha pendente, relógio oficial da Jornada
 * presente (jamais simula cronômetro) e herói consciente/capaz de agir.
 */
export function canUseExplorationUtilitySpells(
  save: CampaignSaveV1,
  heroId: string,
): ExplorationUtilityGateResult {
  if (!canPreparePartyOutOfCombat(save)) {
    return {
      allowed: false,
      code: "phase-blocked",
      reasonPt:
        "Magias utilitárias de exploração só podem ser usadas fora de combate ativo e sem rolagens de armadilha/ameaça pendentes.",
    };
  }
  if (!save.journeyClock) {
    return {
      allowed: false,
      code: "missing-journey-clock",
      reasonPt:
        "Relógio oficial da Jornada ausente neste save; a resolução automática exige relógio autoritativo (use fluxo manual/GM).",
    };
  }
  const hero = save.party.find((member) => member.id === heroId);
  if (!hero) {
    return {
      allowed: false,
      code: "hero-not-found",
      reasonPt: "Herói não encontrado no grupo.",
    };
  }
  const vitals = save.partyVitals?.[hero.id];
  if (!canHeroActConsciously(hero, vitals)) {
    return {
      allowed: false,
      code: "hero-incapacitated",
      reasonPt: `${hero.name} está incapacitado ou inconsciente e não pode conjurar agora.`,
    };
  }
  return { allowed: true };
}

interface ResolvedStorySpellSlotSource {
  casterContext: R1CasterContext;
  debit:
    | { kind: "prepared"; entryId: string; progressionId: string; circle: number; tradition: "arcane" | "divine" }
    | { kind: "spontaneous"; progressionId: string; circle: number; tradition: "arcane" | "divine" };
}

function buildStoryCasterContext(params: {
  save: CampaignSaveV1;
  hero: CharacterBuild;
  spellId: ExplorationUtilitySpellId;
  hostRevision: number;
  preparedEntryId?: string;
  position?: Position3D;
  allowContinuationWithoutSlot?: {
    preparedOccurrenceId: string;
    casterClassList: string;
    preparedCircle: number;
  };
}): { ok: true; resolved: ResolvedStorySpellSlotSource } | { ok: false; reasonPt: string } {
  const { save, hero, spellId, hostRevision } = params;
  const spec = R1_UTILITY_SPELLS[spellId];
  const vitals = save.partyVitals?.[hero.id];
  const unit = combatantFromBuild(hero, { x: 2, y: 2 });
  applyStoryHeroVitalsToCombatant(unit, vitals, {
    journeyResourcesVersion: save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
  });
  unit.flatFooted = false;
  unit.conditions = unit.conditions.filter((c) => c !== "flat-footed");

  const summary = summarizeBuild(hero);
  const spellcraftLine = findSkillLine(summary.skills, "spellcraft");
  const spellcraftRanks = Math.max(0, Math.floor(spellcraftLine?.ranks ?? hero.skillRanks?.spellcraft ?? 0));
  const spellcraftBonus = spellcraftLine?.total ?? abilityModifier(summary.scores.int);
  const spellcraftModifiers =
    spellcraftLine?.parts && spellcraftLine.parts.length > 0
      ? spellcraftLine.parts.map((p) => ({ ...p }))
      : [{ label: "Identificar Magia", value: spellcraftBonus }];

  const inWildShape = unit.activeTransformation?.sourceKind === "wild-shape";
  const hasNaturalSpell = hero.feats.includes("natural-spell");
  const isIncapacitated = !canAct(unit) || hasCondition(unit, "sleeping") || unit.hp <= 0;
  const inAntimagicField = Boolean(
    unit.activeEffects?.some((e) => (e.antimagicFieldRadiusFeet ?? 0) > 0),
  );
  const canSpeak = !(
    unit.activeEffects?.some((e) => e.effectSpecId === "spell:silence") ||
    hasCondition(unit, "paralyzed") ||
    hasCondition(unit, "petrified") ||
    hasCondition(unit, "helpless")
  );
  const canGesture =
    !hasCondition(unit, "paralyzed") &&
    !hasCondition(unit, "petrified") &&
    !hasCondition(unit, "helpless");
  const knownInscriptionIds = save.exploration?.utilitySpells?.knownInscriptionsByHero[hero.id] ?? [];
  const hasPrismFocus = heroHasReadMagicPrismFocus(hero);

  const pickProgression = (listId: string) =>
    unit.casterProgressions?.find((p) => p.listId === listId);

  const abilityModForList = (listId: string): number => {
    const prog = pickProgression(listId);
    const ab =
      prog?.spellAbility ??
      (listId === "wizard" || listId === "assassin"
        ? "int"
        : listId === "sorcerer" || listId === "bard"
          ? "cha"
          : "wis");
    return abilityModifier(summary.scores[ab]);
  };
  const wisdomCheckBonus = abilityModifier(summary.scores.wis);

  // Caso de continuação autoritativa (ledger já debitado)
  if (params.allowContinuationWithoutSlot) {
    const cont = params.allowContinuationWithoutSlot;
    const prog = pickProgression(cont.casterClassList);
    const cl = Math.max(1, prog?.casterLevel ?? unit.casterLevel ?? hero.level);
    const castingOrigin = prog?.casting === "spontaneous" ? "spontaneous" : "prepared";
    const requiredCircle = spec.levelsByList[cont.casterClassList];
    const hostConfirmedOrigin =
      requiredCircle !== undefined && cont.preparedCircle > requiredCircle
        ? createHostConfirmedCastOrigin({
            casterId: hero.id,
            preparedOccurrenceId: cont.preparedOccurrenceId,
            spellId,
            casterClassList: cont.casterClassList,
            castingOrigin,
            slotKind: "normal",
            effectiveCircle: cont.preparedCircle,
            higherSlotConfirmed: true,
            hostRevision,
          })
        : undefined;
    return {
      ok: true,
      resolved: {
        casterContext: {
          casterId: hero.id,
          casterName: hero.name,
          casterClassList: cont.casterClassList,
          castingOrigin,
          casterLevel: cl,
          spellcastingAbilityMod: abilityModForList(cont.casterClassList),
          preparedOccurrenceId: cont.preparedOccurrenceId,
          preparedSpellId: spellId,
          preparedCircle: cont.preparedCircle,
          isDomainSlot: false,
          ...(hostConfirmedOrigin ? { hostConfirmedOrigin } : {}),
          hasSpellSlotAvailable: false,
          isIncapacitated,
          inAntimagicField,
          components: {
            canSpeak,
            canGesture,
            hasCrystalOrMineralPrismFocus: hasPrismFocus,
            inWildShape,
            hasNaturalSpell,
          },
          skills: {
            spellcraftRanks,
            spellcraftBonus,
            spellcraftModifiers,
            wisdomCheckBonus,
          },
          knownInscriptionIds,
          position: params.position,
        },
        debit: {
          kind: castingOrigin === "prepared" ? "prepared" : "spontaneous",
          entryId: cont.preparedOccurrenceId,
          progressionId: cont.casterClassList,
          circle: cont.preparedCircle,
          tradition: prog?.caster ?? "divine",
        },
      },
    };
  }

  // 1) Conjuradores preparados: inspecionar ocorrências reais não gastas (`unit.preparedEntries`)
  const allEntries = unit.preparedEntries ?? [];
  const matchingEntries = allEntries.filter(
    (entry) => canonicalizeSpellId(entry.spellId) === spellId && !entry.spent,
  );

  let selectedEntry: CombatPreparedSpellEntry | undefined;
  if (params.preparedEntryId) {
    selectedEntry = matchingEntries.find((e) => e.entryId === params.preparedEntryId);
    if (!selectedEntry) {
      const spentMatch = allEntries.find(
        (e) => e.entryId === params.preparedEntryId && canonicalizeSpellId(e.spellId) === spellId,
      );
      return {
        ok: false,
        reasonPt: spentMatch?.spent
          ? `A ocorrência preparada "${params.preparedEntryId}" já foi gasta desde o último descanso.`
          : `Ocorrência preparada "${params.preparedEntryId}" não encontrada para ${spec.namePt}.`,
      };
    }
  } else {
    selectedEntry = matchingEntries[0];
  }

  if (selectedEntry) {
    const listId = selectedEntry.progressionId;
    const prog = pickProgression(listId);
    const cl = Math.max(1, prog?.casterLevel ?? unit.casterLevel ?? hero.level);
    const requiredCircle = spec.levelsByList[listId];
    const metamagicFeats: R1HostConfirmedMetamagicFeat[] = [];
    if (
      selectedEntry.preparedMetamagic &&
      HOST_METAMAGIC_FEATS.has(selectedEntry.preparedMetamagic.featId as R1HostConfirmedMetamagicFeat)
    ) {
      metamagicFeats.push(selectedEntry.preparedMetamagic.featId as R1HostConfirmedMetamagicFeat);
    }

    let hostConfirmedOrigin = undefined;
    if (requiredCircle !== undefined && selectedEntry.circle > requiredCircle && !selectedEntry.domainRestricted) {
      hostConfirmedOrigin = createHostConfirmedCastOrigin({
        casterId: hero.id,
        preparedOccurrenceId: selectedEntry.entryId,
        spellId,
        casterClassList: listId,
        castingOrigin: "prepared",
        slotKind: "normal",
        effectiveCircle: selectedEntry.circle,
        ...(metamagicFeats.length > 0
          ? {
              metamagicFeats,
              metamagicLevelAdjustment: selectedEntry.circle - requiredCircle,
            }
          : { higherSlotConfirmed: true }),
        hostRevision,
      });
    }

    return {
      ok: true,
      resolved: {
        casterContext: {
          casterId: hero.id,
          casterName: hero.name,
          casterClassList: listId,
          castingOrigin: "prepared",
          casterLevel: cl,
          spellcastingAbilityMod: abilityModForList(listId),
          preparedOccurrenceId: selectedEntry.entryId,
          preparedSpellId: spellId,
          preparedCircle: selectedEntry.circle,
          isDomainSlot: Boolean(selectedEntry.domainRestricted),
          ...(metamagicFeats.length > 0 ? { metamagicFeats } : {}),
          ...(hostConfirmedOrigin ? { hostConfirmedOrigin } : {}),
          hasSpellSlotAvailable: !selectedEntry.spent,
          isIncapacitated,
          inAntimagicField,
          components: {
            canSpeak,
            canGesture,
            hasCrystalOrMineralPrismFocus: hasPrismFocus,
            inWildShape,
            hasNaturalSpell,
          },
          skills: {
            spellcraftRanks,
            spellcraftBonus,
            spellcraftModifiers,
            wisdomCheckBonus,
          },
          knownInscriptionIds,
          position: params.position,
        },
        debit: {
          kind: "prepared",
          entryId: selectedEntry.entryId,
          progressionId: listId,
          circle: selectedEntry.circle,
          tradition: prog?.caster ?? "divine",
        },
      },
    };
  }

  // 2) Conjuradores espontâneos: exige magia realmente conhecida na ficha + slot livre do círculo exato
  const spontProg = (unit.casterProgressions ?? []).find(
    (p) =>
      p.casting === "spontaneous" &&
      Object.prototype.hasOwnProperty.call(spec.levelsByList, p.listId),
  );
  if (spontProg) {
    const requiredCircle = spec.levelsByList[spontProg.listId]!;
    const knownList = [
      ...(hero.grimoire?.knownSpells ?? []),
      ...(hero.spells ?? []),
    ].map(canonicalizeSpellId);
    if (!knownList.includes(spellId)) {
      return {
        ok: false,
        reasonPt: `${hero.name} não conhece ${spec.namePt} na lista ${spontProg.listId}.`,
      };
    }
    const slotState = unit.spellSlots?.find((s) => s.level === requiredCircle);
    if (!slotState || slotState.remaining <= 0) {
      return {
        ok: false,
        reasonPt: `Sem espaços livres de ${requiredCircle}º círculo para conjurar ${spec.namePt}.`,
      };
    }
    const occId = `spont:${hero.id}:${spontProg.listId}:${requiredCircle}:${spellId}:${save.revision}`;
    return {
      ok: true,
      resolved: {
        casterContext: {
          casterId: hero.id,
          casterName: hero.name,
          casterClassList: spontProg.listId,
          castingOrigin: "spontaneous",
          casterLevel: Math.max(1, spontProg.casterLevel),
          spellcastingAbilityMod: abilityModForList(spontProg.listId),
          preparedOccurrenceId: occId,
          preparedSpellId: spellId,
          preparedCircle: requiredCircle,
          isDomainSlot: false,
          hasSpellSlotAvailable: true,
          isIncapacitated,
          inAntimagicField,
          components: {
            canSpeak,
            canGesture,
            hasCrystalOrMineralPrismFocus: hasPrismFocus,
            inWildShape,
            hasNaturalSpell,
          },
          skills: {
            spellcraftRanks,
            spellcraftBonus,
            spellcraftModifiers,
            wisdomCheckBonus,
          },
          knownInscriptionIds,
          position: params.position,
        },
        debit: {
          kind: "spontaneous",
          progressionId: spontProg.listId,
          circle: requiredCircle,
          tradition: spontProg.caster,
        },
      },
    };
  }

  return {
    ok: false,
    reasonPt: `${hero.name} não tem ${spec.namePt} preparada nem disponível para conjuração.`,
  };
}

function buildSealedDetectMagicSliceFromScene(params: {
  profile: ExplorationUtilitySceneProfile | null;
  events: ReadonlySet<string>;
  contextVersion: number;
  hostRevision: number;
}): ReturnType<typeof createServerAuthorizedDetectMagicSlice> {
  const candidates: DetectMagicAuthorizedCandidate[] = (params.profile?.auras ?? []).map((aura) => {
    const unlocked = !aura.unlockEventId || params.events.has(aura.unlockEventId);
    const accessScope = unlocked ? aura.accessScope : "gm-secret-concealed";
    return {
      candidateId: aura.candidateId,
      accessScope,
      position: aura.position,
      hasLineOfEffect: aura.hasLineOfEffect,
      inLineOfSight: aura.inLineOfSight,
      suppressedByAntimagic: aura.suppressedByAntimagic,
      barriers: aura.barriers,
      authorizedLocationLabelPt: aura.authorizedLocationLabelPt,
      source: aura.source,
    };
  });

  return createServerAuthorizedDetectMagicSlice({
    contextVersion: params.contextVersion,
    hostRevision: params.hostRevision,
    spatialMode: "grid-cone",
    areaHasMagicDistortion: params.profile?.areaHasMagicDistortion,
    distortionNotePt: params.profile?.distortionNotePt,
    candidates,
  });
}

function commitAtomicUtilityTransition(params: {
  save: CampaignSaveV1;
  exploration: CampaignExplorationState;
  hero: CharacterBuild;
  spellId: ExplorationUtilitySpellId;
  debit?: ResolvedStorySpellSlotSource["debit"];
  slotCostDelta: 0 | 1;
  elapsedDeltaSeconds: number;
  ledgerSummaryPt: string;
  commandKey: string;
  timestamp: string;
}): CampaignSaveV1 {
  const { save, exploration, hero, spellId, debit, slotCostDelta, elapsedDeltaSeconds, timestamp } = params;
  const baseClock = save.journeyClock!;
  const nextClock =
    elapsedDeltaSeconds > 0 ? advanceJourneyClock(baseClock, elapsedDeltaSeconds) : baseClock;
  const baseResources = save.journeyResources ?? createInitialJourneyResources();

  const nextVitalsMap: Record<string, HeroVitals> = save.partyVitals
    ? structuredClone(save.partyVitals)
    : {};

  const runKey = `r1-util:${params.commandKey}:${baseResources.actionSeq + 1}`;
  const tickMemberIds=save.party.filter(m=>(nextVitalsMap[m.id]?.activeEffects?.length??0)>0).map(m=>m.id);
  const sacrifice=elapsedDeltaSeconds>0
    ? settleStoryJourneySacrifice(save,elapsedDeltaSeconds,timestamp,runKey,tickMemberIds)
    : null;
  if(sacrifice)Object.assign(nextVitalsMap,sacrifice.vitals);
  // Avança efeitos ativos existentes de todo o grupo no relógio narrativo real
  if (elapsedDeltaSeconds > 0 && !sacrifice) {
    for (const member of save.party) {
      const prev = nextVitalsMap[member.id];
      if (prev && prev.activeEffects && prev.activeEffects.length > 0) {
        nextVitalsMap[member.id] = advanceHeroVitalsGameTime(prev, elapsedDeltaSeconds, timestamp, {
          heroLevel: member.level,
        });
      }
    }
  }

  let nextPrepByHero = baseResources.prepByHero;
  const nextRecentCasts = [...baseResources.recentCasts];

  if (slotCostDelta === 1 && debit) {
    const prevHeroVitals = nextVitalsMap[hero.id]
      ? structuredClone(nextVitalsMap[hero.id]!)
      : initialHeroVitals(hero, timestamp);

    if (debit.kind === "prepared") {
      const spent = new Set(prevHeroVitals.spentPreparedEntryIds ?? []);
      spent.add(debit.entryId);
      prevHeroVitals.spentPreparedEntryIds = [...spent];
    } else {
      const spentSpont = { ...(prevHeroVitals.spentSpontaneousSlots ?? {}) };
      const key = String(debit.circle);
      spentSpont[key] = (spentSpont[key] ?? 0) + 1;
      prevHeroVitals.spentSpontaneousSlots = spentSpont;
    }
    prevHeroVitals.updatedAt = timestamp;
    nextVitalsMap[hero.id] = prevHeroVitals;

    nextPrepByHero = clearAuthoritativePrepWindows(nextPrepByHero, {
      heroId: hero.id,
      tradition: debit.tradition,
    });
    nextRecentCasts.push({
      heroId: hero.id,
      castAtSeconds: nextClock.elapsedSeconds,
      circle: debit.circle,
      progressionId: debit.progressionId,
      ...(debit.kind === "prepared" ? { entryId: debit.entryId } : {}),
      spellId,
    });
  }

  const cutoff = Math.max(0, nextClock.elapsedSeconds - RECENT_CASTING_WINDOW_SECONDS * 2);
  const withSacrifice=(sacrifice?.events??[]).reduce(
    (state,event)=>appendLedgerEntry(state,{...event,kind:"out-of-combat"}),baseResources);
  const nextResources = appendLedgerEntry(
    {
      ...withSacrifice,
      prepByHero: nextPrepByHero,
      recentCasts: nextRecentCasts.filter((c) => c.castAtSeconds >= cutoff),
    },
    {
      key: runKey,
      atSeconds: nextClock.elapsedSeconds,
      kind: "out-of-combat",
      summaryPt: params.ledgerSummaryPt,
    },
  );

  const utility = exploration.utilitySpells!;
  utility.actionSeq += 1;
  utility.settledCommandKeys = [...utility.settledCommandKeys, params.commandKey].slice(
    -MAX_SETTLED_UTILITY_KEYS,
  );

  return {
    ...save,
    journeyResourcesVersion: save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
    journeyClock: nextClock,
    journeyResources: nextResources,
    partyVitals: nextVitalsMap,
    exploration,
    revision: save.revision + 1,
    updatedAt: timestamp,
  };
}

function enqueueUtilityPendingRolls(params: {
  utility: ExplorationUtilityState;
  campaignSeed: number;
  locationKey: string;
  ownerUserId?: string;
  rollRequests: readonly R1RollRequest[];
  nowMs: number;
  frozenRound3SnapshotId?: string;
  forcePrivateVisibility?: boolean;
}): ExplorationUtilityPendingRoll[] {
  const created: ExplorationUtilityPendingRoll[] = [];
  for (const req of params.rollRequests) {
    const alreadyExists =
      params.utility.pendingRolls.some((r) => r.binding?.r1RequestId === req.requestId) ||
      params.utility.resolvedRolls.some((r) => r.binding?.r1RequestId === req.requestId);
    if (alreadyExists) continue;

    const rollId = `roll:r1:${req.spellId}:${req.castId}:${params.utility.actionSeq + created.length + 1}`;
    const seed = hashExplorationSeed(
      params.campaignSeed,
      "r1-utility-roll",
      req.castId,
      req.requestId,
      String(req.expectedContextVersion),
      String(req.hostRevision),
    );
    const subkind =
      req.kind === "spell-resistance"
        ? "spell-resistance-object"
        : req.kind === "save"
          ? "will-object"
          : "spellcraft";
    const pending: ExplorationUtilityPendingRoll = {
      id: rollId,
      version: 1,
      kind: req.kind,
      subkind,
      actorId: req.actorId,
      actorName: req.actorName,
      ...(params.ownerUserId ? { authorizedOwnerUserId: params.ownerUserId } : {}),
      authorizedController: "player",
      dieSides: 20,
      dieCount: 1,
      bonus: req.bonus,
      modifiers: req.modifiers.map((m) => ({ ...m })),
      dc: req.dc,
      dcVisibility: req.dcVisibility,
      ...(req.saveType ? { saveType: req.saveType } : {}),
      ...(req.skillId === "spellcraft" ? { skillId: "spellcraft" } : {}),
      title:
        req.kind === "spell-resistance"
          ? "Resistência à Magia (objeto)"
          : req.kind === "save"
            ? "Teste de Vontade (objeto)"
            : "Identificar Magia (Spellcraft)",
      narrative: req.purposePt,
      createdAtMs: params.nowMs,
      availableAtMs: params.nowMs,
      deadlineAtMs: params.nowMs + DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
      timeoutMs: DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
      visibility:
        params.forcePrivateVisibility ||
        req.spellId === "detect-magic" ||
        req.spellId === "read-magic"
          ? "owner-and-gm"
          : "public",
      status: "pending",
      binding: {
        castId: req.castId,
        spellId: req.spellId as ExplorationUtilitySpellId,
        r1RequestId: req.requestId,
        targetRefId: req.targetRefId,
        contextVersion: req.expectedContextVersion,
        hostRevision: req.hostRevision,
        seed,
        locationKey: params.locationKey,
        ...(params.frozenRound3SnapshotId
          ? { frozenRound3SnapshotId: params.frozenRound3SnapshotId }
          : {}),
      },
    };
    params.utility.pendingRolls.push(pending);
    created.push(pending);
  }
  return created;
}

function cancelPendingRollsForCast(
  utility: ExplorationUtilityState,
  castId: string,
  reason: string,
  nowMs: number,
): void {
  const remaining: ExplorationUtilityPendingRoll[] = [];
  for (const roll of utility.pendingRolls) {
    if (roll.binding?.castId === castId && roll.status === "pending") {
      utility.resolvedRolls = [
        ...utility.resolvedRolls,
        {
          ...roll,
          status: "cancelled" as const,
          cancelReason: reason,
          resolvedAtMs: nowMs,
          version: roll.version + 1,
        },
      ].slice(-MAX_UTILITY_RESOLVED_ROLLS);
    } else {
      remaining.push(roll);
    }
  }
  utility.pendingRolls = remaining;
}

function appendUtilityJournal(
  utility: ExplorationUtilityState,
  entries: readonly ExplorationUtilityJournalEntry[],
): void {
  utility.journal = [...utility.journal, ...entries].slice(-MAX_UTILITY_JOURNAL_ENTRIES);
}

function appendManualAdjudication(
  utility: ExplorationUtilityState,
  record: ExplorationUtilityManualAdjudicationRecord,
): void {
  utility.manualAdjudications = [...utility.manualAdjudications, record].slice(
    -MAX_MANUAL_ADJUDICATIONS,
  );
}

/**
 * Lista as opções reais de conjuração utilitária R1 para `heroId` respeitando
 * preparos não gastos, slots espontâneos livres, lista/círculo (ex.: Paladino Ler Magias = 1)
 * e foco obrigatório.
 */
export function listExplorationUtilitySpellOptions(
  save: CampaignSaveV1,
  heroId: string,
): ExplorationUtilityPreparedOption[] {
  const hero = save.party.find((m) => m.id === heroId);
  if (!hero) return [];
  const gate = canUseExplorationUtilitySpells(save, heroId);
  const out: ExplorationUtilityPreparedOption[] = [];

  for (const spellId of ["detect-magic", "read-magic", "purify-food-and-drink", "detect-poison"] as const) {
    const spec = R1_UTILITY_SPELLS[spellId];
    const ctx = buildStoryCasterContext({
      save,
      hero,
      spellId,
      hostRevision: save.revision,
    });
    if (!ctx.ok) continue;
    const cc = ctx.resolved.casterContext;
    if (spellId === "detect-poison" && (cc.castingOrigin !== "prepared" || cc.isDomainSlot || cc.preparedCircle !== spec.levelsByList[cc.casterClassList])) continue;
    let eligible = gate.allowed;
    let blockedReasonPt = gate.allowed ? undefined : gate.reasonPt;
    if (spellId === "detect-poison" && save.dynamicCamp) { eligible=false; blockedReasonPt="Piloto indisponível no acampamento dinâmico."; }

    if (eligible && spellId === "read-magic" && !cc.components.hasCrystalOrMineralPrismFocus) {
      eligible = false;
      blockedReasonPt =
        "Ler Magias exige foco obrigatório (F): prisma de cristal límpido/mineral ou bolsa de componentes.";
    }
    if (eligible && cc.components.inWildShape && !cc.components.hasNaturalSpell) {
      eligible = false;
      blockedReasonPt = "Em Forma Selvagem, conjurar exige o talento Magia Natural (Natural Spell).";
    }
    out.push({
      spellId,
      namePt: spec.namePt,
      casterClassList: cc.casterClassList,
      castingOrigin: cc.castingOrigin ?? "prepared",
      circle: cc.preparedCircle,
      preparedEntryId: cc.preparedOccurrenceId,
      costLabelPt:
        cc.castingOrigin === "spontaneous"
          ? `1 espaço de ${cc.preparedCircle}º círculo`
          : `1 preparo de ${cc.preparedCircle}º círculo`,
      eligible,
      ...(blockedReasonPt ? { blockedReasonPt } : {}),
    });
  }
  return out;
}

/**
 * Inicia Detectar Magia no runtime real de exploração (1ª rodada, cone 60 pés,
 * débito atômico de 1 slot/preparo e +6s no relógio oficial da Jornada).
 *
 * A origem espacial é SEMPRE resolvida pelo host (posição canônica do ator ou default
 * explícito da cena); coordenadas enviadas pelo cliente são rejeitadas antes de debitar
 * slots ou avançar o relógio. O ângulo (`coneFacingDeg`) representa apenas intenção direcional.
 */
export function startExplorationDetectMagic(
  save: CampaignSaveV1,
  cmd: {
    heroId: string;
    commandKey?: string;
    preparedEntryId?: string;
    coneFacingDeg: number;
    nowMs?: number;
  },
  timestamp?: string,
): { save: CampaignSaveV1; result: DetectMagicResult } {
  rejectForgedClientCoordinates(cmd as unknown as Record<string, unknown>);
  if (!Number.isFinite(cmd.coneFacingDeg) || cmd.coneFacingDeg < -360 || cmd.coneFacingDeg > 360) {
    throw new Error("Direção do cone inválida.");
  }
  const ts = nowIso(timestamp);
  const nowMs = cmd.nowMs ?? (Date.parse(ts) || 0);
  const gate = canUseExplorationUtilitySpells(save, cmd.heroId);
  if (!gate.allowed) {
    throw new Error(gate.reasonPt ?? "Detectar Magia indisponível neste momento.");
  }

  const hero = save.party.find((m) => m.id === cmd.heroId)!;
  const { locationKey, profile, events } = resolveCurrentSceneProfile(save);
  const effectiveLocationKey = locationKey ?? `${save.activeChapterId}:scene`;
  const hostOrigin = resolveHostAuthoritativeCasterOrigin(save, hero.id, profile);

  const { exploration, utility } = ensureExplorationWithUtility(save);
  const commandKey =
    cmd.commandKey ??
    buildR1IdempotencyKey(["dm-start", hero.id, effectiveLocationKey, save.revision, cmd.coneFacingDeg]);

  // Idempotência explícita por commandKey
  if (utility.settledCommandKeys.includes(commandKey)) {
    const existing = utility.activeDetectMagicByHero[hero.id];
    if (existing) {
      return {
        save,
        result: {
          contractVersion: "r1-utility-pure-v2",
          spellId: "detect-magic",
          castId: existing.castId,
          status: "resolved",
          commandId: commandKey,
          idempotencyKey: commandKey,
          replaySafe: true,
          contextVersion: existing.contextVersion,
          hostRevision: existing.hostRevision,
          slotCostDelta: 0,
          newlyConsumedOutcomeIds: [],
          castFinalized: false,
          playerView: existing.lastPlayerView,
          gmPrivateAudit: existing.lastGmAudit ?? {
            castId: existing.castId,
            scanId: existing.scanId,
            stateVersion: existing.state.stateVersion,
            contextVersion: existing.contextVersion,
            hostRevision: existing.hostRevision,
            studyRound: existing.state.consecutiveStudyRounds,
            casterLevel: existing.state.casterLevel,
            maxDurationSeconds: existing.state.casterLevel * 60,
            areaHasMagicDistortion: false,
            candidateDispositions: [],
            rejectedRollReasons: [],
          },
          rollRequests: [],
          adjudications: [],
          proposedEvents: [],
          nextState: existing.state,
        },
      };
    }
  }

  // Sem modelo espacial na cena e sem posição canônica de ator -> fluxo manual honesto sem gastar slot/clock!
  if (!hostOrigin) {
    const clock = readOfficialAuthoritativeClock(save)!;
    const castId = `cast:dm-manual:${hero.id}:${utility.actionSeq + 1}`;
    const scanId = `scan:dm-manual:${hero.id}:${utility.actionSeq + 1}`;
    const manualAdjudication = {
      code: "missing-target-model" as const,
      spellId: "detect-magic" as const,
      reasonPt:
        "Esta cena narrativa não possui modelo espacial nem posição canônica de ator; use fluxo manual/adjudicação do Mestre sem gastar espaço automaticamente.",
      missingFields: ["scene.defaultCasterPosition", "actor.canonicalPosition"],
      recommendedGmGuidancePt:
        "Descrever manualmente a presença/número/força das auras mágicas em cone de 60 pés (1ª–3ª rodadas) conforme a cena.",
      blocksAutomaticResolution: true,
    };
    const manualNoticePt =
      "Cena sem modelo espacial para cone de 60 pés; Detectar Magia encaminhada para fluxo manual do Mestre (nenhum espaço gasto).";
    appendManualAdjudication(utility, {
      id: `adj:${castId}`,
      castId,
      spellId: "detect-magic",
      actorHeroId: hero.id,
      ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
      locationKey: effectiveLocationKey,
      atGameSeconds: clock.gameSeconds,
      createdAt: ts,
      adjudications: [manualAdjudication],
      playerNoticePt: manualNoticePt,
    });
    const nextSave = commitAtomicUtilityTransition({
      save,
      exploration,
      hero,
      spellId: "detect-magic",
      slotCostDelta: 0,
      elapsedDeltaSeconds: 0,
      ledgerSummaryPt: `${hero.name}: Detectar Magia encaminhada para fluxo manual (cena sem modelo espacial; sem gasto de espaço).`,
      commandKey,
      timestamp: ts,
    });
    return {
      save: nextSave,
      result: {
        contractVersion: "r1-utility-pure-v2",
        spellId: "detect-magic",
        castId,
        status: "gm-adjudication-required",
        commandId: commandKey,
        idempotencyKey: commandKey,
        replaySafe: true,
        contextVersion: 0,
        hostRevision: save.revision,
        slotCostDelta: 0,
        newlyConsumedOutcomeIds: [],
        castFinalized: false,
        playerView: {
          active: false,
          studyRound: 0,
          rangeFeet: 60,
          remainingSeconds: 0,
          coneFacingDeg: ((cmd.coneFacingDeg % 360) + 360) % 360,
          suppressedByAntimagic: false,
          summaryPt: manualNoticePt,
        },
        gmPrivateAudit: {
          castId,
          scanId,
          stateVersion: 0,
          contextVersion: 0,
          hostRevision: save.revision,
          studyRound: 0,
          casterLevel: hero.level,
          maxDurationSeconds: hero.level * 60,
          areaHasMagicDistortion: false,
          candidateDispositions: [],
          rejectedRollReasons: [],
        },
        rollRequests: [],
        adjudications: [manualAdjudication],
        proposedEvents: [],
        nextState: null,
      },
    };
  }

  const effectivePos = hostOrigin.origin;

  const hostRevision = save.revision;
  const casterBuilt = buildStoryCasterContext({
    save,
    hero,
    spellId: "detect-magic",
    hostRevision,
    preparedEntryId: cmd.preparedEntryId,
    position: effectivePos,
  });
  if (!casterBuilt.ok) {
    throw new Error(casterBuilt.reasonPt);
  }

  const clock = readOfficialAuthoritativeClock(save)!;
  const castId = `cast:dm:${hero.id}:${utility.actionSeq + 1}`;
  const scanId = `scan:dm:${hero.id}:${utility.actionSeq + 1}`;
  const contextVersion = 1;
  const sealedSlice = buildSealedDetectMagicSliceFromScene({
    profile,
    events,
    contextVersion,
    hostRevision,
  });

  const proposal = dispatchR1UtilityProposal({
    kind: "detect-magic:start",
    input: {
      commandId: commandKey,
      castId,
      scanId,
      hostRevision,
      caster: casterBuilt.resolved.casterContext,
      clock,
      coneFacingDeg: cmd.coneFacingDeg,
      authorizedSlice: sealedSlice,
    },
  }) as DetectMagicResult;

  if (proposal.status === "rejected" || !proposal.nextState) {
    throw new Error(proposal.rejectionReasonPt ?? "Conjuração de Detectar Magia recusada.");
  }

  // Se já havia concentração anterior deste herói, cancela pedidos pendentes da instância antiga
  const prior = utility.activeDetectMagicByHero[hero.id];
  if (prior) {
    cancelPendingRollsForCast(utility, prior.castId, "replaced-by-new-cast", nowMs);
  }

  utility.activeDetectMagicByHero[hero.id] = {
    castId,
    scanId,
    heroId: hero.id,
    ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
    locationKey: effectiveLocationKey,
    contextVersion,
    hostRevision,
    state: structuredClone(proposal.nextState),
    lastPlayerView: structuredClone(proposal.playerView),
    lastGmAudit: structuredClone(proposal.gmPrivateAudit),
    updatedAt: ts,
  };

  if (proposal.adjudications.length > 0) {
    appendManualAdjudication(utility, {
      id: `adj:${castId}:1`,
      castId,
      spellId: "detect-magic",
      actorHeroId: hero.id,
      ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
      locationKey: effectiveLocationKey,
      atGameSeconds: clock.gameSeconds,
      createdAt: ts,
      adjudications: [...proposal.adjudications],
      playerNoticePt: proposal.playerView.summaryPt,
    });
  }

  appendUtilityJournal(utility, [
    {
      id: `jrn:${castId}:r1`,
      castId,
      spellId: "detect-magic",
      actorHeroId: hero.id,
      actorName: hero.name,
      ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
      audience: "player",
      kind: "detect-magic-round-1",
      summaryPt: proposal.playerView.summaryPt,
      atGameSeconds: clock.gameSeconds + EFFECT_ROUND_SECONDS,
      createdAt: ts,
    },
    {
      id: `jrn:${castId}:r1:gm`,
      castId,
      spellId: "detect-magic",
      actorHeroId: hero.id,
      actorName: hero.name,
      ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
      audience: "gm-only",
      kind: "detect-magic-gm-audit",
      summaryPt: `Auditoria GM Detectar Magia (${hero.name}, rodada 1, ${proposal.gmPrivateAudit.candidateDispositions.length} candidato(s)).`,
      atGameSeconds: clock.gameSeconds + EFFECT_ROUND_SECONDS,
      createdAt: ts,
    },
  ]);

  const nextSave = commitAtomicUtilityTransition({
    save,
    exploration,
    hero,
    spellId: "detect-magic",
    debit: casterBuilt.resolved.debit,
    slotCostDelta: proposal.slotCostDelta,
    elapsedDeltaSeconds: EFFECT_ROUND_SECONDS,
    ledgerSummaryPt: `${hero.name} conjurou Detectar Magia (1ª rodada).`,
    commandKey,
    timestamp: ts,
  });

  return { save: nextSave, result: proposal };
}

/**
 * Avança concentração de Detectar Magia (rodadas 1 → 2 → 3) no relógio oficial da Jornada.
 * Deriva a origem espacial EXCLUSIVAMENTE do host (posição canônica do ator ou default da cena);
 * coordenadas client-side são recusadas antes de alterar estado/relógio. Movimento canônico,
 * rotação, mudança de cena ou avanço externo de tempo invalidam o snapshot congelado.
 */
export function advanceExplorationDetectMagic(
  save: CampaignSaveV1,
  cmd: {
    heroId: string;
    commandKey?: string;
    expectedStateVersion: number;
    coneFacingDeg: number;
    nowMs?: number;
  },
  timestamp?: string,
): { save: CampaignSaveV1; result: DetectMagicResult } {
  rejectForgedClientCoordinates(cmd as unknown as Record<string, unknown>);
  if (!Number.isFinite(cmd.coneFacingDeg) || cmd.coneFacingDeg < -360 || cmd.coneFacingDeg > 360) {
    throw new Error("Direção do cone inválida.");
  }
  const ts = nowIso(timestamp);
  const nowMs = cmd.nowMs ?? (Date.parse(ts) || 0);
  const gate = canUseExplorationUtilitySpells(save, cmd.heroId);
  if (!gate.allowed) {
    throw new Error(gate.reasonPt ?? "Concentração indisponível neste momento.");
  }

  const hero = save.party.find((m) => m.id === cmd.heroId)!;
  const { exploration, utility } = ensureExplorationWithUtility(save);
  const session = utility.activeDetectMagicByHero[hero.id];
  if (!session || !session.state.active) {
    throw new Error("Nenhuma concentração ativa de Detectar Magia para este herói.");
  }
  if (session.state.stateVersion !== cmd.expectedStateVersion) {
    throw new Error("Estado de concentração de Detectar Magia desatualizado (CAS).");
  }

  const { locationKey, profile, events } = resolveCurrentSceneProfile(save);
  const effectiveLocationKey = locationKey ?? `${save.activeChapterId}:scene`;
  const hostOrigin = resolveHostAuthoritativeCasterOrigin(save, hero.id, profile);

  // Mudança de capítulo/estágio ou perda do modelo espacial invalida o snapshot anterior sem custo extra
  if (effectiveLocationKey !== session.locationKey || !hostOrigin) {
    cancelPendingRollsForCast(utility, session.castId, "location-changed", nowMs);
    const cancelled = dispatchR1UtilityProposal({
      kind: "detect-magic:cancel",
      state: session.state,
      input: {
        commandId: cmd.commandKey ?? `dm-loc-invalid:${session.castId}:${save.revision}`,
        expectedStateVersion: session.state.stateVersion,
        expectedHostRevision: session.state.hostRevision,
        casterId: hero.id,
        clock: readOfficialAuthoritativeClock(save)!,
        reason: "concentration-broken",
      },
    }) as DetectMagicResult;

    utility.activeDetectMagicByHero[hero.id] = {
      ...session,
      state: cancelled.nextState!,
      lastPlayerView: cancelled.playerView,
      lastGmAudit: cancelled.gmPrivateAudit,
      invalidatedReasonPt:
        "A cena de exploração mudou; a concentração anterior de Detectar Magia foi encerrada sem custo adicional.",
      updatedAt: ts,
    };

    const nextSave = commitAtomicUtilityTransition({
      save,
      exploration,
      hero,
      spellId: "detect-magic",
      slotCostDelta: 0,
      elapsedDeltaSeconds: 0,
      ledgerSummaryPt: `${hero.name}: Detectar Magia invalidada por mudança de cena.`,
      commandKey: cmd.commandKey ?? `dm-loc-invalid:${session.castId}:${save.revision}`,
      timestamp: ts,
    });
    return { save: nextSave, result: cancelled };
  }

  const effectivePos = hostOrigin.origin;
  const prevElevation =
    session.state.casterPosition && "elevationFeet" in session.state.casterPosition
      ? session.state.casterPosition.elevationFeet
      : 0;
  const turnedOrMoved =
    Math.round(((cmd.coneFacingDeg % 360) + 360) % 360 * 100) / 100 !== session.state.coneFacingDeg ||
    effectivePos.x !== session.state.casterPosition?.x ||
    effectivePos.y !== session.state.casterPosition?.y ||
    effectivePos.elevationFeet !== prevElevation;

  const nextContextVersion = turnedOrMoved ? session.contextVersion + 1 : session.contextVersion;
  const nextHostRevision = save.revision;

  // Avança o relógio oficial da Jornada em +6s (1 rodada de concentração), exceto se já expirou
  const currentClock = save.journeyClock!;
  const alreadyExpired = currentClock.elapsedSeconds >= session.state.expiresAtGameSeconds;
  const elapsedForRound = alreadyExpired
    ? 0
    : Math.max(
        EFFECT_ROUND_SECONDS,
        session.state.lastEvaluatedAtGameSeconds + EFFECT_ROUND_SECONDS - currentClock.elapsedSeconds,
      );
  const projectedNextSeconds = currentClock.elapsedSeconds + elapsedForRound;
  const nextClockObj: R1AuthoritativeClock = {
    gameSeconds: projectedNextSeconds,
    clockSource: "journey-clock",
    clockRevision: save.revision + 1,
  };

  const casterBuilt = buildStoryCasterContext({
    save,
    hero,
    spellId: "detect-magic",
    hostRevision: nextHostRevision,
    position: effectivePos,
    allowContinuationWithoutSlot: {
      preparedOccurrenceId: session.state.preparedOccurrenceId,
      casterClassList: session.state.casterClassList,
      preparedCircle: session.state.preparedCircle,
    },
  });
  if (!casterBuilt.ok) {
    throw new Error(casterBuilt.reasonPt);
  }

  const sealedSlice = buildSealedDetectMagicSliceFromScene({
    profile,
    events,
    contextVersion: nextContextVersion,
    hostRevision: nextHostRevision,
  });

  const commandKey =
    cmd.commandKey ??
    buildR1IdempotencyKey([
      "dm-advance",
      session.castId,
      session.state.stateVersion,
      nextContextVersion,
      projectedNextSeconds,
      cmd.coneFacingDeg,
    ]);

  const proposal = dispatchR1UtilityProposal({
    kind: "detect-magic:advance",
    state: session.state,
    input: {
      commandId: commandKey,
      action: "concentrate-next-round",
      expectedStateVersion: session.state.stateVersion,
      expectedHostRevision: session.state.hostRevision,
      caster: casterBuilt.resolved.casterContext,
      clock: nextClockObj,
      coneFacingDeg: cmd.coneFacingDeg,
      authorizedSlice: sealedSlice,
    },
  }) as DetectMagicResult;

  if (proposal.status === "rejected" || !proposal.nextState) {
    throw new Error(proposal.rejectionReasonPt ?? "Não foi possível avançar Detectar Magia.");
  }

  // Se girou/moveu/expirou ou entrou em nova rodada 3, cancela pedidos pendentes antigos do cast
  cancelPendingRollsForCast(utility, session.castId, "superseded-by-next-round", nowMs);

  utility.activeDetectMagicByHero[hero.id] = {
    ...session,
    contextVersion: nextContextVersion,
    hostRevision: proposal.nextState.hostRevision,
    state: structuredClone(proposal.nextState),
    lastPlayerView: structuredClone(proposal.playerView),
    lastGmAudit: structuredClone(proposal.gmPrivateAudit),
    invalidatedReasonPt: turnedOrMoved
      ? "Cone reposicionado/rotacionado: contagem de estudo reiniciada na 1ª rodada."
      : proposal.status === "cancelled"
        ? proposal.playerView.summaryPt
        : undefined,
    updatedAt: ts,
  };

  if (proposal.rollRequests.length > 0 && proposal.nextState.frozenRound3) {
    enqueueUtilityPendingRolls({
      utility,
      campaignSeed: exploration.campaignSeed,
      locationKey: effectiveLocationKey,
      ownerUserId: hero.ownerId,
      rollRequests: proposal.rollRequests,
      nowMs,
      frozenRound3SnapshotId: proposal.nextState.frozenRound3.snapshotId,
    });
  }

  appendUtilityJournal(utility, [
    {
      id: `jrn:${session.castId}:v${proposal.nextState.stateVersion}`,
      castId: session.castId,
      spellId: "detect-magic",
      actorHeroId: hero.id,
      actorName: hero.name,
      ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
      audience: "player",
      kind: `detect-magic-round-${proposal.nextState.consecutiveStudyRounds}`,
      summaryPt: proposal.playerView.summaryPt,
      atGameSeconds: projectedNextSeconds,
      createdAt: ts,
    },
  ]);

  const nextSave = commitAtomicUtilityTransition({
    save,
    exploration,
    hero,
    spellId: "detect-magic",
    slotCostDelta: 0,
    elapsedDeltaSeconds: elapsedForRound,
    ledgerSummaryPt: `${hero.name} manteve concentração em Detectar Magia (rodada ${proposal.nextState.consecutiveStudyRounds}).`,
    commandKey,
    timestamp: ts,
  });

  return { save: nextSave, result: proposal };
}

/** Encerra/dissipa (D) Detectar Magia sem custo extra de espaço. */
export function cancelExplorationDetectMagic(
  save: CampaignSaveV1,
  cmd: {
    heroId: string;
    commandKey?: string;
    expectedStateVersion: number;
    nowMs?: number;
  },
  timestamp?: string,
): { save: CampaignSaveV1; result: DetectMagicResult } {
  const ts = nowIso(timestamp);
  const nowMs = cmd.nowMs ?? (Date.parse(ts) || 0);
  const clock = readOfficialAuthoritativeClock(save);
  if (!clock) {
    throw new Error("Relógio oficial da Jornada ausente.");
  }
  const hero = save.party.find((m) => m.id === cmd.heroId);
  if (!hero) throw new Error("Herói não encontrado.");

  const { exploration, utility } = ensureExplorationWithUtility(save);
  const session = utility.activeDetectMagicByHero[hero.id];
  if (!session) {
    throw new Error("Nenhuma sessão de Detectar Magia encontrada para este herói.");
  }

  const commandKey =
    cmd.commandKey ?? buildR1IdempotencyKey(["dm-cancel", session.castId, cmd.expectedStateVersion]);
  const proposal = dispatchR1UtilityProposal({
    kind: "detect-magic:cancel",
    state: session.state,
    input: {
      commandId: commandKey,
      expectedStateVersion: cmd.expectedStateVersion,
      expectedHostRevision: session.state.hostRevision,
      casterId: hero.id,
      clock,
      reason: "dismissed",
    },
  }) as DetectMagicResult;

  if (proposal.status === "rejected" || !proposal.nextState) {
    throw new Error(proposal.rejectionReasonPt ?? "Não foi possível encerrar Detectar Magia.");
  }

  cancelPendingRollsForCast(utility, session.castId, "dismissed", nowMs);

  utility.activeDetectMagicByHero[hero.id] = {
    ...session,
    state: structuredClone(proposal.nextState),
    lastPlayerView: structuredClone(proposal.playerView),
    lastGmAudit: structuredClone(proposal.gmPrivateAudit),
    updatedAt: ts,
  };

  const nextSave = commitAtomicUtilityTransition({
    save,
    exploration,
    hero,
    spellId: "detect-magic",
    slotCostDelta: 0,
    elapsedDeltaSeconds: 0,
    ledgerSummaryPt: `${hero.name} dissipou Detectar Magia (D) sem custo extra.`,
    commandKey,
    timestamp: ts,
  });

  return { save: nextSave, result: proposal };
}

/**
 * Conjura Ler Magias no runtime real de exploração (foco prisma obrigatório,
 * classe/lista/círculo exatos — ex.: Paladino círculo 1, Clérigo/Druida círculo 0 —
 * débito atômico de 1 slot e +6s no relógio oficial da Jornada).
 */
export function startExplorationReadMagic(
  save: CampaignSaveV1,
  cmd: {
    heroId: string;
    commandKey?: string;
    preparedEntryId?: string;
  },
  timestamp?: string,
): { save: CampaignSaveV1; result: ReadMagicStartResult } {
  const ts = nowIso(timestamp);
  const gate = canUseExplorationUtilitySpells(save, cmd.heroId);
  if (!gate.allowed) {
    throw new Error(gate.reasonPt ?? "Ler Magias indisponível neste momento.");
  }

  const hero = save.party.find((m) => m.id === cmd.heroId)!;
  const { exploration, utility } = ensureExplorationWithUtility(save);
  const hostRevision = save.revision;
  const casterBuilt = buildStoryCasterContext({
    save,
    hero,
    spellId: "read-magic",
    hostRevision,
    preparedEntryId: cmd.preparedEntryId,
  });
  if (!casterBuilt.ok) {
    throw new Error(casterBuilt.reasonPt);
  }

  const clock = readOfficialAuthoritativeClock(save)!;
  const castId = `cast:rm:${hero.id}:${utility.actionSeq + 1}`;
  const effectId = `eff:rm:${hero.id}:${utility.actionSeq + 1}`;
  const commandKey =
    cmd.commandKey ?? buildR1IdempotencyKey(["rm-start", hero.id, save.revision, effectId]);

  const proposal = dispatchR1UtilityProposal({
    kind: "read-magic:start",
    input: {
      commandId: commandKey,
      castId,
      effectId,
      contextVersion: 1,
      hostRevision,
      caster: casterBuilt.resolved.casterContext,
      clock,
    },
  }) as ReadMagicStartResult;

  if (proposal.status === "rejected" || !proposal.nextState) {
    throw new Error(proposal.rejectionReasonPt ?? "Conjuração de Ler Magias recusada.");
  }

  utility.activeReadMagicByHero[hero.id] = structuredClone(proposal.nextState);
  utility.lastReadMagicViewByHero = {
    ...(utility.lastReadMagicViewByHero ?? {}),
    [hero.id]: structuredClone(proposal.playerView),
  };
  utility.lastReadMagicAuditByHero = {
    ...(utility.lastReadMagicAuditByHero ?? {}),
    [hero.id]: structuredClone(proposal.gmPrivateAudit),
  };

  appendUtilityJournal(utility, [
    {
      id: `jrn:${castId}:start`,
      castId,
      spellId: "read-magic",
      actorHeroId: hero.id,
      actorName: hero.name,
      ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
      audience: "player",
      kind: "read-magic-started",
      summaryPt: proposal.playerView.summaryPt,
      atGameSeconds: clock.gameSeconds + EFFECT_ROUND_SECONDS,
      createdAt: ts,
    },
  ]);

  const nextSave = commitAtomicUtilityTransition({
    save,
    exploration,
    hero,
    spellId: "read-magic",
    debit: casterBuilt.resolved.debit,
    slotCostDelta: proposal.slotCostDelta,
    elapsedDeltaSeconds: EFFECT_ROUND_SECONDS,
    ledgerSummaryPt: `${hero.name} conjurou Ler Magias (10 min./NC).`,
    commandKey,
    timestamp: ts,
  });

  return { save: nextSave, result: proposal };
}

function resolveHeroReadMagicContinuationList(hero: CharacterBuild): {
  casterClassList: string;
  preparedCircle: number;
} {
  const unit = combatantFromBuild(hero, { x: 2, y: 2 });
  const levelsByList = R1_UTILITY_SPELLS["read-magic"].levelsByList;
  const prog = (unit.casterProgressions ?? []).find((p) =>
    Object.prototype.hasOwnProperty.call(levelsByList, p.listId),
  );
  if (prog) {
    return {
      casterClassList: prog.listId,
      preparedCircle: levelsByList[prog.listId]!,
    };
  }
  const fallbackList = Object.prototype.hasOwnProperty.call(levelsByList, hero.classId)
    ? hero.classId
    : "cleric";
  return {
    casterClassList: fallbackList,
    preparedCircle: levelsByList[fallbackList] ?? 0,
  };
}

function findAuthorizedInscriptionForHero(
  save: CampaignSaveV1,
  hero: CharacterBuild,
  inscriptionId: string | undefined,
): { found: boolean; spec: ExplorationSceneInscriptionSpec | null; explicitIdUnauthorized: boolean } {
  if (!inscriptionId) return { found: false, spec: null, explicitIdUnauthorized: false };
  const { profile, events } = resolveCurrentSceneProfile(save);
  const sceneMatch = profile?.inscriptions.find((i) => i.inscriptionId === inscriptionId);
  if (sceneMatch) {
    const unlocked = !sceneMatch.unlockEventId || events.has(sceneMatch.unlockEventId);
    return {
      found: true,
      spec: {
        ...sceneMatch,
        accessAuthorized: sceneMatch.unlockEventId ? unlocked : sceneMatch.accessAuthorized,
      },
      explicitIdUnauthorized: false,
    };
  }
  const ownScrolls = listHeroOwnedScrollInscriptions(hero);
  const ownMatch = ownScrolls.find((s) => s.inscriptionId === inscriptionId);
  if (ownMatch) {
    return { found: true, spec: ownMatch, explicitIdUnauthorized: false };
  }
  return { found: false, spec: null, explicitIdUnauthorized: true };
}

/**
 * Avalia/decifra uma inscrição mágica acessível (cena ou pergaminho próprio do conjurador)
 * sob Ler Magias ativa ou familiaridade pessoal prévia. Nunca aprende magia nem libera Anyspell.
 */
export function evaluateExplorationReadMagic(
  save: CampaignSaveV1,
  cmd: {
    heroId: string;
    commandKey?: string;
    inscriptionId?: string;
    explicitInteractionConfirmed?: boolean;
    nowMs?: number;
  },
  timestamp?: string,
): { save: CampaignSaveV1; result: ReadMagicEvaluateResult } {
  const ts = nowIso(timestamp);
  const nowMs = cmd.nowMs ?? (Date.parse(ts) || 0);
  const gate = canUseExplorationUtilitySpells(save, cmd.heroId);
  if (!gate.allowed) {
    throw new Error(gate.reasonPt ?? "Leitura indisponível neste momento.");
  }

  const hero = save.party.find((m) => m.id === cmd.heroId)!;
  const { exploration, utility } = ensureExplorationWithUtility(save);
  const activeState = utility.activeReadMagicByHero[hero.id] ?? null;
  const clock = readOfficialAuthoritativeClock(save)!;
  const { locationKey } = resolveCurrentSceneProfile(save);
  const effectiveLocationKey = locationKey ?? `${save.activeChapterId}:scene`;

  const castId = activeState?.castId ?? `cast:rm-fam:${hero.id}:${utility.actionSeq + 1}`;
  const hostRevision = save.revision;
  const rmList = resolveHeroReadMagicContinuationList(hero);
  const casterBuilt = buildStoryCasterContext({
    save,
    hero,
    spellId: "read-magic",
    hostRevision,
    allowContinuationWithoutSlot: {
      preparedOccurrenceId: activeState?.preparedOccurrenceId ?? `fam:${hero.id}`,
      casterClassList: rmList.casterClassList,
      preparedCircle: rmList.preparedCircle,
    },
  });
  if (!casterBuilt.ok) {
    throw new Error(casterBuilt.reasonPt);
  }

  const lookup = findAuthorizedInscriptionForHero(save, hero, cmd.inscriptionId);
  if (lookup.explicitIdUnauthorized) {
    throw new Error("Inscrição mágica inacessível ou inexistente nesta cena.");
  }
  const rawInsc = lookup.spec;
  const sealedInscription = rawInsc ? createServerAuthorizedInscription(rawInsc) : null;
  const commandKey =
    cmd.commandKey ??
    buildR1IdempotencyKey(["rm-eval", castId, cmd.inscriptionId ?? "none", save.revision]);

  const proposal = dispatchR1UtilityProposal({
    kind: "read-magic:evaluate",
    input: {
      commandId: commandKey,
      castId,
      contextVersion: save.revision,
      hostRevision,
      ...(activeState ? { expectedStateVersion: activeState.stateVersion } : {}),
      caster: casterBuilt.resolved.casterContext,
      clock,
      activeState,
      inscription: sealedInscription,
      explicitInteractionConfirmed: cmd.explicitInteractionConfirmed,
    },
  }) as ReadMagicEvaluateResult;

  if (proposal.status === "rejected") {
    throw new Error(proposal.rejectionReasonPt ?? "Leitura de inscrição recusada.");
  }

  if (proposal.nextState) {
    utility.activeReadMagicByHero[hero.id] = structuredClone(proposal.nextState);
  }
  utility.lastReadMagicViewByHero = {
    ...(utility.lastReadMagicViewByHero ?? {}),
    [hero.id]: structuredClone(proposal.playerView),
  };
  utility.lastReadMagicAuditByHero = {
    ...(utility.lastReadMagicAuditByHero ?? {}),
    [hero.id]: structuredClone(proposal.gmPrivateAudit),
  };

  if (proposal.status === "awaiting-rolls" && proposal.rollRequests.length > 0) {
    enqueueUtilityPendingRolls({
      utility,
      campaignSeed: exploration.campaignSeed,
      locationKey: effectiveLocationKey,
      ownerUserId: hero.ownerId,
      rollRequests: proposal.rollRequests,
      nowMs,
    });
  }

  if (proposal.status === "gm-adjudication-required" && proposal.adjudications.length > 0) {
    appendManualAdjudication(utility, {
      id: `adj:${castId}:${utility.actionSeq + 1}`,
      castId,
      spellId: "read-magic",
      actorHeroId: hero.id,
      ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
      locationKey: effectiveLocationKey,
      atGameSeconds: clock.gameSeconds,
      createdAt: ts,
      adjudications: [...proposal.adjudications],
      playerNoticePt: proposal.playerView.summaryPt,
    });
  }

  let readingSeconds = 0;
  if (proposal.status === "resolved" && proposal.playerView.deciphered && rawInsc) {
    const known = new Set(utility.knownInscriptionsByHero[hero.id] ?? []);
    if (!proposal.playerView.usedPriorFamiliarity) {
      known.add(rawInsc.inscriptionId);
      utility.knownInscriptionsByHero[hero.id] = [...known];
      readingSeconds = Math.max(1, proposal.playerView.requiredReadingMinutes ?? 1) * 60;
    } else {
      readingSeconds = EFFECT_ROUND_SECONDS;
    }
    appendUtilityJournal(utility, [
      {
        id: `jrn:${castId}:${rawInsc.inscriptionId}`,
        castId,
        spellId: "read-magic",
        actorHeroId: hero.id,
        actorName: hero.name,
        ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
        audience: "player",
        kind: "read-magic-deciphered",
        summaryPt: proposal.playerView.decipheredSummaryPt ?? proposal.playerView.summaryPt,
        atGameSeconds: clock.gameSeconds + readingSeconds,
        createdAt: ts,
      },
    ]);
  }

  const nextSave = commitAtomicUtilityTransition({
    save,
    exploration,
    hero,
    spellId: "read-magic",
    slotCostDelta: 0,
    elapsedDeltaSeconds: readingSeconds,
    ledgerSummaryPt: `${hero.name}: ${proposal.playerView.summaryPt}`,
    commandKey,
    timestamp: ts,
  });

  return { save: nextSave, result: proposal };
}

function findAuthorizedPurifySupplyForHero(
  save: CampaignSaveV1,
  hero: CharacterBuild,
  targetId: string | undefined,
): ExplorationSceneSupplySpec | null {
  if (!targetId) return null;
  const { profile } = resolveCurrentSceneProfile(save);
  const sceneMatch = profile?.supplies.find((s) => s.targetId === targetId);
  if (sceneMatch) {
    return {
      ...sceneMatch,
      sourceKind: "scene-authorized",
      contaminationState:
        sceneMatch.contaminations && sceneMatch.contaminations.length > 0
          ? "contaminated"
          : sceneMatch.category === "unholy-water" ||
              sceneMatch.category === "significant-sacred-or-ritual-substance"
            ? "contaminated"
            : "clean-or-unknown",
    };
  }
  const ownContams = getHeroContaminatedOwnSuppliesMap(save.exploration?.utilitySpells, hero.id);
  return listHeroOwnedPurifySupplies(hero, ownContams).find((s) => s.targetId === targetId) ?? null;
}

/**
 * Registra de forma autoritativa (host/servidor/GM) a contaminação real de um suprimento
 * pertencente ao inventário de um herói — jamais altera `bag`/`inventoryInstances` nem cria
 * itens fictícios. Só suprimentos marcados aqui ou na cena têm estado de contaminação modelado.
 */
export function recordAuthoritativeOwnSupplyContamination(
  save: CampaignSaveV1,
  params: {
    heroId: string;
    targetId: string;
    contaminations: readonly ("spoiled" | "rotten" | "poisoned" | "contaminated")[];
    volumeCubicFeet?: number;
    sourceReasonPt?: string;
  },
  timestamp?: string,
): CampaignSaveV1 {
  const hero = save.party.find((m) => m.id === params.heroId);
  if (!hero) throw new Error("Herói não encontrado no grupo.");
  const owned = listHeroOwnedPurifySupplies(hero).find((s) => s.targetId === params.targetId);
  if (!owned) {
    throw new Error("Suprimento próprio não encontrado no inventário real deste herói.");
  }
  const ts = nowIso(timestamp);
  const { exploration, utility } = ensureExplorationWithUtility(save);
  const clockSeconds = save.journeyClock?.elapsedSeconds ?? 0;
  const key = `${hero.id}::${params.targetId}`;
  utility.contaminatedOwnSuppliesByKey = {
    ...(utility.contaminatedOwnSuppliesByKey ?? {}),
    [key]: {
      targetId: params.targetId,
      ownerHeroId: hero.id,
      ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
      contaminations: [...params.contaminations],
      ...(params.volumeCubicFeet !== undefined ? { volumeCubicFeet: params.volumeCubicFeet } : {}),
      ...(params.sourceReasonPt ? { sourceReasonPt: params.sourceReasonPt } : {}),
      markedAtGameSeconds: clockSeconds,
      updatedAt: ts,
    },
  };
  return {
    ...save,
    exploration,
    revision: save.revision + 1,
    updatedAt: ts,
  };
}

/** Piloto R1 somente com ocorrência preparada normal e fato autoritativo de suprimento.
 * Diagnostica presença/ausência, não identifica substância ou infere veneno por falta de dados.
 * O journal de proprietário é a única projeção do resultado; o ledger comum é genérico. */
export function castExplorationDetectPoison(
  save: CampaignSaveV1,
  cmd: { heroId: string; preparedEntryId: string; targetId: string },
  timestamp?: string,
): { save: CampaignSaveV1; result: DetectPoisonResult } {
  rejectForgedClientCoordinates(cmd);
  const ts=nowIso(timestamp), gate=canUseExplorationUtilitySpells(save,cmd.heroId);
  if(!gate.allowed||save.dynamicCamp) throw new Error(gate.reasonPt ?? "Detectar Veneno indisponível.");
  if(!cmd.preparedEntryId || !cmd.targetId) throw new Error("Selecione preparo e suprimento.");
  const hero=save.party.find(m=>m.id===cmd.heroId)!;
  const {exploration,utility}=ensureExplorationWithUtility(save);
  const {locationKey}=resolveCurrentSceneProfile(save);
  const effectiveLocationKey=locationKey??`${save.activeChapterId}:scene`;
  const clock=readOfficialAuthoritativeClock(save)!;
  const hostRevision=save.revision;
  const built=buildStoryCasterContext({save,hero,spellId:"detect-poison",hostRevision,preparedEntryId:cmd.preparedEntryId});
  if(!built.ok) throw new Error(built.reasonPt);
  const unit=combatantFromBuild(hero,{x:2,y:2});
  applyStoryHeroVitalsToCombatant(unit,save.partyVitals?.[hero.id],{journeyResourcesVersion:save.journeyResourcesVersion??JOURNEY_RESOURCES_VERSION});
  const entry=unit.preparedEntries?.find(e=>e.entryId===cmd.preparedEntryId);
  const progression=unit.casterProgressions?.find(p=>p.listId===entry?.progressionId);
  if(!entry||entry.viaAnyspell||entry.preparedMetamagic||!progression?.casterLevel||
    (unit.activeTransformation&&unit.activeTransformation.sourceKind!=="wild-shape"))throw new Error("Origem do preparo ou forma não homologada.");
  const cc={...built.resolved.casterContext,casterLevel:effectiveSpellCasterLevel(unit,progression.casterLevel)};
  const spec=R1_UTILITY_SPELLS["detect-poison"];
  if(cc.castingOrigin!=="prepared"||cc.isDomainSlot||cc.metamagicFeats?.length||cc.preparedCircle!==spec.levelsByList[cc.casterClassList])
    throw new Error("Piloto exige preparo normal no círculo nativo da lista.");
  const supply=findAuthorizedPurifySupplyForHero(save,hero,cmd.targetId);
  // IDs alheios/inexistentes recebem a mesma recusa, sem serializar fatos internos.
  if(!supply||!Number.isFinite(supply.distanceFeet)||supply.distanceFeet<0||!supply.hasLineOfEffect)
    throw new Error("Suprimento inacessível ou sem alcance verificável.");
  const own=supply.sourceKind==="private-own-inventory";
  const key=own ? `${hero.id}::${supply.targetId}` : `${effectiveLocationKey}::${supply.targetId}`;
  const ownFact=own ? utility.contaminatedOwnSuppliesByKey?.[key] : undefined;
  const ownFactVerified=Boolean(ownFact&&ownFact.ownerHeroId===hero.id&&ownFact.ownerUserId===hero.ownerId&&
    supply.targetId.startsWith(`own-supply:${hero.id}:`)&&supply.quantity===1);
  const sceneFactVerified=!own&&supply.modelPresent&&supply.attendance==="unattended-nonmagical";
  const purified=utility.purifiedTargetsByKey[key];
  const knownCleanScene=sceneFactVerified&&purified?.outcomeKind==="purified"&&purified.remainingUntreatedCubicFeet===0;
  // Uma porção explicitamente envenenada ou purificação integral da cena prova um fato;
  // "contaminado", item limpo/desconhecido, recipiente ritual ou mochila sem identidade não provam ausência.
  const facts=ownFactVerified?ownFact!.contaminations:sceneFactVerified?supply.contaminations:undefined;
  const poisonPresent=knownCleanScene?false:facts?.includes("poisoned")?true:facts?.length===0?false:undefined;
  const castId=`cast:dp:${hero.id}:${utility.actionSeq+1}`;
  // The journey ledger and its settled keys are mirrored to every player. Use
  // only authoritative transaction coordinates, never the private target or
  // raw preparation/command payload. Revision + monotonic sequence distinguish
  // accepted transitions; exact prepared-entry spending rejects a repeated cast.
  const commandKey=`dp-cast:${save.revision}:${utility.actionSeq+1}`;
  const proposal=dispatchR1UtilityProposal({kind:"detect-poison:resolve",input:{
    commandId:commandKey,castId,contextVersion:save.revision,hostRevision,caster:cc,clock,
    target:createServerAuthorizedPoisonTarget({targetId:supply.targetId,labelPt:supply.labelPt,targetKind:"object",accessScope:"authorized-target",
      hasPoisonMetadata:poisonPresent!==undefined,isPoisonedOrPoisonous:poisonPresent,distanceFeet:supply.distanceFeet,hasLineOfEffect:supply.hasLineOfEffect}),
    identifyPreference:"none",
  }}) as DetectPoisonResult;
  if(proposal.status==="rejected"||proposal.status==="awaiting-rolls")throw new Error("Conjuração de Detectar Veneno recusada.");
  const resolved=proposal.status==="resolved"&&proposal.slotCostDelta===1&&proposal.castFinalized;
  if(!resolved&&proposal.status!=="gm-adjudication-required")throw new Error("Resolução de Detectar Veneno não verificada.");
  if(resolved) appendUtilityJournal(utility,[{id:`jrn:${castId}`,castId,spellId:"detect-poison",actorHeroId:hero.id,actorName:hero.name,
    ...(hero.ownerId?{ownerUserId:hero.ownerId}:{}),audience:"player",kind:"detect-poison-resolved",summaryPt:proposal.playerView.summaryPt,
    atGameSeconds:clock.gameSeconds+EFFECT_ROUND_SECONDS,createdAt:ts}]);
  else appendManualAdjudication(utility,{id:`adj:${castId}`,castId,spellId:"detect-poison",actorHeroId:hero.id,
    ...(hero.ownerId?{ownerUserId:hero.ownerId}:{}),locationKey:effectiveLocationKey,atGameSeconds:clock.gameSeconds,createdAt:ts,
    adjudications:[...proposal.adjudications],playerNoticePt:proposal.playerView.summaryPt});
  return {save:commitAtomicUtilityTransition({save,exploration,hero,spellId:"detect-poison",debit:built.resolved.debit,
    slotCostDelta:resolved?1:0,elapsedDeltaSeconds:resolved?EFFECT_ROUND_SECONDS:0,
    ledgerSummaryPt:resolved?`${hero.name} conjurou Detectar Veneno.`:`${hero.name}: Detectar Veneno aguarda adjudicação (sem gasto de espaço).`,commandKey,timestamp:ts}),result:proposal};
}

/**
 * Executa Purificar Alimentos e Bebidas sobre suprimentos reais da cena ou inventário próprio.
 * Jamais cria/simula inventário, jamais inventa contaminação para água/comida limpa ou desconhecida,
 * jamais cura criaturas/poções; ausência de modelo/estado/volume/relógio resulta em fluxo manual
 * honesto sem gastar espaço de magia. Suporta continuação legal sobre o volume restante após
 * purificação parcial (`remainingUntreatedCubicFeet > 0`).
 */
export function castExplorationPurifyFood(
  save: CampaignSaveV1,
  cmd: {
    heroId: string;
    commandKey?: string;
    preparedEntryId?: string;
    targetId?: string;
    allowPartialVolume?: boolean;
    nowMs?: number;
  },
  timestamp?: string,
): { save: CampaignSaveV1; result: PurifyFoodResult } {
  const ts = nowIso(timestamp);
  const nowMs = cmd.nowMs ?? (Date.parse(ts) || 0);
  const gate = canUseExplorationUtilitySpells(save, cmd.heroId);
  if (!gate.allowed) {
    throw new Error(gate.reasonPt ?? "Purificar Alimentos e Bebidas indisponível neste momento.");
  }

  const hero = save.party.find((m) => m.id === cmd.heroId)!;
  const { exploration, utility } = ensureExplorationWithUtility(save);
  const { locationKey } = resolveCurrentSceneProfile(save);
  const effectiveLocationKey = locationKey ?? `${save.activeChapterId}:scene`;
  const hostRevision = save.revision;
  const clock = readOfficialAuthoritativeClock(save)!;

  const casterBuilt = buildStoryCasterContext({
    save,
    hero,
    spellId: "purify-food-and-drink",
    hostRevision,
    preparedEntryId: cmd.preparedEntryId,
  });
  if (!casterBuilt.ok) {
    throw new Error(casterBuilt.reasonPt);
  }

  const supply = findAuthorizedPurifySupplyForHero(save, hero, cmd.targetId);
  const supplyScope: PurifiedSupplyScope =
    supply?.sourceKind ??
    (supply && (supply.targetId.startsWith("own-supply:") || supply.targetId.startsWith("own-bag-supply:"))
      ? "private-own-inventory"
      : "scene-authorized");
  const isPrivateSupply = supplyScope === "private-own-inventory";
  const supplyKey = supply
    ? isPrivateSupply
      ? `${hero.id}::${supply.targetId}`
      : `${effectiveLocationKey}::${supply.targetId}`
    : null;

  const existingRecord = supplyKey ? utility.purifiedTargetsByKey[supplyKey] : undefined;
  if (
    existingRecord &&
    (existingRecord.outcomeKind === "spoiled-unholy-or-significant" ||
      existingRecord.remainingUntreatedCubicFeet <= 0)
  ) {
    throw new Error("Este suprimento já foi completamente purificado/tratado nesta cena.");
  }

  // Se houve purificação parcial anterior, calcula exclusivamente o volume restante ainda não tratado!
  const remainingVolumeOverride =
    existingRecord &&
    existingRecord.outcomeKind === "purified" &&
    existingRecord.remainingUntreatedCubicFeet > 0
      ? existingRecord.remainingUntreatedCubicFeet
      : undefined;

  const castId = `cast:pf:${hero.id}:${utility.actionSeq + 1}`;
  const commandKey =
    cmd.commandKey ?? buildR1IdempotencyKey(["pf-cast", castId, cmd.targetId ?? "none", save.revision]);

  const targetInput: PurifyFoodTargetInput | null = supply
    ? {
        targetId: supply.targetId,
        labelPt: supply.labelPt,
        modelPresent: supply.modelPresent,
        category: supply.category,
        contaminations: supply.contaminations,
        volumeCubicFeet:
          remainingVolumeOverride !== undefined
            ? remainingVolumeOverride
            : supply.volumeCubicFeet,
        volumeGallons: remainingVolumeOverride !== undefined ? undefined : supply.volumeGallons,
        divisible: supply.divisible,
        position: supply.position,
        distanceFeet: supply.distanceFeet,
        hasLineOfEffect: supply.hasLineOfEffect,
        attendance: supply.attendance,
        bearerActorId: supply.bearerActorId,
        bearerActorName: supply.bearerActorName,
        objectWillSaveBonus: supply.objectWillSaveBonus,
        spellResistance: supply.spellResistance,
      }
    : null;

  const proposal = dispatchR1UtilityProposal({
    kind: "purify-food-and-drink:resolve",
    input: {
      commandId: commandKey,
      castId,
      contextVersion: save.revision,
      hostRevision,
      caster: casterBuilt.resolved.casterContext,
      clock,
      target: targetInput,
      allowPartialVolume: cmd.allowPartialVolume,
    },
  }) as PurifyFoodResult;

  if (proposal.status === "rejected") {
    throw new Error(proposal.rejectionReasonPt ?? "Conjuração de Purificar Alimentos recusada.");
  }

  if (proposal.status === "gm-adjudication-required") {
    appendManualAdjudication(utility, {
      id: `adj:${castId}`,
      castId,
      spellId: "purify-food-and-drink",
      actorHeroId: hero.id,
      ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
      locationKey: effectiveLocationKey,
      atGameSeconds: clock.gameSeconds,
      createdAt: ts,
      adjudications: [...proposal.adjudications],
      playerNoticePt: proposal.playerView.summaryPt,
    });
    const nextSave = commitAtomicUtilityTransition({
      save,
      exploration,
      hero,
      spellId: "purify-food-and-drink",
      slotCostDelta: 0,
      elapsedDeltaSeconds: 0,
      ledgerSummaryPt: `${hero.name}: Purificar Alimentos encaminhada para fluxo manual (sem gasto de espaço).`,
      commandKey,
      timestamp: ts,
    });
    return { save: nextSave, result: proposal };
  }

  if (proposal.status === "awaiting-rolls" && supply) {
    const ledgerId = `ledger:pf:${castId}`;
    const cc = casterBuilt.resolved.casterContext;
    utility.purifyLedgersByCastId = {
      ...(utility.purifyLedgersByCastId ?? {}),
      [castId]: {
        ledgerId,
        castId,
        heroId: hero.id,
        ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
        locationKey: effectiveLocationKey,
        preparedOccurrenceId: cc.preparedOccurrenceId,
        casterClassList: cc.casterClassList,
        preparedCircle: cc.preparedCircle,
        targetId: supply.targetId,
        debitedAtGameSeconds: clock.gameSeconds,
        contextVersion: save.revision,
        hostRevision,
        pendingRequestIds: proposal.rollRequests.map((r) => r.requestId),
        consumedOutcomeIds: [],
        spellResistanceAlreadyPassed: false,
        finalized: false,
        lastPlayerView: structuredClone(proposal.playerView),
        lastGmAudit: structuredClone(proposal.gmPrivateAudit),
        updatedAt: ts,
      },
    };
    enqueueUtilityPendingRolls({
      utility,
      campaignSeed: exploration.campaignSeed,
      locationKey: effectiveLocationKey,
      ownerUserId: hero.ownerId,
      rollRequests: proposal.rollRequests,
      nowMs,
      forcePrivateVisibility: isPrivateSupply,
    });
  }

  if (proposal.status === "resolved" && supply && supplyKey) {
    if (
      proposal.playerView.outcomeKind === "purified" ||
      proposal.playerView.outcomeKind === "spoiled-unholy-or-significant"
    ) {
      const priorPurified =
        existingRecord?.outcomeKind === "purified" ? existingRecord.purifiedVolumeCubicFeet : 0;
      const newlyPurified = proposal.playerView.purifiedVolumeCubicFeet ?? 0;
      const cumulativePurified = Math.round((priorPurified + newlyPurified) * 1000) / 1000;
      const nextRemaining = Math.max(
        0,
        Math.round((proposal.playerView.remainingUntreatedCubicFeet ?? 0) * 1000) / 1000,
      );
      utility.purifiedTargetsByKey[supplyKey] = {
        targetId: supply.targetId,
        locationKey: effectiveLocationKey,
        scope: supplyScope,
        ...(isPrivateSupply && hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
        purifiedAtGameSeconds: clock.gameSeconds + EFFECT_ROUND_SECONDS,
        outcomeKind: proposal.playerView.outcomeKind,
        purifiedVolumeCubicFeet: cumulativePurified,
        remainingUntreatedCubicFeet: nextRemaining,
        actorHeroId: hero.id,
        updatedAt: ts,
      };
      if (
        isPrivateSupply &&
        nextRemaining <= 0 &&
        utility.contaminatedOwnSuppliesByKey?.[supplyKey]
      ) {
        const nextContams = { ...utility.contaminatedOwnSuppliesByKey };
        delete nextContams[supplyKey];
        utility.contaminatedOwnSuppliesByKey = nextContams;
      }
    }
    appendUtilityJournal(utility, [
      {
        id: `jrn:${castId}`,
        castId,
        spellId: "purify-food-and-drink",
        actorHeroId: hero.id,
        actorName: hero.name,
        ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
        audience: isPrivateSupply ? "player" : "table-public",
        kind: `purify-food-${proposal.playerView.outcomeKind}`,
        summaryPt: proposal.playerView.summaryPt,
        atGameSeconds: clock.gameSeconds + EFFECT_ROUND_SECONDS,
        createdAt: ts,
      },
    ]);
  }

  const nextSave = commitAtomicUtilityTransition({
    save,
    exploration,
    hero,
    spellId: "purify-food-and-drink",
    debit: casterBuilt.resolved.debit,
    slotCostDelta: proposal.slotCostDelta,
    elapsedDeltaSeconds: EFFECT_ROUND_SECONDS,
    ledgerSummaryPt: isPrivateSupply
      ? `${hero.name} conjurou Purificar Alimentos e Bebidas (suprimento pessoal).`
      : `${hero.name}: ${proposal.playerView.summaryPt}`,
    commandKey,
    timestamp: ts,
  });

  return { save: nextSave, result: proposal };
}

/**
 * Resolve de forma canônica, idempotente e sem re-rolagem um pedido de rolagem pendente
 * de R1 em exploração (Spellcraft da 3ª rodada de Detectar Magia, Glifo/Símbolo de Ler Magias,
 * ou RM/Vontade (objeto) de Purificar Alimentos).
 */
export function resolveExplorationUtilityRoll(
  save: CampaignSaveV1,
  cmd: {
    rollRequestId: string;
    requesterUserId?: string;
    requesterRole?: R1ViewerRole;
    expectedRollVersion?: number;
    source?: "manual" | "timeout";
    nowMs?: number;
    /** Exclusivo para testes determinísticos de borda (ex.: testar nat 20/nat 1 em save). Jamais exposto em API pública! */
    testNaturalD20Override?: number;
  },
  timestamp?: string,
): CampaignSaveV1 {
  const ts = nowIso(timestamp);
  const nowMs = cmd.nowMs ?? (Date.parse(ts) || 0);
  const utilityRef = save.exploration?.utilitySpells;
  if (!utilityRef) return save;

  const pendingReq = utilityRef.pendingRolls.find((r) => r.id === cmd.rollRequestId);
  if (!pendingReq) {
    // Idempotência: se já foi resolvido/expirado/cancelado, nunca re-rola!
    if (utilityRef.resolvedRolls.some((r) => r.id === cmd.rollRequestId)) {
      return save;
    }
    throw new Error("Pedido de rolagem utilitária não encontrado.");
  }

  if (pendingReq.status !== "pending" || !pendingReq.binding) {
    return save;
  }

  if (
    cmd.expectedRollVersion !== undefined &&
    pendingReq.version !== cmd.expectedRollVersion
  ) {
    throw new Error("Versão do pedido de rolagem utilitária desatualizada (CAS).");
  }

  const source = cmd.source ?? "manual";
  if (
    source !== "timeout" &&
    cmd.requesterRole !== "gm" &&
    cmd.requesterUserId &&
    pendingReq.authorizedOwnerUserId &&
    pendingReq.authorizedOwnerUserId !== cmd.requesterUserId
  ) {
    throw new Error("Apenas o dono autorizado pode resolver esta rolagem.");
  }

  if (source !== "timeout" && nowMs < pendingReq.availableAtMs) {
    throw new Error("A janela de rolagem ainda não está disponível.");
  }

  const effectiveSource: "manual" | "timeout" =
    pendingReq.deadlineAtMs !== null && nowMs >= pendingReq.deadlineAtMs ? "timeout" : source;

  const { exploration, utility } = ensureExplorationWithUtility(save);
  const binding = pendingReq.binding;
  const clock = readOfficialAuthoritativeClock(save);
  if (!clock) {
    throw new Error("Relógio oficial da Jornada ausente.");
  }

  // RNG canônico consumido SOMENTE na resolução (nunca pré-rolado, nunca re-rolado)
  const rng = createRng(binding.seed);
  const naturalD20 =
    cmd.testNaturalD20Override !== undefined
      ? cmd.testNaturalD20Override
      : rollD20(rng);
  const total = naturalD20 + pendingReq.bonus;
  const outcomeId = `srv-roll:${pendingReq.id}:v${pendingReq.version}`;
  const sealedOutcome = createAuthoritativeRollOutcome({
    outcomeId,
    castId: binding.castId,
    requestId: binding.r1RequestId,
    actorId: pendingReq.actorId,
    naturalD20,
    bonus: pendingReq.bonus,
    total,
    expectedContextVersion: binding.contextVersion,
    expectedHostRevision: binding.hostRevision,
    resolutionSource: effectiveSource,
    resolvedAtGameSeconds: clock.gameSeconds,
  });

  const finalizePending = (
    passed: boolean | undefined,
    summaryPt: string,
    cancelReason?: string,
  ): void => {
    const fallbackLabelPt =
      effectiveSource === "timeout" ? formatFallbackNoticePt(pendingReq.timeoutMs) : undefined;
    const archived: ExplorationUtilityPendingRoll = {
      ...pendingReq,
      status: cancelReason ? "cancelled" : effectiveSource === "timeout" ? "expired" : "resolved",
      ...(cancelReason ? { cancelReason } : { resolutionSource: effectiveSource }),
      resolvedAtMs: nowMs,
      ...(effectiveSource !== "timeout" && cmd.requesterUserId
        ? { resolvedByUserId: cmd.requesterUserId }
        : {}),
      version: pendingReq.version + 1,
      ...(!cancelReason
        ? {
            result: {
              naturalRolls: [naturalD20],
              natural: naturalD20,
              bonus: pendingReq.bonus,
              total,
              ...(pendingReq.dc !== undefined && pendingReq.dcVisibility === "public"
                ? { dc: pendingReq.dc }
                : {}),
              natural20: naturalD20 === 20,
              natural1: naturalD20 === 1,
              passed,
              summaryPt: `${summaryPt}${fallbackLabelPt ? ` [${fallbackLabelPt}]` : ""}`,
              ...(fallbackLabelPt ? { fallbackLabelPt } : {}),
            },
          }
        : {}),
    };
    utility.pendingRolls = utility.pendingRolls.filter((r) => r.id !== pendingReq.id);
    utility.resolvedRolls = [...utility.resolvedRolls, archived].slice(-MAX_UTILITY_RESOLVED_ROLLS);
  };

  if(binding.spellId==="detect-poison")throw new Error("Piloto Detectar Veneno não usa continuação de rolagem.");
  if (binding.spellId === "detect-magic") {
    const session = Object.values(utility.activeDetectMagicByHero).find(
      (s) => s.castId === binding.castId,
    );
    const { locationKey, profile, events } = resolveCurrentSceneProfile(save);
    const currentLocationKey = locationKey ?? `${save.activeChapterId}:scene`;
    const currentHostOrigin = session
      ? resolveHostAuthoritativeCasterOrigin(save, session.heroId, profile)
      : null;
    const frozenPos = session?.state.frozenRound3?.frozenCasterPosition;
    const originMovedSinceFreeze = Boolean(
      !currentHostOrigin ||
        !frozenPos ||
        currentHostOrigin.origin.x !== frozenPos.x ||
        currentHostOrigin.origin.y !== frozenPos.y ||
        currentHostOrigin.origin.elevationFeet !==
          ("elevationFeet" in frozenPos ? frozenPos.elevationFeet : 0),
    );

    if (
      !session ||
      !session.state.active ||
      !session.state.frozenRound3 ||
      session.state.frozenRound3.snapshotId !== binding.frozenRound3SnapshotId ||
      session.locationKey !== currentLocationKey ||
      originMovedSinceFreeze ||
      clock.gameSeconds !== session.state.frozenRound3.frozenAtGameSeconds
    ) {
      finalizePending(undefined, "Snapshot da 3ª rodada invalidado.", "snapshot-invalidated");
      return {
        ...save,
        exploration,
        revision: save.revision + 1,
        updatedAt: ts,
      };
    }

    const hero = save.party.find((m) => m.id === session.heroId)!;
    const casterBuilt = buildStoryCasterContext({
      save,
      hero,
      spellId: "detect-magic",
      hostRevision: session.state.hostRevision,
      position: session.state.frozenRound3.frozenCasterPosition
        ? {
            x: session.state.frozenRound3.frozenCasterPosition.x,
            y: session.state.frozenRound3.frozenCasterPosition.y,
            elevationFeet:
              "elevationFeet" in session.state.frozenRound3.frozenCasterPosition
                ? session.state.frozenRound3.frozenCasterPosition.elevationFeet
                : 0,
          }
        : undefined,
      allowContinuationWithoutSlot: {
        preparedOccurrenceId: session.state.preparedOccurrenceId,
        casterClassList: session.state.casterClassList,
        preparedCircle: session.state.preparedCircle,
      },
    });
    if (!casterBuilt.ok) {
      finalizePending(undefined, casterBuilt.reasonPt, "caster-unavailable");
      return { ...save, exploration, revision: save.revision + 1, updatedAt: ts };
    }

    const sealedSlice = buildSealedDetectMagicSliceFromScene({
      profile,
      events,
      contextVersion: session.state.frozenRound3.frozenContextVersion,
      hostRevision: session.state.frozenRound3.frozenHostRevision,
    });

    const proposal = dispatchR1UtilityProposal({
      kind: "detect-magic:advance",
      state: session.state,
      input: {
        commandId: `dm-roll:${pendingReq.id}`,
        action: "resolve-round3-rolls",
        expectedStateVersion: session.state.stateVersion,
        expectedHostRevision: session.state.hostRevision,
        caster: casterBuilt.resolved.casterContext,
        clock: {
          gameSeconds: session.state.frozenRound3.frozenAtGameSeconds,
          clockSource: "journey-clock",
          clockRevision: save.revision,
        },
        coneFacingDeg: session.state.frozenRound3.frozenConeFacingDeg,
        authorizedSlice: sealedSlice,
        authoritativeRollOutcomes: [sealedOutcome],
      },
    }) as DetectMagicResult;

    if (proposal.status === "rejected" || !proposal.nextState) {
      finalizePending(
        undefined,
        proposal.rejectionReasonPt ?? "Snapshot da 3ª rodada invalidado.",
        proposal.rejectionCode ?? "invalidated",
      );
      return { ...save, exploration, revision: save.revision + 1, updatedAt: ts };
    }

    const resolvedEntry = proposal.nextState.frozenRound3?.entries.find(
      (e) => e.rollRequest?.requestId === binding.r1RequestId,
    );
    const passed = Boolean(resolvedEntry?.resolvedOutcome?.passed);

    utility.activeDetectMagicByHero[hero.id] = {
      ...session,
      state: structuredClone(proposal.nextState),
      lastPlayerView: structuredClone(proposal.playerView),
      lastGmAudit: structuredClone(proposal.gmPrivateAudit),
      updatedAt: ts,
    };

    finalizePending(
      passed,
      `${pendingReq.actorName}: Identificar Magia d20 ${naturalD20} ${pendingReq.bonus >= 0 ? `+ ${pendingReq.bonus}` : `− ${Math.abs(pendingReq.bonus)}`} = ${total} (${passed && resolvedEntry?.identifiedSchool ? `escola ${resolvedEntry.identifiedSchool}` : "escola não identificada"})`,
    );

    appendUtilityJournal(utility, [
      {
        id: `jrn:${binding.castId}:roll:${pendingReq.id}`,
        castId: binding.castId,
        spellId: "detect-magic",
        actorHeroId: hero.id,
        actorName: hero.name,
        ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
        audience: "player",
        kind: "detect-magic-school-roll",
        summaryPt:
          passed && resolvedEntry?.identifiedSchool
            ? `${hero.name} identificou a escola da ${resolvedEntry.auraHandle}: ${resolvedEntry.identifiedSchool}.`
            : `${hero.name} não conseguiu identificar a escola da aura.`,
        atGameSeconds: clock.gameSeconds,
        createdAt: ts,
      },
    ]);

    return { ...save, exploration, revision: save.revision + 1, updatedAt: ts };
  }

  if (binding.spellId === "read-magic") {
    const hero = save.party.find((m) => m.id === pendingReq.actorId);
    if (!hero) {
      finalizePending(undefined, "Conjurador indisponível.", "caster-missing");
      return { ...save, exploration, revision: save.revision + 1, updatedAt: ts };
    }
    const activeState = utility.activeReadMagicByHero[hero.id] ?? null;
    const rawInsc = findAuthorizedInscriptionForHero(save, hero, binding.targetRefId).spec;
    if (!rawInsc) {
      finalizePending(undefined, "Inscrição indisponível nesta cena.", "inscription-missing");
      return { ...save, exploration, revision: save.revision + 1, updatedAt: ts };
    }

    const rmList = resolveHeroReadMagicContinuationList(hero);
    const casterBuilt = buildStoryCasterContext({
      save,
      hero,
      spellId: "read-magic",
      hostRevision: binding.hostRevision,
      allowContinuationWithoutSlot: {
        preparedOccurrenceId: activeState?.preparedOccurrenceId ?? `fam:${hero.id}`,
        casterClassList: rmList.casterClassList,
        preparedCircle: rmList.preparedCircle,
      },
    });
    if (!casterBuilt.ok) {
      finalizePending(undefined, casterBuilt.reasonPt, "caster-unavailable");
      return { ...save, exploration, revision: save.revision + 1, updatedAt: ts };
    }

    const proposal = dispatchR1UtilityProposal({
      kind: "read-magic:evaluate",
      input: {
        commandId: `rm-roll:${pendingReq.id}`,
        castId: binding.castId,
        contextVersion: binding.contextVersion,
        hostRevision: binding.hostRevision,
        ...(activeState ? { expectedStateVersion: activeState.stateVersion } : {}),
        caster: casterBuilt.resolved.casterContext,
        clock,
        activeState,
        inscription: createServerAuthorizedInscription(rawInsc),
        authoritativeRollOutcome: sealedOutcome,
      },
    }) as ReadMagicEvaluateResult;

    if (proposal.status === "rejected") {
      finalizePending(undefined, proposal.rejectionReasonPt ?? "Rolagem recusada.", proposal.rejectionCode ?? "rejected");
      return { ...save, exploration, revision: save.revision + 1, updatedAt: ts };
    }

    if (proposal.nextState) {
      utility.activeReadMagicByHero[hero.id] = structuredClone(proposal.nextState);
    }
    utility.lastReadMagicViewByHero = {
      ...(utility.lastReadMagicViewByHero ?? {}),
      [hero.id]: structuredClone(proposal.playerView),
    };
    utility.lastReadMagicAuditByHero = {
      ...(utility.lastReadMagicAuditByHero ?? {}),
      [hero.id]: structuredClone(proposal.gmPrivateAudit),
    };

    const passed = proposal.playerView.deciphered;
    finalizePending(
      passed,
      `${hero.name}: Identificar Magia d20 ${naturalD20} + ${pendingReq.bonus} = ${total} (${passed ? "identificado" : "falha"})`,
    );

    appendUtilityJournal(utility, [
      {
        id: `jrn:${binding.castId}:roll:${pendingReq.id}`,
        castId: binding.castId,
        spellId: "read-magic",
        actorHeroId: hero.id,
        actorName: hero.name,
        ...(hero.ownerId ? { ownerUserId: hero.ownerId } : {}),
        audience: "player",
        kind: "read-magic-glyph-roll",
        summaryPt: proposal.playerView.summaryPt,
        atGameSeconds: clock.gameSeconds,
        createdAt: ts,
      },
    ]);

    return { ...save, exploration, revision: save.revision + 1, updatedAt: ts };
  }

  // Purify Food and Drink: reconstroi ledger autoritativo selado do servidor (zero slot extra!)
  const persistedLedger: PersistedPurifyLedger | undefined =
    utility.purifyLedgersByCastId?.[binding.castId];
  if (!persistedLedger || persistedLedger.finalized) {
    finalizePending(undefined, "Cast de Purificar Alimentos já finalizado.", "already-finalized");
    return { ...save, exploration, revision: save.revision + 1, updatedAt: ts };
  }

  const casterHero = save.party.find((m) => m.id === persistedLedger.heroId);
  const supply = casterHero
    ? findAuthorizedPurifySupplyForHero(save, casterHero, persistedLedger.targetId)
    : null;
  if (!casterHero || !supply) {
    finalizePending(undefined, "Alvo de Purificar Alimentos indisponível.", "target-missing");
    return { ...save, exploration, revision: save.revision + 1, updatedAt: ts };
  }

  const casterBuilt = buildStoryCasterContext({
    save,
    hero: casterHero,
    spellId: "purify-food-and-drink",
    hostRevision: persistedLedger.hostRevision,
    allowContinuationWithoutSlot: {
      preparedOccurrenceId: persistedLedger.preparedOccurrenceId,
      casterClassList: persistedLedger.casterClassList,
      preparedCircle: persistedLedger.preparedCircle,
    },
  });
  if (!casterBuilt.ok) {
    finalizePending(undefined, casterBuilt.reasonPt, "caster-unavailable");
    return { ...save, exploration, revision: save.revision + 1, updatedAt: ts };
  }

  const sealedLedger = createAuthoritativeSlotDebitLedger({
    ledgerId: persistedLedger.ledgerId,
    castId: persistedLedger.castId,
    spellId: "purify-food-and-drink",
    casterId: casterHero.id,
    preparedOccurrenceId: persistedLedger.preparedOccurrenceId,
    casterClassList: persistedLedger.casterClassList,
    preparedCircle: persistedLedger.preparedCircle,
    targetRefId: persistedLedger.targetId,
    debitedAtGameSeconds: persistedLedger.debitedAtGameSeconds,
    contextVersion: persistedLedger.contextVersion,
    hostRevision: persistedLedger.hostRevision,
    pendingRequestIds: persistedLedger.pendingRequestIds,
    consumedOutcomeIds: persistedLedger.consumedOutcomeIds,
    spellResistanceAlreadyPassed: persistedLedger.spellResistanceAlreadyPassed,
    finalized: persistedLedger.finalized,
  });

  const proposal = dispatchR1UtilityProposal({
    kind: "purify-food-and-drink:resolve",
    input: {
      commandId: `pf-roll:${pendingReq.id}`,
      castId: persistedLedger.castId,
      contextVersion: persistedLedger.contextVersion,
      hostRevision: persistedLedger.hostRevision,
      caster: casterBuilt.resolved.casterContext,
      clock,
      target: {
        targetId: supply.targetId,
        labelPt: supply.labelPt,
        modelPresent: supply.modelPresent,
        category: supply.category,
        contaminations: supply.contaminations,
        volumeCubicFeet: supply.volumeCubicFeet,
        volumeGallons: supply.volumeGallons,
        divisible: supply.divisible,
        position: supply.position,
        distanceFeet: supply.distanceFeet,
        hasLineOfEffect: supply.hasLineOfEffect,
        attendance: supply.attendance,
        bearerActorId: supply.bearerActorId,
        bearerActorName: supply.bearerActorName,
        objectWillSaveBonus: supply.objectWillSaveBonus,
        spellResistance: supply.spellResistance,
      },
      continuationLedger: sealedLedger,
      authoritativeRollOutcomes: [sealedOutcome],
    },
  }) as PurifyFoodResult;

  if (proposal.status === "rejected") {
    finalizePending(undefined, proposal.rejectionReasonPt ?? "Rolagem recusada.", proposal.rejectionCode ?? "rejected");
    return { ...save, exploration, revision: save.revision + 1, updatedAt: ts };
  }

  const srPassed =
    proposal.resolvedSubsteps?.spellResistancePassed ?? persistedLedger.spellResistanceAlreadyPassed;
  const passedRoll =
    pendingReq.kind === "spell-resistance"
      ? Boolean(srPassed)
      : proposal.playerView.outcomeKind === "negated-by-will-save";

  const updatedLedger: PersistedPurifyLedger = {
    ...persistedLedger,
    pendingRequestIds: proposal.rollRequests.map((r) => r.requestId),
    consumedOutcomeIds: [...persistedLedger.consumedOutcomeIds, ...proposal.newlyConsumedOutcomeIds],
    spellResistanceAlreadyPassed: Boolean(srPassed),
    finalized: proposal.castFinalized,
    lastPlayerView: structuredClone(proposal.playerView),
    lastGmAudit: structuredClone(proposal.gmPrivateAudit),
    updatedAt: ts,
  };
  utility.purifyLedgersByCastId = {
    ...(utility.purifyLedgersByCastId ?? {}),
    [persistedLedger.castId]: updatedLedger,
  };

  finalizePending(
    passedRoll,
    pendingReq.kind === "spell-resistance"
      ? `${casterHero.name}: Resistência à Magia d20 ${naturalD20} + ${pendingReq.bonus} = ${total} (${passedRoll ? "superou RM" : "resistido por RM"})`
      : `${pendingReq.actorName}: Vontade (objeto) d20 ${naturalD20} + ${pendingReq.bonus} = ${total} (${passedRoll ? "resistiu" : "falhou"})`,
  );

  const isPrivateSupply =
    supply.sourceKind === "private-own-inventory" ||
    supply.targetId.startsWith("own-supply:") ||
    supply.targetId.startsWith("own-bag-supply:");

  if (proposal.status === "awaiting-rolls" && proposal.rollRequests.length > 0) {
    enqueueUtilityPendingRolls({
      utility,
      campaignSeed: exploration.campaignSeed,
      locationKey: persistedLedger.locationKey,
      ownerUserId: casterHero.ownerId,
      rollRequests: proposal.rollRequests,
      nowMs,
      forcePrivateVisibility: isPrivateSupply,
    });
  }

  if (proposal.status === "resolved") {
    const supplyKey = isPrivateSupply
      ? `${casterHero.id}::${supply.targetId}`
      : `${persistedLedger.locationKey}::${supply.targetId}`;
    const existingRecord = utility.purifiedTargetsByKey[supplyKey];
    if (
      proposal.playerView.outcomeKind === "purified" ||
      proposal.playerView.outcomeKind === "spoiled-unholy-or-significant"
    ) {
      const priorPurified =
        existingRecord?.outcomeKind === "purified" ? existingRecord.purifiedVolumeCubicFeet : 0;
      const newlyPurified = proposal.playerView.purifiedVolumeCubicFeet ?? 0;
      const cumulativePurified = Math.round((priorPurified + newlyPurified) * 1000) / 1000;
      const nextRemaining = Math.max(
        0,
        Math.round((proposal.playerView.remainingUntreatedCubicFeet ?? 0) * 1000) / 1000,
      );
      utility.purifiedTargetsByKey[supplyKey] = {
        targetId: supply.targetId,
        locationKey: persistedLedger.locationKey,
        scope: isPrivateSupply ? "private-own-inventory" : "scene-authorized",
        ...(isPrivateSupply && casterHero.ownerId ? { ownerUserId: casterHero.ownerId } : {}),
        purifiedAtGameSeconds: clock.gameSeconds,
        outcomeKind: proposal.playerView.outcomeKind,
        purifiedVolumeCubicFeet: cumulativePurified,
        remainingUntreatedCubicFeet: nextRemaining,
        actorHeroId: casterHero.id,
        updatedAt: ts,
      };
      if (
        isPrivateSupply &&
        nextRemaining <= 0 &&
        utility.contaminatedOwnSuppliesByKey?.[supplyKey]
      ) {
        const nextContams = { ...utility.contaminatedOwnSuppliesByKey };
        delete nextContams[supplyKey];
        utility.contaminatedOwnSuppliesByKey = nextContams;
      }
    }
    appendUtilityJournal(utility, [
      {
        id: `jrn:${persistedLedger.castId}:final`,
        castId: persistedLedger.castId,
        spellId: "purify-food-and-drink",
        actorHeroId: casterHero.id,
        actorName: casterHero.name,
        ...(casterHero.ownerId ? { ownerUserId: casterHero.ownerId } : {}),
        audience: isPrivateSupply ? "player" : "table-public",
        kind: `purify-food-${proposal.playerView.outcomeKind}`,
        summaryPt: proposal.playerView.summaryPt,
        atGameSeconds: clock.gameSeconds,
        createdAt: ts,
      },
    ]);
  }

  return { ...save, exploration, revision: save.revision + 1, updatedAt: ts };
}

/** Expira automaticamente rolagens utilitárias vencidas após o deadline de 10s. */
export function expireExplorationUtilityRolls(
  save: CampaignSaveV1,
  nowMs: number,
  timestamp?: string,
): { save: CampaignSaveV1; changed: boolean } {
  const pending = save.exploration?.utilitySpells?.pendingRolls ?? [];
  const due = pending.filter(
    (r) => r.status === "pending" && r.deadlineAtMs !== null && nowMs >= r.deadlineAtMs,
  );
  if (due.length === 0) return { save, changed: false };

  let current = save;
  for (const roll of due) {
    current = resolveExplorationUtilityRoll(
      current,
      {
        rollRequestId: roll.id,
        source: "timeout",
        nowMs,
      },
      timestamp,
    );
  }
  return { save: current, changed: current !== save };
}

function sanitizeUtilityRollForViewer(
  roll: ExplorationUtilityPendingRoll,
  viewerRole: R1ViewerRole,
  viewerUserId?: string | null,
  viewerHeroId?: string | null,
): ExplorationUtilityPendingRoll | null {
  if (viewerRole === "gm") {
    return structuredClone(roll);
  }
  const isOwner =
    (viewerHeroId && roll.actorId === viewerHeroId) ||
    (viewerUserId && roll.authorizedOwnerUserId === viewerUserId);
  if (roll.visibility === "gm-only") return null;
  if (roll.visibility === "owner-and-gm" && !isOwner) return null;

  const { binding: _serverBinding, ...safe } = structuredClone(roll);
  void _serverBinding;
  if (safe.dcVisibility !== "public") {
    delete safe.dc;
    if (safe.result) {
      delete safe.result.dc;
    }
  }
  return safe;
}

/**
 * Sanitiza `ExplorationUtilityState` para persistência/transporte em `projectCoopStateForPlayer`,
 * garantindo allowlist rigorosa por viewer: sem auditorias GM, sem `purifyLedgersByCastId`,
 * sem `binding`/`seed`, sem CDs secretas e sem vazamento de percepções privadas entre jogadores.
 */
export function sanitizeExplorationUtilityStateForViewer(
  utility: ExplorationUtilityState | undefined,
  opts: {
    viewerRole: R1ViewerRole;
    viewerUserId?: string | null;
    viewerHeroId?: string | null;
  },
): ExplorationUtilityState | undefined {
  if (!utility) return undefined;
  if (opts.viewerRole === "gm") return structuredClone(utility);

  const safeDetect: Record<string, PersistedDetectMagicSession> = {};
  for (const [heroId, session] of Object.entries(utility.activeDetectMagicByHero)) {
    const isOwner =
      heroId === opts.viewerHeroId ||
      (opts.viewerUserId && session.ownerUserId === opts.viewerUserId);
    if (!isOwner) continue;
    const { lastGmAudit: _gmAudit, ...safeSession } = structuredClone(session);
    void _gmAudit;
    // Remove fingerprints do slice (contêm metadados internos de candidatos filtrados) e detalhes GM do snapshot
    safeSession.state = {
      ...safeSession.state,
      lastSliceFingerprint: "",
      ...(safeSession.state.frozenRound3
        ? {
            frozenRound3: {
              ...safeSession.state.frozenRound3,
              snapshotId: "",
              frozenSliceFingerprint: "",
              dispositions: [],
              entries: safeSession.state.frozenRound3.entries.map((e) => ({
                ...e,
                candidateId: e.auraHandle,
                gmLabelPt: "",
                trueSchool: undefined,
                spellcraftDc: undefined,
                rollRequest: undefined,
              })),
            },
          }
        : {}),
    };
    safeDetect[heroId] = safeSession;
  }

  const safeRead: Record<string, ReadMagicActiveState> = {};
  for (const [heroId, st] of Object.entries(utility.activeReadMagicByHero)) {
    if (heroId === opts.viewerHeroId) {
      safeRead[heroId] = structuredClone(st);
    }
  }

  const safeKnown: Record<string, string[]> = {};
  if (opts.viewerHeroId && utility.knownInscriptionsByHero[opts.viewerHeroId]) {
    safeKnown[opts.viewerHeroId] = [...utility.knownInscriptionsByHero[opts.viewerHeroId]!];
  }

  const safeLastReadView: Record<string, ReadMagicPlayerView> = {};
  if (opts.viewerHeroId && utility.lastReadMagicViewByHero?.[opts.viewerHeroId]) {
    safeLastReadView[opts.viewerHeroId] = structuredClone(
      utility.lastReadMagicViewByHero[opts.viewerHeroId]!,
    );
  }

  const safePending = utility.pendingRolls
    .map((r) => sanitizeUtilityRollForViewer(r, "player", opts.viewerUserId, opts.viewerHeroId))
    .filter((r): r is ExplorationUtilityPendingRoll => r !== null);

  const safeResolved = utility.resolvedRolls
    .map((r) => sanitizeUtilityRollForViewer(r, "player", opts.viewerUserId, opts.viewerHeroId))
    .filter((r): r is ExplorationUtilityPendingRoll => r !== null);

  const safeJournal = utility.journal.filter((entry) => {
    if (entry.audience === "gm-only") return false;
    if (entry.audience === "table-public") return true;
    return (
      entry.actorHeroId === opts.viewerHeroId ||
      (opts.viewerUserId && entry.ownerUserId === opts.viewerUserId)
    );
  });

  const safeAdjudications = utility.manualAdjudications
    .filter(
      (adj) =>
        adj.actorHeroId === opts.viewerHeroId ||
        (opts.viewerUserId && adj.ownerUserId === opts.viewerUserId),
    )
    .map((adj) => ({
      ...adj,
      // Para jogador, remove códigos/dicas internas GM (ex.: cursed-scroll-trigger-risk, barreiras/armadilhas ocultas)
      adjudications: [],
    }));

  // Permite apenas suprimentos privados do PRÓPRIO viewer e suprimentos de cena explicitamente autorizados.
  const safePurifiedTargets: Record<string, PurifiedSupplyRecord> = {};
  for (const [key, rec] of Object.entries(utility.purifiedTargetsByKey)) {
    if (isPrivateSupplyKeyOrRecord(key, rec)) {
      const isOwner =
        rec.actorHeroId === opts.viewerHeroId ||
        Boolean(opts.viewerUserId && rec.ownerUserId === opts.viewerUserId);
      if (!isOwner) continue;
      safePurifiedTargets[key] = structuredClone(rec);
    } else if (isAuthorizedSceneSupplyTarget(rec.locationKey, rec.targetId)) {
      safePurifiedTargets[key] = structuredClone(rec);
    }
  }

  const safeContaminatedOwn: Record<string, ContaminatedOwnSupplyRecord> = {};
  for (const [key, rec] of Object.entries(utility.contaminatedOwnSuppliesByKey ?? {})) {
    const isOwner =
      rec.ownerHeroId === opts.viewerHeroId ||
      Boolean(opts.viewerUserId && rec.ownerUserId === opts.viewerUserId);
    if (!isOwner) continue;
    safeContaminatedOwn[key] = structuredClone(rec);
  }

  return {
    version: utility.version,
    // Contador monotônico interno do servidor zerado na visão de jogador para impedir
    // inferência lateral de ações privadas executadas por outro jogador.
    actionSeq: 0,
    settledCommandKeys: [],
    activeDetectMagicByHero: safeDetect,
    activeReadMagicByHero: safeRead,
    knownInscriptionsByHero: safeKnown,
    ...(Object.keys(safeContaminatedOwn).length > 0
      ? { contaminatedOwnSuppliesByKey: safeContaminatedOwn }
      : {}),
    purifiedTargetsByKey: safePurifiedTargets,
    pendingRolls: safePending,
    resolvedRolls: safeResolved,
    manualAdjudications: safeAdjudications,
    journal: safeJournal,
    lastReadMagicViewByHero: safeLastReadView,
  };
}

/** Constrói o DTO tipado pronto para renderização/consumo por papel (`player` vs `gm`). */
export function projectExplorationUtilityForViewer(
  save: CampaignSaveV1,
  opts: {
    viewerRole: R1ViewerRole;
    viewerUserId?: string | null;
    viewerHeroId?: string | null;
  },
): ProjectedExplorationUtilityView {
  const { locationKey, profile, events } = resolveCurrentSceneProfile(save);
  const effectiveLocationKey = locationKey ?? `${save.activeChapterId}:scene`;
  const rawUtility = save.exploration?.utilitySpells;
  const sanitized = sanitizeExplorationUtilityStateForViewer(rawUtility, opts);
  const viewerHero = opts.viewerHeroId
    ? save.party.find((h) => h.id === opts.viewerHeroId) ?? null
    : null;
  const elapsed = save.journeyClock?.elapsedSeconds ?? 0;

  const dmSession =
    opts.viewerHeroId && sanitized?.activeDetectMagicByHero[opts.viewerHeroId]
      ? sanitized.activeDetectMagicByHero[opts.viewerHeroId]!
      : null;
  const rmState =
    opts.viewerHeroId && sanitized?.activeReadMagicByHero[opts.viewerHeroId]
      ? sanitized.activeReadMagicByHero[opts.viewerHeroId]!
      : null;
  const knownIds =
    opts.viewerHeroId && sanitized?.knownInscriptionsByHero[opts.viewerHeroId]
      ? [...sanitized.knownInscriptionsByHero[opts.viewerHeroId]!]
      : [];

  const readableInscriptions: ProjectedExplorationUtilityView["readableInscriptions"] = [];
  for (const insc of profile?.inscriptions ?? []) {
    const unlocked = !insc.unlockEventId || events.has(insc.unlockEventId);
    const accessible = insc.unlockEventId ? unlocked : insc.accessAuthorized;
    if (opts.viewerRole === "player" && !accessible) continue;
    readableInscriptions.push({
      inscriptionId: insc.inscriptionId,
      objectLabelPt: insc.objectLabelPt,
      source: "scene",
      requiresExplicitInteraction: Boolean(insc.requiresExplicitInteraction || insc.kind === "unknown-rune"),
      alreadyFamiliar: knownIds.includes(insc.inscriptionId),
    });
  }
  if (viewerHero) {
    for (const ownScroll of listHeroOwnedScrollInscriptions(viewerHero)) {
      readableInscriptions.push({
        inscriptionId: ownScroll.inscriptionId,
        objectLabelPt: ownScroll.objectLabelPt,
        source: "own-inventory",
        requiresExplicitInteraction: false,
        alreadyFamiliar: knownIds.includes(ownScroll.inscriptionId),
      });
    }
  }

  const purifyTargets: ProjectedExplorationUtilityView["purifyTargets"] = [];
  for (const sup of profile?.supplies ?? []) {
    const rec = sanitized?.purifiedTargetsByKey[`${effectiveLocationKey}::${sup.targetId}`];
    const hasContam = Boolean(
      (sup.contaminations && sup.contaminations.length > 0) ||
        sup.category === "unholy-water" ||
        sup.category === "significant-sacred-or-ritual-substance",
    );
    const remaining =
      rec?.outcomeKind === "purified"
        ? rec.remainingUntreatedCubicFeet
        : sup.volumeCubicFeet;
    const fullyPurified = Boolean(
      rec?.outcomeKind === "purified" && rec.remainingUntreatedCubicFeet <= 0,
    );
    const partiallyPurified = Boolean(
      rec?.outcomeKind === "purified" && rec.remainingUntreatedCubicFeet > 0,
    );
    purifyTargets.push({
      targetId: sup.targetId,
      labelPt: sup.labelPt,
      source: "scene",
      category: sup.category,
      contaminationState: hasContam ? "contaminated" : "clean-or-unknown",
      modelPresent: sup.modelPresent && sup.volumeCubicFeet !== undefined,
      ...(sup.volumeCubicFeet !== undefined ? { volumeCubicFeet: sup.volumeCubicFeet } : {}),
      purified: fullyPurified,
      partiallyPurified,
      ...(remaining !== undefined ? { remainingUntreatedCubicFeet: remaining } : {}),
      spoiled: rec?.outcomeKind === "spoiled-unholy-or-significant",
    });
  }
  if (viewerHero) {
    const ownContams = getHeroContaminatedOwnSuppliesMap(sanitized, viewerHero.id);
    for (const ownSup of listHeroOwnedPurifySupplies(viewerHero, ownContams)) {
      const rec = sanitized?.purifiedTargetsByKey[`${viewerHero.id}::${ownSup.targetId}`];
      const remaining =
        rec?.outcomeKind === "purified"
          ? rec.remainingUntreatedCubicFeet
          : ownSup.volumeCubicFeet;
      const fullyPurified = Boolean(
        rec?.outcomeKind === "purified" && rec.remainingUntreatedCubicFeet <= 0,
      );
      const partiallyPurified = Boolean(
        rec?.outcomeKind === "purified" && rec.remainingUntreatedCubicFeet > 0,
      );
      purifyTargets.push({
        targetId: ownSup.targetId,
        labelPt: ownSup.labelPt,
        source: "own-inventory",
        category: ownSup.category,
        contaminationState: ownSup.contaminationState ?? "clean-or-unknown",
        modelPresent: ownSup.modelPresent,
        ...(ownSup.quantity !== undefined ? { quantity: ownSup.quantity } : {}),
        ...(ownSup.volumeCubicFeet !== undefined ? { volumeCubicFeet: ownSup.volumeCubicFeet } : {}),
        purified: fullyPurified,
        partiallyPurified,
        ...(remaining !== undefined ? { remainingUntreatedCubicFeet: remaining } : {}),
        spoiled: rec?.outcomeKind === "spoiled-unholy-or-significant",
      });
    }
  }

  const gmPrivate =
    opts.viewerRole === "gm" && rawUtility
      ? {
          detectMagicAudit: opts.viewerHeroId
            ? rawUtility.activeDetectMagicByHero[opts.viewerHeroId]?.lastGmAudit
            : undefined,
          readMagicAudit: opts.viewerHeroId
            ? rawUtility.lastReadMagicAuditByHero?.[opts.viewerHeroId]
            : undefined,
          purifyAudits: Object.fromEntries(
            Object.entries(rawUtility.purifyLedgersByCastId ?? {})
              .filter(([, l]) => Boolean(l.lastGmAudit))
              .map(([castId, l]) => [castId, l.lastGmAudit!]),
          ),
        }
      : undefined;

  return {
    viewerRole: opts.viewerRole,
    locationKey,
    activeDetectMagic: dmSession
      ? {
          castId: dmSession.castId,
          scanId: dmSession.scanId,
          stateVersion: dmSession.state.stateVersion,
          hostRevision: dmSession.state.hostRevision,
          active: dmSession.state.active && elapsed < dmSession.state.expiresAtGameSeconds,
          studyRound: dmSession.state.active ? dmSession.state.consecutiveStudyRounds : 0,
          coneFacingDeg: dmSession.state.coneFacingDeg,
          remainingSeconds: Math.max(0, dmSession.state.expiresAtGameSeconds - elapsed),
          playerView: dmSession.lastPlayerView,
          ...(dmSession.invalidatedReasonPt
            ? { invalidatedReasonPt: dmSession.invalidatedReasonPt }
            : {}),
        }
      : null,
    activeReadMagic: rmState
      ? {
          castId: rmState.castId,
          effectId: rmState.effectId,
          stateVersion: rmState.stateVersion,
          active: rmState.active && elapsed < rmState.expiresAtGameSeconds,
          remainingSeconds: Math.max(0, rmState.expiresAtGameSeconds - elapsed),
          lastPlayerView: opts.viewerHeroId
            ? sanitized?.lastReadMagicViewByHero?.[opts.viewerHeroId]
            : undefined,
        }
      : null,
    knownInscriptionIds: knownIds,
    readableInscriptions,
    purifyTargets,
    pendingRolls: sanitized?.pendingRolls ?? [],
    resolvedRolls: sanitized?.resolvedRolls ?? [],
    manualAdjudications: (sanitized?.manualAdjudications ?? []).map((a) => ({
      id: a.id,
      spellId: a.spellId,
      atGameSeconds: a.atGameSeconds,
      playerNoticePt: a.playerNoticePt,
      codes:
        opts.viewerRole === "gm"
          ? a.adjudications.map((item) => item.code)
          : [],
    })),
    journal: sanitized?.journal ?? [],
    ...(gmPrivate ? { gmPrivate } : {}),
  };
}
