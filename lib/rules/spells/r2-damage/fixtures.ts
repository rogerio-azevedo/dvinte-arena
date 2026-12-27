import { makeCombatant } from "../../combat/factory";
import type { ArenaMap, CombatState, Combatant, Position } from "../../types";
import type {
  R2ActionExecutionContext,
  R2AuthoritativePerceptionContext,
  R2HostVerifiedOriginContext,
  ShatterObjectDescriptor,
} from "./types";

/**
 * Fixtures 100% sintéticas para validação pura de R2 (Clérigo NC 13, Clérigo Repreensão NC 13/18,
 * Druida NC 8 e conjurador baixo NC 3). Zero ID real de banco/jogador/ficha.
 */

export const R2_OPEN_MAP: ArenaMap = {
  width: 60,
  height: 60,
  walls: [],
};

export function makeSyntheticCleric13(overrides: Partial<Combatant> = {}): Combatant {
  const base = makeCombatant({
    id: "syn-cleric-13",
    name: "Clérigo Sintético NC13",
    team: "party",
    kind: "pc",
    position: { x: 4, y: 4 },
    abilities: { str: 16, dex: 12, con: 14, int: 14, wis: 22, cha: 16 },
    hp: 112,
    bab: 9,
    creatureType: "Humanoid",
    attacks: [
      {
        id: "syn-morningstar",
        name: "Maça Estrela",
        kind: "melee",
        damage: "1d8",
        damageType: "bludgeoning",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 1,
        damageBonus: 1,
      },
    ],
  });

  return {
    ...base,
    saves: { fort: 10, ref: 5, will: 14 },
    classId: "cleric",
    level: 13,
    casterLevel: 13,
    spellcasting: "prepared",
    spellAbility: "wis",
    alignment: "NB",
    deityId: "pelor",
    turnUndeadMode: "turn",
    turnUndeadLevel: 13,
    turnUndeadRemaining: 6,
    turnUndeadMax: 6,
    feats: ["toughness"],
    casterProgressions: [
      {
        listId: "cleric",
        labelPt: "Clérigo (Sintético NC13)",
        caster: "divine",
        casting: "prepared",
        spellAbility: "wis",
        casterLevel: 13,
        effectiveTableLevel: 13,
        maxUnlockedCircle: 7,
        baseSlotsPerDay: [6, 5, 5, 4, 4, 3, 2, 1],
      },
    ],
    preparedEntries: [
      {
        entryId: "prep:syn-c13:2:shatter:0",
        spellId: "shatter",
        progressionId: "cleric",
        circle: 2,
        domainRestricted: false,
        spent: false,
        executable: true,
      },
      {
        entryId: "prep:syn-c13:5:flame-strike:0",
        spellId: "flame-strike",
        progressionId: "cleric",
        circle: 5,
        domainRestricted: false,
        spent: false,
        executable: true,
      },
      {
        entryId: "prep:syn-c13:5:dom:flame-strike",
        spellId: "flame-strike",
        progressionId: "cleric",
        circle: 5,
        domainRestricted: true,
        nativeDomainCircle: 5,
        spent: false,
        executable: true,
      },
      {
        entryId: "prep:syn-c13:5:inflict-light-wounds-mass:0",
        spellId: "inflict-light-wounds-mass",
        progressionId: "cleric",
        circle: 5,
        domainRestricted: false,
        spent: false,
        executable: true,
      },
      {
        entryId: "prep:syn-c13:6:inflict-moderate-wounds-mass:0",
        spellId: "inflict-moderate-wounds-mass",
        progressionId: "cleric",
        circle: 6,
        domainRestricted: false,
        spent: false,
        executable: true,
      },
      {
        entryId: "prep:syn-c13:7:inflict-serious-wounds-mass:0",
        spellId: "inflict-serious-wounds-mass",
        progressionId: "cleric",
        circle: 7,
        domainRestricted: false,
        spent: false,
        executable: true,
      },
      {
        entryId: "prep:syn-c13:7:spent:inflict-serious",
        spellId: "inflict-serious-wounds-mass",
        progressionId: "cleric",
        circle: 7,
        domainRestricted: false,
        spent: true,
        executable: true,
      },
      {
        entryId: "prep:syn-c13:3:anyspell:shatter",
        spellId: "shatter",
        progressionId: "cleric",
        circle: 3,
        domainRestricted: true,
        nativeDomainCircle: 3,
        spent: false,
        executable: true,
        viaAnyspell: {
          entryId: "prep:syn-c13:3:anyspell:shatter",
          progressionId: "cleric",
          anyspellSpellId: "anyspell",
          domainSlotCircle: 3,
          arcaneSpellId: "shatter",
          arcaneSpellNamePt: "Despedaçar",
          arcaneListId: "wizard",
          arcaneCircle: 2,
          school: "evocation",
          casterLevel: 13,
          spellAbility: "wis",
          hasSomaticComponent: true,
          componentsLabelPt: "V, G, M",
          sourceKind: "scroll",
          sourceLabel: "Pergaminho Sintético de Despedaçar",
          preparationMinutes: 15,
          preparedAt: "2026-12-26T20:00:00.000Z",
          isArcane: true,
          dmmEligible: false,
          requiresManualAdjudication: false,
        },
      },
    ],
    ...overrides,
  };
}

export function makeSyntheticRebukeCleric(
  casterLevel = 13,
  overrides: Partial<Combatant> = {},
): Combatant {
  const maxCircle = casterLevel >= 15 ? 8 : 7;
  const base = makeSyntheticCleric13({
    id: `syn-rebuke-cleric-${casterLevel}`,
    name: `Clérigo Repreensão Sintético NC${casterLevel}`,
    alignment: "NM",
    deityId: "nerull",
    turnUndeadMode: "rebuke",
    level: casterLevel,
    casterLevel,
    casterProgressions: [
      {
        listId: "cleric",
        labelPt: `Clérigo Repreensão NC${casterLevel}`,
        caster: "divine",
        casting: "prepared",
        spellAbility: "wis",
        casterLevel,
        effectiveTableLevel: casterLevel,
        maxUnlockedCircle: maxCircle,
        baseSlotsPerDay: [6, 5, 5, 4, 4, 4, 3, 2, maxCircle >= 8 ? 1 : 0],
      },
    ],
    preparedEntries: [
      {
        entryId: `prep:rebuke:2:dom:shatter`,
        spellId: "shatter",
        progressionId: "cleric",
        circle: 2,
        domainRestricted: true,
        nativeDomainCircle: 2,
        spent: false,
        executable: true,
      },
      {
        entryId: `prep:rebuke:5:dom:inflict-light-mass`,
        spellId: "inflict-light-wounds-mass",
        progressionId: "cleric",
        circle: 5,
        domainRestricted: true,
        nativeDomainCircle: 5,
        spent: false,
        executable: true,
      },
      {
        entryId: `prep:rebuke:5:normal:bless-placeholder`,
        spellId: "flame-strike",
        progressionId: "cleric",
        circle: 5,
        domainRestricted: false,
        spent: false,
        executable: true,
      },
      {
        entryId: `prep:rebuke:7:normal:sacrifiable`,
        spellId: "spell-heal",
        progressionId: "cleric",
        circle: 7,
        domainRestricted: false,
        spent: false,
        executable: true,
      },
      {
        entryId: `prep:rebuke:7:dom:non-convertible`,
        spellId: "dictum",
        progressionId: "cleric",
        circle: 7,
        domainRestricted: true,
        nativeDomainCircle: 7,
        spent: false,
        executable: true,
      },
      {
        entryId: `prep:rebuke:7:inflict-serious`,
        spellId: "inflict-serious-wounds-mass",
        progressionId: "cleric",
        circle: 7,
        domainRestricted: false,
        spent: false,
        executable: true,
      },
      ...(maxCircle >= 8
        ? [
            {
              entryId: `prep:rebuke:8:inflict-critical`,
              spellId: "inflict-critical-wounds-mass",
              progressionId: "cleric",
              circle: 8,
              domainRestricted: false,
              spent: false,
              executable: true,
            },
            {
              entryId: `prep:rebuke:8:normal:sacrifiable`,
              spellId: "antimagic-field",
              progressionId: "cleric",
              circle: 8,
              domainRestricted: false,
              spent: false,
              executable: true,
            },
          ]
        : []),
    ],
    ...overrides,
  });
  return base;
}

export function makeSyntheticDruid8(overrides: Partial<Combatant> = {}): Combatant {
  const base = makeCombatant({
    id: "syn-druid-8",
    name: "Druida Sintético NC8",
    team: "party",
    kind: "pc",
    position: { x: 4, y: 4 },
    abilities: { str: 14, dex: 14, con: 16, int: 12, wis: 20, cha: 10 },
    hp: 96,
    bab: 6,
    creatureType: "Humanoid",
    attacks: [
      {
        id: "syn-scimitar",
        name: "Cimitarra",
        kind: "melee",
        damage: "1d6",
        damageType: "slashing",
        critRange: 18,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });

  return {
    ...base,
    saves: { fort: 9, ref: 4, will: 11 },
    classId: "druid",
    level: 13, // ex.: Druida 8 / Metamorfo de Guerra 5 -> progressão divina continua NC 8, máx. 4º círculo!
    druidLevel: 8,
    warshaperLevel: 5,
    casterLevel: 8,
    spellcasting: "prepared",
    spellAbility: "wis",
    alignment: "N",
    feats: ["toughness"],
    casterProgressions: [
      {
        listId: "druid",
        labelPt: "Druida (Sintético NC8)",
        caster: "divine",
        casting: "prepared",
        spellAbility: "wis",
        casterLevel: 8,
        effectiveTableLevel: 8,
        maxUnlockedCircle: 4,
        baseSlotsPerDay: [6, 4, 3, 3, 2],
      },
    ],
    preparedEntries: [
      {
        entryId: "prep:syn-d8:4:flame-strike:0",
        spellId: "flame-strike",
        progressionId: "druid",
        circle: 4,
        domainRestricted: false,
        spent: false,
        executable: true,
      },
    ],
    ...overrides,
  };
}

export function makeSyntheticCleric3(overrides: Partial<Combatant> = {}): Combatant {
  return makeSyntheticCleric13({
    id: "syn-cleric-3",
    name: "Clérigo Sintético NC3",
    level: 3,
    casterLevel: 3,
    abilities: { str: 14, dex: 10, con: 14, int: 12, wis: 16, cha: 12 },
    casterProgressions: [
      {
        listId: "cleric",
        labelPt: "Clérigo NC3",
        caster: "divine",
        casting: "prepared",
        spellAbility: "wis",
        casterLevel: 3,
        effectiveTableLevel: 3,
        maxUnlockedCircle: 2,
        baseSlotsPerDay: [4, 2, 1],
      },
    ],
    preparedEntries: [
      {
        entryId: "prep:syn-c3:2:shatter:0",
        spellId: "shatter",
        progressionId: "cleric",
        circle: 2,
        domainRestricted: false,
        spent: false,
        executable: true,
      },
    ],
    ...overrides,
  });
}

export function makeTargetCombatant(
  id: string,
  name: string,
  pos: Position,
  overrides: Partial<Combatant> = {},
): Combatant {
  const base = makeCombatant({
    id,
    name,
    team: overrides.team ?? "monsters",
    kind: overrides.kind ?? "monster",
    position: pos,
    abilities: overrides.abilities ?? { str: 14, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
    hp: overrides.hp ?? 100,
    bab: overrides.bab ?? 6,
    creatureType: overrides.creatureType ?? "Humanoid",
    attacks: overrides.attacks ?? [
      {
        id: `${id}-claw`,
        name: "Ataque",
        kind: "melee",
        damage: "1d6",
        damageType: "slashing",
        critRange: 20,
        critMultiplier: 2,
        rangeIncrement: 0,
        reachFeet: 5,
        attackBonus: 0,
        damageBonus: 0,
      },
    ],
  });
  return { ...base, saves: overrides.saves ?? { fort: 5, ref: 4, will: 4 }, ...overrides };
}

export function makeSyntheticState(
  combatants: Combatant[],
  map: ArenaMap = R2_OPEN_MAP,
  overrides: Partial<Pick<CombatState, "round" | "rulesVersion">> = {},
): Pick<CombatState, "map" | "combatants" | "round" | "rulesVersion"> {
  return {
    map,
    combatants,
    round: overrides.round ?? 1,
    rulesVersion: overrides.rulesVersion ?? "checks-v3",
  };
}

export function makeShatterObject(
  overrides: Partial<ShatterObjectDescriptor> & Pick<ShatterObjectDescriptor, "objectId" | "name" | "position">,
): ShatterObjectDescriptor {
  return {
    ...overrides,
  };
}

let syntheticActionSeq = 0;

export function makeHostExecution(
  overrides: Partial<R2ActionExecutionContext> = {},
): R2ActionExecutionContext {
  syntheticActionSeq += 1;
  return {
    actionId: overrides.actionId ?? `syn-act-${syntheticActionSeq}`,
    stateRevision: overrides.stateRevision ?? "syn-rev-1",
    ...(overrides.appliedActionIds ? { appliedActionIds: overrides.appliedActionIds } : {}),
    ...(overrides.consumedRollSourceIds ? { consumedRollSourceIds: overrides.consumedRollSourceIds } : {}),
    ...(overrides.frozenPlan ? { frozenPlan: overrides.frozenPlan } : {}),
  };
}

export function makeHostPerception(
  actor: Pick<Combatant, "id">,
  perceivedCombatantIds: readonly string[] | ReadonlySet<string>,
  opts: { visionRevision?: string; perceivedObjectIds?: readonly string[] | ReadonlySet<string> } = {},
): R2AuthoritativePerceptionContext {
  return {
    verifiedByHost: true,
    viewerActorId: actor.id,
    visionRevision: opts.visionRevision ?? "syn-vis-1",
    perceivedCombatantIds,
    ...(opts.perceivedObjectIds ? { perceivedObjectIds: opts.perceivedObjectIds } : {}),
  };
}

export function makeHostOrigin(
  overrides: Omit<R2HostVerifiedOriginContext, "verifiedByHost"> = {},
): R2HostVerifiedOriginContext {
  return {
    verifiedByHost: true,
    ...overrides,
  };
}
