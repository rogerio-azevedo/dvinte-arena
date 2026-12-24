import { z } from "zod";
import { COMPENDIUM_RULES_VERSION } from "@/lib/data/compendium/legal";
import {
  BodySlotSchema,
  TypedBonusSchema,
  type BodySlot,
  type CompendiumEntry,
  type InventoryItemInstance,
  type ResolvedInstanceSnapshot,
  type TypedBonus,
} from "@/lib/data/compendium/schema";
import { equipItem, unequipItem } from "@/lib/game/inventory";
import type { CharacterBuild, CombatantArtifactPowerSnapshot, EquipSlot, GearKey } from "@/lib/rules/types";
import { snapshotFromCompendiumEntryForLoot } from "./loot";

export const GM_ARTIFACT_SCHEMA_VERSION = 1 as const;
export const ARTIFACT_POWER_CONTRACT_VERSION = 1 as const;
export const ARTIFACT_ITEM_PREFIX = "artifact:" as const;

export const artifactCategorySchema = z.enum([
  "shield",
  "weapon",
  "armor",
  "wondrous",
  "orb",
  "staff",
  "ring",
  "relic",
]);
export type GmArtifactCategory = z.infer<typeof artifactCategorySchema>;

export const artifactStateSchema = z.enum(["draft", "active", "retired"]);
export type GmArtifactState = z.infer<typeof artifactStateSchema>;

export const artifactVisibilitySchema = z.enum(["gm-secret", "holder-only", "public"]);
export type GmArtifactVisibility = z.infer<typeof artifactVisibilitySchema>;

export const artifactPowerVisibilitySchema = z.enum(["public", "gm-secret"]);
export type GmArtifactPowerVisibility = z.infer<typeof artifactPowerVisibilitySchema>;

export const artifactActivationSchema = z.enum([
  "standard",
  "move",
  "swift",
  "free",
  "reaction",
  "passive",
  "narrative",
]);
export type GmArtifactActivation = z.infer<typeof artifactActivationSchema>;

export const artifactRechargeSchema = z.enum(["long-rest", "encounter", "manual"]);
export type GmArtifactRecharge = z.infer<typeof artifactRechargeSchema>;

export const artifactUseLimitSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("unlimited") }),
  z.object({
    kind: z.literal("per-recharge"),
    maxUses: z.number().int().min(1).max(99),
    recharge: artifactRechargeSchema.default("long-rest"),
  }),
]);
export type GmArtifactUseLimit = z.infer<typeof artifactUseLimitSchema>;

export const artifactPowerConditionsSchema = z.object({
  requireEquipped: z.boolean().default(true),
  disableWhenMelded: z.boolean().default(true),
  requireIdentified: z.boolean().default(true),
});
export type GmArtifactPowerConditions = z.infer<typeof artifactPowerConditionsSchema>;

const artifactPowerBaseSchema = z.object({
  id: z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9:_-]+$/),
  contractVersion: z.literal(ARTIFACT_POWER_CONTRACT_VERSION).default(ARTIFACT_POWER_CONTRACT_VERSION),
  name: z.string().trim().min(2).max(100),
  labelPt: z.string().trim().max(120).optional(),
  tooltipPt: z.string().trim().max(260).optional(),
  descriptionPublic: z.string().trim().max(2000).default(""),
  notesGm: z.string().max(4000).optional(),
  visibility: artifactPowerVisibilitySchema.default("public"),
  activation: artifactActivationSchema.default("standard"),
  useLimit: artifactUseLimitSchema.default({
    kind: "per-recharge",
    maxUses: 3,
    recharge: "long-rest",
  }),
  conditions: artifactPowerConditionsSchema.default({
    requireEquipped: true,
    disableWhenMelded: true,
    requireIdentified: true,
  }),
  homebrew: z.boolean().default(true),
});

export const substitutePreparedSpellPayloadSchema = z.object({
  allowedSpellListId: z.enum(["cleric", "druid", "wizard", "paladin", "ranger"]).default("cleric"),
  circleRule: z.enum(["same-or-lower", "same-only"]).default("same-or-lower"),
  allowDomainSlot: z.boolean().default(false),
  enforceAlignmentDescriptor: z.boolean().default(true),
  enforceAbilityMinimum: z.boolean().default(true),
});
export type SubstitutePreparedSpellPayload = z.infer<typeof substitutePreparedSpellPayloadSchema>;

export const narrativeRevelationPayloadSchema = z.object({
  revelationTheme: z.string().trim().max(120).optional(),
  allowPlayerRequest: z.boolean().default(false),
});
export type NarrativeRevelationPayload = z.infer<typeof narrativeRevelationPayloadSchema>;

export const gmAdjudicatedPayloadSchema = z.object({
  ruleSummaryPt: z.string().trim().min(1).max(1500),
  rollExpr: z
    .string()
    .trim()
    .regex(/^\d{1,2}d\d{1,3}([+-]\d{1,3})?$/i, "Use notação de dados válida, como 2d6 ou 1d20+5.")
    .optional(),
  allowPlayerTrigger: z.boolean().default(false),
});
export type GmAdjudicatedPayload = z.infer<typeof gmAdjudicatedPayloadSchema>;

export const artifactPowerSchema = z.discriminatedUnion("kind", [
  artifactPowerBaseSchema.extend({
    kind: z.literal("substitute-prepared-spell"),
    mode: z.literal("executable").default("executable"),
    payload: substitutePreparedSpellPayloadSchema,
  }),
  artifactPowerBaseSchema.extend({
    kind: z.literal("narrative-revelation"),
    mode: z.literal("gm-adjudicated").default("gm-adjudicated"),
    payload: narrativeRevelationPayloadSchema,
  }),
  artifactPowerBaseSchema.extend({
    kind: z.literal("gm-adjudicated"),
    mode: z.literal("gm-adjudicated").default("gm-adjudicated"),
    payload: gmAdjudicatedPayloadSchema,
  }),
]);
export type GmArtifactPower = z.infer<typeof artifactPowerSchema>;

export const artifactEquipmentBaseSchema = z.object({
  baseItemId: z.string().trim().min(1).max(120).optional(),
  slot: BodySlotSchema.default("slotless"),
  bonuses: z.array(TypedBonusSchema).max(12).default([]),
});
export type GmArtifactEquipmentBase = z.infer<typeof artifactEquipmentBaseSchema>;

export const artifactHolderKindSchema = z.enum([
  "vault",
  "hero",
  "roster",
  "npc",
  "lost",
  "destroyed",
]);
export type GmArtifactHolderKind = z.infer<typeof artifactHolderKindSchema>;

export const artifactEquipStateSchema = z.enum(["equipped", "carried", "stored"]);
export type GmArtifactEquipState = z.infer<typeof artifactEquipStateSchema>;

export const artifactCustodyActionSchema = z.enum([
  "created",
  "updated",
  "published",
  "retired",
  "instantiated",
  "transferred",
  "claimed_from_roster",
  "equip_changed",
  "identified",
  "power_activated",
  "recharged",
  "revelation_drafted",
  "revelation_published",
  "revelation_revoked",
  "revoked",
  "destroyed",
]);
export type GmArtifactCustodyAction = z.infer<typeof artifactCustodyActionSchema>;

export interface GmArtifactPowerChargeEntry {
  remaining: number | null;
  max: number | null;
  recharge: GmArtifactRecharge | null;
  lastUsedAt?: string;
}

export type GmArtifactPowerCharges = Record<string, GmArtifactPowerChargeEntry>;

export interface GmArtifactDefinition {
  id: string;
  campaignId: string;
  createdBy: string;
  name: string;
  category: GmArtifactCategory;
  equipmentBase: GmArtifactEquipmentBase | null;
  descriptionPublic: string;
  notesGm?: string;
  artAssetId: string | null;
  uniqueInCampaign: boolean;
  visibility: GmArtifactVisibility;
  state: GmArtifactState;
  powers: GmArtifactPower[];
  homebrew: boolean;
  revision: number;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GmArtifactInstance {
  id: string;
  campaignId: string;
  definitionId: string;
  definitionRevision: number;
  uniqueEnforced: boolean;
  holderKind: GmArtifactHolderKind;
  holderId: string | null;
  holderLabel?: string;
  equipState: GmArtifactEquipState;
  identified: boolean;
  powerCharges: GmArtifactPowerCharges;
  restEpoch: number;
  provenance: string;
  notesGm?: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface GmArtifactCustodyEntry {
  id: string;
  campaignId: string;
  definitionId: string;
  instanceId: string | null;
  sessionId: string | null;
  actorUserId: string;
  action: GmArtifactCustodyAction;
  fromHolderKind: GmArtifactHolderKind | null;
  fromHolderId: string | null;
  toHolderKind: GmArtifactHolderKind | null;
  toHolderId: string | null;
  summary: string;
  payload: Record<string, unknown> | null;
  createdAt: string;
}

export type GmArtifactRevelationStatus = "draft" | "revealed" | "revoked";

export interface GmArtifactRevelation {
  id: string;
  campaignId: string;
  instanceId: string;
  powerId: string;
  createdBy: string;
  title: string;
  draftText: string;
  draftAssetId: string | null;
  status: GmArtifactRevelationStatus;
  publishedTitle: string | null;
  publishedText: string | null;
  publishedAssetId: string | null;
  audienceUserIds: string[];
  revokedUserIds: string[];
  revealedAt: string | null;
  revealedSessionId: string | null;
  revokedAt: string | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Visão estritamente filtrada por allowlist de um artefato possuído pelo próprio jogador.
 * Nunca contém notesGm, poderes gm-secret, histórico de custódia nem portadores de outros itens.
 */
export interface PlayerOwnedArtifactPowerView {
  id: string;
  kind: GmArtifactPower["kind"];
  mode: GmArtifactPower["mode"];
  name: string;
  labelPt?: string;
  tooltipPt?: string;
  descriptionPublic: string;
  activation: GmArtifactActivation;
  remainingUses: number | null;
  maxUses: number | null;
  recharge: GmArtifactRecharge | null;
  conditions: GmArtifactPowerConditions;
  homebrew: boolean;
  substituteConfig?: SubstitutePreparedSpellPayload;
  adjudicatedConfig?: {
    ruleSummaryPt: string;
    rollExpr?: string;
    allowPlayerTrigger: boolean;
  };
  revelationTheme?: string;
}

export interface PlayerOwnedArtifactView {
  instanceId: string;
  definitionId: string;
  definitionRevision: number;
  inventoryItemId: string;
  name: string;
  category: GmArtifactCategory;
  slot: BodySlot;
  baseItemId?: string;
  descriptionPublic: string;
  artAssetId: string | null;
  equipState: GmArtifactEquipState;
  identified: boolean;
  homebrew: boolean;
  revision: number;
  powers: PlayerOwnedArtifactPowerView[];
}

/**
 * Artefato apenas revelado narrativamente ao jogador (sem posse):
 * nunca expõe holderKind, holderId, cargas, notas do mestre ou poderes secretos.
 */
export interface PlayerRevealedArtifactLoreView {
  definitionId: string;
  name: string;
  category: GmArtifactCategory;
  descriptionPublic: string;
  artAssetId: string | null;
  homebrew: boolean;
  publicPowerSummaries: Array<{ id: string; name: string; descriptionPublic: string }>;
}

export interface PlayerArtifactRevelationView {
  id: string;
  instanceId: string;
  artifactName: string;
  powerId: string;
  title: string;
  text: string;
  assetId: string | null;
  revealedAt: string;
}

export interface GmArtifactsVaultPayload {
  viewerRole: "gm";
  artifactsEnabled: boolean;
  definitions: GmArtifactDefinition[];
  instances: GmArtifactInstance[];
  custodyLog: GmArtifactCustodyEntry[];
  revelations: GmArtifactRevelation[];
  holders: {
    heroes: Array<{ id: string; userId: string; name: string; alias: string; classId: string; level: number }>;
    roster: Array<{ id: string; name: string; playerLabel: string; classId: string; level: number }>;
    npcs: Array<{ id: string; name: string; titleRole: string; creatureId: string | null }>;
  };
  members: Array<{ userId: string; alias: string; role: "gm" | "player" }>;
  imageAssets: Array<{ id: string; filename: string; kind: string }>;
}

export interface PlayerArtifactsPayload {
  viewerRole: "player";
  artifactsEnabled: boolean;
  ownedArtifacts: PlayerOwnedArtifactView[];
  revealedLore: PlayerRevealedArtifactLoreView[];
  revelations: PlayerArtifactRevelationView[];
}

// =========================================================================
// Zod Input Schemas (APIs)
// =========================================================================

export const artifactDefinitionCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  category: artifactCategorySchema.default("relic"),
  equipmentBase: artifactEquipmentBaseSchema.nullable().optional(),
  descriptionPublic: z.string().trim().max(4000).default(""),
  notesGm: z.string().max(6000).optional(),
  artAssetId: z.uuid().nullable().optional(),
  uniqueInCampaign: z.boolean().default(true),
  visibility: artifactVisibilitySchema.default("holder-only"),
  state: artifactStateSchema.default("draft"),
  powers: z.array(artifactPowerSchema).max(12).default([]),
  homebrew: z.boolean().default(true),
  initialInstance: z
    .object({
      holderKind: artifactHolderKindSchema.default("vault"),
      holderId: z.string().trim().min(1).max(100).nullable().optional(),
      equipState: artifactEquipStateSchema.optional(),
      identified: z.boolean().default(true),
      provenance: z.string().trim().max(500).default(""),
    })
    .optional(),
});
export type ArtifactDefinitionCreateInput = z.infer<typeof artifactDefinitionCreateSchema>;

export const artifactDefinitionPatchSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  category: artifactCategorySchema.optional(),
  equipmentBase: artifactEquipmentBaseSchema.nullable().optional(),
  descriptionPublic: z.string().trim().max(4000).optional(),
  notesGm: z.string().max(6000).nullable().optional(),
  artAssetId: z.uuid().nullable().optional(),
  uniqueInCampaign: z.boolean().optional(),
  visibility: artifactVisibilitySchema.optional(),
  state: artifactStateSchema.optional(),
  powers: z.array(artifactPowerSchema).max(12).optional(),
  homebrew: z.boolean().optional(),
  archive: z.boolean().optional(),
  expectedRevision: z.number().int().min(1).optional(),
});
export type ArtifactDefinitionPatchInput = z.infer<typeof artifactDefinitionPatchSchema>;

export const artifactInstanceCreateSchema = z.object({
  holderKind: artifactHolderKindSchema.default("vault"),
  holderId: z.string().trim().min(1).max(100).nullable().optional(),
  equipState: artifactEquipStateSchema.optional(),
  identified: z.boolean().default(true),
  provenance: z.string().trim().max(500).default(""),
  notesGm: z.string().max(2000).optional(),
});
export type ArtifactInstanceCreateInput = z.infer<typeof artifactInstanceCreateSchema>;

export const artifactTransferSchema = z.object({
  toHolderKind: artifactHolderKindSchema,
  toHolderId: z.string().trim().min(1).max(100).nullable().optional(),
  equipState: artifactEquipStateSchema.optional(),
  identified: z.boolean().optional(),
  reason: z.string().trim().max(400).default(""),
  expectedRevision: z.number().int().min(1).optional(),
});
export type ArtifactTransferInput = z.infer<typeof artifactTransferSchema>;

export const artifactInstancePatchSchema = z.object({
  equipState: artifactEquipStateSchema.optional(),
  identified: z.boolean().optional(),
  provenance: z.string().trim().max(500).optional(),
  notesGm: z.string().max(2000).nullable().optional(),
  rechargePowerId: z.string().trim().min(1).max(80).optional(),
  rechargeAll: z.boolean().optional(),
  expectedRevision: z.number().int().min(1).optional(),
});
export type ArtifactInstancePatchInput = z.infer<typeof artifactInstancePatchSchema>;

export const artifactRevelationCommandSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("upsert_draft"),
    revelationId: z.uuid().optional(),
    powerId: z.string().trim().min(1).max(80),
    title: z.string().trim().min(2).max(140),
    draftText: z.string().trim().min(1).max(6000),
    draftAssetId: z.uuid().nullable().optional(),
    audienceUserIds: z.array(z.string().min(1)).max(16).default([]),
    expectedRevision: z.number().int().min(1).optional(),
  }),
  z.object({
    action: z.literal("publish"),
    revelationId: z.uuid(),
    audienceUserIds: z.array(z.string().min(1)).min(1).max(16),
    sessionId: z.uuid().optional(),
    expectedRevision: z.number().int().min(1).optional(),
  }),
  z.object({
    action: z.literal("revoke"),
    revelationId: z.uuid(),
    userIds: z.array(z.string().min(1)).max(16).optional(),
    expectedRevision: z.number().int().min(1).optional(),
  }),
]);
export type ArtifactRevelationCommandInput = z.infer<typeof artifactRevelationCommandSchema>;

export const artifactSubstitutionPreviewSchema = z.object({
  powerId: z.string().trim().min(1).max(80),
  sacrificedEntryId: z.string().trim().min(1).max(180).optional(),
  targetSpellId: z.string().trim().min(1).max(120).optional(),
  sessionId: z.uuid().optional(),
  search: z.string().trim().max(80).optional(),
  maxCircle: z.number().int().min(0).max(9).optional(),
});
export type ArtifactSubstitutionPreviewInput = z.infer<typeof artifactSubstitutionPreviewSchema>;

// =========================================================================
// Helpers: Power Charges, Inventory Linking, & Strict Player Projections
// =========================================================================

export function artifactInventoryItemId(instanceId: string): string {
  return `${ARTIFACT_ITEM_PREFIX}${instanceId}`;
}

export function isCampaignArtifactItemId(itemId: string | null | undefined): boolean {
  return Boolean(itemId && itemId.startsWith(ARTIFACT_ITEM_PREFIX));
}

export function isCampaignArtifactInstance(
  inst: Pick<InventoryItemInstance, "itemId" | "campaignArtifact"> | null | undefined,
): boolean {
  if (!inst) return false;
  return Boolean(inst.campaignArtifact) || isCampaignArtifactItemId(inst.itemId);
}

export function initialPowerChargesForPowers(
  powers: readonly GmArtifactPower[],
): GmArtifactPowerCharges {
  const charges: GmArtifactPowerCharges = {};
  for (const power of powers) {
    if (power.useLimit.kind === "unlimited") {
      charges[power.id] = { remaining: null, max: null, recharge: null };
    } else {
      charges[power.id] = {
        remaining: power.useLimit.maxUses,
        max: power.useLimit.maxUses,
        recharge: power.useLimit.recharge,
      };
    }
  }
  return charges;
}

export function syncPowerChargesWithDefinition(
  existing: GmArtifactPowerCharges,
  powers: readonly GmArtifactPower[],
): GmArtifactPowerCharges {
  const next: GmArtifactPowerCharges = {};
  for (const power of powers) {
    const prev = existing[power.id];
    if (power.useLimit.kind === "unlimited") {
      next[power.id] = {
        remaining: null,
        max: null,
        recharge: null,
        ...(prev?.lastUsedAt ? { lastUsedAt: prev.lastUsedAt } : {}),
      };
    } else {
      const max = power.useLimit.maxUses;
      const remaining =
        prev && prev.remaining !== null
          ? Math.max(0, Math.min(max, prev.remaining))
          : max;
      next[power.id] = {
        remaining,
        max,
        recharge: power.useLimit.recharge,
        ...(prev?.lastUsedAt ? { lastUsedAt: prev.lastUsedAt } : {}),
      };
    }
  }
  return next;
}

export function rechargePowerCharges(
  existing: GmArtifactPowerCharges,
  powers: readonly GmArtifactPower[],
  trigger: GmArtifactRecharge | "all",
  onlyPowerId?: string,
): { charges: GmArtifactPowerCharges; rechargedPowerIds: string[] } {
  const next = syncPowerChargesWithDefinition(existing, powers);
  const rechargedPowerIds: string[] = [];
  for (const power of powers) {
    if (onlyPowerId && power.id !== onlyPowerId) continue;
    if (power.useLimit.kind !== "per-recharge") continue;
    if (trigger !== "all" && power.useLimit.recharge !== trigger) continue;
    const current = next[power.id];
    if (!current || current.remaining !== power.useLimit.maxUses) {
      rechargedPowerIds.push(power.id);
    }
    next[power.id] = {
      remaining: power.useLimit.maxUses,
      max: power.useLimit.maxUses,
      recharge: power.useLimit.recharge,
      ...(current?.lastUsedAt ? { lastUsedAt: current.lastUsedAt } : {}),
    };
  }
  return { charges: next, rechargedPowerIds };
}

export function defaultSlotForCategory(category: GmArtifactCategory): BodySlot {
  switch (category) {
    case "shield":
      return "shield";
    case "weapon":
    case "staff":
      return "weapon";
    case "armor":
      return "armor";
    case "ring":
      return "ring";
    case "orb":
    case "relic":
    case "wondrous":
    default:
      return "slotless";
  }
}

export function isEquippableArtifactSlot(slot: BodySlot): boolean {
  return slot !== "slotless" && slot !== "goods" && slot !== "consumable";
}

function mergeTypedBonuses(base: readonly TypedBonus[], extra: readonly TypedBonus[]): TypedBonus[] {
  return [...base, ...extra];
}

export function buildArtifactInventoryInstance(input: {
  definition: Pick<
    GmArtifactDefinition,
    "id" | "campaignId" | "name" | "category" | "equipmentBase" | "descriptionPublic" | "homebrew" | "revision"
  >;
  instance: Pick<GmArtifactInstance, "id" | "identified" | "equipState" | "powerCharges">;
  baseCompendiumEntry?: CompendiumEntry | null;
  rulesVersion?: string;
}): InventoryItemInstance {
  const { definition, instance, baseCompendiumEntry } = input;
  const itemId = artifactInventoryItemId(instance.id);
  const slot: BodySlot = definition.equipmentBase?.slot ?? defaultSlotForCategory(definition.category);
  const baseLoot = baseCompendiumEntry
    ? snapshotFromCompendiumEntryForLoot(baseCompendiumEntry)
    : null;
  const customBonuses = definition.equipmentBase?.bonuses ?? [];
  const mergedBonuses = mergeTypedBonuses(baseLoot?.snapshot.bonuses ?? [], customBonuses);

  const summaryPt =
    definition.descriptionPublic.trim().slice(0, 220) ||
    baseLoot?.snapshot.summaryPt ||
    "Artefato único da campanha.";

  const resolved: ResolvedInstanceSnapshot = {
    namePt: definition.name,
    slot: baseLoot?.snapshot.slot ?? slot,
    summaryPt,
    magical: true,
    // Artefatos únicos nunca têm preço de loja para evitar venda automática
    priceCp: null,
    weightLb: baseLoot?.snapshot.weightLb ?? null,
    support: "automated",
    bonuses: mergedBonuses,
    ...(baseLoot?.snapshot.baseId
      ? { baseId: baseLoot.snapshot.baseId }
      : definition.equipmentBase?.baseItemId
        ? { baseId: definition.equipmentBase.baseItemId }
        : {}),
    ...(baseLoot?.snapshot.twoHanded !== undefined ? { twoHanded: baseLoot.snapshot.twoHanded } : {}),
    ...(baseLoot?.snapshot.proficiency ? { proficiency: baseLoot.snapshot.proficiency } : {}),
    ...(baseLoot?.snapshot.armorKind ? { armorKind: baseLoot.snapshot.armorKind } : {}),
    ...(baseLoot?.snapshot.weaponStats ? { weaponStats: { ...baseLoot.snapshot.weaponStats } } : {}),
    ...(baseLoot?.snapshot.armorStats ? { armorStats: { ...baseLoot.snapshot.armorStats } } : {}),
    consumable: false,
  };

  // Mostra as cargas do primeiro poder limitado no badge do inventário, se houver
  const primaryLimitedCharge = Object.values(instance.powerCharges).find(
    (c) => c.max !== null && c.remaining !== null,
  );

  return {
    instanceId: itemId,
    itemId,
    quantity: 1,
    ...(primaryLimitedCharge && primaryLimitedCharge.max !== null && primaryLimitedCharge.remaining !== null
      ? { charges: primaryLimitedCharge.remaining, maxCharges: primaryLimitedCharge.max }
      : {}),
    identified: instance.identified,
    origin: "gm",
    campaignId: definition.campaignId,
    rulesVersion: input.rulesVersion ?? COMPENDIUM_RULES_VERSION,
    resolved,
    campaignArtifact: {
      artifactInstanceId: instance.id,
      definitionId: definition.id,
      definitionRevision: definition.revision,
      campaignId: definition.campaignId,
      category: definition.category,
      homebrew: definition.homebrew,
    },
  };
}

const GEAR_KEYS: readonly GearKey[] = [
  "head",
  "eyes",
  "neck",
  "shoulders",
  "body",
  "torso",
  "arms",
  "hands",
  "ring1",
  "ring2",
  "waist",
  "feet",
];

function findBoundSlotInBuild(build: CharacterBuild, itemId: string): EquipSlot | null {
  if (build.weaponId === itemId) return "weapon";
  if (build.secondaryWeaponId === itemId) return "weapon2";
  if (build.armorId === itemId) return "armor";
  if (build.shieldId === itemId) return "shield";
  for (const key of GEAR_KEYS) {
    if (build.gear?.[key] === itemId) return key;
  }
  return null;
}

/**
 * Remove completamente a referência de um artefato do build (mochila, slots equipados e inventoryInstances).
 * Se era a arma principal equipada, restaura a arma secundária ou uma arma da mochila (ou "dagger" como fallback seguro).
 */
export function detachArtifactFromBuild(
  build: CharacterBuild,
  artifactInstanceId: string,
): CharacterBuild {
  const itemId = artifactInventoryItemId(artifactInstanceId);
  const next: CharacterBuild = structuredClone(build);
  next.bag = (next.bag ?? []).filter((id) => id !== itemId);
  next.inventoryInstances = (next.inventoryInstances ?? []).filter(
    (inst) =>
      inst.itemId !== itemId &&
      inst.instanceId !== itemId &&
      inst.campaignArtifact?.artifactInstanceId !== artifactInstanceId,
  );

  if (next.shieldId === itemId) next.shieldId = null;
  if (next.armorId === itemId) next.armorId = null;
  if (next.secondaryWeaponId === itemId) next.secondaryWeaponId = null;
  if (next.gear) {
    for (const key of GEAR_KEYS) {
      if (next.gear[key] === itemId) {
        delete next.gear[key];
      }
    }
  }
  if (next.weaponId === itemId) {
    if (next.secondaryWeaponId && !isCampaignArtifactItemId(next.secondaryWeaponId)) {
      next.weaponId = next.secondaryWeaponId;
      next.secondaryWeaponId = null;
    } else {
      next.weaponId = "dagger";
    }
  }
  return next;
}

/**
 * Projeta/sincroniza uma instância de artefato de campanha no inventário do portador sem duplicar entradas.
 * Se desiredEquipState === "equipped" e o slot for equipável, tenta equipar via `equipItem` oficial.
 */
export function attachArtifactToBuild(input: {
  build: CharacterBuild;
  inventoryInstance: InventoryItemInstance;
  desiredEquipState: GmArtifactEquipState;
}): { build: CharacterBuild; actualEquipState: GmArtifactEquipState; equipWarning?: string } {
  const { inventoryInstance, desiredEquipState } = input;
  const artifactInstanceId = inventoryInstance.campaignArtifact?.artifactInstanceId;
  const itemId = inventoryInstance.itemId;

  const existingSlot = findBoundSlotInBuild(input.build, itemId);
  const next: CharacterBuild = structuredClone(input.build);
  next.bag = [...(next.bag ?? [])];
  next.inventoryInstances = [...(next.inventoryInstances ?? [])];

  // Atualiza ou insere a instância única sem duplicar
  const existingIdx = next.inventoryInstances.findIndex(
    (inst) =>
      inst.itemId === itemId ||
      inst.instanceId === itemId ||
      (artifactInstanceId && inst.campaignArtifact?.artifactInstanceId === artifactInstanceId),
  );
  const updatedInst: InventoryItemInstance = {
    ...inventoryInstance,
    ...(existingSlot ? { boundSlot: existingSlot } : {}),
  };
  if (existingIdx >= 0) {
    next.inventoryInstances[existingIdx] = updatedInst;
  } else {
    next.inventoryInstances.push(updatedInst);
  }

  // Garante presença exatamente única (ou equipado OU na mochila)
  if (!existingSlot && !next.bag.includes(itemId)) {
    next.bag.push(itemId);
  }
  if (existingSlot) {
    next.bag = next.bag.filter((id) => id !== itemId);
  }

  const slot = inventoryInstance.resolved?.slot ?? "slotless";
  const equippable = isEquippableArtifactSlot(slot);

  if (desiredEquipState === "equipped" && equippable) {
    if (existingSlot) {
      return { build: next, actualEquipState: "equipped" };
    }
    const equipped = equipItem(next, itemId);
    if (equipped.ok) {
      return { build: equipped.build, actualEquipState: "equipped" };
    }
    return {
      build: next,
      actualEquipState: "carried",
      equipWarning: equipped.error,
    };
  }

  if (desiredEquipState !== "equipped" && existingSlot) {
    if (existingSlot === "weapon") {
      // Arma principal não pode ficar vazia: guarda ou substitui se houver reserva
      if (next.secondaryWeaponId) {
        const swap = equipItem(
          { ...next, bag: [...next.bag, next.secondaryWeaponId], secondaryWeaponId: null },
          next.secondaryWeaponId,
          "weapon",
        );
        if (swap.ok) {
          return { build: swap.build, actualEquipState: desiredEquipState };
        }
      }
      return {
        build: next,
        actualEquipState: "equipped",
        equipWarning: "Equipe outra arma antes de guardar o artefato da mão principal.",
      };
    }
    const unequipped = unequipItem(next, existingSlot);
    if (unequipped.ok) {
      return { build: unequipped.build, actualEquipState: desiredEquipState };
    }
  }

  // Atualiza boundSlot se já está na mochila
  next.bag = next.bag.filter((id, idx) => id !== itemId || next.bag!.indexOf(id) === idx);
  return {
    build: next,
    actualEquipState: existingSlot ? "equipped" : desiredEquipState === "equipped" ? "carried" : desiredEquipState,
  };
}

/**
 * Remove TODOS os artefatos de campanha de um `CharacterBuild` antes de qualquer persistência
 * na tabela global `character` (garantindo que Arena e Modo História jamais recebam artefatos de campanha).
 */
export function stripCampaignArtifactsFromBuild(build: CharacterBuild): CharacterBuild {
  const artifactIds = new Set<string>();
  for (const inst of build.inventoryInstances ?? []) {
    if (isCampaignArtifactInstance(inst)) {
      artifactIds.add(inst.campaignArtifact?.artifactInstanceId ?? inst.itemId.replace(ARTIFACT_ITEM_PREFIX, ""));
    }
  }
  for (const id of [
    ...(build.bag ?? []),
    build.weaponId,
    build.secondaryWeaponId,
    build.armorId,
    build.shieldId,
    ...Object.values(build.gear ?? {}),
  ]) {
    if (isCampaignArtifactItemId(id)) {
      artifactIds.add(id!.replace(ARTIFACT_ITEM_PREFIX, ""));
    }
  }
  let clean = structuredClone(build);
  for (const id of artifactIds) {
    clean = detachArtifactFromBuild(clean, id);
  }
  // Limpa resíduos extras caso haja itemId com prefixo
  clean.bag = (clean.bag ?? []).filter((id) => !isCampaignArtifactItemId(id));
  clean.inventoryInstances = (clean.inventoryInstances ?? []).filter(
    (inst) => !isCampaignArtifactInstance(inst),
  );
  return clean;
}

export function resolveArtifactEquipStateFromBuild(
  build: CharacterBuild,
  artifactInstanceId: string,
  fallback: GmArtifactEquipState,
): GmArtifactEquipState {
  const itemId = artifactInventoryItemId(artifactInstanceId);
  if (findBoundSlotInBuild(build, itemId)) return "equipped";
  if ((build.bag ?? []).includes(itemId)) {
    return fallback === "stored" ? "stored" : "carried";
  }
  return fallback;
}

export function buildCombatantArtifactPowers(
  definitionsById: ReadonlyMap<string, GmArtifactDefinition>,
  instances: readonly GmArtifactInstance[],
): CombatantArtifactPowerSnapshot[] {
  const snapshots: CombatantArtifactPowerSnapshot[] = [];
  for (const inst of instances) {
    if (inst.holderKind === "lost" || inst.holderKind === "destroyed") continue;
    const def = definitionsById.get(inst.definitionId);
    if (!def || def.state !== "active" || def.archivedAt) continue;
    const charges = syncPowerChargesWithDefinition(inst.powerCharges, def.powers);
    for (const power of def.powers) {
      const charge = charges[power.id];
      snapshots.push({
        instanceId: inst.id,
        definitionId: def.id,
        definitionRevision: def.revision,
        artifactName: inst.identified ? def.name : "Artefato não identificado",
        powerId: power.id,
        powerName: power.name,
        kind: power.kind,
        mode: power.mode,
        activation: power.activation,
        equipState: inst.equipState,
        identified: inst.identified,
        requireEquipped: power.conditions.requireEquipped,
        disableWhenMelded: power.conditions.disableWhenMelded,
        requireIdentified: power.conditions.requireIdentified,
        remainingUses: charge ? charge.remaining : null,
        maxUses: charge ? charge.max : null,
        recharge: charge ? charge.recharge : null,
        homebrew: power.homebrew,
        descriptionPublic: power.descriptionPublic,
        ...(power.visibility === "gm-secret" ? { secret: true } : {}),
        ...(power.kind === "substitute-prepared-spell" ? { substituteConfig: { ...power.payload } } : {}),
        ...(power.kind === "gm-adjudicated" ? { adjudicatedConfig: { ...power.payload } } : {}),
      });
    }
  }
  return snapshots;
}

/**
 * Projeção estrita por allowlist de um artefato possuído pelo jogador.
 * Nunca expõe notesGm, poderes secretos, histórico de custódia nem propriedades se não identificado.
 */
export function projectOwnedArtifactForPlayer(
  definition: GmArtifactDefinition,
  instance: GmArtifactInstance,
): PlayerOwnedArtifactView | null {
  if (definition.visibility === "gm-secret" && !instance.identified) {
    return {
      instanceId: instance.id,
      definitionId: definition.id,
      definitionRevision: instance.definitionRevision,
      inventoryItemId: artifactInventoryItemId(instance.id),
      name: "Relíquia misteriosa não identificada",
      category: definition.category,
      slot: definition.equipmentBase?.slot ?? defaultSlotForCategory(definition.category),
      descriptionPublic: "Propriedades ocultas até identificação ou revelação do Mestre.",
      artAssetId: null,
      equipState: instance.equipState,
      identified: false,
      homebrew: definition.homebrew,
      revision: instance.revision,
      powers: [],
    };
  }
  if (definition.visibility === "gm-secret") {
    return null;
  }

  const charges = syncPowerChargesWithDefinition(instance.powerCharges, definition.powers);
  const visiblePowers: PlayerOwnedArtifactPowerView[] = instance.identified
    ? definition.powers
        .filter((p) => p.visibility !== "gm-secret")
        .map((p) => {
          const charge = charges[p.id];
          return {
            id: p.id,
            kind: p.kind,
            mode: p.mode,
            name: p.name,
            ...(p.labelPt ? { labelPt: p.labelPt } : {}),
            ...(p.tooltipPt ? { tooltipPt: p.tooltipPt } : {}),
            descriptionPublic: p.descriptionPublic,
            activation: p.activation,
            remainingUses: charge ? charge.remaining : null,
            maxUses: charge ? charge.max : null,
            recharge: charge ? charge.recharge : null,
            conditions: { ...p.conditions },
            homebrew: p.homebrew,
            ...(p.kind === "substitute-prepared-spell" ? { substituteConfig: { ...p.payload } } : {}),
            ...(p.kind === "gm-adjudicated" ? { adjudicatedConfig: { ...p.payload } } : {}),
            ...(p.kind === "narrative-revelation" && p.payload.revelationTheme
              ? { revelationTheme: p.payload.revelationTheme }
              : {}),
          };
        })
    : [];

  return {
    instanceId: instance.id,
    definitionId: definition.id,
    definitionRevision: instance.definitionRevision,
    inventoryItemId: artifactInventoryItemId(instance.id),
    name: instance.identified ? definition.name : "Relíquia misteriosa não identificada",
    category: definition.category,
    slot: definition.equipmentBase?.slot ?? defaultSlotForCategory(definition.category),
    ...(instance.identified && definition.equipmentBase?.baseItemId
      ? { baseItemId: definition.equipmentBase.baseItemId }
      : {}),
    descriptionPublic: instance.identified
      ? definition.descriptionPublic
      : "Propriedades ocultas até identificação ou revelação do Mestre.",
    artAssetId: instance.identified ? definition.artAssetId : null,
    equipState: instance.equipState,
    identified: instance.identified,
    homebrew: definition.homebrew,
    revision: instance.revision,
    powers: visiblePowers,
  };
}

/**
 * Projeção estrita de lore para artefatos públicos que o jogador NÃO possui.
 * NUNCA expõe portador, cargas, notas do Mestre ou poderes secretos.
 */
export function projectPublicLoreForPlayer(
  definition: GmArtifactDefinition,
): PlayerRevealedArtifactLoreView | null {
  if (definition.visibility !== "public" || definition.state === "draft" || definition.archivedAt) {
    return null;
  }
  return {
    definitionId: definition.id,
    name: definition.name,
    category: definition.category,
    descriptionPublic: definition.descriptionPublic,
    artAssetId: definition.artAssetId,
    homebrew: definition.homebrew,
    publicPowerSummaries: definition.powers
      .filter((p) => p.visibility !== "gm-secret")
      .map((p) => ({
        id: p.id,
        name: p.name,
        descriptionPublic: p.descriptionPublic,
      })),
  };
}

/**
 * Projeção estrita de revelações narrativas para um jogador específico.
 * Revogar acesso impede leitura futura (não inclui a revelação), sem apagar eventos já registrados.
 */
export function projectRevelationForPlayer(
  revelation: GmArtifactRevelation,
  viewerUserId: string,
  artifactName: string,
): PlayerArtifactRevelationView | null {
  if (revelation.status !== "revealed") return null;
  if (!revelation.audienceUserIds.includes(viewerUserId)) return null;
  if (revelation.revokedUserIds.includes(viewerUserId)) return null;
  if (!revelation.publishedText || !revelation.revealedAt) return null;
  return {
    id: revelation.id,
    instanceId: revelation.instanceId,
    artifactName,
    powerId: revelation.powerId,
    title: revelation.publishedTitle ?? revelation.title,
    text: revelation.publishedText,
    assetId: revelation.publishedAssetId,
    revealedAt: revelation.revealedAt,
  };
}
