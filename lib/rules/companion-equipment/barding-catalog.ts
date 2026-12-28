import armorsShard from "@/lib/data/compendium/generated/armors.json";
import type { Size } from "@/lib/rules/types";
import { getCompanionSpeciesAnatomy } from "./anatomy";
import type {
  CompanionArmorCategory,
  CompanionBardingCatalogEntry,
  CompanionBardingMaterialId,
  CompanionBardingSizeModifier,
  CompanionBardingSpec,
  CompanionBaseArmorId,
  CompanionEquipmentBlocker,
  CompanionPriceBreakdownLine,
} from "./types";

interface RawSrdArmorEntry {
  id: string;
  namePt: string;
  nameEn: string;
  armorCategory: "light" | "medium" | "heavy" | "extra";
  armorBonus: number;
  maxDex: number | null;
  checkPenalty: number;
  spellFailure: number;
  weightLb: number;
  price: { kind: string; amountCp?: number };
  materialBase: string;
}

export interface CompanionBaseArmorSpec {
  id: CompanionBaseArmorId;
  namePt: string;
  nameEn: string;
  category: CompanionArmorCategory;
  armorBonus: number;
  maxDex: number | null;
  checkPenalty: number;
  arcaneSpellFailure: number;
  weightLb: number;
  priceCp: number;
  /** True somente para armaduras primariamente metálicas (elegíveis a Mithral; `armor-hide` e `studded-leather` são couro/peles). */
  primarilyMetal: boolean;
  /** True quando contém partes metálicas (ex.: rebites em couro batido). */
  containsMetal: boolean;
  /** Elegível para Couro de Dragão conforme SRD 3.5 special-materials.md. */
  dragonhideEligible: boolean;
  /** Tempo base humanoide para vestir (Tabela 7-7, em minutos; barda = 5×). */
  humanoidDonMinutes: number;
  /** Tempo base humanoide para retirar (Tabela 7-7, em minutos; barda = 5×). */
  humanoidRemoveMinutes: number;
}

const VALID_BASE_ARMOR_ORDER: readonly CompanionBaseArmorId[] = [
  "padded",
  "leather",
  "studded-leather",
  "chain-shirt",
  "armor-hide",
  "scale-mail",
  "chainmail",
  "breastplate",
  "splint-mail",
  "banded-mail",
  "half-plate",
  "full-plate",
] as const;

const PRIMARILY_METAL_BASE_ARMORS = new Set<CompanionBaseArmorId>([
  "chain-shirt",
  "scale-mail",
  "chainmail",
  "breastplate",
  "splint-mail",
  "banded-mail",
  "half-plate",
  "full-plate",
]);

const CONTAINS_METAL_BASE_ARMORS = new Set<CompanionBaseArmorId>([
  "studded-leather",
  ...PRIMARILY_METAL_BASE_ARMORS,
]);

const DRAGONHIDE_ELIGIBLE_BARDING_BASES = new Set<CompanionBaseArmorId>([
  "armor-hide",
  "breastplate",
  "banded-mail",
  "half-plate",
  "full-plate",
]);

/** Tabela 7-7 (PHB 3.5 p. 105): tempos base em minutos para vestir/retirar (barda = 5×, PHB p. 111). */
const HUMANOID_DON_REMOVE_MINUTES: Readonly<
  Record<CompanionBaseArmorId, { don: number; remove: number }>
> = {
  padded: { don: 1, remove: 1 },
  leather: { don: 1, remove: 1 },
  "studded-leather": { don: 1, remove: 1 },
  "chain-shirt": { don: 1, remove: 1 },
  "armor-hide": { don: 1, remove: 1 },
  "scale-mail": { don: 4, remove: 1 },
  chainmail: { don: 4, remove: 1 },
  breastplate: { don: 4, remove: 1 },
  "splint-mail": { don: 4, remove: 1 },
  "banded-mail": { don: 4, remove: 1 },
  "half-plate": { don: 4, remove: 3 }, // 1d4+1 min (média/referência 3 min humanoide)
  "full-plate": { don: 4, remove: 3 },
};

export const MASTERWORK_BARDING_SURCHARGE_CP = 15_000; // 150 PO (DMG p. 217: não multiplicado por tamanho/forma)

export const MITHRAL_BARDING_SURCHARGE_CP: Readonly<Record<CompanionArmorCategory, number>> = {
  light: 100_000, // +1.000 PO (inclui obra-prima)
  medium: 400_000, // +4.000 PO (inclui obra-prima)
  heavy: 900_000, // +9.000 PO (inclui obra-prima)
};

/**
 * Tabela PHB 3.5 p. 103 / p. 111 ("Armaduras para Criaturas Incomuns", coluna Não Humanoide).
 */
export const NONHUMANOID_BARDING_SIZE_MODIFIERS: Readonly<
  Record<Size, CompanionBardingSizeModifier>
> = {
  fine: { size: "fine", bodyForm: "nonhumanoid", costMultiplier: 1, weightMultiplier: 0.1, armorBonusDivisor: 2 },
  diminutive: { size: "diminutive", bodyForm: "nonhumanoid", costMultiplier: 1, weightMultiplier: 0.1, armorBonusDivisor: 2 },
  tiny: { size: "tiny", bodyForm: "nonhumanoid", costMultiplier: 1, weightMultiplier: 0.1, armorBonusDivisor: 2 },
  small: { size: "small", bodyForm: "nonhumanoid", costMultiplier: 2, weightMultiplier: 0.5, armorBonusDivisor: 1 },
  medium: { size: "medium", bodyForm: "nonhumanoid", costMultiplier: 2, weightMultiplier: 1, armorBonusDivisor: 1 },
  large: { size: "large", bodyForm: "nonhumanoid", costMultiplier: 4, weightMultiplier: 2, armorBonusDivisor: 1 },
  huge: { size: "huge", bodyForm: "nonhumanoid", costMultiplier: 8, weightMultiplier: 5, armorBonusDivisor: 1 },
  gargantuan: { size: "gargantuan", bodyForm: "nonhumanoid", costMultiplier: 16, weightMultiplier: 8, armorBonusDivisor: 1 },
  colossal: { size: "colossal", bodyForm: "nonhumanoid", costMultiplier: 32, weightMultiplier: 12, armorBonusDivisor: 1 },
};

const SIZE_LABEL_PT: Readonly<Record<Size, string>> = {
  fine: "Minúsculo",
  diminutive: "Diminuto",
  tiny: "Miúdo",
  small: "Pequeno",
  medium: "Médio",
  large: "Grande",
  huge: "Enorme",
  gargantuan: "Imenso",
  colossal: "Colossal",
};

const SIZE_LABEL_EN: Readonly<Record<Size, string>> = {
  fine: "Fine",
  diminutive: "Diminutive",
  tiny: "Tiny",
  small: "Small",
  medium: "Medium",
  large: "Large",
  huge: "Huge",
  gargantuan: "Gargantuan",
  colossal: "Colossal",
};

const rawArmorById = new Map<string, RawSrdArmorEntry>(
  (armorsShard as RawSrdArmorEntry[]).map((entry) => [entry.id, entry]),
);

function buildBaseArmorCatalog(): readonly CompanionBaseArmorSpec[] {
  const out: CompanionBaseArmorSpec[] = [];
  for (const id of VALID_BASE_ARMOR_ORDER) {
    const raw = rawArmorById.get(id);
    if (!raw || raw.armorCategory === "extra" || raw.price.kind !== "priced" || raw.price.amountCp === undefined) {
      throw new Error(`Armadura SRD base ausente ou inválida no compêndio local: ${id}`);
    }
    const donRemove = HUMANOID_DON_REMOVE_MINUTES[id];
    out.push({
      id,
      namePt: raw.namePt,
      nameEn: raw.nameEn,
      category: raw.armorCategory,
      armorBonus: raw.armorBonus,
      maxDex: raw.maxDex,
      checkPenalty: raw.checkPenalty,
      arcaneSpellFailure: raw.spellFailure,
      weightLb: raw.weightLb,
      priceCp: raw.price.amountCp,
      primarilyMetal: PRIMARILY_METAL_BASE_ARMORS.has(id),
      containsMetal: CONTAINS_METAL_BASE_ARMORS.has(id),
      dragonhideEligible: DRAGONHIDE_ELIGIBLE_BARDING_BASES.has(id),
      humanoidDonMinutes: donRemove.don,
      humanoidRemoveMinutes: donRemove.remove,
    });
  }
  return out;
}

export const COMPANION_BASE_ARMORS: readonly CompanionBaseArmorSpec[] = buildBaseArmorCatalog();

const BASE_ARMOR_BY_ID = new Map<string, CompanionBaseArmorSpec>(
  COMPANION_BASE_ARMORS.map((entry) => [entry.id, entry]),
);

const BASE_ARMOR_ALIASES: Readonly<Record<string, CompanionBaseArmorId>> = {
  hide: "armor-hide",
  "armor-hide": "armor-hide",
  padded: "padded",
  "armor-padded": "padded",
  leather: "leather",
  "armor-leather": "leather",
  "studded-leather": "studded-leather",
  "armor-studded-leather": "studded-leather",
  "chain-shirt": "chain-shirt",
  "armor-chain-shirt": "chain-shirt",
  "scale-mail": "scale-mail",
  "armor-scale-mail": "scale-mail",
  chainmail: "chainmail",
  "armor-chainmail": "chainmail",
  breastplate: "breastplate",
  "armor-breastplate": "breastplate",
  "splint-mail": "splint-mail",
  "armor-splint-mail": "splint-mail",
  "banded-mail": "banded-mail",
  "armor-banded-mail": "banded-mail",
  "half-plate": "half-plate",
  "armor-half-plate": "half-plate",
  "full-plate": "full-plate",
  "armor-full-plate": "full-plate",
};

export function normalizeCompanionBaseArmorId(raw: string | null | undefined): CompanionBaseArmorId | null {
  if (!raw) return null;
  return BASE_ARMOR_ALIASES[raw.trim().toLowerCase()] ?? null;
}

export function getCompanionBaseArmor(id: string | null | undefined): CompanionBaseArmorSpec | undefined {
  const normalized = normalizeCompanionBaseArmorId(id);
  return normalized ? BASE_ARMOR_BY_ID.get(normalized) : undefined;
}

export function getNonhumanoidBardingSizeModifier(size: Size): CompanionBardingSizeModifier {
  return NONHUMANOID_BARDING_SIZE_MODIFIERS[size];
}

function roundWeightLb(value: number): number {
  return Math.round(value * 100) / 100;
}

export function companionBardingItemId(spec: CompanionBardingSpec): string {
  const parts = ["barding", spec.size, spec.baseArmorId];
  if (spec.materialId !== "standard") {
    parts.push(`mat-${spec.materialId}`);
  } else if (spec.masterwork) {
    parts.push("mw");
  }
  return parts.join("--");
}

export function parseCompanionBardingItemId(itemId: string | null | undefined): CompanionBardingSpec | null {
  if (!itemId) return null;
  const trimmed = itemId.trim().toLowerCase();
  const parts = trimmed.split("--");
  if (parts.length < 3 || parts.length > 4 || parts[0] !== "barding") return null;
  const size = parts[1] as Size;
  if (!(size in NONHUMANOID_BARDING_SIZE_MODIFIERS)) return null;
  const baseArmorId = normalizeCompanionBaseArmorId(parts[2]);
  if (!baseArmorId) return null;
  let masterwork = false;
  let materialId: CompanionBardingMaterialId = "standard";
  if (parts.length === 4) {
    const mod = parts[3]!;
    if (mod === "mw") {
      masterwork = true;
    } else if (mod === "mat-mithral") {
      materialId = "mithral";
      masterwork = true;
    } else if (mod === "mat-dragonhide") {
      materialId = "dragonhide";
      masterwork = true;
    } else {
      return null;
    }
  }
  return {
    baseArmorId,
    size,
    bodyForm: "nonhumanoid",
    masterwork,
    materialId,
  };
}

export interface ComposeCompanionBardingInput {
  baseArmorId: string;
  size: Size;
  masterwork?: boolean;
  materialId?: string | null;
  /** Campos explicitamente auditados para recusar armadura mágica sem contrato comprovado. */
  enhancement?: number;
  specialAbilityIds?: readonly string[];
}

export type ComposeCompanionBardingResult =
  | { ok: true; entry: CompanionBardingCatalogEntry }
  | { ok: false; blocker: CompanionEquipmentBlocker };

/**
 * Compõe deterministicamente uma barda D&D 3.5 para criatura não humanoide.
 * Fail-closed: bloqueia acessórios extras, escudos, armas, materiais sem contrato (ex.: adamantina)
 * e encantamentos/propriedades mágicas até contrato comprovado.
 */
export function composeCompanionBarding(
  input: ComposeCompanionBardingInput,
): ComposeCompanionBardingResult {
  if ((input.enhancement ?? 0) > 0 || (input.specialAbilityIds?.length ?? 0) > 0) {
    return {
      ok: false,
      blocker: {
        code: "MAGIC_BARDING_UNSUPPORTED",
        messagePt:
          "Bardas mágicas (+1..+5 ou propriedades especiais) estão bloqueadas até contrato dedicado e verificado no motor.",
      },
    };
  }

  const baseArmor = getCompanionBaseArmor(input.baseArmorId);
  if (!baseArmor) {
    return {
      ok: false,
      blocker: {
        code: "UNSUPPORTED_ITEM",
        messagePt: `Item "${input.baseArmorId}" não é uma armadura corporal SRD válida para barda de companheiro animal (escudos, armas e acessórios são bloqueados).`,
      },
    };
  }

  const rawMat = (input.materialId ?? "standard").trim().toLowerCase();
  if (rawMat !== "standard" && rawMat !== "mithral" && rawMat !== "dragonhide") {
    return {
      ok: false,
      blocker: {
        code: "UNSUPPORTED_MATERIAL",
        messagePt: `Material "${input.materialId}" não é homologado para bardas neste recorte (permitidos: comum, mithral e couro de dragão).`,
      },
    };
  }
  const materialId = rawMat as CompanionBardingMaterialId;

  if (materialId === "mithral" && !baseArmor.primarilyMetal) {
    return {
      ok: false,
      blocker: {
        code: "MATERIAL_INCOMPATIBLE_WITH_ARMOR",
        messagePt: `Mithral (SRD 3.5) aplica-se apenas a armaduras primariamente metálicas (não a ${baseArmor.namePt}).`,
      },
    };
  }

  if (materialId === "dragonhide" && !baseArmor.dragonhideEligible) {
    return {
      ok: false,
      blocker: {
        code: "MATERIAL_INCOMPATIBLE_WITH_ARMOR",
        messagePt: `Couro de dragão (SRD 3.5) aplica-se apenas a gibão de peles, peitoral, loriga segmentada, meia-armadura e armadura completa (não a ${baseArmor.namePt}).`,
      },
    };
  }

  const sizeMod = getNonhumanoidBardingSizeModifier(input.size);
  const masterwork = Boolean(input.masterwork || materialId === "mithral" || materialId === "dragonhide");
  const spec: CompanionBardingSpec = {
    baseArmorId: baseArmor.id,
    size: input.size,
    bodyForm: "nonhumanoid",
    masterwork,
    materialId,
  };

  const sizedBasePriceCp = Math.round(baseArmor.priceCp * sizeMod.costMultiplier);
  let weightLb = roundWeightLb(baseArmor.weightLb * sizeMod.weightMultiplier);
  const armorBonus = Math.floor(baseArmor.armorBonus / sizeMod.armorBonusDivisor);
  let maxDex = baseArmor.maxDex;
  let checkPenalty = baseArmor.checkPenalty;
  let arcaneSpellFailure = baseArmor.arcaneSpellFailure;
  let effectiveCategory: CompanionArmorCategory = baseArmor.category;
  const proficiencyCategory: CompanionArmorCategory = baseArmor.category;
  let isMetal = baseArmor.containsMetal;

  const priceBreakdown: CompanionPriceBreakdownLine[] = [];
  const notesPt: string[] = [];
  const ruleRefIds = ["phb-unusual-armor", "phb-barding"];

  if (sizeMod.armorBonusDivisor === 2) {
    notesPt.push(
      `Criatura ${SIZE_LABEL_PT[input.size]}: bônus de armadura reduzido à metade (${baseArmor.armorBonus} → +${armorBonus}, PHB Tabela 7-6 nota 1).`,
    );
  }

  if (materialId === "dragonhide") {
    isMetal = false;
    checkPenalty = Math.min(0, checkPenalty + 1);
    const mwTotalCp = sizedBasePriceCp + MASTERWORK_BARDING_SURCHARGE_CP;
    const dragonhideTotalCp = mwTotalCp * 2;
    priceBreakdown.push({
      labelPt: `Barda de ${baseArmor.namePt} (${SIZE_LABEL_PT[input.size]}, não humanoide ×${sizeMod.costMultiplier})`,
      amountCp: sizedBasePriceCp,
    });
    priceBreakdown.push({
      labelPt: "Base obra-prima (incluída antes da dobra de couro de dragão)",
      amountCp: MASTERWORK_BARDING_SURCHARGE_CP,
    });
    priceBreakdown.push({
      labelPt: "Couro de dragão (dobra o custo obra-prima, SRD 3.5)",
      amountCp: dragonhideTotalCp - mwTotalCp,
    });
    notesPt.push("Couro de dragão (obra-prima, sem metal): reduz penalidade de armadura em 1.");
    ruleRefIds.push("dmg-unusual-armor-masterwork", "srd-special-materials");
  } else {
    priceBreakdown.push({
      labelPt: `Barda de ${baseArmor.namePt} (${SIZE_LABEL_PT[input.size]}, não humanoide ×${sizeMod.costMultiplier})`,
      amountCp: sizedBasePriceCp,
    });

    if (materialId === "mithral") {
      isMetal = true;
      const surchargeCp = MITHRAL_BARDING_SURCHARGE_CP[baseArmor.category];
      priceBreakdown.push({
        labelPt: `Mithral (${baseArmor.category === "light" ? "leve +1.000 PO" : baseArmor.category === "medium" ? "média +4.000 PO" : "pesada +9.000 PO"}, inclui obra-prima)`,
        amountCp: surchargeCp,
      });
      weightLb = roundWeightLb(weightLb / 2);
      if (baseArmor.category === "heavy") effectiveCategory = "medium";
      else if (baseArmor.category === "medium") effectiveCategory = "light";
      if (maxDex !== null) maxDex += 2;
      checkPenalty = Math.min(0, checkPenalty + 3);
      arcaneSpellFailure = Math.max(0, arcaneSpellFailure - 10);
      notesPt.push(
        "Mithral (inclui obra-prima): metade do peso, +2 DES máx., −3 ACP (mín. 0), −10% falha arcana e 1 categoria mais leve para movimento/Evasão/voo.",
      );
      if (baseArmor.category !== effectiveCategory) {
        notesPt.push(
          `Proficiência conservadora (SRD/FAQ 3.5): embora conte como ${effectiveCategory === "light" ? "leve" : "média"} para movimento e Evasão, continua exigindo proficiência em armadura ${proficiencyCategory === "medium" ? "média" : "pesada"} para zerar eventual ACP restante.`,
        );
      }
      ruleRefIds.push("dmg-unusual-armor-masterwork", "srd-special-materials");
    } else if (masterwork) {
      priceBreakdown.push({
        labelPt: "Obra-prima (armadura, +150 PO fixos — DMG p. 217)",
        amountCp: MASTERWORK_BARDING_SURCHARGE_CP,
      });
      checkPenalty = Math.min(0, checkPenalty + 1);
      notesPt.push("Obra-prima: reduz penalidade de armadura em 1 (mín. 0).");
      ruleRefIds.push("dmg-unusual-armor-masterwork");
    }
  }

  const priceCp = priceBreakdown.reduce((sum, line) => sum + line.amountCp, 0);
  const namePtParts = [`Barda de ${baseArmor.namePt}`];
  const nameEnParts = [SIZE_LABEL_EN[input.size]];

  if (materialId === "mithral") {
    namePtParts.push("de mithral");
    nameEnParts.push("mithral");
  } else if (materialId === "dragonhide") {
    namePtParts.push("de couro de dragão");
    nameEnParts.push("dragonhide");
  } else if (masterwork) {
    namePtParts.push("obra-prima");
    nameEnParts.push("masterwork");
  }
  namePtParts.push(`(${SIZE_LABEL_PT[input.size]})`);
  nameEnParts.push(baseArmor.nameEn.toLowerCase(), "barding");

  return {
    ok: true,
    entry: {
      id: companionBardingItemId(spec),
      spec,
      baseArmorId: baseArmor.id,
      baseNamePt: baseArmor.namePt,
      baseNameEn: baseArmor.nameEn,
      namePt: namePtParts.join(" "),
      nameEn: nameEnParts.join(" "),
      slot: "armor",
      size: input.size,
      bodyForm: "nonhumanoid",
      baseCategory: baseArmor.category,
      effectiveCategory,
      proficiencyCategory,
      isMetal,
      masterwork,
      materialId,
      armorBonus,
      baseArmorBonus: baseArmor.armorBonus,
      maxDex,
      checkPenalty,
      arcaneSpellFailure,
      weightLb,
      priceCp,
      priceGp: Math.round((priceCp / 100) * 100) / 100,
      priceBreakdown,
      donMinutes: baseArmor.humanoidDonMinutes * 5,
      removeMinutes: baseArmor.humanoidRemoveMinutes * 5,
      notesPt,
      ruleRefIds,
    },
  };
}

export function resolveCompanionBardingById(
  itemId: string | null | undefined,
): CompanionBardingCatalogEntry | null {
  const spec = parseCompanionBardingItemId(itemId);
  if (!spec) return null;
  const res = composeCompanionBarding({
    baseArmorId: spec.baseArmorId,
    size: spec.size,
    masterwork: spec.masterwork,
    materialId: spec.materialId,
  });
  return res.ok ? res.entry : null;
}

export interface ListCompanionBardingCatalogOptions {
  includeMasterwork?: boolean;
  includeMithral?: boolean;
  includeDragonhide?: boolean;
  category?: CompanionArmorCategory;
  onlyZeroAcp?: boolean;
}

/**
 * Lista todas as bardas legais disponíveis na loja para uma espécie (ou tamanho) homologada.
 * Ordena por categoria (leve → média → pesada) e preço crescente para facilitar a escolha do jogador.
 */
export function listCompanionBardingCatalogForSize(
  size: Size,
  options?: ListCompanionBardingCatalogOptions,
): CompanionBardingCatalogEntry[] {
  const includeMasterwork = options?.includeMasterwork ?? true;
  const includeMithral = options?.includeMithral ?? true;
  const includeDragonhide = options?.includeDragonhide ?? true;

  const entries: CompanionBardingCatalogEntry[] = [];
  for (const base of COMPANION_BASE_ARMORS) {
    const variants: Array<{ masterwork: boolean; materialId: CompanionBardingMaterialId }> = [
      { masterwork: false, materialId: "standard" },
    ];
    if (includeMasterwork) {
      variants.push({ masterwork: true, materialId: "standard" });
    }
    if (includeMithral && base.primarilyMetal) {
      variants.push({ masterwork: true, materialId: "mithral" });
    }
    if (includeDragonhide && base.dragonhideEligible) {
      variants.push({ masterwork: true, materialId: "dragonhide" });
    }

    for (const variant of variants) {
      const composed = composeCompanionBarding({
        baseArmorId: base.id,
        size,
        masterwork: variant.masterwork,
        materialId: variant.materialId,
      });
      if (!composed.ok) continue;
      if (options?.category && composed.entry.effectiveCategory !== options.category) continue;
      if (options?.onlyZeroAcp && composed.entry.checkPenalty < 0) continue;
      entries.push(composed.entry);
    }
  }

  const catRank: Record<CompanionArmorCategory, number> = { light: 0, medium: 1, heavy: 2 };
  return entries.sort(
    (a, b) =>
      catRank[a.effectiveCategory] - catRank[b.effectiveCategory] ||
      a.priceCp - b.priceCp ||
      a.id.localeCompare(b.id),
  );
}

export function listCompanionBardingCatalogForSpecies(
  speciesId: string,
  options?: ListCompanionBardingCatalogOptions,
): CompanionBardingCatalogEntry[] {
  const anatomy = getCompanionSpeciesAnatomy(speciesId);
  if (!anatomy || !anatomy.allowsBarding) return [];
  return listCompanionBardingCatalogForSize(anatomy.size, options);
}
