import type { SpellDef } from "../catalog";
import { canonicalizeSpellId } from "../canonical-id";
import {
  R2_INFLICT_MASS_IDS,
  R2_SPELL_IDS,
  type R2InflictMassSpellId,
  type R2SpellId,
  type R2SpellSpec,
} from "./types";

const SRD_COMMIT = "c7f30a0ce11a579f75456746f278a4c75f67b4c1" as const;

/**
 * Aliases locais do lote R2 (para uso interno e posterior registro serial pelo integrador
 * em `canonical-id.ts` sem editar arquivos compartilhados nesta fatia).
 */
export const R2_SPELL_ALIASES: Readonly<Record<string, R2SpellId>> = {
  shatter: "shatter",
  despedacar: "shatter",
  "flame-strike": "flame-strike",
  "coluna-de-chamas": "flame-strike",
  "inflict-light-wounds-mass": "inflict-light-wounds-mass",
  "mass-inflict-light-wounds": "inflict-light-wounds-mass",
  "infligir-ferimentos-leves-em-massa": "inflict-light-wounds-mass",
  "inflict-moderate-wounds-mass": "inflict-moderate-wounds-mass",
  "mass-inflict-moderate-wounds": "inflict-moderate-wounds-mass",
  "infligir-ferimentos-moderados-em-massa": "inflict-moderate-wounds-mass",
  "inflict-serious-wounds-mass": "inflict-serious-wounds-mass",
  "mass-inflict-serious-wounds": "inflict-serious-wounds-mass",
  "infligir-ferimentos-graves-em-massa": "inflict-serious-wounds-mass",
  "inflict-critical-wounds-mass": "inflict-critical-wounds-mass",
  "mass-inflict-critical-wounds": "inflict-critical-wounds-mass",
  "infligir-ferimentos-criticos-em-massa": "inflict-critical-wounds-mass",
};

const R2_SPELL_SET = new Set<string>(R2_SPELL_IDS);
const R2_INFLICT_MASS_SET = new Set<string>(R2_INFLICT_MASS_IDS);

export function canonicalizeR2SpellId(rawId: string): string {
  const base = canonicalizeSpellId(rawId);
  return R2_SPELL_ALIASES[base] ?? base;
}

export function isR2SpellId(spellId: string): spellId is R2SpellId {
  return R2_SPELL_SET.has(canonicalizeR2SpellId(spellId));
}

export function isR2InflictMassSpellId(spellId: string): spellId is R2InflictMassSpellId {
  return R2_INFLICT_MASS_SET.has(canonicalizeR2SpellId(spellId));
}

/**
 * Especificações SRD 3.5 verificadas campo a campo contra o snapshot local fixado
 * (`lib/data/compendium/generated/spells.json`, commit c7f30a0ce11a579f75456746f278a4c75f67b4c1).
 *
 * ATENÇÃO:
 * - `inflict-moderate/serious/critical-wounds-mass` no shard atual têm parser incompleto
 *   (`range: special`, `save: none`, `sr: false`, `baseSpellId: inflict-*-wounds`).
 *   Aqui prevalece a regra SRD 3.5 literal ("functions like mass inflict light wounds").
 * - `honestCatalogSupport` mantém `shatter` e os 4 `inflict-*-wounds-mass` como `"reference"`
 *   até integração serial no dispatcher e homologação completa.
 */
export const R2_SPELL_SPECS: Readonly<Record<R2SpellId, R2SpellSpec>> = {
  shatter: {
    id: "shatter",
    family: "shatter",
    namePt: "Despedaçar",
    nameEn: "Shatter",
    school: "evocation",
    descriptors: ["sonic"],
    levelsByList: {
      bard: 2,
      blackguard: 2,
      cleric: 2,
      "domain:chaos": 2,
      "domain:destruction": 2,
      sorcerer: 2,
      wizard: 2,
    },
    defaultCircle: 2,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: true,
      divineFocus: true,
    },
    save: {
      type: "fort",
      effect: "negates-or-half",
      evasionEligible: false,
      affectsObjects: true,
      textPt: "Vontade anula (objeto) ou Fortitude reduz à metade (criatura cristalina)",
    },
    spellResistance: {
      applies: true,
      objectApplies: true,
      textPt: "Sim (objeto)",
    },
    requiresAttackRoll: false,
    allowsCriticalDamage: false,
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-s.md",
      anchor: "shatter",
      commit: SRD_COMMIT,
    },
    shatter: {
      areaRadiusFeet: 5,
      areaMaxWeightLbPerCl: 1,
      singleObjectMaxWeightLbPerCl: 10,
      crystallineDieSides: 6,
      crystallineMaxDice: 10,
      brittleMaterials: ["crystal", "glass", "ceramic", "porcelain"],
    },
  },

  "inflict-light-wounds-mass": {
    id: "inflict-light-wounds-mass",
    family: "inflict-mass",
    namePt: "Inflict Light Wounds, Mass",
    nameEn: "Inflict Light Wounds, Mass",
    school: "necromancy",
    descriptors: [],
    levelsByList: {
      cleric: 5,
      "domain:destruction": 5,
    },
    defaultCircle: 5,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: false,
      divineFocus: false,
    },
    save: {
      type: "will",
      effect: "half",
      evasionEligible: false,
      affectsObjects: false,
      textPt: "Vontade reduz à metade",
    },
    spellResistance: {
      applies: true,
      textPt: "Sim",
    },
    requiresAttackRoll: false,
    allowsCriticalDamage: false,
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-h-l.md",
      anchor: "inflict-light-wounds-mass",
      commit: SRD_COMMIT,
    },
    inflictMass: {
      diceCount: 1,
      dieSides: 8,
      maxClBonus: 25,
      maxTargetsPerCl: 1,
      maxSpreadFeet: 30,
      spontaneousInflictEligible: true,
    },
  },

  "inflict-moderate-wounds-mass": {
    id: "inflict-moderate-wounds-mass",
    family: "inflict-mass",
    namePt: "Inflict Moderate Wounds, Mass",
    nameEn: "Inflict Moderate Wounds, Mass",
    school: "necromancy",
    descriptors: [],
    levelsByList: {
      cleric: 6,
    },
    defaultCircle: 6,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: false,
      divineFocus: false,
    },
    save: {
      type: "will",
      effect: "half",
      evasionEligible: false,
      affectsObjects: false,
      textPt: "Vontade reduz à metade",
    },
    spellResistance: {
      applies: true,
      textPt: "Sim",
    },
    requiresAttackRoll: false,
    allowsCriticalDamage: false,
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-h-l.md",
      anchor: "inflict-moderate-wounds-mass",
      commit: SRD_COMMIT,
    },
    parserDiscrepancy: {
      shardFieldsMalformed: ["range", "targeting", "duration", "savingThrow", "spellResistance", "baseSpellId"],
      srdInheritedFrom: "inflict-light-wounds-mass",
      explanationPt:
        "No shard spells.json o parser remeteu a inflict-moderate-wounds (toque) e deixou range/duration como special, save como none e RM como false. O texto SRD 3.5 literal herda de mass inflict light wounds: alcance Curto, 1 criatura/NC (máx. 9 m entre quaisquer duas), Instantânea, Vontade metade, RM Sim.",
    },
    inflictMass: {
      diceCount: 2,
      dieSides: 8,
      maxClBonus: 30,
      maxTargetsPerCl: 1,
      maxSpreadFeet: 30,
      spontaneousInflictEligible: true,
    },
  },

  "inflict-serious-wounds-mass": {
    id: "inflict-serious-wounds-mass",
    family: "inflict-mass",
    namePt: "Inflict Serious Wounds, Mass",
    nameEn: "Inflict Serious Wounds, Mass",
    school: "necromancy",
    descriptors: [],
    levelsByList: {
      cleric: 7,
    },
    defaultCircle: 7,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: false,
      divineFocus: false,
    },
    save: {
      type: "will",
      effect: "half",
      evasionEligible: false,
      affectsObjects: false,
      textPt: "Vontade reduz à metade",
    },
    spellResistance: {
      applies: true,
      textPt: "Sim",
    },
    requiresAttackRoll: false,
    allowsCriticalDamage: false,
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-h-l.md",
      anchor: "inflict-serious-wounds-mass",
      commit: SRD_COMMIT,
    },
    parserDiscrepancy: {
      shardFieldsMalformed: ["range", "targeting", "duration", "savingThrow", "spellResistance", "baseSpellId"],
      srdInheritedFrom: "inflict-light-wounds-mass",
      explanationPt:
        "No shard spells.json o parser remeteu a inflict-serious-wounds (toque) e deixou range/duration como special, save como none e RM como false. O texto SRD 3.5 literal herda de mass inflict light wounds: Clérigo 7º círculo, alcance Curto, 1 criatura/NC (máx. 9 m entre quaisquer duas), 3d8 + 1/NC (máx. +35), Instantânea, Vontade metade, RM Sim.",
    },
    inflictMass: {
      diceCount: 3,
      dieSides: 8,
      maxClBonus: 35,
      maxTargetsPerCl: 1,
      maxSpreadFeet: 30,
      spontaneousInflictEligible: true,
    },
  },

  "inflict-critical-wounds-mass": {
    id: "inflict-critical-wounds-mass",
    family: "inflict-mass",
    namePt: "Inflict Critical Wounds, Mass",
    nameEn: "Inflict Critical Wounds, Mass",
    school: "necromancy",
    descriptors: [],
    levelsByList: {
      cleric: 8,
    },
    defaultCircle: 8,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: false,
      divineFocus: false,
    },
    save: {
      type: "will",
      effect: "half",
      evasionEligible: false,
      affectsObjects: false,
      textPt: "Vontade reduz à metade",
    },
    spellResistance: {
      applies: true,
      textPt: "Sim",
    },
    requiresAttackRoll: false,
    allowsCriticalDamage: false,
    honestCatalogSupport: "reference",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-h-l.md",
      anchor: "inflict-critical-wounds-mass",
      commit: SRD_COMMIT,
    },
    parserDiscrepancy: {
      shardFieldsMalformed: ["range", "targeting", "duration", "savingThrow", "spellResistance", "baseSpellId"],
      srdInheritedFrom: "inflict-light-wounds-mass",
      explanationPt:
        "No shard spells.json o parser remeteu a inflict-critical-wounds (toque) e deixou range/duration como special, save como none e RM como false. O texto SRD 3.5 literal herda de mass inflict light wounds: Clérigo 8º círculo, alcance Curto, 1 criatura/NC (máx. 9 m entre quaisquer duas), 4d8 + 1/NC (máx. +40), Instantânea, Vontade metade, RM Sim.",
    },
    inflictMass: {
      diceCount: 4,
      dieSides: 8,
      maxClBonus: 40,
      maxTargetsPerCl: 1,
      maxSpreadFeet: 30,
      spontaneousInflictEligible: true,
    },
  },

  "flame-strike": {
    id: "flame-strike",
    family: "flame-strike",
    namePt: "Coluna de Chamas",
    nameEn: "Flame Strike",
    school: "evocation",
    descriptors: ["fire"],
    levelsByList: {
      cleric: 5,
      druid: 4,
      "domain:sun": 5,
      "domain:war": 5,
    },
    defaultCircle: 5,
    castingTimePt: "1 ação padrão",
    castingTimeRounds: 1,
    rangeSpec: { kind: "medium", baseFeet: 100, perLevelFeet: 10, stepLevels: 1 },
    durationKind: "instantaneous",
    components: {
      verbal: true,
      somatic: true,
      material: false,
      divineFocus: true,
    },
    save: {
      type: "ref",
      effect: "half",
      evasionEligible: true,
      affectsObjects: false,
      textPt: "Reflexos reduz à metade",
    },
    spellResistance: {
      applies: true,
      textPt: "Sim",
    },
    requiresAttackRoll: false,
    allowsCriticalDamage: false,
    honestCatalogSupport: "automated",
    srdSource: {
      collection: "Revised System Reference Document v3.5",
      file: "spells/spells-f-g.md",
      anchor: "flame-strike",
      commit: SRD_COMMIT,
    },
    flameStrike: {
      dieSides: 6,
      maxDice: 15,
      radiusFeet: 10,
      heightFeet: 40,
      fireFraction: 0.5,
      divineFraction: 0.5,
    },
  },
};

export function getR2SpellSpec(spellId: string): R2SpellSpec {
  const canonical = canonicalizeR2SpellId(spellId);
  const spec = R2_SPELL_SPECS[canonical as R2SpellId];
  if (!spec) {
    throw new Error(`Magia fora do escopo R2: ${spellId}`);
  }
  return spec;
}

/**
 * Rascunho de entradas `SpellDef` compatíveis com `catalog.ts` para o integrador único
 * acoplar em lote serial pós-P2 (não registradas em runtime nesta fatia).
 */
export const R2_CATALOG_SPELL_DEFS: readonly SpellDef[] = [
  {
    id: "shatter",
    name: "Despedaçar",
    level: 2,
    school: "evocation",
    target: "enemy",
    rangeFeet: 25,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    support: "reference",
    description:
      "Alcance Curto · Evocação [Sônico]: explosão 1,5 m contra objetos frágeis não-mágicos (cristal/vidro/cerâmica/porcelana até 1 lb/NC), objeto sólido não-mágico único até 10 lb/NC (RM/Vontade anula se atendido) ou criatura cristalina (1d6/NC máx. 10d6 sônico, Fortitude metade, RM). Objetos sem metadado ou durabilidade modelada exigem adjudicação do Mestre.",
    classes: ["wizard", "sorcerer", "cleric"],
    shape: "burst",
    radiusFeet: 5,
    save: "fort",
    levelsByList: { ...R2_SPELL_SPECS.shatter.levelsByList },
    descriptors: ["sonic"],
    components: { verbal: true, somatic: true, material: true },
  },
  {
    id: "inflict-light-wounds-mass",
    name: "Inflict Light Wounds, Mass",
    level: 5,
    school: "necromancy",
    target: "enemy",
    rangeFeet: 25,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    support: "reference",
    description:
      "Alcance Curto · Até 1 criatura/NC (máx. 9 m entre quaisquer duas): energia negativa causa 1d8 + 1/NC (máx. +25) em vivos (RM e Vontade metade), cura mortos-vivos e não afeta construtos.",
    classes: ["cleric"],
    save: "will",
    levelsByList: { ...R2_SPELL_SPECS["inflict-light-wounds-mass"].levelsByList },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "inflict-moderate-wounds-mass",
    name: "Inflict Moderate Wounds, Mass",
    level: 6,
    school: "necromancy",
    target: "enemy",
    rangeFeet: 25,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    support: "reference",
    description:
      "Alcance Curto · Até 1 criatura/NC (máx. 9 m entre quaisquer duas): energia negativa causa 2d8 + 1/NC (máx. +30) em vivos (RM e Vontade metade), cura mortos-vivos e não afeta construtos.",
    classes: ["cleric"],
    save: "will",
    levelsByList: { ...R2_SPELL_SPECS["inflict-moderate-wounds-mass"].levelsByList },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "inflict-serious-wounds-mass",
    name: "Inflict Serious Wounds, Mass",
    level: 7,
    school: "necromancy",
    target: "enemy",
    rangeFeet: 25,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    support: "reference",
    description:
      "Alcance Curto · Até 1 criatura/NC (máx. 9 m entre quaisquer duas): energia negativa causa 3d8 + 1/NC (máx. +35) em vivos (RM e Vontade metade), cura mortos-vivos e não afeta construtos.",
    classes: ["cleric"],
    save: "will",
    levelsByList: { ...R2_SPELL_SPECS["inflict-serious-wounds-mass"].levelsByList },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "inflict-critical-wounds-mass",
    name: "Inflict Critical Wounds, Mass",
    level: 8,
    school: "necromancy",
    target: "enemy",
    rangeFeet: 25,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    support: "reference",
    description:
      "Alcance Curto · Até 1 criatura/NC (máx. 9 m entre quaisquer duas): energia negativa causa 4d8 + 1/NC (máx. +40) em vivos (RM e Vontade metade), cura mortos-vivos e não afeta construtos.",
    classes: ["cleric"],
    save: "will",
    levelsByList: { ...R2_SPELL_SPECS["inflict-critical-wounds-mass"].levelsByList },
    components: { verbal: true, somatic: true, material: false },
  },
];

/**
 * Notas honestas de cobertura e limitações para o integrador copiar para `coverage-matrix.ts`
 * somente após wiring real + QA completo (não anuncia disponibilidade antes da integração).
 */
export const R2_PLANNED_COVERAGE_NOTES: Readonly<Record<R2SpellId, string>> = {
  shatter:
    "R2 puro (aguardando integração no dispatcher pós-P2): três casos SRD (área frágil 1 lb/NC, objeto sólido 10 lb/NC com RM/Vontade se atendido, criatura cristalina 1d6/NC máx. 10d6 sônico Fortitude metade/RM). Sem inferência por nome/token; quebra de equipamento/objetos não modelados fica em resolução parcial + adjudicação GM.",
  "inflict-light-wounds-mass":
    "R2 puro (aguardando integração no dispatcher pós-P2): alcance Curto por NC, até 1 alvo/NC (máx. 9 m entre quaisquer dois via P1B), 1d8+NC máx. +25, energia negativa cura mortos-vivos, fere vivos (RM/Vontade metade), construtos e Proteção contra a Morte imunes; conversão espontânea somente para Clérigo que canaliza energia negativa.",
  "inflict-moderate-wounds-mass":
    "R2 puro (aguardando integração no dispatcher pós-P2): corrige herança SRD do parser (Curto, 1/NC, máx. 9 m, Vontade metade, RM Sim), 2d8+NC máx. +30, energia negativa em vivos/mortos-vivos e imunidade de construtos.",
  "inflict-serious-wounds-mass":
    "R2 puro (aguardando integração no dispatcher pós-P2 · destaque Clérigo 7º círculo): corrige herança SRD do parser (Curto, 1/NC, máx. 9 m, Vontade metade, RM Sim), 3d8+NC máx. +35, energia negativa em vivos/mortos-vivos e imunidade de construtos.",
  "inflict-critical-wounds-mass":
    "R2 puro (aguardando integração no dispatcher pós-P2): corrige herança SRD do parser (Curto, 1/NC, máx. 9 m, Vontade metade, RM Sim), 4d8+NC máx. +40, energia negativa em vivos/mortos-vivos e imunidade de construtos.",
  "flame-strike":
    "R2 puro (remediação planejada para o dispatcher pós-P2): um único roll autoritativo 1d6/NC (máx. 15d6), Reflexos metade + Evasão, cilindro 3 m raio × 12 m altura (incl. aliados/teto), divisão sem duplicação RNG em metade fogo (sujeita a imunidade/Proteção/Resistência/vulnerabilidade a fogo) e metade divino (imune à resistência/imunidade a fogo).",
};
