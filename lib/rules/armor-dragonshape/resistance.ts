import type { InventoryItemInstance } from "@/lib/data/compendium/schema";
import type { DamageType } from "@/lib/rules/types";
import {
  ARMOR_DRAGONSHAPE_ENERGY_RESISTANCE,
  validateArmorOfDragonshapeInstance,
} from "./catalog";
import {
  DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY,
  evaluateDragonshapeEquipmentMeldGate,
} from "./gates";
import type {
  ArmorOfDragonshapeVariant,
  DragonshapeAdjudicationPolicy,
  DragonshapeEffectiveResistanceResolution,
  DragonshapeEnergyType,
  DragonshapeResistanceEvaluation,
  DragonshapeResistanceSourceContribution,
} from "./types";

const ELEMENTAL_DAMAGE_SET = new Set<DamageType>(["acid", "cold", "electricity", "fire"]);

/**
 * Avalia o estado da resistência extraordinária 5 a energia concedida pela Armadura da Forma Dracônica
 * (Draconomicon pp. 117–118).
 *
 * Regras estritas:
 * - Fonte específica da armadura dragoncraft (Extraordinária / Ext), não resistência universal a dano
 *   nem bônus de resistência em testes de resistência (TR).
 * - Por ser Extraordinária (Ext), permanece ATIVA mesmo dentro de Campo Antimagia (AMF) quando a
 *   armadura está vestida e não fundida (e não pode ser dissipada).
 * - Inativa se a armadura estiver na mochila, em outro slot, não identificada ou inválida.
 * - Enquanto fundida em transformação (`isArmorMelded: true`): fica `"suppressed"` sob a política
 *   conservadora padrão (`suppressed-while-melded`), ou `"active"` apenas se o Mestre adjudicar
 *   explicitamente `remains-active-while-dragonshaped` na fonte `armor-dragonshape`.
 */
export function resolveArmorDragonshapeEnergyResistance(input: {
  readonly equippedArmorInstance: InventoryItemInstance | null | undefined;
  readonly isArmorEquippedInArmorSlot?: boolean;
  readonly isArmorMelded?: boolean;
  readonly activeTransformationSourceKind?: string | null;
  readonly inAntimagicField?: boolean;
  readonly policy?: DragonshapeAdjudicationPolicy;
}): DragonshapeResistanceEvaluation {
  const policy = input.policy ?? DEFAULT_DRAGONSHAPE_ADJUDICATION_POLICY;
  const check = validateArmorOfDragonshapeInstance(input.equippedArmorInstance);

  if (!input.equippedArmorInstance || !check.valid || !check.variant || !check.instanceId) {
    return {
      energyType: null,
      energyLabelPt: null,
      origin: "extraordinary",
      sourceKind: "equipment-dragoncraft-armor",
      armorInstanceId: check.instanceId,
      armorItemId: check.variant?.itemId ?? null,
      baseAmount: 0,
      effectiveAmount: 0,
      status: "inactive",
      affectedByAntimagic: false,
      dispellable: false,
      stacksWithOtherEnergyResistance: false,
      appliesToSavingThrows: false,
      appliesToPhysicalDamage: false,
      reasonPt:
        check.errorsPt[0] ??
        "Nenhuma Armadura da Forma Dracônica válida equipada para conceder resistência elemental.",
    };
  }

  const variant = check.variant;
  const equippedInArmorSlot =
    input.isArmorEquippedInArmorSlot ??
    (input.equippedArmorInstance.boundSlot === undefined ||
      input.equippedArmorInstance.boundSlot === "armor");

  if (!equippedInArmorSlot) {
    return {
      energyType: variant.energyType,
      energyLabelPt: variant.energyLabelPt,
      origin: "extraordinary",
      sourceKind: "equipment-dragoncraft-armor",
      armorInstanceId: check.instanceId,
      armorItemId: variant.itemId,
      baseAmount: ARMOR_DRAGONSHAPE_ENERGY_RESISTANCE,
      effectiveAmount: 0,
      status: "inactive",
      affectedByAntimagic: false,
      dispellable: false,
      stacksWithOtherEnergyResistance: false,
      appliesToSavingThrows: false,
      appliesToPhysicalDamage: false,
      reasonPt:
        "Resistência 5 (Ext) inativa: a Armadura da Forma Dracônica precisa estar vestida no slot de armadura.",
    };
  }

  if (input.isArmorMelded) {
    const meldGate = evaluateDragonshapeEquipmentMeldGate(policy);
    const remainsActive =
      meldGate.armorResistanceActiveWhileMelded &&
      input.activeTransformationSourceKind === "armor-dragonshape";
    if (!remainsActive) {
      return {
        energyType: variant.energyType,
        energyLabelPt: variant.energyLabelPt,
        origin: "extraordinary",
        sourceKind: "equipment-dragoncraft-armor",
        armorInstanceId: check.instanceId,
        armorItemId: variant.itemId,
        baseAmount: ARMOR_DRAGONSHAPE_ENERGY_RESISTANCE,
        effectiveAmount: 0,
        status: "suppressed",
        affectedByAntimagic: false,
        dispellable: false,
        stacksWithOtherEnergyResistance: false,
        appliesToSavingThrows: false,
        appliesToPhysicalDamage: false,
        reasonPt: `Resistência 5 a ${variant.energyLabelPt.toLowerCase()} (Ext) suprimida enquanto a armadura está fundida na forma transformada.`,
      };
    }

    return {
      energyType: variant.energyType,
      energyLabelPt: variant.energyLabelPt,
      origin: "extraordinary",
      sourceKind: "equipment-dragoncraft-armor",
      armorInstanceId: check.instanceId,
      armorItemId: variant.itemId,
      baseAmount: ARMOR_DRAGONSHAPE_ENERGY_RESISTANCE,
      effectiveAmount: ARMOR_DRAGONSHAPE_ENERGY_RESISTANCE,
      status: "active",
      affectedByAntimagic: false,
      dispellable: false,
      stacksWithOtherEnergyResistance: false,
      appliesToSavingThrows: false,
      appliesToPhysicalDamage: false,
      reasonPt: `Resistência extraordinária 5 a ${variant.energyLabelPt.toLowerCase()} mantida ativa na forma dracônica por adjudicação explícita do Mestre.`,
    };
  }

  return {
    energyType: variant.energyType,
    energyLabelPt: variant.energyLabelPt,
    origin: "extraordinary",
    sourceKind: "equipment-dragoncraft-armor",
    armorInstanceId: check.instanceId,
    armorItemId: variant.itemId,
    baseAmount: ARMOR_DRAGONSHAPE_ENERGY_RESISTANCE,
    effectiveAmount: ARMOR_DRAGONSHAPE_ENERGY_RESISTANCE,
    status: "active",
    affectedByAntimagic: false,
    dispellable: false,
    stacksWithOtherEnergyResistance: false,
    appliesToSavingThrows: false,
    appliesToPhysicalDamage: false,
    reasonPt: input.inAntimagicField
      ? `Resistência extraordinária (Ext) 5 a ${variant.energyLabelPt.toLowerCase()} permanece ativa mesmo em Campo Antimagia.`
      : `Resistência extraordinária (Ext) 5 a ${variant.energyLabelPt.toLowerCase()} ativa pela ${variant.namePt}.`,
  };
}

/**
 * Avalia separadamente o bônus de CA da armadura dentro ou fora de Campo Antimagia:
 * - Fora de AMF: +3 base (couro dragoncraft) + +3 aprimoramento mágico = +6 CA.
 * - Dentro de AMF (vestida e não fundida): aprimoramento mágico +3 é suprimido, restando +3 base
 *   do gibão dragoncraft e a resistência 5 (Ext).
 */
export function evaluateArmorAcInAntimagicField(
  variant: ArmorOfDragonshapeVariant,
  options: { readonly inAntimagicField: boolean; readonly isArmorMelded?: boolean },
): {
  readonly baseArmorBonus: number;
  readonly magicEnhancementBonus: number;
  readonly totalArmorBonus: number;
  readonly magicEnhancementSuppressed: boolean;
  readonly extraordinaryResistanceActive: boolean;
} {
  if (options.isArmorMelded) {
    return {
      baseArmorBonus: 0,
      magicEnhancementBonus: 0,
      totalArmorBonus: 0,
      magicEnhancementSuppressed: true,
      extraordinaryResistanceActive: false,
    };
  }
  const baseArmorBonus = variant.mechanics.baseArmorBonus;
  const magicEnhancementBonus = options.inAntimagicField ? 0 : variant.mechanics.enhancementBonus;
  return {
    baseArmorBonus,
    magicEnhancementBonus,
    totalArmorBonus: baseArmorBonus + magicEnhancementBonus,
    magicEnhancementSuppressed: options.inAntimagicField,
    extraordinaryResistanceActive: true,
  };
}

export interface SpellEnergyResistanceEntry {
  readonly sourceId: string;
  readonly sourceLabelPt: string;
  readonly energyType: DamageType;
  readonly amount: number;
}

/**
 * Calcula a resistência efetiva a um `DamageType` combinando:
 * - resistências inatas/raciais (`innateResistances`),
 * - efeitos mágicos ativos (ex.: Resistir a Energia 10/20/30), e
 * - a resistência extraordinária 5 da Armadura da Forma Dracônica (quando ativa e da energia certa).
 *
 * Regras D&D 3.5:
 * - Resistências a energia NUNCA somam (sobrepõem via `Math.max`).
 * - Jamais sobrescreve uma resistência racial ou mágica maior (ex.: Resistir a Energia 20 vence 5).
 * - Nunca reduz dano físico (`slashing`/`piercing`/`bludgeoning`), `force`, `magic`, `sonic` nem `hellfire`.
 */
export function computeEffectiveEnergyResistanceWithArmor(input: {
  readonly damageType: DamageType;
  readonly innateResistances?: Partial<Record<DamageType, number>>;
  readonly spellResistances?: readonly SpellEnergyResistanceEntry[];
  readonly armorResistance?: DragonshapeResistanceEvaluation | null;
}): DragonshapeEffectiveResistanceResolution {
  const { damageType } = input;
  const contributions: DragonshapeResistanceSourceContribution[] = [];

  // Fogo Infernal e energia arcana/força/físico não recebem resistência elemental da armadura
  if (damageType === "hellfire" || damageType === "force" || damageType === "magic") {
    return {
      damageType,
      effectiveAmount: 0,
      winningSourceId: null,
      winningSourceLabelPt: null,
      stacked: false,
      contributions,
    };
  }

  const innateAmount = Math.max(0, Math.floor(input.innateResistances?.[damageType] ?? 0));
  if (innateAmount > 0) {
    contributions.push({
      sourceId: `innate:${damageType}`,
      sourceLabelPt: `Resistência inata (${innateAmount})`,
      origin: "innate",
      amount: innateAmount,
      status: "active",
    });
  }

  for (const spell of input.spellResistances ?? []) {
    if (spell.energyType !== damageType || spell.amount <= 0) continue;
    contributions.push({
      sourceId: spell.sourceId,
      sourceLabelPt: spell.sourceLabelPt,
      origin: "spell",
      amount: Math.floor(spell.amount),
      status: "active",
    });
  }

  const armor = input.armorResistance;
  if (
    armor &&
    armor.energyType &&
    ELEMENTAL_DAMAGE_SET.has(damageType) &&
    armor.energyType === (damageType as DragonshapeEnergyType)
  ) {
    contributions.push({
      sourceId: armor.armorInstanceId
        ? `armor-dragonshape:${armor.armorInstanceId}`
        : `armor-dragonshape:${armor.armorItemId ?? armor.energyType}`,
      sourceLabelPt: `Armadura da Forma Dracônica (${armor.energyLabelPt} ${armor.baseAmount} Ext)`,
      origin: "extraordinary-equipment",
      amount: armor.effectiveAmount,
      status: armor.status,
    });
  }

  let effectiveAmount = 0;
  let winningSourceId: string | null = null;
  let winningSourceLabelPt: string | null = null;

  for (const entry of contributions) {
    if (entry.status !== "active") continue;
    if (entry.amount > effectiveAmount) {
      effectiveAmount = entry.amount;
      winningSourceId = entry.sourceId;
      winningSourceLabelPt = entry.sourceLabelPt;
    }
  }

  return {
    damageType,
    effectiveAmount,
    winningSourceId,
    winningSourceLabelPt,
    stacked: false,
    contributions,
  };
}
