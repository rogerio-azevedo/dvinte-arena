import type {
  EquipmentComposition,
  SpecialMaterialId,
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
  totalPriceCp: number;
  priceBreakdown: PriceBreakdownLine[];
  weightLb: number;
  bonuses: TypedBonus[];
  notesPt: string[];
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
  bonusEquivalent: number;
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

export function composedWeaponId(composition: EquipmentComposition): string {
  const { baseId, masterwork, materialId, enhancement, specialAbilityIds } = composition;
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
  return parts.join("--");
}

/**
 * Compõe deterministicamente preço, peso, nome e bônus de uma arma SRD 3.5
 * sem explosão cartesiana de registros no catálogo.
 */
export function composeWeapon(
  base: WeaponEntry,
  input: Omit<EquipmentComposition, "baseId">,
  specialAbilityCatalog: ReadonlyMap<string, WeaponSpecialAbilitySpec> = new Map(),
): ComposedWeaponResult {
  if (base.price.kind !== "priced") {
    throw new Error(`Arma ${base.id} não possui preço base comercializável.`);
  }

  const enhancement = input.enhancement ?? 0;
  const specialAbilityIds = input.specialAbilityIds ?? [];
  const materialId = input.materialId;

  if (!Number.isInteger(enhancement) || enhancement < 0 || enhancement > 5) {
    throw new Error(`Aprimoramento inválido para arma: ${enhancement}.`);
  }
  if (specialAbilityIds.length > 0 && enhancement < 1) {
    throw new Error("Propriedades mágicas especiais exigem ao menos +1 de aprimoramento.");
  }

  let abilityEquivalent = 0;
  const resolvedAbilities: WeaponSpecialAbilitySpec[] = [];
  for (const abilityId of specialAbilityIds) {
    const spec = specialAbilityCatalog.get(abilityId);
    if (!spec) throw new Error(`Propriedade especial desconhecida: ${abilityId}`);
    abilityEquivalent += spec.bonusEquivalent;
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
  let weightLb = base.weightLb;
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
    breakdown.push({
      labelPt: "Adamantina (inclui obra-prima)",
      amountCp: 3_000 * 100,
    });
    notesPt.push("Ignora dureza menor que 20 ao golpear objetos.");
  } else if (materialId === "mithral") {
    if (base.properties.materialBase !== "metal") {
      throw new Error(`A arma ${base.namePt} não é majoritariamente de metal para usar mithral.`);
    }
    const mithralCp = Math.round(base.weightLb * 500 * 100);
    breakdown.push({
      labelPt: `Mithral (500 PO/lb., inclui obra-prima)`,
      amountCp: mithralCp,
    });
    weightLb = base.weightLb / 2;
    notesPt.push("Metade do peso original.");
  } else if (materialId === "darkwood") {
    if (base.properties.materialBase !== "wood") {
      throw new Error(`A arma ${base.namePt} não é de madeira para usar madeira negra.`);
    }
    breakdown.push({ labelPt: "Obra-prima (arma)", amountCp: MASTERWORK_WEAPON_CP });
    breakdown.push({
      labelPt: "Madeira negra (+10 PO/lb.)",
      amountCp: Math.round(base.weightLb * 10 * 100),
    });
    weightLb = base.weightLb / 2;
    notesPt.push("Metade do peso original.");
  } else if (materialId === "alchemical-silver") {
    if (base.properties.materialBase !== "metal" && base.properties.materialBase !== "mixed") {
      throw new Error(`A arma ${base.namePt} não aceita prata alquímica.`);
    }
    const silverGp = base.properties.twoHanded ? 180 : base.properties.light ? 20 : 90;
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

  return {
    composedId: composedWeaponId({
      baseId: base.id,
      masterwork: isMasterwork,
      materialId,
      enhancement,
      specialAbilityIds,
    }),
    baseId: base.id,
    namePt: ptParts.join(" "),
    nameEn: enParts.join(" "),
    magical: isMagical,
    masterwork: isMasterwork,
    materialId,
    enhancement,
    equivalentBonus,
    totalPriceCp,
    priceBreakdown: breakdown,
    weightLb,
    bonuses,
    notesPt,
  };
}
