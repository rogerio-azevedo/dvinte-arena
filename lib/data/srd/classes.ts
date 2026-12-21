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
  spellsPerDay: Record<number, number[]>;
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
    spellsPerDay: {
      1: [3, 1],
      2: [4, 2],
      3: [4, 2, 1],
    },
    startingGold: 80,
  },
];

export function getClass(id: string): ClassDef {
  const cls = CLASSES.find((item) => item.id === id);
  if (!cls) throw new Error(`Classe desconhecida: ${id}`);
  return cls;
}

export const SKILLS = [
  { id: "climb", name: "Escalar", ability: "str" },
  { id: "jump", name: "Saltar", ability: "str" },
  { id: "swim", name: "Natação", ability: "str" },
  { id: "hide", name: "Esconder-se", ability: "dex" },
  { id: "move-silently", name: "Furtividade", ability: "dex" },
  { id: "tumble", name: "Acrobacia", ability: "dex" },
  { id: "open-lock", name: "Abrir Fechaduras", ability: "dex" },
  { id: "concentration", name: "Concentração", ability: "con" },
  { id: "search", name: "Procurar", ability: "int" },
  { id: "knowledge", name: "Conhecimento", ability: "int" },
  { id: "spellcraft", name: "Identificar Magia", ability: "int" },
  { id: "heal", name: "Cura", ability: "wis" },
  { id: "listen", name: "Ouvir", ability: "wis" },
  { id: "spot", name: "Observar", ability: "wis" },
  { id: "diplomacy", name: "Diplomacia", ability: "cha" },
  { id: "intimidate", name: "Intimidar", ability: "cha" },
  { id: "disable-device", name: "Operar Mecanismo", ability: "int" },
  { id: "ride", name: "Cavalgar", ability: "dex" },
] as const;

export const FEATS = [
  { id: "power-attack", name: "Ataque Poderoso", summary: "Troca ataque por dano." },
  { id: "dodge", name: "Esquiva", summary: "+1 CA de esquiva." },
  { id: "improved-initiative", name: "Iniciativa Aprimorada", summary: "+4 iniciativa." },
  { id: "toughness", name: "Vitalidade", summary: "+3 PV." },
  { id: "weapon-focus", name: "Foco em Arma", summary: "+1 ataque com a arma escolhida." },
  { id: "combat-reflexes", name: "Reflexos de Combate", summary: "Ataques de oportunidade extras." },
  { id: "point-blank-shot", name: "Tiro Certeiro", summary: "+1 ataque e dano a até 9 m." },
  { id: "combat-casting", name: "Magia em Combate", summary: "+4 Concentração em combate." },
] as const;
