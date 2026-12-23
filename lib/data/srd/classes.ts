import type { BabProgression, SaveProgression } from "@/lib/rules/types";

export interface ClassDef {
  id: string;
  name: string;
  hitDie: number;
  bab: BabProgression;
  fort: SaveProgression;
  ref: SaveProgression;
  will: SaveProgression;
  skillPoints: number;
  classSkills: string[];
  weaponProficiency: "simple" | "martial";
  armorProficiency: "none" | "light" | "medium" | "heavy";
  shield: boolean;
  bonusFeatLevels: number[];
  sneakAttack: number[];
  caster: "none" | "arcane" | "divine";
  casting?: "prepared" | "spontaneous";
  spellAbility?: "int" | "wis" | "cha";
  spellsPerDay: Record<number, number[]>;
  /** Magias conhecidas do feiticeiro, no mesmo formato de spellsPerDay. */
  spellsKnown?: Record<number, number[]>;
  startingGold: number;
}

function table(rows: number[][]): Record<number, number[]> {
  return Object.fromEntries(rows.map((row, index) => [index + 1, row]));
}

const WIZARD_SPELLS = table([
  [3, 1],
  [4, 2],
  [4, 2, 1],
  [4, 3, 2],
  [4, 3, 2, 1],
  [4, 3, 3, 2],
  [4, 4, 3, 2, 1],
  [4, 4, 3, 3, 2],
  [4, 4, 4, 3, 2, 1],
  [4, 4, 4, 3, 3, 2],
  [4, 4, 4, 4, 3, 2, 1],
  [4, 4, 4, 4, 3, 3, 2],
  [4, 4, 4, 4, 4, 3, 2, 1],
  [4, 4, 4, 4, 4, 3, 3, 2],
  [4, 4, 4, 4, 4, 4, 3, 2, 1],
  [4, 4, 4, 4, 4, 4, 3, 3, 2],
  [4, 4, 4, 4, 4, 4, 4, 3, 2, 1],
  [4, 4, 4, 4, 4, 4, 4, 3, 3, 2],
  [4, 4, 4, 4, 4, 4, 4, 4, 3, 3],
  [4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
]);

/** Tabela 3-6 sem o espaço extra de domínio, como no restante do jogo. */
const CLERIC_SPELLS = table([
  [3, 1],
  [4, 2],
  [4, 2, 1],
  [5, 3, 2],
  [5, 3, 2, 1],
  [5, 3, 3, 2],
  [6, 4, 3, 2, 1],
  [6, 4, 3, 3, 2],
  [6, 4, 4, 3, 2, 1],
  [6, 4, 4, 3, 3, 2],
  [6, 5, 4, 4, 3, 2, 1],
  [6, 5, 4, 4, 3, 3, 2],
  [6, 5, 5, 4, 4, 3, 2, 1],
  [6, 5, 5, 4, 4, 3, 3, 2],
  [6, 5, 5, 5, 4, 4, 3, 2, 1],
  [6, 5, 5, 5, 4, 4, 3, 3, 2],
  [6, 5, 5, 5, 5, 4, 4, 3, 2, 1],
  [6, 5, 5, 5, 5, 4, 4, 3, 3, 2],
  [6, 5, 5, 5, 5, 5, 4, 4, 3, 3],
  [6, 5, 5, 5, 5, 5, 4, 4, 4, 4],
]);

const SORCERER_SPELLS = table([
  [5, 3],
  [6, 4],
  [6, 5],
  [6, 6, 3],
  [6, 6, 4],
  [6, 6, 5, 3],
  [6, 6, 6, 4],
  [6, 6, 6, 5, 3],
  [6, 6, 6, 6, 4],
  [6, 6, 6, 6, 5, 3],
  [6, 6, 6, 6, 6, 4],
  [6, 6, 6, 6, 6, 5, 3],
  [6, 6, 6, 6, 6, 6, 4],
  [6, 6, 6, 6, 6, 6, 5, 3],
  [6, 6, 6, 6, 6, 6, 6, 4],
  [6, 6, 6, 6, 6, 6, 6, 5, 3],
  [6, 6, 6, 6, 6, 6, 6, 6, 4],
  [6, 6, 6, 6, 6, 6, 6, 6, 5, 3],
  [6, 6, 6, 6, 6, 6, 6, 6, 6, 4],
  [6, 6, 6, 6, 6, 6, 6, 6, 6, 6],
]);

const SORCERER_KNOWN = table([
  [4, 2],
  [5, 2],
  [5, 3],
  [6, 3, 1],
  [6, 4, 2],
  [7, 4, 2, 1],
  [7, 5, 3, 2],
  [8, 5, 3, 2, 1],
  [8, 5, 4, 3, 2],
  [9, 5, 4, 3, 2, 1],
  [9, 5, 5, 4, 3, 2],
  [9, 5, 5, 4, 3, 2, 1],
  [9, 5, 5, 4, 4, 3, 2],
  [9, 5, 5, 4, 4, 3, 2, 1],
  [9, 5, 5, 4, 4, 4, 3, 2],
  [9, 5, 5, 4, 4, 4, 3, 2, 1],
  [9, 5, 5, 4, 4, 4, 3, 3, 2],
  [9, 5, 5, 4, 4, 4, 3, 3, 2, 1],
  [9, 5, 5, 4, 4, 4, 3, 3, 3, 2],
  [9, 5, 5, 4, 4, 4, 3, 3, 3, 3],
]);

const NO_SNEAK = Array.from({ length: 20 }, () => 0);
const ROGUE_SNEAK = Array.from({ length: 20 }, (_, index) => Math.ceil((index + 1) / 2));
const FIGHTER_BONUS_FEATS = [1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20];
const WIZARD_BONUS_FEATS = [5, 10, 15, 20];

export const CLASSES: ClassDef[] = [
  {
    id: "fighter",
    name: "Guerreiro",
    hitDie: 10,
    bab: "full",
    fort: "good",
    ref: "poor",
    will: "poor",
    skillPoints: 2,
    classSkills: ["climb", "jump", "intimidate", "ride", "swim"],
    weaponProficiency: "martial",
    armorProficiency: "heavy",
    shield: true,
    bonusFeatLevels: FIGHTER_BONUS_FEATS,
    sneakAttack: NO_SNEAK,
    caster: "none",
    spellsPerDay: {},
    startingGold: 150,
  },
  {
    id: "cleric",
    name: "Clérigo",
    hitDie: 8,
    bab: "three-quarter",
    fort: "good",
    ref: "poor",
    will: "good",
    skillPoints: 2,
    classSkills: ["concentration", "heal", "knowledge", "diplomacy"],
    weaponProficiency: "simple",
    armorProficiency: "heavy",
    shield: true,
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK,
    caster: "divine",
    casting: "prepared",
    spellAbility: "wis",
    spellsPerDay: CLERIC_SPELLS,
    startingGold: 125,
  },
  {
    id: "rogue",
    name: "Ladino",
    hitDie: 6,
    bab: "three-quarter",
    fort: "poor",
    ref: "good",
    will: "poor",
    skillPoints: 8,
    classSkills: [
      "escape-artist",
      "hide",
      "move-silently",
      "open-lock",
      "search",
      "tumble",
      "disable-device",
      "bluff",
      "sense-motive",
    ],
    weaponProficiency: "simple",
    armorProficiency: "light",
    shield: false,
    bonusFeatLevels: [],
    sneakAttack: ROGUE_SNEAK,
    caster: "none",
    spellsPerDay: {},
    startingGold: 125,
  },
  {
    id: "wizard",
    name: "Mago",
    hitDie: 4,
    bab: "half",
    fort: "poor",
    ref: "poor",
    will: "good",
    skillPoints: 2,
    classSkills: ["concentration", "knowledge", "spellcraft"],
    weaponProficiency: "simple",
    armorProficiency: "none",
    shield: false,
    bonusFeatLevels: WIZARD_BONUS_FEATS,
    sneakAttack: NO_SNEAK,
    caster: "arcane",
    casting: "prepared",
    spellAbility: "int",
    spellsPerDay: WIZARD_SPELLS,
    startingGold: 75,
  },
  {
    id: "ranger",
    name: "Ranger",
    hitDie: 8,
    bab: "full",
    fort: "good",
    ref: "good",
    will: "poor",
    skillPoints: 6,
    classSkills: [
      "concentration",
      "heal",
      "climb",
      "hide",
      "move-silently",
      "swim",
      "spot",
      "listen",
      "search",
      "jump",
      "ride",
    ],
    weaponProficiency: "martial",
    armorProficiency: "light",
    shield: true,
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK,
    caster: "none",
    spellsPerDay: {},
    startingGold: 150,
  },
  {
    id: "barbarian",
    name: "Bárbaro",
    hitDie: 12,
    bab: "full",
    fort: "good",
    ref: "poor",
    will: "poor",
    skillPoints: 4,
    classSkills: ["climb", "jump", "intimidate", "ride", "swim", "listen"],
    weaponProficiency: "martial",
    armorProficiency: "medium",
    shield: true,
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK,
    caster: "none",
    spellsPerDay: {},
    startingGold: 100,
  },
  {
    id: "paladin",
    name: "Paladino",
    hitDie: 10,
    bab: "full",
    fort: "good",
    ref: "poor",
    will: "poor",
    skillPoints: 2,
    classSkills: ["concentration", "heal", "diplomacy", "ride", "sense-motive"],
    weaponProficiency: "martial",
    armorProficiency: "heavy",
    shield: true,
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK,
    caster: "none",
    spellsPerDay: {},
    startingGold: 150,
  },
  {
    id: "sorcerer",
    name: "Feiticeiro",
    hitDie: 4,
    bab: "half",
    fort: "poor",
    ref: "poor",
    will: "good",
    skillPoints: 2,
    classSkills: ["concentration", "knowledge", "spellcraft", "bluff"],
    weaponProficiency: "simple",
    armorProficiency: "none",
    shield: false,
    bonusFeatLevels: [],
    sneakAttack: NO_SNEAK,
    caster: "arcane",
    casting: "spontaneous",
    spellAbility: "cha",
    spellsPerDay: SORCERER_SPELLS,
    spellsKnown: SORCERER_KNOWN,
    startingGold: 75,
  },
];

/** Livro do Mestre, Tabela 5-1. O 1º nível usa o dinheiro da classe. */
export const WEALTH_BY_LEVEL: number[] = [
  0, 0, 900, 2700, 5400, 9000, 13000, 19000, 27000, 36000, 49000, 66000, 88000, 110000, 150000, 200000,
  260000, 340000, 440000, 580000, 760000,
];

export function wealthForLevel(classId: string, level: number): number {
  if (level <= 1) return getClass(classId).startingGold;
  return WEALTH_BY_LEVEL[Math.min(20, level)] ?? WEALTH_BY_LEVEL[20]!;
}

export function getClass(id: string): ClassDef {
  const cls = CLASSES.find((item) => item.id === id);
  if (!cls) throw new Error(`Classe desconhecida: ${id}`);
  return cls;
}

export const SKILLS = [
  { id: "climb", name: "Escalar", ability: "str", armorCheck: 1 },
  { id: "jump", name: "Saltar", ability: "str", armorCheck: 1 },
  { id: "swim", name: "Natação", ability: "str", armorCheck: 2 },
  { id: "hide", name: "Esconder-se", ability: "dex", armorCheck: 1 },
  { id: "move-silently", name: "Furtividade", ability: "dex", armorCheck: 1 },
  { id: "tumble", name: "Acrobacia", ability: "dex", armorCheck: 1 },
  { id: "escape-artist", name: "Arte da Fuga", ability: "dex", armorCheck: 1 },
  { id: "open-lock", name: "Abrir Fechaduras", ability: "dex", armorCheck: 0 },
  { id: "concentration", name: "Concentração", ability: "con", armorCheck: 0 },
  { id: "search", name: "Procurar", ability: "int", armorCheck: 0 },
  { id: "knowledge", name: "Conhecimento", ability: "int", armorCheck: 0 },
  { id: "spellcraft", name: "Identificar Magia", ability: "int", armorCheck: 0 },
  { id: "heal", name: "Cura", ability: "wis", armorCheck: 0 },
  { id: "listen", name: "Ouvir", ability: "wis", armorCheck: 0 },
  { id: "spot", name: "Observar", ability: "wis", armorCheck: 0 },
  { id: "diplomacy", name: "Diplomacia", ability: "cha", armorCheck: 0 },
  { id: "bluff", name: "Blefar", ability: "cha", armorCheck: 0 },
  { id: "intimidate", name: "Intimidar", ability: "cha", armorCheck: 0 },
  { id: "sense-motive", name: "Sentir Motivação", ability: "wis", armorCheck: 0 },
  { id: "disable-device", name: "Operar Mecanismo", ability: "int", armorCheck: 0 },
  { id: "ride", name: "Cavalgar", ability: "dex", armorCheck: 0 },
] as const;
