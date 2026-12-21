import { isArenaMonsterId } from "@/lib/data/srd/monsters";
import type { AttackKind } from "@/lib/rules/types";

const ADVENTURERS = "/minis/KayKit_Adventurers_2.0_FREE";
const SKELETONS = "/minis/KayKit_Skeletons_1.1_FREE";
const ANIMATIONS = "/minis/KayKit_Character_Animations_1.1/Animations/gltf/Rig_Medium";

export const KAYKIT_HEROES = {
  fighter: `${ADVENTURERS}/Characters/gltf/Knight.glb`,
  cleric: `${ADVENTURERS}/Characters/gltf/Knight.glb`,
  rogue: `${ADVENTURERS}/Characters/gltf/Rogue_Hooded.glb`,
  wizard: `${ADVENTURERS}/Characters/gltf/Mage.glb`,
} as const;

export const KAYKIT_GENERIC_ENEMY = `${SKELETONS}/characters/gltf/Skeleton_Minion.glb`;

export const KAYKIT_ANIMATION_URLS = [
  `${ANIMATIONS}/Rig_Medium_General.glb`,
  `${ANIMATIONS}/Rig_Medium_MovementBasic.glb`,
  `${ANIMATIONS}/Rig_Medium_MovementAdvanced.glb`,
  `${ANIMATIONS}/Rig_Medium_CombatMelee.glb`,
  `${ANIMATIONS}/Rig_Medium_CombatRanged.glb`,
] as const;

export interface KaykitLoadout {
  right: string | null;
  left: string | null;
}

const WEAPON_PROP: Record<string, { hand: "left" | "right"; prop: string; twoHanded?: boolean }> = {
  dagger: { hand: "right", prop: "dagger" },
  mace: { hand: "right", prop: "axe_1handed" },
  quarterstaff: { hand: "right", prop: "staff", twoHanded: true },
  shortspear: { hand: "right", prop: "staff" },
  longsword: { hand: "right", prop: "sword_1handed" },
  greatsword: { hand: "right", prop: "sword_2handed", twoHanded: true },
  battleaxe: { hand: "right", prop: "axe_1handed" },
  rapier: { hand: "right", prop: "sword_1handed" },
  shortbow: { hand: "left", prop: "bow", twoHanded: true },
  "light-crossbow": { hand: "right", prop: "crossbow_2handed", twoHanded: true },
};

const CLASS_WEAPON: Record<string, string> = {
  fighter: "longsword",
  cleric: "mace",
  rogue: "dagger",
  wizard: "quarterstaff",
};

export function isKaykitHero(miniId: string | undefined): miniId is keyof typeof KAYKIT_HEROES {
  return miniId !== undefined && miniId in KAYKIT_HEROES;
}

export function isKaykitMonster(miniId: string | undefined): boolean {
  return miniId !== undefined && isArenaMonsterId(miniId);
}

export function isKaykitFigure(miniId: string | undefined): miniId is string {
  return isKaykitHero(miniId) || isKaykitMonster(miniId);
}

export function kaykitWeaponUrl(prop: string): string {
  if (prop.startsWith("Skeleton_")) return `${SKELETONS}/assets/gltf/${prop}.gltf`;
  return `${ADVENTURERS}/Assets/gltf/${prop}.gltf`;
}

export function kaykitLoadout(
  miniId: string | undefined,
  weaponId: string | undefined,
  shield: boolean,
): KaykitLoadout | null {
  if (isKaykitMonster(miniId)) {
    return { right: "Skeleton_Blade", left: "Skeleton_Shield_Small_A" };
  }
  if (!isKaykitHero(miniId)) return null;
  const weapon = WEAPON_PROP[weaponId ?? ""] ?? WEAPON_PROP[CLASS_WEAPON[miniId]];
  const loadout: KaykitLoadout = { right: null, left: null };
  loadout[weapon.hand] = weapon.prop;
  if (shield && !weapon.twoHanded) loadout.left = "shield_badge";
  return loadout;
}

export function kaykitAttackClip(
  miniId: string | undefined,
  attackKind: AttackKind | undefined,
  weaponId: string | undefined,
): string | null {
  if (isKaykitMonster(miniId)) {
    return attackKind === "touch" ? "Melee_1H_Attack_Stab" : "Melee_1H_Attack_Slice_Horizontal";
  }
  if (!isKaykitHero(miniId)) return null;
  if (attackKind === "ranged-touch" || attackKind === "touch") return "Ranged_Magic_Shoot";
  if (attackKind === "ranged") {
    if (weaponId === "shortbow") return "Ranged_Bow_Release";
    if (weaponId === "light-crossbow") return "Ranged_2H_Shoot";
    return miniId === "wizard" || miniId === "cleric" ? "Ranged_Magic_Shoot" : "Ranged_Bow_Release";
  }
  if (weaponId === "greatsword" || weaponId === "quarterstaff") return "Melee_2H_Attack_Chop";
  if (weaponId === "dagger" || weaponId === "rapier" || weaponId === "shortspear") {
    return "Melee_1H_Attack_Stab";
  }
  if (weaponId === "mace" || weaponId === "battleaxe" || miniId === "cleric") {
    return "Melee_1H_Attack_Chop";
  }
  if (miniId === "rogue") return "Melee_1H_Attack_Stab";
  if (miniId === "wizard") return "Melee_2H_Attack_Chop";
  return "Melee_1H_Attack_Slice_Horizontal";
}
