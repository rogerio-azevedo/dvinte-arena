import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { COMPENDIUM_RULES_VERSION } from "@/lib/data/compendium/legal";
import type { EconomyLedgerEntry } from "@/lib/data/compendium/schema";
import { db } from "@/lib/db/client";
import {
  character,
  gmCampaign,
  gmHero,
  gmMember,
  gmSession,
  heroCompanion,
  type HeroCompanionConfigJson,
} from "@/lib/db/schema";
import { isSandboxInstanceId } from "@/lib/game/arena-sandbox";
import {
  COMPANION_EQUIPMENT_HOST_SUPPORT,
  COMPANION_INSTANCE_ID_PREFIX,
  applyCompanionBardingPurchase,
  applyCompanionItemSale,
  buildCompanionEquipmentSheetInput,
  cloneCompanionEquipmentState,
  computeCompanionEquipmentEffectsForSheet,
  equipCompanionInstance,
  evaluateCompanionEquipmentHostGate,
  getCompanionSpeciesAnatomy,
  listCompanionBardingCatalogForSpecies,
  listCompanionSlotPoliciesForSpecies,
  quoteCompanionBardingPurchase,
  quoteCompanionItemSale,
  unequipCompanionSlot,
  validateCompanionInventoryIsolation,
  type CompanionBardingCatalogEntry,
  type CompanionEquipmentBlocker,
  type CompanionEquipmentComparison,
  type CompanionEquipmentEffects,
  type CompanionEquipmentHostId,
  type CompanionEquipmentHostSupportEntry,
  type CompanionShopPolicy,
  type CompanionSlotPolicy,
  type CompanionSpeciesAnatomySpec,
} from "@/lib/rules/companion-equipment";
import {
  authorizeCompanionMutation,
  computeAnimalCompanionSheet,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import type { CharacterBuild, Size } from "@/lib/rules/types";
import {
  buildContainsSandboxArtifacts,
  companionContainsSandboxArtifacts,
} from "@/lib/server/arena-sandbox/snapshot";
import { ownsCharacter } from "@/lib/server/character-owner";
import {
  lockGlobalCharacterTx,
  lockGmCampaignEconomyTx,
} from "@/lib/server/economy-locks";
import {
  DEFAULT_SHOP_POLICY,
  shopPolicyFromCampaignSettings,
} from "@/lib/server/economy";
import { checkMcpCharacterActiveStateTx } from "@/lib/server/mcp-character-active-state";
import { isAnimalCompanionsAllowedForUser, isAnimalCompanionsEnabled } from "./flag";
import {
  CompanionServiceError,
  projectCompanionForViewer,
  type CompanionActorContext,
  type ProjectedCompanionView,
} from "./store";

const MAX_OWNER_PROCESSED_KEYS = 50;
const MAX_OWNER_LEDGER_ENTRIES = 80;

const SIZE_VALUES = [
  "fine",
  "diminutive",
  "tiny",
  "small",
  "medium",
  "large",
  "huge",
  "gargantuan",
  "colossal",
] as const satisfies readonly Size[];

export const CompanionEquipmentCommandSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("quote-buy"),
    baseArmorId: z.string().min(1).max(80),
    size: z.enum(SIZE_VALUES).optional(),
    masterwork: z.boolean().optional(),
    materialId: z.string().min(1).max(40).optional(),
    enhancement: z.number().int().min(0).max(10).optional(),
    specialAbilityIds: z.array(z.string().min(1).max(80)).max(8).optional(),
    slot: z.string().min(1).max(40).optional(),
  }),
  z.strictObject({
    action: z.literal("buy"),
    baseArmorId: z.string().min(1).max(80),
    size: z.enum(SIZE_VALUES).optional(),
    masterwork: z.boolean().optional(),
    materialId: z.string().min(1).max(40).optional(),
    enhancement: z.number().int().min(0).max(10).optional(),
    specialAbilityIds: z.array(z.string().min(1).max(80)).max(8).optional(),
    slot: z.string().min(1).max(40).optional(),
    idempotencyKey: z.string().min(1).max(120).optional(),
    expectedOwnerRevision: z.number().int().min(0).optional(),
    expectedCompanionRevision: z.number().int().min(1).optional(),
  }),
  z.strictObject({
    action: z.literal("quote-sell"),
    instanceId: z.string().min(1).max(120),
  }),
  z.strictObject({
    action: z.literal("sell"),
    instanceId: z.string().min(1).max(120),
    idempotencyKey: z.string().min(1).max(120).optional(),
    expectedOwnerRevision: z.number().int().min(0).optional(),
    expectedCompanionRevision: z.number().int().min(1).optional(),
  }),
  z.strictObject({
    action: z.literal("equip"),
    instanceId: z.string().min(1).max(120),
    expectedOwnerRevision: z.number().int().min(0).optional(),
    expectedCompanionRevision: z.number().int().min(1).optional(),
  }),
  z.strictObject({
    action: z.literal("unequip"),
    slot: z.string().min(1).max(40).optional(),
    expectedOwnerRevision: z.number().int().min(0).optional(),
    expectedCompanionRevision: z.number().int().min(1).optional(),
  }),
]);

export type CompanionEquipmentCommand = z.infer<typeof CompanionEquipmentCommandSchema>;

export interface CompanionEquipmentBundleView {
  companion: ProjectedCompanionView;
  anatomy: CompanionSpeciesAnatomySpec | null;
  slotPolicies: readonly CompanionSlotPolicy[];
  catalog: readonly CompanionBardingCatalogEntry[];
  effects: CompanionEquipmentEffects;
  ownerCopper: number;
  ownerRevision: number;
  companionRevision: number;
  host: CompanionEquipmentHostId;
  hostSupport: CompanionEquipmentHostSupportEntry;
  canMutate: boolean;
  mutationBlockedReasonPt?: string;
}

export interface CompanionEquipmentOperationQuoteResult {
  kind: "quote-buy" | "quote-sell";
  priceCp?: number;
  refundCp?: number;
  refundGp?: number;
  ownerCopperBefore: number;
  ownerCopperAfter: number;
  entry?: CompanionBardingCatalogEntry;
  comparison?: CompanionEquipmentComparison;
  wasEquipped?: boolean;
}

export type PureCompanionEquipmentOperationResult =
  | {
      ok: true;
      mutated: false;
      replayed: false;
      quote: CompanionEquipmentOperationQuoteResult;
      ownerBuild: CharacterBuild;
      ownerRevision: number;
      companion: AnimalCompanionRecord;
    }
  | {
      ok: true;
      mutated: true;
      replayed: boolean;
      ownerBuild: CharacterBuild;
      ownerRevision: number;
      companion: AnimalCompanionRecord;
      ownerCopperAfter: number;
      ownerLedgerEntry?: EconomyLedgerEntry;
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
      currentOwnerRevision?: number;
      currentCompanionRevision?: number;
    };

function statusForBlocker(blocker: CompanionEquipmentBlocker): number {
  switch (blocker.code) {
    case "UNSUPPORTED_HOST":
      return 501;
    case "IN_ACTIVE_COMBAT":
    case "COMPANION_DEAD":
    case "COMPANION_BONDING":
    case "COMPANION_DISMISSED":
    case "COMPANION_INACTIVE":
    case "INSTANCE_ALREADY_OWNED_BY_OWNER":
      return 409;
    case "INSTANCE_NOT_FOUND":
      return 404;
    case "SHOP_DISABLED":
      return 403;
    default:
      return 400;
  }
}

function ownerInstanceIdsOf(build: CharacterBuild): Set<string> {
  return new Set((build.inventoryInstances ?? []).map((inst) => inst.instanceId));
}

function appendOwnerLedgerEntry(
  ownerBuild: CharacterBuild,
  entry: EconomyLedgerEntry,
  nextGoldCp: number,
  idempotencyKey?: string,
): CharacterBuild {
  const nextKeys = idempotencyKey
    ? [...(ownerBuild.processedEconomyKeys ?? []), idempotencyKey].slice(-MAX_OWNER_PROCESSED_KEYS)
    : ownerBuild.processedEconomyKeys;
  const nextLog = [...(ownerBuild.economyLog ?? []), entry].slice(-MAX_OWNER_LEDGER_ENTRIES);
  return {
    ...ownerBuild,
    goldCp: nextGoldCp,
    shopRevision: (ownerBuild.shopRevision ?? 0) + 1,
    ...(nextKeys ? { processedEconomyKeys: nextKeys } : {}),
    economyLog: nextLog,
    rulesVersion: ownerBuild.rulesVersion ?? COMPENDIUM_RULES_VERSION,
  };
}

/**
 * Núcleo puro e determinístico da transação de equipamento do companheiro.
 * Reutilizado tanto pelo store PostgreSQL (dentro do `db.transaction` com locks ordenados)
 * quanto pelas suítes unitárias focais sem dependência de banco.
 */
export function executeCompanionEquipmentOperationPure(input: {
  actor: Pick<CompanionActorContext, "userId" | "role">;
  ownerBuild: CharacterBuild;
  ownerRevision: number;
  companion: AnimalCompanionRecord;
  command: CompanionEquipmentCommand;
  host: CompanionEquipmentHostId;
  hostSupportTable?: Readonly<
    Record<CompanionEquipmentHostId, CompanionEquipmentHostSupportEntry>
  >;
  inCombat?: boolean;
  policy?: CompanionShopPolicy;
  nowIso?: string;
  newInstanceId?: string;
  ledgerEntryId?: string;
}): PureCompanionEquipmentOperationResult {
  // 1. ACL antes de expor qualquer detalhe mecânico ou motivo de bloqueio
  const auth = authorizeCompanionMutation({
    actorUserId: input.actor.userId,
    actorRole: input.actor.role,
    ownerUserId: input.companion.ownerUserId,
  });
  if (!auth.allowed) {
    return {
      ok: false,
      status: 403,
      code: auth.code ?? "FORBIDDEN",
      error: auth.reasonPt ?? "Sem permissão para gerenciar o equipamento deste companheiro.",
    };
  }

  // 2. Host gate fail-closed
  const isQuote = input.command.action === "quote-buy" || input.command.action === "quote-sell";
  const hostGate = evaluateCompanionEquipmentHostGate(
    input.host,
    isQuote ? "read" : "mutate",
    input.hostSupportTable ?? COMPANION_EQUIPMENT_HOST_SUPPORT,
  );
  if (!hostGate.ok) {
    return {
      ok: false,
      status: statusForBlocker(hostGate.blocker),
      code: hostGate.blocker.code,
      error: hostGate.blocker.messagePt,
    };
  }

  const nowIso = input.nowIso ?? new Date().toISOString();
  const ownerCopper = Math.max(0, Math.floor(input.ownerBuild.goldCp ?? 0));
  const ownerInstanceIds = ownerInstanceIdsOf(input.ownerBuild);

  let sheet;
  try {
    sheet = computeAnimalCompanionSheet(input.ownerBuild, input.companion);
  } catch (err) {
    return {
      ok: false,
      status: 400,
      code: "INELIGIBLE",
      error: err instanceof Error ? err.message : "Companheiro inelegível.",
    };
  }
  const sheetInput = buildCompanionEquipmentSheetInput(sheet, input.companion);

  // 3. Cotações somente leitura (sem mutar estado nem exigir CAS)
  if (input.command.action === "quote-buy") {
    const quote = quoteCompanionBardingPurchase({
      companion: input.companion,
      sheetInput,
      bardingRequest: {
        baseArmorId: input.command.baseArmorId,
        size: input.command.size,
        masterwork: input.command.masterwork,
        materialId: input.command.materialId,
        enhancement: input.command.enhancement,
        specialAbilityIds: input.command.specialAbilityIds,
        slot: input.command.slot,
      },
      ownerCopper,
      inCombat: input.inCombat,
      policy: input.policy,
      host: input.host,
      hostSupportTable: input.hostSupportTable,
    });
    if (!quote.ok) {
      return {
        ok: false,
        status: statusForBlocker(quote.blocker),
        code: quote.blocker.code,
        error: quote.blocker.messagePt,
      };
    }
    return {
      ok: true,
      mutated: false,
      replayed: false,
      quote: {
        kind: "quote-buy",
        priceCp: quote.priceCp,
        ownerCopperBefore: quote.ownerCopperBefore,
        ownerCopperAfter: quote.ownerCopperAfter,
        entry: quote.entry,
        comparison: quote.comparison,
      },
      ownerBuild: input.ownerBuild,
      ownerRevision: input.ownerRevision,
      companion: input.companion,
    };
  }

  if (input.command.action === "quote-sell") {
    const quote = quoteCompanionItemSale({
      companion: input.companion,
      instanceId: input.command.instanceId,
      ownerCopper,
      inCombat: input.inCombat,
      policy: input.policy,
      host: input.host,
      hostSupportTable: input.hostSupportTable,
    });
    if (!quote.ok) {
      return {
        ok: false,
        status: statusForBlocker(quote.blocker),
        code: quote.blocker.code,
        error: quote.blocker.messagePt,
      };
    }
    return {
      ok: true,
      mutated: false,
      replayed: false,
      quote: {
        kind: "quote-sell",
        refundCp: quote.refundCp,
        refundGp: quote.refundGp,
        ownerCopperBefore: quote.ownerCopperBefore,
        ownerCopperAfter: quote.ownerCopperAfter,
        wasEquipped: quote.wasEquipped,
      },
      ownerBuild: input.ownerBuild,
      ownerRevision: input.ownerRevision,
      companion: input.companion,
    };
  }

  // 4. Idempotência antes da checagem de CAS (retry de rede após commit já concluído)
  const idempotencyKey =
    "idempotencyKey" in input.command ? input.command.idempotencyKey : undefined;
  if (
    idempotencyKey &&
    (input.companion.equipment?.processedIdempotencyKeys.includes(idempotencyKey) ||
      (input.ownerBuild.processedEconomyKeys ?? []).includes(idempotencyKey))
  ) {
    return {
      ok: true,
      mutated: true,
      replayed: true,
      ownerBuild: input.ownerBuild,
      ownerRevision: input.ownerRevision,
      companion: input.companion,
      ownerCopperAfter: ownerCopper,
    };
  }

  // 5. Controle otimista de concorrência (CAS dupla revisão: dono + companheiro)
  if (
    input.command.expectedOwnerRevision !== undefined &&
    input.command.expectedOwnerRevision !== input.ownerRevision
  ) {
    return {
      ok: false,
      status: 409,
      code: "REVISION_CONFLICT",
      error: "A ficha do dono foi alterada em outra operação. Atualize e tente novamente.",
      currentOwnerRevision: input.ownerRevision,
      currentCompanionRevision: input.companion.revision,
    };
  }
  if (
    input.command.expectedCompanionRevision !== undefined &&
    input.command.expectedCompanionRevision !== input.companion.revision
  ) {
    return {
      ok: false,
      status: 409,
      code: "REVISION_CONFLICT",
      error: "A ficha do companheiro foi alterada em outra operação. Atualize e tente novamente.",
      currentOwnerRevision: input.ownerRevision,
      currentCompanionRevision: input.companion.revision,
    };
  }

  const ledgerEntryId = input.ledgerEntryId ?? `comp_tx_${randomUUID().slice(0, 12)}`;

  // 6. Mutações autoritativas
  if (input.command.action === "buy") {
    const newInstanceId =
      input.newInstanceId ?? `${COMPANION_INSTANCE_ID_PREFIX}${randomUUID().slice(0, 12)}`;
    const res = applyCompanionBardingPurchase({
      companion: input.companion,
      sheetInput,
      bardingRequest: {
        baseArmorId: input.command.baseArmorId,
        size: input.command.size,
        masterwork: input.command.masterwork,
        materialId: input.command.materialId,
        enhancement: input.command.enhancement,
        specialAbilityIds: input.command.specialAbilityIds,
        slot: input.command.slot,
      },
      ownerCopper,
      inCombat: input.inCombat,
      policy: input.policy,
      host: input.host,
      hostSupportTable: input.hostSupportTable,
      newInstanceId,
      ledgerEntryId,
      nowIso,
      idempotencyKey,
      ownerInstanceIds,
      autoEquip: false,
    });
    if (!res.ok) {
      return {
        ok: false,
        status: statusForBlocker(res.blocker),
        code: res.blocker.code,
        error: res.blocker.messagePt,
      };
    }

    const isolation = validateCompanionInventoryIsolation({
      companionId: input.companion.id,
      state: res.state,
      ownerInstanceIds,
    });
    if (!isolation.ok) {
      return {
        ok: false,
        status: 409,
        code: "ISOLATION_VIOLATION",
        error: isolation.errorsPt.join(" "),
      };
    }

    const priceCp = ownerCopper - res.ownerCopperAfter;
    const ownerLedgerEntry: EconomyLedgerEntry = {
      txId: ledgerEntryId,
      at: nowIso,
      kind: "buy",
      itemId: res.purchasedInstance?.itemId ?? input.command.baseArmorId,
      instanceId: newInstanceId,
      labelPt: `${res.purchasedInstance?.resolved.namePt ?? input.command.baseArmorId} (companheiro ${input.companion.name})`,
      quantity: 1,
      deltaCp: -priceCp,
      balanceAfterCp: res.ownerCopperAfter,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      notePt: `Compra de barda para ${input.companion.name} (${sheet.species.labelPt}).`,
    };
    const nextOwnerBuild = appendOwnerLedgerEntry(
      input.ownerBuild,
      ownerLedgerEntry,
      res.ownerCopperAfter,
      idempotencyKey,
    );
    const nextCompanion: AnimalCompanionRecord = {
      ...structuredClone(input.companion),
      equipment: res.state,
      revision: input.companion.revision + 1,
      updatedAt: nowIso,
    };
    return {
      ok: true,
      mutated: true,
      replayed: false,
      ownerBuild: nextOwnerBuild,
      ownerRevision: input.ownerRevision + 1,
      companion: nextCompanion,
      ownerCopperAfter: res.ownerCopperAfter,
      ownerLedgerEntry,
    };
  }

  if (input.command.action === "sell") {
    const sellInstanceId = input.command.instanceId;
    const res = applyCompanionItemSale({
      companion: input.companion,
      instanceId: sellInstanceId,
      ownerCopper,
      inCombat: input.inCombat,
      policy: input.policy,
      host: input.host,
      hostSupportTable: input.hostSupportTable,
      ledgerEntryId,
      nowIso,
      idempotencyKey,
    });
    if (!res.ok) {
      return {
        ok: false,
        status: statusForBlocker(res.blocker),
        code: res.blocker.code,
        error: res.blocker.messagePt,
      };
    }

    const isolation = validateCompanionInventoryIsolation({
      companionId: input.companion.id,
      state: res.state,
      ownerInstanceIds,
    });
    if (!isolation.ok) {
      return {
        ok: false,
        status: 409,
        code: "ISOLATION_VIOLATION",
        error: isolation.errorsPt.join(" "),
      };
    }

    const soldItem = input.companion.equipment?.instances.find(
      (i) => i.instanceId === sellInstanceId,
    );
    const ownerLedgerEntry: EconomyLedgerEntry = {
      txId: ledgerEntryId,
      at: nowIso,
      kind: "sell",
      itemId: soldItem?.itemId ?? sellInstanceId,
      instanceId: sellInstanceId,
      labelPt: `${soldItem?.resolved.namePt ?? sellInstanceId} (companheiro ${input.companion.name})`,
      quantity: 1,
      deltaCp: res.refundCp,
      balanceAfterCp: res.ownerCopperAfter,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      notePt: `Venda de barda do companheiro ${input.companion.name} (50% creditado ao dono).`,
    };
    const nextOwnerBuild = appendOwnerLedgerEntry(
      input.ownerBuild,
      ownerLedgerEntry,
      res.ownerCopperAfter,
      idempotencyKey,
    );
    const nextCompanion: AnimalCompanionRecord = {
      ...structuredClone(input.companion),
      equipment: res.state,
      revision: input.companion.revision + 1,
      updatedAt: nowIso,
    };
    return {
      ok: true,
      mutated: true,
      replayed: false,
      ownerBuild: nextOwnerBuild,
      ownerRevision: input.ownerRevision + 1,
      companion: nextCompanion,
      ownerCopperAfter: res.ownerCopperAfter,
      ownerLedgerEntry,
    };
  }

  if (input.command.action === "equip") {
    const res = equipCompanionInstance({
      companion: input.companion,
      instanceId: input.command.instanceId,
      nowIso,
      ledgerEntryId,
      inCombat: input.inCombat,
      host: input.host,
      hostSupportTable: input.hostSupportTable,
    });
    if (!res.ok) {
      return {
        ok: false,
        status: statusForBlocker(res.blocker),
        code: res.blocker.code,
        error: res.blocker.messagePt,
      };
    }
    const isolation = validateCompanionInventoryIsolation({
      companionId: input.companion.id,
      state: res.state,
      ownerInstanceIds,
    });
    if (!isolation.ok) {
      return {
        ok: false,
        status: 409,
        code: "ISOLATION_VIOLATION",
        error: isolation.errorsPt.join(" "),
      };
    }
    return {
      ok: true,
      mutated: true,
      replayed: false,
      ownerBuild: input.ownerBuild,
      ownerRevision: input.ownerRevision,
      companion: {
        ...structuredClone(input.companion),
        equipment: res.state,
        revision: input.companion.revision + 1,
        updatedAt: nowIso,
      },
      ownerCopperAfter: ownerCopper,
    };
  }

  // `unequip`
  const res = unequipCompanionSlot({
    companion: input.companion,
    slot: input.command.slot,
    nowIso,
    ledgerEntryId,
    inCombat: input.inCombat,
    host: input.host,
    hostSupportTable: input.hostSupportTable,
  });
  if (!res.ok) {
    return {
      ok: false,
      status: statusForBlocker(res.blocker),
      code: res.blocker.code,
      error: res.blocker.messagePt,
    };
  }
  return {
    ok: true,
    mutated: true,
    replayed: false,
    ownerBuild: input.ownerBuild,
    ownerRevision: input.ownerRevision,
    companion: {
      ...structuredClone(input.companion),
      equipment: res.state,
      revision: input.companion.revision + 1,
      updatedAt: nowIso,
    },
    ownerCopperAfter: ownerCopper,
  };
}

function rowToRecord(row: typeof heroCompanion.$inferSelect): AnimalCompanionRecord {
  const cfg = row.config;
  return {
    id: row.id,
    ownerContext: row.ownerContext,
    ownerEntityId: row.ownerEntityId,
    ownerUserId: row.ownerUserId,
    ...(row.campaignId ? { campaignId: row.campaignId } : {}),
    kind: row.kind,
    name: row.name,
    speciesId: row.speciesId,
    miniId: row.miniId,
    status: row.status,
    knownTricks: [...(cfg.knownTricks ?? [])],
    bonusTricks: [...(cfg.bonusTricks ?? [])],
    feats: [...(cfg.feats ?? [])],
    skillRanks: { ...(cfg.skillRanks ?? {}) },
    ...(cfg.bardingArmorId !== undefined ? { bardingArmorId: cfg.bardingArmorId } : {}),
    ...(cfg.equipment ? { equipment: cloneCompanionEquipmentState(cfg.equipment) } : {}),
    ...(cfg.allowedGearNotes ? { allowedGearNotes: [...cfg.allowedGearNotes] } : {}),
    ...(cfg.notes ? { notes: cfg.notes } : {}),
    ...(cfg.legacyAudit ? { legacyAudit: structuredClone(cfg.legacyAudit) } : {}),
    vitals: structuredClone(row.vitals),
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function recordToConfigJson(record: AnimalCompanionRecord): HeroCompanionConfigJson {
  return {
    knownTricks: [...record.knownTricks],
    bonusTricks: [...record.bonusTricks],
    feats: [...record.feats],
    skillRanks: { ...record.skillRanks },
    ...(record.bardingArmorId !== undefined ? { bardingArmorId: record.bardingArmorId } : {}),
    ...(record.equipment ? { equipment: cloneCompanionEquipmentState(record.equipment) } : {}),
    ...(record.allowedGearNotes ? { allowedGearNotes: [...record.allowedGearNotes] } : {}),
    ...(record.notes ? { notes: record.notes } : {}),
    ...(record.legacyAudit ? { legacyAudit: structuredClone(record.legacyAudit) } : {}),
  };
}

function assertFeatureEnabled(actor: Pick<CompanionActorContext, "userId" | "email">): void {
  if (!isAnimalCompanionsEnabled()) {
    throw new CompanionServiceError(
      "FEATURE_DISABLED",
      "Sistema de companheiros animais desabilitado neste ambiente.",
      503,
    );
  }
  if (!isAnimalCompanionsAllowedForUser(actor.userId, actor.email)) {
    throw new CompanionServiceError(
      "FEATURE_DISABLED",
      "Companheiros animais em homologação restrita (conta fora da allowlist).",
      403,
    );
  }
}

function buildBundleView(input: {
  ownerBuild: CharacterBuild;
  ownerRevision: number;
  companion: AnimalCompanionRecord;
  viewerRole: "gm" | "player";
  host: CompanionEquipmentHostId;
  inCombat: boolean;
  hostSupportTable?: Readonly<
    Record<CompanionEquipmentHostId, CompanionEquipmentHostSupportEntry>
  >;
}): CompanionEquipmentBundleView {
  const sheet = computeAnimalCompanionSheet(input.ownerBuild, input.companion);
  const projected = projectCompanionForViewer(input.companion, sheet, input.viewerRole);
  const effects = computeCompanionEquipmentEffectsForSheet(sheet, input.companion);
  const supportTable = input.hostSupportTable ?? COMPANION_EQUIPMENT_HOST_SUPPORT;
  const hostSupport = supportTable[input.host];
  const mutateGate = evaluateCompanionEquipmentHostGate(input.host, "mutate", supportTable);

  let canMutate = mutateGate.ok && !input.inCombat && input.companion.status === "active";
  let mutationBlockedReasonPt: string | undefined;
  if (!mutateGate.ok) {
    canMutate = false;
    mutationBlockedReasonPt = mutateGate.blocker.messagePt;
  } else if (input.inCombat) {
    canMutate = false;
    mutationBlockedReasonPt =
      "Combate ativo ou sessão bloqueada: aguarde checkpoint seguro para comprar, vender ou trocar barda.";
  } else if (input.companion.status !== "active") {
    canMutate = false;
    mutationBlockedReasonPt =
      input.companion.status === "dead"
        ? "Companheiro morto: equipamento bloqueado."
        : "Companheiro inativo: equipamento bloqueado.";
  }

  return {
    companion: projected,
    anatomy: getCompanionSpeciesAnatomy(input.companion.speciesId) ?? null,
    slotPolicies: listCompanionSlotPoliciesForSpecies(input.companion.speciesId),
    catalog: listCompanionBardingCatalogForSpecies(input.companion.speciesId),
    effects,
    ownerCopper: Math.max(0, Math.floor(input.ownerBuild.goldCp ?? 0)),
    ownerRevision: input.ownerRevision,
    companionRevision: input.companion.revision,
    host: input.host,
    hostSupport,
    canMutate,
    ...(mutationBlockedReasonPt ? { mutationBlockedReasonPt } : {}),
  };
}

/**
 * Consulta autorizada da ficha + catálogo de bardas + mochila + saldo/revisões do dono.
 */
export async function getCompanionEquipmentBundle(input: {
  actor: Pick<CompanionActorContext, "userId" | "email">;
  companionId: string;
}): Promise<
  | { ok: true; bundle: CompanionEquipmentBundleView }
  | { ok: false; status: number; code: string; error: string }
> {
  assertFeatureEnabled(input.actor);

  const [compRow] = await db
    .select()
    .from(heroCompanion)
    .where(eq(heroCompanion.id, input.companionId))
    .limit(1);
  if (!compRow) {
    return { ok: false, status: 404, code: "NOT_FOUND", error: "Companheiro animal não encontrado." };
  }
  const companion = rowToRecord(compRow);
  const host: CompanionEquipmentHostId =
    companion.ownerContext === "gm_hero" ? "gm-mesa" : "global-sheet";

  if (companion.ownerContext === "character") {
    if (isSandboxInstanceId(companion.ownerEntityId)) {
      return { ok: false, status: 403, code: "FORBIDDEN", error: "Instância sandbox não persistente." };
    }
    const [charRow] = await db
      .select()
      .from(character)
      .where(and(eq(character.id, companion.ownerEntityId), isNull(character.deletedAt)))
      .limit(1);
    if (!charRow) {
      return { ok: false, status: 404, code: "NOT_FOUND", error: "Personagem dono não encontrado." };
    }
    if (!ownsCharacter(charRow.ownerId, input.actor.userId)) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        error: "Sem permissão para acessar equipamento deste companheiro.",
      };
    }
    const ownerBuild: CharacterBuild = { ...charRow.build, id: charRow.id, ownerId: charRow.ownerId };
    const activeState = await db.transaction((tx) =>
      checkMcpCharacterActiveStateTx(tx, {
        contextType: "global",
        characterId: charRow.id,
      }),
    );
    return {
      ok: true,
      bundle: buildBundleView({
        ownerBuild,
        ownerRevision: ownerBuild.shopRevision ?? 0,
        companion,
        viewerRole: "player",
        host,
        inCombat: !activeState.canModifyNow,
      }),
    };
  }

  // Contexto `gm_hero` (Mesa GM) — exige membership ativa na mesma campanha
  if (!companion.campaignId) {
    return { ok: false, status: 404, code: "NOT_FOUND", error: "Campanha do companheiro indisponível." };
  }
  const [member] = await db
    .select()
    .from(gmMember)
    .where(
      and(
        eq(gmMember.campaignId, companion.campaignId),
        eq(gmMember.userId, input.actor.userId),
        eq(gmMember.status, "active"),
      ),
    )
    .limit(1);
  if (!member) {
    return { ok: false, status: 404, code: "NOT_FOUND", error: "Campanha indisponível." };
  }
  const [heroRow] = await db
    .select()
    .from(gmHero)
    .where(
      and(
        eq(gmHero.id, companion.ownerEntityId),
        eq(gmHero.campaignId, companion.campaignId),
        isNull(gmHero.archivedAt),
      ),
    )
    .limit(1);
  if (!heroRow) {
    return { ok: false, status: 404, code: "NOT_FOUND", error: "Herói de campanha não encontrado." };
  }
  if (member.role !== "gm" && heroRow.ownerId !== input.actor.userId) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      error: "Apenas o dono do herói ou o Mestre pode acessar este companheiro.",
    };
  }

  const [combatSession] = await db
    .select({ id: gmSession.id })
    .from(gmSession)
    .where(and(eq(gmSession.campaignId, companion.campaignId), eq(gmSession.phase, "combat")))
    .limit(1);

  const ownerBuild: CharacterBuild = { ...heroRow.build, id: heroRow.id, ownerId: heroRow.ownerId };
  return {
    ok: true,
    bundle: buildBundleView({
      ownerBuild,
      ownerRevision: heroRow.revision,
      companion,
      viewerRole: member.role,
      host,
      inCombat: Boolean(combatSession),
    }),
  };
}

/**
 * Executa cotação ou mutação autoritativa de equipamento do companheiro sob transação SQL com:
 * - Ordem canônica de locks (Tier 2 advisory lock → Tier 7 owner `FOR UPDATE` → Tier 8 companion `FOR UPDATE`).
 * - ACL owner/GM sem vazamento cross-campaign.
 * - Bloqueio em combate ativo / checkpoint inseguro / companheiro morto ou em ritual.
 * - CAS dupla revisão (`expectedOwnerRevision` + `expectedCompanionRevision`) e idempotência.
 */
export async function runCompanionEquipmentCommand(input: {
  actor: Pick<CompanionActorContext, "userId" | "email">;
  companionId: string;
  command: CompanionEquipmentCommand;
}): Promise<
  | {
      ok: true;
      replayed: boolean;
      quote?: CompanionEquipmentOperationQuoteResult;
      bundle: CompanionEquipmentBundleView;
    }
  | {
      ok: false;
      status: number;
      code: string;
      error: string;
      currentOwnerRevision?: number;
      currentCompanionRevision?: number;
    }
> {
  assertFeatureEnabled(input.actor);

  const [lookup] = await db
    .select({
      id: heroCompanion.id,
      ownerContext: heroCompanion.ownerContext,
      ownerEntityId: heroCompanion.ownerEntityId,
      campaignId: heroCompanion.campaignId,
    })
    .from(heroCompanion)
    .where(eq(heroCompanion.id, input.companionId))
    .limit(1);
  if (!lookup) {
    return { ok: false, status: 404, code: "NOT_FOUND", error: "Companheiro animal não encontrado." };
  }
  if (isSandboxInstanceId(lookup.ownerEntityId)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      error: "Instâncias temporárias de Arena Sandbox não alteram fichas persistentes.",
    };
  }

  return db.transaction(async (tx) => {
    const host: CompanionEquipmentHostId =
      lookup.ownerContext === "gm_hero" ? "gm-mesa" : "global-sheet";

    // Tier 2 advisory lock na ordem canônica da economia
    if (lookup.ownerContext === "character") {
      await lockGlobalCharacterTx(tx, lookup.ownerEntityId);
    } else {
      if (!lookup.campaignId) {
        return { ok: false, status: 404, code: "NOT_FOUND", error: "Campanha do companheiro ausente." };
      }
      await lockGmCampaignEconomyTx(tx, lookup.campaignId);
    }

    let ownerBuild: CharacterBuild;
    let ownerRevision: number;
    let actorRole: "gm" | "player" = "player";
    let inCombat = false;
    let shopPolicy: CompanionShopPolicy = {
      shopEnabled: DEFAULT_SHOP_POLICY.shopEnabled,
      resaleRatio: DEFAULT_SHOP_POLICY.resaleRatio,
    };
    let lockedGmCampaignId: string | null = null;
    let lockedGmHeroRevision = 0;

    // Tier 7 row lock no dono + ACL + política de campanha + checagem de combate ativo
    if (lookup.ownerContext === "character") {
      const [charRow] = await tx
        .select()
        .from(character)
        .where(and(eq(character.id, lookup.ownerEntityId), isNull(character.deletedAt)))
        .for("update");
      if (!charRow) {
        return { ok: false, status: 404, code: "NOT_FOUND", error: "Personagem dono não encontrado." };
      }
      if (!ownsCharacter(charRow.ownerId, input.actor.userId)) {
        return {
          ok: false,
          status: 403,
          code: "FORBIDDEN",
          error: "Apenas o dono do personagem pode gerenciar o equipamento deste companheiro.",
        };
      }
      ownerBuild = { ...charRow.build, id: charRow.id, ownerId: charRow.ownerId };
      ownerRevision = ownerBuild.shopRevision ?? 0;

      const activeState = await checkMcpCharacterActiveStateTx(tx, {
        contextType: "global",
        characterId: charRow.id,
      });
      inCombat = !activeState.canModifyNow;
    } else {
      const campaignId = lookup.campaignId!;
      const [member] = await tx
        .select()
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, campaignId),
            eq(gmMember.userId, input.actor.userId),
            eq(gmMember.status, "active"),
          ),
        );
      if (!member) {
        return { ok: false, status: 404, code: "NOT_FOUND", error: "Campanha indisponível." };
      }
      actorRole = member.role;

      const [camp] = await tx
        .select()
        .from(gmCampaign)
        .where(eq(gmCampaign.id, campaignId));
      if (!camp || camp.status === "archived") {
        return { ok: false, status: 404, code: "NOT_FOUND", error: "Campanha arquivada ou indisponível." };
      }

      const [heroRow] = await tx
        .select()
        .from(gmHero)
        .where(
          and(
            eq(gmHero.id, lookup.ownerEntityId),
            eq(gmHero.campaignId, campaignId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        )
        .for("update");
      if (!heroRow) {
        return { ok: false, status: 404, code: "NOT_FOUND", error: "Herói de campanha não encontrado." };
      }
      if (member.role !== "gm" && heroRow.ownerId !== input.actor.userId) {
        return {
          ok: false,
          status: 403,
          code: "FORBIDDEN",
          error: "Apenas o dono do herói ou o Mestre pode alterar o equipamento deste companheiro.",
        };
      }

      const [combatSession] = await tx
        .select({ id: gmSession.id })
        .from(gmSession)
        .where(and(eq(gmSession.campaignId, campaignId), eq(gmSession.phase, "combat")));
      inCombat = Boolean(combatSession);

      const campShop = shopPolicyFromCampaignSettings(camp.settings);
      shopPolicy = {
        shopEnabled: campShop.shopEnabled,
        resaleRatio: campShop.resaleRatio,
        ...(campShop.maxItemPriceCp !== undefined ? { maxItemPriceCp: campShop.maxItemPriceCp } : {}),
        ...(campShop.blockedItemIds ? { blockedItemIds: campShop.blockedItemIds } : {}),
      };
      ownerBuild = { ...heroRow.build, id: heroRow.id, ownerId: heroRow.ownerId };
      ownerRevision = heroRow.revision;
      lockedGmCampaignId = campaignId;
      lockedGmHeroRevision = heroRow.revision;
    }

    // Tier 8 row lock no companheiro + revalidação de vínculo no mesmo contexto/campanha
    const [compRow] = await tx
      .select()
      .from(heroCompanion)
      .where(eq(heroCompanion.id, input.companionId))
      .for("update");
    if (!compRow) {
      return { ok: false, status: 404, code: "NOT_FOUND", error: "Companheiro animal não encontrado." };
    }
    if (
      compRow.ownerContext !== lookup.ownerContext ||
      compRow.ownerEntityId !== lookup.ownerEntityId ||
      (lockedGmCampaignId && compRow.campaignId !== lockedGmCampaignId)
    ) {
      return {
        ok: false,
        status: 409,
        code: "CONTEXT_MISMATCH",
        error: "Vínculo do companheiro mudou durante a transação; atualize e tente novamente.",
      };
    }

    const companion = rowToRecord(compRow);
    const now = new Date();
    const nowIso = now.toISOString();

    const op = executeCompanionEquipmentOperationPure({
      actor: { userId: input.actor.userId, role: actorRole },
      ownerBuild,
      ownerRevision,
      companion,
      command: input.command,
      host,
      inCombat,
      policy: shopPolicy,
      nowIso,
    });
    if (!op.ok) return op;

    if (!op.mutated) {
      return {
        ok: true,
        replayed: false,
        quote: op.quote,
        bundle: buildBundleView({
          ownerBuild: op.ownerBuild,
          ownerRevision: op.ownerRevision,
          companion: op.companion,
          viewerRole: actorRole,
          host,
          inCombat,
        }),
      };
    }

    if (op.replayed) {
      return {
        ok: true,
        replayed: true,
        bundle: buildBundleView({
          ownerBuild: op.ownerBuild,
          ownerRevision: op.ownerRevision,
          companion: op.companion,
          viewerRole: actorRole,
          host,
          inCombat,
        }),
      };
    }

    if (
      buildContainsSandboxArtifacts(op.ownerBuild) ||
      companionContainsSandboxArtifacts(op.companion)
    ) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        error: "Artefatos temporários de Arena Sandbox não podem ser salvos em registros permanentes.",
      };
    }

    // Escrita atômica: atualiza dono quando houve débito/crédito + atualiza companheiro na mesma transação
    const ownerMutated = op.ownerBuild !== ownerBuild;
    if (ownerMutated) {
      if (lookup.ownerContext === "character") {
        await tx
          .update(character)
          .set({ build: op.ownerBuild, updatedAt: now })
          .where(eq(character.id, ownerBuild.id));
      } else {
        await tx
          .update(gmHero)
          .set({
            build: op.ownerBuild,
            revision: lockedGmHeroRevision + 1,
            updatedAt: now,
          })
          .where(eq(gmHero.id, ownerBuild.id));

        // Sincroniza saldo atualizado do herói em sessões abertas fora de combate
        const openSessions = await tx
          .select({ id: gmSession.id, revision: gmSession.revision, scene: gmSession.scene })
          .from(gmSession)
          .where(
            and(
              eq(gmSession.campaignId, lockedGmCampaignId!),
              inArray(gmSession.phase, ["scene", "paused"]),
            ),
          )
          .for("update");
        for (const s of openSessions) {
          if (!s.scene.sceneState.party.some((h) => h.id === ownerBuild.id)) continue;
          await tx
            .update(gmSession)
            .set({
              scene: {
                ...s.scene,
                sceneState: {
                  ...s.scene.sceneState,
                  party: s.scene.sceneState.party.map((h) =>
                    h.id === ownerBuild.id ? op.ownerBuild : h,
                  ),
                },
              },
              revision: s.revision + 1,
              updatedAt: now,
            })
            .where(eq(gmSession.id, s.id));
        }
      }
    }

    await tx
      .update(heroCompanion)
      .set({
        config: recordToConfigJson(op.companion),
        revision: op.companion.revision,
        updatedAt: now,
      })
      .where(eq(heroCompanion.id, op.companion.id));

    return {
      ok: true,
      replayed: false,
      bundle: buildBundleView({
        ownerBuild: op.ownerBuild,
        ownerRevision: op.ownerRevision,
        companion: op.companion,
        viewerRole: actorRole,
        host,
        inCombat,
      }),
    };
  });
}
