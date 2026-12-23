import type { Ability, GearKey } from "@/lib/rules/types";
import { ARMORS, SHIELDS, WEAPONS, getArmor, getShield, getWeapon, type ArmorDef, type WeaponDef } from "./equipment";
import { MAGIC_ITEMS, MASTERWORK_ITEMS } from "./magic-items";

export type ItemSlot =
  | "weapon"
  | "armor"
  | "shield"
  | "head"
  | "neck"
  | "shoulders"
  | "arms"
  | "hands"
  | "ring"
  | "feet"
  | "goods";

export type ItemBonus =
  | { kind: "armor" | "shield" | "natural" | "deflection" | "resistance" | "speed" | "enhancement" | "masterwork"; amount: number }
  | { kind: "ability"; ability: Ability; amount: number }
  | { kind: "skill"; skillId: string; amount: number };

export interface CatalogItem {
  id: string;
  name: string;
  slot: ItemSlot;
  summary: string;
  price: number;
  magical: boolean;
  twoHanded?: boolean;
  proficiency?: "simple" | "martial";
  armorKind?: ArmorDef["kind"];
  baseId?: string;
  bonuses: ItemBonus[];
}

const MUNDANE_ITEMS: CatalogItem[] = [
  ...WEAPONS.map((weapon) => ({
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
  { id: "potion-cure-light", name: "Poção de curar ferimentos leves", slot: "goods", summary: "Cura 1d8+1 PV.", price: 50, magical: true, bonuses: [] },
  { id: "potion-cure-moderate", name: "Poção de curar ferimentos moderados", slot: "goods", summary: "Cura 2d8+3 PV.", price: 300, magical: true, bonuses: [] },
  { id: "potion-cure-serious", name: "Poção de curar ferimentos graves", slot: "goods", summary: "Cura 3d8+5 PV.", price: 750, magical: true, bonuses: [] },
  { id: "alchemists-fire", name: "Fogo alquímico", slot: "goods", summary: "Arremesso: 1d6 de fogo, e 1 de fogo no turno seguinte.", price: 20, magical: false, bonuses: [] },
  { id: "holy-water", name: "Água benta", slot: "goods", summary: "Arremesso: 2d4 de dano em mortos-vivos e extraplanares malignos.", price: 25, magical: false, bonuses: [] },
  { id: "healers-kit", name: "Kit de primeiros socorros", slot: "goods", summary: "+2 em Cura. Dez usos.", price: 50, magical: false, bonuses: [] },
  { id: "thieves-tools", name: "Instrumentos de ladrão", slot: "goods", summary: "Necessários para Abrir Fechaduras e Operar Mecanismo.", price: 30, magical: false, bonuses: [] },
  { id: "backpack", name: "Mochila", slot: "goods", summary: "Carrega o equipamento de viagem.", price: 2, magical: false, bonuses: [] },
  { id: "rope", name: "Corda de cânhamo", slot: "goods", summary: "15 m de corda.", price: 1, magical: false, bonuses: [] },
  { id: "rations", name: "Rações de viagem", slot: "goods", summary: "Comida para um dia.", price: 0.5, magical: false, bonuses: [] },
  { id: "torch", name: "Tocha", slot: "goods", summary: "Luz clara 6 m e penumbra até 12 m por uma hora.", price: 0.01, magical: false, bonuses: [] },
  { id: "lantern-hooded", name: "Lanterna coberta", slot: "goods", summary: "Luz clara 9 m e penumbra até 18 m por 6 horas.", price: 7, magical: false, bonuses: [] },
  { id: "lantern-bullseye", name: "Lanterna furta-fogo", slot: "goods", summary: "Cone direcional de 18 m (luz clara) / 36 m (penumbra).", price: 12, magical: false, bonuses: [] },
  { id: "sunrod", name: "Pedra solar", slot: "goods", summary: "Luz clara 9 m e penumbra até 18 m por 6 horas.", price: 2, magical: false, bonuses: [] },
];

const CATALOG = [...MAGIC_ITEMS, ...MASTERWORK_ITEMS, ...MUNDANE_ITEMS, ...GOODS];

export function getCatalogItem(id: string | null | undefined): CatalogItem | null {
  if (!id || id === "none") return null;
  return CATALOG.find((item) => item.id === id) ?? null;
}

export function listCatalogItems(): CatalogItem[] {
  return CATALOG;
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
  shieldBonus: number;
  natural: number;
  deflection: number;
  resistance: number;
  speedBonus: number;
  skills: Record<string, number>;
  weaponAttack: number;
  weaponDamage: number;
  armorCheck: number;
}

export function resolveLoadout(build: {
  weaponId: string;
  armorId: string | null;
  shieldId: string | null;
  gear?: Partial<Record<GearKey, string>>;
}): Loadout {
  const weaponItem = getCatalogItem(build.weaponId);
  const armorItem = getCatalogItem(build.armorId);
  const shieldItem = getCatalogItem(build.shieldId);
  const weapon = getWeapon(weaponItem?.baseId ?? build.weaponId);
  const armor = getArmor(armorItem?.baseId ?? build.armorId);
  const shield = getShield(shieldItem?.baseId ?? build.shieldId);
  const abilities: Partial<Record<Ability, number>> = {};
  const skills: Record<string, number> = {};
  let natural = 0;
  let deflection = 0;
  let resistance = 0;
  let speedBonus = 0;
  let extraArmor = 0;
  let extraShield = 0;

  for (const id of Object.values(build.gear ?? {})) {
    const item = getCatalogItem(id);
    if (!item) continue;
    for (const bonus of item.bonuses) {
      if (bonus.kind === "ability") {
        abilities[bonus.ability] = Math.max(abilities[bonus.ability] ?? 0, bonus.amount);
      } else if (bonus.kind === "skill") {
        skills[bonus.skillId] = Math.max(skills[bonus.skillId] ?? 0, bonus.amount);
      } else if (bonus.kind === "natural") natural = Math.max(natural, bonus.amount);
      else if (bonus.kind === "deflection") deflection = Math.max(deflection, bonus.amount);
      else if (bonus.kind === "resistance") resistance = Math.max(resistance, bonus.amount);
      else if (bonus.kind === "speed") speedBonus = Math.max(speedBonus, bonus.amount);
      else if (bonus.kind === "armor") extraArmor = Math.max(extraArmor, bonus.amount);
      else if (bonus.kind === "shield") extraShield = Math.max(extraShield, bonus.amount);
    }
  }

  return {
    weapon,
    armor,
    shield,
    weaponLabel: weaponItem?.name ?? weapon.name,
    armorLabel: armor.id === "none" ? armor.name : (armorItem?.name ?? armor.name),
    shieldLabel: shield.id === "none" ? shield.name : (shieldItem?.name ?? shield.name),
    abilities,
    armorBonus: Math.max(armor.armorBonus + bonusAmount(armorItem, "enhancement"), extraArmor),
    shieldBonus: Math.max(shield.armorBonus + bonusAmount(shieldItem, "enhancement"), extraShield),
    natural,
    deflection,
    resistance,
    speedBonus,
    skills,
    weaponAttack: bonusAmount(weaponItem, "enhancement") + bonusAmount(weaponItem, "masterwork"),
    weaponDamage: bonusAmount(weaponItem, "enhancement"),
    armorCheck:
      easeCheck(armor.checkPenalty, bonusAmount(armorItem, "masterwork")) +
      easeCheck(shield.checkPenalty, bonusAmount(shieldItem, "masterwork")),
  };
}
