import type { AbilityScores, Size } from "@/lib/rules/types";

export interface RaceDef {
  id: string;
  name: string;
  size: Size;
  speed: number;
  abilityMods: Partial<AbilityScores>;
  bonusFeat: boolean;
  extraSkillPoints: number;
  skillMods: Partial<Record<string, number>>;
  traits: string[];
}

export const RACES: RaceDef[] = [
  {
    id: "human",
    name: "Humano",
    size: "medium",
    speed: 30,
    abilityMods: {},
    bonusFeat: true,
    extraSkillPoints: 4,
    skillMods: {},
    traits: ["Talento extra", "+4 perícias no 1º nível"],
  },
  {
    id: "dwarf",
    name: "Anão",
    size: "medium",
    speed: 20,
    abilityMods: { con: 2, cha: -2 },
    bonusFeat: false,
    extraSkillPoints: 0,
    skillMods: {},
    traits: ["Visão no escuro", "+2 vs veneno e magia", "Deslocamento 6 m"],
  },
  {
    id: "elf",
    name: "Elfo",
    size: "medium",
    speed: 30,
    abilityMods: { dex: 2, con: -2 },
    bonusFeat: false,
    extraSkillPoints: 0,
    skillMods: { listen: 2, search: 2, spot: 2 },
    traits: ["Imune a sono", "Visão na penumbra", "+2 Ouvir/Procurar/Observar"],
  },
  {
    id: "gnome",
    name: "Gnomo",
    size: "small",
    speed: 20,
    abilityMods: { con: 2, str: -2 },
    bonusFeat: false,
    extraSkillPoints: 0,
    skillMods: {},
    traits: ["Tamanho Pequeno", "Visão na penumbra", "+1 ataque contra goblinoides"],
  },
  {
    id: "half-elf",
    name: "Meio-elfo",
    size: "medium",
    speed: 30,
    abilityMods: {},
    bonusFeat: false,
    extraSkillPoints: 0,
    skillMods: {},
    traits: ["Imune a sono", "Sangue élfico"],
  },
  {
    id: "half-orc",
    name: "Meio-orc",
    size: "medium",
    speed: 30,
    abilityMods: { str: 2, int: -2, cha: -2 },
    bonusFeat: false,
    extraSkillPoints: 0,
    skillMods: {},
    traits: ["Visão no escuro", "Sangue orc"],
  },
  {
    id: "halfling",
    name: "Halfling",
    size: "small",
    speed: 20,
    abilityMods: { dex: 2, str: -2 },
    bonusFeat: false,
    extraSkillPoints: 0,
    skillMods: { climb: 2, jump: 2 },
    traits: ["Tamanho Pequeno", "+1 em todos os testes de resistência", "+2 Escalar/Saltar"],
  },
];

export function getRace(id: string): RaceDef {
  const race = RACES.find((item) => item.id === id);
  if (!race) throw new Error(`Raça desconhecida: ${id}`);
  return race;
}
