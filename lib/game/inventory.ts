import { resolveBuildItem, type CatalogItem, type ItemSlot } from "@/lib/data/srd";
import type { InventoryItemInstance } from "@/lib/data/compendium/schema";
import type { CharacterBuild, EquipSlot, GearKey } from "@/lib/rules/types";
import { focusedWeaponId, summarizeBuild } from "./build-character";
import { multiclassProficiencies } from "./multiclass";

export interface EquipResult {
  ok: true;
  build: CharacterBuild;
}

export interface EquipFailure {
  ok: false;
  error: string;
}

const GEAR_KEYS: GearKey[] = [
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

export function gearKeyFor(item: CatalogItem, preferred?: EquipSlot): GearKey | null {
  if (item.slot === "weapon" || item.slot === "armor" || item.slot === "shield") return null;
  if (item.slot === "ring") {
    if (preferred === "ring1" || preferred === "ring2") return preferred;
    return "ring1";
  }
  if (item.slot === "goods" || item.slot === "slotless") return null;
  return item.slot;
}

export function slotFits(item: CatalogItem, slot: EquipSlot): boolean {
  if (item.slot === "ring") return slot === "ring1" || slot === "ring2";
  if (item.slot === "weapon") return slot === "weapon" || slot === "weapon2";
  return item.slot === slot;
}

export function withoutOne(bag: string[], itemId: string): string[] {
  const index = bag.indexOf(itemId);
  if (index < 0) return bag;
  return [...bag.slice(0, index), ...bag.slice(index + 1)];
}

function proficiencyError(build: CharacterBuild, item: CatalogItem): string | null {
  const prof = multiclassProficiencies(build);
  if (item.slot === "weapon") {
    const baseWeaponId = item.baseId ?? item.id;
    if (item.proficiency === "exotic") {
      return "Requer Proficiência em Arma Exótica para equipar sem penalidade.";
    }
    if (
      item.proficiency === "martial" &&
      prof.weaponProficiency !== "martial" &&
      !prof.extraWeaponProficiencies.has(baseWeaponId)
    ) {
      return "Esta classe não usa armas marciais.";
    }
  }
  if (item.slot === "armor") {
    const kind = item.armorKind;
    if (prof.armorProficiency === "none") return "Esta classe não usa armadura.";
    if (prof.armorProficiency === "light" && kind !== "light") return "Esta classe só usa armadura leve.";
    if (prof.armorProficiency === "medium" && kind === "heavy") return "Esta classe não usa armadura pesada.";
  }
  if (item.slot === "shield" && !prof.shield) return "Esta classe não usa escudo.";
  return null;
}

function syncInstanceSlotsOnEquip(
  instances: InventoryItemInstance[] | undefined,
  equippedId: string,
  slot: EquipSlot,
  displacedId: string | null,
  displacedShieldId: string | null,
): InventoryItemInstance[] | undefined {
  if (!instances) return undefined;
  let boundOne = false;
  let unboundDisplaced = false;
  let unboundShield = false;
  return instances.map((inst) => {
    if (displacedId && !unboundDisplaced && inst.boundSlot === slot) {
      unboundDisplaced = true;
      const copy = { ...inst };
      delete copy.boundSlot;
      return copy;
    }
    if (displacedShieldId && !unboundShield && inst.boundSlot === "shield") {
      unboundShield = true;
      const copy = { ...inst };
      delete copy.boundSlot;
      return copy;
    }
    if (!boundOne && !inst.boundSlot && (inst.itemId === equippedId || inst.instanceId === equippedId)) {
      boundOne = true;
      return { ...inst, boundSlot: slot };
    }
    return inst;
  });
}

function syncInstanceSlotsOnUnequip(
  instances: InventoryItemInstance[] | undefined,
  slot: EquipSlot,
): InventoryItemInstance[] | undefined {
  if (!instances) return undefined;
  let cleared = false;
  return instances.map((inst) => {
    if (!cleared && inst.boundSlot === slot) {
      cleared = true;
      const copy = { ...inst };
      delete copy.boundSlot;
      return copy;
    }
    return inst;
  });
}

export function canUseItem(build: CharacterBuild, item: CatalogItem): boolean {
  return proficiencyError(build, item) === null;
}

function lockFocus(build: CharacterBuild): CharacterBuild {
  if (!build.feats.includes("weapon-focus") || build.weaponFocusId) return build;
  return { ...build, weaponFocusId: focusedWeaponId(build) ?? build.weaponId };
}

export function equipItem(
  build: CharacterBuild,
  itemId: string,
  preferred?: EquipSlot,
): EquipResult | EquipFailure {
  const bag = build.bag ?? [];
  if (!bag.includes(itemId)) return { ok: false, error: "O item não está na mochila." };
  const item = resolveBuildItem(build, itemId);
  if (!item) return { ok: false, error: "Item desconhecido." };
  if (item.slot === "goods") return { ok: false, error: "Esse item fica na mochila." };
  if (item.slot === "slotless") {
    const blocked = proficiencyError(build, item);
    if (blocked) return { ok: false, error: blocked };
    const existing = build.slotlessGear ?? [];
    if (existing.includes(item.id)) {
      return { ok: false, error: "Este item sem espaço já está ativo." };
    }
    return {
      ok: true,
      build: {
        ...build,
        bag: withoutOne(bag, itemId),
        slotlessGear: [...existing, item.id],
      },
    };
  }
  const blocked = proficiencyError(build, item);
  if (blocked) return { ok: false, error: blocked };
  const slot = preferred && slotFits(item, preferred) ? preferred : defaultSlot(build, item);
  if (!slot || !slotFits(item, slot)) return { ok: false, error: "Esse item não cabe neste espaço." };

  const currentWeapon = resolveBuildItem(build, build.weaponId);
  if (item.slot === "shield" && currentWeapon?.twoHanded) {
    return { ok: false, error: "A arma ocupa as duas mãos." };
  }

  let next: CharacterBuild = { ...build, bag: withoutOne(bag, itemId), gear: { ...build.gear } };
  const displaced = displace(next, slot);
  if (displaced) next = { ...next, bag: [...(next.bag ?? []), displaced] };
  let displacedShield: string | null = null;

  if (slot === "weapon") {
    next = lockFocus(next);
    next.weaponId = item.id;
    if (item.twoHanded && next.shieldId && next.shieldId !== "none") {
      displacedShield = next.shieldId;
      next = { ...next, bag: [...(next.bag ?? []), next.shieldId], shieldId: null };
    }
  } else if (slot === "weapon2") {
    next.secondaryWeaponId = item.id;
  } else if (slot === "armor") {
    next.armorId = item.id;
  } else if (slot === "shield") {
    next.shieldId = item.id;
  } else {
    next.gear = { ...next.gear, [slot]: item.id };
  }
  if (next.inventoryInstances) {
    next.inventoryInstances = syncInstanceSlotsOnEquip(
      next.inventoryInstances,
      itemId,
      slot,
      displaced,
      displacedShield,
    );
  }
  return { ok: true, build: next };
}

function defaultSlot(build: CharacterBuild, item: CatalogItem): EquipSlot | null {
  if (item.slot === "ring") {
    if (!build.gear?.ring1) return "ring1";
    if (!build.gear?.ring2) return "ring2";
    return "ring1";
  }
  if (item.slot === "weapon" || item.slot === "armor" || item.slot === "shield") return item.slot;
  if (item.slot === "goods" || item.slot === "slotless") return null;
  return item.slot;
}

function displace(build: CharacterBuild, slot: EquipSlot): string | null {
  if (slot === "weapon") return build.weaponId || null;
  if (slot === "weapon2") return build.secondaryWeaponId || null;
  if (slot === "armor") return build.armorId;
  if (slot === "shield") return build.shieldId;
  return build.gear?.[slot] ?? null;
}

export function unequipItem(build: CharacterBuild, slot: EquipSlot): EquipResult | EquipFailure {
  if (slot === "weapon") return { ok: false, error: "A arma não pode sair da mão." };
  const current = displace(build, slot);
  if (!current) return { ok: false, error: "Esse espaço já está vazio." };
  const gear = { ...build.gear };
  if (GEAR_KEYS.includes(slot as GearKey)) delete gear[slot as GearKey];
  const nextInstances = syncInstanceSlotsOnUnequip(build.inventoryInstances, slot);
  return {
    ok: true,
    build: {
      ...build,
      bag: [...(build.bag ?? []), current],
      armorId: slot === "armor" ? null : build.armorId,
      shieldId: slot === "shield" ? null : build.shieldId,
      secondaryWeaponId: slot === "weapon2" ? null : build.secondaryWeaponId,
      gear,
      ...(nextInstances ? { inventoryInstances: nextInstances } : {}),
    },
  };
}

export interface ItemComparison {
  ok: boolean;
  error?: string;
  item: CatalogItem;
  slot: EquipSlot | null;
  equipped: CatalogItem | null;
  ac: { from: number; to: number };
  attack: { from: number; to: number };
}

export function compareItem(build: CharacterBuild, itemId: string, preferred?: EquipSlot): ItemComparison {
  const item = resolveBuildItem(build, itemId);
  const current = summarizeBuild(build);
  if (!item) {
    return {
      ok: false,
      error: "Item desconhecido.",
      item: {
        id: itemId,
        name: itemId,
        slot: "weapon",
        summary: "",
        price: 0,
        magical: false,
        bonuses: [],
      },
      slot: null,
      equipped: null,
      ac: { from: current.ac, to: current.ac },
      attack: { from: current.attack, to: current.attack },
    };
  }
  const slot = preferred && slotFits(item, preferred) ? preferred : defaultSlot(build, item);
  const equipped = slot ? resolveBuildItem(build, displace({ ...build }, slot)) : null;
  const trial = equipItem(build, itemId, slot ?? undefined);
  if (!trial.ok) {
    return {
      ok: false,
      error: trial.error,
      item,
      slot,
      equipped,
      ac: { from: current.ac, to: current.ac },
      attack: { from: current.attack, to: current.attack },
    };
  }
  const next = summarizeBuild(trial.build);
  return {
    ok: true,
    item,
    slot,
    equipped,
    ac: { from: current.ac, to: next.ac },
    attack: { from: current.attack, to: next.attack },
  };
}

export function equippedItem(build: CharacterBuild, slot: EquipSlot): CatalogItem | null {
  if (slot === "weapon") return resolveBuildItem(build, build.weaponId);
  if (slot === "weapon2") return resolveBuildItem(build, build.secondaryWeaponId);
  if (slot === "armor") return resolveBuildItem(build, build.armorId);
  if (slot === "shield") return resolveBuildItem(build, build.shieldId);
  return resolveBuildItem(build, build.gear?.[slot]);
}

export function ownedItemIds(build: CharacterBuild): Set<string> {
  const ids = [
    ...(build.bag ?? []),
    ...Object.values(build.gear ?? {}),
    build.weaponId,
    build.secondaryWeaponId,
    build.armorId,
    build.shieldId,
  ].filter((id): id is string => Boolean(id));
  return new Set(ids);
}

export const BAG_DRAG_TYPE = "text/plain";

export function itemSlotLabel(slot: ItemSlot | EquipSlot): string {
  const labels: Record<string, string> = {
    weapon: "Arma",
    weapon2: "Arma secundária",
    armor: "Armadura",
    shield: "Escudo",
    head: "Cabeça",
    eyes: "Olhos",
    neck: "Pescoço",
    shoulders: "Ombros",
    body: "Corpo",
    torso: "Torso",
    arms: "Braços",
    hands: "Mãos",
    ring: "Anel",
    ring1: "Anel",
    ring2: "Anel",
    waist: "Cintura",
    feet: "Pés",
  };
  return labels[slot] ?? slot;
}
