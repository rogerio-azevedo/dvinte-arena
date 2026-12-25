"use client";

import { refreshCharacters } from "@/lib/client/characters";
import type { CharacterBuild } from "@/lib/rules/types";

export type GrimoireCommandInput =
  | { action: "learn"; spellId: string }
  | { action: "forget"; spellId: string }
  | { action: "prepare"; spellId: string; slotCircle?: number; domainSlot?: boolean }
  | { action: "unprepare"; spellId: string; slotCircle: number; domainSlot?: boolean }
  | { action: "set-domains"; domains: string[] }
  | { action: "rest"; clearPrepared?: boolean };

export async function runCharacterGrimoireCommand(
  characterId: string,
  command: GrimoireCommandInput,
): Promise<CharacterBuild> {
  const res = await fetch(`/api/characters/${encodeURIComponent(characterId)}/grimoire`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  const body = (await res.json()) as { character?: CharacterBuild; error?: string };
  if (!res.ok || !body.character) {
    throw new Error(body.error ?? "Não foi possível atualizar o grimório.");
  }
  await refreshCharacters();
  return body.character;
}
