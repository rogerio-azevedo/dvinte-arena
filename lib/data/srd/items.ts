import { baneDesignationsEqual } from "@/lib/data/compendium/bane-designation";
import {
  getLegacyGoodsFromCompendium,
  getLegacyPotionFromCompendium,
  toLegacySlot,
  typedBonusesToLegacyItemBonuses,
} from "@/lib/data/compendium/adapters";
import { parseLegacyComposedId } from "@/lib/data/compendium/aliases";
import type { BonusType, InventoryItemInstance } from "@/lib/data/compendium/schema";
import type { Ability, GearKey } from "@/lib/rules/types";
import {
  ARMOR_DRAGONSHAPE_BASE_ARMOR_BONUS,
  ARMOR_DRAGONSHAPE_CHECK_PENALTY,
  ARMOR_DRAGONSHAPE_MAX_DEX,
  ARMOR_DRAGONSHAPE_PRICE_GP,
  ARMOR_DRAGONSHAPE_SPELL_FAILURE,
  buildArmorOfDragonshapeCatalogItem,
  getArmorOfDragonshapeVariant,
  parseArmorOfDragonshapeItemId,
} from "@/lib/rules/armor-dragonshape/catalog";
import {
  amuletOfMightyFistsBonus,
  getWildShapeSupplementCatalogItem,
} from "@/lib/rules/wild-shape-equipment";
import { ARMORS, SHIELDS, WEAPONS, EXPLICIT_WEAPONS, getArmor, getShield, getWeapon, type ArmorDef, type WeaponDef } from "./equipment";
import { MAGIC_ITEMS, MASTERWORK_ITEMS } from "./magic-items";

export type ItemSlot =
  | "weapon"
  | "armor"
  | "shield"
  | "head"
  | "eyes"
  | "neck"
  | "shoulders"
  | "body"
  | "torso"
  | "arms"
  | "hands"
  | "ring"
  | "waist"
  | "feet"
  | "slotless"
  | "goods";

export type ItemBonus =
  | { kind: "armor" | "shield" | "natural" | "deflection" | "resistance" | "speed" | "enhancement" | "masterwork"; amount: number }
  | { kind: "ability"; ability: Ability; amount: number }
  | { kind: "skill"; skillId: string; amount: number; bonusType?: BonusType };

export interface CatalogItemSpecialProperties {
  freedomOfMovement?: boolean;
  deathAndNegativeEnergyImmune?: boolean;
  blindnessImmune?: boolean;
  fearAuraSuppressRadiusFeet?: number;
  /** Restrições de armadura aplicadas por item slotless (ex.: Pele Ectoplásmica: DES máx +2, ACP -6, 25% ASF). */
  maxDex?: number | null;
  checkPenalty?: number;
  spellFailure?: number;
  countsAsLightArmor?: boolean;
  /** Usos diários de efeito especial (ex.: Coroa das Chamas: Escudo de Fogo 1/dia). */
  dailyEffect?: { id: string; labelPt: string; usesPerDay: number; support: "executable" | "manual" };
  /** Tentativas extras de expulsar/fascinar por dia enquanto em posse (sem criar a habilidade). */
  turnUndeadExtraUses?: number;
  /** Marca item customizado de campanha ou que exige confirmação explícita do Mestre. */
  requiresGmConfirmation?: boolean;
  sourceRefPt?: string;
}

export interface CatalogItem {
  id: string;
  name: string;
  slot: ItemSlot;
  summary: string;
  price: number;
  magical: boolean;
  twoHanded?: boolean;
  proficiency?: "simple" | "martial" | "exotic";
  armorKind?: ArmorDef["kind"];
  baseId?: string;
  editionScope?: "core" | "dvinte-variant";
  bonuses: ItemBonus[];
  special?: CatalogItemSpecialProperties;
}

const MUNDANE_ITEMS: CatalogItem[] = [
  ...[...WEAPONS, ...EXPLICIT_WEAPONS].map((weapon) => ({
    id: weapon.id,
    name: weapon.name,
    slot: "weapon" as const,
    summary: `${weapon.damageMedium}, ${weapon.kind === "ranged" ? "distância" : "corpo a corpo"}${weapon.twoHanded ? ", duas mãos" : ""}.`,
    price: weapon.price,
    magical: false,
    twoHanded: weapon.twoHanded,
    proficiency: weapon.proficiency,
    baseId: weapon.id,
    bonuses: [],
  })),
  ...ARMORS.filter((armor) => armor.id !== "none").map((armor) => ({
    id: armor.id,
    name: armor.name,
    slot: "armor" as const,
    summary: `+${armor.armorBonus} de armadura na CA.`,
    price: armor.price,
    magical: false,
    armorKind: armor.kind,
    baseId: armor.id,
    bonuses: [],
  })),
  ...SHIELDS.filter((shield) => shield.id !== "none").map((shield) => ({
    id: shield.id,
    name: shield.name,
    slot: "shield" as const,
    summary: `+${shield.armorBonus} de escudo na CA.`,
    price: shield.price,
    magical: false,
    armorKind: shield.kind,
    baseId: shield.id,
    bonuses: [],
  })),
];

export const GOODS: CatalogItem[] = [
  getLegacyPotionFromCompendium("potion-cure-light"),
  getLegacyPotionFromCompendium("potion-cure-moderate"),
  getLegacyPotionFromCompendium("potion-cure-serious"),
  getLegacyGoodsFromCompendium("alchemists-fire"),
  getLegacyGoodsFromCompendium("holy-water"),
  getLegacyGoodsFromCompendium("healers-kit"),
  getLegacyGoodsFromCompendium("thieves-tools"),
  getLegacyGoodsFromCompendium("backpack"),
  getLegacyGoodsFromCompendium("rope"),
  { id: "rope-silk-50-ft", name: "Corda de seda (15 m)", slot: "goods", summary: "Corda leve (+2 circunstância em Usar Cordas; CD 24 Força para arrebentar).", price: 10, magical: false, bonuses: [] },
  { id: "chain-10-ft", name: "Corrente (3 m)", slot: "goods", summary: "Corrente de ferro para captura e amarração (CD 26 Força para arrebentar).", price: 30, magical: false, bonuses: [] },
  { id: "manacles", name: "Algemas", slot: "goods", summary: "Algemas metálicas para captura de humanoides (CD 26 Força para arrebentar).", price: 15, magical: false, bonuses: [] },
  { id: "manacles-masterwork", name: "Algemas obra-prima", slot: "goods", summary: "Algemas reforçadas obra-prima (CD 28 Força; mangual leve obra-prima nas mãos de um Justiciar 3+).", price: 50, magical: false, bonuses: [] },
  getLegacyGoodsFromCompendium("holy-symbol-wooden"),
  getLegacyGoodsFromCompendium("holy-symbol-silver"),
  getLegacyGoodsFromCompendium("rations"),
  getLegacyGoodsFromCompendium("torch"),
  { id: "lantern-hooded", name: "Lanterna coberta", slot: "goods", summary: "Luz clara 9 m e penumbra até 18 m por 6 horas.", price: 7, magical: false, bonuses: [] },
  { id: "lantern-bullseye", name: "Lanterna furta-fogo", slot: "goods", summary: "Cone direcional de 18 m (luz clara) / 36 m (penumbra).", price: 12, magical: false, bonuses: [] },
  { id: "sunrod", name: "Bastão solar", slot: "goods", summary: "Luz clara 9 m e penumbra até 18 m por 6 horas.", price: 2, magical: false, bonuses: [] },
];

const CATALOG = [...MAGIC_ITEMS, ...MASTERWORK_ITEMS, ...MUNDANE_ITEMS, ...GOODS];

export function getCatalogItem(id: string | null | undefined): CatalogItem | null {
  if (!id || id === "none") return null;
  const dragonshapeColor = parseArmorOfDragonshapeItemId(id);
  if (dragonshapeColor) return buildArmorOfDragonshapeCatalogItem(dragonshapeColor);
  return CATALOG.find((item) => item.id === id) ?? getWildShapeSupplementCatalogItem(id);
}

export function listCatalogItems(): CatalogItem[] {
  return CATALOG;
}

/** A canonical forged item identity and snapshot base must agree before the
 * composition can override stale projected bonuses. Never use equivalent price. */
function composedInstanceEnhancement(inst: InventoryItemInstance): number | undefined {
  const r = inst.resolved;
  const parsed = parseLegacyComposedId(inst.itemId);
  if (!r || !parsed || r.baseId !== parsed.baseId ||
      !["weapon", "armor", "shield"].includes(r.slot)) return undefined;
  const c = inst.composition;
  if (c && (c.baseId !== parsed.baseId || c.enhancement !== parsed.enhancement ||
      c.materialId !== parsed.materialId ||
      [...c.specialAbilityIds].sort().join(",") !== [...parsed.specialAbilityIds].sort().join(",") ||
      !baneDesignationsEqual(c.baneDesignation,parsed.baneDesignation))) return undefined;
  return parsed.enhancement;
}

export function instanceToCatalogItem(inst: InventoryItemInstance): CatalogItem | null {
  if (!inst.resolved) return getCatalogItem(inst.itemId);
  const r = inst.resolved;
  const legacyCatalog = getCatalogItem(inst.itemId);
  let bonuses = typedBonusesToLegacyItemBonuses(r.bonuses);
  const enhancement = composedInstanceEnhancement(inst);
  if (enhancement !== undefined) {
    bonuses = bonuses.filter((b) => b.kind !== "enhancement" && !(enhancement > 0 && b.kind === "masterwork"));
    if (enhancement > 0) bonuses.push({ kind: "enhancement", amount: enhancement });
  }
  return {
    id: inst.itemId,
    name: r.namePt,
    slot: legacyCatalog?.slot === "slotless" ? "slotless" : toLegacySlot(r.slot),
    summary: r.summaryPt,
    price: r.priceCp !== null ? r.priceCp / 100 : 0,
    magical: r.magical,
    ...(r.twoHanded !== undefined ? { twoHanded: r.twoHanded } : {}),
    ...(r.proficiency ? { proficiency: r.proficiency } : {}),
    ...(r.armorKind && r.armorKind !== "extra" ? { armorKind: r.armorKind } : {}),
    ...(r.baseId ? { baseId: r.baseId } : {}),
    bonuses,
    ...(legacyCatalog?.special ? { special: legacyCatalog.special } : {}),
  };
}

/**
 * Resolve qualquer item de uma ficha: verifica primeiro o snapshot certificado nas instâncias do compêndio
 * (permitindo os 1.038+ itens do SRD 3.5 sem inchar o bundle cliente) e faz fallback no catálogo legado.
 */
export function resolveBuildItem(
  build: { inventoryInstances?: InventoryItemInstance[] },
  id: string | null | undefined,
): CatalogItem | null {
  if (!id || id === "none") return null;
  const inst = build.inventoryInstances?.find(
    (entry) => entry.instanceId === id || entry.itemId === id,
  );
  if (inst?.resolved) return instanceToCatalogItem(inst);
  return getCatalogItem(inst?.itemId ?? id);
}

function resolveInstanceForSlotOrId(
  instances: InventoryItemInstance[] | undefined,
  slot: string,
  id: string | null | undefined,
): InventoryItemInstance | undefined {
  if (!instances || !id || id === "none") return undefined;
  return (
    instances.find((inst) => inst.boundSlot === slot && (inst.itemId === id || inst.instanceId === id)) ??
    instances.find((inst) => inst.itemId === id || inst.instanceId === id)
  );
}

function weaponDefFromInstance(inst: InventoryItemInstance | undefined, fallbackId: string): WeaponDef {
  if (inst?.resolved?.weaponStats) {
    const r = inst.resolved;
    const w = r.weaponStats!;
    return {
      id: r.baseId ?? inst.itemId,
      name: r.namePt,
      proficiency: r.proficiency === "martial" ? "martial" : "simple",
      kind: w.kind,
      damageMedium: w.damageMedium,
      damageSmall: w.damageSmall,
      damageType: w.damageType,
      critRange: w.critRange,
      critMultiplier: w.critMultiplier,
      rangeIncrement: w.rangeIncrement,
      twoHanded: Boolean(r.twoHanded),
      ...(w.light ? { light: true } : {}),
      ...(w.finesse ? { finesse: true } : {}),
      ...(w.crossbow ? { crossbow: true } : {}),
      price: r.priceCp !== null ? r.priceCp / 100 : 0,
    };
  }
  return getWeapon(fallbackId);
}

function armorDefFromInstance(
  inst: InventoryItemInstance | undefined,
  fallbackId: string | null,
  asShield: boolean,
): ArmorDef {
  if (inst?.resolved?.armorStats) {
    const r = inst.resolved;
    const a = r.armorStats!;
    const enhFromBonuses = r.bonuses
      .filter((b) => b.target === "ac" && b.bonusType === "enhancement")
      .reduce((sum, b) => sum + b.amount, 0);
    const enh = composedInstanceEnhancement(inst) ?? enhFromBonuses;
    // Snapshots compostos antigos gravavam `armorStats.armorBonus` já somado com `enhancement`;
    // evita contagem dupla quando `resolveLoadout` soma `bonusAmount(item, "enhancement")`.
    let baseArmorBonus = a.armorBonus;
    if (enh > 0) {
      const refId = r.baseId ?? fallbackId;
      const refBase = asShield
        ? SHIELDS.find((item) => item.id === refId)
        : ARMORS.find((item) => item.id === refId);
      if (refBase && refBase.id !== "none" && (a.armorBonus === refBase.armorBonus + enh ||
          (enhFromBonuses > 0 && a.armorBonus === refBase.armorBonus + enhFromBonuses))) {
        baseArmorBonus = refBase.armorBonus;
      }
    }
    return {
      id: r.baseId ?? inst.itemId,
      name: r.namePt,
      kind: asShield
        ? "shield"
        : r.armorKind && r.armorKind !== "extra" && r.armorKind !== "shield"
          ? r.armorKind
          : "light",
      armorBonus: baseArmorBonus,
      maxDex: a.maxDex,
      checkPenalty: a.checkPenalty,
      spellFailure: a.spellFailure,
      price: r.priceCp !== null ? r.priceCp / 100 : 0,
    };
  }
  if (!asShield) {
    const dragonVariant =
      getArmorOfDragonshapeVariant(inst?.itemId) ?? getArmorOfDragonshapeVariant(fallbackId);
    if (dragonVariant) {
      return {
        id: dragonVariant.mechanics.baseArmorId,
        name: dragonVariant.namePt,
        kind: dragonVariant.mechanics.effectiveArmorCategory,
        armorBonus: ARMOR_DRAGONSHAPE_BASE_ARMOR_BONUS,
        maxDex: ARMOR_DRAGONSHAPE_MAX_DEX,
        checkPenalty: ARMOR_DRAGONSHAPE_CHECK_PENALTY,
        spellFailure: ARMOR_DRAGONSHAPE_SPELL_FAILURE,
        price: ARMOR_DRAGONSHAPE_PRICE_GP,
      };
    }
  }
  return asShield ? getShield(fallbackId) : getArmor(fallbackId);
}

function bonusAmount(item: CatalogItem | null, kind: "enhancement" | "masterwork"): number {
  if (!item) return 0;
  return item.bonuses.reduce((total, bonus) => (bonus.kind === kind ? total + bonus.amount : total), 0);
}

function easeCheck(penalty: number, masterwork: number): number {
  if (masterwork <= 0) return penalty;
  return Math.min(0, penalty + masterwork);
}

export interface Loadout {
  weapon: WeaponDef;
  armor: ArmorDef;
  shield: ArmorDef;
  weaponLabel: string;
  armorLabel: string;
  shieldLabel: string;
  abilities: Partial<Record<Ability, number>>;
  armorBonus: number;
  armorEnhancement: number;
  shieldBonus: number;
  shieldEnhancement: number;
  natural: number;
  deflection: number;
  resistance: number;
  speedBonus: number;
  skills: Record<string, number>;
  jumpItemBonuses: import("@/lib/rules/spells/self-utility").JumpItemBonusBreakdown;
  weaponAttack: number;
  weaponDamage: number;
  /** Bônus de aprimoramento em ataques naturais e golpes desarmados (ex.: Amuleto dos Punhos Poderosos +1..+5). */
  naturalAttackEnhancement: number;
  armorCheck: number;
  /** DES máximo efetivo combinando armadura vestida e itens slotless (ex.: Pele Ectoplásmica máx. +2). */
  effectiveMaxDex: number | null;
  /** Falha arcana total (%) de armadura, escudo e itens slotless. */
  arcaneSpellFailure: number;
  /** Falha arcana aplicável a invocações de Bruxo (ignora armadura leve comum; mantém escudo/média/pesada e política da Pele Ectoplásmica). */
  warlockInvocationAsf: number;
  freedomOfMovement: boolean;
  deathAndNegativeEnergyImmune: boolean;
  blindnessImmune: boolean;
  fearAuraSuppressRadiusFeet: number;
  slotlessItems: CatalogItem[];
}

export function resolveLoadout(build: {
  weaponId: string;
  armorId: string | null;
  shieldId: string | null;
  gear?: Partial<Record<GearKey, string>>;
  slotlessGear?: string[];
  inventoryInstances?: InventoryItemInstance[];
  supplementRulings?: { ectoplasmicSkinAsfAppliesToWarlock?: boolean };
}): Loadout {
  const weaponInst = resolveInstanceForSlotOrId(build.inventoryInstances, "weapon", build.weaponId);
  const armorInst = resolveInstanceForSlotOrId(build.inventoryInstances, "armor", build.armorId);
  const shieldInst = resolveInstanceForSlotOrId(build.inventoryInstances, "shield", build.shieldId);

  const weaponItem = weaponInst?.resolved
    ? instanceToCatalogItem(weaponInst)
    : getCatalogItem(build.weaponId);
  const armorItem = armorInst?.resolved
    ? instanceToCatalogItem(armorInst)
    : getCatalogItem(build.armorId);
  const shieldItem = shieldInst?.resolved
    ? instanceToCatalogItem(shieldInst)
    : getCatalogItem(build.shieldId);

  const weapon = weaponDefFromInstance(weaponInst, weaponItem?.baseId ?? build.weaponId);
  const armor = armorDefFromInstance(armorInst, armorItem?.baseId ?? build.armorId, false);
  const shield = armorDefFromInstance(shieldInst, shieldItem?.baseId ?? build.shieldId, true);

  const abilities: Partial<Record<Ability, number>> = {};
  const skills: Record<string, number> = {};
  let jumpItemEnhancement = 0, jumpItemOther = 0;
  let natural = 0;
  let deflection = 0;
  let resistance = 0;
  let speedBonus = 0;
  let extraArmor = 0;
  let extraShield = 0;
  let freedomOfMovement = false;
  let deathAndNegativeEnergyImmune = false;
  let blindnessImmune = false;
  let fearAuraSuppressRadiusFeet = 0;
  let naturalAttackEnhancement = 0;
  let effectiveMaxDex: number | null = armor.maxDex;
  let slotlessCheckPenalty = 0;
  let slotlessAsf = 0;
  let slotlessWarlockAsf = 0;
  const ectoplasmicAsfApplies =
    build.supplementRulings?.ectoplasmicSkinAsfAppliesToWarlock !== false;

  const applyItemBonusesAndSpecials = (item: CatalogItem | null) => {
    if (!item) return;
    for (const bonus of item.bonuses) {
      if (bonus.kind === "ability") {
        abilities[bonus.ability] = Math.max(abilities[bonus.ability] ?? 0, bonus.amount);
      } else if (bonus.kind === "skill") {
        skills[bonus.skillId] = Math.max(skills[bonus.skillId] ?? 0, bonus.amount);
        if(bonus.skillId==="jump") {
          if(bonus.bonusType===undefined||bonus.bonusType==="enhancement")jumpItemEnhancement=Math.max(jumpItemEnhancement,bonus.amount);
          else jumpItemOther=Math.max(jumpItemOther,bonus.amount);
        }
      } else if (bonus.kind === "natural") natural = Math.max(natural, bonus.amount);
      else if (bonus.kind === "deflection") deflection = Math.max(deflection, bonus.amount);
      else if (bonus.kind === "resistance") resistance = Math.max(resistance, bonus.amount);
      else if (bonus.kind === "speed") speedBonus = Math.max(speedBonus, bonus.amount);
      else if (bonus.kind === "armor") extraArmor = Math.max(extraArmor, bonus.amount);
      else if (bonus.kind === "shield") extraShield = Math.max(extraShield, bonus.amount);
    }
    const sp = item.special;
    if (!sp) return;
    if (sp.freedomOfMovement) freedomOfMovement = true;
    if (sp.deathAndNegativeEnergyImmune) deathAndNegativeEnergyImmune = true;
    if (sp.blindnessImmune) blindnessImmune = true;
    if (sp.fearAuraSuppressRadiusFeet) {
      fearAuraSuppressRadiusFeet = Math.max(
        fearAuraSuppressRadiusFeet,
        sp.fearAuraSuppressRadiusFeet,
      );
    }
    if (sp.maxDex !== undefined && sp.maxDex !== null) {
      effectiveMaxDex =
        effectiveMaxDex === null ? sp.maxDex : Math.min(effectiveMaxDex, sp.maxDex);
    }
    if (sp.checkPenalty !== undefined && sp.checkPenalty < 0) {
      slotlessCheckPenalty = Math.min(slotlessCheckPenalty, sp.checkPenalty);
    }
    if (sp.spellFailure !== undefined && sp.spellFailure > 0) {
      slotlessAsf = Math.max(slotlessAsf, sp.spellFailure);
      const appliesToWarlock =
        !sp.countsAsLightArmor || ectoplasmicAsfApplies;
      if (appliesToWarlock) {
        slotlessWarlockAsf = Math.max(slotlessWarlockAsf, sp.spellFailure);
      }
    }
  };

  // Aplica especiais da própria armadura/escudo (ex.: Soulfire na armadura de couro)
  if (armorItem?.special) {
    if (armorItem.special.deathAndNegativeEnergyImmune) deathAndNegativeEnergyImmune = true;
    if (armorItem.special.freedomOfMovement) freedomOfMovement = true;
  }

  for (const [slotKey, id] of Object.entries(build.gear ?? {})) {
    if (!id) continue;
    const gearInst = resolveInstanceForSlotOrId(build.inventoryInstances, slotKey, id);
    const item = gearInst?.resolved ? instanceToCatalogItem(gearInst) : getCatalogItem(id);
    applyItemBonusesAndSpecials(item);
    const mighty = amuletOfMightyFistsBonus(gearInst?.itemId ?? id);
    if (mighty > naturalAttackEnhancement) {
      naturalAttackEnhancement = mighty;
    }
  }

  const slotlessItems: CatalogItem[] = [];
  for (const id of build.slotlessGear ?? []) {
    if (!id) continue;
    const slInst = resolveInstanceForSlotOrId(build.inventoryInstances, "slotless", id);
    const item = slInst?.resolved ? instanceToCatalogItem(slInst) : getCatalogItem(id);
    if (!item) continue;
    slotlessItems.push(item);
    applyItemBonusesAndSpecials(item);
  }

  // Snapshots compostos (`armorStats`) já embutem o ajuste de obra-prima/material na penalidade de armadura.
  const wornArmorCheck = armorInst?.resolved?.armorStats
    ? armor.checkPenalty
    : easeCheck(armor.checkPenalty, bonusAmount(armorItem, "masterwork"));
  const wornShieldCheck = shieldInst?.resolved?.armorStats
    ? shield.checkPenalty
    : easeCheck(shield.checkPenalty, bonusAmount(shieldItem, "masterwork"));
  // Pele Ectoplásmica substitui/impõe a pior penalidade de armadura (não soma com armadura base leve sem penalidade)
  const effectiveArmorCheck = Math.min(wornArmorCheck, slotlessCheckPenalty) + wornShieldCheck;

  const wornArmorAsf = armor.id === "none" ? 0 : armor.spellFailure;
  const wornShieldAsf = shield.id === "none" ? 0 : shield.spellFailure;
  const arcaneSpellFailure = Math.min(100, Math.max(wornArmorAsf, slotlessAsf) + wornShieldAsf);
  // Bruxo (Complete Arcane, p. 7): ignora falha arcana apenas em armadura leve comum (NÃO em média/pesada nem escudo).
  const warlockWornArmorAsf =
    armor.id === "none" || armor.kind === "light" ? 0 : armor.spellFailure;
  const warlockInvocationAsf = Math.min(
    100,
    Math.max(warlockWornArmorAsf, slotlessWarlockAsf) + wornShieldAsf,
  );

  return {
    weapon,
    armor,
    shield,
    weaponLabel: weaponItem?.name ?? weapon.name,
    armorLabel: armor.id === "none" ? armor.name : (armorItem?.name ?? armor.name),
    shieldLabel: shield.id === "none" ? shield.name : (shieldItem?.name ?? shield.name),
    abilities,
    armorBonus: Math.max(armor.armorBonus + bonusAmount(armorItem, "enhancement"), extraArmor),
    armorEnhancement: bonusAmount(armorItem, "enhancement"),
    shieldBonus: Math.max(shield.armorBonus + bonusAmount(shieldItem, "enhancement"), extraShield),
    shieldEnhancement: bonusAmount(shieldItem, "enhancement"),
    natural,
    deflection,
    resistance,
    speedBonus,
    skills,
    jumpItemBonuses:{enhancement:jumpItemEnhancement,other:jumpItemOther,included:skills.jump??0},
    weaponAttack: Math.max(bonusAmount(weaponItem, "enhancement"), bonusAmount(weaponItem, "masterwork")),
    weaponDamage: bonusAmount(weaponItem, "enhancement"),
    naturalAttackEnhancement,
    armorCheck: effectiveArmorCheck,
    effectiveMaxDex,
    arcaneSpellFailure,
    warlockInvocationAsf,
    freedomOfMovement,
    deathAndNegativeEnergyImmune,
    blindnessImmune,
    fearAuraSuppressRadiusFeet,
    slotlessItems,
  };
}
