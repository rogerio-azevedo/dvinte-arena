import { SELF_UTILITY_SPELLS } from "./self-utility-catalog";
import { getLegacySpellFromCompendium } from "@/lib/data/compendium/adapters";
import { resolveCompendiumEntry } from "@/lib/data/compendium/query";
import {INSTANT_DEATH_SPELLS} from "./instant-death-catalog";
import type { SupportLevel } from "@/lib/data/compendium/schema";
import {
  canonicalizeSpellId,
  computeSpellRangeFeet,
  type SpellRangeSpec,
} from "./runtime-contract";
import { P1A_SPELLS, P1A_SPELL_IDS } from "./p1a-catalog";
import { P1B_SPELLS, P1B_SPELL_IDS } from "./p1b-catalog";
import { P2_SPELLS, P2_SPELL_IDS } from "./p2-catalog";
import { R2_CATALOG_SPELL_DEFS } from "./r2-damage/specs";
import { R2_INFLICT_MASS_IDS } from "./r2-damage/types";
import { P7_CATALOG_SPELL_DEFS } from "./p7-control/specs";
import { P7_CONTROL_RUNTIME_SPELL_IDS } from "./p7-control/runtime-ids";
import { P6_DAMAGE_CATALOG_SPELL_DEFS } from "./p6-damage/integrator-adapter";
import { P6_DAMAGE_RUNTIME_SPELL_IDS } from "./p6-damage/types";
import { P6_CATALOG_SPELL_DEFS as P6_BUFFS_CATALOG_SPELL_DEFS } from "./p6-mass-buffs/specs";
import { P6_BUFFS_RUNTIME_SPELL_IDS } from "./p6-mass-buffs/types";
import { buildP6DefenseCatalogSpellDefs } from "./p6-defenses/engine-adapter";
import { P6_DEFENSE_RUNTIME_SPELL_IDS } from "./p6-defenses/types";

export {
  P1A_SPELL_IDS,
  P1B_SPELL_IDS,
  P2_SPELL_IDS,
  R2_INFLICT_MASS_IDS,
  P6_DAMAGE_RUNTIME_SPELL_IDS,
  P6_BUFFS_RUNTIME_SPELL_IDS,
  P6_DEFENSE_RUNTIME_SPELL_IDS,
};

/** Lote P6-DANO integrado ao runtime (11 IDs compatíveis com o motor atual; selo `reference` preservado). */
export const P6_DAMAGE_RUNTIME_SPELLS: SpellDef[] = P6_DAMAGE_CATALOG_SPELL_DEFS.filter((def) =>
  (P6_DAMAGE_RUNTIME_SPELL_IDS as readonly string[]).includes(def.id),
);

/** Lote P6-BUFFS integrado ao runtime (10 IDs; `rage` aguarda sistema de concentração e `aid` já existe; selo `reference` preservado). */
export const P6_BUFFS_RUNTIME_SPELLS: SpellDef[] = P6_BUFFS_CATALOG_SPELL_DEFS.filter((def) =>
  (P6_BUFFS_RUNTIME_SPELL_IDS as readonly string[]).includes(def.id),
).map((def) => {
  const { save, ...rest } = def;
  return {
    ...rest,
    ...(def.target !== "ally" && save ? { save } : {}),
    name: resolveCompendiumEntry(def.id, "spell").namePt,
  };
});

/** Lote P6-DEFESA integrado ao runtime (10 IDs; 2 Globos aguardam castSequence/parser; selo `reference` preservado). */
export const P6_DEFENSE_RUNTIME_SPELLS: SpellDef[] = buildP6DefenseCatalogSpellDefs(
  (id) => resolveCompendiumEntry(id, "spell").namePt,
);

/** Lote R2-B (4 IDs de Infligir Ferimentos em Massa; `shatter` permanece explicitamente fora do runtime). */
export const R2_INFLICT_MASS_SPELLS: SpellDef[] = R2_CATALOG_SPELL_DEFS.filter((def) =>
  (R2_INFLICT_MASS_IDS as readonly string[]).includes(def.id),
);

export type SpellTarget = "enemy" | "ally" | "self" | "area";

export type SpellList = "wizard" | "sorcerer" | "cleric";

export interface SpellDef {
  id: string;
  name: string;
  level: number;
  school: string;
  target: SpellTarget;
  rangeFeet: number;
  /** Especificador SRD 3.5 de alcance (pessoal, toque, curto, médio, longo, fixo) para escalar por NC. */
  rangeSpec?: SpellRangeSpec;
  /** Tempo de conjuração em rodadas completas consecutivas quando > 1 ação padrão (ex.: 3 rodadas em Restauração Menor, 10 rodadas em Quebrar Encantamento). */
  castingTimeRounds?: number;
  /** True para magias com tempo de conjuração "1 rodada" SRD 3.5 (gasta rodada completa e conclui no início do próximo turno, ex.: Dominar Pessoa). */
  completesNextTurn?: boolean;
  /** Selo honesto do compêndio — jamais inferido por mera existência de handler. */
  support?: SupportLevel;
  description: string;
  classes: SpellList[];
  /** Cone, explosão ou linha de área. */
  shape?: "cone" | "burst" | "line";
  radiusFeet?: number;
  save?: "ref" | "will" | "fort";
  /** Nível de círculo por lista conjuradora SRD 3.5 (todas as 9 listas + domínios). */
  levelsByList?: Record<string, number>;
  /** Descritores da magia (ex.: good, evil, light, mind-affecting). */
  descriptors?: string[];
  /** Magia Santificada (Book of Exalted Deeds): exige conjurador preparado de tendência Bondosa. */
  sanctified?: boolean;
  /** Componentes de conjuração 3.5 (padrão: verbal e gestual). */
  components?: {
    verbal?: boolean;
    somatic?: boolean;
    material?: boolean;
  };
}

export const LEGACY_SPELL_IDS = [
  "magic-missile",
  "sleep",
  "color-spray",
  "burning-hands",
  "mage-armor",
  "shield",
  "ray-of-frost",
  "cure-light-wounds",
  "bless",
  "disrupt-undead",
  "acid-splash",
  "daze",
  "resistance",
  "touch-of-fatigue",
  "shocking-grasp",
  "scorching-ray",
  "bulls-strength",
  "cure-minor-wounds",
  "shield-of-faith",
  "inflict-light-wounds",
  "cure-moderate-wounds",
  "fireball",
  "ice-storm",
  "cone-of-cold",
  "cure-serious-wounds",
  "cure-critical-wounds",
  "flame-strike",
] as const;

export const PHASE5_SPELL_IDS = [
  "lightning-bolt",
  "chain-lightning",
  "sound-burst",
  "acid-arrow",
  "vampiric-touch",
  "ray-of-enfeeblement",
  "inflict-moderate-wounds",
  "inflict-serious-wounds",
  "inflict-critical-wounds",
  "barkskin",
  "cats-grace",
  "bears-endurance",
  "foxs-cunning",
  "owls-wisdom",
  "eagles-splendor",
  "haste",
  "heroism",
  "aid",
  "prayer",
  "spell-heal",
  "cause-fear",
  "fear",
  "bane",
  "hold-person",
  "slow",
  "web",
  "entangle",
  "dispel-magic",
  "remove-fear",
  "neutralize-poison",
] as const;

export const SUPPLEMENT_BUFF_SPELL_IDS = [
  "divine-favor",
  "divine-power",
  "magic-vestment",
  "magic-circle-against-evil",
  "righteous-wrath-of-the-faithful",
  "recitation",
  "vigor-mass-lesser",
  "spikes",
  "luminous-armor-greater",
] as const;

export const ENGINE_SPELL_IDS = [
  ...LEGACY_SPELL_IDS,
  ...PHASE5_SPELL_IDS,
  ...SUPPLEMENT_BUFF_SPELL_IDS,
] as const;

export const VISION_SPELL_IDS = [
  "light",
  "darkvision",
  "darkness",
  "see-invisibility",
  "daylight",
] as const;

export const FLIGHT_SPELL_IDS = [
  "fly",
  "feather-fall",
  "antimagic-field",
] as const;

const FLIGHT_SPELLS: SpellDef[] = [
  {
    id: "fly",
    name: "Voo",
    level: 3,
    school: "transmutation",
    target: "ally",
    rangeFeet: 5,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    support: "partial",
    description:
      "Concede voo 18 m (12 m em armadura/carga média ou pesada), manobrabilidade boa (1 min/NC). Ao expirar ou ser dissipada, descenso suave de 18 m/rodada por 1d6 rodadas.",
    classes: ["wizard", "sorcerer"],
    levelsByList: { wizard: 3, sorcerer: 3, "domain:travel": 3 },
    components: { verbal: true, somatic: true, material: false },
  },
  {
    id: "feather-fall",
    name: "Queda Suave",
    level: 1,
    school: "transmutation",
    target: "ally",
    rangeFeet: 25,
    rangeSpec: { kind: "close", baseFeet: 25, perLevelFeet: 5, stepLevels: 2 },
    support: "reference",
    description:
      "Desacelera quedas para 18 m/rodada, evitando todo dano de queda e aterrissando em pé (1 rodada/NC).",
    classes: ["wizard", "sorcerer"],
    levelsByList: { bard: 1, wizard: 1, sorcerer: 1, assassin: 1 },
    components: { verbal: true, somatic: false, material: false },
  },
  {
    id: "antimagic-field",
    name: "Campo Antimagia",
    level: 6,
    school: "abjuration",
    target: "self",
    rangeFeet: 10,
    rangeSpec: { kind: "fixed", baseFeet: 10 },
    support: "partial",
    description:
      "Emanação de 3 m (10 pés) que suprime magias e voo mágico/sobrenatural sem descenso suave (10 min/NC; imune a Dissipar Magia).",
    classes: ["wizard", "sorcerer", "cleric"],
    levelsByList: {
      wizard: 6,
      sorcerer: 6,
      cleric: 8,
      "domain:magic": 6,
      "domain:protection": 6,
      "domain:spell": 8,
    },
    components: { verbal: true, somatic: true, material: true },
  },
];

const VISION_SPELLS: SpellDef[] = [
  {
    id: "light",
    name: "Luz",
    level: 0,
    school: "evocation",
    target: "ally",
    rangeFeet: 5,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    support: "partial",
    description: "Objeto ou aliado irradia luz clara de 6 m e penumbra até 12 m (10 min/nível).",
    classes: ["wizard", "sorcerer", "cleric"],
    levelsByList: { bard: 0, cleric: 0, druid: 0, sorcerer: 0, wizard: 0 },
    descriptors: ["light"],
    components: { verbal: true, somatic: false, material: true },
  },
  {
    id: "darkvision",
    name: "Visão no Escuro",
    level: 2,
    school: "transmutation",
    target: "ally",
    rangeFeet: 5,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    support: "partial",
    description: "Concede Visão no Escuro de 18 m na escuridão total (1 hora/nível).",
    classes: ["wizard", "sorcerer"],
    levelsByList: { ranger: 3, sorcerer: 2, wizard: 2 },
    components: { verbal: true, somatic: true, material: true },
  },
  {
    id: "darkness",
    name: "Escuridão",
    level: 2,
    school: "evocation",
    target: "ally",
    rangeFeet: 5,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    support: "partial",
    description: "Irradia penumbra/escuridão mágica em 6 m de raio (10 min/nível).",
    classes: ["wizard", "sorcerer", "cleric"],
    levelsByList: { assassin: 2, bard: 2, blackguard: 2, cleric: 2, sorcerer: 2, wizard: 2 },
    descriptors: ["darkness"],
    components: { verbal: true, somatic: false, material: true },
  },
  {
    id: "see-invisibility",
    name: "Ver o Invisível",
    level: 2,
    school: "divination",
    target: "self",
    rangeFeet: 0,
    rangeSpec: { kind: "personal", baseFeet: 0 },
    support: "partial",
    description: "Revela criaturas e objetos invisíveis dentro do campo de visão (10 min/nível).",
    classes: ["wizard", "sorcerer"],
    levelsByList: { bard: 3, sorcerer: 2, wizard: 2 },
    components: { verbal: true, somatic: true, material: true },
  },
  {
    id: "daylight",
    name: "Luz do Dia",
    level: 3,
    school: "evocation",
    target: "ally",
    rangeFeet: 5,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    support: "partial",
    description: "Irradia luz intensa de 18 m e penumbra até 36 m (10 min/nível).",
    classes: ["wizard", "sorcerer", "cleric"],
    levelsByList: { bard: 3, cleric: 3, druid: 3, paladin: 3, sorcerer: 3, wizard: 3 },
    descriptors: ["light"],
    components: { verbal: true, somatic: true, material: false },
  },
];

/** Todas as magias executadas pelo motor derivam do compêndio SRD 3.5 + magias de visão/iluminação, voo e lotes P1A+. */
export const SPELLS: SpellDef[] = [
  ...ENGINE_SPELL_IDS.map((id) => getLegacySpellFromCompendium(id)),
  ...SELF_UTILITY_SPELLS,
  ...["expeditious-retreat", "false-life", "daze-monster", "power-word-blind", "power-word-stun"].map((id) => getLegacySpellFromCompendium(id)),
  ...VISION_SPELLS,
  ...FLIGHT_SPELLS,
  // Metamorfose e Metamorfose Dracônica usam rota especializada (transform), não um cast genérico.
  {
    id: "polymorph",
    name: "Metamorfose",
    level: 4,
    school: "transmutation",
    target: "ally",
    rangeFeet: 5,
    rangeSpec: { kind: "touch", baseFeet: 5 },
    support: "partial",
    description: "Transforma uma criatura viva voluntária (1 min/NC).",
    classes: ["wizard", "sorcerer"],
    levelsByList: { wizard: 4, sorcerer: 4 },
    components: { verbal: true, somatic: true, material: true },
  },
  {
    id: "draconic-polymorph",
    name: resolveCompendiumEntry("draconic-polymorph", "spell").namePt,
    level: 5,
    school: "transmutation",
    target: "self",
    rangeFeet: 0,
    rangeSpec: { kind: "personal", baseFeet: 0 },
    support: "partial",
    description:
      "Metamorfose pessoal com +8 FOR e +2 CON sobre os atributos médios da forma assumida (DV ≤ próprios/NC e ≤ 20; 1 min/NC; V apenas).",
    classes: ["wizard", "sorcerer"],
    levelsByList: { wizard: 5, sorcerer: 5 },
    components: { verbal: true, somatic: false, material: false },
  },
  ...P1A_SPELLS,
  ...P1B_SPELLS,
  ...P2_SPELLS,
  ...R2_INFLICT_MASS_SPELLS,
  ...P6_DAMAGE_RUNTIME_SPELLS,
  ...P6_BUFFS_RUNTIME_SPELLS,
  ...P6_DEFENSE_RUNTIME_SPELLS,
  {
    id:"vigor-lesser", name:"Vigor Menor", level:1, school:"conjuration", target:"ally",
    rangeFeet:5, rangeSpec:{kind:"touch",baseFeet:5}, support:"reference",
    description:"Cura Acelerada 1 por 10 + NC rodadas (máx. 15), uma criatura viva aliada no toque.",
    classes:["cleric"],levelsByList:{cleric:1,druid:1},components:{verbal:true,somatic:true,material:false},
  },
  {
    id:"vigorous-circle", name:"Círculo Vigoroso", level:6, school:"conjuration", target:"ally",
    rangeFeet:20, rangeSpec:{kind:"fixed",baseFeet:20}, support:"reference",
    description:"Cura Acelerada 3, 10 + NC rodadas (máx. 40), 1 criatura viva a cada 2 NC.",
    classes:["cleric"],levelsByList:{cleric:6,druid:6},components:{verbal:true,somatic:true,material:false},
  },
  {
    id: "find-traps", name: resolveCompendiumEntry("find-traps", "spell").namePt,
    level: 2, school: "divination", target: "self", rangeFeet: 0,
    rangeSpec: {kind:"personal",baseFeet:0}, support:"reference",
    description:"Intuição metade NC, máx. +10, apenas Procurar armadilhas identificadas no catálogo de exploração; não concede desarme.",
    classes:["cleric"], levelsByList:{cleric:2}, components:{verbal:true,somatic:true,material:false},
  },
  {
    id: "regenerate", name: resolveCompendiumEntry("regenerate", "spell").namePt,
    level: 7, school: "conjuration", target: "ally", rangeFeet: 5,
    rangeSpec: { kind: "touch", baseFeet: 5 }, castingTimeRounds: 3,
    support: "reference", description: "Cura vital, contusões, fadiga e exaustão após 3 rodadas completas; membros exigem arbitragem.",
    classes: ["cleric"], levelsByList: { cleric: 7, druid: 9, "domain:healing": 7 },
    components: { verbal: true, somatic: true, material: false },
  },
  ...INSTANT_DEATH_SPELLS,
  ...P7_CATALOG_SPELL_DEFS.filter((def) => (P7_CONTROL_RUNTIME_SPELL_IDS as readonly string[]).includes(def.id)).map((def) => ({...def, name: resolveCompendiumEntry(def.id, "spell").namePt})),
];

export function effectiveSpellRangeFeet(spell: SpellDef, casterLevel: number): number {
  if (spell.target === "self" && spell.rangeSpec?.kind !== "fixed") return 0;
  return computeSpellRangeFeet(spell.rangeSpec, spell.rangeFeet, casterLevel);
}

export function getSpell(id: string): SpellDef {
  const canonicalId = canonicalizeSpellId(id);
  if(canonicalId==="enlarge-person")return {id:"enlarge-person",name:"Aumentar Pessoa",level:1,school:"transmutation",target:"ally",rangeFeet:25,rangeSpec:{kind:"close",baseFeet:25,perLevelFeet:5,stepLevels:2},support:"reference",description:"Aumenta humanoide uma categoria, +2 FOR e −2 DES por 1 min/NC.",classes:["wizard","sorcerer"],levelsByList:{wizard:1,sorcerer:1,"domain:strength":1},completesNextTurn:true,castingTimeRounds:1,save:"fort",components:{verbal:true,somatic:true,material:true}};
  // Internal gated prototype; do not list among production executable spells.
  if(canonicalId==="align-weapon")return {id:"align-weapon",name:"Alinhar Arma",level:2,school:"transmutation",target:"ally",rangeFeet:5,
    rangeSpec:{kind:"touch",baseFeet:5},support:"reference",description:"Alinha uma arma manufaturada tocada ao Bem, Mal, Ordem ou Caos por 1 min/NC, sem dano adicional.",
    classes:["cleric"],levelsByList:{cleric:2},components:{verbal:true,somatic:true,material:false}};
  const spell = SPELLS.find((item) => item.id === canonicalId);
  if (!spell) throw new Error(`Magia desconhecida: ${id}`);
  return spell;
}
