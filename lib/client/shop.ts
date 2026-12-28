"use client";

import type { BaneDesignation } from "@/lib/data/compendium/bane-designation";
import { refreshCharacters } from "@/lib/client/characters";
import type {
  ComposedProtectionResult,
  ComposedScrollResult,
  ComposedWeaponResult,
} from "@/lib/data/compendium/compose";
import type { EconomyLedgerEntry, SpecialMaterialId } from "@/lib/data/compendium/schema";
import type { CharacterBuild } from "@/lib/rules/types";

export type ShopCommandInput =
  | {
      action: "buy";
      itemId: string;
      quantity?: number;
      idempotencyKey?: string;
      expectedRevision?: number;
    }
  | {
      action: "compose-buy";
      baseId: string;
      masterwork?: boolean;
      materialId?: SpecialMaterialId;
      enhancement?: number;
      specialAbilityIds?: string[];
      baneDesignation?: BaneDesignation;
      idempotencyKey?: string;
      expectedRevision?: number;
    }
  | {
      action: "scroll-buy";
      spellId: string;
      tradition: "arcane" | "divine";
      spellLevel?: number;
      casterLevel?: number;
      idempotencyKey?: string;
      expectedRevision?: number;
    }
  | {
      action: "sell";
      instanceId?: string;
      itemId?: string;
      idempotencyKey?: string;
      expectedRevision?: number;
    }
  | {
      action: "consume";
      instanceId?: string;
      itemId?: string;
      idempotencyKey?: string;
      expectedRevision?: number;
    };

export interface ShopTransactionResponse {
  character: CharacterBuild;
  replayed: boolean;
  ledgerEntry?: EconomyLedgerEntry;
}

export function generateIdempotencyKey(prefix = "shop"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}:${crypto.randomUUID()}`;
  }
  return `${prefix}:${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function runCharacterShopCommand(
  characterId: string,
  command: ShopCommandInput,
): Promise<ShopTransactionResponse> {
  const payload = {
    ...command,
    idempotencyKey: command.idempotencyKey ?? generateIdempotencyKey(command.action),
  };
  const res = await fetch(`/api/characters/${encodeURIComponent(characterId)}/shop`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = (await res.json()) as {
    character?: CharacterBuild;
    replayed?: boolean;
    ledgerEntry?: EconomyLedgerEntry;
    error?: string;
  };
  if (!res.ok || !body.character) {
    throw new Error(body.error ?? "Não foi possível concluir a transação na loja.");
  }
  await refreshCharacters();
  return {
    character: body.character,
    replayed: Boolean(body.replayed),
    ...(body.ledgerEntry ? { ledgerEntry: body.ledgerEntry } : {}),
  };
}

export interface ComposeCatalogOptions {
  weapons: {
    id: string;
    kind: "weapon";
    namePt: string;
    nameEn?: string; // additive; cached options from the previous release remain valid
    priceCp: number;
    attackKind: "melee" | "ranged";
    damageTypes?: string[]; // additive for cached pre-release options
    proficiency: "simple" | "martial" | "exotic";
  }[];
  armors: {
    id: string;
    kind: "armor";
    namePt: string;
    nameEn?: string; // additive; cached options from the previous release remain valid
    priceCp: number;
    armorCategory: string;
  }[];
  shields: {
    id: string;
    kind: "shield";
    namePt: string;
    nameEn?: string; // additive; cached options from the previous release remain valid
    priceCp: number;
    shieldCategory: string;
  }[];
  materials: {
    id: SpecialMaterialId;
    namePt: string;
    appliesTo: string[];
    includesMasterwork: boolean;
  }[];
  abilities: {
    id: string;
    namePt: string;
    appliesTo: string[];
    pricing:
      | { kind: "bonus-equivalent"; bonusEquivalent: number }
      | { kind: "flat-cp"; amountCp: number };
  }[];
}

let composeOptionsCache: ComposeCatalogOptions | null = null;

export async function fetchComposeOptions(signal?: AbortSignal): Promise<ComposeCatalogOptions> {
  if (composeOptionsCache) return composeOptionsCache;
  const res = await fetch("/api/compendium/compose", { signal });
  if (!res.ok) throw new Error("Falha ao carregar opções da Forja.");
  const data = (await res.json()) as ComposeCatalogOptions;
  composeOptionsCache = data;
  return data;
}

export async function fetchComposePreview(
  input:
    | {
        mode: "equipment";
        baseId: string;
        masterwork?: boolean;
        materialId?: SpecialMaterialId;
        enhancement?: number;
        specialAbilityIds?: string[];
        baneDesignation?: BaneDesignation;
      }
    | {
        mode: "scroll";
        spellId: string;
        tradition: "arcane" | "divine";
        spellLevel?: number;
        casterLevel?: number;
      },
  signal?: AbortSignal,
): Promise<ComposedWeaponResult | ComposedProtectionResult | ComposedScrollResult> {
  const res = await fetch("/api/compendium/compose", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal,
  });
  const body = (await res.json()) as {
    preview?: ComposedWeaponResult | ComposedProtectionResult | ComposedScrollResult;
    error?: string;
  };
  if (!res.ok || !body.preview) {
    throw new Error(body.error ?? "Composição inválida.");
  }
  return body.preview;
}
