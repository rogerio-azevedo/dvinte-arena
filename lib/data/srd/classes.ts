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
    bonusFeatLevels: [1, 2],
    sneakAttack: [0, 0, 0],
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
    sneakAttack: [0, 0, 0],
    caster: "divine",
    casting: "prepared",
    spellAbility: "wis",
    spellsPerDay: {
      1: [3, 1],
      2: [4, 2],
      3: [4, 2, 1],
    },
    startingGold: 120,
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
    classSkills: ["hide", "move-silently", "open-lock", "search", "tumble", "disable-device"],
    weaponProficiency: "simple",
    armorProficiency: "light",
    shield: false,
    bonusFeatLevels: [],
    sneakAttack: [1, 1, 2],
    caster: "none",
    spellsPerDay: {},
    startingGold: 100,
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
    bonusFeatLevels: [],
    sneakAttack: [0, 0, 0],
    caster: "arcane",
    casting: "prepared",
    spellAbility: "int",
    spellsPerDay: {
      1: [3, 1],
      2: [4, 2],
      3: [4, 2, 1],
    },
    startingGold: 80,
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
    sneakAttack: [0, 0, 0],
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
    sneakAttack: [0, 0, 0],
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
    classSkills: ["concentration", "heal", "diplomacy", "ride"],
    weaponProficiency: "martial",
    armorProficiency: "heavy",
    shield: true,
    bonusFeatLevels: [],
    sneakAttack: [0, 0, 0],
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
    classSkills: ["concentration", "knowledge", "spellcraft"],
    weaponProficiency: "simple",
    armorProficiency: "none",
    shield: false,
    bonusFeatLevels: [],
    sneakAttack: [0, 0, 0],
    caster: "arcane",
    casting: "spontaneous",
    spellAbility: "cha",
    spellsPerDay: {
      1: [5, 3],
      2: [6, 4],
      3: [6, 5],
    },
    spellsKnown: {
      1: [4, 2],
      2: [5, 2],
      3: [5, 3],
    },
    startingGold: 75,
  },
];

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
  { id: "open-lock", name: "Abrir Fechaduras", ability: "dex", armorCheck: 0 },
  { id: "concentration", name: "Concentração", ability: "con", armorCheck: 0 },
  { id: "search", name: "Procurar", ability: "int", armorCheck: 0 },
  { id: "knowledge", name: "Conhecimento", ability: "int", armorCheck: 0 },
  { id: "spellcraft", name: "Identificar Magia", ability: "int", armorCheck: 0 },
  { id: "heal", name: "Cura", ability: "wis", armorCheck: 0 },
  { id: "listen", name: "Ouvir", ability: "wis", armorCheck: 0 },
  { id: "spot", name: "Observar", ability: "wis", armorCheck: 0 },
  { id: "diplomacy", name: "Diplomacia", ability: "cha", armorCheck: 0 },
  { id: "intimidate", name: "Intimidar", ability: "cha", armorCheck: 0 },
  { id: "disable-device", name: "Operar Mecanismo", ability: "int", armorCheck: 0 },
  { id: "ride", name: "Cavalgar", ability: "dex", armorCheck: 0 },
] as const;

export const FEATS = [
  { id: "power-attack", name: "Ataque Poderoso", summary: "Troca ataque por dano.", active: false },
  { id: "dodge", name: "Esquiva", summary: "+1 CA de esquiva.", active: true },
  { id: "improved-initiative", name: "Iniciativa Aprimorada", summary: "+4 iniciativa.", active: true },
  { id: "toughness", name: "Vitalidade", summary: "+3 PV.", active: true },
  { id: "weapon-focus", name: "Foco em Arma", summary: "+1 ataque com a arma escolhida.", active: true },
  { id: "combat-reflexes", name: "Reflexos de Combate", summary: "Ataques de oportunidade extras.", active: true },
  { id: "point-blank-shot", name: "Tiro Certeiro", summary: "+1 ataque e dano a até 9 m.", active: false },
  { id: "combat-casting", name: "Magia em Combate", summary: "+4 Concentração em combate.", active: false },
] as const;
