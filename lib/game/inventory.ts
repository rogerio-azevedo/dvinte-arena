import { getCatalogItem, getClass, type CatalogItem, type ItemSlot } from "@/lib/data/srd";
import type { CharacterBuild, EquipSlot, GearKey } from "@/lib/rules/types";
import { focusedWeaponId, summarizeBuild } from "./build-character";

export interface EquipResult {
  ok: true;
  build: CharacterBuild;
}

export interface EquipFailure {
  ok: false;
  error: string;
}

const GEAR_KEYS: GearKey[] = ["head", "neck", "shoulders", "arms", "hands", "ring1", "ring2", "feet"];

export function gearKeyFor(item: CatalogItem, preferred?: EquipSlot): GearKey | null {
  if (item.slot === "weapon" || item.slot === "armor" || item.slot === "shield") return null;
  if (item.slot === "ring") {
    if (preferred === "ring1" || preferred === "ring2") return preferred;
    return "ring1";
  }
  if (item.slot === "goods") return null;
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
  const cls = getClass(build.classId);
  if (item.slot === "weapon" && item.proficiency === "martial" && cls.weaponProficiency !== "martial") {
    return "Esta classe não usa armas marciais.";
  }
  if (item.slot === "armor") {
    const kind = item.armorKind;
    if (cls.armorProficiency === "none") return "Esta classe não usa armadura.";
    if (cls.armorProficiency === "light" && kind !== "light") return "Esta classe só usa armadura leve.";
    if (cls.armorProficiency === "medium" && kind === "heavy") return "Esta classe não usa armadura pesada.";
  }
  if (item.slot === "shield" && !cls.shield) return "Esta classe não usa escudo.";
  return null;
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
  const item = getCatalogItem(itemId);
  if (!item) return { ok: false, error: "Item desconhecido." };
  if (item.slot === "goods") return { ok: false, error: "Esse item fica na mochila." };
  const blocked = proficiencyError(build, item);
  if (blocked) return { ok: false, error: blocked };
  const slot = preferred && slotFits(item, preferred) ? preferred : defaultSlot(build, item);
  if (!slot || !slotFits(item, slot)) return { ok: false, error: "Esse item não cabe neste espaço." };

  const currentWeapon = getCatalogItem(build.weaponId);
  if (item.slot === "shield" && currentWeapon?.twoHanded) {
    return { ok: false, error: "A arma ocupa as duas mãos." };
  }

  let next: CharacterBuild = { ...build, bag: withoutOne(bag, itemId), gear: { ...build.gear } };
  const displaced = displace(next, slot);
  if (displaced) next = { ...next, bag: [...(next.bag ?? []), displaced] };

  if (slot === "weapon") {
    next = lockFocus(next);
    next.weaponId = item.id;
    if (item.twoHanded && next.shieldId && next.shieldId !== "none") {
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
  return { ok: true, build: next };
}

function defaultSlot(build: CharacterBuild, item: CatalogItem): EquipSlot | null {
  if (item.slot === "ring") {
    if (!build.gear?.ring1) return "ring1";
    if (!build.gear?.ring2) return "ring2";
    return "ring1";
  }
  if (item.slot === "weapon" || item.slot === "armor" || item.slot === "shield") return item.slot;
  if (item.slot === "goods") return null;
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
  return {
    ok: true,
    build: {
      ...build,
      bag: [...(build.bag ?? []), current],
      armorId: slot === "armor" ? null : build.armorId,
      shieldId: slot === "shield" ? null : build.shieldId,
      secondaryWeaponId: slot === "weapon2" ? null : build.secondaryWeaponId,
      gear,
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
  const item = getCatalogItem(itemId);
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
  const equipped = slot ? getCatalogItem(displace({ ...build }, slot)) : null;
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
  if (slot === "weapon") return getCatalogItem(build.weaponId);
  if (slot === "weapon2") return getCatalogItem(build.secondaryWeaponId);
  if (slot === "armor") return getCatalogItem(build.armorId);
  if (slot === "shield") return getCatalogItem(build.shieldId);
  return getCatalogItem(build.gear?.[slot]);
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
    neck: "Pescoço",
    shoulders: "Ombros",
    arms: "Braços",
    hands: "Mãos",
    ring: "Anel",
    ring1: "Anel",
    ring2: "Anel",
    feet: "Pés",
  };
  return labels[slot] ?? slot;
}
