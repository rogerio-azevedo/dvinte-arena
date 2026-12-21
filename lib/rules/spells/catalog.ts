export type SpellTarget = "enemy" | "ally" | "self" | "area";

export interface SpellDef {
  id: string;
  name: string;
  level: number;
  school: string;
  target: SpellTarget;
  rangeFeet: number;
  description: string;
}

export const SPELLS: SpellDef[] = [
  {
    id: "magic-missile",
    name: "Mísseis Mágicos",
    level: 1,
    school: "evocation",
    target: "enemy",
    rangeFeet: 100,
    description: "1d4+1 de dano de energia, acerto automático.",
  },
  {
    id: "sleep",
    name: "Sono",
    level: 1,
    school: "enchantment",
    target: "area",
    rangeFeet: 100,
    description: "Adormece 4 DV de criaturas vivas.",
  },
  {
    id: "color-spray",
    name: "Leque Cromático",
    level: 1,
    school: "illusion",
    target: "area",
    rangeFeet: 15,
    description: "Atordoa criaturas fracas num cone.",
  },
  {
    id: "burning-hands",
    name: "Mãos Flamejantes",
    level: 1,
    school: "evocation",
    target: "area",
    rangeFeet: 15,
    description: "1d4 de fogo por nível de conjurador, Reflexos reduz à metade.",
  },
  {
    id: "mage-armor",
    name: "Armadura Arcana",
    level: 1,
    school: "conjuration",
    target: "ally",
    rangeFeet: 5,
    description: "+4 de bônus de armadura.",
  },
  {
    id: "shield",
    name: "Escudo Arcano",
    level: 1,
    school: "abjuration",
    target: "self",
    rangeFeet: 0,
    description: "+4 de bônus de escudo.",
  },
  {
    id: "ray-of-frost",
    name: "Raio de Gelo",
    level: 0,
    school: "evocation",
    target: "enemy",
    rangeFeet: 25,
    description: "1d3 de dano de frio, ataque de toque à distância.",
  },
  {
    id: "cure-light-wounds",
    name: "Curar Ferimentos Leves",
    level: 1,
    school: "conjuration",
    target: "ally",
    rangeFeet: 5,
    description: "Cura 1d8 + nível de conjurador (máx. +5).",
  },
  {
    id: "bless",
    name: "Bênção",
    level: 1,
    school: "enchantment",
    target: "ally",
    rangeFeet: 50,
    description: "+1 de moral em jogadas de ataque.",
  },
  {
    id: "disrupt-undead",
    name: "Romper Mortos-Vivos",
    level: 0,
    school: "necromancy",
    target: "enemy",
    rangeFeet: 25,
    description: "1d6 de dano positivo em mortos-vivos.",
  },
];

export function getSpell(id: string): SpellDef {
  const spell = SPELLS.find((item) => item.id === id);
  if (!spell) throw new Error(`Magia desconhecida: ${id}`);
  return spell;
}
