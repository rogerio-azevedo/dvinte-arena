"use client";

import { refreshCharacters } from "@/lib/client/characters";
import type { AnyspellSourceKind, CharacterBuild } from "@/lib/rules/types";

export type GrimoireSlotKindInput = "normal" | "domain";

export type GrimoireCommandInput =
  | {
      action: "learn";
      spellId: string;
      listId?: string;
      expectedRevision?: number;
    }
  | {
      action: "forget";
      spellId: string;
      listId?: string;
      expectedRevision?: number;
    }
  | {
      action: "prepare";
      spellId: string;
      slotCircle?: number;
      listId?: string;
      domainSlot?: boolean;
      slotKind?: GrimoireSlotKindInput;
      quantity?: number;
      metamagicFeatId?: import("@/lib/rules/spells/metamagic").DurationMetamagicFeat;
      expectedRevision?: number;
    }
  | {
      action: "unprepare";
      spellId: string;
      slotCircle: number;
      listId?: string;
      domainSlot?: boolean;
      slotKind?: GrimoireSlotKindInput;
      storageKey?: string;
      occurrenceIndex?: number;
      quantity?: number;
      expectedRevision?: number;
    }
  | {
      action: "replace";
      removeSpellId: string;
      addSpellId: string;
      slotCircle: number;
      listId?: string;
      domainSlot?: boolean;
      slotKind?: GrimoireSlotKindInput;
      storageKey?: string;
      occurrenceIndex?: number;
      metamagicFeatId?: import("@/lib/rules/spells/metamagic").DurationMetamagicFeat;
      expectedRevision?: number;
    }
  | {
      action: "set-domains";
      domains: string[];
      expectedRevision?: number;
    }
  | {
      action: "rest";
      clearPrepared?: boolean;
      listId?: string;
      circle?: number;
      expectedRevision?: number;
    }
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
      expectedRevision?: number;
    }
  | {
      action: "clear-anyspell";
      domainSlotCircle: 3 | 6;
      entryId?: string;
      progressionId?: string;
      expectedRevision?: number;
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
