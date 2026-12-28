import { COMPENDIUM_RULES_VERSION } from "@/lib/data/compendium/legal";
import type {
  CompanionLifecycleStatus,
  CompanionOwnerContext,
  ComputedAnimalCompanionSheet,
} from "@/lib/rules/companions";
import { getCompanionSpeciesAnatomy, getCompanionSlotPolicy } from "./anatomy";
import {
  composeCompanionBarding,
  normalizeCompanionBaseArmorId,
  parseCompanionBardingItemId,
  resolveCompanionBardingById,
} from "./barding-catalog";
import {
  buildCompanionEquipmentSheetInput,
  computeCompanionEquipmentEffects,
  projectCompanionBardingComparison,
} from "./calculator";
import {
  COMPANION_EQUIPMENT_SCHEMA_VERSION,
  COMPANION_INSTANCE_ID_PREFIX,
  SANDBOX_COMPANION_ITEM_PREFIX,
  type CompanionBardingCatalogEntry,
  type CompanionEquipmentBlocker,
  type CompanionEquipmentComparison,
  type CompanionEquipmentEffects,
  type CompanionEquipmentHostId,
  type CompanionEquipmentHostSupportEntry,
  type CompanionEquipmentLedgerEntry,
  type CompanionEquipmentSheetInput,
  type CompanionEquipmentState,
  type CompanionInventoryInstance,
  type CompanionRecordEquipmentInput,
} from "./types";

const MAX_PROCESSED_IDEMPOTENCY_KEYS = 50;
const MAX_COMPANION_LEDGER_ENTRIES = 80;
export const DEFAULT_COMPANION_RESALE_RATIO = 0.5;

/**
 * Matriz honesta de suporte por host (Fatias B–D):
 * - `global-sheet` e `gm-mesa`: leitura e compra/venda/equipar/desequipar ligados ao motor,
 *   persistência JSONB sem DDL, locks ordenados e CAS dupla revisão — `partial` até QA serial (PG/browser/full).
 * - `arena-local-sandbox`, `story-solo`, `story-coop`, `arena-online`: leitura e efeitos de combate via snapshot
 *   isolado (`readSupported: true`, `mutationSupported: false`, `partial`); mutação segue fail-closed.
 * - `mcp`: fail-closed em leitura e escrita até contrato dedicado com quote/ACL/CAS/consentimento.
 */
export const COMPANION_EQUIPMENT_HOST_SUPPORT: Readonly<
  Record<CompanionEquipmentHostId, CompanionEquipmentHostSupportEntry>
> = {
  "global-sheet": {
    host: "global-sheet",
    labelPt: "Ficha Global do Herói",
    readSupported: true,
    mutationSupported: true,
    persistenceMode: "db-companion-jsonb",
    status: "partial",
    notesPt:
      "Motor, persistência JSONB sem DDL, locks/CAS/idempotência e drawer UI ligados; badge parcial até QA PG/browser/full (Fatia E).",
  },
  "gm-mesa": {
    host: "gm-mesa",
    labelPt: "Mesa GM (gm_hero)",
    readSupported: true,
    mutationSupported: true,
    persistenceMode: "db-companion-jsonb",
    status: "partial",
    notesPt:
      "Motor, lock de campanha, revisão dupla, ACL owner/GM e leitura no encontro ligados; badge parcial até QA PG/browser/full (Fatia E).",
  },
  "story-solo": {
    host: "story-solo",
    labelPt: "Modo História Solo",
    readSupported: true,
    mutationSupported: false,
    persistenceMode: "campaign-save-snapshot",
    status: "partial",
    notesPt:
      "Snapshot isolado preserva barda e efeitos no combate; compra/venda em aventura permanece fail-closed até economia de save dedicada.",
  },
  "story-coop": {
    host: "story-coop",
    labelPt: "Modo História Co-op",
    readSupported: true,
    mutationSupported: false,
    persistenceMode: "campaign-save-snapshot",
    status: "partial",
    notesPt:
      "Snapshot co-op valida e aplica barda no combate sem vazar sandbox; mutação em sala segue fail-closed.",
  },
  "arena-online": {
    host: "arena-online",
    labelPt: "Arena Online Persistente",
    readSupported: true,
    mutationSupported: false,
    persistenceMode: "db-companion-jsonb",
    status: "partial",
    notesPt:
      "Lê barda persistida do companheiro e aplica no combate; mutação durante/na Arena segue fail-closed.",
  },
  "arena-local-sandbox": {
    host: "arena-local-sandbox",
    labelPt: "Arena Local / Sandbox",
    readSupported: true,
    mutationSupported: false,
    persistenceMode: "ephemeral-sandbox",
    status: "partial",
    notesPt:
      "Clone isolado remapeia instanceIds para sbx_comp_item_* e aplica todos os efeitos no treino sem persistir no global.",
  },
  mcp: {
    host: "mcp",
    labelPt: "Copiloto MCP",
    readSupported: false,
    mutationSupported: false,
    persistenceMode: "none",
    status: "planned-not-integrated",
    notesPt:
      "Fail-closed: somente após quote, ACL, CAS e consentimento explícito; nunca expor atalho de escrita.",
  },
};

export function evaluateCompanionEquipmentHostGate(
  host: CompanionEquipmentHostId,
  mode: "read" | "mutate",
  hostSupportTable: Readonly<
    Record<CompanionEquipmentHostId, CompanionEquipmentHostSupportEntry>
  > = COMPANION_EQUIPMENT_HOST_SUPPORT,
): { ok: true } | { ok: false; blocker: CompanionEquipmentBlocker } {
  const entry = hostSupportTable[host];
  if (!entry) {
    return {
      ok: false,
      blocker: {
        code: "UNSUPPORTED_HOST",
        messagePt: `Host desconhecido para equipamento de companheiro: "${host}".`,
      },
    };
  }
  const allowed = mode === "read" ? entry.readSupported : entry.mutationSupported;
  if (!allowed) {
    return {
      ok: false,
      blocker: {
        code: "UNSUPPORTED_HOST",
        messagePt: `Operação de ${mode === "read" ? "leitura" : "alteração"} de equipamento do companheiro ainda não homologada no host "${entry.labelPt}" (fail-closed).`,
      },
    };
  }
  return { ok: true };
}

export function createEmptyCompanionEquipmentState(): CompanionEquipmentState {
  return {
    schemaVersion: COMPANION_EQUIPMENT_SCHEMA_VERSION,
    instances: [],
    equippedSlots: {},
    ledger: [],
    processedIdempotencyKeys: [],
  };
}

export function cloneCompanionEquipmentState(
  state?: CompanionEquipmentState | null,
): CompanionEquipmentState {
  if (!state) return createEmptyCompanionEquipmentState();
  return {
    schemaVersion: COMPANION_EQUIPMENT_SCHEMA_VERSION,
    instances: state.instances.map((inst) => ({
      ...inst,
      spec: { ...inst.spec },
      resolved: {
        ...inst.resolved,
        spec: { ...inst.resolved.spec },
        priceBreakdown: inst.resolved.priceBreakdown.map((l) => ({ ...l })),
        notesPt: [...inst.resolved.notesPt],
        ruleRefIds: [...inst.resolved.ruleRefIds],
      },
    })),
    equippedSlots: { ...state.equippedSlots },
    ledger: state.ledger.map((e) => ({ ...e })),
    processedIdempotencyKeys: [...state.processedIdempotencyKeys],
  };
}

/**
 * Valida lifecycle e estado de combate antes de qualquer operação econômica ou de troca de equipamento.
 */
export function validateCompanionEquipmentActionGate(input: {
  status: CompanionLifecycleStatus;
  inCombat?: boolean;
  host?: CompanionEquipmentHostId;
  hostSupportTable?: Readonly<
    Record<CompanionEquipmentHostId, CompanionEquipmentHostSupportEntry>
  >;
}): { ok: true } | { ok: false; blocker: CompanionEquipmentBlocker } {
  if (input.host) {
    const hostGate = evaluateCompanionEquipmentHostGate(
      input.host,
      "mutate",
      input.hostSupportTable,
    );
    if (!hostGate.ok) return hostGate;
  }
  if (input.inCombat) {
    return {
      ok: false,
      blocker: {
        code: "IN_ACTIVE_COMBAT",
        messagePt:
          "Não é permitido comprar, vender, equipar ou remover barda do companheiro durante combate ativo.",
      },
    };
  }
  if (input.status === "dead") {
    return {
      ok: false,
      blocker: {
        code: "COMPANION_DEAD",
        messagePt:
          "Companheiro morto não pode comprar, vender ou alterar equipamento (nem ressuscitar por troca de item).",
      },
    };
  }
  if (input.status === "bonding") {
    return {
      ok: false,
      blocker: {
        code: "COMPANION_BONDING",
        messagePt:
          "Companheiro em ritual de vínculo (24h) não pode alterar equipamento até concluir o vínculo.",
      },
    };
  }
  if (input.status === "dismissed") {
    return {
      ok: false,
      blocker: {
        code: "COMPANION_DISMISSED",
        messagePt: "Companheiro dispensado não pode comprar, vender ou alterar equipamento.",
      },
    };
  }
  if (input.status !== "active") {
    return {
      ok: false,
      blocker: {
        code: "COMPANION_INACTIVE",
        messagePt: "Operação permitida apenas para companheiro animal ativo.",
      },
    };
  }
  return { ok: true };
}

/**
 * Valida se o espaço solicitado é homologado e habilitado no recorte atual.
 */
export function validateCompanionTargetSlot(
  slot: string,
): { ok: true; slot: "armor" } | { ok: false; blocker: CompanionEquipmentBlocker } {
  const policy = getCompanionSlotPolicy(slot);
  if (!policy || policy.status === "forbidden") {
    return {
      ok: false,
      blocker: {
        code: "FORBIDDEN_SLOT",
        messagePt:
          policy?.reasonPt ??
          `Espaço "${slot}" é proibido para companheiros animais (apenas barda no espaço Armadura está homologada).`,
      },
    };
  }
  if (!policy.enabledInCurrentSlice) {
    return {
      ok: false,
      blocker: {
        code: "SLOT_NOT_ENABLED",
        messagePt: policy.reasonPt,
      },
    };
  }
  return { ok: true, slot: "armor" };
}

/**
 * Resolve de forma conservadora a barda efetiva do companheiro:
 * 1) Prioriza o inventário por instância (`record.equipment.equippedSlots.armor`).
 * 2) Se ausente, faz fallback somente leitura em `record.bardingArmorId` legado SEM mintar item vendável
 *    nem gerar PO grátis; IDs desconhecidos/corrompidos falham de forma segura com aviso.
 */
export function resolveEffectiveCompanionBarding(
  record: Pick<CompanionRecordEquipmentInput, "id" | "ownerContext" | "speciesId" | "bardingArmorId" | "equipment">,
): {
  barding: CompanionBardingCatalogEntry | null;
  source: "none" | "instance" | "legacy-readonly";
  instance?: CompanionInventoryInstance;
  warningsPt: string[];
} {
  const warningsPt: string[] = [];
  const anatomy = getCompanionSpeciesAnatomy(record.speciesId);

  const equippedInstanceId = record.equipment?.equippedSlots?.armor;
  if (equippedInstanceId && record.equipment) {
    const inst = record.equipment.instances.find((i) => i.instanceId === equippedInstanceId);
    if (!inst) {
      warningsPt.push(
        `Instância equipada "${equippedInstanceId}" ausente na mochila do companheiro; ignorada com segurança.`,
      );
    } else if (anatomy && inst.resolved.size !== anatomy.size) {
      warningsPt.push(
        `Instância "${inst.resolved.namePt}" (${inst.resolved.size}) não corresponde ao tamanho da espécie (${anatomy.size}); ignorada.`,
      );
    } else {
      return {
        barding: inst.resolved,
        source: "instance",
        instance: inst,
        warningsPt,
      };
    }
  }

  // Fallback conservador legado (`bardingArmorId`) — somente leitura, nunca vendável
  const legacyRaw = record.bardingArmorId?.trim();
  if (!legacyRaw || legacyRaw.toLowerCase() === "none") {
    return { barding: null, source: "none", warningsPt };
  }

  if (!anatomy) {
    warningsPt.push(
      `Barda legada "${legacyRaw}" ignorada porque a espécie "${record.speciesId}" não possui anatomia homologada.`,
    );
    return { barding: null, source: "none", warningsPt };
  }

  // Aceita tanto ID legado simples ("leather", "chain-shirt", "armor-hide") quanto ID canônico de barda ("barding--medium--chain-shirt")
  const parsedCanonical = parseCompanionBardingItemId(legacyRaw);
  if (parsedCanonical) {
    if (parsedCanonical.size !== anatomy.size) {
      warningsPt.push(
        `Barda legada "${legacyRaw}" tem tamanho "${parsedCanonical.size}", incompatível com "${anatomy.size}"; ignorada.`,
      );
      return { barding: null, source: "none", warningsPt };
    }
    const entry = resolveCompanionBardingById(legacyRaw);
    if (entry) {
      warningsPt.push(
        `Barda legada "${entry.namePt}" carregada em modo somente leitura (não gera revenda nem PO grátis).`,
      );
      return { barding: entry, source: "legacy-readonly", warningsPt };
    }
  }

  const baseArmorId = normalizeCompanionBaseArmorId(legacyRaw);
  if (!baseArmorId) {
    warningsPt.push(
      `Armadura de animal legada "${legacyRaw}" desconhecida ou não suportada; ignorada sem quebrar a ficha.`,
    );
    return { barding: null, source: "none", warningsPt };
  }

  const composed = composeCompanionBarding({
    baseArmorId,
    size: anatomy.size,
    masterwork: false,
    materialId: "standard",
  });
  if (!composed.ok) {
    warningsPt.push(composed.blocker.messagePt);
    return { barding: null, source: "none", warningsPt };
  }

  warningsPt.push(
    `Barda legada "${composed.entry.namePt}" lida de bardingArmorId em modo conservador somente leitura (não vendável; para possuir item comercializável, compre pela loja com saldo do dono).`,
  );
  return { barding: composed.entry, source: "legacy-readonly", warningsPt };
}

/**
 * Audita invariantes de isolamento entre dono e companheiro:
 * - Nenhum `instanceId` duplicado no companheiro.
 * - Nenhuma interseção de `instanceId` entre a ficha do dono e o companheiro (1 item = 1 contexto).
 * - Toda instância equipada existe na lista e pertence ao companheiro correto.
 * - Nenhum artefato de sandbox (`sbx_comp_item_`) em estado persistente.
 */
export function validateCompanionInventoryIsolation(input: {
  companionId: string;
  state: CompanionEquipmentState;
  ownerInstanceIds?: ReadonlySet<string> | readonly string[];
  allowSandboxIds?: boolean;
}): { ok: true } | { ok: false; errorsPt: string[] } {
  const errorsPt: string[] = [];
  const ownerSet =
    input.ownerInstanceIds instanceof Set
      ? input.ownerInstanceIds
      : new Set(input.ownerInstanceIds ?? []);

  const seenIds = new Set<string>();
  const byId = new Map<string, CompanionInventoryInstance>();

  for (const inst of input.state.instances) {
    if (!inst.instanceId || !inst.instanceId.trim()) {
      errorsPt.push("Instância sem instanceId estável encontrada no inventário do companheiro.");
      continue;
    }
    if (seenIds.has(inst.instanceId)) {
      errorsPt.push(`instanceId duplicado no inventário do companheiro: "${inst.instanceId}".`);
    }
    seenIds.add(inst.instanceId);
    byId.set(inst.instanceId, inst);

    if (ownerSet.has(inst.instanceId)) {
      errorsPt.push(
        `Violação de isolamento: instanceId "${inst.instanceId}" existe simultaneamente no dono e no companheiro.`,
      );
    }
    if (inst.companionId !== input.companionId) {
      errorsPt.push(
        `Instância "${inst.instanceId}" pertence ao companheiro "${inst.companionId}", não a "${input.companionId}".`,
      );
    }
    if (
      !input.allowSandboxIds &&
      (inst.instanceId.startsWith(SANDBOX_COMPANION_ITEM_PREFIX) ||
        inst.instanceId.startsWith("sandbox:") ||
        inst.origin === "sandbox-clone")
    ) {
      errorsPt.push(
        `Artefato de sandbox "${inst.instanceId}" não pode residir em inventário persistente.`,
      );
    }
    if (inst.origin === "legacy-readonly" && inst.sellable) {
      errorsPt.push(
        `Item legado "${inst.instanceId}" não pode ser marcado como vendável (evita criação de PO grátis).`,
      );
    }
  }

  const equippedArmorId = input.state.equippedSlots.armor;
  if (equippedArmorId) {
    const inst = byId.get(equippedArmorId);
    if (!inst) {
      errorsPt.push(
        `Slot "armor" aponta para instanceId inexistente "${equippedArmorId}".`,
      );
    } else if (inst.boundSlot !== "armor") {
      errorsPt.push(
        `Slot "armor" aponta para "${equippedArmorId}", mas boundSlot da instância é "${inst.boundSlot ?? "indefinido"}".`,
      );
    }
  }

  for (const inst of input.state.instances) {
    if (inst.boundSlot === "armor" && equippedArmorId !== inst.instanceId) {
      errorsPt.push(
        `Instância "${inst.instanceId}" possui boundSlot="armor" sem corresponder a equippedSlots.armor.`,
      );
    }
  }

  return errorsPt.length === 0 ? { ok: true } : { ok: false, errorsPt };
}

export interface CompanionShopPolicy {
  shopEnabled?: boolean;
  resaleRatio?: number;
  maxItemPriceCp?: number;
  blockedItemIds?: ReadonlySet<string>;
}

export interface QuoteCompanionBardingPurchaseInput {
  companion: CompanionRecordEquipmentInput;
  sheetInput: CompanionEquipmentSheetInput;
  bardingRequest: {
    baseArmorId: string;
    size?: CompanionBardingCatalogEntry["size"];
    masterwork?: boolean;
    materialId?: string | null;
    enhancement?: number;
    specialAbilityIds?: readonly string[];
    slot?: string;
  };
  ownerCopper: number;
  inCombat?: boolean;
  policy?: CompanionShopPolicy;
  host?: CompanionEquipmentHostId;
  hostSupportTable?: Readonly<
    Record<CompanionEquipmentHostId, CompanionEquipmentHostSupportEntry>
  >;
}

export type QuoteCompanionBardingPurchaseResult =
  | {
      ok: true;
      entry: CompanionBardingCatalogEntry;
      priceCp: number;
      ownerCopperBefore: number;
      ownerCopperAfter: number;
      comparison: CompanionEquipmentComparison;
    }
  | { ok: false; blocker: CompanionEquipmentBlocker };

/**
 * Gera cotação autoritativa de compra de barda para o companheiro, paga pelo saldo do dono.
 * Nunca altera estado, nunca cria saldo próprio do companheiro, e inclui comparação completa antes/depois.
 */
export function quoteCompanionBardingPurchase(
  input: QuoteCompanionBardingPurchaseInput,
): QuoteCompanionBardingPurchaseResult {
  const gate = validateCompanionEquipmentActionGate({
    status: input.companion.status,
    inCombat: input.inCombat,
    host: input.host,
    hostSupportTable: input.hostSupportTable,
  });
  if (!gate.ok) return gate;

  if (input.policy?.shopEnabled === false) {
    return {
      ok: false,
      blocker: {
        code: "SHOP_DISABLED",
        messagePt: "A loja está desativada pela política desta campanha.",
      },
    };
  }

  const slotCheck = validateCompanionTargetSlot(input.bardingRequest.slot ?? "armor");
  if (!slotCheck.ok) return slotCheck;

  const anatomy = getCompanionSpeciesAnatomy(input.companion.speciesId);
  if (!anatomy) {
    return {
      ok: false,
      blocker: {
        code: "UNKNOWN_SPECIES",
        messagePt: `Espécie de companheiro "${input.companion.speciesId}" não homologada para compra de barda.`,
      },
    };
  }

  const requestedSize = input.bardingRequest.size ?? anatomy.size;
  if (requestedSize !== anatomy.size) {
    return {
      ok: false,
      blocker: {
        code: "SIZE_MISMATCH",
        messagePt: `Tamanho da barda (${requestedSize}) incompatível com ${anatomy.labelPt} (${anatomy.size}).`,
      },
    };
  }

  const composed = composeCompanionBarding({
    baseArmorId: input.bardingRequest.baseArmorId,
    size: requestedSize,
    masterwork: input.bardingRequest.masterwork,
    materialId: input.bardingRequest.materialId,
    enhancement: input.bardingRequest.enhancement,
    specialAbilityIds: input.bardingRequest.specialAbilityIds,
  });
  if (!composed.ok) return composed;

  const entry = composed.entry;
  if (
    input.policy?.blockedItemIds?.has(entry.id) ||
    input.policy?.blockedItemIds?.has(entry.baseArmorId)
  ) {
    return {
      ok: false,
      blocker: {
        code: "ITEM_BLOCKED_BY_POLICY",
        messagePt: `${entry.namePt} está bloqueado pela política de loja desta campanha.`,
      },
    };
  }
  if (
    input.policy?.maxItemPriceCp !== undefined &&
    entry.priceCp > input.policy.maxItemPriceCp
  ) {
    return {
      ok: false,
      blocker: {
        code: "EXCEEDS_MAX_PRICE_POLICY",
        messagePt: `${entry.namePt} (${entry.priceGp} PO) excede o limite de preço da loja (${input.policy.maxItemPriceCp / 100} PO).`,
      },
    };
  }

  const ownerCopperBefore = Math.max(0, Math.floor(input.ownerCopper));
  if (ownerCopperBefore < entry.priceCp) {
    return {
      ok: false,
      blocker: {
        code: "INSUFFICIENT_OWNER_FUNDS",
        messagePt: `Saldo insuficiente do dono: necessário ${entry.priceGp} PO (${entry.priceCp} PC), disponível ${ownerCopperBefore / 100} PO (${ownerCopperBefore} PC).`,
      },
    };
  }

  const currentResolved = resolveEffectiveCompanionBarding(input.companion);
  const comparison = projectCompanionBardingComparison({
    sheetInput: input.sheetInput,
    currentBarding: currentResolved.barding,
    candidateBarding: entry,
    currentSource: currentResolved.source,
    ownerCopperBefore,
    priceCp: entry.priceCp,
  });

  return {
    ok: true,
    entry,
    priceCp: entry.priceCp,
    ownerCopperBefore,
    ownerCopperAfter: ownerCopperBefore - entry.priceCp,
    comparison,
  };
}

export interface ApplyCompanionBardingPurchaseInput extends QuoteCompanionBardingPurchaseInput {
  /** Identificador estável da nova instância gerado pelo servidor/chamador (prefixo `comp_item_`). */
  newInstanceId: string;
  ledgerEntryId: string;
  nowIso: string;
  idempotencyKey?: string;
  ownerInstanceIds?: ReadonlySet<string> | readonly string[];
  /** Padrão `false`: compra adiciona à mochila do companheiro sem equipar automaticamente antes de clique. */
  autoEquip?: boolean;
}

export type ApplyCompanionBardingPurchaseResult =
  | {
      ok: true;
      replayed: boolean;
      state: CompanionEquipmentState;
      ownerCopperAfter: number;
      purchasedInstance?: CompanionInventoryInstance;
      ledgerEntry?: CompanionEquipmentLedgerEntry;
    }
  | { ok: false; blocker: CompanionEquipmentBlocker };

export function applyCompanionBardingPurchase(
  input: ApplyCompanionBardingPurchaseInput,
): ApplyCompanionBardingPurchaseResult {
  const prevState = cloneCompanionEquipmentState(input.companion.equipment);
  if (
    input.idempotencyKey &&
    prevState.processedIdempotencyKeys.includes(input.idempotencyKey)
  ) {
    return {
      ok: true,
      replayed: true,
      state: prevState,
      ownerCopperAfter: Math.max(0, Math.floor(input.ownerCopper)),
    };
  }

  const quote = quoteCompanionBardingPurchase(input);
  if (!quote.ok) return quote;

  const ownerSet =
    input.ownerInstanceIds instanceof Set
      ? input.ownerInstanceIds
      : new Set(input.ownerInstanceIds ?? []);
  if (
    ownerSet.has(input.newInstanceId) ||
    prevState.instances.some((inst) => inst.instanceId === input.newInstanceId)
  ) {
    return {
      ok: false,
      blocker: {
        code: "INSTANCE_ALREADY_OWNED_BY_OWNER",
        messagePt: `instanceId "${input.newInstanceId}" já está em uso no inventário do dono ou do companheiro.`,
      },
    };
  }

  const newInstance: CompanionInventoryInstance = {
    instanceId: input.newInstanceId,
    itemId: quote.entry.id,
    slot: "armor",
    companionId: input.companion.id,
    ownerContext: input.companion.ownerContext,
    spec: { ...quote.entry.spec },
    resolved: quote.entry,
    origin: "owner-purchase",
    sellable: true,
    purchasePriceCp: quote.priceCp,
    purchasedAt: input.nowIso,
    rulesVersion: COMPENDIUM_RULES_VERSION,
  };

  let nextState = cloneCompanionEquipmentState(prevState);
  nextState.instances.push(newInstance);

  const ledgerEntry: CompanionEquipmentLedgerEntry = {
    id: input.ledgerEntryId,
    at: input.nowIso,
    action: "buy",
    companionId: input.companion.id,
    ownerEntityId: input.companion.ownerEntityId,
    ownerContext: input.companion.ownerContext,
    instanceId: newInstance.instanceId,
    itemId: newInstance.itemId,
    ownerCopperDelta: -quote.priceCp,
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    notePt: `Compra de ${quote.entry.namePt} para o companheiro por ${quote.entry.priceGp} PO (debitado do dono).`,
  };

  nextState.ledger = [...nextState.ledger, ledgerEntry].slice(-MAX_COMPANION_LEDGER_ENTRIES);
  if (input.idempotencyKey) {
    nextState.processedIdempotencyKeys = [
      ...nextState.processedIdempotencyKeys,
      input.idempotencyKey,
    ].slice(-MAX_PROCESSED_IDEMPOTENCY_KEYS);
  }

  if (input.autoEquip) {
    const equipped = equipCompanionInstance({
      companion: { ...input.companion, equipment: nextState },
      instanceId: newInstance.instanceId,
      nowIso: input.nowIso,
      ledgerEntryId: `${input.ledgerEntryId}:equip`,
      inCombat: input.inCombat,
      host: input.host,
      hostSupportTable: input.hostSupportTable,
    });
    if (!equipped.ok) return equipped;
    nextState = equipped.state;
  }

  return {
    ok: true,
    replayed: false,
    state: nextState,
    ownerCopperAfter: quote.ownerCopperAfter,
    purchasedInstance: nextState.instances.find((i) => i.instanceId === newInstance.instanceId),
    ledgerEntry,
  };
}

export interface EquipCompanionInstanceInput {
  companion: CompanionRecordEquipmentInput;
  instanceId: string;
  nowIso: string;
  ledgerEntryId: string;
  inCombat?: boolean;
  host?: CompanionEquipmentHostId;
  hostSupportTable?: Readonly<
    Record<CompanionEquipmentHostId, CompanionEquipmentHostSupportEntry>
  >;
}

export type EquipCompanionInstanceResult =
  | {
      ok: true;
      state: CompanionEquipmentState;
      equippedInstance: CompanionInventoryInstance;
      displacedInstanceId: string | null;
      ledgerEntry: CompanionEquipmentLedgerEntry;
    }
  | { ok: false; blocker: CompanionEquipmentBlocker };

export function equipCompanionInstance(
  input: EquipCompanionInstanceInput,
): EquipCompanionInstanceResult {
  const gate = validateCompanionEquipmentActionGate({
    status: input.companion.status,
    inCombat: input.inCombat,
    host: input.host,
    hostSupportTable: input.hostSupportTable,
  });
  if (!gate.ok) return gate;

  const anatomy = getCompanionSpeciesAnatomy(input.companion.speciesId);
  if (!anatomy) {
    return {
      ok: false,
      blocker: {
        code: "UNKNOWN_SPECIES",
        messagePt: `Espécie "${input.companion.speciesId}" não homologada para equipar barda.`,
      },
    };
  }

  const nextState = cloneCompanionEquipmentState(input.companion.equipment);
  const target = nextState.instances.find((inst) => inst.instanceId === input.instanceId);
  if (!target) {
    return {
      ok: false,
      blocker: {
        code: "INSTANCE_NOT_FOUND",
        messagePt: `Instância "${input.instanceId}" não encontrada na mochila do companheiro.`,
      },
    };
  }

  const slotCheck = validateCompanionTargetSlot(target.slot);
  if (!slotCheck.ok) return slotCheck;

  if (target.resolved.size !== anatomy.size) {
    return {
      ok: false,
      blocker: {
        code: "SIZE_MISMATCH",
        messagePt: `${target.resolved.namePt} (${target.resolved.size}) não serve em ${anatomy.labelPt} (${anatomy.size}).`,
      },
    };
  }

  const displacedInstanceId =
    nextState.equippedSlots.armor && nextState.equippedSlots.armor !== target.instanceId
      ? nextState.equippedSlots.armor
      : null;

  for (const inst of nextState.instances) {
    if (inst.instanceId === target.instanceId) {
      inst.boundSlot = "armor";
    } else if (inst.boundSlot === "armor") {
      delete inst.boundSlot;
    }
  }
  nextState.equippedSlots.armor = target.instanceId;

  const ledgerEntry: CompanionEquipmentLedgerEntry = {
    id: input.ledgerEntryId,
    at: input.nowIso,
    action: "equip",
    companionId: input.companion.id,
    ownerEntityId: input.companion.ownerEntityId,
    ownerContext: input.companion.ownerContext,
    instanceId: target.instanceId,
    itemId: target.itemId,
    ownerCopperDelta: 0,
    notePt: `Equipou ${target.resolved.namePt} no companheiro.`,
  };
  nextState.ledger = [...nextState.ledger, ledgerEntry].slice(-MAX_COMPANION_LEDGER_ENTRIES);

  return {
    ok: true,
    state: nextState,
    equippedInstance: target,
    displacedInstanceId,
    ledgerEntry,
  };
}

export interface UnequipCompanionSlotInput {
  companion: CompanionRecordEquipmentInput;
  slot?: string;
  nowIso: string;
  ledgerEntryId: string;
  inCombat?: boolean;
  host?: CompanionEquipmentHostId;
  hostSupportTable?: Readonly<
    Record<CompanionEquipmentHostId, CompanionEquipmentHostSupportEntry>
  >;
}

export type UnequipCompanionSlotResult =
  | {
      ok: true;
      state: CompanionEquipmentState;
      unequippedInstanceId: string;
      ledgerEntry: CompanionEquipmentLedgerEntry;
    }
  | { ok: false; blocker: CompanionEquipmentBlocker };

export function unequipCompanionSlot(
  input: UnequipCompanionSlotInput,
): UnequipCompanionSlotResult {
  const gate = validateCompanionEquipmentActionGate({
    status: input.companion.status,
    inCombat: input.inCombat,
    host: input.host,
    hostSupportTable: input.hostSupportTable,
  });
  if (!gate.ok) return gate;

  const slotCheck = validateCompanionTargetSlot(input.slot ?? "armor");
  if (!slotCheck.ok) return slotCheck;

  const nextState = cloneCompanionEquipmentState(input.companion.equipment);
  const currentId = nextState.equippedSlots.armor;
  if (!currentId) {
    return {
      ok: false,
      blocker: {
        code: "SLOT_EMPTY",
        messagePt: "Nenhuma barda está equipada no companheiro.",
      },
    };
  }

  const inst = nextState.instances.find((i) => i.instanceId === currentId);
  if (inst) delete inst.boundSlot;
  delete nextState.equippedSlots.armor;

  const ledgerEntry: CompanionEquipmentLedgerEntry = {
    id: input.ledgerEntryId,
    at: input.nowIso,
    action: "unequip",
    companionId: input.companion.id,
    ownerEntityId: input.companion.ownerEntityId,
    ownerContext: input.companion.ownerContext,
    instanceId: currentId,
    itemId: inst?.itemId ?? "unknown",
    ownerCopperDelta: 0,
    notePt: `Removeu ${inst?.resolved.namePt ?? currentId} para a mochila do companheiro.`,
  };
  nextState.ledger = [...nextState.ledger, ledgerEntry].slice(-MAX_COMPANION_LEDGER_ENTRIES);

  return {
    ok: true,
    state: nextState,
    unequippedInstanceId: currentId,
    ledgerEntry,
  };
}

export interface QuoteCompanionItemSaleInput {
  companion: CompanionRecordEquipmentInput;
  instanceId: string;
  ownerCopper: number;
  inCombat?: boolean;
  policy?: CompanionShopPolicy;
  host?: CompanionEquipmentHostId;
  hostSupportTable?: Readonly<
    Record<CompanionEquipmentHostId, CompanionEquipmentHostSupportEntry>
  >;
}

export type QuoteCompanionItemSaleResult =
  | {
      ok: true;
      instance: CompanionInventoryInstance;
      refundCp: number;
      refundGp: number;
      ownerCopperBefore: number;
      ownerCopperAfter: number;
      wasEquipped: boolean;
    }
  | { ok: false; blocker: CompanionEquipmentBlocker };

export function quoteCompanionItemSale(
  input: QuoteCompanionItemSaleInput,
): QuoteCompanionItemSaleResult {
  const gate = validateCompanionEquipmentActionGate({
    status: input.companion.status,
    inCombat: input.inCombat,
    host: input.host,
    hostSupportTable: input.hostSupportTable,
  });
  if (!gate.ok) return gate;

  if (input.policy?.shopEnabled === false) {
    return {
      ok: false,
      blocker: {
        code: "SHOP_DISABLED",
        messagePt: "A loja está desativada pela política desta campanha.",
      },
    };
  }

  const state = input.companion.equipment;
  const inst = state?.instances.find((i) => i.instanceId === input.instanceId);
  if (!inst) {
    return {
      ok: false,
      blocker: {
        code: "INSTANCE_NOT_FOUND",
        messagePt: `Instância "${input.instanceId}" não encontrada no inventário do companheiro.`,
      },
    };
  }

  if (!inst.sellable || inst.origin === "legacy-readonly") {
    return {
      ok: false,
      blocker: {
        code: "INSTANCE_NOT_SELLABLE",
        messagePt:
          "Itens legados em modo somente leitura não podem ser vendidos (proteção contra geração indevida de PO).",
      },
    };
  }

  const resaleRatio = Math.max(
    0,
    Math.min(1, input.policy?.resaleRatio ?? DEFAULT_COMPANION_RESALE_RATIO),
  );
  const canonicalPriceCp = inst.resolved.priceCp;
  const refundCp = Math.floor(canonicalPriceCp * resaleRatio);
  const ownerCopperBefore = Math.max(0, Math.floor(input.ownerCopper));
  const wasEquipped = state?.equippedSlots.armor === inst.instanceId;

  return {
    ok: true,
    instance: inst,
    refundCp,
    refundGp: Math.round((refundCp / 100) * 100) / 100,
    ownerCopperBefore,
    ownerCopperAfter: ownerCopperBefore + refundCp,
    wasEquipped,
  };
}

export interface ApplyCompanionItemSaleInput extends QuoteCompanionItemSaleInput {
  ledgerEntryId: string;
  nowIso: string;
  idempotencyKey?: string;
}

export type ApplyCompanionItemSaleResult =
  | {
      ok: true;
      replayed: boolean;
      state: CompanionEquipmentState;
      ownerCopperAfter: number;
      refundCp: number;
      ledgerEntry?: CompanionEquipmentLedgerEntry;
    }
  | { ok: false; blocker: CompanionEquipmentBlocker };

export function applyCompanionItemSale(
  input: ApplyCompanionItemSaleInput,
): ApplyCompanionItemSaleResult {
  const prevState = cloneCompanionEquipmentState(input.companion.equipment);
  if (
    input.idempotencyKey &&
    prevState.processedIdempotencyKeys.includes(input.idempotencyKey)
  ) {
    return {
      ok: true,
      replayed: true,
      state: prevState,
      ownerCopperAfter: Math.max(0, Math.floor(input.ownerCopper)),
      refundCp: 0,
    };
  }

  const quote = quoteCompanionItemSale(input);
  if (!quote.ok) return quote;

  const nextState = cloneCompanionEquipmentState(prevState);
  nextState.instances = nextState.instances.filter((i) => i.instanceId !== input.instanceId);
  if (nextState.equippedSlots.armor === input.instanceId) {
    delete nextState.equippedSlots.armor;
  }

  const ledgerEntry: CompanionEquipmentLedgerEntry = {
    id: input.ledgerEntryId,
    at: input.nowIso,
    action: "sell",
    companionId: input.companion.id,
    ownerEntityId: input.companion.ownerEntityId,
    ownerContext: input.companion.ownerContext,
    instanceId: input.instanceId,
    itemId: quote.instance.itemId,
    ownerCopperDelta: quote.refundCp,
    ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
    notePt: `Venda de ${quote.instance.resolved.namePt} por ${quote.refundGp} PO (creditado no saldo do dono).`,
  };
  nextState.ledger = [...nextState.ledger, ledgerEntry].slice(-MAX_COMPANION_LEDGER_ENTRIES);
  if (input.idempotencyKey) {
    nextState.processedIdempotencyKeys = [
      ...nextState.processedIdempotencyKeys,
      input.idempotencyKey,
    ].slice(-MAX_PROCESSED_IDEMPOTENCY_KEYS);
  }

  return {
    ok: true,
    replayed: false,
    state: nextState,
    ownerCopperAfter: quote.ownerCopperAfter,
    refundCp: quote.refundCp,
    ledgerEntry,
  };
}

/**
 * Clona o estado de equipamento de um companheiro para Arena Local / Sandbox,
 * remapeando todos os `instanceId` para o namespace isolado `sbx_comp_item_*`
 * sem compartilhar referências ou permitir escrita na ficha global.
 */
export function cloneCompanionEquipmentForSandbox(input: {
  sourceState: CompanionEquipmentState | null | undefined;
  sandboxCompanionId: string;
  ownerContext?: CompanionOwnerContext;
}): {
  state: CompanionEquipmentState;
  instanceIdMap: Record<string, string>;
} {
  const cloned = cloneCompanionEquipmentState(input.sourceState);
  const instanceIdMap: Record<string, string> = {};

  const remappedInstances: CompanionInventoryInstance[] = cloned.instances.map((inst, index) => {
    const cleanSuffix = inst.instanceId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(-32);
    const nextId = `${SANDBOX_COMPANION_ITEM_PREFIX}${index + 1}_${cleanSuffix}`;
    instanceIdMap[inst.instanceId] = nextId;
    return {
      ...inst,
      instanceId: nextId,
      companionId: input.sandboxCompanionId,
      ownerContext: input.ownerContext ?? inst.ownerContext,
      origin: "sandbox-clone",
    };
  });

  const remappedSlots: CompanionEquipmentState["equippedSlots"] = {};
  if (cloned.equippedSlots.armor && instanceIdMap[cloned.equippedSlots.armor]) {
    remappedSlots.armor = instanceIdMap[cloned.equippedSlots.armor];
  }

  return {
    state: {
      schemaVersion: COMPANION_EQUIPMENT_SCHEMA_VERSION,
      instances: remappedInstances,
      equippedSlots: remappedSlots,
      ledger: [],
      processedIdempotencyKeys: [],
    },
    instanceIdMap,
  };
}

/**
 * Política de morte/dispensa/substituição: um novo companheiro vinculado após morte ou dispensa
 * começa com inventário vazio (nunca clona nem restaura automaticamente itens do companheiro anterior).
 */
export function createReplacementCompanionEquipmentState(): CompanionEquipmentState {
  return createEmptyCompanionEquipmentState();
}

export function isCompanionInstanceId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith(COMPANION_INSTANCE_ID_PREFIX);
}

/**
 * Resolve os efeitos completos de equipamento diretamente a partir da ficha oficial
 * `ComputedAnimalCompanionSheet` + registro do companheiro (suportando instância nova ou `bardingArmorId` legado).
 */
export function computeCompanionEquipmentEffectsForSheet(
  sheet: ComputedAnimalCompanionSheet,
  record: CompanionRecordEquipmentInput,
  options?: {
    additionalCarriedWeightLb?: number;
    externalNaturalArmorEnhancement?: number;
    externalDeflectionBonus?: number;
    externalDodgeBonus?: number;
    warTrained?: boolean;
  },
): CompanionEquipmentEffects {
  const resolved = resolveEffectiveCompanionBarding(record);
  const input = buildCompanionEquipmentSheetInput(sheet, record, options);
  const effects = computeCompanionEquipmentEffects(input, resolved.barding, resolved.source);
  if (resolved.warningsPt.length > 0) {
    return {
      ...effects,
      warningsPt: [...resolved.warningsPt, ...effects.warningsPt],
    };
  }
  return effects;
}
