import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { hydrateLegacyInventory } from "@/lib/data/compendium/adapters";
import { COMPENDIUM_RULES_VERSION } from "@/lib/data/compendium/legal";
import type { db } from "@/lib/db/client";
import { sanitizeDragonshapeChargeLedger } from "@/lib/rules/armor-dragonshape/charges";
import { getWildingClaspBindings } from "@/lib/rules/wild-shape-equipment";
import type { CharacterBuild } from "@/lib/rules/types";

export type EconomyLockTx = Pick<typeof db, "execute">;

export type EconomyLockTarget =
  | { kind: "global"; characterId: string }
  | { kind: "gm_campaign"; campaignId: string };

/**
 * Hierarquia global única de locks para eliminar deadlocks AB-BA entre
 * loja web, equipamento web, início de combate/sessão, aprovação/execução MCP
 * e revogação/estreitamento de consentimento ou grants:
 *
 *   Tier 1: `lockMcpPrincipalClientTx(userId, clientId)`
 *           (somente transações MCP de consentimento/grants/revogação/aprovação/execução;
 *            rotas web de loja/equipamento/combate e revogação de permissão pelo dono do herói
 *            NUNCA adquirem Tier 1).
 *   Tier 2: `lockEconomyTargetsTx(targets)` (chaves ordenadas lexicograficamente)
 *           - `global:<characterId>` (ficha global + início de arena/História Coop)
 *           - `gm_campaign:<campaignId>` (heróis, sessões, comandos de sessão, encontros e permissões de loja/grimório da campanha)
 *   Tier 3: `oauth_consent` (`FOR UPDATE` / `FOR SHARE`)
 *   Tier 4: `gm_copilot_grant` / `mcp_character_grant` / `mcp_campaign_hero_grant` (`FOR UPDATE`, ordenado por `id`)
 *   Tier 5: `gm_hero_shop_permission` / `gm_hero_grimoire_permission` (`FOR UPDATE` / `FOR SHARE`, ordenado por `id`)
 *   Tier 6: `mcp_shop_cart_quote` / `mcp_grimoire_quote` (`FOR UPDATE`, ordenado por `id`)
 *   Tier 7: `gm_session` (`FOR UPDATE`) -> `gm_encounter_run` (`FOR UPDATE`) -> `character` / `gm_hero` (`FOR UPDATE`, ordenado por `id`)
 *   Tier 8: `gm_event` / `gm_command` / `mcp_shop_idempotency` / `mcp_grimoire_idempotency` / `gm_artifact_instance` / auditoria
 *
 * Toda transação só pode avançar em ordem estritamente crescente de tier.
 */
const MCP_AUTH_LOCK_NS = "dvinte:mcp:auth:v1";
const ECONOMY_TARGET_LOCK_NS = "dvinte:econ:target:v1";

function serializeTargetKey(target: EconomyLockTarget): string {
  return target.kind === "global"
    ? `global:${target.characterId}`
    : `gm_campaign:${target.campaignId}`;
}

/** Tier 1: serializa operações MCP de consentimento, grants, revogação, aprovação e execução por `(userId, clientId)`. */
export async function lockMcpPrincipalClientTx(
  tx: EconomyLockTx,
  userId: string,
  clientId: string,
): Promise<void> {
  const key = `${userId}:${clientId}`;
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${MCP_AUTH_LOCK_NS}), hashtext(${key}))`,
  );
}

/** Tier 2: serializa operações econômicas, equipamento e início de combate/sessão em um ou mais alvos em ordem determinística. */
export async function lockEconomyTargetsTx(
  tx: EconomyLockTx,
  targets: readonly EconomyLockTarget[],
): Promise<void> {
  if (targets.length === 0) return;
  const sortedKeys = Array.from(new Set(targets.map(serializeTargetKey))).sort();
  for (const key of sortedKeys) {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${ECONOMY_TARGET_LOCK_NS}), hashtext(${key}))`,
    );
  }
}

export async function lockGlobalCharacterTx(
  tx: EconomyLockTx,
  characterId: string,
): Promise<void> {
  await lockEconomyTargetsTx(tx, [{ kind: "global", characterId }]);
}

export async function lockGmCampaignEconomyTx(
  tx: EconomyLockTx,
  campaignId: string,
): Promise<void> {
  await lockEconomyTargetsTx(tx, [{ kind: "gm_campaign", campaignId }]);
}

function stableJson(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJson(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJson(obj[k])}`).join(",")}}`;
}

/**
 * Calcula um fingerprint SHA-256 determinístico do estado econômico INTEGRAL da ficha:
 * saldo, revisões (shopRevision + heroRevision), equipamento em todos os slots,
 * itens sem espaço corporal, mochila e todas as instâncias de inventário (incluindo
 * cargas, identificação, composição e metadados resolvidos).
 *
 * Qualquer alteração econômica ou de equipamento (via MCP ou via rotas web/combate)
 * altera este hash mesmo que os preços de catálogo não mudem.
 */
export function computeCharacterEconomicStateHash(
  build: CharacterBuild,
  options?: { heroRevision?: number | null },
): string {
  const instances = build.inventoryInstances
    ? build.inventoryInstances
    : hydrateLegacyInventory(build, build.rulesVersion ?? COMPENDIUM_RULES_VERSION);

  const canonicalGear: Record<string, string | null> = {};
  if (build.gear) {
    for (const k of Object.keys(build.gear).sort()) {
      const v = build.gear[k as keyof typeof build.gear];
      if (v) canonicalGear[k] = v;
    }
  }

  const canonicalInstances = instances.map((inst) => ({
    instanceId: inst.instanceId,
    itemId: inst.itemId,
    quantity: inst.quantity,
    charges: inst.charges ?? null,
    maxCharges: inst.maxCharges ?? null,
    boundSlot: inst.boundSlot ?? null,
    identified: inst.identified !== false,
    paidCp: inst.paidCp ?? null,
    origin: inst.origin ?? null,
    composition: inst.composition ?? null,
    resolved: inst.resolved
      ? {
          baseId: inst.resolved.baseId ?? null,
          namePt: inst.resolved.namePt,
          priceCp: inst.resolved.priceCp,
          slot: inst.resolved.slot ?? null,
          support: inst.resolved.support,
          tradeGood: Boolean(inst.resolved.tradeGood),
          magical: Boolean(inst.resolved.magical),
        }
      : null,
    artifactMeta:
      "artifactMeta" in inst
        ? (inst as { artifactMeta?: unknown }).artifactMeta ?? null
        : null,
  }));

  const payload = {
    ownerId: build.ownerId ?? null,
    heroRevision: options?.heroRevision ?? null,
    shopRevision: build.shopRevision ?? 0,
    goldCp: build.goldCp ?? 0,
    weaponId: build.weaponId ?? null,
    secondaryWeaponId: build.secondaryWeaponId ?? null,
    armorId: build.armorId ?? null,
    shieldId: build.shieldId ?? null,
    gear: canonicalGear,
    slotlessGear: [...(build.slotlessGear ?? [])],
    bag: [...(build.bag ?? [])],
    inventoryInstances: canonicalInstances,
    ...(getWildingClaspBindings(build).length ? {
      wildingClaspBindings: getWildingClaspBindings(build)
        .map((binding) => ({
          claspInstanceId: binding.claspInstanceId, targetInstanceId: binding.targetInstanceId, targetSlot: binding.targetSlot ?? null,
        }))
        .sort((a, b) => a.claspInstanceId.localeCompare(b.claspInstanceId)),
    } : {}),
    ...(Object.keys(sanitizeDragonshapeChargeLedger(build.armorDragonshapeCharges)).length > 0
      ? {
          armorDragonshapeCharges: sanitizeDragonshapeChargeLedger(
            build.armorDragonshapeCharges,
          ),
        }
      : {}),
  };

  return createHash("sha256").update(stableJson(payload)).digest("hex");
}
