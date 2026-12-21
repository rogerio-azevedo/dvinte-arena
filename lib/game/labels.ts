import type { Ability, Alignment } from "@/lib/rules/types";

export const ABILITIES: { id: Ability; label: string; hint: string }[] = [
  { id: "str", label: "Força", hint: "Ataque corpo a corpo e dano" },
  { id: "dex", label: "Destreza", hint: "CA, Reflexos e ataques à distância" },
  { id: "con", label: "Constituição", hint: "Pontos de vida e Fortitude" },
  { id: "int", label: "Inteligência", hint: "Perícias e magias de mago" },
  { id: "wis", label: "Sabedoria", hint: "Vontade e magias de clérigo" },
  { id: "cha", label: "Carisma", hint: "Presença e interação" },
];

export const ABILITY_LABEL: Record<Ability, string> = {
  str: "Força",
  dex: "Destreza",
  con: "Constituição",
  int: "Inteligência",
  wis: "Sabedoria",
  cha: "Carisma",
};

export const ALIGNMENTS: { id: Alignment; label: string }[] = [
  { id: "LB", label: "Leal e Bom" },
  { id: "NB", label: "Neutro e Bom" },
  { id: "CB", label: "Caótico e Bom" },
  { id: "LN", label: "Leal e Neutro" },
  { id: "N", label: "Neutro" },
  { id: "CN", label: "Caótico e Neutro" },
  { id: "LM", label: "Leal e Mau" },
  { id: "NM", label: "Neutro e Mau" },
  { id: "CM", label: "Caótico e Mau" },
];

export const ALIGNMENT_LABEL: Record<Alignment, string> = {
  LB: "Leal e Bom",
  NB: "Neutro e Bom",
  CB: "Caótico e Bom",
  LN: "Leal e Neutro",
  N: "Neutro",
  CN: "Caótico e Neutro",
  LM: "Leal e Mau",
  NM: "Neutro e Mau",
  CM: "Caótico e Mau",
};

export function formatSigned(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`;
}

export function formatSpeed(feet: number): string {
  const meters = feet * 0.3;
  const text = Number.isInteger(meters) ? String(meters) : meters.toFixed(1);
  return `${text} m`;
}
