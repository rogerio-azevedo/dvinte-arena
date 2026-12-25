import type { GmRosterHero } from "./organizer";

export interface RosterBlueprintImportDraftItem {
  label: string;
  blueprint: Record<string, unknown>;
  playerLabel: string;
  publicSummary: string;
  privateNotes: string;
  seed?: number;
  idempotencyKey: string;
}

export interface ParsedRosterBlueprintImportPayload {
  sourceCampaignId?: string;
  defaultSeed?: number;
  items: RosterBlueprintImportDraftItem[];
}

export interface RosterBlueprintPreviewResponse {
  ok: boolean;
  valid: boolean;
  incompleteDraft: boolean;
  status: "valid" | "valid_with_warnings" | "invalid";
  seed: number;
  previewHash: string | null;
  rulesVersion: string;
  combatSummary: {
    hp: number;
    canonicalHp?: number;
    hpDivergence?: number;
    ac: number;
    touchAc: number;
    flatFootedAc: number;
    bab: number;
    initiative: number;
    speed: number;
    saves: { fort: number; ref: number; will: number };
    casterLevel: number;
    druidWildShapePerDay?: number;
    classSummary: string;
    tacticalRole: string;
    tokenId: string;
  } | null;
  budget: {
    budgetGp: number;
    spentGp: number;
    remainingGp: number;
  } | null;
  errors: Array<{
    field: string;
    code: string;
    message: string;
    suggestion?: string;
  }>;
  warnings: string[];
  supportBreakdown: {
    executable: Array<{ kind: string; id: string; name: string; note: string }>;
    sheetOnly: Array<{ kind: string; id: string; name: string; note: string }>;
    unsupported: Array<{ kind: string; id: string; name: string; note: string }>;
  };
  legacyReconciliation: {
    hasDivergences: boolean;
    hasBlockingPendingConfirmations: boolean;
    canEnterAutomatedCombat: boolean;
    pendingCount: number;
    blockingPendingCount: number;
    warningsPt: string[];
    divergences: Array<{
      field: string;
      observed: string;
      calculated: string;
      resolution: string;
      notePt: string;
    }>;
  } | null;
  previewText: string;
}

export interface RosterBlueprintCommitResponse {
  ok: true;
  idempotentReplay: boolean;
  rosterHero: GmRosterHero;
  seed: number;
  previewHash: string;
  rulesVersion: string;
  status: "valid" | "valid_with_warnings";
  combatSummary: NonNullable<RosterBlueprintPreviewResponse["combatSummary"]>;
  budget: RosterBlueprintPreviewResponse["budget"];
  warnings: string[];
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function cleanSeed(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2_147_483_647
    ? value
    : undefined;
}

function slugIdempotencyKey(name: string, index: number): string {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `roster-${base || `ficha-${index + 1}`}-${stamp}`;
}

function normalizeEntry(
  rawEntry: Record<string, unknown>,
  index: number,
  defaultSeed?: number,
): RosterBlueprintImportDraftItem | null {
  const embeddedBlueprint = asObject(rawEntry.blueprint);
  const blueprint = embeddedBlueprint ?? rawEntry;
  const name = cleanString(blueprint.name);
  if (!name || typeof blueprint.raceId !== "string" || typeof blueprint.classId !== "string") {
    return null;
  }
  const explicitKey = cleanString(rawEntry.idempotencyKey);
  return {
    label: name,
    blueprint,
    playerLabel: cleanString(rawEntry.playerLabel),
    publicSummary: cleanString(rawEntry.publicSummary),
    privateNotes: cleanString(rawEntry.privateNotes),
    seed: cleanSeed(rawEntry.seed) ?? defaultSeed,
    idempotencyKey: explicitKey || slugIdempotencyKey(name, index),
  };
}

/**
 * Interpreta um JSON colado/carregado localmente pelo Mestre para pré-visualização e
 * importação autenticada no elenco. Aceita:
 * - Um blueprint único (`{ name, raceId, classId, level, ... }`),
 * - Um item único (`{ blueprint, playerLabel?, publicSummary?, privateNotes?, seed?, idempotencyKey? }`), ou
 * - Um envelope com múltiplas fichas (`{ campaignId?, seed?, roster: [...] }`).
 *
 * Campos auxiliares fora do contrato (ex.: `localValidated`) são ignorados — a validação
 * e o `previewHash` oficiais são sempre recalculados no servidor.
 */
export function parseRosterBlueprintImportJson(
  rawText: string,
): { ok: true; data: ParsedRosterBlueprintImportPayload } | { ok: false; error: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: "Cole o JSON ou selecione um arquivo .json para validar." };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: "JSON inválido: verifique vírgulas, aspas e chaves." };
  }

  const root = asObject(parsed);
  if (!root) {
    return { ok: false, error: "O JSON precisa ser um objeto com um blueprint ou uma lista `roster`." };
  }

  const sourceCampaignId = cleanString(root.campaignId) || undefined;
  const defaultSeed = cleanSeed(root.seed);

  if (Array.isArray(root.roster)) {
    if (root.roster.length === 0) {
      return { ok: false, error: "A lista `roster` está vazia." };
    }
    const items: RosterBlueprintImportDraftItem[] = [];
    for (let i = 0; i < root.roster.length; i += 1) {
      const entryObj = asObject(root.roster[i]);
      if (!entryObj) {
        return { ok: false, error: `Item #${i + 1} de \`roster\` não é um objeto válido.` };
      }
      const normalized = normalizeEntry(entryObj, i, defaultSeed);
      if (!normalized) {
        return {
          ok: false,
          error: `Item #${i + 1} de \`roster\` precisa conter \`blueprint\` com name, raceId e classId.`,
        };
      }
      items.push(normalized);
    }
    return { ok: true, data: { sourceCampaignId, defaultSeed, items } };
  }

  const single = normalizeEntry(root, 0, defaultSeed);
  if (!single) {
    return {
      ok: false,
      error: "JSON não reconhecido: informe `{ blueprint: { name, raceId, classId, level, ... } }` ou `{ roster: [...] }`.",
    };
  }
  return {
    ok: true,
    data: { sourceCampaignId, defaultSeed, items: [single] },
  };
}
