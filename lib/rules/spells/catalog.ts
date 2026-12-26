import { getLegacySpellFromCompendium } from "@/lib/data/compendium/adapters";

export type SpellTarget = "enemy" | "ally" | "self" | "area";

export type SpellList = "wizard" | "sorcerer" | "cleric";

export interface SpellDef {
  id: string;
  name: string;
  level: number;
  school: string;
  target: SpellTarget;
  rangeFeet: number;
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
    description:
      "Concede voo 18 m (12 m em armadura/carga média ou pesada), manobrabilidade boa (1 min/NC). Ao expirar ou ser dissipada, descenso suave de 18 m/rodada por 1d6 rodadas.",
    classes: ["wizard", "sorcerer"],
    levelsByList: { wizard: 3, sorcerer: 3, "domain:travel": 3 },
    components: { verbal: true, somatic: true, material: true },
  },
  {
    id: "feather-fall",
    name: "Queda Suave",
    level: 1,
    school: "transmutation",
    target: "ally",
    rangeFeet: 25,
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
    description:
      "Emanação de 3 m (10 pés) que suprime magias e voo mágico/sobrenatural sem descenso suave (10 min/NC; imune a Dissipar Magia).",
    classes: ["wizard", "sorcerer", "cleric"],
    levelsByList: {
      wizard: 6,
      sorcerer: 6,
      cleric: 8,
      "domain:magic": 6,
      "domain:protection": 6,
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
    description: "Objeto ou aliado irradia luz clara de 6 m e penumbra até 12 m (10 min/nível).",
    classes: ["wizard", "sorcerer", "cleric"],
  },
  {
    id: "darkvision",
    name: "Visão no Escuro",
    level: 2,
    school: "transmutation",
    target: "ally",
    rangeFeet: 5,
    description: "Concede Visão no Escuro de 18 m na escuridão total (1 hora/nível).",
    classes: ["wizard", "sorcerer"],
  },
  {
    id: "darkness",
    name: "Escuridão",
    level: 2,
    school: "evocation",
    target: "ally",
    rangeFeet: 5,
    description: "Irradia penumbra/escuridão mágica em 6 m de raio (10 min/nível).",
    classes: ["wizard", "sorcerer", "cleric"],
  },
  {
    id: "see-invisibility",
    name: "Ver o Invisível",
    level: 2,
    school: "divination",
    target: "self",
    rangeFeet: 0,
    description: "Revela criaturas e objetos invisíveis dentro do campo de visão (10 min/nível).",
    classes: ["wizard", "sorcerer"],
  },
  {
    id: "daylight",
    name: "Luz do Dia",
    level: 3,
    school: "evocation",
    target: "ally",
    rangeFeet: 5,
    description: "Irradia luz intensa de 18 m e penumbra até 36 m (10 min/nível).",
    classes: ["wizard", "sorcerer", "cleric"],
  },
];

/** Todas as magias executadas pelo motor derivam do compêndio SRD 3.5 + magias de visão/iluminação e voo. */
export const SPELLS: SpellDef[] = [
  ...ENGINE_SPELL_IDS.map((id) => getLegacySpellFromCompendium(id)),
  ...VISION_SPELLS,
  ...FLIGHT_SPELLS,
  // Metamorfose tem rota especializada (transform), não um cast genérico.
  { id: "polymorph", name: "Metamorfose", level: 4, school: "transmutation",
    target: "ally", rangeFeet: 5, description: "Transforma uma criatura viva voluntária (1 min/NC).",
    classes: ["wizard", "sorcerer"], levelsByList: { wizard: 4, sorcerer: 4 },
    components: { verbal: true, somatic: true, material: true } },
];

export function getSpell(id: string): SpellDef {
  const spell = SPELLS.find((item) => item.id === id);
  if (!spell) throw new Error(`Magia desconhecida: ${id}`);
  return spell;
}
