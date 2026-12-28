import type { InventoryItemInstance } from "@/lib/data/compendium/schema";
import {
  ARMOR_DRAGONSHAPE_USES_PER_DAY,
  isArmorOfDragonshapeItemId,
  isDragonshapeColor,
  validateArmorOfDragonshapeInstance,
} from "./catalog";
import type {
  ArmorDragonshapeChargeAvailability,
  ArmorDragonshapeDailyChargeLedger,
  ArmorDragonshapeDailyChargeRecord,
  DragonshapeGameClockSnapshot,
  DragonshapePersistenceCapabilities,
  DragonshapePersistenceContext,
  DragonshapeRestResetTrigger,
} from "./types";

export const DRAGONSHAPE_NEXT_RESET_RULE_PT =
  "Recarrega no próximo descanso longo legítimo (ou novo dia autoritativo de jogo); reload, reconexão, troca de combate, re-equipar ou transferir não recarregam." as const;

const LEGITIMATE_REST_RESET_TRIGGERS = new Set<DragonshapeRestResetTrigger>([
  "long-rest-legitimate",
  "new-game-day-authoritative",
]);

const VALID_PERSISTENCE_CONTEXTS = new Set<DragonshapePersistenceContext>([
  "gm-campaign",
  "story-solo",
  "story-coop",
  "arena-persistent",
  "arena-sandbox",
  "global-sheet",
  "local-unpersisted",
]);

export function createEmptyDragonshapeChargeLedger(): ArmorDragonshapeDailyChargeLedger {
  return Object.freeze({});
}

/**
 * Guard fail-closed de persistência por superfície/rota:
 * se uma rota não garantir persistência segura da carga diária por instância, relógio/epoch
 * autoritativo e controle de revisão/CAS (ou isolamento estrito de sandbox sem escrita global),
 * a ativação da Armadura da Forma Dracônica fica BLOQUEADA nessa rota.
 */
export function canPersistDragonshapeActivationInContext(
  capabilities: DragonshapePersistenceCapabilities,
): { readonly allowed: boolean; readonly reasonPt: string } {
  if (capabilities.context === "global-sheet") {
    return {
      allowed: false,
      reasonPt:
        "A ficha global isolada não é um contexto ativo de combate ou sessão para ativar a Forma Dracônica.",
    };
  }
  if (capabilities.context === "local-unpersisted") {
    return {
      allowed: false,
      reasonPt:
        "Esta rota local não oferece persistência segura de carga diária por instância; ativação bloqueada (fail-closed).",
    };
  }
  if (capabilities.context === "arena-sandbox") {
    if (!capabilities.isIsolatedSandbox || capabilities.writesGlobalEconomy) {
      return {
        allowed: false,
        reasonPt:
          "Arena Sandbox só permite ativação dracônica em snapshot totalmente isolado, sem escrever na economia ou ficha global.",
      };
    }
    if (
      !capabilities.persistsInstanceDailyLedger ||
      !capabilities.hasAuthoritativeGameClock ||
      !capabilities.hasAuthoritativeRestEpoch
    ) {
      return {
        allowed: false,
        reasonPt:
          "Snapshot sandbox incompleto: exige ledger diário por instância, relógio de jogo e restEpoch isolados.",
      };
    }
    return {
      allowed: true,
      reasonPt: "Arena Sandbox isolada autorizada para treino sem escrita em ficha/economia global.",
    };
  }

  // Contextos duráveis (Mesa GM, História Solo/Coop, Arena Persistente)
  const missing: string[] = [];
  if (!capabilities.persistsInstanceDailyLedger) missing.push("ledger diário por instância");
  if (!capabilities.hasAuthoritativeGameClock) missing.push("relógio autoritativo de jogo");
  if (!capabilities.hasAuthoritativeRestEpoch) missing.push("restEpoch autoritativo");
  if (!capabilities.enforcesRevisionCas) missing.push("CAS / guarda de revisão");

  if (missing.length > 0) {
    return {
      allowed: false,
      reasonPt: `Ativação bloqueada em ${capabilities.context}: faltam garantias de persistência (${missing.join(", ")}).`,
    };
  }

  return {
    allowed: true,
    reasonPt: `Persistência autoritativa validada para ${capabilities.context}.`,
  };
}

/**
 * Consulta a disponibilidade do uso 1/dia da Armadura da Forma Dracônica para uma instância específica.
 * Jamais recarrega automaticamente por mero reload, reconexão, mudança de cena ou transferência.
 */
export function getArmorDailyChargeState(
  ledger: ArmorDragonshapeDailyChargeLedger | null | undefined,
  instance: InventoryItemInstance | null | undefined,
): ArmorDragonshapeChargeAvailability {
  const check = validateArmorOfDragonshapeInstance(instance);
  if (!check.valid || !check.variant || !check.instanceId) {
    return {
      available: false,
      remaining: 0,
      max: ARMOR_DRAGONSHAPE_USES_PER_DAY,
      spent: 1,
      instanceId: check.instanceId ?? "",
      color: check.variant?.color ?? "red",
      reasonPt: check.errorsPt[0] ?? "Instância inválida da Armadura da Forma Dracônica.",
      nextResetRulePt: DRAGONSHAPE_NEXT_RESET_RULE_PT,
      record: null,
    };
  }

  const record = ledger?.[check.instanceId] ?? null;
  if (!record) {
    return {
      available: true,
      remaining: 1,
      max: ARMOR_DRAGONSHAPE_USES_PER_DAY,
      spent: 0,
      instanceId: check.instanceId,
      color: check.variant.color,
      reasonPt: `Uso diário disponível (1/1) na ${check.variant.namePt}.`,
      nextResetRulePt: DRAGONSHAPE_NEXT_RESET_RULE_PT,
      record: null,
    };
  }

  // Integridade contra reaproveitamento adulterado de instanceId com outra cor/itemId
  if (record.armorItemId !== check.variant.itemId || record.color !== check.variant.color) {
    return {
      available: false,
      remaining: 0,
      max: ARMOR_DRAGONSHAPE_USES_PER_DAY,
      spent: 1,
      instanceId: check.instanceId,
      color: check.variant.color,
      reasonPt: `Divergência de integridade no ledger para a instância ${check.instanceId}: cor/itemId não confere.`,
      nextResetRulePt: DRAGONSHAPE_NEXT_RESET_RULE_PT,
      record,
    };
  }

  if (record.usesSpentInCurrentDay >= ARMOR_DRAGONSHAPE_USES_PER_DAY) {
    return {
      available: false,
      remaining: 0,
      max: ARMOR_DRAGONSHAPE_USES_PER_DAY,
      spent: 1,
      instanceId: check.instanceId,
      color: check.variant.color,
      reasonPt: record.transferredWhileSpent
        ? `Esta instância da ${check.variant.namePt} já teve seu uso diário gasto antes da transferência (0/1).`
        : `Esta instância da ${check.variant.namePt} já gastou seu uso diário (0/1).`,
      nextResetRulePt: DRAGONSHAPE_NEXT_RESET_RULE_PT,
      record,
    };
  }

  return {
    available: true,
    remaining: 1,
    max: ARMOR_DRAGONSHAPE_USES_PER_DAY,
    spent: 0,
    instanceId: check.instanceId,
    color: check.variant.color,
    reasonPt: `Uso diário disponível (1/1) na ${check.variant.namePt}.`,
    nextResetRulePt: DRAGONSHAPE_NEXT_RESET_RULE_PT,
    record,
  };
}

export type ConsumeArmorDailyChargeResult =
  | {
      readonly ok: true;
      readonly ledger: ArmorDragonshapeDailyChargeLedger;
      readonly record: ArmorDragonshapeDailyChargeRecord;
      readonly consumesWildShapeUse: false;
      readonly destroysInventoryItem: false;
    }
  | {
      readonly ok: false;
      readonly code:
        | "invalid-armor-instance"
        | "duplicate-idempotency-key"
        | "daily-charge-exhausted";
      readonly ledger: ArmorDragonshapeDailyChargeLedger;
      readonly errorPt: string;
    };

/**
 * Consome atomicamente a única carga diária de uma instância válida da Armadura da Forma Dracônica.
 * - Protegido contra replay por `idempotencyKey`.
 * - Jamais consome usos normais de Forma Selvagem (`consumesWildShapeUse: false`).
 * - Jamais destrói o item nem altera `InventoryItemInstance.charges` / `quantity`.
 */
export function consumeArmorDailyCharge(
  ledger: ArmorDragonshapeDailyChargeLedger | null | undefined,
  input: {
    readonly instance: InventoryItemInstance | null | undefined;
    readonly clock: DragonshapeGameClockSnapshot;
    readonly context: DragonshapePersistenceContext;
    readonly activationId: string;
    readonly idempotencyKey: string;
  },
): ConsumeArmorDailyChargeResult {
  const safeLedger: ArmorDragonshapeDailyChargeLedger = ledger ?? {};
  const check = validateArmorOfDragonshapeInstance(input.instance);
  if (!check.valid || !check.variant || !check.instanceId) {
    return {
      ok: false,
      code: "invalid-armor-instance",
      ledger: safeLedger,
      errorPt: check.errorsPt[0] ?? "Instância inválida da Armadura da Forma Dracônica.",
    };
  }

  const idempotencyKey = input.idempotencyKey.trim();
  if (!idempotencyKey) {
    return {
      ok: false,
      code: "invalid-armor-instance",
      ledger: safeLedger,
      errorPt: "Chave de idempotência obrigatória para consumir carga diária da armadura.",
    };
  }

  const existing = safeLedger[check.instanceId];
  if (existing && existing.lastIdempotencyKey === idempotencyKey) {
    return {
      ok: false,
      code: "duplicate-idempotency-key",
      ledger: safeLedger,
      errorPt: `Comando duplicado/replay detectado para a chave "${idempotencyKey}".`,
    };
  }

  const availability = getArmorDailyChargeState(safeLedger, input.instance);
  if (!availability.available) {
    return {
      ok: false,
      code: "daily-charge-exhausted",
      ledger: safeLedger,
      errorPt: availability.reasonPt,
    };
  }

  const record: ArmorDragonshapeDailyChargeRecord = Object.freeze({
    version: 1,
    instanceId: check.instanceId,
    armorItemId: check.variant.itemId,
    color: check.variant.color,
    usesPerDay: 1,
    usesSpentInCurrentDay: 1,
    lastUsedRestEpoch: Math.max(0, Math.floor(input.clock.restEpoch)),
    lastUsedDay: Math.max(1, Math.floor(input.clock.day)),
    lastUsedAtGameSeconds: Math.max(0, Math.floor(input.clock.elapsedSeconds)),
    lastUsedContext: input.context,
    lastActivationId: input.activationId.trim() || null,
    lastIdempotencyKey: idempotencyKey,
    transferredWhileSpent: false,
  });

  const nextLedger: ArmorDragonshapeDailyChargeLedger = Object.freeze({
    ...safeLedger,
    [check.instanceId]: record,
  });

  return {
    ok: true,
    ledger: nextLedger,
    record,
    consumesWildShapeUse: false,
    destroysInventoryItem: false,
  };
}

/**
 * Recarrega instâncias da Armadura da Forma Dracônica APENAS em descanso diário legítimo ou
 * virada autoritativa de dia de jogo com avanço monotônico de `restEpoch` / `day`.
 *
 * Rejeita explicitamente reload, reconexão, entrada em Arena, descanso interrompido, descanso curto,
 * transferência, equipar/desequipar e venda/recompra.
 */
export function resetArmorDailyChargesOnLegitimateRest(
  ledger: ArmorDragonshapeDailyChargeLedger | null | undefined,
  input: {
    readonly trigger: DragonshapeRestResetTrigger;
    readonly nextClock: DragonshapeGameClockSnapshot;
    /** Opcional: limita recarga apenas às instâncias presentes no(s) herói(s) que efetivamente descansaram. */
    readonly eligibleInstanceIds?: readonly string[];
  },
): {
  readonly ledger: ArmorDragonshapeDailyChargeLedger;
  readonly rechargedInstanceIds: readonly string[];
  readonly rejectedReasonPt: string | null;
} {
  const safeLedger: ArmorDragonshapeDailyChargeLedger = ledger ?? {};
  if (!LEGITIMATE_REST_RESET_TRIGGERS.has(input.trigger)) {
    return {
      ledger: safeLedger,
      rechargedInstanceIds: [],
      rejectedReasonPt: `Evento "${input.trigger}" não é descanso diário legítimo e jamais recarrega a Armadura da Forma Dracônica.`,
    };
  }

  const eligibleSet = input.eligibleInstanceIds ? new Set(input.eligibleInstanceIds) : null;
  const nextEpoch = Math.max(0, Math.floor(input.nextClock.restEpoch));
  const nextDay = Math.max(1, Math.floor(input.nextClock.day));

  const rechargedInstanceIds: string[] = [];
  const nextEntries: Record<string, ArmorDragonshapeDailyChargeRecord> = {};

  for (const [instanceId, record] of Object.entries(safeLedger)) {
    const inScope = !eligibleSet || eligibleSet.has(instanceId);
    const canAdvance =
      input.trigger === "long-rest-legitimate"
        ? nextEpoch > (record.lastUsedRestEpoch ?? -1)
        : nextDay > (record.lastUsedDay ?? 0);

    if (inScope && record.usesSpentInCurrentDay > 0 && canAdvance) {
      rechargedInstanceIds.push(instanceId);
      nextEntries[instanceId] = Object.freeze({
        ...record,
        usesSpentInCurrentDay: 0,
        transferredWhileSpent: false,
      });
    } else {
      nextEntries[instanceId] = record;
    }
  }

  return {
    ledger: Object.freeze(nextEntries),
    rechargedInstanceIds,
    rejectedReasonPt: null,
  };
}

/**
 * Transfere o registro de carga diária junto com a `instanceId` em trade / entrega / venda-recompra.
 * Garante que uma armadura gasta continue gasta (0/1) para o destinatário até descanso legítimo.
 */
export function transferArmorChargeRecord(input: {
  readonly sourceLedger: ArmorDragonshapeDailyChargeLedger | null | undefined;
  readonly targetLedger: ArmorDragonshapeDailyChargeLedger | null | undefined;
  readonly instanceId: string;
}): {
  readonly sourceLedger: ArmorDragonshapeDailyChargeLedger;
  readonly targetLedger: ArmorDragonshapeDailyChargeLedger;
  readonly transferredRecord: ArmorDragonshapeDailyChargeRecord | null;
} {
  const src: Record<string, ArmorDragonshapeDailyChargeRecord> = { ...(input.sourceLedger ?? {}) };
  const dst: Record<string, ArmorDragonshapeDailyChargeRecord> = { ...(input.targetLedger ?? {}) };
  const existing = src[input.instanceId];

  if (!existing) {
    return {
      sourceLedger: Object.freeze(src),
      targetLedger: Object.freeze(dst),
      transferredRecord: null,
    };
  }

  delete src[input.instanceId];
  const moved: ArmorDragonshapeDailyChargeRecord = Object.freeze({
    ...existing,
    transferredWhileSpent: existing.usesSpentInCurrentDay > 0 ? true : existing.transferredWhileSpent,
  });
  dst[input.instanceId] = moved;

  return {
    sourceLedger: Object.freeze(src),
    targetLedger: Object.freeze(dst),
    transferredRecord: moved,
  };
}

/**
 * Sanitizador defensivo para reidratação de saves legados ou snapshots JSON persistidos.
 * Nunca lança erro em saves antigos sem o campo (degradação honesta para ledger vazio).
 */
export function sanitizeDragonshapeChargeLedger(raw: unknown): ArmorDragonshapeDailyChargeLedger {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return createEmptyDragonshapeChargeLedger();
  }
  const clean: Record<string, ArmorDragonshapeDailyChargeRecord> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!key.trim() || !value || typeof value !== "object") continue;
    const candidate = value as Record<string, unknown>;
    const instanceId = typeof candidate.instanceId === "string" ? candidate.instanceId.trim() : "";
    if (!instanceId || instanceId !== key) continue;
    if (!isArmorOfDragonshapeItemId(candidate.armorItemId)) continue;
    if (!isDragonshapeColor(candidate.color)) continue;
    if (candidate.armorItemId !== `armor-dragonshape-${candidate.color}`) continue;

    const spentRaw =
      typeof candidate.usesSpentInCurrentDay === "number" &&
      Number.isFinite(candidate.usesSpentInCurrentDay) &&
      candidate.usesSpentInCurrentDay >= 1
        ? 1
        : 0;

    const lastUsedContext =
      typeof candidate.lastUsedContext === "string" &&
      VALID_PERSISTENCE_CONTEXTS.has(candidate.lastUsedContext as DragonshapePersistenceContext)
        ? (candidate.lastUsedContext as DragonshapePersistenceContext)
        : null;

    clean[instanceId] = Object.freeze({
      version: 1,
      instanceId,
      armorItemId: candidate.armorItemId,
      color: candidate.color,
      usesPerDay: 1,
      usesSpentInCurrentDay: spentRaw,
      lastUsedRestEpoch:
        typeof candidate.lastUsedRestEpoch === "number" &&
        Number.isFinite(candidate.lastUsedRestEpoch)
          ? Math.max(0, Math.floor(candidate.lastUsedRestEpoch))
          : null,
      lastUsedDay:
        typeof candidate.lastUsedDay === "number" && Number.isFinite(candidate.lastUsedDay)
          ? Math.max(1, Math.floor(candidate.lastUsedDay))
          : null,
      lastUsedAtGameSeconds:
        typeof candidate.lastUsedAtGameSeconds === "number" &&
        Number.isFinite(candidate.lastUsedAtGameSeconds)
          ? Math.max(0, Math.floor(candidate.lastUsedAtGameSeconds))
          : null,
      lastUsedContext,
      lastActivationId:
        typeof candidate.lastActivationId === "string" && candidate.lastActivationId.trim()
          ? candidate.lastActivationId.trim()
          : null,
      lastIdempotencyKey:
        typeof candidate.lastIdempotencyKey === "string" && candidate.lastIdempotencyKey.trim()
          ? candidate.lastIdempotencyKey.trim()
          : null,
      transferredWhileSpent: Boolean(candidate.transferredWhileSpent),
    });
  }
  return Object.freeze(clean);
}
