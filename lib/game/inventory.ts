import { resolveBuildItem, resolveLoadout, type CatalogItem, type ItemSlot } from "@/lib/data/srd";
import type { InventoryItemInstance } from "@/lib/data/compendium/schema";
import type { CharacterBuild, EquipSlot, GearKey } from "@/lib/rules/types";
import { isArmorOfDragonshapeItemId } from "@/lib/rules/armor-dragonshape";
import {
  attachWildingClasp,
  detachWildingClasp,
  reconcileWildingClaspBindings,
  WILDING_CLASP_ITEM_ID,
  type WildingClaspCommandResult,
} from "@/lib/rules/wild-shape-equipment";
import { focusedWeaponId, summarizeBuild } from "./build-character";
import { effectiveCasterProgressions, multiclassProficiencies } from "./multiclass";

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
  if (item.id === WILDING_CLASP_ITEM_ID) {
    return {
      ok: false,
      error: "O Fecho Selvagem não ocupa espaço próprio; prenda-o diretamente a um item vestido equipado.",
    };
  }
  if (item.slot === "goods") return { ok: false, error: "Esse item fica na mochila." };
  if (item.slot === "slotless") {
    const blocked = proficiencyError(build, item);
    if (blocked) return { ok: false, error: blocked };
    const existing = build.slotlessGear ?? [];
    if (existing.includes(item.id)) {
      return { ok: false, error: "Este item sem espaço já está ativo." };
    }
    const nextInstances = build.inventoryInstances
      ? (() => {
          let bound = false;
          return build.inventoryInstances.map((inst) => {
            if (!bound && !inst.boundSlot && (inst.itemId === itemId || inst.instanceId === itemId)) {
              bound = true;
              return { ...inst, boundSlot: "slotless" };
            }
            return inst;
          });
        })()
      : undefined;
    return {
      ok: true,
      build: {
        ...build,
        bag: withoutOne(bag, itemId),
        slotlessGear: [...existing, item.id],
        ...(nextInstances ? { inventoryInstances: nextInstances } : {}),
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
  return { ok: true, build: reconcileWildingClaspBindings(next) };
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
    build: reconcileWildingClaspBindings({
      ...build,
      bag: [...(build.bag ?? []), current],
      armorId: slot === "armor" ? null : build.armorId,
      shieldId: slot === "shield" ? null : build.shieldId,
      secondaryWeaponId: slot === "weapon2" ? null : build.secondaryWeaponId,
      gear,
      ...(nextInstances ? { inventoryInstances: nextInstances } : {}),
    }),
  };
}

export interface EquipmentComparisonMetric {
  id: string;
  label: string;
  from: number | null | string;
  to: number | null | string;
  format: "number" | "signed" | "distance" | "percent" | "limit" | "text";
  /** Inverse metrics (e.g. spell failure) reward smaller numbers. */
  lowerIsBetter?: boolean;
}

export interface ItemComparison {
  ok: boolean;
  error?: string;
  item: CatalogItem;
  slot: EquipSlot | null;
  equipped: CatalogItem | null;
  ac: { from: number; to: number };
  attack: { from: number; to: number };
  metrics?: EquipmentComparisonMetric[];
}

export function equipmentComparisonMetrics(before: CharacterBuild, after: CharacterBuild): EquipmentComparisonMetric[] {
  const a = summarizeBuild(before), b = summarizeBuild(after);
  const oldLoad = resolveLoadout(before), nextLoad = resolveLoadout(after);
  const metrics: EquipmentComparisonMetric[] = [
    { id: "ac", label: "CA", from: a.ac, to: b.ac, format: "number" },
    { id: "touch", label: "CA de toque", from: a.touchAc, to: b.touchAc, format: "number" },
    { id: "flat", label: "CA surpresa", from: a.flatFootedAc, to: b.flatFootedAc, format: "number" },
    { id: "attack", label: "Ataque", from: a.attack, to: b.attack, format: "signed" },
    { id: "damage", label: "Bônus de dano", from: a.damage, to: b.damage, format: "signed" },
    { id: "damage-dice", label: "Dados de dano", from: a.race.size === "small" ? a.weapon.damageSmall : a.weapon.damageMedium, to: b.race.size === "small" ? b.weapon.damageSmall : b.weapon.damageMedium, format: "text" },
    { id: "speed", label: "Deslocamento", from: a.speed, to: b.speed, format: "distance" },
    { id: "max-dex", label: "DES máximo na CA", from: oldLoad.effectiveMaxDex, to: nextLoad.effectiveMaxDex, format: "limit" },
    { id: "armor-check", label: "Penalidade de armadura/escudo", from: oldLoad.armorCheck, to: nextLoad.armorCheck, format: "signed" },
  ];
  // The general arcane failure value also matters for arcane scrolls/Anyspell.
  // It must not be presented as a penalty for divine casting.
  if (effectiveCasterProgressions(before).some(p => p.caster === "arcane") ||
      oldLoad.arcaneSpellFailure !== nextLoad.arcaneSpellFailure) {
    metrics.push({ id: "asf", label: "Falha arcana (magias arcanas)", from: oldLoad.arcaneSpellFailure, to: nextLoad.arcaneSpellFailure, format: "percent", lowerIsBetter: true });
  }
  if (a.invokingProgression) {
    metrics.push({ id: "warlock-asf", label: "Falha de invocações (Bruxo)", from: oldLoad.warlockInvocationAsf, to: nextLoad.warlockInvocationAsf, format: "percent", lowerIsBetter: true });
  }
  return metrics;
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
    metrics: equipmentComparisonMetrics(build, trial.build),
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

export interface InstanceEquipResult {
  ok: true;
  build: CharacterBuild;
  slot: EquipSlot | "slotless";
  equippedItemId: string;
  equippedInstanceId?: string;
  displacedItemId?: string | null;
  displacedInstanceId?: string | null;
  displacedShieldItemId?: string | null;
  displacedShieldInstanceId?: string | null;
}

/**
 * Equipa uma instância específica (`instanceId`) ou `itemId` da mochila, mantendo sincronização
 * estrita entre `bag`, slots equipados (`weaponId`/`armorId`/`shieldId`/`gear`/`slotlessGear`)
 * e `inventoryInstances[].boundSlot`. Nunca destrói itens substituídos (sempre devolve à mochila).
 */
export function equipItemByInstance(
  build: CharacterBuild,
  target: { instanceId?: string; itemId?: string; slot?: EquipSlot },
): InstanceEquipResult | EquipFailure {
  const instances = build.inventoryInstances;
  let resolvedItemId = target.itemId;
  let targetInst: InventoryItemInstance | undefined;

  if (target.instanceId) {
    if (!instances) {
      return { ok: false, error: "Instância do item não encontrada no inventário." };
    }
    targetInst = instances.find((inst) => inst.instanceId === target.instanceId);
    if (!targetInst) {
      return { ok: false, error: "Instância do item não encontrada no inventário." };
    }
    if (targetInst.boundSlot) {
      return { ok: false, error: "Esta instância já está equipada." };
    }
    resolvedItemId = targetInst.itemId;
  } else if (resolvedItemId && instances) {
    targetInst = instances.find(
      (inst) => !inst.boundSlot && inst.itemId === resolvedItemId,
    );
  }

  if (!resolvedItemId) {
    return { ok: false, error: "Informe itemId ou instanceId para equipar." };
  }

  const bag = build.bag ?? [];
  if (!bag.includes(resolvedItemId)) {
    return { ok: false, error: "O item não está na mochila." };
  }

  const item = targetInst
    ? resolveBuildItem(build, targetInst.instanceId)
    : resolveBuildItem(build, resolvedItemId);
  if (!item) return { ok: false, error: "Item desconhecido." };

  const blocked = proficiencyError(build, item);
  if (blocked) return { ok: false, error: blocked };

  if (item.id === WILDING_CLASP_ITEM_ID) {
    return {
      ok: false,
      error: "O Fecho Selvagem não ocupa espaço próprio; prenda-o diretamente a um item vestido equipado.",
    };
  }

  if (item.slot === "goods") {
    return { ok: false, error: "Esse item fica na mochila." };
  }

  if (item.slot === "slotless") {
    if (target.slot) {
      return {
        ok: false,
        error: "Este item não ocupa espaço corporal; não informe slot específico.",
      };
    }
    const existing = build.slotlessGear ?? [];
    if (existing.includes(item.id)) {
      return { ok: false, error: "Este item sem espaço já está ativo." };
    }
    const nextInstances = instances
      ? instances.map((inst) => {
          if (targetInst && inst.instanceId === targetInst.instanceId) {
            return { ...inst, boundSlot: "slotless" };
          }
          return inst;
        })
      : undefined;
    return {
      ok: true,
      slot: "slotless",
      equippedItemId: item.id,
      ...(targetInst ? { equippedInstanceId: targetInst.instanceId } : {}),
      displacedItemId: null,
      displacedInstanceId: null,
      build: {
        ...build,
        bag: withoutOne(bag, resolvedItemId),
        slotlessGear: [...existing, item.id],
        ...(nextInstances ? { inventoryInstances: nextInstances } : {}),
      },
    };
  }

  const slot = target.slot ?? defaultSlot(build, item);
  if (!slot || !slotFits(item, slot)) {
    return { ok: false, error: "Esse item não cabe neste espaço." };
  }

  const currentWeapon = resolveBuildItem(build, build.weaponId);
  if (item.slot === "shield" && currentWeapon?.twoHanded) {
    return { ok: false, error: "A arma ocupa as duas mãos." };
  }

  let next: CharacterBuild = { ...build, bag: withoutOne(bag, resolvedItemId), gear: { ...build.gear } };
  const displaced = displace(next, slot);
  const displacedInst =
    displaced && instances
      ? instances.find((inst) => inst.boundSlot === slot)
      : undefined;
  if (displaced) next = { ...next, bag: [...(next.bag ?? []), displaced] };

  let displacedShield: string | null = null;
  let displacedShieldInst: InventoryItemInstance | undefined;

  if (slot === "weapon") {
    next = lockFocus(next);
    next.weaponId = item.id;
    if (item.twoHanded && next.shieldId && next.shieldId !== "none") {
      displacedShield = next.shieldId;
      displacedShieldInst = instances?.find((inst) => inst.boundSlot === "shield");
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

  if (instances) {
    let boundOne = false;
    let unboundDisplaced = false;
    let unboundShield = false;
    next.inventoryInstances = instances.map((inst) => {
      if (displaced && !unboundDisplaced && inst.boundSlot === slot) {
        unboundDisplaced = true;
        const copy = { ...inst };
        delete copy.boundSlot;
        return copy;
      }
      if (displacedShield && !unboundShield && inst.boundSlot === "shield") {
        unboundShield = true;
        const copy = { ...inst };
        delete copy.boundSlot;
        return copy;
      }
      if (!boundOne && !inst.boundSlot) {
        const matches = targetInst
          ? inst.instanceId === targetInst.instanceId
          : inst.itemId === resolvedItemId;
        if (matches) {
          boundOne = true;
          return { ...inst, boundSlot: slot };
        }
      }
      return inst;
    });
  }

  return {
    ok: true,
    slot,
    equippedItemId: item.id,
    ...(targetInst ? { equippedInstanceId: targetInst.instanceId } : {}),
    displacedItemId: displaced,
    displacedInstanceId: displacedInst?.instanceId ?? null,
    ...(displacedShield
      ? {
          displacedShieldItemId: displacedShield,
          displacedShieldInstanceId: displacedShieldInst?.instanceId ?? null,
        }
      : {}),
    build: reconcileWildingClaspBindings(next),
  };
}

export interface InstanceUnequipResult {
  ok: true;
  build: CharacterBuild;
  slot: EquipSlot | "slotless";
  unequippedItemId: string;
  unequippedInstanceId?: string;
}

/**
 * Desequipa por `slot` (ex.: `neck`, `armor`, `ring1`) ou por `instanceId` / `itemId`
 * (suportando também itens `slotless` ativos em `slotlessGear`).
 */
export function unequipItemByInstance(
  build: CharacterBuild,
  target: { slot?: EquipSlot; instanceId?: string; itemId?: string },
): InstanceUnequipResult | EquipFailure {
  const instances = build.inventoryInstances;

  // Caso 1: target por instanceId
  if (target.instanceId) {
    const inst = instances?.find((i) => i.instanceId === target.instanceId);
    if (!inst) {
      return { ok: false, error: "Instância do item não encontrada no inventário." };
    }
    if (!inst.boundSlot) {
      return { ok: false, error: "Esta instância já está na mochila (não equipada)." };
    }
    if (inst.boundSlot === "slotless") {
      const existing = build.slotlessGear ?? [];
      if (!existing.includes(inst.itemId)) {
        return { ok: false, error: "Este item sem espaço não está ativo." };
      }
      const nextInstances = instances!.map((i) => {
        if (i.instanceId !== inst.instanceId) return i;
        const copy = { ...i };
        delete copy.boundSlot;
        return copy;
      });
      return {
        ok: true,
        slot: "slotless",
        unequippedItemId: inst.itemId,
        unequippedInstanceId: inst.instanceId,
        build: {
          ...build,
          slotlessGear: withoutOne(existing, inst.itemId),
          bag: [...(build.bag ?? []), inst.itemId],
          inventoryInstances: nextInstances,
        },
      };
    }
    const res = unequipItem(build, inst.boundSlot as EquipSlot);
    if (!res.ok) return res;
    return {
      ok: true,
      slot: inst.boundSlot as EquipSlot,
      unequippedItemId: inst.itemId,
      unequippedInstanceId: inst.instanceId,
      build: res.build,
    };
  }

  // Caso 2: target por slot explícito
  if (target.slot) {
    const currentId = displace(build, target.slot);
    const currentInst = instances?.find((i) => i.boundSlot === target.slot);
    const res = unequipItem(build, target.slot);
    if (!res.ok) return res;
    return {
      ok: true,
      slot: target.slot,
      unequippedItemId: currentId!,
      ...(currentInst ? { unequippedInstanceId: currentInst.instanceId } : {}),
      build: res.build,
    };
  }

  // Caso 3: target por itemId
  if (target.itemId) {
    const slotless = build.slotlessGear ?? [];
    if (slotless.includes(target.itemId)) {
      const inst = instances?.find(
        (i) => i.boundSlot === "slotless" && i.itemId === target.itemId,
      );
      const nextInstances = instances
        ? (() => {
            let cleared = false;
            return instances.map((i) => {
              if (!cleared && i.boundSlot === "slotless" && i.itemId === target.itemId) {
                cleared = true;
                const copy = { ...i };
                delete copy.boundSlot;
                return copy;
              }
              return i;
            });
          })()
        : undefined;
      return {
        ok: true,
        slot: "slotless",
        unequippedItemId: target.itemId,
        ...(inst ? { unequippedInstanceId: inst.instanceId } : {}),
        build: {
          ...build,
          slotlessGear: withoutOne(slotless, target.itemId),
          bag: [...(build.bag ?? []), target.itemId],
          ...(nextInstances ? { inventoryInstances: nextInstances } : {}),
        },
      };
    }

    const candidateSlots: EquipSlot[] = [
      "weapon2",
      "armor",
      "shield",
      ...GEAR_KEYS,
    ];
    for (const s of candidateSlots) {
      if (displace(build, s) === target.itemId) {
        return unequipItemByInstance(build, { slot: s });
      }
    }
    if (build.weaponId === target.itemId) {
      return { ok: false, error: "A arma não pode sair da mão." };
    }
    return { ok: false, error: "Este item não está equipado em nenhum espaço." };
  }

  return { ok: false, error: "Informe slot, instanceId ou itemId para desequipar." };
}

export function attachWildingClaspOnBuild(
  build: CharacterBuild,
  input: {
    claspInstanceId?: string;
    targetInstanceId?: string;
    targetSlot?: EquipSlot;
    isTransformed?: boolean;
  },
): WildingClaspCommandResult {
  return attachWildingClasp(build, input);
}

export function detachWildingClaspOnBuild(
  build: CharacterBuild,
  input: {
    claspInstanceId?: string;
    targetInstanceId?: string;
    targetSlot?: EquipSlot;
    isTransformed?: boolean;
  },
): WildingClaspCommandResult {
  return detachWildingClasp(build, input);
}

/** One pure mutation contract for global and context-owned inventory hosts. */
export type InventoryEquipmentCommand =
  | { action: "equip"; itemId: string; slot?: EquipSlot }
  | { action: "unequip"; slot: EquipSlot }
  | {
      action: "attach-clasp" | "detach-clasp";
      claspInstanceId?: string;
      targetInstanceId?: string;
      targetSlot?: EquipSlot;
    };

export type InventoryClaspCommand = Extract<InventoryEquipmentCommand, { action: "attach-clasp" | "detach-clasp" }>;

export function isInventoryClaspCommand(command: InventoryEquipmentCommand): command is InventoryClaspCommand {
  return command.action === "attach-clasp" || command.action === "detach-clasp";
}

export function applyInventoryEquipmentCommand(
  build: CharacterBuild,
  command: InventoryEquipmentCommand,
  options?: { isTransformed?: boolean },
): EquipResult | EquipFailure {
  if (options?.isTransformed) {
    if (
      command.action === "unequip" &&
      command.slot === "armor" &&
      isArmorOfDragonshapeItemId(build.armorId)
    ) {
      return {
        ok: false,
        error:
          "Não é possível remover ou trocar a Armadura da Forma Dracônica enquanto ela está fundida na forma ativa; reverta à forma natural primeiro.",
      };
    }
    if (
      command.action === "equip" &&
      (command.slot === "armor" || isArmorOfDragonshapeItemId(command.itemId)) &&
      isArmorOfDragonshapeItemId(build.armorId)
    ) {
      return {
        ok: false,
        error:
          "O slot de armadura está bloqueado enquanto a Armadura da Forma Dracônica está fundida na forma ativa; reverta à forma natural primeiro.",
      };
    }
  }
  switch (command.action) {
    case "equip": return equipItem(build, command.itemId, command.slot);
    case "unequip": return unequipItem(build, command.slot);
    case "attach-clasp": return attachWildingClaspOnBuild(build, { ...command, isTransformed: options?.isTransformed });
    case "detach-clasp": return detachWildingClaspOnBuild(build, { ...command, isTransformed: options?.isTransformed });
  }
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
