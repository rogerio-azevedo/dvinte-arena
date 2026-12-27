import type { InventoryItemInstance } from "@/lib/data/compendium/schema";
import { canonicalizeSpellId } from "@/lib/rules/spells/canonical-id";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  getCanonicalDiamondCatalogItem,
  HOLY_WATER_ITEM_ID,
  isP5ResurrectionSpellId,
  P5_RESURRECTION_SPECS,
} from "./specs";
import type {
  DivineScrollOption,
  MaterialComponentCheckResult,
  MaterialConsumptionStep,
  MaterialDiamondUnit,
  P5ResurrectionSpellId,
} from "./types";

function parseDiamondValueCpFromInstance(inst: InventoryItemInstance): number | null {
  if (inst.boundSlot) return null;
  const qty = Math.max(0, Math.floor(inst.charges ?? inst.quantity ?? 0));
  if (qty <= 0) return null;

  // Rejeita explicitamente pó de diamante (SRD: Reviver os Mortos / Ressurreição exigem diamantes, não pó de diamante).
  const rawId = inst.itemId.toLowerCase();
  const baseId = inst.resolved?.baseId?.toLowerCase();
  if (rawId.includes("diamond-dust") || baseId?.includes("diamond-dust")) {
    return null;
  }

  const canonical =
    getCanonicalDiamondCatalogItem(rawId) ??
    (baseId ? getCanonicalDiamondCatalogItem(baseId) : undefined);
  if (canonical) {
    return canonical.eligibleForResurrection ? canonical.priceCp : null;
  }

  // Aceita gemas físicas explícitas `diamond-*` com valor em PC resolvido e positivo (ex.: tesouro/GM `diamond-custom`).
  const isPhysicalDiamond =
    rawId === "diamond" ||
    rawId.startsWith("diamond-") ||
    baseId === "diamond" ||
    Boolean(baseId?.startsWith("diamond-"));
  if (!isPhysicalDiamond) return null;

  const resolvedCp = inst.resolved?.priceCp;
  if (typeof resolvedCp === "number" && Number.isFinite(resolvedCp) && resolvedCp > 0) {
    return Math.floor(resolvedCp);
  }
  const gpMatch = rawId.match(/diamond-(\d+)gp$/);
  if (gpMatch) {
    return Math.max(1, Number(gpMatch[1])) * 100;
  }
  return null;
}

/**
 * Lista todas as gemas físicas de diamante elegíveis no inventário de um herói (Decisão D1).
 * Nunca converte `goldCp` automaticamente nem aceita bolsa de componentes (`spell-component-pouch`).
 */
export function listPhysicalDiamondsInInventory(
  instances: readonly InventoryItemInstance[] | undefined,
  ownerHeroId: string,
): MaterialDiamondUnit[] {
  if (!instances || instances.length === 0) return [];
  const units: MaterialDiamondUnit[] = [];
  for (const inst of instances) {
    const unitValueCp = parseDiamondValueCpFromInstance(inst);
    if (unitValueCp === null) continue;
    const availableUnits = Math.max(0, Math.floor(inst.charges ?? inst.quantity ?? 0));
    if (availableUnits <= 0) continue;
    const canonical = getCanonicalDiamondCatalogItem(inst.itemId);
    units.push({
      ownerHeroId,
      instanceId: inst.instanceId,
      itemId: inst.itemId,
      labelPt: inst.resolved?.namePt ?? canonical?.namePt ?? `Diamante (${Math.floor(unitValueCp / 100)} PO)`,
      availableUnits,
      unitValueCp,
      totalValueCp: unitValueCp * availableUnits,
    });
  }
  // Ordenação determinística: menor valor unitário primeiro para minimizar sobra desperdiçada ao somar gemas.
  return units.sort(
    (a, b) =>
      a.unitValueCp - b.unitValueCp ||
      a.ownerHeroId.localeCompare(b.ownerHeroId) ||
      a.instanceId.localeCompare(b.instanceId),
  );
}

/**
 * Planeja deterministicamente o consumo mínimo de gemas físicas que atinja `requiredCp`,
 * preferindo correspondência exata ou menor desperdício.
 */
export function planPhysicalDiamondConsumption(
  diamondUnits: readonly MaterialDiamondUnit[],
  requiredCp: number,
): { satisfied: boolean; steps: MaterialConsumptionStep[]; totalConsumedCp: number } {
  if (requiredCp <= 0) return { satisfied: true, steps: [], totalConsumedCp: 0 };
  const totalAvailable = diamondUnits.reduce((sum, u) => sum + u.totalValueCp, 0);
  if (totalAvailable < requiredCp) {
    return { satisfied: false, steps: [], totalConsumedCp: 0 };
  }

  // 1) Se existir uma única gema exata igual a `requiredCp`, consome exatamente 1 unidade dela.
  const exact = diamondUnits.find((u) => u.unitValueCp === requiredCp && u.availableUnits >= 1);
  if (exact) {
    return {
      satisfied: true,
      steps: [
        {
          ownerHeroId: exact.ownerHeroId,
          instanceId: exact.instanceId,
          itemId: exact.itemId,
          labelPt: exact.labelPt,
          kind: "diamond",
          unitsConsumed: 1,
          valueCpConsumed: exact.unitValueCp,
        },
      ],
      totalConsumedCp: exact.unitValueCp,
    };
  }

  // 2) Caso contrário, consome deterministamente das menores às maiores até >= requiredCp,
  // ou se uma única gema maior desperdiçar menos do que somar menores, escolhe a menor sobra.
  const greedySteps: MaterialConsumptionStep[] = [];
  let acc = 0;
  for (const unit of diamondUnits) {
    if (acc >= requiredCp) break;
    const neededUnits = Math.min(
      unit.availableUnits,
      Math.ceil((requiredCp - acc) / unit.unitValueCp),
    );
    if (neededUnits <= 0) continue;
    const consumedCp = neededUnits * unit.unitValueCp;
    greedySteps.push({
      ownerHeroId: unit.ownerHeroId,
      instanceId: unit.instanceId,
      itemId: unit.itemId,
      labelPt: unit.labelPt,
      kind: "diamond",
      unitsConsumed: neededUnits,
      valueCpConsumed: consumedCp,
    });
    acc += consumedCp;
  }

  const singleLarger = diamondUnits.find((u) => u.unitValueCp > requiredCp && u.availableUnits >= 1);
  if (singleLarger && singleLarger.unitValueCp < acc) {
    return {
      satisfied: true,
      steps: [
        {
          ownerHeroId: singleLarger.ownerHeroId,
          instanceId: singleLarger.instanceId,
          itemId: singleLarger.itemId,
          labelPt: singleLarger.labelPt,
          kind: "diamond",
          unitsConsumed: 1,
          valueCpConsumed: singleLarger.unitValueCp,
        },
      ],
      totalConsumedCp: singleLarger.unitValueCp,
    };
  }

  return {
    satisfied: acc >= requiredCp,
    steps: acc >= requiredCp ? greedySteps : [],
    totalConsumedCp: acc >= requiredCp ? acc : 0,
  };
}

export function findPhysicalHolyWaterConsumption(
  builds: readonly CharacterBuild[],
): MaterialConsumptionStep | null {
  for (const hero of builds) {
    for (const inst of hero.inventoryInstances ?? []) {
      if (inst.boundSlot) continue;
      const qty = Math.max(0, Math.floor(inst.charges ?? inst.quantity ?? 0));
      if (qty <= 0) continue;
      if (inst.itemId === HOLY_WATER_ITEM_ID || inst.resolved?.baseId === HOLY_WATER_ITEM_ID) {
        return {
          ownerHeroId: hero.id,
          instanceId: inst.instanceId,
          itemId: inst.itemId,
          labelPt: inst.resolved?.namePt ?? "Água benta",
          kind: "holy-water",
          unitsConsumed: 1,
          valueCpConsumed: inst.resolved?.priceCp ?? 2_500,
        };
      }
    }
    if ((hero.bag ?? []).includes(HOLY_WATER_ITEM_ID)) {
      return {
        ownerHeroId: hero.id,
        itemId: HOLY_WATER_ITEM_ID,
        labelPt: "Água benta",
        kind: "holy-water",
        unitsConsumed: 1,
        valueCpConsumed: 2_500,
      };
    }
  }
  return null;
}

/**
 * Avalia os componentes materiais físicos (diamantes + água benta) presentes no inventário do conjurador
 * e de eventuais doadores explicitamente autorizados na cena (Decisão D1).
 */
export function evaluateResurrectionMaterialComponents(
  spellId: P5ResurrectionSpellId,
  holderBuilds: readonly CharacterBuild[],
): MaterialComponentCheckResult {
  const spec = P5_RESURRECTION_SPECS[spellId];
  const diamondUnits: MaterialDiamondUnit[] = [];
  for (const hero of holderBuilds) {
    diamondUnits.push(...listPhysicalDiamondsInInventory(hero.inventoryInstances, hero.id));
  }
  const availableDiamondCp = diamondUnits.reduce((sum, u) => sum + u.totalValueCp, 0);
  const shortfallDiamondCp = Math.max(0, spec.diamondCostCp - availableDiamondCp);
  const plan = planPhysicalDiamondConsumption(diamondUnits, spec.diamondCostCp);
  const holyWater = spec.requiresHolyWater ? findPhysicalHolyWaterConsumption(holderBuilds) : null;

  return {
    spellId,
    requiredDiamondCp: spec.diamondCostCp,
    availableDiamondCp,
    shortfallDiamondCp,
    hasSufficientDiamonds: plan.satisfied,
    diamondUnits,
    plannedDiamondConsumptions: plan.steps,
    requiresHolyWater: spec.requiresHolyWater,
    hasHolyWater: !spec.requiresHolyWater || Boolean(holyWater),
    plannedHolyWaterConsumption: holyWater,
  };
}

/**
 * Identifica pergaminhos divinos válidos de *Reviver os Mortos* / *Ressurreição* / *Ressurreição Verdadeira*
 * carregados pelos heróis informados, validando também se o preço registrado cobre o componente material SRD.
 */
export function listDivineResurrectionScrolls(
  builds: readonly CharacterBuild[],
  spellId: P5ResurrectionSpellId,
  userCasterLevel: number,
): DivineScrollOption[] {
  const spec = P5_RESURRECTION_SPECS[spellId];
  const out: DivineScrollOption[] = [];

  for (const hero of builds) {
    for (const inst of hero.inventoryInstances ?? []) {
      if (inst.boundSlot) continue;
      const charges = Math.max(0, Math.floor(inst.charges ?? inst.quantity ?? 0));
      if (charges <= 0) continue;
      const idLower = inst.itemId.toLowerCase();
      if (!idLower.startsWith("scroll-")) continue;

      const summaryLower = (inst.resolved?.summaryPt ?? "").toLowerCase();
      const nameLower = (inst.resolved?.namePt ?? "").toLowerCase();
      const isArcane =
        idLower.startsWith("scroll-arcane-") ||
        summaryLower.includes("arcano") ||
        nameLower.includes("arcano");
      if (isArcane) continue;

      const isDivine =
        idLower.startsWith("scroll-divine-") ||
        summaryLower.includes("divino") ||
        nameLower.includes("divino");
      if (!isDivine) continue;

      const extractedSpell = (() => {
        if (inst.resolved?.baseId) {
          const c = canonicalizeSpellId(inst.resolved.baseId);
          if (isP5ResurrectionSpellId(c)) return c;
        }
        const stripped = idLower
          .replace(/^scroll-divine-/, "")
          .replace(/-cl\d+$/, "");
        const c = canonicalizeSpellId(stripped);
        return isP5ResurrectionSpellId(c) ? c : null;
      })();
      if (extractedSpell !== spellId) continue;

      const clMatch =
        inst.resolved?.summaryPt?.match(/NC\s+(\d+)/i) ?? idLower.match(/-cl(\d+)$/);
      const scrollCasterLevel = clMatch
        ? Math.max(spec.minCasterLevel, Number(clMatch[1]))
        : spec.minCasterLevel;

      const recordedPriceCp = inst.paidCp ?? inst.resolved?.priceCp ?? null;
      const materialPriceVerified =
        recordedPriceCp !== null && recordedPriceCp >= spec.canonicalScrollMinPriceCp;

      out.push({
        ownerHeroId: hero.id,
        instanceId: inst.instanceId,
        itemId: inst.itemId,
        labelPt: inst.resolved?.namePt ?? `Pergaminho divino de ${spec.namePt} (NC ${scrollCasterLevel})`,
        spellId,
        scrollCasterLevel,
        charges,
        materialPriceVerified,
        casterLevelCheckDc: userCasterLevel < scrollCasterLevel ? scrollCasterLevel + 1 : null,
      });
    }
  }
  return out;
}

/**
 * Aplica consumo atômico e imutável de componentes físicos (diamantes, água benta ou pergaminho)
 * sobre uma cópia de `CharacterBuild`, falhando de forma fail-closed se alguma unidade faltar.
 */
export function applyMaterialConsumptionToBuild(
  build: CharacterBuild,
  consumptions: readonly MaterialConsumptionStep[],
): CharacterBuild {
  const ownSteps = consumptions.filter((step) => step.ownerHeroId === build.id);
  if (ownSteps.length === 0) return build;

  const cloned = structuredClone(build);
  const instances = cloned.inventoryInstances ? [...cloned.inventoryInstances] : [];
  const bag = cloned.bag ? [...cloned.bag] : [];

  for (const step of ownSteps) {
    if (step.unitsConsumed <= 0) continue;
    if (step.instanceId) {
      const idx = instances.findIndex((i) => i.instanceId === step.instanceId);
      if (idx === -1) {
        throw new Error(`Componente físico ausente no inventário: ${step.labelPt}.`);
      }
      const inst = instances[idx]!;
      const hasChargesField = typeof inst.charges === "number";
      const currentCount = hasChargesField
        ? Math.max(0, Math.floor(inst.charges!))
        : Math.max(0, Math.floor(inst.quantity ?? 1));
      if (currentCount < step.unitsConsumed) {
        throw new Error(`Quantidade insuficiente de ${step.labelPt} no inventário.`);
      }
      const nextCount = currentCount - step.unitsConsumed;
      if (nextCount <= 0) {
        instances.splice(idx, 1);
      } else if (hasChargesField) {
        instances[idx] = { ...inst, charges: nextCount };
      } else {
        instances[idx] = { ...inst, quantity: nextCount };
      }
    } else {
      for (let n = 0; n < step.unitsConsumed; n += 1) {
        const bagIdx = bag.indexOf(step.itemId);
        if (bagIdx === -1) {
          throw new Error(`Item físico ausente na mochila: ${step.labelPt}.`);
        }
        bag.splice(bagIdx, 1);
      }
    }
  }

  cloned.inventoryInstances = instances;
  cloned.bag = bag;
  return cloned;
}

/**
 * Cria uma instância canônica de diamante físico para testes sintéticos ou compra em santuário elegível.
 */
export function createPhysicalDiamondInstance(input: {
  instanceId: string;
  itemId: "diamond-500gp" | "diamond-1000gp" | "diamond-5000gp" | "diamond-10000gp" | "diamond-25000gp";
  quantity?: number;
  origin?: InventoryItemInstance["origin"];
  rulesVersion?: string;
}): InventoryItemInstance {
  const spec = getCanonicalDiamondCatalogItem(input.itemId);
  if (!spec || !spec.eligibleForResurrection) {
    throw new Error(`Item de diamante inválido: ${input.itemId}`);
  }
  const quantity = Math.max(1, Math.floor(input.quantity ?? 1));
  return {
    instanceId: input.instanceId,
    itemId: spec.itemId,
    quantity,
    identified: true,
    paidCp: spec.priceCp * quantity,
    origin: input.origin ?? "shop",
    rulesVersion: input.rulesVersion ?? "srd-3.5-v1",
    resolved: {
      namePt: spec.namePt,
      slot: "goods",
      summaryPt: spec.summaryPt,
      magical: false,
      priceCp: spec.priceCp,
      weightLb: 0,
      support: "automated",
      bonuses: [],
      baseId: spec.itemId,
      tradeGood: true,
      consumable: true,
    },
  };
}
