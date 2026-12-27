import type { SpellDef, SpellList } from "../catalog";
import { canonicalizeSpellId } from "../canonical-id";
import {
  P6_EXCLUDED_ALREADY_FUNCTIONAL_IDS,
  P6_MASS_ABILITY_BUFF_IDS,
  P6_MASS_BUFF_SPELL_IDS,
  P6_SRD_PINNED_COMMIT,
  type P6MassAbilityBuffId,
  type P6MassBuffSpellId,
  type P6SpellListId,
  type P6SpellSpec,
} from "./types";

const MASS_CLOSE_RANGE = {
  kind: "close" as const,
  baseFeet: 25,
  perLevelFeet: 5,
  stepLevels: 2,
};

const MEDIUM_RANGE = {
  kind: "medium" as const,
  baseFeet: 100,
  perLevelFeet: 10,
  stepLevels: 1,
};

const TOUCH_RANGE = {
  kind: "touch" as const,
  baseFeet: 5,
};

const MASS_ONE_PER_CL_TARGETING = {
  mode: "multi-creature" as const,
  targetsPerClDivisor: 1,
  maxPairwiseSpreadFeet: 30,
  livingOnly: false,
  willingOnly: false,
};

const ONE_MIN_PER_CL_DURATION = {
  kind: "minutes-per-cl" as const,
  roundsPerCl: 10,
  dismissible: false,
  activeEffectDurationKind: "minutes" as const,
  textPt: "1 min/nível",
};

/**
 * Aliases locais do lote P6-BUFFS para resolução interna e futuro registro serial
 * em `canonical-id.ts` (nenhum arquivo compartilhado é alterado nesta fatia).
 */
export const P6_MASS_BUFF_ALIASES: Readonly<Record<string, P6MassBuffSpellId>> = {
  "bears-endurance-mass": "bears-endurance-mass",
  "mass-bears-endurance": "bears-endurance-mass",
  "vigor-do-urso-em-massa": "bears-endurance-mass",
  "bulls-strength-mass": "bulls-strength-mass",
  "mass-bulls-strength": "bulls-strength-mass",
  "forca-do-touro-em-massa": "bulls-strength-mass",
  "cats-grace-mass": "cats-grace-mass",
  "mass-cats-grace": "cats-grace-mass",
  "agilidade-do-gato-em-massa": "cats-grace-mass",
  "eagles-splendor-mass": "eagles-splendor-mass",
  "mass-eagles-splendor": "eagles-splendor-mass",
  "esplendor-da-aguia-em-massa": "eagles-splendor-mass",
  "foxs-cunning-mass": "foxs-cunning-mass",
  "mass-foxs-cunning": "foxs-cunning-mass",
  "astucia-da-raposa-em-massa": "foxs-cunning-mass",
  "owls-wisdom-mass": "owls-wisdom-mass",
  "mass-owls-wisdom": "owls-wisdom-mass",
  "sabedoria-da-coruja-em-massa": "owls-wisdom-mass",
  "good-hope": "good-hope",
  "esperanca-renovada": "good-hope",
  "boa-esperanca": "good-hope",
  "crushing-despair": "crushing-despair",
  "desespero-esmagador": "crushing-despair",
  "heroism-greater": "heroism-greater",
  "greater-heroism": "heroism-greater",
  "heroismo-maior": "heroism-greater",
  rage: "rage",
  "furia-magia": "rage",
  virtue: "virtue",
  virtude: "virtue",
};

const P6_MASS_BUFF_SET = new Set<string>(P6_MASS_BUFF_SPELL_IDS);
const P6_MASS_ABILITY_SET = new Set<string>(P6_MASS_ABILITY_BUFF_IDS);
const P6_EXCLUDED_SET = new Set<string>(P6_EXCLUDED_ALREADY_FUNCTIONAL_IDS);

export function canonicalizeP6MassBuffSpellId(rawId: string): string {
  const base = canonicalizeSpellId(rawId);
  return P6_MASS_BUFF_ALIASES[base] ?? base;
}

export function isP6MassBuffSpellId(spellId: string): spellId is P6MassBuffSpellId {
  return P6_MASS_BUFF_SET.has(canonicalizeP6MassBuffSpellId(spellId));
}

export function isP6MassAbilityBuffId(spellId: string): spellId is P6MassAbilityBuffId {
  return P6_MASS_ABILITY_SET.has(canonicalizeP6MassBuffSpellId(spellId));
}

export function isP6ExcludedAlreadyFunctionalId(spellId: string): boolean {
  return P6_EXCLUDED_SET.has(canonicalizeSpellId(spellId));
}

/**
 * Especificações SRD 3.5 verificadas campo a campo contra o snapshot local fixado
 * (`lib/data/compendium/generated/spells.json`, commit `c7f30a0ce11a579f75456746f278a4c75f67b4c1`).
 *
 * - Nenhum selo é promovido nesta fatia (`honestCatalogSupport: "reference"` em todos os 11 IDs).
 * - `aid` foi explicitamente excluída porque já está ativa e funcional em `catalog.ts`/`effects.ts`.
 * - `bears-endurance-mass` corrige discrepância do parser local (espaço antes do apóstrofo em
 *   `"bear ’s endurance"` impediu herança de `bears-endurance` em duration/save/SR/DF).
 */
export const P6_MASS_BUFF_SPECS: Readonly<Record<P6MassBuffSpellId, P6SpellSpec>> = {
  "bears-endurance-mass": {
    id: "bears-endurance-mass",
    family: "mass-ability-enhancement",
    namePt: "Vigor do Urso em Massa",
    nameEn: "Bear’s Endurance, Mass",
    school: "transmutation",
    descriptors: [],
    levelsByList: { cleric: 6, druid: 6, sorcerer: 6, wizard: 6 },
    defaultCircle: 6,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: false,
      divineFocus: true,
      expensiveMaterialGp: 0,
      xpCost: 0,
    },
    rangeSpec: MASS_CLOSE_RANGE,
    targeting: {
      ...MASS_ONE_PER_CL_TARGETING,
      requiresConScoreForBenefit: true,
    },
    duration: ONE_MIN_PER_CL_DURATION,
    save: {
      type: "will",
      effect: "harmless",
      textPt: "Vontade anula (inofensivo)",
    },
    spellResistance: {
      applies: true,
      harmless: true,
      textPt: "Sim (inofensivo)",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente exige alcance Pessoal ou Fixo; Vigor do Urso em Massa tem alcance Curto.",
      dmmExtendEligibleLists: ["cleric", "druid"],
    },
    numericEffect: {
      effectSpecId: "spell:bears-endurance-mass",
      polarity: "buff",
      bonusType: "enhancement",
      abilityBonus: {
        bonusType: "enhancement",
        bonuses: { con: 4 },
        grantsReversibleConHp: true,
      },
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-a-b.md",
      anchor: "bears-endurance-mass",
      commit: P6_SRD_PINNED_COMMIT,
    },
    parserDiscrepancy: {
      shardFieldsMalformed: ["duration", "savingThrow", "spellResistance", "components.divineFocus", "baseSpellId"],
      srdInheritedFrom: "bears-endurance",
      explanationPt:
        "No shard spells.json o texto 'bear ’s endurance' (espaço antes do apóstrofo) impediu o parser de herdar bears-endurance, deixando duration=special, save=none, SR=false e divineFocus=false. O texto literal SRD 3.5 herda 1 min/NC, Vontade anula (inofensivo), RM Sim (inofensivo) e foco divino (V, S, DF).",
    },
    engineCompatibility: {
      nativeSharedFields: [
        "ActiveEffect.abilityBonus.con (+4 enhancement, não empilha com equipamento ou bears-endurance)",
        "effectiveAbilityBreakdown + effectiveSaveBreakdownDetailed (Fortitude +2 líquido sem dupla contagem)",
        "effective-sheet.ts (CON, Fortitude, perícias baseadas em CON)",
      ],
      sharedIntegrationGaps: [
        "engine.ts/ability-damage.ts ainda não aplica nem reverte PV derivados de aumento temporário de CON (+2 PV/DV reais, não PV temporários, perdidos ao encerrar).",
        "Multi-alvo explícito (`targetIds` <= 1/NC, dispersão 3D <= 30 pés) precisa entrar no dispatcher de buffs.",
      ],
      explorationPreBuffCandidate: true,
      explorationPreBuffReasonPt:
        "Buff divino de 1 ação padrão e 1 min/NC (Clérigo/Druida 6); seguro para `scene_cast_buff` após integração do ajuste reversível de PV de CON.",
    },
  },

  "bulls-strength-mass": {
    id: "bulls-strength-mass",
    family: "mass-ability-enhancement",
    namePt: "Força do Touro em Massa",
    nameEn: "Bull’s Strength, Mass",
    school: "transmutation",
    descriptors: [],
    levelsByList: { cleric: 6, druid: 6, sorcerer: 6, wizard: 6 },
    defaultCircle: 6,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    components: {
      verbal: true,
      somatic: true,
      material: true,
      focus: false,
      divineFocus: true,
      expensiveMaterialGp: 0,
      xpCost: 0,
    },
    rangeSpec: MASS_CLOSE_RANGE,
    targeting: MASS_ONE_PER_CL_TARGETING,
    duration: ONE_MIN_PER_CL_DURATION,
    save: {
      type: "will",
      effect: "harmless",
      textPt: "Vontade anula (inofensivo)",
    },
    spellResistance: {
      applies: true,
      harmless: true,
      textPt: "Sim (inofensivo)",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente exige alcance Pessoal ou Fixo; Força do Touro em Massa tem alcance Curto.",
      dmmExtendEligibleLists: ["cleric", "druid"],
    },
    numericEffect: {
      effectSpecId: "spell:bulls-strength-mass",
      polarity: "buff",
      bonusType: "enhancement",
      abilityBonus: {
        bonusType: "enhancement",
        bonuses: { str: 4 },
      },
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-a-b.md",
      anchor: "bulls-strength-mass",
      commit: P6_SRD_PINNED_COMMIT,
    },
    engineCompatibility: {
      nativeSharedFields: [
        "ActiveEffect.abilityBonus.str (+4 enhancement, não empilha com equipamento, bulls-strength ou divine-power +6)",
        "effectiveAbilityBreakdown + effectiveAttackProfileBreakdown (ataque/dano corpo a corpo) + effective-sheet.ts",
      ],
      sharedIntegrationGaps: [
        "Multi-alvo explícito (`targetIds` <= 1/NC, dispersão 3D <= 30 pés) no dispatcher de buffs.",
      ],
      explorationPreBuffCandidate: true,
      explorationPreBuffReasonPt:
        "Buff divino puro de 1 ação padrão e 1 min/NC (Clérigo/Druida 6); seguro para `scene_cast_buff` após integração serial.",
    },
  },

  "cats-grace-mass": {
    id: "cats-grace-mass",
    family: "mass-ability-enhancement",
    namePt: "Agilidade do Gato em Massa",
    nameEn: "Cat’s Grace, Mass",
    school: "transmutation",
    descriptors: [],
    levelsByList: { bard: 6, druid: 6, sorcerer: 6, wizard: 6 },
    defaultCircle: 6,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    components: {
      verbal: true,
      somatic: true,
      material: true,
      focus: false,
      divineFocus: false,
      expensiveMaterialGp: 0,
      xpCost: 0,
    },
    rangeSpec: MASS_CLOSE_RANGE,
    targeting: MASS_ONE_PER_CL_TARGETING,
    duration: ONE_MIN_PER_CL_DURATION,
    save: {
      type: "will",
      effect: "harmless",
      textPt: "Vontade anula (inofensivo)",
    },
    spellResistance: {
      applies: true,
      harmless: true,
      textPt: "Sim",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente exige alcance Pessoal ou Fixo; Agilidade do Gato em Massa tem alcance Curto.",
      dmmExtendEligibleLists: ["druid"],
    },
    numericEffect: {
      effectSpecId: "spell:cats-grace-mass",
      polarity: "buff",
      bonusType: "enhancement",
      abilityBonus: {
        bonusType: "enhancement",
        bonuses: { dex: 4 },
      },
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-c.md",
      anchor: "cats-grace-mass",
      commit: P6_SRD_PINNED_COMMIT,
    },
    engineCompatibility: {
      nativeSharedFields: [
        "ActiveEffect.abilityBonus.dex (+4 enhancement, respeita maxDex da armadura na CA)",
        "effectiveAbilityBreakdown + combatantAcBreakdown + effectiveSaveBreakdownDetailed (Reflexos) + effective-sheet.ts",
      ],
      sharedIntegrationGaps: [
        "Multi-alvo explícito (`targetIds` <= 1/NC, dispersão 3D <= 30 pés) no dispatcher de buffs.",
      ],
      explorationPreBuffCandidate: true,
      explorationPreBuffReasonPt:
        "Buff divino puro para Druida 6 (1 ação padrão, 1 min/NC); não entra em lista Clérigo.",
    },
  },

  "eagles-splendor-mass": {
    id: "eagles-splendor-mass",
    family: "mass-ability-enhancement",
    namePt: "Esplendor da Águia em Massa",
    nameEn: "Eagle’s Splendor, Mass",
    school: "transmutation",
    descriptors: [],
    levelsByList: { bard: 6, cleric: 6, sorcerer: 6, wizard: 6 },
    defaultCircle: 6,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    components: {
      verbal: true,
      somatic: true,
      material: true,
      focus: false,
      divineFocus: true,
      expensiveMaterialGp: 0,
      xpCost: 0,
    },
    rangeSpec: MASS_CLOSE_RANGE,
    targeting: MASS_ONE_PER_CL_TARGETING,
    duration: ONE_MIN_PER_CL_DURATION,
    save: {
      type: "will",
      effect: "harmless",
      textPt: "Vontade anula (inofensivo)",
    },
    spellResistance: {
      applies: true,
      harmless: true,
      textPt: "Sim",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente exige alcance Pessoal ou Fixo; Esplendor da Águia em Massa tem alcance Curto.",
      dmmExtendEligibleLists: ["cleric"],
    },
    numericEffect: {
      effectSpecId: "spell:eagles-splendor-mass",
      polarity: "buff",
      bonusType: "enhancement",
      abilityBonus: {
        bonusType: "enhancement",
        bonuses: { cha: 4 },
        neverGrantsBonusSpellSlots: true,
      },
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-d-e.md",
      anchor: "eagles-splendor-mass",
      commit: P6_SRD_PINNED_COMMIT,
    },
    engineCompatibility: {
      nativeSharedFields: [
        "ActiveEffect.abilityBonus.cha (+4 enhancement, eleva CD de magias baseadas em CAR sem conceder slots extras)",
        "effectiveAbilityBreakdown + effective-sheet.ts (perícias CAR e CDs de conjuração)",
      ],
      sharedIntegrationGaps: [
        "Multi-alvo explícito (`targetIds` <= 1/NC, dispersão 3D <= 30 pés) no dispatcher de buffs.",
      ],
      explorationPreBuffCandidate: true,
      explorationPreBuffReasonPt:
        "Buff divino puro para Clérigo 6 (1 ação padrão, 1 min/NC); não entra em lista Druida.",
    },
  },

  "foxs-cunning-mass": {
    id: "foxs-cunning-mass",
    family: "mass-ability-enhancement",
    namePt: "Astúcia da Raposa em Massa",
    nameEn: "Fox’s Cunning, Mass",
    school: "transmutation",
    descriptors: [],
    levelsByList: { bard: 6, sorcerer: 6, wizard: 6 },
    defaultCircle: 6,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    components: {
      verbal: true,
      somatic: true,
      material: true,
      focus: false,
      divineFocus: true,
      expensiveMaterialGp: 0,
      xpCost: 0,
    },
    rangeSpec: MASS_CLOSE_RANGE,
    targeting: MASS_ONE_PER_CL_TARGETING,
    duration: ONE_MIN_PER_CL_DURATION,
    save: {
      type: "will",
      effect: "harmless",
      textPt: "Vontade anula (inofensivo)",
    },
    spellResistance: {
      applies: true,
      harmless: true,
      textPt: "Sim",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente exige alcance Pessoal ou Fixo; Astúcia da Raposa em Massa tem alcance Curto.",
      dmmExtendEligibleLists: [],
    },
    numericEffect: {
      effectSpecId: "spell:foxs-cunning-mass",
      polarity: "buff",
      bonusType: "enhancement",
      abilityBonus: {
        bonusType: "enhancement",
        bonuses: { int: 4 },
        neverGrantsBonusSpellSlots: true,
        neverGrantsExtraSkillPoints: true,
      },
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-f-g.md",
      anchor: "foxs-cunning-mass",
      commit: P6_SRD_PINNED_COMMIT,
    },
    engineCompatibility: {
      nativeSharedFields: [
        "ActiveEffect.abilityBonus.int (+4 enhancement, eleva CD de Mago sem conceder slots nem pontos de perícia extras)",
        "effectiveAbilityBreakdown + effective-sheet.ts (perícias INT e CDs de conjuração)",
      ],
      sharedIntegrationGaps: [
        "Multi-alvo explícito (`targetIds` <= 1/NC, dispersão 3D <= 30 pés) no dispatcher de buffs.",
      ],
      explorationPreBuffCandidate: false,
      explorationPreBuffReasonPt:
        "Lista exclusivamente arcana (Bardo/Feiticeiro/Mago 6); `scene_cast_buff` atual restringe-se a preparo divino.",
    },
  },

  "owls-wisdom-mass": {
    id: "owls-wisdom-mass",
    family: "mass-ability-enhancement",
    namePt: "Sabedoria da Coruja em Massa",
    nameEn: "Owl’s Wisdom, Mass",
    school: "transmutation",
    descriptors: [],
    levelsByList: { cleric: 6, druid: 6, sorcerer: 6, wizard: 6 },
    defaultCircle: 6,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    components: {
      verbal: true,
      somatic: true,
      material: true,
      focus: false,
      divineFocus: true,
      expensiveMaterialGp: 0,
      xpCost: 0,
    },
    rangeSpec: MASS_CLOSE_RANGE,
    targeting: MASS_ONE_PER_CL_TARGETING,
    duration: ONE_MIN_PER_CL_DURATION,
    save: {
      type: "will",
      effect: "harmless",
      textPt: "Vontade anula (inofensivo)",
    },
    spellResistance: {
      applies: true,
      harmless: true,
      textPt: "Sim",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente exige alcance Pessoal ou Fixo; Sabedoria da Coruja em Massa tem alcance Curto.",
      dmmExtendEligibleLists: ["cleric", "druid"],
    },
    numericEffect: {
      effectSpecId: "spell:owls-wisdom-mass",
      polarity: "buff",
      bonusType: "enhancement",
      abilityBonus: {
        bonusType: "enhancement",
        bonuses: { wis: 4 },
        neverGrantsBonusSpellSlots: true,
      },
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-m-o.md",
      anchor: "owls-wisdom-mass",
      commit: P6_SRD_PINNED_COMMIT,
    },
    engineCompatibility: {
      nativeSharedFields: [
        "ActiveEffect.abilityBonus.wis (+4 enhancement, eleva Vontade, perícias SAB e CDs divinas sem conceder slots extras)",
        "effectiveAbilityBreakdown + effectiveSaveBreakdownDetailed (Vontade) + effective-sheet.ts",
      ],
      sharedIntegrationGaps: [
        "Multi-alvo explícito (`targetIds` <= 1/NC, dispersão 3D <= 30 pés) no dispatcher de buffs.",
      ],
      explorationPreBuffCandidate: true,
      explorationPreBuffReasonPt:
        "Buff divino puro de 1 ação padrão e 1 min/NC (Clérigo/Druida 6); seguro para `scene_cast_buff` após integração serial.",
    },
  },

  "good-hope": {
    id: "good-hope",
    family: "morale-group-buff",
    namePt: "Esperança Renovada",
    nameEn: "Good Hope",
    school: "enchantment",
    subschool: "compulsion",
    descriptors: ["mind-affecting"],
    levelsByList: { bard: 3 },
    defaultCircle: 3,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: false,
      divineFocus: false,
      expensiveMaterialGp: 0,
      xpCost: 0,
    },
    rangeSpec: MEDIUM_RANGE,
    targeting: {
      mode: "multi-creature",
      targetsPerClDivisor: 1,
      maxPairwiseSpreadFeet: 30,
      livingOnly: true,
      willingOnly: false,
    },
    duration: ONE_MIN_PER_CL_DURATION,
    save: {
      type: "will",
      effect: "harmless",
      textPt: "Vontade anula (inofensivo)",
    },
    spellResistance: {
      applies: true,
      harmless: true,
      textPt: "Sim (inofensivo)",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente exige alcance Pessoal ou Fixo; Esperança Renovada tem alcance Médio.",
      dmmExtendEligibleLists: [],
    },
    numericEffect: {
      effectSpecId: "spell:good-hope",
      polarity: "buff",
      bonusType: "morale",
      attackBonus: 2,
      weaponDamageBonus: 2,
      allSavesBonus: 2,
      skillCheckBonus: 2,
      abilityCheckBonus: 2,
      countersAndDispelsSpellId: "crushing-despair",
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-f-g.md",
      anchor: "good-hope",
      commit: P6_SRD_PINNED_COMMIT,
    },
    engineCompatibility: {
      nativeSharedFields: [
        "ActiveEffect.attackBonus (+2 morale), weaponDamageBonus (+2 morale em armas corpo a corpo/naturais/distância, nunca dano de magia), saveBonus (+2 morale)",
        "stat-breakdowns.ts + checks.ts (não empilha com moral de Heroísmo, Heroísmo Maior, Bênção ou Ajuda; empilha com sorte de Oração)",
      ],
      sharedIntegrationGaps: [
        "effective-sheet.ts (`buildEffectiveSkills`) hoje checa apenas `spell:heroism` e `spell:prayer`; precisa incluir `spell:good-hope` (+2 moral em perícias) sem empilhar com `spell:heroism`/`spell:heroism-greater`.",
        "Testes de atributo genéricos (`abilityCheckBonus: +2 morale`) precisam ser propagados ao pipeline de testes opostos/atributos.",
        "Cancelamento/dissipação mútua (`good-hope` <-> `crushing-despair`) precisa de hook no dispatcher; contramágica reativa fora de turno fica ao Mestre.",
      ],
      explorationPreBuffCandidate: false,
      explorationPreBuffReasonPt:
        "Lista exclusivamente arcana (Bardo 3); `scene_cast_buff` atual restringe-se a preparo divino.",
    },
  },

  "crushing-despair": {
    id: "crushing-despair",
    family: "despair-cone-debuff",
    namePt: "Desespero Esmagador",
    nameEn: "Crushing Despair",
    school: "enchantment",
    subschool: "compulsion",
    descriptors: ["mind-affecting"],
    levelsByList: { bard: 3, sorcerer: 4, wizard: 4 },
    defaultCircle: 3,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    components: {
      verbal: true,
      somatic: true,
      material: true,
      focus: false,
      divineFocus: false,
      expensiveMaterialGp: 0,
      xpCost: 0,
    },
    rangeSpec: { kind: "fixed", baseFeet: 30 },
    targeting: {
      mode: "cone-burst",
      coneLengthFeet: 30,
      affectsAlliesInArea: true,
      livingOnly: false,
      willingOnly: false,
    },
    duration: ONE_MIN_PER_CL_DURATION,
    save: {
      type: "will",
      effect: "negates",
      textPt: "Vontade anula",
    },
    spellResistance: {
      applies: true,
      harmless: false,
      textPt: "Sim",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Falha fechada conservadora: cone ofensivo de área com TR anula não é homologado para Magia Persistente (24h) no contrato de metamagia do DVinte.",
      dmmExtendEligibleLists: [],
    },
    numericEffect: {
      effectSpecId: "spell:crushing-despair",
      polarity: "debuff",
      bonusType: "untyped",
      attackBonus: -2,
      weaponDamageBonus: -2,
      allSavesBonus: -2,
      skillCheckBonus: -2,
      abilityCheckBonus: -2,
      countersAndDispelsSpellId: "good-hope",
      nonStackingSameSpellPenalty: true,
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-c.md",
      anchor: "crushing-despair",
      commit: P6_SRD_PINNED_COMMIT,
    },
    engineCompatibility: {
      nativeSharedFields: [
        "ActiveEffect.attackBonus (-2), weaponDamageBonus (-2 em armas, nunca dano de magia), saveBonus (-2)",
        "stat-breakdowns.ts + checks.ts (empilha com penalidades distintas como Perdição e Oração)",
      ],
      sharedIntegrationGaps: [
        "`areaVictims` legado em engine.ts exclui aliados; o cone 30 pés SRD 3.5 de Desespero Esmagador deve atingir todas as criaturas no cone (inclusive aliados) respeitando LoE, [mind-affecting], RM e Vontade anula.",
        "`applyActiveEffect` deduplica apenas por `(effectSpecId, sourceActorId)`; penalidades da mesma magia por conjuradores diferentes não podem somar (−2 máximo, maior duração).",
        "effective-sheet.ts (`buildEffectiveSkills`) e testes de atributo precisam ler `spell:crushing-despair` (−2 perícias e testes de atributo).",
        "Cancelamento/dissipação mútua (`crushing-despair` <-> `good-hope`) pós-RM e falha em Vontade.",
      ],
      explorationPreBuffCandidate: false,
      explorationPreBuffReasonPt:
        "Debuff ofensivo arcano em cone (Bardo 3 / Feiticeiro-Mago 4); jamais elegível a `scene_cast_buff`.",
    },
  },

  "heroism-greater": {
    id: "heroism-greater",
    family: "greater-heroism",
    namePt: "Heroísmo Maior",
    nameEn: "Heroism, Greater",
    school: "enchantment",
    subschool: "compulsion",
    descriptors: ["mind-affecting"],
    levelsByList: { bard: 5, sorcerer: 6, wizard: 6 },
    defaultCircle: 5,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: false,
      divineFocus: false,
      expensiveMaterialGp: 0,
      xpCost: 0,
    },
    rangeSpec: TOUCH_RANGE,
    targeting: {
      mode: "single-creature",
      livingOnly: false,
      willingOnly: false,
    },
    duration: ONE_MIN_PER_CL_DURATION,
    save: {
      type: "will",
      effect: "harmless",
      textPt: "Vontade anula (inofensivo)",
    },
    spellResistance: {
      applies: true,
      harmless: true,
      textPt: "Sim (inofensivo)",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente exige alcance Pessoal ou Fixo; Heroísmo Maior tem alcance Toque.",
      dmmExtendEligibleLists: [],
    },
    numericEffect: {
      effectSpecId: "spell:heroism-greater",
      polarity: "buff",
      bonusType: "morale",
      attackBonus: 4,
      allSavesBonus: 4,
      skillCheckBonus: 4,
      grantsFearImmunity: true,
      tempHp: { kind: "per-cl-capped", perCl: 1, maxAmount: 20 },
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-h-l.md",
      anchor: "heroism-greater",
      commit: P6_SRD_PINNED_COMMIT,
    },
    engineCompatibility: {
      nativeSharedFields: [
        "ActiveEffect.attackBonus (+4 morale) e saveBonus (+4 morale), não empilhando com Heroísmo (+2), Esperança Renovada (+2), Bênção (+1) ou Ajuda (+1)",
        "grantTemporaryHp / absorbTemporaryHp / reconcileTemporaryHpSources (fonte `spell:heroism-greater` empilha com `spell:aid` e `spell:virtue` em ordem cronológica)",
      ],
      sharedIntegrationGaps: [
        "engine.ts linha ~8224 não aplica teto `tempHpMaxCl` quando usa `tempHpPerCasterLevel`; integrador deve respeitar `Math.min(20, cl)`.",
        "effect-duration.ts (`TEMP_HP_EFFECT_SPEC_IDS`) ainda não lista `spell:heroism-greater`.",
        "checks.ts (`immunityReasonForSave`) e conditions.ts precisam reconhecer imunidade a medo concedida por `spell:heroism-greater` (suprimida em Campo Antimagia).",
        "effective-sheet.ts (`buildEffectiveSkills` e `capabilities.immunitiesPt`) precisa exibir +4 moral em perícias e imunidade a medo.",
      ],
      explorationPreBuffCandidate: false,
      explorationPreBuffReasonPt:
        "Lista exclusivamente arcana (Bardo 5 / Feiticeiro-Mago 6); `scene_cast_buff` atual restringe-se a preparo divino.",
    },
  },

  rage: {
    id: "rage",
    family: "rage-spell",
    namePt: "Fúria (Magia)",
    nameEn: "Rage",
    school: "enchantment",
    subschool: "compulsion",
    descriptors: ["mind-affecting"],
    levelsByList: { bard: 2, sorcerer: 3, wizard: 3 },
    defaultCircle: 2,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: false,
      divineFocus: false,
      expensiveMaterialGp: 0,
      xpCost: 0,
    },
    rangeSpec: MEDIUM_RANGE,
    targeting: {
      mode: "multi-creature",
      targetsPerClDivisor: 3,
      minCasterLevelForOneTarget: 3,
      maxPairwiseSpreadFeet: 30,
      livingOnly: true,
      willingOnly: true,
    },
    duration: {
      kind: "concentration-plus-rounds-per-cl",
      lingeringRoundsPerCl: 1,
      dismissible: true,
      activeEffectDurationKind: "concentration",
      textPt: "Concentração + 1 rodada/nível (D)",
    },
    save: {
      type: "none",
      effect: "none",
      textPt: "Nenhum",
    },
    spellResistance: {
      applies: true,
      harmless: false,
      textPt: "Sim",
    },
    metamagic: {
      extendEligible: false,
      extendBlockReasonPt:
        "SRD 3.5: Estender Magia não afeta magias com duração de Concentração (Concentração + 1 rodada/nível).",
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente bloqueia duração de Concentração e alcance Médio.",
      dmmExtendEligibleLists: [],
    },
    numericEffect: {
      effectSpecId: "spell:rage",
      polarity: "buff",
      bonusType: "morale",
      abilityBonus: {
        bonusType: "morale",
        bonuses: { str: 2, con: 2 },
        grantsReversibleConHp: true,
      },
      willSaveOnlyBonus: 1,
      acPenalty: -2,
      rageRestrictions: {
        blocksSpellcasting: true,
        blocksConcentrationSkill: true,
        blocksCombatExpertise: true,
        blocksCommandTriggerCompletionItems: true,
        restrictedAbilities: ["cha", "dex", "int"],
        allowedExceptionSkills: ["balance", "escape-artist", "intimidate", "ride"],
        fatiguedOnEnd: false,
      },
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-p-r.md",
      anchor: "rage",
      commit: P6_SRD_PINNED_COMMIT,
    },
    engineCompatibility: {
      nativeSharedFields: [
        "ActiveEffect.acBonus: -2 (penalidade aplicada em CA normal, toque e surpreso)",
        "effect-duration.ts (`durationKind: 'concentration'` já expira em descanso longo)",
      ],
      sharedIntegrationGaps: [
        "ability-breakdown.ts trata todo `ActiveEffect.abilityBonus` como `enhancement`; a magia Fúria exige canal `morale` (+2 FOR/+2 CON) para empilhar com melhoria/tamanho e não empilhar com fúria bárbara (+4 moral).",
        "ActiveEffect não possui `willSaveBonus` isolado; jamais usar `saveBonus: 1` (que inflaria Fortitude e Reflexos indevidamente).",
        "Jamais aplicar a condição bruta `'raging'` do Bárbaro (que daria +4 FOR/+4 CON/+2 Vont e fadiga ao terminar); engine precisa de guarda dedicada para restrições de conjuração/perícias de `spell:rage` sem fadiga.",
        "engine.ts precisa de ação de manutenção de concentração (ação padrão/rodada) e transição automática para `+1 rodada/NC` + dispensa voluntária `(D)`.",
        "Ajuste reversível de PV por CON (+1 PV/DV líquidos, não PV temporários) ao iniciar e encerrar.",
      ],
      explorationPreBuffCandidate: false,
      explorationPreBuffReasonPt:
        "Magia arcana com concentração e restrições de combate; incompatível com `scene_cast_buff`.",
    },
  },

  virtue: {
    id: "virtue",
    family: "virtue-temp-hp",
    namePt: "Virtude",
    nameEn: "Virtue",
    school: "transmutation",
    descriptors: [],
    levelsByList: { cleric: 0, druid: 0, paladin: 1 },
    defaultCircle: 0,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    components: {
      verbal: true,
      somatic: true,
      material: false,
      focus: false,
      divineFocus: true,
      expensiveMaterialGp: 0,
      xpCost: 0,
    },
    rangeSpec: TOUCH_RANGE,
    targeting: {
      mode: "single-creature",
      livingOnly: false,
      willingOnly: false,
    },
    duration: {
      kind: "fixed-minutes",
      fixedRounds: 10,
      dismissible: false,
      activeEffectDurationKind: "minutes",
      textPt: "1 min",
    },
    save: {
      type: "fort",
      effect: "harmless",
      textPt: "Fortitude anula (inofensivo)",
    },
    spellResistance: {
      applies: true,
      harmless: true,
      textPt: "Sim (inofensivo)",
    },
    metamagic: {
      extendEligible: true,
      persistentEligible: false,
      persistentBlockReasonPt:
        "Magia Persistente exige alcance Pessoal ou Fixo; Virtude tem alcance Toque.",
      dmmExtendEligibleLists: ["cleric", "druid", "paladin"],
    },
    numericEffect: {
      effectSpecId: "spell:virtue",
      polarity: "buff",
      bonusType: "untyped",
      tempHp: { kind: "flat", amount: 1 },
    },
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-t-z.md",
      anchor: "virtue",
      commit: P6_SRD_PINNED_COMMIT,
    },
    engineCompatibility: {
      nativeSharedFields: [
        "effect-duration.ts já lista `spell:virtue` em `TEMP_HP_EFFECT_SPEC_IDS`",
        "grantTemporaryHp / absorbTemporaryHp / reconcileTemporaryHpSources (`spell:virtue` = 1 PV temporário, não empilha consigo mesma, empilha com `spell:aid` e `spell:heroism-greater`)",
      ],
      sharedIntegrationGaps: [
        "effects.ts / engine.ts precisa de campo `tempHpFlat: 1` (ou adapter dedicado) para conceder 1 PV temporário determinístico sem rolagem fictícia.",
      ],
      explorationPreBuffCandidate: true,
      explorationPreBuffReasonPt:
        "Buff divino simples de 1 ação padrão e 1 min fixo (Clérigo/Druida 0, Paladino 1); seguro para `scene_cast_buff` após integração serial.",
    },
  },
};

export function getP6SpellSpec(spellId: string): P6SpellSpec | undefined {
  const canonical = canonicalizeP6MassBuffSpellId(spellId);
  return isP6MassBuffSpellId(canonical) ? P6_MASS_BUFF_SPECS[canonical] : undefined;
}

function legacyCatalogClasses(levelsByList: Readonly<Partial<Record<P6SpellListId, number>>>): SpellList[] {
  const out: SpellList[] = [];
  if (levelsByList.wizard !== undefined) out.push("wizard");
  if (levelsByList.sorcerer !== undefined) out.push("sorcerer");
  if (levelsByList.cleric !== undefined) out.push("cleric");
  return out;
}

/**
 * Rascunho exato de `SpellDef[]` compatível com `lib/rules/spells/catalog.ts`,
 * mantendo `support: "reference"` intacto para futura integração serial.
 * NÃO registrado automaticamente em `SPELLS`.
 */
export const P6_CATALOG_SPELL_DEFS: readonly SpellDef[] = P6_MASS_BUFF_SPELL_IDS.map((id) => {
  const spec = P6_MASS_BUFF_SPECS[id];
  const levelsByList: Record<string, number> = {};
  for (const [k, v] of Object.entries(spec.levelsByList)) {
    if (typeof v === "number") levelsByList[k] = v;
  }
  const target: SpellDef["target"] =
    spec.targeting.mode === "cone-burst" ? "area" : "ally";

  return {
    id: spec.id,
    name: spec.namePt,
    level: spec.defaultCircle,
    school: spec.school,
    target,
    rangeFeet: spec.rangeSpec.baseFeet ?? 5,
    rangeSpec: { ...spec.rangeSpec },
    support: "reference",
    description: buildCatalogDescriptionPt(spec),
    classes: legacyCatalogClasses(spec.levelsByList),
    ...(spec.targeting.mode === "cone-burst" ? { shape: "cone" as const } : {}),
    ...(spec.save.type !== "none" ? { save: spec.save.type } : {}),
    levelsByList,
    ...(spec.descriptors.length > 0 ? { descriptors: [...spec.descriptors] } : {}),
    components: {
      verbal: spec.components.verbal,
      somatic: spec.components.somatic,
      material: spec.components.material,
    },
  };
});

function buildCatalogDescriptionPt(spec: P6SpellSpec): string {
  switch (spec.id) {
    case "bears-endurance-mass":
      return "Até 1 criatura/NC (<= 9 m entre si) recebe +4 melhoria em Constituição (1 min/NC; +2 PV/DV reais enquanto durar).";
    case "bulls-strength-mass":
      return "Até 1 criatura/NC (<= 9 m entre si) recebe +4 melhoria em Força (1 min/NC).";
    case "cats-grace-mass":
      return "Até 1 criatura/NC (<= 9 m entre si) recebe +4 melhoria em Destreza (1 min/NC).";
    case "eagles-splendor-mass":
      return "Até 1 criatura/NC (<= 9 m entre si) recebe +4 melhoria em Carisma (1 min/NC; não concede magias bônus).";
    case "foxs-cunning-mass":
      return "Até 1 criatura/NC (<= 9 m entre si) recebe +4 melhoria em Inteligência (1 min/NC; não concede magias nem perícias extras).";
    case "owls-wisdom-mass":
      return "Até 1 criatura/NC (<= 9 m entre si) recebe +4 melhoria em Sabedoria (1 min/NC; não concede magias bônus).";
    case "good-hope":
      return "Até 1 criatura viva/NC (<= 9 m entre si, alcance Médio) recebe +2 moral em ataques, TRs, dano de arma, perícias e testes de atributo (1 min/NC). Contramágica e dissipa Desespero Esmagador.";
    case "crushing-despair":
      return "Cone de 9 m (Vontade anula, RM Sim, Afeta a Mente): −2 em ataques, TRs, dano de arma, perícias e testes de atributo (1 min/NC). Contramágica e dissipa Esperança Renovada.";
    case "heroism-greater":
      return "Criatura tocada recebe +4 moral em ataques, TRs e perícias, imunidade a medo e PV temporários = NC (máx. 20) por 1 min/NC.";
    case "rage":
      return "Até 1 criatura viva voluntária a cada 3 NC (<= 9 m entre si, alcance Médio): +2 moral FOR/CON, +1 moral em Vontade, −2 CA e restrições de fúria sem fadiga ao final (Concentração + 1 rod/NC, D).";
    case "virtue":
      return "Criatura tocada recebe 1 PV temporário por 1 min fixo.";
  }
}
