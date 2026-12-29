import { combatantFromBuild, summarizeBuild } from "@/lib/game/build-character";
import {
  advanceHeroVitalsGameTime,
  initialHeroVitals,
  reconcileCombatConsumablesOnBuild,
} from "@/lib/game/gm-campaign/engine";
import { SPELL_DOMAIN_GM_APPROVAL_ID } from "@/lib/data/compendium/glossary";
import { effectiveDomains } from "@/lib/game/multiclass";
import {
  ANYSPELL_PREPARATION_MINUTES,
  anyspellDomainEntryId,
  anyspellSpecForCircle,
} from "@/lib/rules/anyspell";
import { applyAction, getLegalActions } from "@/lib/rules/combat/engine";
import { DEFAULT_NEW_COMBAT_RULES } from "@/lib/rules/combat/maneuvers";
import {
  buildCompanionCombatantsForParty,
  dedupeCombatantsByCompanion,
} from "@/lib/rules/companions";
import { canAct, hasCondition } from "@/lib/rules/conditions";
import { createRng } from "@/lib/rules/dice";
import { EFFECT_ROUND_SECONDS } from "@/lib/rules/effect-duration";
import { chebyshevSquares } from "@/lib/rules/grid";
import { canonicalizeSpellId, spellMandatoryResourceBlockReason } from "@/lib/rules/spells/runtime-contract";
import { getSpell } from "@/lib/rules/spells/catalog";
import { getP1bMaxTargets, getP1bMaxSpreadFeet, isP1bMultiTargetSpell } from "@/lib/rules/spells/p1b-rules";
import { effectiveSpellCasterLevel } from "@/lib/rules/combat/spell-cast-metrics";
import { combatDistanceFeet } from "@/lib/rules/terrain";
import {
  CLERIC_SPONTANEOUS_CURES,
  isLivingCureTarget,
  resolveClericCureConversion,
} from "@/lib/rules/spells/cleric-cure-conversion";
import { resolveCombatConsumableFromInstance, resolveCombatConsumableFromLegacyId } from "@/lib/rules/spells/consumables";
import { getSpellEffect } from "@/lib/rules/spells/effects";
import { metamagicCost, validateDivineMetamagic, validateSceneBuffEntry, type DurationMetamagic } from "@/lib/rules/spells/metamagic";
import {
  listEligibleOwnWrittenAnyspellOptions,
  prepareAnyspellOnBuild,
} from "@/lib/server/anyspell";
import type {
  Ability,
  ArcaneSpellListId,
  ArenaMap,
  CharacterBuild,
  CombatAction,
  CombatEvent,
  CombatState,
  Combatant,
  EnergyProtectionType,
  HeroVitals,
  Position,
} from "@/lib/rules/types";
import {
  getActiveStoryCompanionsForParty,
  syncStoryCompanionsFromCombat,
} from "./companions";
import {
  advanceJourneyClock,
  advanceJourneyGameTime,
  appendLedgerEntry,
  applyStoryHeroVitalsToCombatant,
  canHeroActConsciously,
  clearAuthoritativePrepWindows,
  computeUnbuffedBaseMaxHp,
  createInitialJourneyClock,
  createInitialJourneyResources,
  extractCanonicalStoryHeroVitals,
  JOURNEY_RESOURCES_VERSION,
  RECENT_CASTING_WINDOW_SECONDS,
} from "./journey-resources";
import { hasBlockingPostCombatSecondaryEncounter } from "./post-combat-mimic";
import type { CampaignSaveV1 } from "./types";
import {planStorySanctifiedExpiry,settleStoryJourneySacrifice,SANCTIFIED_CHRONOLOGY_ERROR} from "./sanctified-clock/story-host";

/**
 * Magias seguras e não hostis homologadas para preparação e recuperação fora de combate
 * no Modo História (curas, restaurações sem componente bloqueado, limpezas de condição e
 * pré-buffs legais). Toda execução continua delegada ao motor canônico `applyAction`.
 */
export const OUT_OF_COMBAT_SAFE_BUFF_SPELLS: ReadonlySet<string> = new Set([
  // Buffs divinos de cena (espelho de validateSceneBuffEntry)
  "divine-favor",
  "divine-power",
  "bless",
  "prayer",
  "recitation",
  "righteous-wrath-of-the-faithful",
  "bulls-strength",
  "cats-grace",
  "bears-endurance",
  "foxs-cunning",
  "owls-wisdom",
  "eagles-splendor",
  "barkskin",
  "shield-of-faith",
  "magic-vestment",
  "aid",
  "resistance",
  "magic-weapon",
  "magic-weapon-greater",
  "magic-fang",
  "magic-fang-greater",
  "protection-from-evil",
  "resist-energy",
  "protection-from-energy",
  "longstrider",
  "death-ward",
  "freedom-of-movement",
  "spell-immunity",
  "spell-resistance",
  // P6: pessoal, 20% de chance de falha contra ataques à distância;
  // o contrato de pré-buff GM já homologado não depende de geometria/custo material.
  "entropic-shield",
  // Somente arma física certificada pelo motor; não transfere bônus à nova arma.
  "spikes",
  "find-traps",
  // Buffs arcanos/utilitários seguros de preparação
  "mage-armor",
  "shield",
  "heroism",
  "light",
  "darkvision",
  "see-invisibility",
  "daylight",
  "fly",
]);

export const OUT_OF_COMBAT_CLEANSING_SPELLS: ReadonlySet<string> = new Set([
  "restoration-lesser",
  "remove-paralysis",
  "remove-blindness-deafness",
  "remove-disease",
  // Neutralizar: somente preparo e herói persistente, sem itens/companheiros.
  "neutralize-poison",
  "break-enchantment",
]);

export type OutOfCombatActionInput =
  | {
      kind: "cast";
      actorId: string;
      spellId: string;
      targetId: string;
      preparedEntryId?: string;
      metamagic?: DurationMetamagic;
      targetIds?: string[];
      magicVestmentTarget?: "armor" | "shield";
      energyType?: EnergyProtectionType;
      targetWeaponId?: string;
      magicFangMode?: "single" | "all";
      spellImmunityIds?: string[];
      restorationAbility?: Ability;
      restorationMode?: "cure-damage" | "dispel-penalty";
      cleanseChoice?: "blinded" | "deafened";
    }
  | {
      kind: "convert-cleric-cure";
      actorId: string;
      spellId: string;
      preparedEntryId: string;
      targetId: string;
      targetIds?: string[];
    }
  | {
      kind: "use-item";
      actorId: string;
      itemId: string;
      consumableInstanceId?: string;
      targetId: string;
    }
  | {
      kind: "lay-on-hands";
      actorId: string;
      targetId: string;
      amount?: number;
    }
  | {
      kind: "divine-wholeness";
      actorId: string;
      amount?: number;
    }
  | {
      kind: "stabilize";
      actorId: string;
      targetId: string;
    }
  | {
      kind: "transform";
      actorId: string;
      formId: string;
      transformationSource: "wild-shape";
    }
  | {
      kind: "revert-form";
      actorId: string;
    }
  | {
      kind: "morphic-heal";
      actorId: string;
    }
  | {
      kind: "prepare-anyspell";
      actorId: string;
      domainSlotCircle: 3 | 6;
      arcaneSpellId: string;
      sourceKind: "scroll" | "spellbook";
      sourceInstanceId?: string;
      arcaneListId?: ArcaneSpellListId;
    };

export interface OutOfCombatTargetSummary {
  id: string;
  name: string;
  isCompanion: boolean;
  ownerHeroId?: string;
  hp: number;
  maxHp: number;
  tempHp: number;
  conditions: string[];
  distanceFeet: number;
  dead: boolean;
}

/** Nomes das cinco curas em massa nesta superfície; não altera IDs/catálogo. */
function massCureNamePt(spellId:string,fallback:string):string {
  const labels:Record<string,string>={
    "cure-light-wounds-mass":"Curar Ferimentos Leves em Massa",
    "cure-moderate-wounds-mass":"Curar Ferimentos Moderados em Massa",
    "cure-serious-wounds-mass":"Curar Ferimentos Graves em Massa",
    "cure-critical-wounds-mass":"Curar Ferimentos Críticos em Massa",
    "heal-mass":"Cura Completa em Massa",
  };
  return labels[spellId]??fallback;
}

export interface OutOfCombatMassSelection {
  maxTargets: number;
  /** Only the already eligible party IDs, never hidden or hostile units. */
  compatibleTargetIdsById: Record<string, string[]>;
}

function massCureSelection(state: CombatState, actor: Combatant, spellId: string,
  ids: string[], preparedEntryId?: string): OutOfCombatMassSelection | undefined {
  if (!isP1bMultiTargetSpell(spellId) || getSpellEffect(spellId)?.kind !== "cure") return undefined;
  const entry=actor.preparedEntries?.find(e=>e.entryId===preparedEntryId);
  const progression=actor.casterProgressions?.find(p=>p.listId===entry?.progressionId);
  const cl=effectiveSpellCasterLevel(actor,entry?.viaAnyspell?.casterLevel??progression?.casterLevel??actor.casterLevel);
  const maxTargets=Math.min(24,ids.length,getP1bMaxTargets(spellId,cl)??ids.length);
  const units=state.combatants.filter(c=>c.team==="party"&&ids.includes(c.id));
  const maxSpread=getP1bMaxSpreadFeet(spellId);
  return {maxTargets,compatibleTargetIdsById:Object.fromEntries(units.map(unit=>[
    unit.id,units.filter(other=>other.id===unit.id||combatDistanceFeet(state,unit,other)<=maxSpread).map(other=>other.id),
  ]))};
}

export interface OutOfCombatSpellOption {
  spellId: string;
  namePt: string;
  circle: number;
  preparedEntryId?: string;
  preparedMetamagic?: "extend-spell" | "persistent-spell";
  metamagic?: DurationMetamagic;
  category: "cure" | "buff" | "cleanse";
  massSelection?: OutOfCombatMassSelection;
  eligibleTargetIds: string[];
  costLabel: string;
}

export interface OutOfCombatCureConversionOption {
  cureSpellId: string;
  cureNamePt: string;
  cureCircle: number;
  sacrificedEntryId: string;
  sacrificedSpellNamePt: string;
  sacrificedCircle: number;
  massSelection?: OutOfCombatMassSelection;
  eligibleTargetIds: string[];
}

export interface OutOfCombatConsumableOption {
  itemId: string;
  consumableInstanceId?: string;
  namePt: string;
  kind: "potion" | "scroll" | "wand";
  spellId: string;
  charges: number;
  eligibleTargetIds: string[];
}

export interface OutOfCombatAbilityOption {
  kind:
    | "lay-on-hands"
    | "divine-wholeness"
    | "stabilize"
    | "transform"
    | "revert-form"
    | "morphic-heal";
  labelPt: string;
  costLabel: string;
  eligibleTargetIds: string[];
  formId?: string;
}

export interface OutOfCombatAnyspellRitualOption {
  domainSlotCircle: 3 | 6;
  anyspellNamePt: string;
  arcaneSpellId: string;
  arcaneSpellNamePt: string;
  arcaneCircle: number;
  arcaneListId: ArcaneSpellListId;
  sourceKind: "scroll" | "spellbook";
  sourceLabel: string;
  sourceInstanceId?: string;
  executable: boolean;
  costLabel: string;
}

export interface HeroOutOfCombatOptions {
  actorId: string;
  actorName: string;
  canActNow: boolean;
  reasonIfCannotAct?: string;
  targets: OutOfCombatTargetSummary[];
  spells: OutOfCombatSpellOption[];
  cureConversions: OutOfCombatCureConversionOption[];
  consumables: OutOfCombatConsumableOption[];
  abilities: OutOfCombatAbilityOption[];
  anyspellRituals?: OutOfCombatAnyspellRitualOption[];
  blockedSpells: Array<{ spellId: string; namePt: string; reason: string }>;
}

/**
 * Permite preparação fora de combate em cenas narrativas, introdução, conclusão,
 * planejamento/resumo de acampamento ou após vitória (overlay pós-combate e exploração livre 3D).
 * Bloqueado durante combate ativo, combate noturno ativo/derrota pendente, ameaça noturna
 * não resolvida (`event_cue`) ou rolagem interativa pendente no acampamento.
 */
export function canPreparePartyOutOfCombat(save: CampaignSaveV1): boolean {
  if (Boolean(save.exploration?.pendingRolls?.some((r) => r.status === "pending") ||
      save.exploration?.pendingTrapRolls?.some((r) => r.status === "pending"))) return false;
  if (save.dynamicCamp) {
    if (
      save.dynamicCamp.phase === "event_combat" ||
      save.dynamicCamp.phase === "event_cue" ||
      save.dynamicCamp.nightCombat?.status === "active" ||
      save.dynamicCamp.nightCombat?.status === "party_lost" ||
      Boolean(save.dynamicCamp.pendingRoll)
    ) {
      return false;
    }
  }
  if (hasBlockingPostCombatSecondaryEncounter(save)) {
    return false;
  }
  if (save.phase === "combat") {
    return save.activeCombat?.status === "party_won";
  }
  return (
    save.phase === "chapter_scene" ||
    save.phase === "chapter_intro" ||
    save.phase === "chapter_complete"
  );
}

export function isSpellAllowedOutOfCombat(spellId: string): {
  allowed: boolean;
  category?: "cure" | "buff" | "cleanse";
} {
  const canonical = canonicalizeSpellId(spellId);
  if (spellMandatoryResourceBlockReason(canonical)) return { allowed: false };
  const effect = getSpellEffect(canonical);
  if (effect?.kind === "cure") return { allowed: true, category: "cure" };
  if (OUT_OF_COMBAT_CLEANSING_SPELLS.has(canonical)) {
    return { allowed: true, category: "cleanse" };
  }
  if (OUT_OF_COMBAT_SAFE_BUFF_SPELLS.has(canonical)) {
    return { allowed: true, category: "buff" };
  }
  return { allowed: false };
}

function deterministicOutOfCombatSeed(save: CampaignSaveV1, actorId: string): number {
  let h = 0x811c9dc5;
  const token = `${save.campaignId}:${save.activeChapterId}:${save.journeyClock?.elapsedSeconds ?? 0}:${save.journeyResources?.actionSeq ?? 0}:${actorId}:${save.revision}`;
  for (let i = 0; i < token.length; i += 1) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ((h % 899999) + 100000) >>> 0;
}

function buildOutOfCombatSyntheticState(
  save: CampaignSaveV1,
  actorId: string,
): { state: CombatState; usesBoardPositions: boolean } {
  const inPostCombatBoard = Boolean(
    save.phase === "combat" &&
      save.activeCombat?.status === "party_won" &&
      save.postCombat?.active,
  );
  const map: ArenaMap =
    inPostCombatBoard && save.activeCombat
      ? structuredClone(save.activeCombat.map)
      : { width: 12, height: 12, walls: [] };

  const groupPositions: Position[] = [
    { x: 5, y: 5 },
    { x: 6, y: 5 },
    { x: 5, y: 6 },
    { x: 6, y: 6 },
    { x: 4, y: 5 },
    { x: 4, y: 6 },
  ];

  const partyCombatants: Combatant[] = save.party.map((build, idx) => {
    const boardUnit =
      inPostCombatBoard && save.activeCombat
        ? save.activeCombat.combatants.find(
            (c) => c.team === "party" && !c.companionMeta && c.id === build.id,
          )
        : undefined;
    const pos = boardUnit ? { ...boardUnit.position } : groupPositions[idx % groupPositions.length]!;
    const unit = combatantFromBuild(build, pos);
    unit.facing = boardUnit?.facing ?? 90;
    const vitals = save.partyVitals?.[build.id];
    applyStoryHeroVitalsToCombatant(unit, vitals, {
      journeyResourcesVersion: save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
    });
    // Fora de combate, heróis acordados não estão surpreendidos nem com ações gastas.
    unit.flatFooted = false;
    unit.conditions = unit.conditions.filter((c) => c !== "flat-footed");
    return unit;
  });

  const occupied = new Set<string>([
    ...map.walls,
    ...partyCombatants.map((c) => `${c.position.x},${c.position.y}`),
  ]);
  const activeCompanions = getActiveStoryCompanionsForParty(save.companions, save.party);
  const compBuilt = buildCompanionCombatantsForParty({
    partyCombatants,
    ownerBuilds: save.party,
    companions: activeCompanions,
    map,
    extraOccupied: occupied,
  });

  // Em exploração pós-combate, sincroniza posição atual do companheiro no tabuleiro quando disponível.
  if (inPostCombatBoard && save.activeCombat) {
    for (const comp of compBuilt.companions) {
      const boardComp = save.activeCombat.combatants.find((c) => c.id === comp.id);
      if (boardComp) {
        comp.position = { ...boardComp.position };
        comp.facing = boardComp.facing;
      }
    }
  }

  const allAllies = dedupeCombatantsByCompanion([
    ...partyCombatants,
    ...compBuilt.companions,
  ]);
  const seed = deterministicOutOfCombatSeed(save, actorId);
  const rng = createRng(seed);

  const state: CombatState = {
    seed,
    rngState: rng.state(),
    round: 1,
    turnIndex: 0,
    initiative: [{ id: actorId, total: 10, dex: 10 }],
    combatants: allAllies,
    map,
    log: [],
    actionLog: [],
    status: "active",
    rulesVersion: DEFAULT_NEW_COMBAT_RULES,
    endPolicy: "manual-gm",
    holds: [],
    nextHoldSeq: 1,
  };

  return { state, usesBoardPositions: inPostCombatBoard };
}

function spellDurationSecondsForCast(spellId: string): number {
  if (canonicalizeSpellId(spellId) === "restoration-lesser") {
    return 3 * EFFECT_ROUND_SECONDS; // SRD 3.5: 3 rodadas completas = 18 segundos
  }
  return EFFECT_ROUND_SECONDS;
}

/**
 * Lista todas as ações legais de preparação e recuperação fora de combate para `actorId`,
 * derivadas diretamente do motor canônico (`getLegalActions`) e sem ações hostis.
 */
export function listHeroOutOfCombatOptions(
  save: CampaignSaveV1,
  actorId: string,
): HeroOutOfCombatOptions | null {
  const hero = save.party.find((h) => h.id === actorId);
  if (!hero || !canPreparePartyOutOfCombat(save)) return null;

  const { state } = buildOutOfCombatSyntheticState(save, actorId);
  const actor = state.combatants.find((c) => c.id === actorId && c.team === "party");
  if (!actor) return null;

  const targets: OutOfCombatTargetSummary[] = state.combatants
    .filter((c) => c.team === "party")
    .map((unit) => ({
      id: unit.id,
      name: unit.name,
      isCompanion: Boolean(unit.companionMeta),
      ...(unit.companionMeta ? { ownerHeroId: unit.companionMeta.ownerCombatantId } : {}),
      hp: unit.hp,
      maxHp: unit.maxHp,
      tempHp: unit.tempHp ?? 0,
      conditions: [...unit.conditions],
      distanceFeet: chebyshevSquares(actor.position, unit.position) * 5,
      dead: unit.hp <= -10 || hasCondition(unit, "dead"),
    }));

  const blockedSpells: Array<{ spellId: string; namePt: string; reason: string }> = [];
  const seenBlocked = new Set<string>();
  for (const entry of actor.preparedEntries ?? []) {
    if (entry.spent) continue;
    const reason = spellMandatoryResourceBlockReason(entry.spellId);
    if (reason && !seenBlocked.has(entry.spellId)) {
      seenBlocked.add(entry.spellId);
      blockedSpells.push({
        spellId: entry.spellId,
        namePt: getSpell(entry.spellId).name,
        reason,
      });
    }
  }

  if (!canAct(actor) || hasCondition(actor, "sleeping") || actor.hp <= 0) {
    return {
      actorId: actor.id,
      actorName: actor.name,
      canActNow: false,
      reasonIfCannotAct:
        actor.hp <= -10 || hasCondition(actor, "dead")
          ? `${actor.name} está morto e não pode agir.`
          : `${actor.name} está incapacitado no momento e precisa de socorro de um aliado.`,
      targets,
      spells: [],
      cureConversions: [],
      consumables: [],
      abilities: [],
      blockedSpells,
    };
  }

  const legal = getLegalActions(state, actor.id);

  // 1) Magias preparadas ou espontâneas legais (curas, limpezas, buffs seguros)
  const spellMap = new Map<string, OutOfCombatSpellOption>();
  const legalTargetsBySpell = new Map<string, string[]>();
  const legalTargetsByEntry = new Map<string, string[]>();
  for (const act of legal) {
    if (act.type !== "cast" || !act.spellId || act.defensive || act.metamagic) continue;
    const check = isSpellAllowedOutOfCombat(act.spellId);
    if (!check.allowed || !check.category) continue;
    const targetId = act.targetId ?? actor.id;
    const targetUnit = state.combatants.find((c) => c.id === targetId);
    if (!targetUnit || targetUnit.team !== "party") continue;
    const canonical = canonicalizeSpellId(act.spellId);
    // Companion vitals do not yet persist temporary spell effects across encounters.
    // Do not advertise a ward that will disappear when returning to combat.
    if (canonical === "neutralize-poison" && (targetUnit.companionMeta || act.preparedEntryId)) continue;
    // Normal spells are grouped by spell ID in getLegalActions; the UI maps
    // the legal target to each real unspent normal prepared occurrence below.
    if (act.preparedEntryId) {
      const list = legalTargetsByEntry.get(act.preparedEntryId) ?? [];
      if (!list.includes(targetId)) list.push(targetId);
      legalTargetsByEntry.set(act.preparedEntryId, list);
    }
    const listBySpell = legalTargetsBySpell.get(canonical) ?? [];
    if (!listBySpell.includes(targetId)) listBySpell.push(targetId);
    legalTargetsBySpell.set(canonical, listBySpell);
  }

  if (actor.preparedEntries && actor.preparedEntries.length > 0) {
    for (const entry of actor.preparedEntries) {
      if (entry.spent || !entry.executable) continue;
      const canonical = canonicalizeSpellId(entry.spellId);
      const check = isSpellAllowedOutOfCombat(canonical);
      if (!check.allowed || !check.category) continue;
      if (canonical === "neutralize-poison" && (entry.viaAnyspell || entry.preparedMetamagic || entry.domainRestricted)) continue;
      if (check.category === "buff") {
        const prog = actor.casterProgressions?.find((p) => p.listId === entry.progressionId);
        if (prog?.caster === "divine" && prog.casting === "prepared" && validateSceneBuffEntry(actor, entry, "story")) {
          continue;
        }
      }
      const eligibleTargetIds =
        legalTargetsByEntry.get(entry.entryId) ?? legalTargetsBySpell.get(canonical) ?? [];
      if (eligibleTargetIds.length === 0) continue;
      const spell = getSpell(canonical);
      spellMap.set(`entry:${entry.entryId}`, {
        spellId: spell.id,
        namePt: massCureNamePt(spell.id,spell.name),
        circle: entry.circle,
        preparedEntryId: entry.entryId,
        ...(entry.preparedMetamagic ? { preparedMetamagic: entry.preparedMetamagic.featId } : {}),
        category: check.category,
        massSelection: massCureSelection(state,actor,spell.id,eligibleTargetIds,entry.entryId),
        eligibleTargetIds: [...eligibleTargetIds],
        costLabel: entry.preparedMetamagic
          ? `1 preparo de ${entry.circle}º círculo (magia de ${entry.preparedMetamagic.nativeCircle}º; sem expulsões)`
          : `1 preparo de ${entry.circle}º círculo`,
      });
      // Distinct explicit option, never an automatic surcharge or an inferred
      // higher-level slot. The same original prepared entry is consumed.
      const featId = actor.divineMetamagicFeatId;
      if (save.journeyResourcesVersion === JOURNEY_RESOURCES_VERSION &&
          check.category === "buff" &&
          (featId === "persistent-spell" || featId === "extend-spell") &&
          !validateSceneBuffEntry(actor, entry, "story")) {
        const meta:DurationMetamagic = {featId,paidWithDmm:true};
        if (!validateDivineMetamagic(actor, entry, meta)) {
          spellMap.set(`entry:${entry.entryId}:dmm:${featId}`, {
            spellId:spell.id,namePt:spell.name,circle:entry.circle,
            preparedEntryId:entry.entryId,category:check.category,
            eligibleTargetIds:[...eligibleTargetIds],
            metamagic:meta,
            costLabel:`1 preparo de ${entry.circle}º círculo + ${metamagicCost(featId)} expulsões`,
          });
        }
      }

    }
  } else {
    for (const [canonical, eligibleTargetIds] of legalTargetsBySpell.entries()) {
      const check = isSpellAllowedOutOfCombat(canonical);
      if (!check.allowed || !check.category || canonical === "neutralize-poison" || eligibleTargetIds.length === 0) continue;
      const spell = getSpell(canonical);
      spellMap.set(`spont:${spell.id}`, {
        spellId: spell.id,
        namePt: massCureNamePt(spell.id,spell.name),
        circle: spell.level,
        category: check.category,
        massSelection: massCureSelection(state,actor,spell.id,eligibleTargetIds),
        eligibleTargetIds: [...eligibleTargetIds],
        costLabel: `1 espaço de ${spell.level}º círculo`,
      });
    }
  }

  // 2) Conversão espontânea de cura (Clérigo Bondoso / Ramza)
  const convMap = new Map<string, OutOfCombatCureConversionOption>();
  for (const act of legal) {
    if (act.type !== "convert-cleric-cure" || !act.spellId || !act.preparedEntryId || !act.targetId) {
      continue;
    }
    if (!(CLERIC_SPONTANEOUS_CURES as readonly string[]).includes(act.spellId)) continue;
    const entry = resolveClericCureConversion(actor, act.spellId, act.preparedEntryId);
    if (!entry) continue;
    const targetUnit = state.combatants.find((c) => c.id === act.targetId);
    if (!targetUnit || targetUnit.team !== "party" || !isLivingCureTarget(targetUnit)) continue;
    const cureSpell = getSpell(act.spellId);
    const key = `${act.spellId}:${entry.entryId}`;
    const existing = convMap.get(key);
    if (existing) {
      if (!existing.eligibleTargetIds.includes(act.targetId)) {
        existing.eligibleTargetIds.push(act.targetId);
      }
    } else {
      convMap.set(key, {
        cureSpellId: cureSpell.id,
        cureNamePt: massCureNamePt(cureSpell.id,cureSpell.name),
        cureCircle: cureSpell.levelsByList?.cleric ?? cureSpell.level,
        sacrificedEntryId: entry.entryId,
        sacrificedSpellNamePt: getSpell(entry.spellId).name,
        sacrificedCircle: entry.circle,
        eligibleTargetIds: [act.targetId],
      });
    }
  }

  for (const conv of convMap.values()) conv.massSelection=massCureSelection(state,actor,conv.cureSpellId,conv.eligibleTargetIds,conv.sacrificedEntryId);

  // 3) Consumíveis legais (poções, pergaminhos, varinhas de cura/buff/limpeza)
  const consMap = new Map<string, OutOfCombatConsumableOption>();
  for (const act of legal) {
    if (act.type !== "use-item" || !act.itemId) continue;
    const inst = act.consumableInstanceId
      ? actor.consumableInstances?.find(
          (c) => c.instanceId === act.consumableInstanceId && c.charges > 0,
        )
      : actor.consumableInstances?.find((c) => c.itemId === act.itemId && c.charges > 0);
    const resolved =
      inst ??
      (hero.inventoryInstances
        ?.map((i) => resolveCombatConsumableFromInstance(i))
        .find((c) => c && c.itemId === act.itemId) ??
        resolveCombatConsumableFromLegacyId(act.itemId));
    if (
      !resolved ||
      resolved.kind === "alchemical" ||
      !resolved.spellId ||
      ["neutralize-poison","spikes"].includes(canonicalizeSpellId(resolved.spellId)) ||
      !isSpellAllowedOutOfCombat(resolved.spellId).allowed
    ) {
      continue;
    }
    const targetId = act.targetId ?? actor.id;
    const targetUnit = state.combatants.find((c) => c.id === targetId);
    if (!targetUnit || targetUnit.team !== "party") continue;
    const consKey = act.consumableInstanceId ? `inst:${act.consumableInstanceId}` : `item:${act.itemId}`;
    const existing = consMap.get(consKey);
    if (existing) {
      if (!existing.eligibleTargetIds.includes(targetId)) {
        existing.eligibleTargetIds.push(targetId);
      }
    } else {
      const legacyCount = (hero.bag ?? []).filter((id) => id === act.itemId).length;
      const charges = inst ? inst.charges : Math.max(1, legacyCount);
      consMap.set(consKey, {
        itemId: act.itemId,
        ...(act.consumableInstanceId ? { consumableInstanceId: act.consumableInstanceId } : {}),
        namePt: resolved.namePt,
        kind: resolved.kind,
        spellId: resolved.spellId,
        charges,
        eligibleTargetIds: [targetId],
      });
    }
  }

  // 4) Habilidades de recuperação e Forma Selvagem (Summit / Paladino / Estabilizar)
  const abilities: OutOfCombatAbilityOption[] = [];
  const layTargets = [
    ...new Set(
      legal
        .filter((a) => a.type === "lay-on-hands" && a.targetId)
        .map((a) => a.targetId!),
    ),
  ];
  if (layTargets.length > 0 && actor.layOnHands > 0) {
    abilities.push({
      kind: "lay-on-hands",
      labelPt: "Imposição de Mãos",
      costLabel: `Reserva atual: ${actor.layOnHands} PV`,
      eligibleTargetIds: layTargets,
    });
  }
  if (
    legal.some((a) => a.type === "divine-wholeness") &&
    (actor.divineWholenessRemaining ?? 0) > 0
  ) {
    abilities.push({
      kind: "divine-wholeness",
      labelPt: "Integridade Divina",
      costLabel: `Reserva atual: ${actor.divineWholenessRemaining} PV`,
      eligibleTargetIds: [actor.id],
    });
  }
  const stabTargets = [
    ...new Set(
      legal
        .filter((a) => a.type === "stabilize" && a.targetId)
        .map((a) => a.targetId!),
    ),
  ];
  if (stabTargets.length > 0) {
    abilities.push({
      kind: "stabilize",
      labelPt: "Estabilizar aliado moribundo (Cura CD 15)",
      costLabel: "1 ação padrão (6 s)",
      eligibleTargetIds: stabTargets,
    });
  }
  const seenForms = new Set<string>();
  for (const act of legal) {
    if (
      act.type === "transform" &&
      act.transformationSource === "wild-shape" &&
      act.formId &&
      !seenForms.has(act.formId)
    ) {
      seenForms.add(act.formId);
      abilities.push({
        kind: "transform",
        formId: act.formId,
        labelPt: `Forma Selvagem: ${act.formId}`,
        costLabel: `Usos restantes: ${actor.wildShapeUsesRemaining ?? 0}/${actor.wildShapeUsesMax ?? 0}`,
        eligibleTargetIds: [actor.id],
      });
    }
  }
  if (legal.some((a) => a.type === "revert-form") && actor.activeTransformation) {
    abilities.push({
      kind: "revert-form",
      labelPt: `Reverter forma (${actor.activeTransformation.formNamePt})`,
      costLabel: "Ação padrão (6 s)",
      eligibleTargetIds: [actor.id],
    });
  }
  if (legal.some((a) => a.type === "morphic-heal")) {
    abilities.push({
      kind: "morphic-heal",
      labelPt: "Cura Mórfica",
      costLabel: "1 ação padrão (6 s)",
      eligibleTargetIds: [actor.id],
    });
  }

  // 5) Ritual local de 15 min do Anyspell / Anyspell Maior (estritamente fontes escritas locais da cópia)
  const anyspellRituals: OutOfCombatAnyspellRitualOption[] = [];
  const heroCopy = save.party.find((h) => h.id === actor.id);
  const heroVitals = save.partyVitals?.[actor.id];
  if (
    heroCopy &&
    effectiveDomains(heroCopy).includes("domain:spell") &&
    Boolean(heroCopy.gmApprovedRituals?.includes(SPELL_DOMAIN_GM_APPROVAL_ID))
  ) {
    const spentSet = new Set(heroVitals?.spentPreparedEntryIds ?? []);
    const existingPreps = {
      ...(heroCopy.grimoire?.anyspellPreparations ?? {}),
      ...(heroVitals?.anyspellPreparations ?? {}),
    };
    for (const domCircle of [3, 6] as const) {
      const spec = anyspellSpecForCircle(domCircle);
      if (!spec) continue;
      const entryId = anyspellDomainEntryId("cleric", spec.id);
      if (spentSet.has(entryId) || existingPreps[entryId]) continue;
      const written = listEligibleOwnWrittenAnyspellOptions(heroCopy, domCircle);
      for (const opt of written) {
        const chosenLv = opt.arcaneLevels[0];
        if (!chosenLv) continue;
        anyspellRituals.push({
          domainSlotCircle: domCircle,
          anyspellNamePt: spec.namePt,
          arcaneSpellId: opt.spellId,
          arcaneSpellNamePt: opt.namePt,
          arcaneCircle: chosenLv.circle,
          arcaneListId: chosenLv.listId,
          sourceKind: opt.sourceKind,
          sourceLabel: opt.sourceLabel,
          ...(opt.sourceInstanceId ? { sourceInstanceId: opt.sourceInstanceId } : {}),
          executable: opt.executable,
          costLabel: `Ritual de ${ANYSPELL_PREPARATION_MINUTES} min · fonte escrita local preservada`,
        });
      }
    }
  }

  return {
    actorId: actor.id,
    actorName: actor.name,
    canActNow: true,
    targets,
    spells: [...spellMap.values()].sort((a, b) => a.circle - b.circle || a.namePt.localeCompare(b.namePt)),
    cureConversions: [...convMap.values()].sort((a, b) => a.cureCircle - b.cureCircle),
    consumables: [...consMap.values()].sort((a, b) => a.namePt.localeCompare(b.namePt)),
    abilities,
    ...(anyspellRituals.length > 0 ? { anyspellRituals } : {}),
    blockedSpells,
  };
}

function toCombatAction(input: OutOfCombatActionInput, actor: Combatant): CombatAction {
  switch (input.kind) {
    case "cast": {
      const canonical = canonicalizeSpellId(input.spellId);
      const allowed = isSpellAllowedOutOfCombat(canonical);
      if (!allowed.allowed) {
        const blockReason = spellMandatoryResourceBlockReason(canonical);
        throw new Error(blockReason ?? "Magia não permitida fora de combate.");
      }
      return {
        type: "cast",
        actorId: input.actorId,
        spellId: canonical,
        targetId: input.targetId,
        ...(input.preparedEntryId ? { preparedEntryId: input.preparedEntryId } : {}),
        ...(input.metamagic ? { metamagic: input.metamagic } : {}),
        ...(input.targetIds?.length ? { targetIds: input.targetIds } : {}),
        ...(input.magicVestmentTarget ? { magicVestmentTarget: input.magicVestmentTarget } : {}),
        ...(input.energyType ? { energyType: input.energyType } : {}),
        ...(input.targetWeaponId ? { targetWeaponId: input.targetWeaponId } : {}),
        ...(input.magicFangMode ? { magicFangMode: input.magicFangMode } : {}),
        ...(input.spellImmunityIds?.length ? { spellImmunityIds: input.spellImmunityIds } : {}),
        ...(input.restorationAbility ? { restorationAbility: input.restorationAbility } : {}),
        ...(input.restorationMode ? { restorationMode: input.restorationMode } : {}),
        ...(input.cleanseChoice ? { cleanseChoice: input.cleanseChoice } : {}),
      };
    }
    case "convert-cleric-cure": {
      const canonical = canonicalizeSpellId(input.spellId);
      if (!(CLERIC_SPONTANEOUS_CURES as readonly string[]).includes(canonical)) {
        throw new Error("Conversão espontânea permitida apenas para magias de Cura.");
      }
      return {
        type: "convert-cleric-cure",
        actorId: input.actorId,
        spellId: canonical,
        preparedEntryId: input.preparedEntryId,
        targetId: input.targetId,
        ...(input.targetIds?.length ? { targetIds: input.targetIds } : {}),
      };
    }
    case "use-item": {
      const matchedInstance = input.consumableInstanceId
        ? actor.consumableInstances?.find(
            (c) => c.instanceId === input.consumableInstanceId && c.charges > 0,
          )
        : actor.consumableInstances?.find((c) => c.itemId === input.itemId && c.charges > 0);
      return {
        type: "use-item",
        actorId: input.actorId,
        itemId: input.itemId,
        ...(matchedInstance?.instanceId
          ? { consumableInstanceId: matchedInstance.instanceId }
          : input.consumableInstanceId
            ? { consumableInstanceId: input.consumableInstanceId }
            : {}),
        targetId: input.targetId,
      };
    }
    case "lay-on-hands":
      return {
        type: "lay-on-hands",
        actorId: input.actorId,
        targetId: input.targetId,
        ...(input.amount !== undefined ? { amount: input.amount } : {}),
      };
    case "divine-wholeness":
      return {
        type: "divine-wholeness",
        actorId: input.actorId,
        ...(input.amount !== undefined ? { amount: input.amount } : {}),
      };
    case "stabilize":
      return {
        type: "stabilize",
        actorId: input.actorId,
        targetId: input.targetId,
      };
    case "transform":
      return {
        type: "transform",
        actorId: input.actorId,
        formId: input.formId,
        transformationSource: "wild-shape",
      };
    case "revert-form":
      return {
        type: "revert-form",
        actorId: input.actorId,
      };
    case "morphic-heal":
      return {
        type: "morphic-heal",
        actorId: input.actorId,
      };
    case "prepare-anyspell":
      throw new Error("Ritual de Anyspell é executado via executeStoryAnyspellRitual.");
  }
}

/**
 * Executa localmente na Jornada o ritual de 15 minutos de Anyspell / Anyspell Maior:
 * - Valida estritamente na cópia da campanha (domínio Magia, aprovação do Mestre, NC, Sabedoria,
 *   círculo arcano, época de descanso atual, espaço de domínio não gasto e fonte escrita arcana local).
 * - Nunca importa fonte ou `restEpoch` da ficha global e nunca recupera espaço gasto.
 * - Avança o relógio de jogo em exatos 15 min (`900s`), ticando efeitos ativos/transformações e
 *   revalidando consciência após o ritual.
 * - Preserva fonte escrita local (variante DVinte sem consumo do pergaminho/grimório).
 */
export function executeStoryAnyspellRitual(
  save: CampaignSaveV1,
  input: Extract<OutOfCombatActionInput, { kind: "prepare-anyspell" }>,
  timestamp?: string,
): { save: CampaignSaveV1; summaryPt: string; events: CombatEvent[] } {
  if (!canPreparePartyOutOfCombat(save)) {
    throw new Error(
      "O ritual de 15 min de Anyspell só pode ser executado fora de combate ativo e sem incidente de acampamento.",
    );
  }
  const actorHero = save.party.find((h) => h.id === input.actorId);
  if (!actorHero) {
    throw new Error("Herói não encontrado no grupo.");
  }
  const prevVitals = save.partyVitals?.[actorHero.id];
  if (!canHeroActConsciously(actorHero, prevVitals)) {
    throw new Error(
      `${actorHero.name} precisa estar vivo e consciente para realizar o ritual de 15 min de Anyspell.`,
    );
  }

  const ts = timestamp ?? new Date().toISOString();
  const baseClock = save.journeyClock ?? createInitialJourneyClock();
  const currentRestEpoch = prevVitals?.spellRestEpoch ?? baseClock.restEpoch;

  const prepResult = prepareAnyspellOnBuild(
    actorHero,
    {
      domainSlotCircle: input.domainSlotCircle,
      spellId: canonicalizeSpellId(input.arcaneSpellId),
      sourceKind: input.sourceKind,
      sourceInstanceId: input.sourceInstanceId,
      arcaneListId: input.arcaneListId,
    },
    {
      allowGmGrantedSource: false,
      inCombat: save.phase === "combat" && save.activeCombat?.status === "active",
      spentPreparedEntryIds: prevVitals?.spentPreparedEntryIds,
      existingPreparations: prevVitals?.anyspellPreparations,
      restEpoch: currentRestEpoch,
      nowIso: ts,
    },
  );
  if (!prepResult.ok) {
    throw new Error(prepResult.error);
  }

  const ritualSeconds = ANYSPELL_PREPARATION_MINUTES * 60;
  const summaryPt = `${actorHero.name} concluiu o ritual de ${ANYSPELL_PREPARATION_MINUTES} min de ${prepResult.preparation.anyspellSpellId === "anyspell-greater" ? "Anyspell Maior" : "Anyspell"} (${prepResult.preparation.arcaneSpellNamePt}, ${prepResult.preparation.arcaneCircle}º arcano, NC ${prepResult.preparation.casterLevel}) via ${prepResult.preparation.sourceLabel}.`;
  const ledgerKey = `anyspell:${actorHero.id}:${prepResult.preparation.entryId}:ep${currentRestEpoch}:${baseClock.elapsedSeconds}`;

  // Avança o relógio de jogo em +15 min, ticando efeitos ativos e transformações
  const afterTimeSave = advanceJourneyGameTime(save, ritualSeconds, ts, {
    ledgerKey,
    ledgerKind: "out-of-combat",
    summaryPt,
  });

  // Revalida consciência após os 15 min (ex.: efeito de PV bônus pode ter expirado fatalmente durante o ritual!)
  const vitalsAfterTime =
    afterTimeSave.partyVitals?.[actorHero.id] ??
    (prevVitals ? structuredClone(prevVitals) : initialHeroVitals(actorHero, ts));
  if (!canHeroActConsciously(actorHero, vitalsAfterTime)) {
    throw new Error(
      `${actorHero.name} perdeu a consciência durante os ${ANYSPELL_PREPARATION_MINUTES} min do ritual de Anyspell.`,
    );
  }

  const nextParty = afterTimeSave.party.map((member) =>
    member.id === actorHero.id ? prepResult.build : member,
  );
  const nextAnyspellVitals = {
    ...(vitalsAfterTime.anyspellPreparations ?? {}),
    [prepResult.preparation.entryId]: structuredClone(prepResult.preparation),
  };
  const nextVitalsMap: Record<string, HeroVitals> = {
    ...(afterTimeSave.partyVitals ? structuredClone(afterTimeSave.partyVitals) : {}),
    [actorHero.id]: {
      ...structuredClone(vitalsAfterTime),
      anyspellPreparations: nextAnyspellVitals,
      spellRestEpoch: currentRestEpoch,
      updatedAt: ts,
    },
  };

  // Ritual de 15 min encerra eventual janela pós-descanso de preparo completo deste herói
  const nextResources = afterTimeSave.journeyResources
    ? {
        ...afterTimeSave.journeyResources,
        prepByHero: clearAuthoritativePrepWindows(afterTimeSave.journeyResources.prepByHero, {
          heroId: actorHero.id,
          tradition: "both",
        }),
      }
    : createInitialJourneyResources();

  // Espelha no combate pós-vitória se aplicável
  let nextActiveCombat = afterTimeSave.activeCombat;
  if (afterTimeSave.phase === "combat" && afterTimeSave.activeCombat?.status === "party_won") {
    const clonedCombat = structuredClone(afterTimeSave.activeCombat);
    clonedCombat.combatants = clonedCombat.combatants.map((unit) => {
      if (unit.id !== actorHero.id) return unit;
      const rebuilt = combatantFromBuild(prepResult.build, unit.position);
      applyStoryHeroVitalsToCombatant(rebuilt, nextVitalsMap[actorHero.id], {
        journeyResourcesVersion: afterTimeSave.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
      });
      return {
        ...rebuilt,
        position: { ...unit.position },
        facing: unit.facing,
      };
    });
    nextActiveCombat = clonedCombat;
  }

  const nextSave: CampaignSaveV1 = {
    ...afterTimeSave,
    journeyResourcesVersion: afterTimeSave.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
    journeyResources: nextResources,
    party: nextParty,
    partyVitals: nextVitalsMap,
    ...(nextActiveCombat !== afterTimeSave.activeCombat ? { activeCombat: nextActiveCombat } : {}),
    revision: afterTimeSave.revision + 1,
    updatedAt: ts,
  };

  return {
    save: nextSave,
    summaryPt,
    events: [{ type: "info", seq: 1, message: summaryPt }],
  };
}

/**
 * Executa uma ação de preparação ou cura fora de combate através do motor canônico,
 * consumindo exatamente os slots/cargas/usos reais, avançando o relógio de jogo e
 * atualizando `party`, `partyVitals`, `companions` e (se em pós-combate) `activeCombat`.
 */
export function executeOutOfCombatAction(
  save: CampaignSaveV1,
  input: OutOfCombatActionInput,
  timestamp?: string,
  internalWard?: {cast?:{targetId:string;execute:(state:CombatState,action:CombatAction)=>CombatState};hydrate?: (state:CombatState)=>CombatState},
): { save: CampaignSaveV1; summaryPt: string; events: CombatEvent[] } {
  if (input.kind === "prepare-anyspell") {
    return executeStoryAnyspellRitual(save, input, timestamp);
  }
  if (!canPreparePartyOutOfCombat(save)) {
    throw new Error("Ações de preparação só podem ser usadas fora de combate ativo.");
  }
  const actorHero = save.party.find((h) => h.id === input.actorId);
  if (!actorHero) {
    throw new Error("Herói não encontrado no grupo.");
  }

  const synthetic=buildOutOfCombatSyntheticState(save,input.actorId).state;
  const state=internalWard?.hydrate?internalWard.hydrate(synthetic):synthetic;
  const actor = state.combatants.find((c) => c.id === input.actorId && c.team === "party");
  if (!actor) throw new Error("Herói indisponível.");

  if (input.kind === "cast" && canonicalizeSpellId(input.spellId) === "neutralize-poison") {
    const exact = actor.preparedEntries?.find(e => e.entryId === input.preparedEntryId && !e.spent && e.executable &&
      !e.viaAnyspell && !e.preparedMetamagic && !e.domainRestricted && canonicalizeSpellId(e.spellId) === "neutralize-poison");
    if (!exact || (!save.party.some(h => h.id === input.targetId) && internalWard?.cast?.targetId!==input.targetId) || input.targetIds?.length ||
        !getLegalActions(state, actor.id).some(a => a.type === "cast" && a.spellId === "neutralize-poison" &&
          !a.preparedEntryId && a.targetId === input.targetId && !a.defensive && !a.metamagic)) {
      throw new Error("Neutralizar Veneno em exploração exige preparo exato e herói elegível.");
    }
  }

  // Validação específica de consumíveis para impedir itens hostis (ex.: fogo alquímico) fora de combate
  if (input.kind === "use-item") {
    const inst = actor.consumableInstances?.find((c) => c.itemId === input.itemId && c.charges > 0);
    const resolved = inst ?? resolveCombatConsumableFromLegacyId(input.itemId);
    if (
      !resolved ||
      resolved.kind === "alchemical" ||
      !resolved.spellId ||
      ["neutralize-poison","spikes"].includes(canonicalizeSpellId(resolved.spellId)) ||
      !isSpellAllowedOutOfCombat(resolved.spellId).allowed
    ) {
      throw new Error("Este item não pode ser usado como preparação fora de combate.");
    }
  }

  if (input.kind === "cast" && input.metamagic) {
    if (save.journeyResourcesVersion !== JOURNEY_RESOURCES_VERSION || !input.preparedEntryId) {
      throw new Error("Metamagia Divina exige História contínua e preparo explícito.");
    }
    const entry = actor.preparedEntries?.find(e=>e.entryId===input.preparedEntryId &&
      canonicalizeSpellId(e.spellId)===canonicalizeSpellId(input.spellId));
    const check = isSpellAllowedOutOfCombat(input.spellId);
    if (check.category !== "buff") throw new Error("Metamagia Divina fora de combate exige pré-buff homologado.");
    const denied = validateSceneBuffEntry(actor,entry,"story") ?? validateDivineMetamagic(actor,entry,input.metamagic);
    if (denied) throw new Error(denied);
  }

  // Buffs divinos preparados devem respeitar a whitelist segura de cena
  if (input.kind === "cast" && input.preparedEntryId) {
    const entry = actor.preparedEntries?.find((e) => e.entryId === input.preparedEntryId);
    const check = isSpellAllowedOutOfCombat(input.spellId);
    if (check.category === "buff" && entry) {
      const prog = actor.casterProgressions?.find((p) => p.listId === entry.progressionId);
      if (prog?.caster === "divine" && prog.casting === "prepared") {
        const block = validateSceneBuffEntry(actor, entry, "story");
        if (block) throw new Error(block);
      }
    }
  }

  const elapsedDeltaSeconds =
    input.kind === "cast"
      ? spellDurationSecondsForCast(input.spellId)
      : EFFECT_ROUND_SECONDS;
  const sacrificePlan=planStorySanctifiedExpiry(save,elapsedDeltaSeconds);
  if(!sacrificePlan.ok)throw new Error(SANCTIFIED_CHRONOLOGY_ERROR);
  const needsSacrifice=sacrificePlan.due.length>0;
  // The post-combat 3D board is a second snapshot. Until its projection/log
  // reconciliation is verified, preserve the original board and all resources.
  if(needsSacrifice&&save.phase==="combat")throw new Error(SANCTIFIED_CHRONOLOGY_ERROR);
  const combatAction = toCombatAction(input, actor);
  const internalCast=internalWard?.cast;
  const useInternalWard=internalCast&&input.kind==="cast"&&canonicalizeSpellId(input.spellId)==="neutralize-poison"&&input.targetId===internalCast.targetId;
  const afterState = useInternalWard ? internalCast.execute(state,combatAction) : applyAction(state, combatAction);
  const ts = timestamp ?? new Date().toISOString();

  const baseClock = save.journeyClock ?? createInitialJourneyClock();
  const nextClock = advanceJourneyClock(baseClock, elapsedDeltaSeconds);
  const baseResources = save.journeyResources ?? createInitialJourneyResources();
  const runKey = `ooc:${nextClock.elapsedSeconds}:${baseResources.actionSeq + 1}:${actorHero.id}`;

  const nextVitals: Record<string, HeroVitals> = save.partyVitals
    ? structuredClone(save.partyVitals)
    : {};

  const freshByHero=new Map<string,NonNullable<HeroVitals["activeEffects"]>>();
  const tickMemberIds:string[]=[];
  // Concilia consumíveis e vitais de cada herói a partir do estado pós-ação do motor canônico
  const nextParty: CharacterBuild[] = save.party.map((member) => {
    const unitBefore = state.combatants.find((c) => c.id === member.id && !c.companionMeta);
    const unitAfter = afterState.combatants.find((c) => c.id === member.id && !c.companionMeta);
    if (!unitAfter) return member;

    const prevVitals = save.partyVitals?.[member.id];
    const reconciled = reconcileCombatConsumablesOnBuild(
      member,
      unitAfter,
      prevVitals,
      runKey,
    );

    // Avança o tempo dos efeitos pré-existentes que não foram recém-aplicados nesta ação
    const priorEffectIds = new Set((unitBefore?.activeEffects ?? []).map((e) => e.id));
    let extracted = extractCanonicalStoryHeroVitals(
      unitAfter,
      reconciled.build,
      ts,
      prevVitals,
    );
    extracted.consumableSyncCursor = reconciled.nextCursor;

    if (extracted.activeEffects && extracted.activeEffects.length > 0) {
      const existingEffects = extracted.activeEffects.filter((e) => priorEffectIds.has(e.id));
      const freshEffects = extracted.activeEffects.filter((e) => !priorEffectIds.has(e.id));
      if(needsSacrifice){
        // Only stack-independent, condition-free simple buffs can be installed
        // after expiration. Other fresh forms/ability/HP changes require the
        // full chronological cast continuation. Never tick a newly cast buff.
        if(freshEffects.some(e=>!["spell:bless","spell:shield-of-faith","spell:divine-favor"].includes(e.effectSpecId)||e.conditions.length||e.sacrificeOnEnd))
          throw new Error(SANCTIFIED_CHRONOLOGY_ERROR);
        if(existingEffects.length)tickMemberIds.push(member.id);
        freshByHero.set(member.id,freshEffects);
        extracted={...extracted,activeEffects:existingEffects};
      } else if (existingEffects.length > 0) {
        const ticked = advanceHeroVitalsGameTime(
          { ...extracted, activeEffects: existingEffects },
          elapsedDeltaSeconds,
          ts,
          { heroLevel: reconciled.build.level },
        );
        extracted = {
          ...ticked,
          activeEffects: [...(ticked.activeEffects ?? []), ...freshEffects],
        };
      }
    }
    extracted.maxHpSnapshot = computeUnbuffedBaseMaxHp(reconciled.build);
    nextVitals[member.id] = extracted;
    return reconciled.build;
  });

  // If combat already removed the old effect, it may have settled sacrifice
  // itself. Without exact per-effect receipts, don't infer a second debit.
  if(needsSacrifice&&sacrificePlan.due.some(d=>!nextVitals[d.targetId]?.activeEffects?.some(e=>e.id===d.effectId&&e.sourceActorId===d.casterId&&e.remainingSeconds===d.dueAfterSeconds)))
    throw new Error(SANCTIFIED_CHRONOLOGY_ERROR);
  const sacrifice=needsSacrifice?settleStoryJourneySacrifice(
    {...save,party:nextParty,partyVitals:nextVitals},elapsedDeltaSeconds,ts,runKey,tickMemberIds):null;
  if(needsSacrifice&&!sacrifice)throw new Error(SANCTIFIED_CHRONOLOGY_ERROR);
  if(sacrifice){
    Object.assign(nextVitals,sacrifice.vitals);
    for(const [id,fresh] of freshByHero)nextVitals[id]={...nextVitals[id],activeEffects:[...(nextVitals[id].activeEffects??[]),...fresh]};
  }
  const nextCompanions = syncStoryCompanionsFromCombat(
    save.companions,
    nextParty,
    afterState,
    ts,
  );

  // Registra conjurações recentes (regra SRD 3.5 de 8h Recent Casting Limit)
  // e encerra a janela pós-descanso de preparo completo da tradição conjurada.
  const addedCasts = [...baseResources.recentCasts];
  let nextPrepByHero = baseResources.prepByHero;
  if (input.kind === "cast" || input.kind === "convert-cleric-cure") {
    const spell = getSpell(canonicalizeSpellId(input.spellId));
    const entry = input.preparedEntryId
      ? actor.preparedEntries?.find((e) => e.entryId === input.preparedEntryId)
      : undefined;
    const prog = entry
      ? actor.casterProgressions?.find((p) => p.listId === entry.progressionId)
      : undefined;
    nextPrepByHero = clearAuthoritativePrepWindows(nextPrepByHero, {
      heroId: actorHero.id,
      tradition: prog?.caster ?? "both",
    });
    addedCasts.push({
      heroId: actorHero.id,
      castAtSeconds: nextClock.elapsedSeconds,
      circle: entry?.circle ?? spell.level,
      ...(entry ? { progressionId: entry.progressionId, entryId: entry.entryId } : {}),
      spellId: spell.id,
    });
  }
  const cutoff = Math.max(0, nextClock.elapsedSeconds - RECENT_CASTING_WINDOW_SECONDS * 2);
  const filteredEvents = afterState.log.filter(
    (e) =>
      !e.message?.includes("Nenhum adversário ativo no tabuleiro") &&
      !e.message?.includes("encerrar o encontro ou revelar reforços"),
  );
  const summaryPt =
    [...filteredEvents.map(e=>e.message),...(sacrifice?.events.map(e=>e.summaryPt)??[])]
      .filter(Boolean)
      .join(" ") || `${actorHero.name} concluiu preparação fora de combate.`;

  const resourcesWithSacrifice=(sacrifice?.events??[]).reduce(
    (resources,event)=>appendLedgerEntry(resources,{...event,kind:"out-of-combat"}),baseResources);
  const nextResources = appendLedgerEntry(
    {
      ...resourcesWithSacrifice,
      prepByHero: nextPrepByHero,
      recentCasts: addedCasts.filter((c) => c.castAtSeconds >= cutoff),
    },
    {
      key: runKey,
      atSeconds: nextClock.elapsedSeconds,
      kind: "out-of-combat",
      summaryPt,
    },
  );

  // Se estiver no pós-combate (vitória/exploração 3D), espelha os vitais atualizados e log no `activeCombat`
  let nextActiveCombat = save.activeCombat;
  if (save.phase === "combat" && save.activeCombat?.status === "party_won") {
    const clonedCombat = structuredClone(save.activeCombat);
    let nextSeq =
      clonedCombat.log.reduce((max, item) => Math.max(max, item.seq ?? 0), 0) + 1;
    clonedCombat.combatants = clonedCombat.combatants.map((unit) => {
      if (unit.team !== "party") return unit;
      const updatedUnit = afterState.combatants.find((c) => c.id === unit.id);
      if (!updatedUnit) return unit;
      return {
        ...updatedUnit,
        position: { ...unit.position },
        facing: unit.facing,
      };
    });
    for (const ev of filteredEvents) {
      clonedCombat.log.push({ ...ev, seq: nextSeq++ });
    }
    nextActiveCombat = clonedCombat;
  }

  const nextSave: CampaignSaveV1 = {
    ...save,
    journeyResourcesVersion: save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
    journeyClock: nextClock,
    journeyResources: nextResources,
    party: nextParty,
    partyVitals: nextVitals,
    ...(nextCompanions !== undefined ? { companions: nextCompanions } : {}),
    ...(nextActiveCombat !== save.activeCombat ? { activeCombat: nextActiveCombat } : {}),
    revision: save.revision + 1,
    updatedAt: ts,
  };

  return {
    save: nextSave,
    summaryPt,
    events: filteredEvents,
  };
}

/**
 * Resumo leve de status por herói (PV, slots restantes, recursos diários e efeitos ativos)
 * para exibição no painel do grupo em Solo e Co-op.
 */
export interface HeroResourceStatusView {
  heroId: string;
  name: string;
  level: number;
  classId: string;
  hp: number;
  maxHp: number;
  tempHp: number;
  nonlethalDamage: number;
  conditions: string[];
  dead: boolean;
  dyingOrUnconscious: boolean;
  activeEffects: Array<{ id: string; label: string; remainingLabel: string }>;
  spellSlotsSummary: Array<{ circle: number; remaining: number; max: number }>;
  dailyResources: Array<{ label: string; remaining: number; max: number }>;
  consumablesCount: number;
  activeFormName?: string;
}

function formatRemainingDurationPt(remainingSeconds?: number | null, durationKind?: string): string {
  if (durationKind === "permanent") return "Permanente";
  if (typeof remainingSeconds !== "number" || !Number.isFinite(remainingSeconds)) return "Ativo";
  if (remainingSeconds >= 3600) {
    const h = Math.floor(remainingSeconds / 3600);
    const m = Math.floor((remainingSeconds % 3600) / 60);
    return m > 0 ? `${h}h ${m}min` : `${h}h`;
  }
  if (remainingSeconds >= 60) {
    return `${Math.ceil(remainingSeconds / 60)} min`;
  }
  return `${Math.max(1, Math.ceil(remainingSeconds / 6))} rod.`;
}

export function buildPartyResourceStatusViews(save: CampaignSaveV1): HeroResourceStatusView[] {
  return save.party.map((hero) => {
    const unit = combatantFromBuild(hero, { x: 0, y: 0 });
    const vitals = save.partyVitals?.[hero.id];
    applyStoryHeroVitalsToCombatant(unit, vitals, {
      journeyResourcesVersion: save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
    });
    const baseMax = computeUnbuffedBaseMaxHp(hero);
    const slotMap = new Map<number, { remaining: number; max: number }>();
    if (unit.preparedEntries && unit.preparedEntries.length > 0) {
      for (const entry of unit.preparedEntries) {
        if (!entry.executable) continue;
        const cur = slotMap.get(entry.circle) ?? { remaining: 0, max: 0 };
        cur.max += 1;
        if (!entry.spent) cur.remaining += 1;
        slotMap.set(entry.circle, cur);
      }
    } else if (unit.spellSlots.length > 0) {
      for (const slot of unit.spellSlots) {
        if (slot.max <= 0) continue;
        slotMap.set(slot.level, { remaining: slot.remaining, max: slot.max });
      }
    }

    const dailyResources: Array<{ label: string; remaining: number; max: number }> = [];
    if (unit.turnUndeadMax && unit.turnUndeadMax > 0) {
      dailyResources.push({
        label: "Expulsar Mortos-Vivos",
        remaining: unit.turnUndeadRemaining ?? 0,
        max: unit.turnUndeadMax,
      });
    }
    if (unit.wildShapeUsesMax && unit.wildShapeUsesMax > 0) {
      dailyResources.push({
        label: "Forma Selvagem",
        remaining: unit.wildShapeUsesRemaining ?? 0,
        max: unit.wildShapeUsesMax,
      });
    }
    const baseUnit = combatantFromBuild(hero, { x: 0, y: 0 });
    if (baseUnit.rageRemaining > 0) {
      dailyResources.push({
        label: "Fúria",
        remaining: unit.rageRemaining,
        max: baseUnit.rageRemaining,
      });
    }
    if (baseUnit.smiteRemaining > 0) {
      dailyResources.push({
        label: "Destruir o Mal",
        remaining: unit.smiteRemaining,
        max: baseUnit.smiteRemaining,
      });
    }
    if (baseUnit.layOnHands > 0) {
      dailyResources.push({
        label: "Imposição de Mãos",
        remaining: unit.layOnHands,
        max: baseUnit.layOnHands,
      });
    }

    const consumablesCount =
      (unit.consumableInstances?.reduce((sum, c) => sum + c.charges, 0) ?? 0) +
      (unit.consumableInstances?.length
        ? 0
        : (hero.bag ?? []).filter((id) => Boolean(resolveCombatConsumableFromLegacyId(id))).length);

    const dead = unit.hp <= -10 || hasCondition(unit, "dead");
    const dyingOrUnconscious =
      !dead &&
      (unit.hp <= 0 ||
        hasCondition(unit, "dying") ||
        hasCondition(unit, "stable") ||
        hasCondition(unit, "unconscious"));

    return {
      heroId: hero.id,
      name: hero.name,
      level: hero.level,
      classId: hero.classId,
      hp: unit.hp,
      maxHp: baseMax,
      tempHp: unit.tempHp ?? 0,
      nonlethalDamage: unit.nonlethalDamage ?? 0,
      conditions: [...unit.conditions],
      dead,
      dyingOrUnconscious,
      activeEffects: (unit.activeEffects ?? []).map((eff) => ({
        id: eff.id,
        label: eff.label ?? eff.effectSpecId.replace(/^spell:/, ""),
        remainingLabel: formatRemainingDurationPt(eff.remainingSeconds, eff.durationKind),
      })),
      spellSlotsSummary: [...slotMap.entries()]
        .sort(([a], [b]) => a - b)
        .map(([circle, counts]) => ({ circle, ...counts })),
      dailyResources,
      consumablesCount,
      ...(unit.activeTransformation
        ? { activeFormName: unit.activeTransformation.formNamePt }
        : {}),
    };
  });
}

export function describePartyReadinessSummary(save: CampaignSaveV1): {
  woundedCount: number;
  criticalNames: string[];
  deadNames: string[];
  totalAvailableSlots: number;
  summaryPt: string;
} {
  const views = buildPartyResourceStatusViews(save);
  const wounded = views.filter((v) => !v.dead && v.hp < v.maxHp);
  const critical = views.filter((v) => !v.dead && (v.hp <= Math.max(5, Math.floor(v.maxHp * 0.25)) || v.dyingOrUnconscious));
  const dead = views.filter((v) => v.dead);
  const replacedDeadIds = new Set(
    Object.entries(save.companionReturnState?.deathMetadataByCompanionId ?? {})
      .filter(([, meta]) => Boolean(meta?.replacedByCompanionId))
      .map(([compId]) => compId),
  );
  const deadCompanionNames = (save.companions ?? [])
    .filter(
      (c) =>
        save.party.some((h) => h.id === c.ownerEntityId) &&
        (c.status === "dead" || c.vitals.currentHp <= -10) &&
        !replacedDeadIds.has(c.id),
    )
    .map((c) => c.name);
  const allDeadNames = [...dead.map((d) => d.name), ...deadCompanionNames];
  const totalSlots = views.reduce(
    (sum, v) => sum + v.spellSlotsSummary.reduce((s, slot) => s + slot.remaining, 0),
    0,
  );
  const parts: string[] = [];
  if (allDeadNames.length > 0) parts.push(`${allDeadNames.join(", ")} morto(s)`);
  if (critical.length > 0) {
    parts.push(
      `crítico: ${critical.map((c) => `${c.name} ${c.hp}/${c.maxHp} PV`).join(", ")}`,
    );
  } else if (wounded.length > 0) {
    parts.push(`${wounded.length} ${wounded.length === 1 ? "herói ferido" : "heróis feridos"}`);
  } else {
    parts.push("grupo com PV cheios");
  }
  parts.push(`${totalSlots} ${totalSlots === 1 ? "espaço de magia restante" : "espaços de magia restantes"}`);
  return {
    woundedCount: wounded.length,
    criticalNames: critical.map((c) => c.name),
    deadNames: allDeadNames,
    totalAvailableSlots: totalSlots,
    summaryPt: parts.join(" · "),
  };
}

export function buildOutOfCombatHeroTooltip(hero: CharacterBuild): string {
  const s = summarizeBuild(hero);
  return `${hero.name} · Nv ${hero.level} · CA ${s.ac} · PV máx. ${s.hp}`;
}
