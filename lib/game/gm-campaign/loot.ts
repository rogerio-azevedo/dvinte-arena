import crypto from "node:crypto";
import { hydrateLegacyInventory } from "@/lib/data/compendium/adapters";
import { COMPENDIUM_RULES_VERSION } from "@/lib/data/compendium/legal";
import type {
  BodySlot,
  CompendiumEntry,
  InventoryItemInstance,
  ResolvedInstanceSnapshot,
} from "@/lib/data/compendium/schema";
import type { CharacterBuild, GearKey } from "@/lib/rules/types";

const CAMPAIGN_ARTIFACT_ITEM_PREFIX = "artifact:";

function isCampaignArtifactItemIdLocal(id: string | null | undefined): boolean {
  return Boolean(id && id.startsWith(CAMPAIGN_ARTIFACT_ITEM_PREFIX));
}

function isCampaignArtifactInstanceLocal(inst: InventoryItemInstance): boolean {
  return Boolean(inst.campaignArtifact) || isCampaignArtifactItemIdLocal(inst.itemId);
}

const MAX_LEDGER_ENTRIES = 80;

function genericUnidentifiedNamePt(inst: InventoryItemInstance): string {
  const slot: BodySlot | undefined = inst.resolved?.slot;
  if (inst.itemId.startsWith("potion-") || inst.itemId.startsWith("oil-")) {
    return "Frasco com líquido mágico desconhecido";
  }
  if (inst.itemId.startsWith("scroll-")) {
    return "Pergaminho arcano/divino não identificado";
  }
  if (inst.itemId.startsWith("wand-")) {
    return "Varinha mágica não identificada";
  }
  switch (slot) {
    case "weapon":
      return "Arma mágica não identificada";
    case "armor":
      return "Armadura mágica não identificada";
    case "shield":
      return "Escudo mágico não identificado";
    case "ring":
      return "Anel misterioso não identificado";
    case "neck":
      return "Amuleto misterioso não identificado";
    case "shoulders":
      return "Manto misterioso não identificado";
    case "head":
    case "eyes":
      return "Adorno mágico não identificado";
    case "arms":
    case "hands":
      return "Braçadeiras/luvas mágicas não identificadas";
    case "feet":
      return "Botas mágicas não identificadas";
    case "waist":
      return "Cinto mágico não identificado";
    case "body":
    case "torso":
      return "Veste mágica não identificada";
    default:
      return "Item mágico não identificado";
  }
}

/**
 * Redige uma instância com `identified === false` antes de enviar a jogadores.
 * Nunca vaza nome mágico real, bônus numéricos, preço mágico nem encantamentos de composição.
 * O Mestre recebe a ficha completa sem passar por esta redação.
 */
export function redactUnidentifiedInstanceForPlayer(
  inst: InventoryItemInstance,
): InventoryItemInstance {
  if (inst.identified !== false) return structuredClone(inst);
  const disguisedName = genericUnidentifiedNamePt(inst);
  const safeComposition = inst.composition
    ? {
        baseId: inst.composition.baseId,
        masterwork: inst.composition.masterwork,
        ...(inst.composition.materialId ? { materialId: inst.composition.materialId } : {}),
        enhancement: 0,
        specialAbilityIds: [],
      }
    : undefined;

  return {
    instanceId: inst.instanceId,
    itemId: `unidentified:${inst.instanceId}`,
    quantity: inst.quantity,
    ...(inst.maxCharges !== undefined ? { maxCharges: inst.maxCharges } : {}),
    ...(safeComposition ? { composition: safeComposition } : {}),
    identified: false,
    origin: inst.origin,
    ...(inst.boundSlot ? { boundSlot: inst.boundSlot } : {}),
    ...(inst.campaignId ? { campaignId: inst.campaignId } : {}),
    rulesVersion: inst.rulesVersion,
    resolved: {
      namePt: disguisedName,
      slot: inst.resolved?.slot ?? "slotless",
      summaryPt:
        "Propriedades mágicas ocultas até identificação (magia Identificação ou arbitragem do mestre).",
      magical: true,
      priceCp: null,
      weightLb: inst.resolved?.weightLb ?? null,
      support: "manual",
      bonuses: [],
      ...(inst.resolved?.baseId ? { baseId: inst.resolved.baseId } : {}),
      ...(inst.resolved?.twoHanded ? { twoHanded: inst.resolved.twoHanded } : {}),
      ...(inst.resolved?.proficiency ? { proficiency: inst.resolved.proficiency } : {}),
      ...(inst.resolved?.armorKind ? { armorKind: inst.resolved.armorKind } : {}),
      ...(inst.resolved?.weaponStats ? { weaponStats: { ...inst.resolved.weaponStats } } : {}),
      ...(inst.resolved?.armorStats ? { armorStats: { ...inst.resolved.armorStats } } : {}),
      ...(inst.resolved?.consumable ? { consumable: true } : {}),
    },
  };
}

const GEAR_KEYS_FOR_REDACT: readonly GearKey[] = [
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

/**
 * Redige todas as instâncias `identified === false` de um `CharacterBuild` para exibição ao jogador.
 * Quando `options.hideCampaignArtifacts === true` (ex.: ficha de OUTRO jogador vista no snapshot da mesa),
 * oculta completamente instâncias/nomes de artefatos de campanha para jamais vazar portadores ou relíquias ocultas.
 */
export function redactBuildForPlayer(
  build: CharacterBuild,
  options?: {
    hideCampaignArtifacts?: boolean;
    hiddenArtifactInstanceIds?: ReadonlySet<string>;
  },
): CharacterBuild {
  const copy = structuredClone(build);
  const hideAllArtifacts = Boolean(options?.hideCampaignArtifacts);
  const hiddenArtifactIds = options?.hiddenArtifactInstanceIds;

  if (hideAllArtifacts || (hiddenArtifactIds && hiddenArtifactIds.size > 0)) {
    const baseByItemId = new Map<string, string | null>();
    for (const inst of copy.inventoryInstances ?? []) {
      if (!isCampaignArtifactInstanceLocal(inst)) continue;
      const artId = inst.campaignArtifact?.artifactInstanceId;
      const shouldHide =
        hideAllArtifacts || (artId ? Boolean(hiddenArtifactIds?.has(artId)) : false);
      if (shouldHide) {
        baseByItemId.set(inst.itemId, inst.resolved?.baseId ?? null);
      }
    }

    if (baseByItemId.size > 0 || hideAllArtifacts) {
      copy.inventoryInstances = (copy.inventoryInstances ?? []).filter((inst) => {
        if (!isCampaignArtifactInstanceLocal(inst)) return true;
        if (hideAllArtifacts) return false;
        const artId = inst.campaignArtifact?.artifactInstanceId;
        return !(artId && hiddenArtifactIds?.has(artId));
      });
      if (copy.bag) {
        copy.bag = copy.bag.filter((id) => {
          if (!isCampaignArtifactItemIdLocal(id)) return true;
          return !hideAllArtifacts && !baseByItemId.has(id);
        });
      }
      const maskSlot = (value: string | null | undefined, fallback: string | null): string | null => {
        if (!value || !isCampaignArtifactItemIdLocal(value)) return value ?? null;
        if (!hideAllArtifacts && !baseByItemId.has(value)) return value;
        return baseByItemId.get(value) ?? fallback;
      };
      if (isCampaignArtifactItemIdLocal(copy.weaponId) && (hideAllArtifacts || baseByItemId.has(copy.weaponId))) {
        copy.weaponId = baseByItemId.get(copy.weaponId) ?? "dagger";
      }
      if (copy.secondaryWeaponId !== undefined) {
        copy.secondaryWeaponId = maskSlot(copy.secondaryWeaponId, null);
      }
      copy.armorId = maskSlot(copy.armorId, null);
      copy.shieldId = maskSlot(copy.shieldId, null);
      if (copy.gear) {
        for (const key of GEAR_KEYS_FOR_REDACT) {
          const cur = copy.gear[key];
          if (cur && isCampaignArtifactItemIdLocal(cur) && (hideAllArtifacts || baseByItemId.has(cur))) {
            delete copy.gear[key];
          }
        }
      }
    }
  }

  if (!copy.inventoryInstances || copy.inventoryInstances.length === 0) return copy;

  const hiddenItemIds = new Set<string>();
  copy.inventoryInstances = copy.inventoryInstances.map((inst) => {
    if (inst.identified === false) {
      hiddenItemIds.add(inst.itemId);
      return redactUnidentifiedInstanceForPlayer(inst);
    }
    return inst;
  });

  if (hiddenItemIds.size > 0 && copy.bag) {
    // Substitui na bolsa legada o itemId mágico real pelo identificador anônimo da instância
    const instanceQueueByItem = new Map<string, string[]>();
    for (const inst of copy.inventoryInstances) {
      if (inst.identified === false && !inst.boundSlot) {
        const orig = (build.inventoryInstances ?? []).find((x) => x.instanceId === inst.instanceId);
        if (orig) {
          const list = instanceQueueByItem.get(orig.itemId) ?? [];
          list.push(inst.itemId);
          instanceQueueByItem.set(orig.itemId, list);
        }
      }
    }
    copy.bag = copy.bag.map((id) => {
      const q = instanceQueueByItem.get(id);
      if (q && q.length > 0) return q.shift()!;
      return id;
    });
  }
  return copy;
}

export function snapshotFromCompendiumEntryForLoot(
  entry: CompendiumEntry,
): { snapshot: ResolvedInstanceSnapshot; maxCharges?: number } | null {
  if (entry.kind === "weapon") {
    const damageMedium = entry.damageBySize.medium?.split("/")[0] ?? "1d4";
    const damageSmall = entry.damageBySize.small?.split("/")[0] ?? damageMedium;
    return {
      snapshot: {
        namePt: entry.namePt,
        slot: "weapon",
        summaryPt: entry.summaryPt,
        magical: false,
        priceCp: entry.price.kind === "priced" ? entry.price.amountCp : null,
        weightLb: entry.weightLb,
        support: entry.support,
        bonuses: entry.bonuses,
        baseId: entry.id,
        twoHanded: entry.properties.twoHanded,
        proficiency: entry.proficiency,
        weaponStats: {
          kind: entry.attackKind,
          damageMedium,
          damageSmall,
          damageType: entry.damageTypes[0] ?? "bludgeoning",
          critRange: entry.critRange,
          critMultiplier: entry.critMultiplier,
          rangeIncrement: entry.rangeIncrementFeet,
          ...(entry.properties.light ? { light: true } : {}),
          ...(entry.properties.finesse ? { finesse: true } : {}),
          ...(entry.properties.crossbow ? { crossbow: true } : {}),
        },
      },
    };
  }
  if (entry.kind === "armor" || entry.kind === "shield") {
    const bonus = entry.kind === "armor" ? entry.armorBonus : entry.shieldBonus;
    return {
      snapshot: {
        namePt: entry.namePt,
        slot: entry.kind,
        summaryPt: entry.summaryPt,
        magical: false,
        priceCp: entry.price.kind === "priced" ? entry.price.amountCp : null,
        weightLb: entry.weightLb,
        support: entry.support,
        bonuses: entry.bonuses,
        baseId: entry.id,
        armorKind: entry.kind === "armor" ? entry.armorCategory : "shield",
        armorStats: {
          armorBonus: bonus,
          maxDex: entry.maxDex,
          checkPenalty: entry.checkPenalty,
          spellFailure: entry.spellFailure,
        },
      },
    };
  }
  if (entry.kind === "goods") {
    return {
      snapshot: {
        namePt: entry.namePt,
        slot: "goods",
        summaryPt: entry.summaryPt,
        magical: false,
        priceCp: entry.price.kind === "priced" ? entry.price.amountCp : null,
        weightLb: entry.weightLb,
        support: entry.support,
        bonuses: entry.bonuses,
        tradeGood: entry.category === "trade-good",
        consumable:
          entry.category === "special-substance" ||
          entry.category === "food-lodging" ||
          entry.uses !== undefined,
      },
    };
  }
  if (entry.kind === "potion") {
    return {
      maxCharges: 1,
      snapshot: {
        namePt: entry.namePt,
        slot: "consumable",
        summaryPt: entry.summaryPt,
        magical: true,
        priceCp: entry.price.kind === "priced" ? entry.price.amountCp : null,
        weightLb: 0.1,
        support: entry.support,
        bonuses: entry.bonuses,
        baseId: entry.spellId,
        consumable: true,
      },
    };
  }
  if (entry.kind === "magic-item") {
    return {
      ...(entry.maxCharges ? { maxCharges: entry.maxCharges } : {}),
      snapshot: {
        namePt: entry.namePt,
        slot: entry.slot,
        summaryPt: entry.summaryPt,
        magical: true,
        priceCp: entry.price.kind === "priced" ? entry.price.amountCp : null,
        weightLb: entry.weightLb,
        support: entry.support,
        bonuses: entry.bonuses,
        ...(entry.baseId ? { baseId: entry.baseId } : {}),
        consumable: Boolean(entry.maxCharges && entry.maxCharges > 0),
      },
    };
  }
  return null;
}

export interface GrantLootResult {
  build: CharacterBuild;
  grantedInstances: InventoryItemInstance[];
  goldDeltaCp: number;
  publicLabel: string;
  secretLabel: string;
}

/**
 * Aplica concessão atômica de ouro e/ou saque do mestre em uma ficha,
 * preservando trilha auditável (`economyLog`) e marcação `identified`.
 */
export function applyGmGrantLootToBuild(
  current: CharacterBuild,
  input: {
    campaignId: string;
    goldDeltaCp?: number;
    entry?: CompendiumEntry;
    quantity?: number;
    identified?: boolean;
    note?: string;
    nowIso?: string;
  },
): GrantLootResult {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const rulesVersion = current.rulesVersion ?? COMPENDIUM_RULES_VERSION;
  const instances = current.inventoryInstances
    ? current.inventoryInstances.map((i) => structuredClone(i))
    : hydrateLegacyInventory(current, rulesVersion);
  const bag = [...(current.bag ?? [])];
  const ledger = [...(current.economyLog ?? [])];

  const goldDeltaCp = input.goldDeltaCp ?? 0;
  const curGold = current.goldCp ?? 0;
  const nextGoldCp = Math.max(0, curGold + goldDeltaCp);
  const effectiveGoldDelta = nextGoldCp - curGold;

  if (effectiveGoldDelta !== 0) {
    ledger.push({
      txId: `tx:${crypto.randomUUID().slice(0, 12)}`,
      at: nowIso,
      kind: "gm-adjust",
      itemId: "gold-cp",
      labelPt: effectiveGoldDelta > 0 ? "Ouro concedido pelo mestre" : "Ajuste de ouro pelo mestre",
      quantity: 1,
      deltaCp: effectiveGoldDelta,
      balanceAfterCp: nextGoldCp,
      ...(input.note ? { notePt: input.note } : {}),
    });
  }

  const grantedInstances: InventoryItemInstance[] = [];
  let publicItemLabel = "";
  let secretItemLabel = "";

  if (input.entry) {
    const lootInfo = snapshotFromCompendiumEntryForLoot(input.entry);
    if (!lootInfo) {
      throw new Error(`Entrada do compêndio não pode ser concedida como item: ${input.entry.id}`);
    }
    const qty = Math.max(1, input.quantity ?? 1);
    const identified = input.identified !== false;
    for (let i = 0; i < qty; i++) {
      const inst: InventoryItemInstance = {
        instanceId: `gm:${crypto.randomUUID().slice(0, 12)}`,
        itemId: input.entry.id,
        quantity: 1,
        ...(lootInfo.maxCharges
          ? { charges: lootInfo.maxCharges, maxCharges: lootInfo.maxCharges }
          : {}),
        identified,
        origin: "gm",
        campaignId: input.campaignId,
        rulesVersion,
        resolved: lootInfo.snapshot,
      };
      instances.push(inst);
      grantedInstances.push(inst);
      bag.push(input.entry.id);
    }
    const first = grantedInstances[0]!;
    secretItemLabel = qty > 1 ? `${qty}× ${input.entry.namePt}` : input.entry.namePt;
    publicItemLabel = identified
      ? secretItemLabel
      : qty > 1
        ? `${qty}× ${genericUnidentifiedNamePt(first)}`
        : genericUnidentifiedNamePt(first);

    ledger.push({
      txId: `tx:${crypto.randomUUID().slice(0, 12)}`,
      at: nowIso,
      kind: "gm-adjust",
      itemId: input.entry.id,
      instanceId: first.instanceId,
      labelPt: secretItemLabel,
      quantity: qty,
      deltaCp: 0,
      balanceAfterCp: nextGoldCp,
      notePt: identified
        ? (input.note ?? "Saque concedido pelo mestre")
        : `Não identificado${input.note ? ` — ${input.note}` : ""}`,
    });
  }

  const partsPublic: string[] = [];
  const partsSecret: string[] = [];
  if (effectiveGoldDelta !== 0) {
    const gp = Math.abs(effectiveGoldDelta) / 100;
    const sign = effectiveGoldDelta > 0 ? "+" : "−";
    const goldText = `${sign}${gp % 1 === 0 ? gp : gp.toFixed(2)} PO`;
    partsPublic.push(goldText);
    partsSecret.push(goldText);
  }
  if (publicItemLabel) partsPublic.push(publicItemLabel);
  if (secretItemLabel) partsSecret.push(secretItemLabel);

  return {
    build: {
      ...current,
      goldCp: nextGoldCp,
      bag,
      inventoryInstances: instances,
      shopRevision: (current.shopRevision ?? 0) + 1,
      economyLog: ledger.slice(-MAX_LEDGER_ENTRIES),
    },
    grantedInstances,
    goldDeltaCp: effectiveGoldDelta,
    publicLabel: partsPublic.join(" e ") || "ajuste sem alteração",
    secretLabel: partsSecret.join(" e ") || "ajuste sem alteração",
  };
}

/**
 * Identifica uma instância `identified === false` no inventário do herói.
 */
export function applyGmIdentifyItemOnBuild(
  current: CharacterBuild,
  instanceId: string,
): { ok: true; build: CharacterBuild; itemNamePt: string } | { ok: false; error: string } {
  const instances = current.inventoryInstances
    ? current.inventoryInstances.map((i) => structuredClone(i))
    : [];
  const idx = instances.findIndex((inst) => inst.instanceId === instanceId);
  if (idx < 0) return { ok: false, error: "Item não encontrado no inventário do herói." };
  const target = instances[idx]!;
  if (target.identified !== false) {
    return { ok: false, error: "Este item já está identificado." };
  }
  instances[idx] = { ...target, identified: true };
  return {
    ok: true,
    build: {
      ...current,
      inventoryInstances: instances,
      shopRevision: (current.shopRevision ?? 0) + 1,
    },
    itemNamePt: target.resolved?.namePt ?? target.itemId,
  };
}
