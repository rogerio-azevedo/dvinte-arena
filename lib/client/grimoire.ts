"use client";

import { refreshCharacters } from "@/lib/client/characters";
import type { AnyspellSourceKind, CharacterBuild } from "@/lib/rules/types";

export type GrimoireCommandInput =
  | { action: "learn"; spellId: string; listId?: string }
  | { action: "forget"; spellId: string }
  | { action: "prepare"; spellId: string; slotCircle?: number; listId?: string; domainSlot?: boolean }
  | { action: "unprepare"; spellId: string; slotCircle: number; domainSlot?: boolean }
  | { action: "set-domains"; domains: string[] }
  | { action: "rest"; clearPrepared?: boolean }
  | {
      action: "prepare-anyspell";
      domainSlotCircle: 3 | 6;
      spellId: string;
      entryId?: string;
      progressionId?: string;
      arcaneListId?: string;
      sourceKind: AnyspellSourceKind;
      sourceInstanceId?: string;
      gmAuditNote?: string;
      idempotencyKey?: string;
    }
  | {
      action: "clear-anyspell";
      domainSlotCircle: 3 | 6;
      entryId?: string;
      progressionId?: string;
    };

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
