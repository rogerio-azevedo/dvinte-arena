import {RETURNING_ID,THROWING_ID,returningForgeEligible} from "./throwing-property";
import {BRILLIANT_ENERGY_PROPERTY_ID,brilliantEnergyForgeEligible} from "./weapon-v10-eligibility";
import {
  isDragonhideEligibleBase,
  WILD_PROPERTY_ID,
} from "@/lib/rules/wild-shape-equipment";
import { BANE_DESIGNATIONS, BANE_PROPERTY_ID, baneDesignationToken, validateBaneConfiguration, type BaneDesignation } from "./bane-designation";
import type {
  ArmorEntry,
  EquipmentAbilityEntry,
  EquipmentComposition,
  ShieldEntry,
  SpecialMaterialId,
  SpellEntry,
  TypedBonus,
  WeaponEntry,
} from "./schema";

export interface PriceBreakdownLine {
  labelPt: string;
  amountCp: number;
}

export interface ComposedWeaponResult {
  composedId: string;
  baseId: string;
  namePt: string;
  nameEn: string;
  magical: boolean;
  masterwork: boolean;
  materialId?: SpecialMaterialId;
  enhancement: number;
  equivalentBonus: number;
  baneDesignation?: BaneDesignation;
  totalPriceCp: number;
  priceBreakdown: PriceBreakdownLine[];
  weightLb: number;
  bonuses: TypedBonus[];
  notesPt: string[];
}

export interface ComposedProtectionResult {
  composedId: string;
  baseId: string;
  slot: "armor" | "shield";
  namePt: string;
  nameEn: string;
  magical: boolean;
  masterwork: boolean;
  materialId?: SpecialMaterialId;
  enhancement: number;
  equivalentBonus: number;
  effectiveCategory: "light" | "medium" | "heavy" | "buckler" | "tower" | "extra";
  armorOrShieldBonus: number;
  maxDex: number | null;
  checkPenalty: number;
  spellFailure: number;
  totalPriceCp: number;
  priceBreakdown: PriceBreakdownLine[];
  weightLb: number;
  bonuses: TypedBonus[];
  notesPt: string[];
}

export interface ComposedScrollResult {
  composedId: string;
  spellId: string;
  tradition: "arcane" | "divine";
  spellLevel: number;
  casterLevel: number;
  namePt: string;
  nameEn: string;
  totalPriceCp: number;
  priceBreakdown: PriceBreakdownLine[];
}

/** Tabela SRD 3.5 de custo de aprimoramento mágico de armas (em peças de ouro -> cobre). */
export const WEAPON_ENHANCEMENT_BONUS_GP = [
  0, 2_000, 8_000, 18_000, 32_000, 50_000, 72_000, 98_000, 128_000, 162_000, 200_000,
] as const;

/** Tabela SRD 3.5 de custo de aprimoramento mágico de armaduras/escudos (em PO). */
export const ARMOR_ENHANCEMENT_BONUS_GP = [
  0, 1_000, 4_000, 9_000, 16_000, 25_000, 36_000, 49_000, 64_000, 81_000, 100_000,
] as const;

export const MASTERWORK_WEAPON_CP = 300 * 100;
export const MASTERWORK_ARMOR_CP = 150 * 100;

export interface WeaponSpecialAbilitySpec {
  id: string;
  namePt: string;
  nameEn: string;
  bonusEquivalent?: number;
  flatCp?: number;
}

export const MATERIAL_LABEL_PT: Record<SpecialMaterialId, string> = {
  adamantine: "adamantina",
  darkwood: "madeira negra",
  dragonhide: "couro de dragão",
  "cold-iron": "ferro frio",
  mithral: "mithral",
  "alchemical-silver": "prata alquímica",
};

const MATERIAL_LABEL_EN: Record<SpecialMaterialId, string> = {
  adamantine: "adamantine",
  darkwood: "darkwood",
  dragonhide: "dragonhide",
  "cold-iron": "cold iron",
  mithral: "mithral",
  "alchemical-silver": "alchemical silver",
};

export function composedEquipmentId(composition: EquipmentComposition): string {
  const { baseId, masterwork, materialId, enhancement, specialAbilityIds } = composition;
  const bane = validateBaneConfiguration(specialAbilityIds, composition.baneDesignation);
  if (!masterwork && !materialId && enhancement === 0 && specialAbilityIds.length === 0) {
    return baseId;
  }
  if (!materialId && specialAbilityIds.length === 0) {
    if (enhancement > 0) return `plus${enhancement}-${baseId}`;
    if (masterwork) return `mw-${baseId}`;
  }
  const parts = [baseId];
  if (materialId) parts.push(`mat-${materialId}`);
  if (enhancement > 0) parts.push(`plus${enhancement}`);
  else if (masterwork) parts.push("mw");
  for (const abilityId of [...specialAbilityIds].sort()) {
    parts.push(`ab-${abilityId}`);
  }
  if (bane) parts.push("bane-"+baneDesignationToken(bane));
  return parts.join("--");
}

export const composedWeaponId = composedEquipmentId;

function abilityPricingFromEntry(spec: WeaponSpecialAbilitySpec | EquipmentAbilityEntry): {
  namePt: string;
  nameEn: string;
  bonusEquivalent: number;
  flatCp: number;
} {
  if ("pricing" in spec) {
    return {
      namePt: spec.namePt,
      nameEn: spec.nameEn,
      bonusEquivalent: spec.pricing.kind === "bonus-equivalent" ? spec.pricing.bonusEquivalent : 0,
      flatCp: spec.pricing.kind === "flat-cp" ? spec.pricing.amountCp : 0,
    };
  }
  return {
    namePt: spec.namePt,
    nameEn: spec.nameEn,
    bonusEquivalent: spec.bonusEquivalent ?? 0,
    flatCp: spec.flatCp ?? 0,
  };
}

/**
 * Compõe deterministicamente preço, peso, nome e bônus de uma arma SRD 3.5
 * sem explosão cartesiana de registros no catálogo.
 */
export function composeWeapon(
  base: WeaponEntry,
  input: Omit<EquipmentComposition, "baseId">,
  specialAbilityCatalog: ReadonlyMap<string, WeaponSpecialAbilitySpec | EquipmentAbilityEntry> = new Map(),
  options: { legacyReadOnlyV8?: boolean } = {},
): ComposedWeaponResult {
  if (base.price.kind !== "priced") {
    throw new Error(`Arma ${base.id} não possui preço base comercializável.`);
  }

  const enhancement = input.enhancement ?? 0;
  const specialAbilityIds = input.specialAbilityIds ?? [];
  const materialId = input.materialId;
  const baneDesignation = validateBaneConfiguration(specialAbilityIds, input.baneDesignation);

  if (!Number.isInteger(enhancement) || enhancement < 0 || enhancement > 5) {
    throw new Error(`Aprimoramento inválido para arma: ${enhancement}.`);
  }
  if (specialAbilityIds.length > 0 && enhancement < 1) {
    throw new Error("Propriedades mágicas especiais exigem ao menos +1 de aprimoramento.");
  }

  const weaponTarget = base.attackKind === "ranged" ? "ranged-weapon" : "melee-weapon";
  let abilityEquivalent = 0;
  let abilityFlatCp = 0;
  const resolvedAbilities: ReturnType<typeof abilityPricingFromEntry>[] = [];
  for (const abilityId of specialAbilityIds) {
    const rawSpec = specialAbilityCatalog.get(abilityId);
    if (!rawSpec) throw new Error(`Propriedade especial desconhecida: ${abilityId}`);
    const returningEligible=abilityId===RETURNING_ID&&returningForgeEligible(base.id,base.attackKind,specialAbilityIds);
    if(!options.legacyReadOnlyV8 && abilityId===RETURNING_ID&&!returningEligible)throw new Error("Retorno exige uma arma de arremesso ou a propriedade Arremessável.");
    if(!options.legacyReadOnlyV8 && (abilityId===THROWING_ID||abilityId===RETURNING_ID) && specialAbilityIds.filter(id=>id===abilityId).length!==1)throw new Error("Propriedade especial duplicada.");
    if(!options.legacyReadOnlyV8 && abilityId===THROWING_ID && ["unarmed-strike","gauntlet"].includes(base.id))throw new Error("Arremessável exige arma física empunhada.");
    if ("appliesTo" in rawSpec && !rawSpec.appliesTo.includes(weaponTarget) && !returningEligible) {
      throw new Error(
        `A propriedade ${rawSpec.namePt} não se aplica a armas ${base.attackKind === "ranged" ? "à distância" : "corpo a corpo"}.`,
      );
    }
    if (!options.legacyReadOnlyV8 && abilityId === BRILLIANT_ENERGY_PROPERTY_ID && !brilliantEnergyForgeEligible(base.id,base.attackKind)) {
      throw new Error("Energia Brilhante exige arma corpo a corpo, de arremesso ou munição (não o arco, besta ou funda).");
    }
    if (abilityId === "ability-weap-vorpal" && !base.damageTypes.includes("slashing")) {
      throw new Error("Vorpal exige arma corpo a corpo cortante.");
    }
    if (!options.legacyReadOnlyV8 && (abilityId === "ability-weap-disruption" || abilityId === "ability-weap-vicious") && specialAbilityIds.filter(id => id === abilityId).length !== 1) {
      throw new Error("Propriedade especial duplicada.");
    }
    if (!options.legacyReadOnlyV8 && abilityId === "ability-weap-disruption" && (base.attackKind !== "melee" || !base.damageTypes.includes("bludgeoning"))) {
      throw new Error("Disruption exige arma corpo a corpo de concussão.");
    }
    if (!options.legacyReadOnlyV8 && abilityId === "ability-weap-vicious" && base.attackKind !== "melee") {
      throw new Error("Vicious exige arma corpo a corpo.");
    }
    const spec = abilityPricingFromEntry(rawSpec);
    abilityEquivalent += spec.bonusEquivalent;
    abilityFlatCp += spec.flatCp;
    resolvedAbilities.push(spec);
  }

  const equivalentBonus = enhancement + abilityEquivalent;
  if (equivalentBonus > 10) {
    throw new Error(
      `Bônus equivalente total (+${equivalentBonus}) excede o limite de +10 do SRD 3.5.`,
    );
  }

  const materialIncludesMasterwork =
    materialId === "adamantine" || materialId === "mithral" || materialId === "darkwood";
  const isMasterwork = Boolean(input.masterwork || enhancement > 0 || materialIncludesMasterwork);
  const isMagical = enhancement > 0;

  const breakdown: PriceBreakdownLine[] = [];
  const notesPt: string[] = [];
  let weightLb = base.weightLb ?? 0;
  let baseCostCp = base.price.amountCp;

  if (materialId === "cold-iron") {
    if (base.properties.materialBase !== "metal" && base.properties.materialBase !== "mixed") {
      throw new Error(`A arma ${base.namePt} não pode ser forjada em ferro frio.`);
    }
    baseCostCp = base.price.amountCp * 2;
    breakdown.push({ labelPt: `${base.namePt} (ferro frio, 2× base)`, amountCp: baseCostCp });
  } else {
    breakdown.push({ labelPt: base.namePt, amountCp: baseCostCp });
  }

  if (materialId === "adamantine") {
    if (base.properties.materialBase !== "metal" && base.properties.materialBase !== "mixed") {
      throw new Error(`A arma ${base.namePt} não pode ser forjada em adamantina.`);
    }
    const costGp = base.properties.ammunition ? 60 * (base.packQuantity ?? 1) : 3_000;
    breakdown.push({
      labelPt: "Adamantina (inclui obra-prima)",
      amountCp: costGp * 100,
    });
    notesPt.push("Ignora dureza menor que 20 ao golpear objetos.");
  } else if (materialId === "mithral") {
    if (base.properties.materialBase !== "metal") {
      throw new Error(`A arma ${base.namePt} não é majoritariamente de metal para usar mithral.`);
    }
    const mithralCp = Math.round(weightLb * 500 * 100);
    breakdown.push({
      labelPt: "Mithral (500 PO/lb., inclui obra-prima)",
      amountCp: mithralCp,
    });
    weightLb = weightLb / 2;
    notesPt.push("Metade do peso original.");
  } else if (materialId === "darkwood") {
    if (base.properties.materialBase !== "wood") {
      throw new Error(`A arma ${base.namePt} não é de madeira para usar madeira negra.`);
    }
    breakdown.push({ labelPt: "Obra-prima (arma)", amountCp: MASTERWORK_WEAPON_CP });
    breakdown.push({
      labelPt: "Madeira negra (+10 PO/lb.)",
      amountCp: Math.round(weightLb * 10 * 100),
    });
    weightLb = weightLb / 2;
    notesPt.push("Metade do peso original.");
  } else if (materialId === "alchemical-silver") {
    if (base.properties.materialBase !== "metal" && base.properties.materialBase !== "mixed") {
      throw new Error(`A arma ${base.namePt} não aceita prata alquímica.`);
    }
    const silverGp = base.properties.ammunition
      ? 2 * (base.packQuantity ?? 1)
      : base.properties.twoHanded
        ? 180
        : base.properties.light
          ? 20
          : 90;
    breakdown.push({ labelPt: "Prata alquímica", amountCp: silverGp * 100 });
    notesPt.push("−1 no dano (mínimo 1); supera RD/prata.");
  } else if (materialId === "dragonhide") {
    throw new Error("Couro de dragão aplica-se apenas a armaduras e escudos.");
  }

  if (isMasterwork && !materialIncludesMasterwork) {
    breakdown.push({ labelPt: "Obra-prima (arma)", amountCp: MASTERWORK_WEAPON_CP });
  }

  if (equivalentBonus > 0) {
    const magicGp = WEAPON_ENHANCEMENT_BONUS_GP[equivalentBonus]!;
    breakdown.push({
      labelPt:
        specialAbilityIds.length > 0
          ? `Encantamento mágico (equivalente +${equivalentBonus})`
          : `Aprimoramento mágico +${enhancement}`,
      amountCp: magicGp * 100,
    });
    if (materialId === "cold-iron") {
      breakdown.push({ labelPt: "Sobretaxa mágica de ferro frio", amountCp: 2_000 * 100 });
    }
  }
  if (abilityFlatCp > 0) {
    breakdown.push({ labelPt: "Propriedades especiais (valor fixo)", amountCp: abilityFlatCp });
  }

  const totalPriceCp = breakdown.reduce((sum, line) => sum + line.amountCp, 0);

  const bonuses: TypedBonus[] = [...base.bonuses];
  if (enhancement > 0) {
    bonuses.push({ target: "attack", bonusType: "enhancement", amount: enhancement });
    bonuses.push({ target: "damage", bonusType: "enhancement", amount: enhancement });
  } else if (isMasterwork) {
    bonuses.push({ target: "attack", bonusType: "masterwork", amount: 1 });
  }
  if (materialId === "alchemical-silver") {
    bonuses.push({ target: "damage", bonusType: "untyped", amount: -1 });
  }

  const ptParts = [base.namePt];
  const enParts = [base.nameEn];
  if (materialId) {
    ptParts.push(`de ${MATERIAL_LABEL_PT[materialId]}`);
    enParts.unshift(MATERIAL_LABEL_EN[materialId]);
  }
  if (enhancement > 0) {
    ptParts.push(`+${enhancement}`);
    enParts.push(`+${enhancement}`);
  } else if (isMasterwork && !materialId) {
    ptParts.push("obra-prima");
    enParts.unshift("masterwork");
  }
  for (const spec of resolvedAbilities) {
    ptParts.push(spec.namePt);
    enParts.push(spec.nameEn);
  }
  if (baneDesignation) {
    ptParts.push("("+BANE_DESIGNATIONS.find(d=>d.token===baneDesignationToken(baneDesignation))!.labelPt+")");
    enParts.push("("+baneDesignationToken(baneDesignation)+")");
    notesPt.push("Bane: contra o alvo designado, +2 de melhoria efetiva (não soma a outras melhorias incompatíveis) e 2d6 de dano na mesma RD; exige arma primária física certificada.");
  } else if(specialAbilityIds.includes(BANE_PROPERTY_ID)) {
    notesPt.push("Designação antiga ausente: Bane não concede bônus até reconciliação explícita.");
  }

  if(specialAbilityIds.includes("ability-weap-speed")&&base.attackKind==="ranged"&&!["longbow","longbow-composite","shortbow","shortbow-composite"].includes(base.id)) {
    notesPt.push("Velocidade à distância: o golpe extra está integrado apenas em arcos; bestas, fundas e armas arremessadas aguardam economia de recarga e posse.");
  }
  return {
    composedId: composedEquipmentId({
      baseId: base.id,
      masterwork: isMasterwork,
      materialId,
      enhancement,
      specialAbilityIds,
      ...(baneDesignation?{baneDesignation}:{}),
    }),
    baseId: base.id,
    namePt: ptParts.join(" "),
    nameEn: enParts.join(" "),
    magical: isMagical,
    masterwork: isMasterwork,
    materialId,
    enhancement,
    equivalentBonus,
    ...(baneDesignation?{baneDesignation}:{}),
    totalPriceCp,
    priceBreakdown: breakdown,
    weightLb,
    bonuses,
    notesPt,
  };
}

/**
 * Compõe deterministicamente armaduras e escudos SRD 3.5 (obra-prima, materiais especiais,
 * aprimoramento +1..+5 e habilidades especiais com equivalência de bônus ou custo fixo em PO).
 */
export function composeProtection(
  base: ArmorEntry | ShieldEntry,
  input: Omit<EquipmentComposition, "baseId">,
  specialAbilityCatalog: ReadonlyMap<string, WeaponSpecialAbilitySpec | EquipmentAbilityEntry> = new Map(),
): ComposedProtectionResult {
  if (base.price.kind !== "priced") {
    throw new Error(`Proteção ${base.id} não possui preço base comercializável.`);
  }
  if(input.baneDesignation!==undefined)throw new Error("Designação Bane aplica-se somente a armas.");
  const isArmor = base.kind === "armor";
  const category = isArmor ? base.armorCategory : base.shieldCategory;
  if (category === "extra") {
    throw new Error(`${base.namePt} é um acessório extra, não uma armadura/escudo base.`);
  }

  const enhancement = input.enhancement ?? 0;
  const specialAbilityIds = input.specialAbilityIds ?? [];
  const materialId = input.materialId;

  if (!Number.isInteger(enhancement) || enhancement < 0 || enhancement > 5) {
    throw new Error(`Aprimoramento inválido para proteção: ${enhancement}.`);
  }
  if (specialAbilityIds.length > 0 && enhancement < 1) {
    throw new Error("Propriedades mágicas especiais exigem ao menos +1 de aprimoramento.");
  }

  let abilityEquivalent = 0;
  let abilityFlatCp = 0;
  const resolvedAbilities: ReturnType<typeof abilityPricingFromEntry>[] = [];
  for (const abilityId of specialAbilityIds) {
    const rawSpec = specialAbilityCatalog.get(abilityId);
    if (!rawSpec) throw new Error(`Propriedade especial desconhecida: ${abilityId}`);
    if (
      "appliesTo" in rawSpec &&
      !rawSpec.appliesTo.includes(isArmor ? "armor" : "shield")
    ) {
      throw new Error(
        `A propriedade ${rawSpec.namePt} não se aplica a ${isArmor ? "armaduras" : "escudos"}.`,
      );
    }
    const spec = abilityPricingFromEntry(rawSpec);
    abilityEquivalent += spec.bonusEquivalent;
    abilityFlatCp += spec.flatCp;
    resolvedAbilities.push(spec);
  }

  const equivalentBonus = enhancement + abilityEquivalent;
  if (equivalentBonus > 10) {
    throw new Error(
      `Bônus equivalente total (+${equivalentBonus}) excede o limite de +10 do SRD 3.5.`,
    );
  }

  const materialIncludesMasterwork =
    materialId === "adamantine" ||
    materialId === "mithral" ||
    materialId === "darkwood" ||
    materialId === "dragonhide";
  const isMasterwork = Boolean(input.masterwork || enhancement > 0 || materialIncludesMasterwork);
  const isMagical = enhancement > 0;

  const breakdown: PriceBreakdownLine[] = [];
  const notesPt: string[] = [];
  let weightLb = base.weightLb;
  let effectiveCategory = category;
  let maxDex = base.maxDex;
  let checkPenalty = base.checkPenalty;
  let spellFailure = base.spellFailure;
  const bonuses: TypedBonus[] = [...base.bonuses];

  if (materialId === "dragonhide") {
    if (!isDragonhideEligibleBase(base.id)) {
      throw new Error(
        `Couro de dragão (SRD 3.5) aplica-se apenas a gibão de peles, peitoral, loriga segmentada, meia-armadura, armadura completa e escudos leves/pesados (não a ${base.namePt}).`,
      );
    }
    const dragonhideTotalCp = (base.price.amountCp + MASTERWORK_ARMOR_CP) * 2;
    breakdown.push({
      labelPt: `${base.namePt} de couro de dragão (2× obra-prima)`,
      amountCp: dragonhideTotalCp,
    });
    checkPenalty = Math.min(0, checkPenalty + 1);
    notesPt.push("Não contém metal; druidas podem vestir sem penalidade.");
  } else {
    breakdown.push({ labelPt: base.namePt, amountCp: base.price.amountCp });

    if (materialId === "adamantine") {
      if (base.materialBase !== "metal" || !isArmor) {
        throw new Error(`Adamantina aplica-se a armaduras metálicas (não a ${base.namePt}).`);
      }
      const adamantineGp = category === "light" ? 5_000 : category === "medium" ? 10_000 : 15_000;
      const dr = category === "light" ? 1 : category === "medium" ? 2 : 3;
      breakdown.push({
        labelPt: "Adamantina (inclui obra-prima)",
        amountCp: adamantineGp * 100,
      });
      checkPenalty = Math.min(0, checkPenalty + 1);
      bonuses.push({ target: "damage-reduction", bonusType: "untyped", amount: dr });
      notesPt.push(`Concede RD ${dr}/—.`);
    } else if (materialId === "mithral") {
      if (base.materialBase !== "metal") {
        throw new Error(`Mithral aplica-se apenas a armaduras/escudos metálicos (${base.namePt}).`);
      }
      const mithralGp = !isArmor
        ? 1_000
        : category === "light"
          ? 1_000
          : category === "medium"
            ? 4_000
            : 9_000;
      breakdown.push({ labelPt: "Mithral (inclui obra-prima)", amountCp: mithralGp * 100 });
      weightLb = weightLb / 2;
      if (isArmor) {
        if (category === "heavy") effectiveCategory = "medium";
        else if (category === "medium") effectiveCategory = "light";
      }
      if (maxDex !== null) maxDex += 2;
      checkPenalty = Math.min(0, checkPenalty + 3);
      spellFailure = Math.max(0, spellFailure - 10);
      notesPt.push("Uma categoria mais leve (se armadura), +2 Des máx., −3 penalidade, −10% falha arcana e metade do peso.");
    } else if (materialId === "darkwood") {
      if (base.materialBase !== "wood" || isArmor) {
        throw new Error(`Madeira negra aplica-se apenas a escudos de madeira (${base.namePt}).`);
      }
      breakdown.push({ labelPt: "Obra-prima (escudo)", amountCp: MASTERWORK_ARMOR_CP });
      breakdown.push({
        labelPt: "Madeira negra (+10 PO/lb.)",
        amountCp: Math.round(weightLb * 10 * 100),
      });
      weightLb = weightLb / 2;
      checkPenalty = Math.min(0, checkPenalty + 2);
      notesPt.push("Penalidade de armadura reduzida em 2; metade do peso original.");
    } else if (materialId === "cold-iron" || materialId === "alchemical-silver") {
      throw new Error(`${MATERIAL_LABEL_PT[materialId]} aplica-se apenas a armas.`);
    }

    if (isMasterwork && !materialIncludesMasterwork) {
      breakdown.push({
        labelPt: isArmor ? "Obra-prima (armadura)" : "Obra-prima (escudo)",
        amountCp: MASTERWORK_ARMOR_CP,
      });
      checkPenalty = Math.min(0, checkPenalty + 1);
    }
  }

  if (equivalentBonus > 0) {
    const magicGp = ARMOR_ENHANCEMENT_BONUS_GP[equivalentBonus]!;
    breakdown.push({
      labelPt:
        specialAbilityIds.length > 0
          ? `Encantamento mágico (equivalente +${equivalentBonus})`
          : `Aprimoramento mágico +${enhancement}`,
      amountCp: magicGp * 100,
    });
  }
  if (abilityFlatCp > 0) {
    breakdown.push({ labelPt: "Propriedades especiais (valor fixo)", amountCp: abilityFlatCp });
  }

  if (specialAbilityIds.includes(WILD_PROPERTY_ID)) {
    notesPt.push(
      `Selvagem (Wild, SRD 3.5): preserva o bônus de ${isArmor ? "armadura" : "escudo"} e aprimoramento durante Forma Selvagem (sem penalidade de armadura nem limite de DES).`,
    );
  }

  const totalPriceCp = breakdown.reduce((sum, line) => sum + line.amountCp, 0);
  if (enhancement > 0) {
    bonuses.push({ target: "ac", bonusType: "enhancement", amount: enhancement });
  } else if (isMasterwork) {
    bonuses.push({ target: "ac", bonusType: "masterwork", amount: 1 });
  }

  const ptParts = [base.namePt];
  const enParts = [base.nameEn];
  if (materialId) {
    ptParts.push(`de ${MATERIAL_LABEL_PT[materialId]}`);
    enParts.unshift(MATERIAL_LABEL_EN[materialId]);
  }
  if (enhancement > 0) {
    ptParts.push(`+${enhancement}`);
    enParts.push(`+${enhancement}`);
  } else if (isMasterwork && !materialId) {
    ptParts.push("obra-prima");
    enParts.unshift("masterwork");
  }
  for (const spec of resolvedAbilities) {
    ptParts.push(spec.namePt);
    enParts.push(spec.nameEn);
  }

  return {
    composedId: composedEquipmentId({
      baseId: base.id,
      masterwork: isMasterwork,
      materialId,
      enhancement,
      specialAbilityIds,
    }),
    baseId: base.id,
    slot: base.kind,
    namePt: ptParts.join(" "),
    nameEn: enParts.join(" "),
    magical: isMagical,
    masterwork: isMasterwork,
    materialId,
    enhancement,
    equivalentBonus,
    effectiveCategory,
    armorOrShieldBonus: (isArmor ? base.armorBonus : base.shieldBonus) + enhancement,
    maxDex,
    checkPenalty,
    spellFailure,
    totalPriceCp,
    priceBreakdown: breakdown,
    weightLb,
    bonuses,
    notesPt,
  };
}

/**
 * Custos materiais custosos (em peças de cobre) verificados no SRD 3.5 local
 * (`commit c7f30a0ce11a579f75456746f278a4c75f67b4c1`) para composição oficial de pergaminhos,
 * garantindo que pergaminhos nunca sejam vendidos sem o componente material embutido.
 */
export const VERIFIED_SCROLL_MATERIAL_COSTS_CP: Readonly<Record<string, number>> = {
  "raise-dead": 500_000, // 5.000 PO diamantes (pergaminho CL 9 = 6.125 PO)
  resurrection: 1_000_000, // 10.000 PO diamantes (pergaminho CL 13 = 12.275 PO)
  "true-resurrection": 2_500_000, // 25.000 PO diamantes (pergaminho CL 17 = 28.825 PO)
  reincarnate: 100_000, // 1.000 PO óleos raros (pergaminho CL 7 = 1.700 PO)
  restoration: 10_000, // 100 PO pó de diamante (pergaminho CL 7 = 800 PO)
  stoneskin: 25_000, // 250 PO pó de diamante (pergaminho CL 7 = 950 PO)
  "true-seeing": 25_000, // 250 PO unguento ocular (pergaminho CL 9 = 1.375 PO)
  identify: 10_000, // 100 PO pérola
  "continual-flame": 5_000, // 50 PO pó de rubi
  forcecage: 150_000, // 1.500 PO pó de rubi
};

/** Custos obrigatórios de XP verificados no SRD 3.5 local para composição de pergaminhos (5 PO/XP). */
export const VERIFIED_SCROLL_XP_COSTS: Readonly<Record<string, number>> = {
  "restoration-greater": 500, // 500 XP = 2.500 PO (pergaminho CL 13 = 4.775 PO)
  "limited-wish": 300,
  wish: 5_000,
};

function parseSrdGpCostFromText(text: string): number {
  const matIdx = text.search(/Material Component:/i);
  if (matIdx === -1) return 0;
  const tail = text.slice(matIdx, matIdx + 360);
  const worthMatch =
    tail.match(/worth\s+(?:a\s+total\s+of\s+)?(?:at\s+)?(?:least\s+)?([\d,]+)\s*gp/i) ??
    tail.match(/([\d,]+)\s*gp\s+worth/i);
  if (!worthMatch?.[1]) return 0;
  const gp = Number(worthMatch[1].replace(/,/g, ""));
  return Number.isFinite(gp) && gp > 0 ? Math.round(gp) * 100 : 0;
}

function parseSrdXpCostFromText(text: string): number {
  const xpIdx = text.search(/XP Cost:/i);
  if (xpIdx === -1) return 0;
  const tail = text.slice(xpIdx, xpIdx + 200);
  const xpMatch = tail.match(/([\d,]+)\s*XP/i);
  if (!xpMatch?.[1]) return 0;
  const xp = Number(xpMatch[1].replace(/,/g, ""));
  return Number.isFinite(xp) && xp > 0 ? Math.round(xp) : 0;
}

export function resolveScrollMaterialAndXpCosts(
  spell: SpellEntry,
  explicitXpCost?: number,
): { materialCp: number; xpCost: number } {
  const materialCp =
    (spell.components.materialCostCp && spell.components.materialCostCp > 0
      ? spell.components.materialCostCp
      : undefined) ??
    VERIFIED_SCROLL_MATERIAL_COSTS_CP[spell.id] ??
    (spell.components.material && spell.descriptionEn
      ? parseSrdGpCostFromText(spell.descriptionEn)
      : 0);

  const xpCost =
    explicitXpCost !== undefined
      ? Math.max(0, Math.floor(explicitXpCost))
      : VERIFIED_SCROLL_XP_COSTS[spell.id] ??
        (spell.components.xpCost && spell.descriptionEn
          ? parseSrdXpCostFromText(spell.descriptionEn)
          : 0);

  return { materialCp, xpCost };
}

/**
 * Calcula preço oficial SRD 3.5 de um pergaminho para qualquer magia do compêndio
 * sem gerar centenas de registros duplicados:
 * preço base = max(0,5; círculo) × nível de conjurador × 25 PO + componente material + XP × 5 PO.
 */
export function composeScroll(
  spell: SpellEntry,
  options: {
    tradition: "arcane" | "divine";
    spellLevel: number;
    casterLevel?: number;
    xpCost?: number;
  },
): ComposedScrollResult {
  const { tradition, spellLevel } = options;
  if (!Number.isInteger(spellLevel) || spellLevel < 0 || spellLevel > 9) {
    throw new Error(`Círculo inválido para pergaminho: ${spellLevel}.`);
  }
  const minCl = spellLevel === 0 ? 1 : spellLevel * 2 - 1;
  const casterLevel = options.casterLevel ?? minCl;
  if (!Number.isInteger(casterLevel) || casterLevel < minCl) {
    throw new Error(
      `Nível de conjurador (${casterLevel}) abaixo do mínimo (${minCl}) para círculo ${spellLevel}.`,
    );
  }

  const effectiveLevel = spellLevel === 0 ? 0.5 : spellLevel;
  const baseCp = Math.round(effectiveLevel * casterLevel * 25 * 100);
  const { materialCp, xpCost } = resolveScrollMaterialAndXpCosts(spell, options.xpCost);
  const xpCp = xpCost * 5 * 100;

  const breakdown: PriceBreakdownLine[] = [
    {
      labelPt: `Pergaminho ${tradition === "arcane" ? "arcano" : "divino"} (círculo ${spellLevel}, NC ${casterLevel})`,
      amountCp: baseCp,
    },
  ];
  if (materialCp > 0) breakdown.push({ labelPt: "Componente material custoso", amountCp: materialCp });
  if (xpCp > 0) breakdown.push({ labelPt: "Custo de XP (5 PO/XP)", amountCp: xpCp });

  return {
    composedId: `scroll-${tradition}-${spell.id}-cl${casterLevel}`,
    spellId: spell.id,
    tradition,
    spellLevel,
    casterLevel,
    namePt: `Pergaminho de ${spell.namePt} (${tradition === "arcane" ? "arcano" : "divino"}, NC ${casterLevel})`,
    nameEn: `Scroll of ${spell.nameEn} (${tradition}, CL ${casterLevel})`,
    totalPriceCp: breakdown.reduce((sum, line) => sum + line.amountCp, 0),
    priceBreakdown: breakdown,
  };
}
