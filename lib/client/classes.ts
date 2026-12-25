"use client";

import { refreshCharacters } from "@/lib/client/characters";
import type { CharacterBuild } from "@/lib/rules/types";

export type ClassLevelCommandInput =
  | { action: "add-level"; classId: string; advancesClassId?: string }
  | { action: "remove-level"; classId: string }
  | { action: "set-ritual-approval"; ritualId: string; approved: boolean };

export async function runCharacterClassCommand(
  characterId: string,
  command: ClassLevelCommandInput,
): Promise<CharacterBuild> {
  const res = await fetch(`/api/characters/${encodeURIComponent(characterId)}/classes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  const body = (await res.json()) as { character?: CharacterBuild; error?: string };
  if (!res.ok || !body.character) {
    throw new Error(body.error ?? "Não foi possível atualizar a progressão de classes.");
  }
  await refreshCharacters();
  return body.character;
}
