import type { AiDifficulty } from "@/lib/rules/types";

export type ArenaDifficulty = AiDifficulty;

export const DEFAULT_ARENA_DIFFICULTY: ArenaDifficulty = "adventurer";

export const ARENA_DIFFICULTIES = [
  {
    id: "explorer",
    label: "Explorador",
    multiplier: 0.65,
    description: "Menor pressão, ideal para aquecer ou testar builds.",
  },
  {
    id: "adventurer",
    label: "Aventureiro",
    multiplier: 1,
    description: "Desafio padrão da arena.",
  },
  {
    id: "heroic",
    label: "Heroico",
    multiplier: 1.4,
    description: "Mais monstros e IA tática coordenada.",
  },
  {
    id: "nightmare",
    label: "Pesadelo",
    multiplier: 2,
    description: "Desafio extremo; exige sinergia do grupo.",
  },
] as const;

export function isArenaDifficulty(value: unknown): value is ArenaDifficulty {
  return (
    value === "explorer" ||
    value === "adventurer" ||
    value === "heroic" ||
    value === "nightmare"
  );
}

export function arenaDifficultyMultiplier(
  difficulty: ArenaDifficulty = DEFAULT_ARENA_DIFFICULTY,
): number {
  return (
    ARENA_DIFFICULTIES.find((item) => item.id === difficulty)?.multiplier ?? 1
  );
}

export function arenaDifficultyLabel(
  difficulty: ArenaDifficulty = DEFAULT_ARENA_DIFFICULTY,
): string {
  return (
    ARENA_DIFFICULTIES.find((item) => item.id === difficulty)?.label ??
    "Aventureiro"
  );
}
